import crypto from 'crypto';
import {
  ITefProvider,
  InitiatePaymentRequest,
  InitiatePaymentResponse,
  QueryPaymentResponse,
  CancelPaymentRequest,
  CancelPaymentResponse,
  PaymentStatus,
  PaymentMethod,
} from './PaymentGateway';

interface MockTefTransaction {
  id: string;
  orderId: string;
  method: PaymentMethod;
  amount: number;
  status: PaymentStatus;
  authorizationCode?: string;
  receipt?: string;
  createdAt: Date;
}

/**
 * Mock Provider para TEF - Simula terminal de pagamento
 * Use como referência para implementar Sitef, Rede, Stone, etc.
 */
export class MockTefProvider implements ITefProvider {
  private transactions: Map<string, MockTefTransaction> = new Map();
  private simulateApproval: boolean = true; // Simular aprovação (true) ou recusa (false)

  constructor(options?: { simulateApproval?: boolean }) {
    if (options?.simulateApproval !== undefined) {
      this.simulateApproval = options.simulateApproval;
    }
  }

  /**
   * Iniciar transação TEF
   * Simula comunicação com terminal de cartão
   */
  async initiatePayment(request: InitiatePaymentRequest): Promise<InitiatePaymentResponse> {
    const transactionId = `tef_${crypto.randomBytes(16).toString('hex')}`;

    const transaction: MockTefTransaction = {
      id: transactionId,
      orderId: request.orderId,
      method: request.method,
      amount: request.amount,
      status: PaymentStatus.PROCESSING,
      createdAt: new Date(),
    };

    this.transactions.set(transactionId, transaction);

    // Simular processamento do terminal (3 segundos)
    this.simulateTerminalProcessing(transactionId, 3000);

    return {
      transactionId,
      status: PaymentStatus.PROCESSING,
      message: 'Aguarde... Processando no terminal de pagamento',
    };
  }

  /**
   * Consultar status da transação TEF
   */
  async queryPayment(transactionId: string): Promise<QueryPaymentResponse> {
    const transaction = this.transactions.get(transactionId);

    if (!transaction) {
      return {
        transactionId,
        status: PaymentStatus.ERROR,
        message: 'Transação não encontrada',
      };
    }

    return {
      transactionId,
      status: transaction.status,
      authorizationCode: transaction.authorizationCode,
      receipt: transaction.receipt,
      message: this.getStatusMessage(transaction.status),
    };
  }

  /**
   * Cancelar transação TEF
   */
  async cancelPayment(request: CancelPaymentRequest): Promise<CancelPaymentResponse> {
    const transaction = this.transactions.get(request.transactionId);

    if (!transaction) {
      return {
        success: false,
        message: 'Transação não encontrada',
      };
    }

    if (transaction.status !== PaymentStatus.APPROVED) {
      return {
        success: false,
        message: 'Apenas transações aprovadas podem ser canceladas',
      };
    }

    // Simular cancelamento administrativo
    transaction.status = PaymentStatus.CANCELED;
    this.transactions.set(request.transactionId, transaction);

    return {
      success: true,
      cancellationId: `canc_${crypto.randomBytes(8).toString('hex')}`,
      message: 'Transação cancelada com sucesso',
    };
  }

  /**
   * Reimpressão de comprovante
   */
  async reprintReceipt(transactionId: string): Promise<string> {
    const transaction = this.transactions.get(transactionId);

    if (!transaction || !transaction.receipt) {
      throw new Error('Comprovante não disponível');
    }

    return transaction.receipt;
  }

