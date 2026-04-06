import {
  InitiatePaymentRequest,
  InitiatePaymentResponse,
  PaymentLifecycleState,
  PaymentMethod,
  PaymentStatus,
  QueryPaymentResponse,
} from './PaymentGateway';

interface PaymentTransition {
  from: PaymentLifecycleState | null;
  to: PaymentLifecycleState;
  at: Date;
  reason: string;
  providerStatus?: PaymentStatus;
}

export interface OrchestratedPayment {
  transactionId: string;
  orderId: string;
  method: PaymentMethod;
  amount: number;
  lifecycleState: PaymentLifecycleState;
  providerStatus: PaymentStatus;
  providerTransactionId?: string;
  idempotencyKey?: string;
  authorizationCode?: string;
  receipt?: string;
  receiptStore?: string;
  receiptCustomer?: string;
  nsuSitef?: string;
  nsuHost?: string;
  transactionDateTime?: string;
  qrCode?: string;
  qrCodeBase64?: string;
  expiresAt?: Date;
  lastMessage?: string;
  metadata?: Record<string, unknown>;
  createdAt: Date;
  updatedAt: Date;
  capturedAt?: Date;
  history: PaymentTransition[];
}

export class PaymentOrchestrator {
  private readonly transactions = new Map<string, OrchestratedPayment>();
  private readonly idempotencyIndex = new Map<string, string>();

  begin(
    request: InitiatePaymentRequest,
    response: InitiatePaymentResponse
  ): OrchestratedPayment {
    const now = new Date();
    const lifecycle = this.mapProviderToLifecycle(response.status, null);
    const record: OrchestratedPayment = {
      transactionId: response.transactionId,
      orderId: request.orderId,
      method: request.method,
      amount: request.amount,
      lifecycleState: lifecycle,
      providerStatus: response.status,
      providerTransactionId: response.providerTransactionId ?? response.transactionId,
      idempotencyKey: request.idempotencyKey,
      authorizationCode: response.authorizationCode,
      receipt: response.receipt,
      receiptStore: response.receiptStore,
      receiptCustomer: response.receiptCustomer,
      nsuSitef: response.nsuSitef,
      nsuHost: response.nsuHost,
      transactionDateTime: response.transactionDateTime,
      qrCode: response.qrCode,
      qrCodeBase64: response.qrCodeBase64,
      expiresAt: response.expiresAt,
      lastMessage: response.message,
      metadata: { ...(request.metadata ?? {}), ...(response.metadata ?? {}) },
      createdAt: now,
      updatedAt: now,
      history: [
        {
          from: null,
          to: lifecycle,
          at: now,
          reason: 'payment_initiated',
          providerStatus: response.status,
        },
      ],
    };

    this.transactions.set(record.transactionId, record);

    if (request.idempotencyKey) {
      this.idempotencyIndex.set(request.idempotencyKey, record.transactionId);
    }

    return record;
  }

  getByTransactionId(transactionId: string): OrchestratedPayment | null {
    return this.transactions.get(transactionId) ?? null;
  }

  getByIdempotencyKey(idempotencyKey: string): OrchestratedPayment | null {
    const transactionId = this.idempotencyIndex.get(idempotencyKey);
    if (!transactionId) return null;
    return this.transactions.get(transactionId) ?? null;
  }

  hydrate(record: OrchestratedPayment): OrchestratedPayment {
    this.transactions.set(record.transactionId, record);
    if (record.idempotencyKey) {
      this.idempotencyIndex.set(record.idempotencyKey, record.transactionId);
    }
    return record;
  }

  applyProviderStatus(
    transactionId: string,
    response: QueryPaymentResponse,
    reason: string
  ): OrchestratedPayment | null {
    const record = this.transactions.get(transactionId);
    if (!record) return null;

    const next = this.mapProviderToLifecycle(response.status, record.lifecycleState);
    const changed = next !== record.lifecycleState;

    record.providerStatus = response.status;
    record.providerTransactionId = response.providerTransactionId ?? record.providerTransactionId;
    record.authorizationCode = response.authorizationCode ?? record.authorizationCode;
    record.receipt = response.receipt ?? record.receipt;
    record.receiptStore = response.receiptStore ?? record.receiptStore;
    record.receiptCustomer = response.receiptCustomer ?? record.receiptCustomer;
    record.nsuSitef = response.nsuSitef ?? record.nsuSitef;
    record.nsuHost = response.nsuHost ?? record.nsuHost;
    record.transactionDateTime = response.transactionDateTime ?? record.transactionDateTime;
    record.lastMessage = response.message ?? record.lastMessage;
    record.metadata = { ...(record.metadata ?? {}), ...(response.metadata ?? {}) };
    record.updatedAt = new Date();

    if (changed) {
      record.history.push({
        from: record.lifecycleState,
        to: next,
        at: record.updatedAt,
        reason,
        providerStatus: response.status,
      });
      record.lifecycleState = next;
    }

    this.transactions.set(transactionId, record);
    return record;
  }

  markCaptured(
    transactionId: string,
    payload: {
      orderId: string;
      method: PaymentMethod;
      amount: number;
      metadata?: Record<string, unknown>;
    }
  ): OrchestratedPayment {
    const now = new Date();
    const existing = this.transactions.get(transactionId);

    if (!existing) {
      const synthetic: OrchestratedPayment = {
        transactionId,
        orderId: payload.orderId,
        method: payload.method,
        amount: payload.amount,
        lifecycleState: 'CAPTURED',
        providerStatus: PaymentStatus.APPROVED,
        metadata: payload.metadata,
        createdAt: now,
        updatedAt: now,
        capturedAt: now,
        history: [
          {
            from: null,
            to: 'CAPTURED',
            at: now,
            reason: 'captured_from_external_reference',
            providerStatus: PaymentStatus.APPROVED,
          },
        ],
      };
      this.transactions.set(transactionId, synthetic);
      return synthetic;
    }

    const previous = existing.lifecycleState;
    existing.orderId = payload.orderId;
    existing.method = payload.method;
    existing.amount = payload.amount;
    existing.metadata = { ...(existing.metadata ?? {}), ...(payload.metadata ?? {}) };
    existing.providerStatus = PaymentStatus.APPROVED;
    existing.updatedAt = now;
    existing.capturedAt = now;

    if (previous !== 'CAPTURED') {
      existing.history.push({
        from: previous,
        to: 'CAPTURED',
        at: now,
        reason: 'order_captured',
        providerStatus: PaymentStatus.APPROVED,
      });
      existing.lifecycleState = 'CAPTURED';
    }

    this.transactions.set(transactionId, existing);
    return existing;
  }

  private mapProviderToLifecycle(
    status: PaymentStatus,
    current: PaymentLifecycleState | null
  ): PaymentLifecycleState {
    switch (status) {
      case PaymentStatus.APPROVED:
        return current === 'CAPTURED' ? 'CAPTURED' : 'AUTHORIZED';
      case PaymentStatus.CANCELED:
        if (current === 'CAPTURED' || current === 'AUTHORIZED') return 'REVERSED';
        return 'CANCELED';
      case PaymentStatus.DECLINED:
      case PaymentStatus.TIMEOUT:
      case PaymentStatus.ERROR:
        return 'FAILED';
      case PaymentStatus.PENDING:
      case PaymentStatus.PROCESSING:
      default:
        return current ?? 'CREATED';
    }
  }
}
