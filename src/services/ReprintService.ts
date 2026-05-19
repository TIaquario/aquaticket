import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

export class ReprintService {
  private static buildCreatedAtFilter(startDate?: Date, endDate?: Date) {
    if (!startDate && !endDate) return undefined;
    const createdAt: { gte?: Date; lt?: Date } = {};
    if (startDate) createdAt.gte = startDate;
    if (endDate) createdAt.lt = endDate;
    return createdAt;
  }

  /**
   * Lista pedidos recentes do usuário
   */
  static async getRecentOrders(userId: string, limit: number = 20, startDate?: Date, endDate?: Date) {
    const createdAt = this.buildCreatedAtFilter(startDate, endDate);
    return prisma.order.findMany({
      where: {
        userId,
        status: { in: ['PAID', 'CANCELED'] },
        ...(createdAt ? { createdAt } : {}),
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
      orderBy: { createdAt: 'desc' },
      take: limit,
    });
  }

  /**
   * Lista pedidos recentes para múltiplos usuários (ex.: operador atual + e-commerce)
   */
  static async getRecentOrdersByUsers(userIds: string[], limit: number = 20, startDate?: Date, endDate?: Date) {
    const createdAt = this.buildCreatedAtFilter(startDate, endDate);
    const normalizedIds = Array.from(new Set((userIds || []).map((id) => String(id || '').trim()).filter(Boolean)));
    if (!normalizedIds.length) return [];

    return prisma.order.findMany({
      where: {
        userId: { in: normalizedIds },
        status: { in: ['PAID', 'CANCELED'] },
        ...(createdAt ? { createdAt } : {}),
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
      orderBy: { createdAt: 'desc' },
      take: limit,
    });
  }

  /**
   * Lista todos os pedidos recentes (ADMIN)
   */
  static async getAllRecentOrders(limit: number = 50, startDate?: Date, endDate?: Date) {
    const createdAt = this.buildCreatedAtFilter(startDate, endDate);
    return prisma.order.findMany({
      where: {
        status: { in: ['PAID', 'CANCELED'] },
        ...(createdAt ? { createdAt } : {}),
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
      orderBy: { createdAt: 'desc' },
      take: limit,
    });
  }

  /**
   * Busca dados completos de um pedido para reimpressão
   */
  static async getOrderForReprint(orderId: string) {
    const order = await prisma.order.findUnique({
      where: { id: orderId },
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
    });

    if (!order) {
      throw new Error('Pedido não encontrado');
    }

    if (order.status === 'CANCELED') {
      throw new Error('Não é possível reimprimir pedidos cancelados');
    }

    if (order.status !== 'PAID') {
      throw new Error('Apenas pedidos pagos podem ser reimpressos');
    }

    return order;
  }

  /**
   * Registra uma reimpressão no log (para auditoria)
   */
  static async logReprint(orderId: string, userId: string, reason?: string) {
    // Por enquanto, vamos apenas retornar sucesso
    // Futuramente pode criar uma tabela ReprintLog para auditoria
    console.log(
      `[REPRINT] Pedido ${orderId} reimpresso por usuário ${userId}. Motivo: ${
        reason || 'Não informado'
      }`
    );

    return {
      success: true,
      timestamp: new Date(),
      orderId,
      userId,
      reason,
    };
  }

  /**
   * Busca pedidos por período (para relatórios)
   */
  static async getOrdersByPeriod(
    startDate: Date,
    endDate: Date,
    userId?: string
  ) {
    return prisma.order.findMany({
      where: {
        ...(userId ? { userId } : {}),
        status: 'PAID',
        createdAt: {
          gte: startDate,
          lte: endDate,
        },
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
      orderBy: { createdAt: 'desc' },
    });
  }
}
