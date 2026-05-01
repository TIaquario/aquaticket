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
  totalSuprimentos: number;
  totalSangrias: number;
  totalAjustesPositivos: number;
  totalAjustesNegativos: number;
  saldoDinheiroEsperado: number;
  vendas: any[];
  cancelamentos: any[];
  movimentacoes: CaixaMovimentacao[];
}

export type CaixaMovimentacaoTipo =
  | 'SUPRIMENTO'
  | 'SANGRIA'
  | 'AJUSTE_POSITIVO'
  | 'AJUSTE_NEGATIVO';

export interface CaixaMovimentacao {
  id: string;
  fechamentoId: string;
  userId: string;
  tipo: CaixaMovimentacaoTipo;
  valor: number;
  descricao: string | null;
  createdAt: Date;
}

export interface CaixaConferenciaValores {
  dinheiroContado: number;
  pixContado: number;
  debitoContado: number;
  creditoContado: number;
}

type ClimaAbertura = 'SOL' | 'CHUVA' | 'NUBLADO';

export class FechamentoCaixaService {
  private static operationalTablesChecked = false;

  private static extractClimaAbertura(observacoes?: string | null): ClimaAbertura | null {
    const text = String(observacoes || '');
    const match = text.match(/clima abertura:\s*(sol|chuva|nublado)/i);
    if (!match?.[1]) return null;
    const clima = match[1].toUpperCase();
    return clima === 'SOL' || clima === 'CHUVA' || clima === 'NUBLADO' ? (clima as ClimaAbertura) : null;
  }

  private static mergeObservacoesFechamento(
    observacoesAbertura?: string | null,
    observacoesFechamento?: string | null
  ): string | null {
    const abertura = String(observacoesAbertura || '').trim();
    const fechamento = String(observacoesFechamento || '').trim();
    if (!abertura && !fechamento) return null;
    if (!abertura) return `Obs fechamento: ${fechamento}`;
    if (!fechamento) return abertura;
    return `${abertura} | Obs fechamento: ${fechamento}`;
  }

  private static async ensureOperationalTables() {
    if (this.operationalTablesChecked) return;

    const existing = await prisma.$queryRawUnsafe<
      Array<{
        movimentacoes: string | null;
        conferencia: string | null;
      }>
    >(`
      SELECT
        to_regclass('public.caixa_movimentacoes')::text AS movimentacoes,
        to_regclass('public.caixa_fechamento_conferencia')::text AS conferencia
    `);

    if (existing[0]?.movimentacoes && existing[0]?.conferencia) {
      this.operationalTablesChecked = true;
      return;
    }

    try {
      await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS "caixa_movimentacoes" (
          "id" TEXT NOT NULL,
          "fechamento_id" TEXT NOT NULL,
          "user_id" TEXT NOT NULL,
          "tipo" TEXT NOT NULL,
          "valor" DECIMAL(12,2) NOT NULL,
          "descricao" TEXT,
          "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
          CONSTRAINT "caixa_movimentacoes_pkey" PRIMARY KEY ("id")
        )
      `);

      await prisma.$executeRawUnsafe(`
        CREATE INDEX IF NOT EXISTS "idx_caixa_movimentacoes_fechamento"
        ON "caixa_movimentacoes" ("fechamento_id", "created_at" DESC)
      `);

      await prisma.$executeRawUnsafe(`
        CREATE INDEX IF NOT EXISTS "idx_caixa_movimentacoes_user"
        ON "caixa_movimentacoes" ("user_id", "created_at" DESC)
      `);

      await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS "caixa_fechamento_conferencia" (
          "id" TEXT NOT NULL,
          "fechamento_id" TEXT NOT NULL,
          "user_id" TEXT NOT NULL,
          "dinheiro_contado" DECIMAL(12,2) NOT NULL,
          "pix_contado" DECIMAL(12,2) NOT NULL,
          "debito_contado" DECIMAL(12,2) NOT NULL,
          "credito_contado" DECIMAL(12,2) NOT NULL,
          "dinheiro_esperado" DECIMAL(12,2) NOT NULL,
          "pix_esperado" DECIMAL(12,2) NOT NULL,
          "debito_esperado" DECIMAL(12,2) NOT NULL,
          "credito_esperado" DECIMAL(12,2) NOT NULL,
          "dinheiro_divergencia" DECIMAL(12,2) NOT NULL,
          "pix_divergencia" DECIMAL(12,2) NOT NULL,
          "debito_divergencia" DECIMAL(12,2) NOT NULL,
          "credito_divergencia" DECIMAL(12,2) NOT NULL,
          "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
          CONSTRAINT "caixa_fechamento_conferencia_pkey" PRIMARY KEY ("id")
        )
      `);

      await prisma.$executeRawUnsafe(`
        CREATE UNIQUE INDEX IF NOT EXISTS "caixa_fechamento_conferencia_fechamento_id_key"
        ON "caixa_fechamento_conferencia" ("fechamento_id")
      `);

      await prisma.$executeRawUnsafe(`
        DO $$
        BEGIN
          IF NOT EXISTS (
            SELECT 1 FROM pg_constraint WHERE conname = 'caixa_movimentacoes_fechamento_id_fkey'
          ) THEN
            ALTER TABLE "caixa_movimentacoes"
              ADD CONSTRAINT "caixa_movimentacoes_fechamento_id_fkey"
              FOREIGN KEY ("fechamento_id") REFERENCES "FechamentoCaixa"("id")
              ON DELETE CASCADE ON UPDATE CASCADE;
          END IF;
        END $$;
      `);

      await prisma.$executeRawUnsafe(`
        DO $$
        BEGIN
          IF NOT EXISTS (
            SELECT 1 FROM pg_constraint WHERE conname = 'caixa_fechamento_conferencia_fechamento_id_fkey'
          ) THEN
            ALTER TABLE "caixa_fechamento_conferencia"
              ADD CONSTRAINT "caixa_fechamento_conferencia_fechamento_id_fkey"
              FOREIGN KEY ("fechamento_id") REFERENCES "FechamentoCaixa"("id")
              ON DELETE CASCADE ON UPDATE CASCADE;
          END IF;
        END $$;
      `);
    } catch (error) {
      throw new Error(
        `[Caixa] Estrutura operacional ausente e não foi possível criar automaticamente. Execute "npx prisma migrate deploy". Detalhe: ${(error as Error).message}`
      );
    }

