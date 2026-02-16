import { prisma } from '../../lib/prisma';
import {
  IPaymentProvider,
  IPixProvider,
  ITefProvider,
  PaymentMethod,
  PaymentStatus,
  InitiatePaymentRequest,
  InitiatePaymentResponse,
  QueryPaymentResponse,
  CancelPaymentRequest,
  CancelPaymentResponse,
} from './PaymentGateway';
import { MockPixProvider } from './MockPixProvider';
import { GertecTefProviderSimple } from './GertecTefProviderSimple';

/**
 * PaymentService - Gerenciador central de pagamentos
 * Integra com diferentes provedores (PIX, TEF, etc)
 */
export class PaymentService {
  private pixProvider: IPixProvider;
  private tefProvider: ITefProvider;

  constructor() {
    // TEF: Ler configuração do .env
    const tefMode = (process.env.TEF_MODE || 'mock').trim().toLowerCase();
    const tefComPort = process.env.TEF_COM_PORT || 'COM4';

    console.log(`[PaymentService] 🔧 TEF_MODE configurado: "${tefMode}"`);

    if (tefMode === 'real') {
      this.tefProvider = new GertecTefProviderSimple(tefComPort);
      console.log(`[PaymentService] 💳 TEF REAL - Gertec PPC 930 (Modo Simplificado)`);
      console.log(`[PaymentService] 📌 PinPad mostra mensagens na porta ${tefComPort}`);
    } else {
      const { MockTefProvider } = require('./MockTefProvider');
      this.tefProvider = new MockTefProvider({ simulateApproval: true });
      console.log('[PaymentService] 🎮 TEF MOCK - Simulação ativada (3s auto-aprovação)');
    }
    
    // PIX: ainda em mock (trocar quando tiver credenciais)
    this.pixProvider = new MockPixProvider();
    console.log('[PaymentService] 💰 PIX MOCK - QR Code simulado (5s auto-aprovação)');
  }

  /**
   * Iniciar pagamento
   */
  async initiatePayment(request: InitiatePaymentRequest): Promise<InitiatePaymentResponse> {
    const provider = this.getProvider(request.method);
    const response = await provider.initiatePayment(request);

    // NÃO salvar no banco ainda - só salvar quando o pedido for criado
    // A transação será criada junto com o pedido no endpoint /orders
    
    return response;
  }

  /**
   * Consultar status de pagamento
   */
  async queryPayment(transactionId: string): Promise<QueryPaymentResponse> {
    // Determinar provider pelo prefixo do ID
    let provider: IPaymentProvider;
    
    if (transactionId.startsWith('pix_')) {
      provider = this.pixProvider;
    } else if (transactionId.startsWith('tef_')) {
      provider = this.tefProvider;
    } else {
      return {
        transactionId,
        status: PaymentStatus.ERROR,
        message: 'Transação não encontrada',
      };
    }

    const response = await provider.queryPayment(transactionId);
    return response;
  }

  /**
   * Cancelar pagamento
   */
  async cancelPayment(request: CancelPaymentRequest): Promise<CancelPaymentResponse> {
    // Determinar provider pelo prefixo do ID
    let provider: IPaymentProvider;
    
    if (request.transactionId.startsWith('pix_')) {
      provider = this.pixProvider;
    } else if (request.transactionId.startsWith('tef_')) {
      provider = this.tefProvider;
    } else {
      return {
        success: false,
        message: 'Transação não encontrada',
      };
    }

    const response = await provider.cancelPayment(request);
    return response;
  }

  /**
   * Reimpressão de comprovante (TEF)
   */
  async reprintReceipt(transactionId: string): Promise<string> {
    const dbTransaction = await prisma.transaction.findUnique({
      where: { id: transactionId },
    });

    if (!dbTransaction) {
      throw new Error('Transação não encontrada');
    }

    const method = dbTransaction.paymentMethod as PaymentMethod;
    if (method !== PaymentMethod.CREDIT && method !== PaymentMethod.DEBIT) {
      throw new Error('Reimpressão disponível apenas para transações TEF');
    }

    const provider = this.tefProvider;
    return await provider.reprintReceipt!(transactionId);
  }

  /**
   * Cancelamento administrativo TEF (com senha gerencial)
   */
  async administrativeCancel(
    transactionId: string,
    password: string
  ): Promise<CancelPaymentResponse> {
    return await this.tefProvider.adminOperations.administrativeCancel(transactionId, password);
  }

  /**
   * Fechamento de lote TEF
   */
  async closeTefBatch(): Promise<{ success: boolean; message: string }> {
    return await this.tefProvider.adminOperations.closeBatch();
  }

  /**
   * Consultar transações pendentes no terminal TEF
   */
  async queryPendingTefTransactions(): Promise<QueryPaymentResponse[]> {
    return await this.tefProvider.adminOperations.queryPendingTransactions();
  }

  /**
   * Webhook PIX - Confirmar pagamento
   */
  async handlePixWebhook(providerTransactionId: string): Promise<void> {
    await (this.pixProvider as MockPixProvider).handlePixConfirmation(providerTransactionId);
  }

  /**
   * Aprovar transação TEF manualmente
   */
  async approveTransaction(transactionId: string): Promise<QueryPaymentResponse> {
    return await this.tefProvider.approveTransaction!(transactionId);
  }

  /**
   * Recusar transação TEF manualmente
   */
  async declineTransaction(transactionId: string): Promise<QueryPaymentResponse> {
    return await this.tefProvider.declineTransaction!(transactionId);
  }

  /**
   * Obter provider correto baseado no método
   */
  private getProvider(method: PaymentMethod): IPaymentProvider {
    switch (method) {
      case PaymentMethod.PIX:
        return this.pixProvider;
      case PaymentMethod.CREDIT:
      case PaymentMethod.DEBIT:
        return this.tefProvider;
      case PaymentMethod.CASH:
        throw new Error('Dinheiro não requer integração de pagamento');
      default:
        throw new Error(`Método de pagamento não suportado: ${method}`);
    }
  }
}
