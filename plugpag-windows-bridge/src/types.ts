export type BridgeMode = 'mock' | 'sdk';
export type PaymentMethod = 'CREDITO' | 'DEBITO' | 'PIX' | 'VOUCHER';
export type PaymentStatus = 'PENDING' | 'APPROVED' | 'DECLINED' | 'CANCELED' | 'ERROR';

export interface BridgeConfig {
  port: number;
  host: string;
  mode: BridgeMode;
  pythonExecutable: string;
  bluetoothPort: string;
  dllDirectory: string;
  appName: string;
  appVersion: string;
  activationCode: string;
  terminalSerial: string;
  terminalName: string;
  paired: boolean;
  printReceipt: boolean;
  autoApproveMs: number;
}

export interface BridgeLogEntry {
  id: string;
  level: 'INFO' | 'WARN' | 'ERROR';
  event: string;
  message: string;
  details?: Record<string, unknown>;
  createdAt: string;
}

export interface BridgeTransaction {
  id: string;
  orderId: string;
  amount: number;
  method: PaymentMethod;
  installments: number;
  installmentType: 'A_VISTA' | 'LOJA' | 'EMISSOR';
  status: PaymentStatus;
  nsu?: string;
  authorizationCode?: string;
  brand?: string;
  providerTransactionId?: string;
  receiptStore?: string;
  receiptCustomer?: string;
  createdAt: string;
  updatedAt: string;
  metadata?: Record<string, unknown>;
}

export interface PaymentInitiatePayload {
  orderId?: string;
  amount?: number;
  method?: string;
  installments?: number;
  installmentType?: 'A_VISTA' | 'LOJA' | 'EMISSOR';
  userReference?: string;
}

export interface PaymentCancelPayload {
  transactionId?: string;
  reason?: string;
}

export interface PaymentReprintPayload {
  transactionId?: string;
}

export interface BridgeStore {
  getConfig(): BridgeConfig;
  saveConfig(next: BridgeConfig): void;
  getTransactions(): BridgeTransaction[];
  setTransactions(next: BridgeTransaction[]): void;
  findTransaction(id: string): BridgeTransaction | undefined;
  appendLog(
    level: BridgeLogEntry['level'],
    event: string,
    message: string,
    details?: Record<string, unknown>
  ): void;
}

export interface PlugPagBridgeProvider {
  initiatePayment(payload: PaymentInitiatePayload): Promise<{
    success: boolean;
    status?: string;
    transactionId?: string;
    message?: string;
    error?: string;
    code?: number;
  }>;
  cancelPayment(payload: PaymentCancelPayload): Promise<{
    success: boolean;
    message?: string;
    error?: string;
    transaction?: BridgeTransaction;
    code?: number;
  }>;
  reprintReceipt(payload: PaymentReprintPayload): Promise<{
    success: boolean;
    message?: string;
    error?: string;
    receiptStore?: string | null;
    receiptCustomer?: string | null;
    code?: number;
  }>;
}
