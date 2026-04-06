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

interface PlugPagBridgeConfig {
  baseUrl: string;
  timeoutMs: number;
}

export interface PlugPagBridgeRuntimeOverride {
  baseUrl?: string;
  timeoutMs?: number;
}

const normalizeBaseUrl = (value: string | undefined): string =>
  String(value || '').trim().replace(/\/+$/, '');

const parseTimeout = (value: string | undefined, fallback = 15000): number => {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 1000 ? parsed : fallback;
};

let runtimeOverride: PlugPagBridgeRuntimeOverride | null = null;

const buildConfig = (): PlugPagBridgeConfig => ({
  baseUrl: normalizeBaseUrl(
    runtimeOverride?.baseUrl || process.env.PLUGPAG_BRIDGE_BASE_URL || 'http://127.0.0.1:3051'
  ),
  timeoutMs: parseTimeout(String(runtimeOverride?.timeoutMs ?? process.env.PLUGPAG_BRIDGE_TIMEOUT_MS), 15000),
});

export function applyPlugPagBridgeOperationalSettings(settings: Record<string, unknown> | null | undefined): void {
  runtimeOverride = settings
    ? {
        baseUrl: String(settings.plugpagBridgeBaseUrl || '').trim() || undefined,
        timeoutMs: Number(settings.plugpagBridgeTimeoutMs || 15000),
      }
    : null;
}

export function getPlugPagBridgeRuntimeInfo() {
  const config = buildConfig();
  return {
    usingOverride: Boolean(runtimeOverride),
    config: {
      baseUrl: config.baseUrl,
      timeoutMs: config.timeoutMs,
    },
    providerReady: Boolean(config.baseUrl),
  };
}

async function fetchJson<T>(path: string, init: RequestInit = {}): Promise<T> {
  const controller = new AbortController();
  const config = buildConfig();
  const timeout = setTimeout(() => controller.abort(), config.timeoutMs);

  try {
    const response = await fetch(`${config.baseUrl}${path}`, {
      ...init,
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        ...(init.headers || {}),
      },
    });
    const data = await response.json().catch(() => null);
    if (!response.ok) {
      throw new Error(data?.message || data?.error || `Falha na bridge PlugPag (${response.status})`);
    }
    return data as T;
  } finally {
    clearTimeout(timeout);
  }
}

const mapMethod = (method: PaymentMethod): 'CREDITO' | 'DEBITO' | 'PIX' => {
  if (method === PaymentMethod.CREDIT) return 'CREDITO';
  if (method === PaymentMethod.DEBIT) return 'DEBITO';
  if (method === PaymentMethod.PIX) return 'PIX';
  throw new Error(`Método ${method} não suportado pela bridge PlugPag.`);
};

const mapStatus = (status: string | undefined): PaymentStatus => {
  const normalized = String(status || '').trim().toUpperCase();
  if (normalized === 'APPROVED') return PaymentStatus.APPROVED;
  if (normalized === 'DECLINED') return PaymentStatus.DECLINED;
  if (normalized === 'CANCELED') return PaymentStatus.CANCELED;
  if (normalized === 'ERROR') return PaymentStatus.ERROR;
  if (normalized === 'PROCESSING') return PaymentStatus.PROCESSING;
  return PaymentStatus.PENDING;
};

export class PlugPagBridgeTefProvider implements ITefProvider {
  async initiatePayment(request: InitiatePaymentRequest): Promise<InitiatePaymentResponse> {
    if (request.method !== PaymentMethod.CREDIT && request.method !== PaymentMethod.DEBIT && request.method !== PaymentMethod.PIX) {
      throw new Error(`PlugPag bridge não suporta o método ${request.method}.`);
    }

    const data = await fetchJson<{
      transactionId: string;
      status: string;
      message?: string;
    }>('/payment/initiate', {
      method: 'POST',
      body: JSON.stringify({
        orderId: request.orderId,
        amount: Math.round(Number(request.amount || 0) * 100),
        method: mapMethod(request.method),
        installments: 1,
        installmentType: 'A_VISTA',
        userReference: request.metadata?.userReference || null,
      }),
    });

    return {
      transactionId: data.transactionId,
      status: mapStatus(data.status),
      message: data.message || 'Pagamento enviado para a bridge PlugPag.',
      metadata: {
        provider: 'plugpag-bridge',
      },
    };
  }

