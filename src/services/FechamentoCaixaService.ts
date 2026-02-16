import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

export interface ResumoTurno {
  totalDinheiro: number;
  totalPix: number;
  totalDebito: number;
  totalCredito: number;
  totalCortesias: number;
  totalVendido: number;
  totalCancelado: number;
  quantidadeVendas: number;
  quantidadeCancela: number;
  vendas: any[];
  cancelamentos: any[];
}

export class FechamentoCaixaService {
  /**
   * Busca ou cria o fechamento de caixa aberto do usuário
   */
  static async getCaixaAberto(userId: string) {
    let caixa = await prisma.fechamentoCaixa.findFirst({
      where: {
        userId,
        status: 'ABERTO',
      },
      orderBy: { dataAbertura: 'desc' },
    });

    if (!caixa) {
      caixa = await prisma.fechamentoCaixa.create({
        data: {
          userId,
          status: 'ABERTO',
        },
      });
    }

    return caixa;
  }

  /**
   * Gera resumo do turno atual
   */
  static async getResumoTurno(userId: string): Promise<ResumoTurno> {
    const caixa = await this.getCaixaAberto(userId);

    // Buscar todas as vendas desde a abertura do caixa
    const vendas = await prisma.order.findMany({
      where: {
        userId,
        status: 'PAID',
        createdAt: { gte: caixa.dataAbertura },
      },
      include: {
        OrderItem: {
          include: {
            Ticket: true,
          },
        },
        Transaction: true,
      },
      orderBy: { createdAt: 'desc' },
    });

    // Buscar cancelamentos
    const cancelamentos = await prisma.order.findMany({
      where: {
        userId,
        status: 'CANCELED',
        canceledAt: { gte: caixa.dataAbertura },
      },
      include: {
        OrderItem: {
          include: {
            Ticket: true,
          },
        },
        Transaction: true,
      },
      orderBy: { canceledAt: 'desc' },
    });

    // Calcular totais por forma de pagamento
    let totalDinheiro = 0;
    let totalPix = 0;
    let totalDebito = 0;
    let totalCredito = 0;
    let totalCortesias = 0;

    vendas.forEach((venda) => {
      venda.Transaction.forEach((transaction) => {
        const method = transaction.paymentMethod.toLowerCase();
        const amount = transaction.amount;

        if (method === 'dinheiro' || method === 'money') {
          totalDinheiro += amount;
        } else if (method === 'pix') {
          totalPix += amount;
        } else if (method === 'debito' || method === 'debit') {
          totalDebito += amount;
        } else if (method === 'credito' || method === 'credit') {
          totalCredito += amount;
        }
      });

      // Verificar se é cortesia (total = 0)
      if (venda.total === 0) {
        totalCortesias += venda.OrderItem.reduce((sum, item) => sum + item.price * item.quantity, 0);
      }
    });

    const totalVendido = vendas.reduce((sum, v) => sum + v.total, 0);
    const totalCancelado = cancelamentos.reduce((sum, c) => sum + c.total, 0);

    return {
      totalDinheiro,
      totalPix,
      totalDebito,
      totalCredito,
      totalCortesias,
      totalVendido,
      totalCancelado,
      quantidadeVendas: vendas.length,
      quantidadeCancela: cancelamentos.length,
      vendas,
      cancelamentos,
    };
  }

  /**
   * Fecha o caixa do turno atual
   */
  static async fecharCaixa(userId: string, observacoes?: string) {
    const caixa = await this.getCaixaAberto(userId);
    const resumo = await this.getResumoTurno(userId);

    const fechado = await prisma.fechamentoCaixa.update({
      where: { id: caixa.id },
      data: {
        status: 'FECHADO',
        dataFechamento: new Date(),
        totalDinheiro: resumo.totalDinheiro,
        totalPix: resumo.totalPix,
        totalDebito: resumo.totalDebito,
        totalCredito: resumo.totalCredito,
        totalCortesias: resumo.totalCortesias,
        totalVendido: resumo.totalVendido,
        totalCancelado: resumo.totalCancelado,
        quantidadeVendas: resumo.quantidadeVendas,
        quantidadeCancela: resumo.quantidadeCancela,
        observacoes,
      },
    });

    return { fechamento: fechado, resumo };
  }

  /**
   * Lista histórico de fechamentos
   */
  static async listarFechamentos(
    userId?: string,
    startDate?: Date,
    endDate?: Date,
    limit: number = 50
  ) {
    return prisma.fechamentoCaixa.findMany({
      where: {
        ...(userId ? { userId } : {}),
        status: 'FECHADO',
        ...(startDate && endDate
          ? { dataFechamento: { gte: startDate, lte: endDate } }
          : {}),
      },
      include: {
        User: {
          select: { id: true, name: true, email: true },
        },
      },
      orderBy: { dataFechamento: 'desc' },
      take: limit,
    });
  }

  /**
   * Busca detalhes de um fechamento específico
   */
  static async getFechamento(fechamentoId: string) {
    const fechamento = await prisma.fechamentoCaixa.findUnique({
      where: { id: fechamentoId },
      include: {
        User: {
          select: { id: true, name: true, email: true },
        },
      },
    });

    if (!fechamento) {
      throw new Error('Fechamento não encontrado');
    }

    // Buscar vendas do período
    const vendas = await prisma.order.findMany({
      where: {
        userId: fechamento.userId,
        status: 'PAID',
        createdAt: {
          gte: fechamento.dataAbertura,
          ...(fechamento.dataFechamento
            ? { lte: fechamento.dataFechamento }
            : {}),
        },
      },
      include: {
        OrderItem: {
          include: {
            Ticket: true,
          },
        },
        Transaction: true,
      },
    });

    return { fechamento, vendas };
  }
}
