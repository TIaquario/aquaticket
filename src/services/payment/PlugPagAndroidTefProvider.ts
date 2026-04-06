import crypto from 'crypto';
import {
  CancelPaymentRequest,
  CancelPaymentResponse,
  InitiatePaymentRequest,
  InitiatePaymentResponse,
  ITefProvider,
  PaymentMethod,
  PaymentStatus,
  QueryPaymentResponse,
} from './PaymentGateway';

export interface PlugPagAndroidDeviceResultPayload {
  transactionId: string;
  orderId: string;
  status: PaymentStatus | string;
  message?: string;
  providerTransactionId?: string;
  authorizationCode?: string;
  receipt?: string;
  receiptStore?: string;
  receiptCustomer?: string;
  nsuSitef?: string;
  nsuHost?: string;
  transactionDateTime?: string;
  metadata?: Record<string, unknown>;
}

interface TrackedTx {
  id: string;
  orderId: string;
  method: PaymentMethod;
  amount: number;
  status: PaymentStatus;
  providerTransactionId?: string;
  authorizationCode?: string;
  receipt?: string;
  receiptStore?: string;
  receiptCustomer?: string;
  nsuSitef?: string;
  nsuHost?: string;
  transactionDateTime?: string;
  metadata?: Record<string, unknown>;
  message?: string;
  createdAt: Date;
  updatedAt: Date;
}

const TERMINAL_STATUSES: ReadonlySet<PaymentStatus> = new Set([
  PaymentStatus.APPROVED,
  PaymentStatus.DECLINED,
  PaymentStatus.CANCELED,
  PaymentStatus.ERROR,
  PaymentStatus.TIMEOUT,
]);

const parseTerminalStatus = (raw: string | undefined): PaymentStatus | null => {
  const u = String(raw || '').trim().toUpperCase();
  if (u === 'APPROVED') return PaymentStatus.APPROVED;
  if (u === 'DECLINED') return PaymentStatus.DECLINED;
  if (u === 'CANCELED' || u === 'CANCELLED') return PaymentStatus.CANCELED;
  if (u === 'ERROR') return PaymentStatus.ERROR;
  if (u === 'TIMEOUT') return PaymentStatus.TIMEOUT;
  return null;
};

/**
 * TEF para Moderninha Smart / SDK PlugPag no próprio Android.
 * O backend só registra a transação como PROCESSING; o app nativo chama
 * POST /payment/tef/device-result com o resultado do SDK.
 */
export class PlugPagAndroidTefProvider implements ITefProvider {
  private readonly transactions = new Map<string, TrackedTx>();

  async initiatePayment(request: InitiatePaymentRequest): Promise<InitiatePaymentResponse> {
    if (request.method !== PaymentMethod.CREDIT && request.method !== PaymentMethod.DEBIT) {
      throw new Error('PlugPag Android suporta apenas CREDITO/DEBITO neste fluxo.');
    }

    const transactionId = `tef_${crypto.randomBytes(16).toString('hex')}`;
    const now = new Date();
    const tracked: TrackedTx = {
      id: transactionId,
      orderId: request.orderId,
      method: request.method,
      amount: request.amount,
      status: PaymentStatus.PROCESSING,
      createdAt: now,
      updatedAt: now,
      metadata: {
        provider: 'plugpag-android',
        ...(request.metadata || {}),
      },
      message: 'Aguardando confirmação do aplicativo no terminal Smart POS.',
    };

    this.transactions.set(transactionId, tracked);

    return {
      transactionId,
      status: PaymentStatus.PROCESSING,
      message: tracked.message,
      metadata: { ...tracked.metadata },
    };
  }

  async queryPayment(transactionId: string): Promise<QueryPaymentResponse> {
    const tx = this.transactions.get(transactionId);
    if (!tx) {
      return {
        transactionId,
        status: PaymentStatus.ERROR,
        message: 'Transação TEF não encontrada',
      };
    }

    return this.toQueryResponse(tx);
  }

  async cancelPayment(request: CancelPaymentRequest): Promise<CancelPaymentResponse> {
    const tx = this.transactions.get(request.transactionId);
    if (!tx) {
      return { success: false, message: 'Transação não encontrada' };
    }

    if (tx.status === PaymentStatus.APPROVED) {
      return {
        success: false,
        message: 'Transação já aprovada; use fluxo administrativo de estorno se aplicável.',
      };
    }

    if (tx.status === PaymentStatus.DECLINED || tx.status === PaymentStatus.CANCELED || tx.status === PaymentStatus.ERROR) {
      return {
        success: false,
        message: 'Transação já encerrada no terminal.',
      };
    }

    tx.status = PaymentStatus.CANCELED;
    tx.message = request.reason || 'Cancelado pelo operador';
    tx.updatedAt = new Date();
    this.transactions.set(request.transactionId, tx);

    return {
      success: true,
      cancellationId: `canc_${crypto.randomBytes(8).toString('hex')}`,
      message: 'Cancelamento registrado; interrompa a operação no app nativo se ainda estiver em curso.',
    };
  }

