import { prisma } from '../../lib/prisma';
import {
  IPaymentProvider,
  IPixProvider,
  ITefProvider,
  PaymentMethod,
  PaymentStatus,
  InitiatePaymentRequest,
  InitiatePaymentResponse,
  QueryPaymentResponse,
  CancelPaymentRequest,
  CancelPaymentResponse,
} from './PaymentGateway';
import { MockPixProvider } from './MockPixProvider';
import { BradescoPixProvider } from './BradescoPixProvider';
import { GertecTefProviderSimple } from './GertecTefProviderSimple';
import { CliSitefTefProvider } from './CliSitefTefProvider';
import { SmartTefProvider } from './SmartTefProvider';
import { PlugPagBridgeTefProvider } from './PlugPagBridgeTefProvider';
import { PlugPagAndroidTefProvider, PlugPagAndroidDeviceResultPayload } from './PlugPagAndroidTefProvider';
import { OrchestratedPayment, PaymentOrchestrator } from './PaymentOrchestrator';
import Redis from 'ioredis';

interface CaptureValidationResult {
  valid: boolean;
  status: PaymentStatus | 'EXTERNAL_REFERENCE';
  message: string;
}

/**
 * PaymentService - Gerenciador central de pagamentos
 * Integra com diferentes provedores (PIX, TEF, etc)
 */
export class PaymentService {
  private pixProvider: IPixProvider;
  private tefProvider: ITefProvider;
  private orchestrator: PaymentOrchestrator;
  private redis: Redis | null;
  private readonly redisPrefix = 'payments:orchestrator';

  constructor() {
    // TEF: Ler configuracao do .env
    const tefMode = (process.env.TEF_MODE || 'mock').trim().toLowerCase();
    const tefComPort = process.env.TEF_COM_PORT || 'COM4';
    const clisitefMode = (process.env.CLISITEF_MODE || 'real').trim().toLowerCase();
    const tefProvider = (process.env.TEF_PROVIDER || 'auto').trim().toLowerCase();

    console.log(`[PaymentService] TEF_MODE configurado: "${tefMode}"`);
    console.log(`[PaymentService] TEF_PROVIDER configurado: "${tefProvider}"`);

    const useCliSitef =
      tefMode === 'real' &&
      (tefProvider === 'clisitef' || (tefProvider === 'auto' && clisitefMode === 'real'));
    const useSmartTef = tefMode === 'real' && tefProvider === 'smarttef';
    const usePlugPagBridge = tefMode === 'real' && tefProvider === 'plugpag';
    const usePlugPagAndroid = tefMode === 'real' && tefProvider === 'plugpag_android';

    if (usePlugPagBridge) {
      this.tefProvider = new PlugPagBridgeTefProvider();
      console.log('[PaymentService] TEF REAL - PlugPag Windows Bridge habilitada');
    } else if (usePlugPagAndroid) {
      this.tefProvider = new PlugPagAndroidTefProvider();
      console.log('[PaymentService] TEF REAL - PlugPag Android (Smart POS) — aguardando POST /payment/tef/device-result');
    } else if (useSmartTef) {
      this.tefProvider = new SmartTefProvider();
      console.log('[PaymentService] TEF REAL - Smart TEF preparado para integração por API');
    } else if (useCliSitef) {
      this.tefProvider = new CliSitefTefProvider();
      console.log('[PaymentService] TEF REAL - CliSiTef integrado no fluxo principal');
    } else if (tefMode === 'real') {
      this.tefProvider = new GertecTefProviderSimple(tefComPort);
      console.log('[PaymentService] TEF REAL - Gertec PPC 930 (Modo Simplificado)');
      console.log(`[PaymentService] PinPad mostra mensagens na porta ${tefComPort}`);
    } else {
      const { MockTefProvider } = require('./MockTefProvider');
      this.tefProvider = new MockTefProvider({ simulateApproval: true });
      console.log('[PaymentService] TEF MOCK - Simulacao ativada (3s auto-aprovacao)');
    }

    // PIX: suporta mock e provedor real (Bradesco)
    this.pixProvider = this.buildPixProviderFromEnv();
    this.orchestrator = new PaymentOrchestrator();
    this.redis = this.createRedisClient();

    console.log('[PaymentService] PaymentOrchestrator habilitado (estado unico + idempotencia)');
    if (this.redis) {
      console.log('[PaymentService] Persistencia do orquestrador em Redis habilitada');
    } else {
      console.log('[PaymentService] Persistencia Redis indisponivel, operando somente em memoria');
    }
  }

  refreshPixProviderFromEnv(): void {
    this.pixProvider = this.buildPixProviderFromEnv();
  }

