import { Worker } from 'bullmq';
import { prisma } from '../lib/prisma';
import { FiscalEngine } from '../services/fiscal/FiscalEngine';
import Redis from 'ioredis';

const fiscalEngine = new FiscalEngine();
const connection = { host: 'localhost', port: 6379 };
const redis = new Redis(connection);

// A função enviarParaSefaz agora é interna e chamada condicionalmente
const enviarParaSefaz = async (xmlAssinado: string): Promise<{ sucesso: boolean; motivo?: string }> => {
  console.log('--- SIMULAÇÃO DE ENVIO PARA SEFAZ ---');
  // Aumentar a chance de sucesso para testes
  if (Math.random() > 0.7) {
    console.log('Status: SUCESSO no envio.');
    return { sucesso: true };
  } else {
    const motivo = 'Erro de comunicação com o servidor da SEFAZ (timeout).';
    console.log(`Status: FALHA no envio. Motivo: ${motivo}`);
    return { sucesso: false, motivo };
  }
};

const worker = new Worker('fiscalQueue', async job => {
  const { orderId } = job.data;
  console.log(`--- [Fiscal] Processando Job ${job.id} para o Pedido ${orderId} ---`);

  try {
    const order = await prisma.order.findUnique({
      where: { id: orderId },
      include: { 
        OrderItem: { 
          include: { 
            TicketInstance: true,
            Product: true,
            Ticket: true
          } 
        } 
      },
    });

    if (!order) throw new Error(`[Fiscal] Pedido ${orderId} não encontrado.`);

    // Determinar se o pedido contém apenas ingressos (serviços)
    const containsOnlyTickets = order.OrderItem.every(item => item.ticketId !== null);
    let fiscalStatus: 'ENVIADO' | 'FALHA' | 'PENDENTE_NFS' = 'ENVIADO';
    let fiscalErrorLog: string | null = null;
    let xmlFinal: string | null = null;
    let isContingency = false;

    if (containsOnlyTickets) {
      console.log(`[Fiscal] Pedido ${orderId} contém APENAS ingressos (serviços).`);
      console.log(`[Fiscal] NFS-e deve ser emitida manualmente no portal da prefeitura.`);
      console.log(`[Fiscal] Dados: Total R$ ${order.total.toFixed(2)} - ${order.OrderItem.length} item(s)`);
      
      const movimentacaoInicial = await prisma.movimentacaoFiscal.create({
        data: { 
          orderId: orderId, 
          status: 'PENDENTE_NFS',
          errorLog: 'Aguardando emissão manual de NFS-e no portal da prefeitura'
        },
      });
      
      fiscalStatus = 'ENVIADO';
      xmlFinal = null;
      isContingency = false;
    } else {
      // Lógica existente para produtos que requerem NFC-e
      const movimentacaoInicial = await prisma.movimentacaoFiscal.create({
        data: { orderId: orderId, status: 'PROCESSANDO' },
      });

      const xmlNaoAssinado = await fiscalEngine.gerarNfceXml(order);
      
      const caminhoCertificado = './cert/certificado-aqua.pfx';
      const senhaCertificado = 'Acqua @123';

      let xmlAssinado = xmlNaoAssinado;
      try {
        xmlAssinado = await fiscalEngine.assinarNfceXml(xmlNaoAssinado, caminhoCertificado, senhaCertificado);
      } catch (err) {
        console.warn(`[Fiscal] AVISO: Falha ao assinar XML para Job ${job.id}. Usando XML não assinado. Erro: ${(err as Error).message}`);
      }

      const resultadoEnvio = await enviarParaSefaz(xmlAssinado);

      if (resultadoEnvio.sucesso) {
        fiscalStatus = 'ENVIADO';
        xmlFinal = xmlAssinado;
        isContingency = false;
      } else {
        fiscalStatus = 'FALHA';
        fiscalErrorLog = resultadoEnvio.motivo || 'Erro desconhecido no envio da NFC-e.'; // Correção aqui
        isContingency = true;
      }

      // Atualiza a movimentação inicial com o resultado da NFC-e
      await prisma.movimentacaoFiscal.update({
        where: { id: movimentacaoInicial.id },
        data: { status: fiscalStatus, xml: xmlFinal, contingencia: isContingency, errorLog: fiscalErrorLog },
      });

      if (fiscalStatus === 'FALHA') {
        throw new Error(fiscalErrorLog || 'Erro desconhecido no envio da NFC-e.');
      }
    }

    // Independentemente do tipo fiscal, o cache dos ingressos é populado se a venda for "aprovada"
    if (fiscalStatus === 'ENVIADO') {
      console.log(`--- [Fiscal] Venda ${orderId} aprovada. Cacheando ingressos no Redis. ---`);
      const redisPipeline = redis.multi();
      let totalIngressosCacheados = 0;
      for (const item of order.OrderItem) {
        for (const instance of item.TicketInstance) {
          const ticketData = {
            status: 'VALID_TO_ENTER',
            maxUses: instance.maxUses,
            usedCount: instance.usedCount
          };
          redisPipeline.set(`ticket:${instance.id}`, JSON.stringify(ticketData));
          redisPipeline.set(`ticket:${instance.id}:usedCount`, instance.usedCount.toString());
          totalIngressosCacheados++;
        }
      }
      await redisPipeline.exec();
      console.log(`[Fiscal] ${totalIngressosCacheados} ingressos para o pedido ${orderId} foram cacheados.`);
    }

  } catch (error) {
    console.error(`[Fiscal] Erro final no job ${job.id}: ${(error as Error).message}`);
    // Garante que a movimentação fiscal inicial seja marcada como falha se ocorrer um erro genérico
    await prisma.movimentacaoFiscal.updateMany({
        where: { orderId: orderId, status: 'PROCESSANDO' }, // Só atualiza se ainda estiver em processando
        data: { status: 'FALHA', contingencia: true, errorLog: (error as Error).message },
    });
    throw error;
  }
}, { connection });

worker.on('completed', job => {
  console.log(`[Fiscal] Job ${job.id} (Pedido ${job.data.orderId}) concluído com sucesso!`);
});

worker.on('failed', (job, err) => {
  if (job) {
    console.error(`[Fiscal] Job ${job.id} (Pedido ${job.data.orderId}) falhou: ${err.message}`);
  }
});

console.log('Worker Fiscal iniciado e aguardando jobs...');

