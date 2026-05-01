import { Worker } from 'bullmq';
import { prisma } from '../lib/prisma';
import { TicketStatus } from '@prisma/client';

const connection = {
  host: 'localhost',
  port: 6379,
};

const worker = new Worker('dbUpdateQueue', async (job: any) => {
  console.log(`--- [DB Worker] Processando Job ${job.id} ---`);

  try {
    if (job.data.ticketInstanceId && job.data.status) {
      const { ticketInstanceId, status } = job.data as { ticketInstanceId: string; status: TicketStatus };
      
      await prisma.ticketInstance.update({
        where: { id: ticketInstanceId },
        data: {
          status: status,
          checkInAt: status === 'USED' ? new Date() : null,
        },
      });
      console.log(`--- [DB Worker] Ingresso ${ticketInstanceId} atualizado para ${status} no PostgreSQL.`);
    } 
    else if (job.data.ticketInstanceId && job.data.usedCount !== undefined) {
      const { ticketInstanceId, usedCount, maxUses } = job.data as { ticketInstanceId: string; usedCount: number; maxUses: number };
      const boundedUsedCount = Math.min(Math.max(0, usedCount), Math.max(1, maxUses));
      const newStatus = boundedUsedCount >= maxUses ? 'USED' : 'VALID';
      
      await prisma.ticketInstance.update({
        where: { id: ticketInstanceId },
        data: {
          usedCount: boundedUsedCount,
          status: newStatus,
          checkInAt: boundedUsedCount === 1 ? new Date() : undefined,
        },
      });
      console.log(`--- [DB Worker] Ingresso ${ticketInstanceId} atualizado: ${boundedUsedCount}/${maxUses} usos.`);
    }
  } catch (error) {
    console.error(`--- [DB Worker] Erro ao processar job ${job.id}:`, error);
    throw error;
  }
}, { connection });

worker.on('completed', (job: any) => {
  console.log(`--- [DB Worker] Job ${job.id} concluído com sucesso.`);
});

worker.on('failed', (job: any, err: any) => {
  if (job) {
    console.error(`--- [DB Worker] Job ${job.id} falhou: ${err.message}`);
  }
});

console.log('Worker de Banco de Dados iniciado e aguardando jobs...');