  private ensurePixProviderCurrent(): void {
    const pixMode = (process.env.PIX_MODE || 'mock').trim().toLowerCase();
    const pixProvider = (process.env.PIX_PROVIDER || 'mock').trim().toLowerCase();
    const shouldBeBradesco = pixMode === 'real' && pixProvider === 'bradesco';
    const isBradesco = this.pixProvider instanceof BradescoPixProvider;
    const isMock = this.pixProvider instanceof MockPixProvider;

    if ((shouldBeBradesco && !isBradesco) || (!shouldBeBradesco && !isMock)) {
      this.pixProvider = this.buildPixProviderFromEnv();
      console.log(
        `[PaymentService] PIX provider ressincronizado em runtime (mode=${pixMode}, provider=${pixProvider})`
      );
    }
  }

  private buildPixProviderFromEnv(): IPixProvider {
    const pixMode = (process.env.PIX_MODE || 'mock').trim().toLowerCase();
    const pixProvider = (process.env.PIX_PROVIDER || 'mock').trim().toLowerCase();
    if (pixMode === 'real' && pixProvider === 'bradesco') {
      console.log('[PaymentService] PIX REAL - Bradesco habilitado');
      console.log(`[PaymentService] PIX_MODE configurado: "${pixMode}" | PIX_PROVIDER: "${pixProvider}"`);
      return new BradescoPixProvider();
    }
    console.log('[PaymentService] PIX MOCK - QR Code simulado (5s auto-aprovacao)');
    console.log(`[PaymentService] PIX_MODE configurado: "${pixMode}" | PIX_PROVIDER: "${pixProvider}"`);
    return new MockPixProvider();
  }

  /**
   * Iniciar pagamento
   */
  async initiatePayment(request: InitiatePaymentRequest): Promise<InitiatePaymentResponse> {
    if (request.method === PaymentMethod.PIX) {
      this.ensurePixProviderCurrent();
    }

    if (request.idempotencyKey) {
      const existing = await this.findByIdempotencyKey(request.idempotencyKey);
      if (existing) {
        return this.toInitiateResponse(existing, true);
      }
    }

    const provider = this.getProvider(request.method);
    const response = await provider.initiatePayment(request);
    const record = this.orchestrator.begin(request, response);
    await this.persistOrchestratedPayment(record);

    return this.toInitiateResponse(record, false);
  }

  /**
   * Consultar status de pagamento
   */
  async queryPayment(transactionId: string): Promise<QueryPaymentResponse> {
    if (String(transactionId || '').startsWith('pix_')) {
      this.ensurePixProviderCurrent();
    }

    const provider = this.getProviderFromTransactionId(transactionId);
    if (!provider) {
      return {
        transactionId,
        status: PaymentStatus.ERROR,
        message: 'Transacao nao encontrada',
      };
    }

    await this.ensureHydrated(transactionId);

    const response = await provider.queryPayment(transactionId);
    const record = this.orchestrator.applyProviderStatus(
      transactionId,
      response,
      'provider_status_query'
    );

    if (!record) {
      return response;
    }
    await this.persistOrchestratedPayment(record);

    return {
      ...response,
      lifecycleState: record.lifecycleState,
    };
  }

  /**
   * Cancelar pagamento
   */
  async cancelPayment(request: CancelPaymentRequest): Promise<CancelPaymentResponse> {
    if (String(request.transactionId || '').startsWith('pix_')) {
      this.ensurePixProviderCurrent();
    }

    const provider = this.getProviderFromTransactionId(request.transactionId);
    if (!provider) {
      return {
        success: false,
        message: 'Transacao nao encontrada',
      };
    }

    const response = await provider.cancelPayment(request);

    if (response.success) {
      const record = this.orchestrator.applyProviderStatus(
        request.transactionId,
        {
          transactionId: request.transactionId,
          status: PaymentStatus.CANCELED,
          message: response.message,
        },
        'payment_cancelled'
      );
      if (record) {
        await this.persistOrchestratedPayment(record);
      }
    }

    return response;
  }

  /**
   * Conclui transação TEF após retorno do SDK PlugPag no terminal Android (Smart POS).
   * Somente quando TEF_PROVIDER=plugpag_android.
   */
  async applyPlugPagAndroidDeviceResult(payload: PlugPagAndroidDeviceResultPayload): Promise<QueryPaymentResponse> {
    if (!(this.tefProvider instanceof PlugPagAndroidTefProvider)) {
      throw new Error(
        'Integracao PlugPag Android inativa. Defina TEF_MODE=real e TEF_PROVIDER=plugpag_android no servidor.'
      );
    }

    const response = this.tefProvider.applyDeviceResult(payload);
    if (!response) {
      throw new Error(
        'Transacao nao encontrada, pedido incompativel ou estado nao permite conclusao pelo terminal (esperado PROCESSING).'
      );
    }

    const record = this.orchestrator.applyProviderStatus(
      payload.transactionId,
      response,
      'plugpag_android_device_result'
    );
    if (record) {
      await this.persistOrchestratedPayment(record);
    }

    return {
      ...response,
      lifecycleState: record?.lifecycleState,
    };
  }

