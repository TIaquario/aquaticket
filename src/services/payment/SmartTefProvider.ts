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

interface SmartTefConfig {
  apiBaseUrl: string;
  apiToken: string;
  timeoutMs: number;
  defaultTargetMode: 'POS' | 'USER' | 'BROADCAST';
  defaultTargetValue?: string;
}

export interface SmartTefRuntimeOverride {
  apiBaseUrl?: string;
  apiToken?: string;
  timeoutMs?: number;
  defaultTargetMode?: 'POS' | 'USER' | 'BROADCAST';
  defaultTargetValue?: string;
}

interface SmartTefTrackedTransaction {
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
  metadata?: Record<string, unknown>;
  createdAt: Date;
  updatedAt: Date;
}

export interface SmartTefLocalLogEntry {
  id: string;
  level: 'INFO' | 'WARN' | 'ERROR';
  event: string;
  message: string;
  details?: Record<string, unknown>;
  createdAt: string;
}

const normalizeBaseUrl = (value: string | undefined): string =>
  String(value || '').trim().replace(/\/+$/, '');

const parseTimeout = (value: string | undefined, fallback = 60000): number => {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 1000 ? parsed : fallback;
};

let runtimeOverride: SmartTefRuntimeOverride | null = null;
const smartTefLocalLogs: SmartTefLocalLogEntry[] = [];
const SMARTTEF_MAX_LOGS = 100;

const appendSmartTefLocalLog = (
  level: SmartTefLocalLogEntry['level'],
  event: string,
  message: string,
  details?: Record<string, unknown>
): void => {
  smartTefLocalLogs.unshift({
    id: `smarttef_log_${crypto.randomBytes(8).toString('hex')}`,
    level,
    event,
    message,
    details,
    createdAt: new Date().toISOString(),
  });

  if (smartTefLocalLogs.length > SMARTTEF_MAX_LOGS) {
    smartTefLocalLogs.splice(SMARTTEF_MAX_LOGS);
  }
};

const normalizeTargetMode = (value: string | undefined): 'POS' | 'USER' | 'BROADCAST' => {
  const normalized = String(value || '').trim().toUpperCase();
  if (normalized === 'USER') return 'USER';
  if (normalized === 'BROADCAST') return 'BROADCAST';
  return 'POS';
};

const buildSmartTefConfig = (overrides: Partial<SmartTefConfig> = {}): SmartTefConfig => ({
  apiBaseUrl: normalizeBaseUrl(overrides.apiBaseUrl || runtimeOverride?.apiBaseUrl || process.env.SMARTTEF_API_BASE_URL),
  apiToken: String(overrides.apiToken || runtimeOverride?.apiToken || process.env.SMARTTEF_API_TOKEN || '').trim(),
  timeoutMs: parseTimeout(
    String(overrides.timeoutMs ?? runtimeOverride?.timeoutMs ?? process.env.SMARTTEF_TIMEOUT_MS),
    60000
  ),
  defaultTargetMode: normalizeTargetMode(
    String(overrides.defaultTargetMode || runtimeOverride?.defaultTargetMode || process.env.SMARTTEF_TARGET_MODE || 'POS')
  ),
  defaultTargetValue:
    String(overrides.defaultTargetValue || runtimeOverride?.defaultTargetValue || process.env.SMARTTEF_TARGET_VALUE || '')
      .trim() || undefined,
});

export function setSmartTefRuntimeConfigOverride(override: SmartTefRuntimeOverride | null): void {
  runtimeOverride = override ? { ...override } : null;
  appendSmartTefLocalLog('INFO', 'RUNTIME_OVERRIDE_UPDATED', 'Runtime do Smart TEF atualizado.', {
    usingOverride: Boolean(override),
    apiBaseUrl: override?.apiBaseUrl || null,
    defaultTargetMode: override?.defaultTargetMode || null,
    defaultTargetValue: override?.defaultTargetValue || null,
  });
}

export function applySmartTefOperationalSettings(settings: Record<string, unknown> | null | undefined): void {
  if (!settings) {
    setSmartTefRuntimeConfigOverride(null);
    return;
  }

  setSmartTefRuntimeConfigOverride({
    apiBaseUrl: String(settings.smartTefApiBaseUrl || '').trim() || undefined,
    apiToken: String(settings.smartTefApiToken || '').trim() || undefined,
    timeoutMs: Number(settings.smartTefTimeoutMs || 60000),
    defaultTargetMode: normalizeTargetMode(String(settings.smartTefTargetMode || 'POS')),
    defaultTargetValue: String(settings.smartTefTargetValue || '').trim() || undefined,
  });
}

export function getSmartTefRuntimeInfo() {
  const config = buildSmartTefConfig();
  return {
    usingOverride: Boolean(runtimeOverride),
    providerReady: Boolean(config.apiBaseUrl && config.apiToken),
    config,
    summary: {
      apiBaseUrl: config.apiBaseUrl,
      timeoutMs: config.timeoutMs,
      defaultTargetMode: config.defaultTargetMode,
      defaultTargetValue: config.defaultTargetValue || null,
      tokenConfigured: Boolean(config.apiToken),
    },
  };
}

export function getSmartTefLocalLogs(): SmartTefLocalLogEntry[] {
  return [...smartTefLocalLogs];
}

export function clearSmartTefLocalLogs(): void {
  smartTefLocalLogs.length = 0;
  appendSmartTefLocalLog('INFO', 'LOGS_CLEARED', 'Histórico local do Smart TEF limpo pelo operador.');
}

