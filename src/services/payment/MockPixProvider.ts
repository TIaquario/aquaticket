import QRCode from 'qrcode';
import crypto from 'crypto';
import {
  IPixProvider,
  InitiatePaymentRequest,
  InitiatePaymentResponse,
  QueryPaymentResponse,
  CancelPaymentRequest,
  CancelPaymentResponse,
  PaymentStatus,
} from './PaymentGateway';

interface MockPixTransaction {
  id: string;
  orderId: string;
  amount: number;
  qrCode: string;
  qrCodeBase64: string;
  status: PaymentStatus;
  expiresAt: Date;
  createdAt: Date;
}

/**
 * Mock Provider para PIX - Simula comportamento real
 * Use como referência para implementar Mercado Pago, Gerencianet, etc.
 */
export class MockPixProvider implements IPixProvider {
  private transactions: Map<string, MockPixTransaction> = new Map();
  private pixCopiaECola: Map<string, string> = new Map();

  /**
   * Iniciar pagamento PIX
   * Gera QR Code e PIX Copia e Cola simulados
   */
  async initiatePayment(request: InitiatePaymentRequest): Promise<InitiatePaymentResponse> {
    const transactionId = `pix_${crypto.randomBytes(16).toString('hex')}`;
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000); // 15 minutos

    // Gerar PIX Copia e Cola simulado (formato real seria do Bacen)
    const pixKey = 'aquario@pix.com.br';
    const pixPayload = this.generatePixPayload(pixKey, request.amount, transactionId);
    
    // Gerar QR Code
    const qrCodeBase64 = await QRCode.toDataURL(pixPayload, {
      errorCorrectionLevel: 'M',
      margin: 1,
      width: 300,
    });

    const transaction: MockPixTransaction = {
      id: transactionId,
      orderId: request.orderId,
      amount: request.amount,
      qrCode: pixPayload,
      qrCodeBase64,
      status: PaymentStatus.PENDING,
      expiresAt,
      createdAt: new Date(),
    };

    this.transactions.set(transactionId, transaction);
    this.pixCopiaECola.set(transactionId, pixPayload);

    // Simular confirmação automática após 5 segundos (em produção viria via webhook)
    this.simulatePaymentConfirmation(transactionId, 5000);

    return {
      transactionId,
      status: PaymentStatus.PENDING,
      qrCode: pixPayload,
      qrCodeBase64,
      expiresAt,
      message: 'QR Code gerado. Aguardando pagamento...',
    };
  }

  /**
   * Consultar status do pagamento PIX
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

    // Verificar expiração
    if (transaction.status === PaymentStatus.PENDING && new Date() > transaction.expiresAt) {
      transaction.status = PaymentStatus.TIMEOUT;
      this.transactions.set(transactionId, transaction);
    }

    return {
      transactionId,
      status: transaction.status,
      message: this.getStatusMessage(transaction.status),
    };
  }

  /**
   * Cancelar pagamento PIX (se ainda não foi pago)
   */
  async cancelPayment(request: CancelPaymentRequest): Promise<CancelPaymentResponse> {
    const transaction = this.transactions.get(request.transactionId);

    if (!transaction) {
      return {
        success: false,
        message: 'Transação não encontrada',
      };
    }

    if (transaction.status === PaymentStatus.APPROVED) {
      transaction.status = PaymentStatus.CANCELED;
      this.transactions.set(request.transactionId, transaction);
      return {
        success: true,
        message: 'Pagamento aprovado marcado para estorno/cancelamento.',
      };
    }

    transaction.status = PaymentStatus.CANCELED;
    this.transactions.set(request.transactionId, transaction);

    return {
      success: true,
      message: 'Pagamento PIX cancelado com sucesso',
    };
  }

  /**
   * Verificar se QR Code ainda é válido
   */
  async isQrCodeValid(transactionId: string): Promise<boolean> {
    const transaction = this.transactions.get(transactionId);
    if (!transaction) return false;
    return new Date() <= transaction.expiresAt && transaction.status === PaymentStatus.PENDING;
  }

  /**
   * Callback quando PIX é confirmado (webhook)
   */
  async handlePixConfirmation(providerTransactionId: string): Promise<void> {
    const transaction = this.transactions.get(providerTransactionId);
    if (transaction && transaction.status === PaymentStatus.PENDING) {
      transaction.status = PaymentStatus.APPROVED;
      this.transactions.set(providerTransactionId, transaction);
    }
  }

  /**
   * Gerar payload PIX (simplificado - em produção usar biblioteca do Bacen)
   */
  private generatePixPayload(pixKey: string, amount: number, txId: string): string {
    // Este é um payload simplificado. Em produção, usar biblioteca do padrão EMV/Bacen
    return `00020126580014br.gov.bcb.pix0136${pixKey}52040000530398654${String(amount.toFixed(2)).padStart(13, '0')}5802BR5913Aquario Aqua6009Sao Paulo62070503${txId}6304`;
  }

  /**
   * Simular confirmação de pagamento (em produção viria via webhook)
   */
  private simulatePaymentConfirmation(transactionId: string, delayMs: number) {
    setTimeout(async () => {
      const transaction = this.transactions.get(transactionId);
      if (transaction && transaction.status === PaymentStatus.PENDING) {
        await this.handlePixConfirmation(transactionId);
        console.log(`[MockPixProvider] Pagamento ${transactionId} confirmado automaticamente`);
      }
    }, delayMs);
  }

  private getStatusMessage(status: PaymentStatus): string {
    const messages = {
      [PaymentStatus.PENDING]: 'Aguardando pagamento',
      [PaymentStatus.PROCESSING]: 'Processando pagamento',
      [PaymentStatus.APPROVED]: 'Pagamento aprovado',
      [PaymentStatus.DECLINED]: 'Pagamento recusado',
      [PaymentStatus.CANCELED]: 'Pagamento cancelado',
      [PaymentStatus.TIMEOUT]: 'Tempo expirado',
      [PaymentStatus.ERROR]: 'Erro no pagamento',
    };
    return messages[status] || 'Status desconhecido';
  }

  /**
   * Obter transação (para debug/testes)
   */
  getTransaction(transactionId: string): MockPixTransaction | undefined {
    return this.transactions.get(transactionId);
  }
}
