import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

export interface RelatorioVendasPeriodo {
  periodo: string;
  totalVendido: number;
  quantidadeVendas: number;
  quantidadeIngressos: number;
  ticketMedio: number;
  totalCancelado: number;
  quantidadeCancelamentos: number;
  porFormaPagamento: {
    dinheiro: number;
    pix: number;
    debito: number;
    credito: number;
  };
}

export interface RelatorioVisitantesPorHora {
  hora: number;
  quantidade: number;
  percentual: number;
}

export interface RelatorioTributario {
  periodo: string;
  totalBruto: number;
  totalCancelamentos: number;
  totalLiquido: number;
  quantidadeNFEmitidas: number;
  quantidadeNFCanceladas: number;
  quantidadeCortesias: number;
  valorCortesias: number;
  baseCalculoICMS: number;
  porTipoIngresso: Array<{
    tipo: string;
    quantidade: number;
    valor: number;
  }>;
}

export class ReportsService {
  /**
   * Relatório de vendas por período
   */
  static async getRelatorioVendas(
    startDate: Date,
    endDate: Date,
    agruparPor: 'dia' | 'semana' | 'mes' = 'dia'
  ): Promise<RelatorioVendasPeriodo[]> {
    const orders = await prisma.order.findMany({
      where: {
        createdAt: {
          gte: startDate,
          lte: endDate,
        },
        status: { in: ['PAID', 'CANCELED'] },
      },
      include: {
        Transaction: true,
        OrderItem: {
          include: {
            Ticket: true,
            TicketInstance: true,
          },
        },
      },
      orderBy: { createdAt: 'asc' },
    });

    console.log(`[ReportsService] Encontrados ${orders.length} pedidos entre ${startDate.toISOString()} e ${endDate.toISOString()}`);
    console.log('[ReportsService] Status dos pedidos:', orders.map(o => ({ id: o.id, status: o.status, createdAt: o.createdAt })));

    // Agrupar por período
    const grupos = new Map<string, typeof orders>();

    orders.forEach((order) => {
      const date = new Date(order.createdAt);
      let key: string;

      if (agruparPor === 'dia') {
        key = date.toISOString().split('T')[0]; // YYYY-MM-DD
      } else if (agruparPor === 'semana') {
        const firstDay = new Date(date);
        firstDay.setDate(date.getDate() - date.getDay());
        key = firstDay.toISOString().split('T')[0];
      } else {
        key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
      }

      if (!grupos.has(key)) {
        grupos.set(key, []);
      }
      grupos.get(key)!.push(order);
    });

    // Processar cada grupo
    const relatorio: RelatorioVendasPeriodo[] = [];

    grupos.forEach((ordersGrupo, periodo) => {
      const vendas = ordersGrupo.filter((o) => o.status === 'PAID');
      const cancelamentos = ordersGrupo.filter((o) => o.status === 'CANCELED');

      const totalVendido = vendas.reduce((sum, o) => sum + o.total, 0);
      const totalCancelado = cancelamentos.reduce((sum, o) => sum + o.total, 0);
      const quantidadeIngressos = vendas.reduce(
        (sum, o) =>
          sum +
          o.OrderItem.reduce(
            (s, item) => s + item.TicketInstance.length,
            0
          ),
        0
      );

      const ticketMedio = vendas.length > 0 ? totalVendido / vendas.length : 0;

      // Calcular por forma de pagamento
      const porFormaPagamento = {
        dinheiro: 0,
        pix: 0,
        debito: 0,
        credito: 0,
      };

      vendas.forEach((venda) => {
        venda.Transaction.forEach((transaction) => {
          const method = transaction.paymentMethod.toUpperCase();
          console.log(`[ReportsService] Forma de pagamento: "${transaction.paymentMethod}" (uppercase: "${method}"), Valor: ${transaction.amount}`);
          
          if (method === 'DINHEIRO') {
            porFormaPagamento.dinheiro += transaction.amount;
          } else if (method === 'PIX') {
            porFormaPagamento.pix += transaction.amount;
          } else if (method === 'DEBITO') {
            porFormaPagamento.debito += transaction.amount;
          } else if (method === 'CREDITO') {
            porFormaPagamento.credito += transaction.amount;
          }
        });
      });

      relatorio.push({
        periodo,
        totalVendido,
        quantidadeVendas: vendas.length,
        quantidadeIngressos,
        ticketMedio,
        totalCancelado,
        quantidadeCancelamentos: cancelamentos.length,
        porFormaPagamento,
      });
    });

    return relatorio.sort((a, b) => a.periodo.localeCompare(b.periodo));
  }

  /**
   * Relatório de visitantes por hora (curva de demanda)
   */
  static async getRelatorioVisitantesPorHora(
    startDate: Date,
    endDate: Date
  ): Promise<RelatorioVisitantesPorHora[]> {
    const checkIns = await prisma.ticketInstance.findMany({
      where: {
        checkInAt: {
          gte: startDate,
          lte: endDate,
        },
        status: 'USED',
      },
      select: {
        checkInAt: true,
      },
    });

    // Agrupar por hora
    const porHora = new Map<number, number>();
    for (let h = 0; h < 24; h++) {
      porHora.set(h, 0);
    }

    checkIns.forEach((checkIn) => {
      if (checkIn.checkInAt) {
        const hora = new Date(checkIn.checkInAt).getHours();
        porHora.set(hora, (porHora.get(hora) || 0) + 1);
      }
    });

    const total = checkIns.length;
    const relatorio: RelatorioVisitantesPorHora[] = [];

    porHora.forEach((quantidade, hora) => {
      relatorio.push({
        hora,
        quantidade,
        percentual: total > 0 ? (quantidade / total) * 100 : 0,
      });
    });

    return relatorio.sort((a, b) => a.hora - b.hora);
  }