  /**
   * Reimpressao de comprovante (TEF)
   */
  async reprintReceipt(transactionId: string): Promise<string> {
    const normalizedId = String(transactionId || '').trim();
    if (!normalizedId) {
      throw new Error('transactionId obrigatorio');
    }

    // Reimpressao por id do gateway TEF (tef_*) - comum em venda dividida.
    if (normalizedId.startsWith('tef_')) {
      try {
        return await this.tefProvider.reprintReceipt!(normalizedId);
      } catch {
        // Fallback: gerar comprovante com dados persistidos da venda
        const rows = await prisma.$queryRawUnsafe<
          Array<{
            id: string;
            paymentMethod: string;
            amount: number;
            createdAt: Date;
            fiscalData: unknown;
            orderId: string;
          }>
        >(
          `
          SELECT
            t.id,
            t."paymentMethod",
            t.amount,
            t."createdAt",
            t."fiscalData",
            t."orderId"
          FROM "Transaction" t
          WHERE t."fiscalData"->>'paymentTransactionId' = $1
          ORDER BY t."createdAt" DESC
          LIMIT 1
          `,
          normalizedId
        );

        const tx = rows[0];
        if (!tx) throw new Error('Transacao nao encontrada');

        const fiscalMap =
          tx.fiscalData && typeof tx.fiscalData === 'object' && !Array.isArray(tx.fiscalData)
            ? (tx.fiscalData as Record<string, unknown>)
            : {};

        const method = String(tx.paymentMethod || '').toUpperCase();
        const authCode = String(fiscalMap.authorizationCode || fiscalMap.authCode || '-');
        const nsu = String(fiscalMap.nsu || fiscalMap.nsuHost || fiscalMap.providerTransactionId || '-');
        const provider = String(fiscalMap.provider || 'TEF');
        const amount = Number(tx.amount || 0).toFixed(2);
        const date = new Date(tx.createdAt).toLocaleString('pt-BR');

        return [
          '========================================',
          '       REIMPRESSAO COMPROVANTE TEF      ',
          '========================================',
          `Pedido: ${tx.orderId}`,
          `Transacao: ${normalizedId}`,
          `Metodo: ${method}`,
          `Valor: R$ ${amount}`,
          `Data/Hora: ${date}`,
          `Autorizacao: ${authCode}`,
          `NSU: ${nsu}`,
          `Provedor: ${provider}`,
          '----------------------------------------',
          'Comprovante reconstruido por fallback.',
          '========================================',
        ].join('\n');
      }
    }

    // Compatibilidade: quando vier id do registro local de transacao.
    const dbTransaction = await prisma.transaction.findUnique({
      where: { id: normalizedId },
    });

    if (!dbTransaction) {
      throw new Error('Transacao nao encontrada');
    }

    const method = dbTransaction.paymentMethod as PaymentMethod;
    if (method !== PaymentMethod.CREDIT && method !== PaymentMethod.DEBIT) {
      throw new Error('Reimpressao disponivel apenas para transacoes TEF');
    }

    const fiscalData = dbTransaction.fiscalData as Record<string, unknown> | null;
    const providerTxId = String(fiscalData?.paymentTransactionId || '').trim();
    if (!providerTxId.startsWith('tef_')) {
      throw new Error('Transacao TEF sem referencia de comprovante');
    }

    const provider = this.tefProvider;
    return await provider.reprintReceipt!(providerTxId);
  }

  /**
   * Cancelamento administrativo TEF (com senha gerencial)
   */
  async administrativeCancel(
    transactionId: string,
    password?: string
  ): Promise<CancelPaymentResponse> {
    const result = await this.tefProvider.adminOperations.administrativeCancel(transactionId, password);

    if (result.success) {
      const record = this.orchestrator.applyProviderStatus(
        transactionId,
        {
          transactionId,
          status: PaymentStatus.CANCELED,
          message: result.message,
        },
        'administrative_cancel'
      );
      if (record) {
        await this.persistOrchestratedPayment(record);
      }
    }

    return result;
  }

  /**
   * Fechamento de lote TEF
   */
  async closeTefBatch(): Promise<{ success: boolean; message: string }> {
    return await this.tefProvider.adminOperations.closeBatch();
  }

  /**
   * Consultar transacoes TEF pendentes
   */
  async queryPendingTefTransactions(): Promise<QueryPaymentResponse[]> {
    return await this.tefProvider.adminOperations.queryPendingTransactions();
  }