  async reprintReceipt(transactionId: string): Promise<string> {
    const tx = this.transactions.get(transactionId);
    const body =
      tx?.receipt ||
      [tx?.receiptStore, tx?.receiptCustomer].filter(Boolean).join('\n\n---\n\n') ||
      '';
    if (!body.trim()) {
      throw new Error('Comprovante não disponível para esta transação');
    }
    return body;
  }

  /**
   * Atualiza estado local com o retorno do SDK no dispositivo.
   * Retorna null se validação falhar (id inexistente, orderId diferente, estado inválido).
   */
  applyDeviceResult(payload: PlugPagAndroidDeviceResultPayload): QueryPaymentResponse | null {
    const transactionId = String(payload.transactionId || '').trim();
    const orderId = String(payload.orderId || '').trim();
    if (!transactionId || !orderId) {
      return null;
    }

    const tx = this.transactions.get(transactionId);
    if (!tx || tx.orderId !== orderId) {
      return null;
    }

    if (tx.status !== PaymentStatus.PENDING && tx.status !== PaymentStatus.PROCESSING) {
      return null;
    }

    const nextStatus =
      typeof payload.status === 'string'
        ? parseTerminalStatus(payload.status)
        : TERMINAL_STATUSES.has(payload.status as PaymentStatus)
        ? (payload.status as PaymentStatus)
        : null;

    if (!nextStatus || !TERMINAL_STATUSES.has(nextStatus)) {
      return null;
    }

    tx.status = nextStatus;
    tx.message = payload.message ?? tx.message;
    tx.providerTransactionId = payload.providerTransactionId ?? tx.providerTransactionId;
    tx.authorizationCode = payload.authorizationCode ?? tx.authorizationCode;
    tx.receipt = payload.receipt ?? tx.receipt;
    tx.receiptStore = payload.receiptStore ?? tx.receiptStore;
    tx.receiptCustomer = payload.receiptCustomer ?? tx.receiptCustomer;
    tx.nsuSitef = payload.nsuSitef ?? tx.nsuSitef;
    tx.nsuHost = payload.nsuHost ?? tx.nsuHost;
    tx.transactionDateTime = payload.transactionDateTime ?? tx.transactionDateTime;
    tx.metadata = { ...(tx.metadata || {}), ...(payload.metadata || {}), deviceResultAt: new Date().toISOString() };
    tx.updatedAt = new Date();
    this.transactions.set(transactionId, tx);

    return this.toQueryResponse(tx);
  }

  private toQueryResponse(tx: TrackedTx): QueryPaymentResponse {
    return {
      transactionId: tx.id,
      status: tx.status,
      providerTransactionId: tx.providerTransactionId,
      authorizationCode: tx.authorizationCode,
      receipt: tx.receipt || tx.receiptStore || tx.receiptCustomer,
      receiptStore: tx.receiptStore,
      receiptCustomer: tx.receiptCustomer,
      nsuSitef: tx.nsuSitef,
      nsuHost: tx.nsuHost,
      transactionDateTime: tx.transactionDateTime,
      message: tx.message,
      metadata: tx.metadata,
    };
  }

  adminOperations = {
    administrativeCancel: async (transactionId: string): Promise<CancelPaymentResponse> => {
      return this.cancelPayment({
        transactionId,
        orderId: '',
        reason: 'Cancelamento administrativo PlugPag Android',
      });
    },

    reprintReceipt: async (transactionId: string): Promise<string> => {
      return this.reprintReceipt(transactionId);
    },

    queryPendingTransactions: async (): Promise<QueryPaymentResponse[]> => {
      const out: QueryPaymentResponse[] = [];
      this.transactions.forEach((tx) => {
        if (tx.status === PaymentStatus.PENDING || tx.status === PaymentStatus.PROCESSING) {
          out.push(this.toQueryResponse(tx));
        }
      });
      return out;
    },

    closeBatch: async (): Promise<{ success: boolean; message: string }> => {
      return {
        success: false,
        message: 'Fechamento de lote não aplicável ao fluxo PlugPag Android nesta versão.',
      };
    },
  };
}