  /**
   * Operações administrativas do terminal
   */
  adminOperations = {
    /**
     * Cancelamento administrativo com senha gerencial
     */
    administrativeCancel: async (
      transactionId: string,
      password?: string
    ): Promise<CancelPaymentResponse> => {
      // Em produção, validar senha gerencial
      if (password !== '123456' && password !== undefined) {
        return {
          success: false,
          message: 'Senha gerencial inválida',
        };
      }

      return this.cancelPayment({
        transactionId,
        orderId: '',
        reason: 'Cancelamento administrativo',
      });
    },

    /**
     * Reimpressão de comprovante
     */
    reprintReceipt: async (transactionId: string): Promise<string> => {
      return this.reprintReceipt(transactionId);
    },

    /**
     * Consultar transações pendentes no terminal
     */
    queryPendingTransactions: async (): Promise<QueryPaymentResponse[]> => {
      const pending: QueryPaymentResponse[] = [];

      this.transactions.forEach((tx) => {
        if (tx.status === PaymentStatus.PROCESSING) {
          pending.push({
            transactionId: tx.id,
            status: tx.status,
            message: 'Transação pendente no terminal',
          });
        }
      });

      return pending;
    },

    /**
     * Fechamento de lote (batch close)
     */
    closeBatch: async (): Promise<{ success: boolean; message: string }> => {
      // Simular fechamento de lote
      console.log('[MockTefProvider] Fechamento de lote simulado');
      return {
        success: true,
        message: 'Lote fechado com sucesso',
      };
    },
  };

  /**
   * Simular processamento do terminal
   */
  private simulateTerminalProcessing(transactionId: string, delayMs: number) {
    setTimeout(() => {
      const transaction = this.transactions.get(transactionId);
      if (!transaction || transaction.status !== PaymentStatus.PROCESSING) return;

      if (this.simulateApproval) {
        // Simular aprovação
        transaction.status = PaymentStatus.APPROVED;
        transaction.authorizationCode = this.generateAuthCode();
        transaction.receipt = this.generateReceipt(transaction);
        console.log(`[MockTefProvider] Transação ${transactionId} APROVADA`);
      } else {
        // Simular recusa
        transaction.status = PaymentStatus.DECLINED;
        console.log(`[MockTefProvider] Transação ${transactionId} RECUSADA`);
      }

      this.transactions.set(transactionId, transaction);
    }, delayMs);
  }

  /**
   * Gerar código de autorização (NSU)
   */
  private generateAuthCode(): string {
    return Math.floor(100000 + Math.random() * 900000).toString();
  }

  /**
   * Gerar comprovante simulado
   */
  private generateReceipt(transaction: MockTefTransaction): string {
    const now = new Date();
    return `
═══════════════════════════════════
         AQUÁRIO AQUATICKET
═══════════════════════════════════

COMPROVANTE DE ${transaction.method}

Data/Hora: ${now.toLocaleString('pt-BR')}
NSU: ${transaction.authorizationCode}
Código Autorização: ${transaction.authorizationCode}

Valor: R$ ${transaction.amount.toFixed(2)}

Status: APROVADO

═══════════════════════════════════
      OBRIGADO PELA PREFERÊNCIA
═══════════════════════════════════
    `.trim();
  }

  private getStatusMessage(status: PaymentStatus): string {
    const messages = {
      [PaymentStatus.PENDING]: 'Aguardando processamento',
      [PaymentStatus.PROCESSING]: 'Processando no terminal',
      [PaymentStatus.APPROVED]: 'Transação aprovada',
      [PaymentStatus.DECLINED]: 'Transação recusada pelo banco',
      [PaymentStatus.CANCELED]: 'Transação cancelada',
      [PaymentStatus.TIMEOUT]: 'Tempo limite excedido',
      [PaymentStatus.ERROR]: 'Erro na transação',
    };
    return messages[status] || 'Status desconhecido';
  }

  /**
   * Configurar comportamento do mock
   */
  setSimulateApproval(approve: boolean) {
    this.simulateApproval = approve;
  }

  /**
   * Obter transação (para debug/testes)
   */
  getTransaction(transactionId: string): MockTefTransaction | undefined {
    return this.transactions.get(transactionId);
  }
}
