/**
 * Payment Gateway - Arquitetura abstrata para provedores de pagamento
 * Suporta PIX, TEF (Crédito/Débito) e outros métodos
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
  TIMEOUT = 'TIMEOUT',           // Timeout (cliente não pagou)
  ERROR = 'ERROR',               // Erro técnico
}

export interface PaymentTransaction {
  id: string;
  orderId: string;
  method: PaymentMethod;
  amount: number;
  status: PaymentStatus;
  providerTransactionId?: string;
  qrCode?: string;              // Para PIX
  qrCodeBase64?: string;        // QR Code em base64 para exibição
  authorizationCode?: string;   // NSU/código de autorização (TEF)
  receipt?: string;             // Comprovante (TEF)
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
  metadata?: Record<string, any>;
}

export interface InitiatePaymentResponse {
  transactionId: string;
  status: PaymentStatus;
  qrCode?: string;
  qrCodeBase64?: string;
  expiresAt?: Date;
  message?: string;
}

export interface CancelPaymentRequest {
  transactionId: string;
  orderId: string;
  reason?: string;
}

export interface CancelPaymentResponse {
  success: boolean;
  cancellationId?: string;
  message?: string;
}

export interface QueryPaymentResponse {
  transactionId: string;
  status: PaymentStatus;
  authorizationCode?: string;
  receipt?: string;
  message?: string;
}

/**
 * Interface base para todos os provedores de pagamento
 */
export interface IPaymentProvider {
  /**
   * Iniciar uma transação de pagamento
   */
  initiatePayment(request: InitiatePaymentRequest): Promise<InitiatePaymentResponse>;

  /**
   * Consultar status de uma transação
   */
  queryPayment(transactionId: string): Promise<QueryPaymentResponse>;

  /**
   * Cancelar uma transação (estorno/cancelamento administrativo)
   */
  cancelPayment(request: CancelPaymentRequest): Promise<CancelPaymentResponse>;

  /**
   * Reimpressão de comprovante (TEF)
   */
  reprintReceipt?(transactionId: string): Promise<string>;
}

/**
 * Interface específica para provedores PIX
 */
export interface IPixProvider extends IPaymentProvider {
  /**
   * Verificar se o QR Code ainda é válido
   */
  isQrCodeValid(transactionId: string): Promise<boolean>;

  /**
   * Webhook/callback quando PIX é confirmado
   */
  handlePixConfirmation(providerTransactionId: string): Promise<void>;
}

/**
 * Interface específica para provedores TEF
 */
export interface ITefProvider extends IPaymentProvider {
  /**
   * Aprovar transação manualmente (confirmação visual do operador)
   */
  approveTransaction?(transactionId: string): Promise<QueryPaymentResponse>;

  /**
   * Recusar transação manualmente (confirmação visual do operador)
   */
  declineTransaction?(transactionId: string): Promise<QueryPaymentResponse>;

  /**
   * Operações administrativas do terminal
   */
  adminOperations: {
    /**
     * Cancelamento administrativo com senha gerencial
     */
    administrativeCancel(transactionId: string, password?: string): Promise<CancelPaymentResponse>;

    /**
     * Reimpressão de comprovante
     */
    reprintReceipt(transactionId: string): Promise<string>;

    /**
     * Consulta de transações pendentes no terminal
     */
    queryPendingTransactions(): Promise<QueryPaymentResponse[]>;

    /**
     * Fechamento de lote (batch close)
     */
    closeBatch(): Promise<{ success: boolean; message: string }>;
  };
}