    this.operationalTablesChecked = true;
  }

  private static generateMovementId() {
    return `cxm_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  }

  private static generateConferenciaId() {
    return `cxc_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  }

  private static async getMovimentacoesByFechamento(fechamentoId: string): Promise<CaixaMovimentacao[]> {
    await this.ensureOperationalTables();
    const rows = await prisma.$queryRawUnsafe<
      Array<{
        id: string;
        fechamento_id: string;
        user_id: string;
        tipo: CaixaMovimentacaoTipo;
        valor: unknown;
        descricao: string | null;
        created_at: Date;
      }>
    >(
      `
      SELECT id, fechamento_id, user_id, tipo, valor, descricao, created_at
      FROM caixa_movimentacoes
      WHERE fechamento_id = $1
      ORDER BY created_at DESC
      `,
      fechamentoId
    );

    return rows.map((row) => ({
      id: row.id,
      fechamentoId: row.fechamento_id,
      userId: row.user_id,
      tipo: row.tipo,
      valor: Number(row.valor),
      descricao: row.descricao,
      createdAt: new Date(row.created_at),
    }));
  }
  /**
   * Busca ou cria o fechamento de caixa aberto do usuário
   */
  static async getCaixaAberto(userId: string) {
    return prisma.fechamentoCaixa.findFirst({
      where: {
        userId,
        status: 'ABERTO',
      },
      orderBy: { dataAbertura: 'desc' },
    });
  }

  static async getCaixasAbertosGlobais() {
    return prisma.fechamentoCaixa.findMany({
      where: { status: 'ABERTO' },
      include: {
        User: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
      },
      orderBy: { dataAbertura: 'asc' },
    });
  }

  static async ensureCaixaAberto(userId: string) {
    const caixa = await this.getCaixaAberto(userId);
    if (!caixa) {
      throw new Error('CAIXA_NAO_ABERTO');
    }
    return caixa;
  }

  static async abrirCaixa(userId: string, observacoes?: string, suprimentoAbertura: number = 0) {
    await this.ensureOperationalTables();
    const caixaAberto = await this.getCaixaAberto(userId);
    if (caixaAberto) {
      throw new Error('CAIXA_JA_ABERTO');
    }

    const caixasAbertosGlobais = await this.getCaixasAbertosGlobais();
    if (caixasAbertosGlobais.length > 0) {
      throw new Error('CAIXA_GLOBAL_JA_ABERTO');
    }

    if (!Number.isFinite(suprimentoAbertura) || suprimentoAbertura < 0) {
      throw new Error('SUPRIMENTO_ABERTURA_INVALIDO');
    }

    const caixa = await prisma.fechamentoCaixa.create({
      data: {
        userId,
        status: 'ABERTO',
        observacoes,
      },
    });

    if (suprimentoAbertura > 0) {
      await prisma.$executeRawUnsafe(
        `
        INSERT INTO caixa_movimentacoes (id, fechamento_id, user_id, tipo, valor, descricao, created_at)
        VALUES ($1, $2, $3, $4, $5, $6, NOW())
        `,
        this.generateMovementId(),
        caixa.id,
        userId,
        'SUPRIMENTO',
        Number(suprimentoAbertura.toFixed(2)),
        'Suprimento de abertura de caixa'
      );
    }

    return caixa;
  }

  /**
   * Gera resumo do turno atual
   */
  static async getResumoTurno(userId: string): Promise<ResumoTurno> {
    const caixa = await this.ensureCaixaAberto(userId);
    const movimentacoes = await this.getMovimentacoesByFechamento(caixa.id);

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
    const totalSuprimentos = movimentacoes
      .filter((m) => m.tipo === 'SUPRIMENTO')
      .reduce((acc, m) => acc + m.valor, 0);
    const totalSangrias = movimentacoes
      .filter((m) => m.tipo === 'SANGRIA')
      .reduce((acc, m) => acc + m.valor, 0);
    const totalAjustesPositivos = movimentacoes
      .filter((m) => m.tipo === 'AJUSTE_POSITIVO')
      .reduce((acc, m) => acc + m.valor, 0);
    const totalAjustesNegativos = movimentacoes
      .filter((m) => m.tipo === 'AJUSTE_NEGATIVO')
      .reduce((acc, m) => acc + m.valor, 0);
    const saldoDinheiroEsperado =
      totalDinheiro + totalSuprimentos + totalAjustesPositivos - totalSangrias - totalAjustesNegativos;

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
      totalSuprimentos,
      totalSangrias,
      totalAjustesPositivos,
      totalAjustesNegativos,
      saldoDinheiroEsperado,
      vendas,
      cancelamentos,
      movimentacoes,
    };
  }

  static async registrarMovimentacao(
    userId: string,
    tipo: CaixaMovimentacaoTipo,
    valor: number,
    descricao?: string
  ) {
    await this.ensureOperationalTables();
    if (!Number.isFinite(valor) || valor <= 0) {
      throw new Error('VALOR_INVALIDO');
    }

    const caixa = await this.ensureCaixaAberto(userId);
    const resumoAtual = await this.getResumoTurno(userId);
    const lowerCashTypes: CaixaMovimentacaoTipo[] = ['SANGRIA', 'AJUSTE_NEGATIVO'];

    if (lowerCashTypes.includes(tipo) && valor > resumoAtual.saldoDinheiroEsperado) {
      throw new Error('SALDO_DINHEIRO_INSUFICIENTE');
    }

    const id = this.generateMovementId();
    await prisma.$executeRawUnsafe(
      `
      INSERT INTO caixa_movimentacoes (id, fechamento_id, user_id, tipo, valor, descricao, created_at)
      VALUES ($1, $2, $3, $4, $5, $6, NOW())
      `,
      id,
      caixa.id,
      userId,
      tipo,
      Number(valor.toFixed(2)),
      descricao?.trim() || null
    );

    const updatedResumo = await this.getResumoTurno(userId);
    const movimentacoes = updatedResumo.movimentacoes;
    const movimentacao = movimentacoes.find((m) => m.id === id) || null;

    return {
      movimentacao,
      resumo: updatedResumo,
    };
  }

  static async listarMovimentacoes(userId: string, limit = 100) {
    await this.ensureOperationalTables();
    const caixa = await this.ensureCaixaAberto(userId);
    const all = await this.getMovimentacoesByFechamento(caixa.id);
    return {
      caixaId: caixa.id,
      total: all.length,
      rows: all.slice(0, Math.max(1, Math.min(limit, 500))),
    };
  }

  static async getConferencia(userId: string) {
    const resumo = await this.getResumoTurno(userId);
    return {
      timestamp: new Date().toISOString(),
      expected: {
        dinheiro: resumo.saldoDinheiroEsperado,
        pix: resumo.totalPix,
        debito: resumo.totalDebito,
        credito: resumo.totalCredito,
      },
      components: {
        dinheiroVendas: resumo.totalDinheiro,
        suprimentos: resumo.totalSuprimentos,
        sangrias: resumo.totalSangrias,
        ajustesPositivos: resumo.totalAjustesPositivos,
        ajustesNegativos: resumo.totalAjustesNegativos,
      },
      resumo,
    };
  }

  /**
   * Fecha o caixa do turno atual
   */
  static async fecharCaixa(userId: string, observacoes?: string, conferencia?: CaixaConferenciaValores) {
    await this.ensureOperationalTables();
    const caixa = await this.ensureCaixaAberto(userId);
    const resumo = await this.getResumoTurno(userId);

    if (!conferencia) {
      throw new Error('CONFERENCIA_OBRIGATORIA');
    }

    const requiredValues = [
      conferencia.dinheiroContado,
      conferencia.pixContado,
      conferencia.debitoContado,
      conferencia.creditoContado,
    ];
    if (requiredValues.some((value) => !Number.isFinite(value) || value < 0)) {
      throw new Error('VALORES_FECHAMENTO_INVALIDOS');
    }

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
        observacoes: this.mergeObservacoesFechamento(caixa.observacoes, observacoes),
      },
    });

    const conferenciaId = this.generateConferenciaId();
    const dinheiroEsperado = Number(resumo.saldoDinheiroEsperado.toFixed(2));
    const pixEsperado = Number(resumo.totalPix.toFixed(2));
    const debitoEsperado = Number(resumo.totalDebito.toFixed(2));
    const creditoEsperado = Number(resumo.totalCredito.toFixed(2));
    const dinheiroContado = Number(conferencia.dinheiroContado.toFixed(2));
    const pixContado = Number(conferencia.pixContado.toFixed(2));
    const debitoContado = Number(conferencia.debitoContado.toFixed(2));
    const creditoContado = Number(conferencia.creditoContado.toFixed(2));

    await prisma.$executeRawUnsafe(
      `
      INSERT INTO caixa_fechamento_conferencia (
        id, fechamento_id, user_id,
        dinheiro_contado, pix_contado, debito_contado, credito_contado,
        dinheiro_esperado, pix_esperado, debito_esperado, credito_esperado,
        dinheiro_divergencia, pix_divergencia, debito_divergencia, credito_divergencia,
        created_at
      ) VALUES (
        $1, $2, $3,
        $4, $5, $6, $7,
        $8, $9, $10, $11,
        $12, $13, $14, $15,
        NOW()
      )
      `,
      conferenciaId,
      fechado.id,
      userId,
      dinheiroContado,
      pixContado,
      debitoContado,
      creditoContado,
      dinheiroEsperado,
      pixEsperado,
      debitoEsperado,
      creditoEsperado,
      Number((dinheiroContado - dinheiroEsperado).toFixed(2)),
      Number((pixContado - pixEsperado).toFixed(2)),
      Number((debitoContado - debitoEsperado).toFixed(2)),
      Number((creditoContado - creditoEsperado).toFixed(2))
    );

    return {
      fechamento: fechado,
      resumo,
      conferencia: {
        dinheiroContado,
        pixContado,
        debitoContado,
        creditoContado,
        dinheiroEsperado,
        pixEsperado,
        debitoEsperado,
        creditoEsperado,
        dinheiroDivergencia: Number((dinheiroContado - dinheiroEsperado).toFixed(2)),
        pixDivergencia: Number((pixContado - pixEsperado).toFixed(2)),
        debitoDivergencia: Number((debitoContado - debitoEsperado).toFixed(2)),
        creditoDivergencia: Number((creditoContado - creditoEsperado).toFixed(2)),
      },
    };
  }

  /**
   * Lista histórico de fechamentos
   */
  static async listarFechamentos(
    userId?: string,
    startDate?: Date,
    endDate?: Date,
    limit: number = 50,
    climaAbertura?: ClimaAbertura
  ) {
    const rows = await prisma.fechamentoCaixa.findMany({
      where: {
        ...(userId ? { userId } : {}),
        status: 'FECHADO',
        ...(climaAbertura
          ? {
              observacoes: {
                contains: `Clima abertura: ${climaAbertura}`,
                mode: 'insensitive',
              },
            }
          : {}),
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

    return rows.map((row) => ({
      ...row,
      climaAbertura: this.extractClimaAbertura(row.observacoes),
    }));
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

    return {
      fechamento: {
        ...fechamento,
        climaAbertura: this.extractClimaAbertura(fechamento.observacoes),
      },
      vendas,
    };
  }
}


