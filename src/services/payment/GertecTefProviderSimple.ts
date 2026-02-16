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

interface GertecTransaction {
  id: string;
  orderId: string;
  method: PaymentMethod;
  amount: number;
  status: PaymentStatus;
  authorizationCode?: string;
  receipt?: string;
  nsuHost?: string;
  createdAt: Date;
  startTime: number;
}

/**
 * Provider TEF para PinPad Gertec PPC 930 - Modo Simplificado
 * Usa PinpadService para comunicação serial
 * Operador confirma manualmente no sistema
 */
export class GertecTefProviderSimple implements ITefProvider {
  private transactions: Map<string, GertecTransaction> = new Map();
  private comPort: string;

  constructor(comPort: string = 'COM4') {
    this.comPort = comPort;
    console.log(`[GertecTEF] 📌 Modo simplificado - PinpadService gerencia porta ${comPort}`);
  }

  /**
   * Iniciar pagamento TEF
   * Leitura de cartão feita pelo PinpadService
   */
  async initiatePayment(request: InitiatePaymentRequest): Promise<InitiatePaymentResponse> {
    const transactionId = `tef_${crypto.randomBytes(16).toString('hex')}`;

    const transaction: GertecTransaction = {
      id: transactionId,
      orderId: request.orderId,
      method: request.method,
      amount: request.amount,
      status: PaymentStatus.PROCESSING,
      createdAt: new Date(),
      startTime: Date.now(),
    };

    this.transactions.set(transactionId, transaction);

    console.log(`[GertecTEF] 💳 Transação ${transactionId} criada: ${request.method} - R$ ${request.amount.toFixed(2)}`);
    console.log('[GertecTEF] 👤 Aguardando confirmação manual do operador...');

    return {
      transactionId,
      status: PaymentStatus.PROCESSING,
      message: 'Aguardando confirmação do operador',
    };
  }

  /**
   * Consultar status da transação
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

    // Verificar timeout (60 segundos)
    const elapsed = Date.now() - transaction.startTime;
    if (elapsed > 60000 && transaction.status === PaymentStatus.PROCESSING) {
      transaction.status = PaymentStatus.TIMEOUT;
      this.transactions.set(transactionId, transaction);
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
   * Aprovar transação manualmente
   */
  async approveTransaction(transactionId: string, authCode?: string): Promise<QueryPaymentResponse> {
    const transaction = this.transactions.get(transactionId);
    
    if (!transaction) {
      console.error(`[GertecTEF] ❌ Transação ${transactionId} não encontrada`);
      return {
        transactionId,
        status: PaymentStatus.ERROR,
        message: 'Transação não encontrada',
      };
    }

    if (transaction.status !== PaymentStatus.PROCESSING) {
      console.error(`[GertecTEF] ❌ Transação ${transactionId} não está processando`);
      return {
        transactionId,
        status: transaction.status,
        message: 'Transação não está mais em processamento',
      };
    }

    transaction.status = PaymentStatus.APPROVED;
    transaction.authorizationCode = authCode || this.generateAuthCode();
    transaction.nsuHost = Math.floor(Math.random() * 1000000).toString();
    transaction.receipt = this.generateReceipt(transaction);

    this.transactions.set(transactionId, transaction);

    console.log(`[GertecTEF] ✅ Transação ${transactionId} APROVADA manualmente`);
    
    return {
      transactionId,
      status: PaymentStatus.APPROVED,
      authorizationCode: transaction.authorizationCode,
      receipt: transaction.receipt,
      message: 'Transação aprovada',
    };
  }

  /**
   * Recusar transação manualmente
   */
  async declineTransaction(transactionId: string): Promise<QueryPaymentResponse> {
    const transaction = this.transactions.get(transactionId);
    
    if (!transaction) {
      return {
        transactionId,
        status: PaymentStatus.ERROR,
        message: 'Transação não encontrada',
      };
    }

    transaction.status = PaymentStatus.DECLINED;
    this.transactions.set(transactionId, transaction);

    console.log(`[GertecTEF] ❌ Transação ${transactionId} RECUSADA manualmente`);
    
    return {
      transactionId,
      status: PaymentStatus.DECLINED,
      message: 'Transação recusada',
    };
  }

  /**
   * Cancelar transação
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

    transaction.status = PaymentStatus.CANCELED;
    this.transactions.set(request.transactionId, transaction);

    return {
      success: true,
      cancellationId: `canc_${crypto.randomBytes(8).toString('hex')}`,
      message: 'Transação cancelada',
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
   * Operações administrativas
   */
  adminOperations = {
    administrativeCancel: async (
      transactionId: string,
      password?: string
    ): Promise<CancelPaymentResponse> => {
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

    reprintReceipt: async (transactionId: string): Promise<string> => {
      return this.reprintReceipt(transactionId);
    },

    queryPendingTransactions: async (): Promise<QueryPaymentResponse[]> => {
      const pending: QueryPaymentResponse[] = [];

      this.transactions.forEach((tx) => {
        if (tx.status === PaymentStatus.PROCESSING) {
          pending.push({
            transactionId: tx.id,
            status: tx.status,
            message: 'Transação pendente - aguardando confirmação manual',
          });
        }
      });

      return pending;
    },

    closeBatch: async (): Promise<{ success: boolean; message: string }> => {
      console.log('[GertecTEF] 📊 Fechamento de lote (modo simplificado)');
      
      return {
        success: true,
        message: 'Lote fechado',
      };
    },
  };

  /**
   * Gerar código de autorização aleatório
   */
  private generateAuthCode(): string {
    return Math.floor(100000 + Math.random() * 900000).toString();
  }

  /**
   * Gerar comprovante
   */
  private generateReceipt(transaction: GertecTransaction): string {
    const tipo = transaction.method === PaymentMethod.CREDIT ? 'CREDITO' : 'DEBITO';
    const data = new Date().toLocaleString('pt-BR');

    return `
========================================
           COMPROVANTE ${tipo}
========================================
Data/Hora: ${data}
Valor: R$ ${transaction.amount.toFixed(2)}
Autorização: ${transaction.authorizationCode}
NSU: ${transaction.nsuHost}
Transação: ${transaction.id}
========================================
           Via Estabelecimento
========================================
    `.trim();
  }

  /**
   * Mensagem de status
   */
  private getStatusMessage(status: PaymentStatus): string {
    const messages: Record<PaymentStatus, string> = {
      [PaymentStatus.PENDING]: 'Aguardando início',
      [PaymentStatus.PROCESSING]: 'Processando no PinPad',
      [PaymentStatus.APPROVED]: 'Aprovado',
      [PaymentStatus.DECLINED]: 'Recusado',
      [PaymentStatus.CANCELED]: 'Cancelado',
      [PaymentStatus.TIMEOUT]: 'Timeout',
      [PaymentStatus.ERROR]: 'Erro',
    };

    return messages[status] || 'Status desconhecido';
  }
}
