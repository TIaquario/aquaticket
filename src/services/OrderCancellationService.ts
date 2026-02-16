import { PrismaClient } from '@prisma/client';
import Redis from 'ioredis';

const prisma = new PrismaClient();
const redis = new Redis({
  host: process.env.REDIS_HOST || 'localhost',
  port: parseInt(process.env.REDIS_PORT || '6379'),
});

export interface CancelOrderRequest {
  orderId: string;
  userId: string;
  reason: string;
}

export class OrderCancellationService {
  /**
   * Cancela um pedido e invalida todos os QR codes associados
   */
  static async cancelOrder({ orderId, userId, reason }: CancelOrderRequest) {
    // 1. Buscar pedido com todos os relacionamentos
    const order = await prisma.order.findUnique({
      where: { id: orderId },
      include: {
        OrderItem: {
          include: {
            TicketInstance: true,
            Ticket: true,
          },
        },
        Transaction: true,
        MovimentacaoFiscal: true,
      },
    });

    if (!order) {
      throw new Error('Pedido não encontrado');
    }

    if (order.status === 'CANCELED') {
      throw new Error('Pedido já está cancelado');
    }

    if (order.status !== 'PAID') {
      throw new Error('Apenas pedidos pagos podem ser cancelados');
    }

    // 2. Verificar se algum ingresso já foi usado
    const hasUsedTickets = order.OrderItem.some((item) =>
      item.TicketInstance.some((instance) => instance.usedCount > 0)
    );

    if (hasUsedTickets) {
      throw new Error(
        'Não é possível cancelar pedido com ingressos já utilizados'
      );
    }

    // 3. Invalidar todos os QR codes no Redis e no PostgreSQL
    const qrCodePromises: Promise<any>[] = [];

    for (const item of order.OrderItem) {
      for (const instance of item.TicketInstance) {
        // Deletar do Redis
        qrCodePromises.push(redis.del(`ticket:${instance.id}`));

        // Marcar como INVALID no PostgreSQL
        qrCodePromises.push(
          prisma.ticketInstance.update({
            where: { id: instance.id },
            data: { status: 'INVALID' },
          })
        );
      }
    }

    await Promise.all(qrCodePromises);

    // 4. Atualizar status do pedido
    const canceledOrder = await prisma.order.update({
      where: { id: orderId },
      data: {
        status: 'CANCELED',
        canceledAt: new Date(),
        canceledBy: userId,
        cancelReason: reason,
      },
      include: {
        OrderItem: {
          include: {
            TicketInstance: true,
            Ticket: true,
          },
        },
        Transaction: true,
      },
    });

    // 5. Devolver estoque dos tickets
    const stockUpdatePromises = order.OrderItem
      .filter((item) => item.ticketId) // Apenas tickets, não produtos
      .map((item) =>
        prisma.ticket.update({
          where: { id: item.ticketId! },
          data: {
            stock: { increment: item.quantity },
          },
        })
      );

    await Promise.all(stockUpdatePromises);

    // 6. Criar evento para Worker Fiscal emitir NF de Cancelamento
    if (order.MovimentacaoFiscal) {
      await prisma.movimentacaoFiscal.update({
        where: { id: order.MovimentacaoFiscal.id },
        data: {
          status: 'CANCELAMENTO_PENDENTE',
          errorLog: `Pedido cancelado em ${new Date().toISOString()} por usuário ${userId}. Motivo: ${reason}`,
        },
      });
    }

    return {
      order: canceledOrder,
      invalidatedTickets: order.OrderItem.reduce(
        (sum, item) => sum + item.TicketInstance.length,
        0
      ),
      stockRestored: order.OrderItem.reduce((sum, item) => sum + item.quantity, 0),
    };
  }

  /**
   * Lista pedidos cancelados
   */
  static async listCanceledOrders(
    startDate?: Date,
    endDate?: Date,
    limit: number = 50
  ) {
    return prisma.order.findMany({
      where: {
        status: 'CANCELED',
        ...(startDate && endDate
          ? { canceledAt: { gte: startDate, lte: endDate } }
          : {}),
      },
      include: {
        User: {
          select: { id: true, name: true, email: true },
        },
        OrderItem: {
          include: {
            Ticket: true,
            TicketInstance: true,
          },
        },
        Transaction: true,
      },
      orderBy: { canceledAt: 'desc' },
      take: limit,
    });
  }

  /**
   * Busca informações de um pedido para confirmação de cancelamento
   */
  static async getOrderForCancellation(orderId: string) {
    const order = await prisma.order.findUnique({
      where: { id: orderId },
      include: {
        OrderItem: {
          include: {
            TicketInstance: true,
            Ticket: true,
          },
        },
        Transaction: true,
        User: {
          select: { id: true, name: true, email: true },
        },
      },
    });

    if (!order) {
      throw new Error('Pedido não encontrado');
    }

    const hasUsedTickets = order.OrderItem.some((item) =>
      item.TicketInstance.some((instance) => instance.usedCount > 0)
    );

    return {
      order,
      canCancel: order.status === 'PAID' && !hasUsedTickets,
      reason:
        order.status === 'CANCELED'
          ? 'Pedido já cancelado'
          : order.status !== 'PAID'
          ? 'Apenas pedidos pagos podem ser cancelados'
          : hasUsedTickets
          ? 'Pedido possui ingressos já utilizados'
          : null,
    };
  }
}