  async recoverPendingTefTransactionsOnStartup(): Promise<{
    scanned: number;
    reconciled: number;
    recoveredApproved: number;
    stillPending: number;
    manualReview: number;
  }> {
    const rows = await prisma.$queryRawUnsafe<Array<{ transaction_id: string }>>(
      `
        SELECT transaction_id
        FROM payment_orchestrations
        WHERE method IN ('CREDITO', 'DEBITO')
          AND (
            lifecycle_state IN ('CREATED', 'AUTHORIZED')
            OR provider_status IN ('PENDING', 'PROCESSING')
            OR (provider_status = 'APPROVED' AND captured_at IS NULL)
          )
        ORDER BY created_at ASC
      `
    );

    const summary = {
      scanned: rows.length,
      reconciled: 0,
      recoveredApproved: 0,
      stillPending: 0,
      manualReview: 0,
    };

    for (const row of rows) {
      const transactionId = String(row.transaction_id || '').trim();
      if (!transactionId) continue;

      await this.ensureHydrated(transactionId);
      const record = this.orchestrator.getByTransactionId(transactionId);
      if (!record) continue;

      try {
        const response = await this.tefProvider.queryPayment(transactionId);
        const updated = this.orchestrator.applyProviderStatus(
          transactionId,
          {
            ...response,
            metadata: {
              ...(response.metadata ?? {}),
              recoveryCheckedAt: new Date().toISOString(),
              recoverySource: 'startup_reconciliation',
            },
          },
          'startup_tef_recovery'
        );

        if (!updated) continue;

        updated.metadata = {
          ...(updated.metadata ?? {}),
          recoveryCheckedAt: new Date().toISOString(),
          recoverySource: 'startup_reconciliation',
          recoveryStatus:
            response.status === PaymentStatus.APPROVED
              ? 'RECOVERED_APPROVED'
              : response.status === PaymentStatus.PENDING || response.status === PaymentStatus.PROCESSING
              ? 'PENDING_PROVIDER'
              : 'MANUAL_REVIEW_REQUIRED',
        };

        updated.lastMessage =
          response.status === PaymentStatus.APPROVED && !updated.capturedAt
            ? 'Pagamento TEF recuperado no boot e aguardando captura/validacao do pedido.'
            : response.message || updated.lastMessage;

        await this.persistOrchestratedPayment(updated);
        summary.reconciled += 1;

        if (response.status === PaymentStatus.APPROVED) {
          summary.recoveredApproved += 1;
        } else if (response.status === PaymentStatus.PENDING || response.status === PaymentStatus.PROCESSING) {
          summary.stillPending += 1;
        } else {
          summary.manualReview += 1;
        }
      } catch (error) {
        record.metadata = {
          ...(record.metadata ?? {}),
          recoveryCheckedAt: new Date().toISOString(),
          recoverySource: 'startup_reconciliation',
          recoveryStatus: 'MANUAL_REVIEW_REQUIRED',
          recoveryLastError: (error as Error).message,
        };
        record.lastMessage =
          'Transacao TEF pendente apos reinicio. Revisao manual necessaria para confirmar estado no terminal/SiTef.';
        await this.persistOrchestratedPayment(record);
        summary.manualReview += 1;
      }
    }

    return summary;
  }

  async getTefRecoveryPendingItems(): Promise<
    Array<{
      transactionId: string;
      orderId: string;
      amount: number;
      lifecycleState: string;
      providerStatus: string;
      lastMessage: string | null;
      recoveryStatus: string | null;
      recoveryCheckedAt: string | null;
      recoveryLastError: string | null;
      createdAt: string;
      updatedAt: string;
    }>
  > {
    const rows = await prisma.$queryRawUnsafe<
      Array<{
        transaction_id: string;
        order_id: string;
        amount: number;
        lifecycle_state: string;
        provider_status: string;
        last_message: string | null;
        metadata: Record<string, unknown> | null;
        created_at: Date;
        updated_at: Date;
      }>
    >(
      `
        SELECT
          transaction_id,
          order_id,
          amount,
          lifecycle_state,
          provider_status,
          last_message,
          metadata,
          created_at,
          updated_at
        FROM payment_orchestrations
        WHERE method IN ('CREDITO', 'DEBITO')
          AND (
            lifecycle_state IN ('CREATED', 'AUTHORIZED')
            OR provider_status IN ('PENDING', 'PROCESSING')
            OR (metadata->>'recoveryStatus') = 'MANUAL_REVIEW_REQUIRED'
          )
        ORDER BY updated_at DESC
      `
    );

    return rows.map((row) => {
      const metadata =
        row.metadata && typeof row.metadata === 'object' && !Array.isArray(row.metadata)
          ? row.metadata
          : {};

      return {
        transactionId: row.transaction_id,
        orderId: row.order_id,
        amount: Number(row.amount),
        lifecycleState: row.lifecycle_state,
        providerStatus: row.provider_status,
        lastMessage: row.last_message,
        recoveryStatus:
          typeof metadata.recoveryStatus === 'string' ? metadata.recoveryStatus : null,
        recoveryCheckedAt:
          typeof metadata.recoveryCheckedAt === 'string' ? metadata.recoveryCheckedAt : null,
        recoveryLastError:
          typeof metadata.recoveryLastError === 'string' ? metadata.recoveryLastError : null,
        createdAt: row.created_at.toISOString(),
        updatedAt: row.updated_at.toISOString(),
      };
    });
  }

