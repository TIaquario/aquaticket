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

export interface RelatorioVendasCategoria {
  categoria: string;
  quantidadeVendas: number;
  quantidadeIngressos: number;
  totalVendido: number;
  ticketMedio: number;
}

export interface RelatorioOperadorTurno {
  operadorId: string;
  operadorNome: string;
  operadorEmail: string;
  role: string;
  data: string;
  turno: 'MADRUGADA' | 'MANHA' | 'TARDE' | 'NOITE';
  quantidadeVendas: number;
  quantidadeCancelamentos: number;
  quantidadeIngressos: number;
  totalVendido: number;
  totalCancelado: number;
  totalLiquido: number;
}

export class ReportsService {
  private static resolveTurno(date: Date): RelatorioOperadorTurno['turno'] {
    const hour = date.getHours();
    if (hour < 6) return 'MADRUGADA';
    if (hour < 12) return 'MANHA';
    if (hour < 18) return 'TARDE';
    return 'NOITE';
  }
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

  static async getRelatorioOperadorTurno(
    startDate: Date,
    endDate: Date
  ): Promise<RelatorioOperadorTurno[]> {
    const orders = await prisma.order.findMany({
      where: {
        createdAt: { gte: startDate, lte: endDate },
        status: { in: ['PAID', 'CANCELED'] },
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
      orderBy: { createdAt: 'asc' },
    });

    const grouped = new Map<string, RelatorioOperadorTurno>();

    for (const order of orders) {
      const createdAt = new Date(order.createdAt);
      const data = createdAt.toISOString().slice(0, 10);
      const turno = this.resolveTurno(createdAt);
      const key = `${order.User.id}:${data}:${turno}`;

      const ingressos = order.OrderItem.reduce(
        (sum, item) => sum + item.TicketInstance.length,
        0
      );

      const current =
        grouped.get(key) ||
        {
          operadorId: order.User.id,
          operadorNome: order.User.name,
          operadorEmail: order.User.email,
          role: order.User.role,
          data,
          turno,
          quantidadeVendas: 0,
          quantidadeCancelamentos: 0,
          quantidadeIngressos: 0,
          totalVendido: 0,
          totalCancelado: 0,
          totalLiquido: 0,
        };

      if (order.status === 'PAID') {
        current.quantidadeVendas += 1;
        current.quantidadeIngressos += ingressos;
        current.totalVendido += order.total;
      } else if (order.status === 'CANCELED') {
        current.quantidadeCancelamentos += 1;
        current.totalCancelado += order.total;
      }
      current.totalLiquido = current.totalVendido - current.totalCancelado;

      grouped.set(key, current);
    }

    return Array.from(grouped.values()).sort((a, b) => {
      if (a.data === b.data) {
        if (a.turno === b.turno) return b.totalLiquido - a.totalLiquido;
        return a.turno.localeCompare(b.turno);
      }
      return a.data.localeCompare(b.data);
    });
  }

  static async getRelatorioVendasPorCategoria(
    startDate: Date,
    endDate: Date
  ): Promise<RelatorioVendasCategoria[]> {
    const vendas = await prisma.order.findMany({
      where: {
        createdAt: { gte: startDate, lte: endDate },
        status: 'PAID',
      },
      include: {
        OrderItem: {
          include: {
            Ticket: true,
            TicketInstance: true,
          },
        },
      },
    });

    const porCategoria = new Map<
      string,
      { quantidadeVendas: number; quantidadeIngressos: number; totalVendido: number }
    >();

    vendas.forEach((venda) => {
      const porCategoriaNaVenda = new Map<string, { ingressos: number; valor: number }>();
      venda.OrderItem.forEach((item) => {
        const categoria = (item.Ticket?.category || 'Sem categoria').trim() || 'Sem categoria';
        const existing = porCategoriaNaVenda.get(categoria) || { ingressos: 0, valor: 0 };
        porCategoriaNaVenda.set(categoria, {
          ingressos: existing.ingressos + item.TicketInstance.length,
          valor: existing.valor + item.price * item.quantity,
        });
      });

      porCategoriaNaVenda.forEach((categoriaVenda, categoria) => {
        const existing = porCategoria.get(categoria) || {
          quantidadeVendas: 0,
          quantidadeIngressos: 0,
          totalVendido: 0,
        };
        porCategoria.set(categoria, {
          quantidadeVendas: existing.quantidadeVendas + 1,
          quantidadeIngressos: existing.quantidadeIngressos + categoriaVenda.ingressos,
          totalVendido: existing.totalVendido + categoriaVenda.valor,
        });
      });
    });

    return Array.from(porCategoria.entries())
      .map(([categoria, data]) => ({
        categoria,
        quantidadeVendas: data.quantidadeVendas,
        quantidadeIngressos: data.quantidadeIngressos,
        totalVendido: data.totalVendido,
        ticketMedio: data.quantidadeVendas > 0 ? data.totalVendido / data.quantidadeVendas : 0,
      }))
      .sort((a, b) => b.totalVendido - a.totalVendido);
  }
}