/**
 * Provider esqueleto para Smart TEF.
 *
 * Esta classe já se encaixa no contrato interno do AquaTicket, mas a
 * implementação real das chamadas depende da documentação oficial da API
 * Smart TEF (payloads, autenticação, consulta de status, estorno e impressão).
 */
export class SmartTefProvider implements ITefProvider {
  private readonly transactions = new Map<string, SmartTefTrackedTransaction>();

  constructor(config: Partial<SmartTefConfig> = {}) {
    setSmartTefRuntimeConfigOverride(config);
  }

  async initiatePayment(request: InitiatePaymentRequest): Promise<InitiatePaymentResponse> {
    this.ensureConfigured();
    this.ensureSupportedMethod(request.method);

    const transactionId = `smarttef_${crypto.randomBytes(16).toString('hex')}`;

    const tracked: SmartTefTrackedTransaction = {
      id: transactionId,
      orderId: request.orderId,
      method: request.method,
      amount: request.amount,
      status: PaymentStatus.ERROR,
      metadata: {
        provider: 'smarttef',
        implementationStatus: 'SCAFFOLD_ONLY',
        targetMode: this.getConfig().defaultTargetMode,
        targetValue: this.getConfig().defaultTargetValue || null,
        requestedAt: new Date().toISOString(),
      },
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    this.transactions.set(transactionId, tracked);
    appendSmartTefLocalLog(
      'WARN',
      'INITIATE_PAYMENT_BLOCKED',
      'Tentativa de iniciar pagamento Smart TEF com provider ainda em modo scaffold.',
      {
        orderId: request.orderId,
        amount: request.amount,
        method: request.method,
        targetMode: this.getConfig().defaultTargetMode,
        targetValue: this.getConfig().defaultTargetValue || null,
      }
    );

    throw new Error(
      'Smart TEF ainda está em modo de preparação. Falta conectar os endpoints oficiais de venda, consulta, estorno e impressão.'
    );
  }

  async queryPayment(transactionId: string): Promise<QueryPaymentResponse> {
    this.ensureConfigured();

    const tx = this.transactions.get(transactionId);
    if (!tx) {
      return {
        transactionId,
        status: PaymentStatus.ERROR,
        message: 'Transação Smart TEF não encontrada',
      };
    }

    return {
      transactionId,
      status: tx.status,
      providerTransactionId: tx.providerTransactionId,
      authorizationCode: tx.authorizationCode,
      receipt: tx.receipt,
      receiptStore: tx.receiptStore,
      receiptCustomer: tx.receiptCustomer,
      metadata: tx.metadata,
      message:
        'Consulta Smart TEF ainda depende da documentação oficial do provider. Estado local retornado para rastreabilidade.',
    };
  }

  async cancelPayment(request: CancelPaymentRequest): Promise<CancelPaymentResponse> {
    this.ensureConfigured();

    const tx = this.transactions.get(request.transactionId);
    if (!tx) {
      return {
        success: false,
        message: 'Transação Smart TEF não encontrada',
      };
    }

    return {
      success: false,
      message:
        'Cancelamento Smart TEF ainda não está conectado. Falta implementar o endpoint oficial de cancelamento/estorno.',
    };
  }

  async reprintReceipt(transactionId: string): Promise<string> {
    const tx = this.transactions.get(transactionId);
    if (!tx?.receipt) {
      throw new Error(
        'Reimpressão Smart TEF ainda não está disponível. Falta implementar o fluxo oficial do provider.'
      );
    }
    return tx.receipt;
  }

  adminOperations = {
    administrativeCancel: async (transactionId: string): Promise<CancelPaymentResponse> => {
      return this.cancelPayment({
        transactionId,
        orderId: '',
        reason: 'Cancelamento administrativo Smart TEF',
      });
    },

    reprintReceipt: async (transactionId: string): Promise<string> => {
      return this.reprintReceipt(transactionId);
    },

    queryPendingTransactions: async (): Promise<QueryPaymentResponse[]> => {
      return Array.from(this.transactions.values())
        .filter((tx) => tx.status === PaymentStatus.PENDING || tx.status === PaymentStatus.PROCESSING)
        .map((tx) => ({
          transactionId: tx.id,
          status: tx.status,
          providerTransactionId: tx.providerTransactionId,
          authorizationCode: tx.authorizationCode,
          receipt: tx.receipt,
          receiptStore: tx.receiptStore,
          receiptCustomer: tx.receiptCustomer,
          metadata: tx.metadata,
          message: 'Pendência Smart TEF registrada localmente. Consulta real depende da API oficial.',
        }));
    },

    closeBatch: async (): Promise<{ success: boolean; message: string }> => {
      return {
        success: false,
        message:
          'Fechamento de lote Smart TEF ainda não está implementado. Falta validar se o provider expõe essa operação por API.',
      };
    },
  };

  private ensureConfigured(): void {
    const config = this.getConfig();
    if (!config.apiBaseUrl || !config.apiToken) {
      throw new Error(
        'Smart TEF não configurado. Defina SMARTTEF_API_BASE_URL e SMARTTEF_API_TOKEN antes de ativar este provider.'
      );
    }
  }

  private getConfig(): SmartTefConfig {
    return buildSmartTefConfig();
  }

  private ensureSupportedMethod(method: PaymentMethod): void {
    if (
      method !== PaymentMethod.CREDIT &&
      method !== PaymentMethod.DEBIT &&
      method !== PaymentMethod.PIX
    ) {
      throw new Error(`Smart TEF não suporta o método ${method} nesta implementação inicial.`);
    }
  }
}
