import { Worker } from 'bullmq';
import { prisma } from '../lib/prisma';
import { FiscalEngine } from '../services/fiscal/FiscalEngine';
import { createRedisClient, getBullMqRedisConnection, probeRedisAvailability } from '../lib/redis';

const fiscalEngine = new FiscalEngine();
const redis = createRedisClient();

const enviarParaSefaz = async (
  xmlAssinado: string
): Promise<{ sucesso: boolean; motivo?: string }> => {
  console.log('--- SIMULACAO DE ENVIO PARA SEFAZ ---');
  if (Math.random() > 0.7) {
    console.log('Status: SUCESSO no envio.');
    return { sucesso: true };
  }

  const motivo = 'Erro de comunicacao com o servidor da SEFAZ (timeout).';
  console.log(`Status: FALHA no envio. Motivo: ${motivo}`);
  return { sucesso: false, motivo };
};

const startWorkerWhenRedisIsReady = async (): Promise<void> => {
  const host = process.env.REDIS_HOST || 'localhost';
  const port = Number.parseInt(process.env.REDIS_PORT || '6379', 10);

  while (!(await probeRedisAvailability(host, port, 1000))) {
    console.log('[Fiscal] Aguardando Redis para iniciar o worker...');
    await new Promise((resolve) => setTimeout(resolve, 3000));
  }

  const worker = new Worker(
    'fiscalQueue',
    async (job: any) => {
      const { orderId } = job.data as { orderId: string };
      console.log(`--- [Fiscal] Processando Job ${job.id} para o Pedido ${orderId} ---`);

      try {
        const order = await prisma.order.findUnique({
          where: { id: orderId },
          include: {
            OrderItem: {
              include: {
                TicketInstance: true,
                Product: true,
                Ticket: true,
              },
            },
          },
        });

        if (!order) {
          throw new Error(`[Fiscal] Pedido ${orderId} nao encontrado.`);
        }

        if (order.status === 'CANCELED') {
          const cleanupPipeline = redis.multi();
          let totalRemovidos = 0;

          for (const item of order.OrderItem) {
            for (const instance of item.TicketInstance) {
              cleanupPipeline.del(`ticket:${instance.id}`);
              cleanupPipeline.del(`ticket:${instance.id}:usedCount`);
              totalRemovidos++;
            }
          }

          await cleanupPipeline.exec();
          console.log(
            `[Fiscal] Pedido ${orderId} esta CANCELED. Job ignorado e cache limpo (${totalRemovidos} ingresso(s)).`
          );
          return;
        }

        if (order.status !== 'PAID') {
          console.log(
            `[Fiscal] Pedido ${orderId} com status ${order.status}. Processamento fiscal ignorado.`
          );
          return;
        }

        const containsOnlyTickets = order.OrderItem.every((item) => item.ticketId !== null);
        let fiscalStatus: 'ENVIADO' | 'FALHA' | 'PENDENTE_NFS' = 'ENVIADO';
        let fiscalErrorLog: string | null = null;
        let xmlFinal: string | null = null;
        let isContingency = false;

        if (containsOnlyTickets) {
          console.log(`[Fiscal] Pedido ${orderId} contem APENAS ingressos (servicos).`);
          console.log('[Fiscal] NFS-e deve ser emitida manualmente no portal da prefeitura.');
          console.log(
            `[Fiscal] Dados: Total R$ ${order.total.toFixed(2)} - ${order.OrderItem.length} item(s)`
          );

          await prisma.movimentacaoFiscal.upsert({
            where: { orderId },
            update: {
              status: 'PENDENTE_NFS',
              contingencia: false,
              xml: null,
              errorLog: 'Aguardando emissao manual de NFS-e no portal da prefeitura',
            },
            create: {
              orderId,
              status: 'PENDENTE_NFS',
              contingencia: false,
              errorLog: 'Aguardando emissao manual de NFS-e no portal da prefeitura',
            },
          });

          fiscalStatus = 'ENVIADO';
          xmlFinal = null;
          isContingency = false;
        } else {
          const movimentacaoInicial = await prisma.movimentacaoFiscal.upsert({
            where: { orderId },
            update: {
              status: 'PROCESSANDO',
              contingencia: false,
              errorLog: null,
            },
            create: {
              orderId,
              status: 'PROCESSANDO',
            },
          });

          const xmlNaoAssinado = await fiscalEngine.gerarNfceXml(order);
          const caminhoCertificado = './cert/certificado-aqua.pfx';
          const senhaCertificado = 'Acqua @123';

          let xmlAssinado = xmlNaoAssinado;
          try {
            xmlAssinado = await fiscalEngine.assinarNfceXml(
              xmlNaoAssinado,
              caminhoCertificado,
              senhaCertificado
            );
          } catch (err) {
            console.warn(
              `[Fiscal] AVISO: Falha ao assinar XML para Job ${job.id}. Usando XML nao assinado. Erro: ${(err as Error).message}`
            );
          }

          const resultadoEnvio = await enviarParaSefaz(xmlAssinado);

          if (resultadoEnvio.sucesso) {
            fiscalStatus = 'ENVIADO';
            xmlFinal = xmlAssinado;
            isContingency = false;
          } else {
            fiscalStatus = 'FALHA';
            fiscalErrorLog = resultadoEnvio.motivo || 'Erro desconhecido no envio da NFC-e.';
            isContingency = true;
          }

          await prisma.movimentacaoFiscal.update({
            where: { id: movimentacaoInicial.id },
            data: {
              status: fiscalStatus,
              xml: xmlFinal,
              contingencia: isContingency,
              errorLog: fiscalErrorLog,
            },
          });

          if (fiscalStatus === 'FALHA') {
            throw new Error(fiscalErrorLog || 'Erro desconhecido no envio da NFC-e.');
          }
        }

        if (fiscalStatus === 'ENVIADO') {
          console.log(`--- [Fiscal] Venda ${orderId} aprovada. Cacheando ingressos no Redis. ---`);
          const redisPipeline = redis.multi();
          let totalIngressosCacheados = 0;

          for (const item of order.OrderItem) {
            for (const instance of item.TicketInstance) {
              const ticketData = {
                status: 'VALID_TO_ENTER',
                maxUses: instance.maxUses,
                usedCount: instance.usedCount,
                orderCreatedAt: order.createdAt.toISOString(),
              };

              redisPipeline.set(`ticket:${instance.id}`, JSON.stringify(ticketData));
              redisPipeline.set(`ticket:${instance.id}:usedCount`, instance.usedCount.toString());
              totalIngressosCacheados++;
            }
          }

          await redisPipeline.exec();
          console.log(
            `[Fiscal] ${totalIngressosCacheados} ingressos para o pedido ${orderId} foram cacheados.`
          );
        }
      } catch (error) {
        console.error(`[Fiscal] Erro final no job ${job.id}: ${(error as Error).message}`);
        await prisma.movimentacaoFiscal.updateMany({
          where: { orderId, status: 'PROCESSANDO' },
          data: {
            status: 'FALHA',
            contingencia: true,
            errorLog: (error as Error).message,
          },
        });
        throw error;
      }
    },
    { connection: getBullMqRedisConnection() }
  );

  worker.on('completed', (job: any) => {
    console.log(`[Fiscal] Job ${job.id} (Pedido ${job.data.orderId}) concluido com sucesso!`);
  });

  worker.on('failed', (job: any, err: any) => {
    if (job) {
      console.error(`[Fiscal] Job ${job.id} (Pedido ${job.data.orderId}) falhou: ${err.message}`);
    }
  });

  console.log('Worker Fiscal iniciado e aguardando jobs...');
};

startWorkerWhenRedisIsReady().catch((error) => {
  console.error('[Fiscal] Falha ao iniciar worker:', error);
});
