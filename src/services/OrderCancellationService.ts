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

export interface CancelOrderItemsRequest {
  orderId: string;
  userId: string;
  reason: string;
  items: Array<{
    orderItemId: string;
    quantity: number;
  }>;
}

export class OrderCancellationService {
  private static hasUsedTicketInOrder(order: {
    OrderItem: Array<{
      TicketInstance: Array<{ usedCount: number }>;
    }>;
  }): boolean {
    return order.OrderItem.some((item) =>
      item.TicketInstance.some((instance) => Number(instance.usedCount || 0) > 0)
    );
  }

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
    const hasUsedTickets = OrderCancellationService.hasUsedTicketInOrder(order);

    if (hasUsedTickets) {
      throw new Error(
        'Não é possível cancelar pedido com ingressos já utilizados'
      );
    }

    // 3. Invalidar todos os QR codes no Redis e no PostgreSQL
    const qrCodePromises: Promise<any>[] = [];

    for (const item of order.OrderItem) {
      for (const instance of item.TicketInstance) {
        // Deletar do Redis (registro principal + contador auxiliar)
        qrCodePromises.push(redis.del(`ticket:${instance.id}`));
        qrCodePromises.push(redis.del(`ticket:${instance.id}:usedCount`));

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
   * Cancelamento parcial de itens do pedido.
   * Regra: apenas pedidos pagos, sem ingresso usado nos itens selecionados.
   */
  static async cancelOrderItems({ orderId, userId, reason, items }: CancelOrderItemsRequest) {
    if (!items.length) {
      throw new Error('Selecione ao menos um item para cancelamento parcial');
    }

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
      },
    });

    if (!order) throw new Error('Pedido não encontrado');
    if (order.status !== 'PAID') throw new Error('Apenas pedidos pagos podem receber cancelamento parcial');
    if (OrderCancellationService.hasUsedTicketInOrder(order)) {
      throw new Error('Não é possível estornar/cancelar venda com ingresso já utilizado');
    }

    const itemMap = new Map(order.OrderItem.map((item) => [item.id, item]));
    const now = new Date();
    const normalized = items
      .map((item) => ({
        orderItemId: item.orderItemId,
        quantity: Math.trunc(Number(item.quantity)),
      }))
      .filter((item) => item.orderItemId && Number.isFinite(item.quantity) && item.quantity > 0);

    if (!normalized.length) {
      throw new Error('Quantidade inválida para cancelamento parcial');
    }

    type CancelUnit = {
      orderItemId: string;
      ticketId: string | null;
      unitPrice: number;
      instanceIds: string[];
      quantity: number;
      ticketName: string;
    };
    const cancelUnits: CancelUnit[] = [];

    for (const entry of normalized) {
      const orderItem = itemMap.get(entry.orderItemId);
      if (!orderItem) {
        throw new Error(`Item ${entry.orderItemId} não encontrado no pedido`);
      }

      if (entry.quantity > orderItem.quantity) {
        throw new Error(`Quantidade maior que a vendida para ${orderItem.Ticket?.name || 'item'}`);
      }

      const cancelableInstances = orderItem.TicketInstance.filter(
        (instance) => instance.status === 'VALID' && instance.usedCount <= 0
      );

      if (cancelableInstances.length < entry.quantity) {
        throw new Error(
          `Nao ha ingressos suficientes para cancelar em ${orderItem.Ticket?.name || 'item'} (disponiveis: ${cancelableInstances.length})`
        );
      }

      cancelUnits.push({
        orderItemId: orderItem.id,
        ticketId: orderItem.ticketId,
        unitPrice: orderItem.price,
        instanceIds: cancelableInstances.slice(0, entry.quantity).map((instance) => instance.id),
        quantity: entry.quantity,
        ticketName: orderItem.Ticket?.name || 'Ingresso',
      });
    }

    const refundAmount = Number(
      cancelUnits.reduce((sum, unit) => sum + unit.unitPrice * unit.quantity, 0).toFixed(2)
    );
    if (refundAmount <= 0) {
      throw new Error('Valor de estorno inválido para cancelamento parcial');
    }