  /**
   * Relatório tributário para contador
   */
  static async getRelatorioTributario(
    startDate: Date,
    endDate: Date
  ): Promise<RelatorioTributario> {
    const periodo = `${startDate.toLocaleDateString('pt-BR')} a ${endDate.toLocaleDateString('pt-BR')}`;

    // Buscar todas as vendas do período
    const vendas = await prisma.order.findMany({
      where: {
        createdAt: { gte: startDate, lte: endDate },
        status: 'PAID',
      },
      include: {
        OrderItem: {
          include: {
            Ticket: true,
          },
        },
        MovimentacaoFiscal: true,
      },
    });

    // Buscar cancelamentos
    const cancelamentos = await prisma.order.findMany({
      where: {
        canceledAt: { gte: startDate, lte: endDate },
        status: 'CANCELED',
      },
      include: {
        OrderItem: {
          include: {
            Ticket: true,
          },
        },
        MovimentacaoFiscal: true,
      },
    });

    // Buscar cortesias (usuário sistema)
    const systemUser = await prisma.user.findUnique({
      where: { email: 'sistema@cortesia.local' },
    });

    const cortesias = systemUser
      ? await prisma.order.findMany({
          where: {
            userId: systemUser.id,
            createdAt: { gte: startDate, lte: endDate },
            total: 0,
          },
          include: {
            OrderItem: {
              include: {
                Ticket: true,
              },
            },
          },
        })
      : [];

    const totalBruto = vendas.reduce((sum, v) => sum + v.total, 0);
    const totalCancelamentos = cancelamentos.reduce((sum, c) => sum + c.total, 0);
    const totalLiquido = totalBruto - totalCancelamentos;

    const quantidadeNFEmitidas = vendas.filter(
      (v) =>
        v.MovimentacaoFiscal &&
        (v.MovimentacaoFiscal.status === 'ENVIADO' ||
          v.MovimentacaoFiscal.status === 'PROCESSANDO')
    ).length;

    const quantidadeNFCanceladas = cancelamentos.filter(
      (c) =>
        c.MovimentacaoFiscal &&
        c.MovimentacaoFiscal.status === 'CANCELAMENTO_PENDENTE'
    ).length;

    const valorCortesias = cortesias.reduce(
      (sum, c) =>
        sum +
        c.OrderItem.reduce((s, item) => s + item.price * item.quantity, 0),
      0
    );

    // Agrupar por tipo de ingresso
    const porTipoMap = new Map<
      string,
      { quantidade: number; valor: number }
    >();

    vendas.forEach((venda) => {
      venda.OrderItem.forEach((item) => {
        if (item.Ticket) {
          const tipo = item.Ticket.name;
          const existing = porTipoMap.get(tipo) || {
            quantidade: 0,
            valor: 0,
          };
          porTipoMap.set(tipo, {
            quantidade: existing.quantidade + item.quantity,
            valor: existing.valor + item.price * item.quantity,
          });
        }
      });
    });

    const porTipoIngresso = Array.from(porTipoMap.entries()).map(
      ([tipo, data]) => ({
        tipo,
        quantidade: data.quantidade,
        valor: data.valor,
      })
    );

    return {
      periodo,
      totalBruto,
      totalCancelamentos,
      totalLiquido,
      quantidadeNFEmitidas,
      quantidadeNFCanceladas,
      quantidadeCortesias: cortesias.length,
      valorCortesias,
      baseCalculoICMS: totalLiquido, // Simplificado - ajustar conforme legislação
      porTipoIngresso,
    };
  }

  /**
   * Relatório de vendas por operador
   */
  static async getRelatorioVendasPorOperador(
    startDate: Date,
    endDate: Date
  ) {
    const vendas = await prisma.order.findMany({
      where: {
        createdAt: { gte: startDate, lte: endDate },
        status: 'PAID',
      },
      include: {
        User: {
          select: { id: true, name: true, email: true, role: true },
        },
        OrderItem: {
          include: {
            TicketInstance: true,
          },
        },
      },
    });

    // Agrupar por operador
    const porOperador = new Map<
      string,
      {
        nome: string;
        email: string;
        role: string;
        quantidadeVendas: number;
        totalVendido: number;
        quantidadeIngressos: number;
      }
    >();

    vendas.forEach((venda) => {
      const userId = venda.User.id;
      const existing = porOperador.get(userId) || {
        nome: venda.User.name,
        email: venda.User.email,
        role: venda.User.role,
        quantidadeVendas: 0,
        totalVendido: 0,
        quantidadeIngressos: 0,
      };

      const ingressos = venda.OrderItem.reduce(
        (sum, item) => sum + item.TicketInstance.length,
        0
      );

      porOperador.set(userId, {
        ...existing,
        quantidadeVendas: existing.quantidadeVendas + 1,
        totalVendido: existing.totalVendido + venda.total,
        quantidadeIngressos: existing.quantidadeIngressos + ingressos,
      });
    });

    return Array.from(porOperador.values()).sort(
      (a, b) => b.totalVendido - a.totalVendido
    );
  }
}