  async queryPayment(transactionId: string): Promise<QueryPaymentResponse> {
    const data = await fetchJson<{
      success: boolean;
      transaction: {
        id: string;
        status: string;
        providerTransactionId?: string;
        authorizationCode?: string;
        receiptStore?: string;
        receiptCustomer?: string;
        nsu?: string;
        updatedAt?: string;
        metadata?: Record<string, unknown>;
      };
    }>(`/transactions/${encodeURIComponent(transactionId)}`);

    return {
      transactionId: data.transaction.id,
      status: mapStatus(data.transaction.status),
      providerTransactionId: data.transaction.providerTransactionId,
      authorizationCode: data.transaction.authorizationCode,
      receiptStore: data.transaction.receiptStore,
      receiptCustomer: data.transaction.receiptCustomer,
      receipt: data.transaction.receiptStore || data.transaction.receiptCustomer,
      nsuHost: data.transaction.nsu,
      transactionDateTime: data.transaction.updatedAt,
      metadata: {
        provider: 'plugpag-bridge',
        ...(data.transaction.metadata || {}),
      },
      message: 'Status consultado via bridge PlugPag.',
    };
  }

  async cancelPayment(request: CancelPaymentRequest): Promise<CancelPaymentResponse> {
    const data = await fetchJson<{
      success: boolean;
      message?: string;
    }>('/payment/cancel', {
      method: 'POST',
      body: JSON.stringify({
        transactionId: request.transactionId,
        reason: request.reason || 'Cancelamento solicitado pelo AquaTicket',
      }),
    });

    return {
      success: Boolean(data.success),
      message: data.message || 'Cancelamento enviado para a bridge PlugPag.',
    };
  }

  async reprintReceipt(transactionId: string): Promise<string> {
    const data = await fetchJson<{
      receiptStore?: string;
      receiptCustomer?: string;
    }>('/payment/reprint', {
      method: 'POST',
      body: JSON.stringify({ transactionId }),
    });

    return data.receiptStore || data.receiptCustomer || '';
  }

  adminOperations = {
    administrativeCancel: async (transactionId: string): Promise<CancelPaymentResponse> => {
      return this.cancelPayment({
        transactionId,
        orderId: '',
        reason: 'Cancelamento administrativo via bridge PlugPag',
      });
    },

    reprintReceipt: async (transactionId: string): Promise<string> => {
      return this.reprintReceipt(transactionId);
    },

    queryPendingTransactions: async (): Promise<QueryPaymentResponse[]> => {
      const data = await fetchJson<{
        items: Array<{
          id: string;
          status: string;
          providerTransactionId?: string;
          authorizationCode?: string;
          receiptStore?: string;
          receiptCustomer?: string;
          nsu?: string;
          updatedAt?: string;
          metadata?: Record<string, unknown>;
        }>;
      }>('/transactions');

      return data.items
        .filter((item) => ['PENDING', 'PROCESSING'].includes(String(item.status || '').toUpperCase()))
        .map((item) => ({
          transactionId: item.id,
          status: mapStatus(item.status),
          providerTransactionId: item.providerTransactionId,
          authorizationCode: item.authorizationCode,
          receiptStore: item.receiptStore,
          receiptCustomer: item.receiptCustomer,
          receipt: item.receiptStore || item.receiptCustomer,
          nsuHost: item.nsu,
          transactionDateTime: item.updatedAt,
          metadata: {
            provider: 'plugpag-bridge',
            ...(item.metadata || {}),
          },
          message: 'Pendência consultada via bridge PlugPag.',
        }));
    },

    closeBatch: async (): Promise<{ success: boolean; message: string }> => {
      return {
        success: false,
        message: 'Fechamento de lote ainda não foi exposto pela bridge PlugPag.',
      };
    },
  };
}
