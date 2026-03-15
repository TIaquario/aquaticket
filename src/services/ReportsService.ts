import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();
const REPORTS_TIMEZONE = process.env.CHECKIN_TIMEZONE?.trim() || 'America/Sao_Paulo';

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

    const hourFormatter = new Intl.DateTimeFormat('en-GB', {
      timeZone: REPORTS_TIMEZONE,
      hour: '2-digit',
      hour12: false,
    });

    checkIns.forEach((checkIn) => {
      if (checkIn.checkInAt) {
        const hora = Number(hourFormatter.format(new Date(checkIn.checkInAt)));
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

  static async getLegacyReport(report: string, startDate: Date, endDate: Date): Promise<unknown> {
    const key = (report || '').trim().toLowerCase();

    if (key === 'vendas') {
      return this.getRelatorioVendas(startDate, endDate, 'dia');
    }
    if (key === 'visitantes-hora') {
      return this.getRelatorioVisitantesPorHora(startDate, endDate);
    }
    if (key === 'tributario') {
      return this.getRelatorioTributario(startDate, endDate);
    }
    if (key === 'vendas-operador') {
      return this.getRelatorioVendasPorOperador(startDate, endDate);
    }
    if (key === 'vendas-categoria') {
      return this.getRelatorioVendasPorCategoria(startDate, endDate);
    }
    if (key === 'operador-turno') {
      return this.getRelatorioOperadorTurno(startDate, endDate);
    }

    if (key === 'resumo-geral' || key === 'resumo-vendas') {
      const vendas = await this.getRelatorioVendas(startDate, endDate, 'dia');
      const totalVendido = vendas.reduce((sum, item) => sum + item.totalVendido, 0);
      const totalCancelado = vendas.reduce((sum, item) => sum + item.totalCancelado, 0);
      const quantidadeVendas = vendas.reduce((sum, item) => sum + item.quantidadeVendas, 0);
      const quantidadeIngressos = vendas.reduce((sum, item) => sum + item.quantidadeIngressos, 0);
      const ticketMedio = quantidadeVendas > 0 ? totalVendido / quantidadeVendas : 0;
      return {
        periodo: {
          inicio: startDate.toISOString(),
          fim: endDate.toISOString(),
        },
        kpis: {
          totalVendido,
          totalCancelado,
          totalLiquido: totalVendido - totalCancelado,
          quantidadeVendas,
          quantidadeIngressos,
          ticketMedio,
        },
        serie: vendas,
      };
    }

    if (key === 'receita-cupom-desconto' || key === 'vendas-por-cupom-desconto' || key === 'vendas-por-codigo-promocional') {
      return prisma.$queryRawUnsafe<Array<{
        cupom: string;
        pedidos: number;
        ingressos: number;
        descontoTotal: number;
        receitaLiquida: number;
      }>>(
        `
          SELECT
            COALESCE(NULLIF(TRIM(co."couponCode"), ''), 'SEM_CUPOM') AS "cupom",
            COUNT(DISTINCT o.id)::int AS "pedidos",
            COALESCE(SUM(oi.quantity), 0)::int AS "ingressos",
            COALESCE(SUM(co.discount), 0)::float AS "descontoTotal",
            COALESCE(SUM(o.total), 0)::float AS "receitaLiquida"
          FROM "Order" o
          LEFT JOIN "CustomerOrder" co ON co."orderId" = o.id
          LEFT JOIN "OrderItem" oi ON oi."orderId" = o.id
          WHERE o.status = 'PAID'
            AND o."createdAt" >= $1
            AND o."createdAt" <= $2
          GROUP BY 1
          ORDER BY "receitaLiquida" DESC, "pedidos" DESC
        `,
        startDate,
        endDate
      );
    }

    if (key === 'padrao-de-carrinho') {
      const resumo = await prisma.$queryRawUnsafe<Array<{
        pedidos: number;
        mediaItensPorPedido: number;
        medianaItensPorPedido: number;
        ticketMedio: number;
        receitaTotal: number;
      }>>(
        `
          WITH pedidos AS (
            SELECT
              o.id,
              o.total,
              COALESCE(SUM(oi.quantity), 0)::int AS item_count
            FROM "Order" o
            LEFT JOIN "OrderItem" oi ON oi."orderId" = o.id
            WHERE o.status = 'PAID'
              AND o."createdAt" >= $1
              AND o."createdAt" <= $2
            GROUP BY o.id, o.total
          )
          SELECT
            COUNT(*)::int AS pedidos,
            COALESCE(AVG(item_count), 0)::float AS "mediaItensPorPedido",
            COALESCE(PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY item_count), 0)::float AS "medianaItensPorPedido",
            COALESCE(AVG(total), 0)::float AS "ticketMedio",
            COALESCE(SUM(total), 0)::float AS "receitaTotal"
          FROM pedidos
        `,
        startDate,
        endDate
      );

      const faixas = await prisma.$queryRawUnsafe<Array<{
        faixa: string;
        pedidos: number;
        receita: number;
      }>>(
        `
          WITH pedidos AS (
            SELECT
              o.id,
              o.total,
              COALESCE(SUM(oi.quantity), 0)::int AS item_count
            FROM "Order" o
            LEFT JOIN "OrderItem" oi ON oi."orderId" = o.id
            WHERE o.status = 'PAID'
              AND o."createdAt" >= $1
              AND o."createdAt" <= $2
            GROUP BY o.id, o.total
          )
          SELECT
            CASE
              WHEN item_count <= 1 THEN '1 item'
              WHEN item_count = 2 THEN '2 itens'
              WHEN item_count = 3 THEN '3 itens'
              WHEN item_count BETWEEN 4 AND 5 THEN '4-5 itens'
              ELSE '6+ itens'
            END AS faixa,
            COUNT(*)::int AS pedidos,
            COALESCE(SUM(total), 0)::float AS receita
          FROM pedidos
          GROUP BY 1
          ORDER BY pedidos DESC, receita DESC
        `,
        startDate,
        endDate
      );

      return {
        resumo: resumo[0] || {
          pedidos: 0,
          mediaItensPorPedido: 0,
          medianaItensPorPedido: 0,
          ticketMedio: 0,
          receitaTotal: 0,
        },
        faixas,
      };
    }

    if (key === 'predicao-de-visitacao' || key === 'previsao-de-publico') {
      const historico = await prisma.$queryRawUnsafe<Array<{
        dia: Date;
        diaSemana: number;
        visitantes: number;
      }>>(
        `
          SELECT
            DATE(ti."checkInAt") AS dia,
            EXTRACT(DOW FROM ti."checkInAt")::int AS "diaSemana",
            COUNT(*)::int AS visitantes
          FROM "TicketInstance" ti
          WHERE ti.status = 'USED'
            AND ti."checkInAt" IS NOT NULL
            AND ti."checkInAt" >= $1
            AND ti."checkInAt" <= $2
          GROUP BY 1, 2
          ORDER BY dia ASC
        `,
        startDate,
        endDate
      );

      const avgByWeekday = new Map<number, number[]>();
      for (let i = 0; i < 7; i++) avgByWeekday.set(i, []);
      historico.forEach((row) => {
        avgByWeekday.get(Number(row.diaSemana))!.push(Number(row.visitantes || 0));
      });

      const mediaPorDiaSemana = (dow: number) => {
        const values = avgByWeekday.get(dow) || [];
        if (!values.length) return 0;
        return values.reduce((sum, v) => sum + v, 0) / values.length;
      };

      const previsao: Array<{ data: string; diaSemana: number; visitantesPrevistos: number }> = [];
      const base = new Date(endDate);
      for (let i = 1; i <= 7; i++) {
        const d = new Date(base);
        d.setDate(base.getDate() + i);
        const dow = d.getDay();
        previsao.push({
          data: d.toISOString().slice(0, 10),
          diaSemana: dow,
          visitantesPrevistos: Math.round(mediaPorDiaSemana(dow)),
        });
      }

      return {
        historico,
        previsao,
      };
    }

    if (key === 'horario-de-vendas') {
      return prisma.$queryRawUnsafe<Array<{
        hora: number;
        pedidos: number;
        ingressos: number;
        valorTotal: number;
      }>>(
        `
          SELECT
            EXTRACT(HOUR FROM o."createdAt")::int AS hora,
            COUNT(DISTINCT o.id)::int AS pedidos,
            COALESCE(SUM(oi.quantity), 0)::int AS ingressos,
            COALESCE(SUM(o.total), 0)::float AS "valorTotal"
          FROM "Order" o
          LEFT JOIN "OrderItem" oi ON oi."orderId" = o.id
          WHERE o.status = 'PAID'
            AND o."createdAt" >= $1
            AND o."createdAt" <= $2
          GROUP BY 1
          ORDER BY hora ASC
        `,
        startDate,
        endDate
      );
    }

    if (key === 'ranking-de-vendedores') {
      return this.getRelatorioVendasPorOperador(startDate, endDate);
    }

    if (key === 'ranking-de-parceiros') {
      return prisma.$queryRawUnsafe<Array<{
        parceiro: string;
        pedidos: number;
        ingressos: number;
        valorTotal: number;
      }>>(
        `
          SELECT
            COALESCE(NULLIF(TRIM(co."couponCode"), ''), 'SEM_PARCEIRO') AS parceiro,
            COUNT(DISTINCT o.id)::int AS pedidos,
            COALESCE(SUM(oi.quantity), 0)::int AS ingressos,
            COALESCE(SUM(o.total), 0)::float AS "valorTotal"
          FROM "Order" o
          LEFT JOIN "CustomerOrder" co ON co."orderId" = o.id
          LEFT JOIN "OrderItem" oi ON oi."orderId" = o.id
          WHERE o.status = 'PAID'
            AND o."createdAt" >= $1
            AND o."createdAt" <= $2
          GROUP BY 1
          ORDER BY "valorTotal" DESC, pedidos DESC
        `,
        startDate,
        endDate
      );
    }

    if (key === 'ingressos-emitidos-por-grupo-categoria') {
      return prisma.$queryRawUnsafe<Array<{
        categoria: string;
        ingresso: string;
        emitidos: number;
        utilizados: number;
      }>>(
        `
          SELECT
            COALESCE(NULLIF(TRIM(t.category), ''), 'Sem categoria') AS categoria,
            t.name AS ingresso,
            COUNT(ti.id)::int AS emitidos,
            COUNT(*) FILTER (WHERE ti.status = 'USED')::int AS utilizados
          FROM "TicketInstance" ti
          INNER JOIN "OrderItem" oi ON oi.id = ti."orderItemId"
          INNER JOIN "Ticket" t ON t.id = oi."ticketId"
          INNER JOIN "Order" o ON o.id = oi."orderId"
          WHERE o.status = 'PAID'
            AND o."createdAt" >= $1
            AND o."createdAt" <= $2
          GROUP BY 1, 2
          ORDER BY categoria ASC, emitidos DESC
        `,
        startDate,
        endDate
      );
    }

    if (key === 'origem-do-visitante') {
      return prisma.$queryRawUnsafe<Array<{
        origem: string;
        pedidos: number;
        ingressos: number;
        valorTotal: number;
      }>>(
        `
          SELECT
            CASE
              WHEN co.id IS NOT NULL THEN 'SITE'
              WHEN UPPER(u.role::text) = 'CASHIER' THEN 'PDV'
              WHEN UPPER(u.role::text) = 'GATE' THEN 'PORTARIA'
              ELSE 'INTERNO'
            END AS origem,
            COUNT(DISTINCT o.id)::int AS pedidos,
            COALESCE(SUM(oi.quantity), 0)::int AS ingressos,
            COALESCE(SUM(o.total), 0)::float AS "valorTotal"
          FROM "Order" o
          INNER JOIN "User" u ON u.id = o."userId"
          LEFT JOIN "CustomerOrder" co ON co."orderId" = o.id
          LEFT JOIN "OrderItem" oi ON oi."orderId" = o.id
          WHERE o.status = 'PAID'
            AND o."createdAt" >= $1
            AND o."createdAt" <= $2
          GROUP BY 1
          ORDER BY "valorTotal" DESC, pedidos DESC
        `,
        startDate,
        endDate
      );
    }

    if (key === 'vendas-por-ponto-venda-usuario') {
      return prisma.$queryRawUnsafe<Array<{
        pontoVenda: string;
        usuario: string;
        email: string;
        pedidos: number;
        ingressos: number;
        valorTotal: number;
      }>>(
        `
          SELECT
            CASE
              WHEN co.id IS NOT NULL THEN 'SITE'
              WHEN UPPER(u.role::text) = 'CASHIER' THEN 'PDV'
              WHEN UPPER(u.role::text) = 'GATE' THEN 'PORTARIA'
              ELSE 'INTERNO'
            END AS "pontoVenda",
            u.name AS usuario,
            u.email AS email,
            COUNT(DISTINCT o.id)::int AS pedidos,
            COALESCE(SUM(oi.quantity), 0)::int AS ingressos,
            COALESCE(SUM(o.total), 0)::float AS "valorTotal"
          FROM "Order" o
          INNER JOIN "User" u ON u.id = o."userId"
          LEFT JOIN "CustomerOrder" co ON co."orderId" = o.id
          LEFT JOIN "OrderItem" oi ON oi."orderId" = o.id
          WHERE o.status = 'PAID'
            AND o."createdAt" >= $1
            AND o."createdAt" <= $2
          GROUP BY 1, 2, 3
          ORDER BY "valorTotal" DESC, pedidos DESC
        `,
        startDate,
        endDate
      );
    }

    if (key === 'faturamento-por-meio-venda') {
      return prisma.$queryRawUnsafe<Array<{
        meio: string;
        transacoes: number;
        valorTotal: number;
      }>>(
        `
          SELECT
            COALESCE(NULLIF(TRIM(UPPER(t."paymentMethod")), ''), 'OUTROS') AS meio,
            COUNT(*)::int AS transacoes,
            COALESCE(SUM(t.amount), 0)::float AS "valorTotal"
          FROM "Transaction" t
          INNER JOIN "Order" o ON o.id = t."orderId"
          WHERE o.status = 'PAID'
            AND t."createdAt" >= $1
            AND t."createdAt" <= $2
          GROUP BY 1
          ORDER BY "valorTotal" DESC
        `,
        startDate,
        endDate
      );
    }

    if (key === 'detalhamento-de-receita-reconhecida') {
      return prisma.$queryRawUnsafe<Array<{
        pedidoId: string;
        data: Date;
        cliente: string;
        cupom: string;
        subtotal: number;
        desconto: number;
        totalReconhecido: number;
      }>>(
        `
          SELECT
            o.id AS "pedidoId",
            o."createdAt" AS data,
            COALESCE(c.name, u.name, 'Consumidor final') AS cliente,
            COALESCE(NULLIF(TRIM(co."couponCode"), ''), '-') AS cupom,
            COALESCE(SUM(oi.price * oi.quantity), 0)::float AS subtotal,
            COALESCE(co.discount, 0)::float AS desconto,
            o.total::float AS "totalReconhecido"
          FROM "Order" o
          INNER JOIN "User" u ON u.id = o."userId"
          LEFT JOIN "CustomerOrder" co ON co."orderId" = o.id
          LEFT JOIN "Customer" c ON c.id = co."customerId"
          LEFT JOIN "OrderItem" oi ON oi."orderId" = o.id
          WHERE o.status = 'PAID'
            AND o."createdAt" >= $1
            AND o."createdAt" <= $2
          GROUP BY o.id, o."createdAt", c.name, u.name, co."couponCode", co.discount
          ORDER BY o."createdAt" DESC
        `,
        startDate,
        endDate
      );
    }

    if (key === 'detalhamento-de-vendas') {
      return prisma.$queryRawUnsafe<Array<{
        pedidoId: string;
        data: Date;
        ingresso: string;
        categoria: string;
        quantidade: number;
        precoUnitario: number;
        valorTotal: number;
        operador: string;
        formaPagamentoDetalhada: string;
      }>>(
        `
          SELECT
            o.id AS "pedidoId",
            o."createdAt" AS data,
            COALESCE(t.name, 'Produto') AS ingresso,
            COALESCE(NULLIF(TRIM(t.category), ''), 'Sem categoria') AS categoria,
            oi.quantity::int AS quantidade,
            oi.price::float AS "precoUnitario",
            (oi.price * oi.quantity)::float AS "valorTotal",
            u.name AS operador,
            COALESCE(pay."formaPagamentoDetalhada", 'SEM_TRANSACAO') AS "formaPagamentoDetalhada"
          FROM "OrderItem" oi
          INNER JOIN "Order" o ON o.id = oi."orderId"
          INNER JOIN "User" u ON u.id = o."userId"
          LEFT JOIN "Ticket" t ON t.id = oi."ticketId"
          LEFT JOIN LATERAL (
            SELECT STRING_AGG(
              CONCAT(
                COALESCE(NULLIF(TRIM(UPPER(tx."paymentMethod")), ''), 'OUTROS'),
                ' R$ ',
                TO_CHAR(tx.amount::numeric, 'FM999999990.00')
              ),
              ' + '
              ORDER BY tx."createdAt" ASC
            ) AS "formaPagamentoDetalhada"
            FROM "Transaction" tx
            WHERE tx."orderId" = o.id
          ) pay ON true
          WHERE o.status = 'PAID'
            AND o."createdAt" >= $1
            AND o."createdAt" <= $2
          ORDER BY o."createdAt" DESC, oi.id ASC
        `,
        startDate,
        endDate
      );
    }

    throw new Error(`Relatorio legado nao suportado: ${report}`);
  }
}