  /**
   * Webhook PIX - Confirmar pagamento
   */
  async handlePixWebhook(providerTransactionId: string): Promise<void> {
    const normalizedId = providerTransactionId.startsWith('pix_')
      ? providerTransactionId
      : `pix_${providerTransactionId}`;

    // Mantem compatibilidade entre provedores que notificam txid puro e os que enviam transactionId interno.
    await this.pixProvider.handlePixConfirmation(providerTransactionId);
    if (normalizedId !== providerTransactionId) {
      await this.pixProvider.handlePixConfirmation(normalizedId);
    }

    const queried = await this.queryPayment(normalizedId);
    if (queried.status === PaymentStatus.ERROR && normalizedId !== providerTransactionId) {
      await this.queryPayment(providerTransactionId);
    }
  }

  /**
   * Aprovar transacao TEF manualmente
   */
  async approveTransaction(transactionId: string): Promise<QueryPaymentResponse> {
    const response = await this.tefProvider.approveTransaction!(transactionId);
    const record = this.orchestrator.applyProviderStatus(
      transactionId,
      response,
      'tef_manual_approve'
    );

    if (!record) return response;
    await this.persistOrchestratedPayment(record);
    return { ...response, lifecycleState: record.lifecycleState };
  }

  /**
   * Recusar transacao TEF manualmente
   */
  async declineTransaction(transactionId: string): Promise<QueryPaymentResponse> {
    const response = await this.tefProvider.declineTransaction!(transactionId);
    const record = this.orchestrator.applyProviderStatus(
      transactionId,
      response,
      'tef_manual_decline'
    );

    if (!record) return response;
    await this.persistOrchestratedPayment(record);
    return { ...response, lifecycleState: record.lifecycleState };
  }

  /**
   * Validar se uma transacao esta apta para captura no pedido
   */
  async validateTransactionForCapture(
    transactionId: string,
    expectedAmount: number
  ): Promise<CaptureValidationResult> {
    if (!transactionId) {
      return {
        valid: false,
        status: PaymentStatus.ERROR,
        message: 'transactionId nao informado',
      };
    }

    const provider = this.getProviderFromTransactionId(transactionId);
    if (!provider) {
      return {
        valid: true,
        status: 'EXTERNAL_REFERENCE',
        message: 'Referencia externa aceita sem consulta de provider',
      };
    }

    const queried = await this.queryPayment(transactionId);
    if (queried.status !== PaymentStatus.APPROVED) {
      return {
        valid: false,
        status: queried.status,
        message: queried.message || 'Transacao nao aprovada para captura',
      };
    }

    const tracked = this.orchestrator.getByTransactionId(transactionId);
    if (tracked && Math.abs(tracked.amount - expectedAmount) > 0.01) {
      return {
        valid: false,
        status: queried.status,
        message: `Valor divergente para captura. Esperado R$ ${expectedAmount.toFixed(2)} e recebido R$ ${tracked.amount.toFixed(2)}.`,
      };
    }

    return {
      valid: true,
      status: queried.status,
      message: 'Transacao aprovada para captura',
    };
  }

  /**
   * Marcar transacao como capturada no momento da criacao do pedido
   */
  async capturePaymentForOrder(payload: {
    transactionId: string;
    orderId: string;
    method: PaymentMethod;
    amount: number;
    metadata?: Record<string, unknown>;
  }): Promise<OrchestratedPayment> {
    await this.ensureHydrated(payload.transactionId);
    const record = this.orchestrator.markCaptured(payload.transactionId, {
      orderId: payload.orderId,
      method: payload.method,
      amount: payload.amount,
      metadata: payload.metadata,
    });
    await this.persistOrchestratedPayment(record);
    return record;
  }

  /**
   * Obter dados orquestrados de uma transacao
   */
  async getOrchestratedPayment(transactionId: string): Promise<OrchestratedPayment | null> {
    const local = this.orchestrator.getByTransactionId(transactionId);
    if (local) return local;
    return await this.loadOrchestratedPayment(transactionId);
  }