    const orderAfter = await prisma.$transaction(async (tx) => {
      for (const unit of cancelUnits) {
        for (const instanceId of unit.instanceIds) {
          await tx.ticketInstance.update({
            where: { id: instanceId },
            data: { status: 'INVALID' },
          });
        }

        await tx.orderItem.update({
          where: { id: unit.orderItemId },
          data: { quantity: { decrement: unit.quantity } },
        });

        if (unit.ticketId) {
          await tx.ticket.update({
            where: { id: unit.ticketId },
            data: { stock: { increment: unit.quantity } },
          });
        }
      }

      const nextTotal = Number(Math.max(0, Number(order.total) - refundAmount).toFixed(2));
      const becomeCanceled = nextTotal <= 0.0001;

      const updatedOrder = await tx.order.update({
        where: { id: order.id },
        data: {
          total: nextTotal,
          status: becomeCanceled ? 'CANCELED' : 'PAID',
          canceledAt: becomeCanceled ? now : null,
          canceledBy: becomeCanceled ? userId : null,
          cancelReason: becomeCanceled ? `Cancelamento total por estornos parciais. Motivo: ${reason}` : null,
        },
        include: {
          OrderItem: {
            include: {
              Ticket: true,
              TicketInstance: true,
            },
          },
          Transaction: true,
        },
      });

      const firstTransaction = updatedOrder.Transaction[0];
      if (firstTransaction) {
        const fiscalData =
          firstTransaction.fiscalData && typeof firstTransaction.fiscalData === 'object'
            ? (firstTransaction.fiscalData as Record<string, unknown>)
            : {};
        const history = Array.isArray(fiscalData.partialCancellations)
          ? [...(fiscalData.partialCancellations as unknown[])]
          : [];

        history.push({
          at: now.toISOString(),
          reason,
          amount: refundAmount,
          approvedBy: userId,
          items: cancelUnits.map((unit) => ({
            orderItemId: unit.orderItemId,
            ticketId: unit.ticketId,
            ticketName: unit.ticketName,
            quantity: unit.quantity,
            unitPrice: Number(unit.unitPrice.toFixed(2)),
            amount: Number((unit.unitPrice * unit.quantity).toFixed(2)),
            ticketInstances: unit.instanceIds,
          })),
        });

        await tx.transaction.update({
          where: { id: firstTransaction.id },
          data: {
            fiscalData: {
              ...fiscalData,
              partialCancellations: history,
              partialCanceledAmount: Number(
                (
                  Number(fiscalData.partialCanceledAmount || 0) +
                  refundAmount
                ).toFixed(2)
              ),
            } as any,
          },
        });
      }

      return updatedOrder;
    });

    const redisDeletes = cancelUnits.flatMap((unit) =>
      unit.instanceIds.map((instanceId) => redis.del(`ticket:${instanceId}`))
    );
    await Promise.all(redisDeletes);

    return {
      order: orderAfter,
      refundAmount,
      affectedItems: cancelUnits.map((unit) => ({
        orderItemId: unit.orderItemId,
        ticketId: unit.ticketId,
        ticketName: unit.ticketName,
        quantity: unit.quantity,
        amount: Number((unit.unitPrice * unit.quantity).toFixed(2)),
      })),
      invalidatedTickets: cancelUnits.reduce((sum, unit) => sum + unit.instanceIds.length, 0),
      stockRestored: cancelUnits.reduce((sum, unit) => sum + unit.quantity, 0),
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
    const rows = await prisma.order.findMany({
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

    return rows.map((order) => {
      const partialCanceledAmount = (order.Transaction || []).reduce((sum, tx) => {
        const fiscalData =
          tx?.fiscalData && typeof tx.fiscalData === 'object' && !Array.isArray(tx.fiscalData)
            ? (tx.fiscalData as Record<string, unknown>)
            : {};
        const raw = Number(fiscalData.partialCanceledAmount || 0);
        return sum + (Number.isFinite(raw) ? raw : 0);
      }, 0);

      const totalResidual = Number(order.total || 0);
      const totalCanceled = Number((totalResidual + partialCanceledAmount).toFixed(2));

      return {
        ...order,
        totalResidual,
        totalCanceled,
        originalTotal: totalCanceled,
      };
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

    const hasUsedTickets = OrderCancellationService.hasUsedTicketInOrder(order);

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
