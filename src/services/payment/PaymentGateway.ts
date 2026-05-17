/**
 * Payment Gateway - Arquitetura abstrata para provedores de pagamento
 * Suporta PIX, TEF (Credito/Debito) e outros metodos
 */

export enum PaymentMethod {
  PIX = 'PIX',
  CREDIT = 'CREDITO',
  DEBIT = 'DEBITO',
  CASH = 'DINHEIRO',
}

export enum PaymentStatus {
  PENDING = 'PENDING',           // Aguardando pagamento
  PROCESSING = 'PROCESSING',     // Processando (TEF comunicando com terminal)
  APPROVED = 'APPROVED',         // Aprovado
  DECLINED = 'DECLINED',         // Recusado
  CANCELED = 'CANCELED',         // Cancelado
  TIMEOUT = 'TIMEOUT',           // Timeout (cliente nao pagou)
  ERROR = 'ERROR',               // Erro tecnico
}

export type PaymentLifecycleState =
  | 'CREATED'
  | 'AUTHORIZED'
  | 'CAPTURED'
  | 'FAILED'
  | 'REVERSED'
  | 'REFUNDED'
  | 'CANCELED';

export interface PaymentTransaction {
  id: string;
  orderId: string;
  method: PaymentMethod;
  amount: number;
  status: PaymentStatus;
  providerTransactionId?: string;
  qrCode?: string;              // Para PIX
  qrCodeBase64?: string;        // QR Code em base64 para exibicao
  authorizationCode?: string;   // NSU/codigo de autorizacao (TEF)
  receipt?: string;             // Comprovante (TEF)
  receiptStore?: string;        // Via estabelecimento (TEF)
  receiptCustomer?: string;     // Via cliente (TEF)
  nsuSitef?: string;            // NSU SiTef
  nsuHost?: string;             // NSU Host
  transactionDateTime?: string; // Data/hora retornada pelo provider
  errorMessage?: string;
  metadata?: Record<string, any>;
  createdAt: Date;
  updatedAt: Date;
  expiresAt?: Date;
}

export interface InitiatePaymentRequest {
  orderId: string;
  amount: number;
  method: PaymentMethod;
  description?: string;
  customerDocument?: string;    // CPF/CNPJ para PIX
  idempotencyKey?: string;
  metadata?: Record<string, any>;
}

export interface InitiatePaymentResponse {
  transactionId: string;
  status: PaymentStatus;
  lifecycleState?: PaymentLifecycleState;
  idempotencyKey?: string;
  providerTransactionId?: string;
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
  message?: string;
  metadata?: Record<string, any>;
}

export interface CancelPaymentRequest {
  transactionId: string;
  orderId: string;
  reason?: string;
  amount?: number;
  metadata?: Record<string, any>;
}

export interface CancelPaymentResponse {
  success: boolean;
  cancellationId?: string;
  message?: string;
}

export interface QueryPaymentResponse {
  transactionId: string;
  status: PaymentStatus;
  lifecycleState?: PaymentLifecycleState;
  providerTransactionId?: string;
  authorizationCode?: string;
  receipt?: string;
  receiptStore?: string;
  receiptCustomer?: string;
  nsuSitef?: string;
  nsuHost?: string;
  transactionDateTime?: string;
  message?: string;
  metadata?: Record<string, any>;
}

/**
 * Interface base para todos os provedores de pagamento
 */
export interface IPaymentProvider {
  /**
   * Iniciar uma transacao de pagamento
   */
  initiatePayment(request: InitiatePaymentRequest): Promise<InitiatePaymentResponse>;

  /**
   * Consultar status de uma transacao
   */
  queryPayment(transactionId: string): Promise<QueryPaymentResponse>;

  /**
   * Cancelar uma transacao (estorno/cancelamento administrativo)
   */
  cancelPayment(request: CancelPaymentRequest): Promise<CancelPaymentResponse>;

  /**
   * Reimpressao de comprovante (TEF)
   */
  reprintReceipt?(transactionId: string): Promise<string>;
}

/**
 * Interface especifica para provedores PIX
 */
export interface IPixProvider extends IPaymentProvider {
  /**
   * Verificar se o QR Code ainda e valido
   */
  isQrCodeValid(transactionId: string): Promise<boolean>;

  /**
   * Webhook/callback quando PIX e confirmado
   */
  handlePixConfirmation(providerTransactionId: string): Promise<void>;
}

/**
 * Interface especifica para provedores TEF
 */
export interface ITefProvider extends IPaymentProvider {
  /**
   * Aprovar transacao manualmente (confirmacao visual do operador)
   */
  approveTransaction?(transactionId: string): Promise<QueryPaymentResponse>;

  /**
   * Recusar transacao manualmente (confirmacao visual do operador)
   */
  declineTransaction?(transactionId: string): Promise<QueryPaymentResponse>;

  /**
   * Operacoes administrativas do terminal
   */
  adminOperations: {
    /**
     * Cancelamento administrativo com senha gerencial
     */
    administrativeCancel(transactionId: string, password?: string): Promise<CancelPaymentResponse>;

    /**
     * Reimpressao de comprovante
     */
    reprintReceipt(transactionId: string): Promise<string>;

    /**
     * Consulta de transacoes pendentes no terminal
     */
    queryPendingTransactions(): Promise<QueryPaymentResponse[]>;

    /**
     * Fechamento de lote (batch close)
     */
    closeBatch(): Promise<{ success: boolean; message: string }>;
  };
}