  /**
   * Obter provider correto baseado no metodo
   */
  private getProvider(method: PaymentMethod): IPaymentProvider {
    switch (method) {
      case PaymentMethod.PIX:
        return this.pixProvider;
      case PaymentMethod.CREDIT:
      case PaymentMethod.DEBIT:
        return this.tefProvider;
      case PaymentMethod.CASH:
        throw new Error('Dinheiro nao requer integracao de pagamento');
      default:
        throw new Error(`Metodo de pagamento nao suportado: ${method}`);
    }
  }

  private getProviderFromTransactionId(transactionId: string): IPaymentProvider | null {
    const normalized = String(transactionId || '').trim();
    if (!normalized) return null;

    if (normalized.startsWith('pix_')) return this.pixProvider;
    if (normalized.startsWith('tef_')) return this.tefProvider;

    // Compatibilidade com PIX real: algumas rotinas consultam diretamente o txid
    // do banco (sem prefixo pix_). Esse txid costuma ter 26-35 chars alfanuméricos.
    if (/^[a-zA-Z0-9]{26,35}$/.test(normalized)) return this.pixProvider;

    return null;
  }

  private createRedisClient(): Redis | null {
    try {
      const host = process.env.REDIS_HOST || 'localhost';
      const port = Number(process.env.REDIS_PORT || 6379);
      const client = new Redis({ host, port, lazyConnect: true, maxRetriesPerRequest: 1 });
      client.connect().catch(() => undefined);
      return client;
    } catch {
      return null;
    }
  }

  private paymentKey(transactionId: string): string {
    return `${this.redisPrefix}:tx:${transactionId}`;
  }

  private idempotencyKey(key: string): string {
    return `${this.redisPrefix}:idempotency:${key}`;
  }

  private serializeRecord(record: OrchestratedPayment): string {
    return JSON.stringify(record);
  }

  private deserializeRecord(payload: string): OrchestratedPayment {
    const raw = JSON.parse(payload) as Omit<OrchestratedPayment, 'createdAt' | 'updatedAt' | 'capturedAt' | 'expiresAt' | 'history'> & {
      createdAt: string;
      updatedAt: string;
      capturedAt?: string;
      expiresAt?: string;
      history: Array<{
        from: OrchestratedPayment['history'][number]['from'];
        to: OrchestratedPayment['history'][number]['to'];
        at: string;
        reason: string;
        providerStatus?: PaymentStatus;
      }>;
    };

    return {
      ...raw,
      createdAt: new Date(raw.createdAt),
      updatedAt: new Date(raw.updatedAt),
      capturedAt: raw.capturedAt ? new Date(raw.capturedAt) : undefined,
      expiresAt: raw.expiresAt ? new Date(raw.expiresAt) : undefined,
      history: raw.history.map((item) => ({
        ...item,
        at: new Date(item.at),
      })),
    };
  }

  private async persistOrchestratedPayment(record: OrchestratedPayment): Promise<void> {
    await this.persistOrchestratedPaymentDb(record);

    if (!this.redis) return;
    try {
      await this.redis.set(this.paymentKey(record.transactionId), this.serializeRecord(record), 'EX', 60 * 60 * 24 * 7);
      if (record.idempotencyKey) {
        await this.redis.set(this.idempotencyKey(record.idempotencyKey), record.transactionId, 'EX', 60 * 60 * 24 * 7);
      }
    } catch {
      // Falha de persistencia nao deve bloquear a operacao de pagamento
    }
  }

  private async loadOrchestratedPayment(transactionId: string): Promise<OrchestratedPayment | null> {
    if (this.redis) {
      try {
        const raw = await this.redis.get(this.paymentKey(transactionId));
        if (raw) {
          const record = this.deserializeRecord(raw);
          return this.orchestrator.hydrate(record);
        }
      } catch {
        // segue para fallback em banco
      }
    }

    return await this.loadOrchestratedPaymentDb(transactionId);
  }

  private async findByIdempotencyKey(idempotencyKey: string): Promise<OrchestratedPayment | null> {
    const local = this.orchestrator.getByIdempotencyKey(idempotencyKey);
    if (local) return local;
    if (this.redis) {
      try {
        const transactionId = await this.redis.get(this.idempotencyKey(idempotencyKey));
        if (transactionId) {
          return await this.loadOrchestratedPayment(transactionId);
        }
      } catch {
        // segue para fallback em banco
      }
    }

    return await this.loadOrchestratedPaymentByIdempotencyDb(idempotencyKey);
  }

  private async ensureHydrated(transactionId: string): Promise<void> {
    const local = this.orchestrator.getByTransactionId(transactionId);
    if (local) return;
    await this.loadOrchestratedPayment(transactionId);
  }

  private async persistOrchestratedPaymentDb(record: OrchestratedPayment): Promise<void> {
    try {
      await prisma.$executeRawUnsafe(
        `
          INSERT INTO payment_orchestrations (
            transaction_id, order_id, method, amount, lifecycle_state, provider_status,
            provider_transaction_id, idempotency_key, authorization_code, receipt,
            qr_code, qr_code_base64, expires_at, last_message, metadata, history,
            created_at, updated_at, captured_at
          ) VALUES (
            $1,$2,$3,$4,$5,$6,
            $7,$8,$9,$10,
            $11,$12,$13,$14,$15::jsonb,$16::jsonb,
            $17,$18,$19
          )
          ON CONFLICT (transaction_id) DO UPDATE SET
            order_id = EXCLUDED.order_id,
            method = EXCLUDED.method,
            amount = EXCLUDED.amount,
            lifecycle_state = EXCLUDED.lifecycle_state,
            provider_status = EXCLUDED.provider_status,
            provider_transaction_id = EXCLUDED.provider_transaction_id,
            idempotency_key = EXCLUDED.idempotency_key,
            authorization_code = EXCLUDED.authorization_code,
            receipt = EXCLUDED.receipt,
            qr_code = EXCLUDED.qr_code,
            qr_code_base64 = EXCLUDED.qr_code_base64,
            expires_at = EXCLUDED.expires_at,
            last_message = EXCLUDED.last_message,
            metadata = EXCLUDED.metadata,
            history = EXCLUDED.history,
            updated_at = EXCLUDED.updated_at,
            captured_at = EXCLUDED.captured_at
        `,
        record.transactionId,
        record.orderId,
        record.method,
        record.amount,
        record.lifecycleState,
        record.providerStatus,
        record.providerTransactionId ?? null,
        record.idempotencyKey ?? null,
        record.authorizationCode ?? null,
        record.receipt ?? null,
        record.qrCode ?? null,
        record.qrCodeBase64 ?? null,
        record.expiresAt ?? null,
        record.lastMessage ?? null,
        JSON.stringify(record.metadata ?? {}),
        JSON.stringify(record.history),
        record.createdAt,
        record.updatedAt,
        record.capturedAt ?? null
      );
    } catch {
      // Falha de persistencia em banco nao deve bloquear operacao
    }
  }

  private async loadOrchestratedPaymentDb(transactionId: string): Promise<OrchestratedPayment | null> {
    try {
      const rows = await prisma.$queryRawUnsafe<Array<{
        transaction_id: string;
        order_id: string;
        method: string;
        amount: number;
        lifecycle_state: string;
        provider_status: string;
        provider_transaction_id: string | null;
        idempotency_key: string | null;
        authorization_code: string | null;
        receipt: string | null;
        qr_code: string | null;
        qr_code_base64: string | null;
        expires_at: Date | null;
        last_message: string | null;
        metadata: Record<string, unknown> | null;
        history: Array<{
          from: OrchestratedPayment['history'][number]['from'];
          to: OrchestratedPayment['history'][number]['to'];
          at: string | Date;
          reason: string;
          providerStatus?: PaymentStatus;
        }>;
        created_at: Date;
        updated_at: Date;
        captured_at: Date | null;
      }>>(
        `
          SELECT *
          FROM payment_orchestrations
          WHERE transaction_id = $1
          LIMIT 1
        `,
        transactionId
      );

      const row = rows[0];
      if (!row) return null;

      const record: OrchestratedPayment = {
        transactionId: row.transaction_id,
        orderId: row.order_id,
        method: row.method as PaymentMethod,
        amount: Number(row.amount),
        lifecycleState: row.lifecycle_state as OrchestratedPayment['lifecycleState'],
        providerStatus: row.provider_status as PaymentStatus,
        providerTransactionId: row.provider_transaction_id ?? undefined,
        idempotencyKey: row.idempotency_key ?? undefined,
        authorizationCode: row.authorization_code ?? undefined,
        receipt: row.receipt ?? undefined,
        receiptStore:
          typeof row.metadata?.receiptStore === 'string' ? row.metadata.receiptStore : undefined,
        receiptCustomer:
          typeof row.metadata?.receiptCustomer === 'string' ? row.metadata.receiptCustomer : undefined,
        nsuSitef:
          typeof row.metadata?.nsuSitef === 'string' ? row.metadata.nsuSitef : undefined,
        nsuHost:
          typeof row.metadata?.nsuHost === 'string' ? row.metadata.nsuHost : undefined,
        transactionDateTime:
          typeof row.metadata?.transactionDateTime === 'string'
            ? row.metadata.transactionDateTime
            : undefined,
        qrCode: row.qr_code ?? undefined,
        qrCodeBase64: row.qr_code_base64 ?? undefined,
        expiresAt: row.expires_at ?? undefined,
        lastMessage: row.last_message ?? undefined,
        metadata: row.metadata ?? undefined,
        history: (row.history ?? []).map((item) => ({
          ...item,
          at: new Date(item.at),
        })),
        createdAt: row.created_at,
        updatedAt: row.updated_at,
        capturedAt: row.captured_at ?? undefined,
      };

      return this.orchestrator.hydrate(record);
    } catch {
      return null;
    }
  }

  private async loadOrchestratedPaymentByIdempotencyDb(
    idempotencyKey: string
  ): Promise<OrchestratedPayment | null> {
    try {
      const rows = await prisma.$queryRawUnsafe<Array<{ transaction_id: string }>>(
        `
          SELECT transaction_id
          FROM payment_orchestrations
          WHERE idempotency_key = $1
          LIMIT 1
        `,
        idempotencyKey
      );
      const row = rows[0];
      if (!row) return null;
      return await this.loadOrchestratedPaymentDb(row.transaction_id);
    } catch {
      return null;
    }
  }

  private toInitiateResponse(
    record: OrchestratedPayment,
    fromIdempotency: boolean
  ): InitiatePaymentResponse {
    return {
      transactionId: record.transactionId,
      status: record.providerStatus,
      lifecycleState: record.lifecycleState,
      idempotencyKey: record.idempotencyKey,
      providerTransactionId: record.providerTransactionId,
      authorizationCode: record.authorizationCode,
      receipt: record.receipt,
      receiptStore: record.receiptStore,
      receiptCustomer: record.receiptCustomer,
      nsuSitef: record.nsuSitef,
      nsuHost: record.nsuHost,
      transactionDateTime: record.transactionDateTime,
      qrCode: record.qrCode,
      qrCodeBase64: record.qrCodeBase64,
      expiresAt: record.expiresAt,
      metadata: record.metadata,
      message: fromIdempotency
        ? 'Transacao reutilizada por idempotencia'
        : record.lastMessage,
    };
  }
}

export function applyPixOperationalSettings(settings: Record<string, unknown> | null | undefined): void {
  if (!settings) return;
  process.env.PIX_MODE = String(settings.pixMode || process.env.PIX_MODE || 'mock').trim().toLowerCase();
  process.env.PIX_PROVIDER = String(settings.pixProvider || process.env.PIX_PROVIDER || 'mock').trim().toLowerCase();
  process.env.PIX_WEBHOOK_SECRET = String(settings.pixWebhookSecret || process.env.PIX_WEBHOOK_SECRET || '').trim();
  process.env.BRADESCO_PIX_BASE_URL = String(settings.bradescoPixBaseUrl || process.env.BRADESCO_PIX_BASE_URL || '').trim();
  process.env.BRADESCO_PIX_OAUTH_URL = String(settings.bradescoPixOauthUrl || process.env.BRADESCO_PIX_OAUTH_URL || '').trim();
  process.env.BRADESCO_PIX_CLIENT_ID = String(settings.bradescoPixClientId || process.env.BRADESCO_PIX_CLIENT_ID || '').trim();
  process.env.BRADESCO_PIX_CLIENT_SECRET = String(settings.bradescoPixClientSecret || process.env.BRADESCO_PIX_CLIENT_SECRET || '').trim();
  process.env.BRADESCO_PIX_KEY = String(settings.bradescoPixKey || process.env.BRADESCO_PIX_KEY || '').trim();
  process.env.BRADESCO_PIX_SCOPE = String(settings.bradescoPixScope || process.env.BRADESCO_PIX_SCOPE || 'cob.write cob.read').trim();
  process.env.BRADESCO_PIX_DEVELOPMENT_KEY = String(
    settings.bradescoPixDevelopmentKey || process.env.BRADESCO_PIX_DEVELOPMENT_KEY || ''
  ).trim();
  process.env.BRADESCO_PIX_CERT_PATH = String(settings.bradescoPixCertPath || process.env.BRADESCO_PIX_CERT_PATH || '').trim();
  process.env.BRADESCO_PIX_KEY_PATH = String(settings.bradescoPixKeyPath || process.env.BRADESCO_PIX_KEY_PATH || '').trim();
  process.env.BRADESCO_PIX_PFX_PATH = String(settings.bradescoPixPfxPath || process.env.BRADESCO_PIX_PFX_PATH || '').trim();
  process.env.BRADESCO_PIX_PFX_PASSPHRASE = String(
    settings.bradescoPixPfxPassphrase || process.env.BRADESCO_PIX_PFX_PASSPHRASE || ''
  ).trim();
  process.env.BRADESCO_PIX_TIMEOUT_MS = String(
    settings.bradescoPixTimeoutMs || process.env.BRADESCO_PIX_TIMEOUT_MS || 15000
  ).trim();
}
