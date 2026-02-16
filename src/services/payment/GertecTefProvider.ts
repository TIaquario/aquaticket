import { SerialPort } from 'serialport';
import { ReadlineParser } from '@serialport/parser-readline';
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
}

/**
 * Provider TEF para PinPad Gertec PPC 930
 * Protocolo ABECS via Serial (COM4)
 */
export class GertecTefProvider implements ITefProvider {
  private port: SerialPort;
  private parser: ReadlineParser;
  private transactions: Map<string, GertecTransaction> = new Map();
  private currentTransactionId: string | null = null;
  private responseBuffer: string = '';

  constructor(comPort: string = 'COM4') {
    // Configurar porta serial
    this.port = new SerialPort({
      path: comPort,
      baudRate: 115200,
      dataBits: 8,
      parity: 'none',
      stopBits: 1,
    });

    this.parser = this.port.pipe(new ReadlineParser({ delimiter: '\r\n' }));

    // Listeners
    this.port.on('open', () => {
      console.log(`[GertecTEF] Porta ${comPort} aberta com sucesso`);
    });

    this.port.on('error', (err) => {
      console.error('[GertecTEF] Erro na porta serial:', err.message);
    });

    this.parser.on('data', (data) => {
      this.handleResponse(data);
    });
  }

  /**
   * Iniciar pagamento TEF no PinPad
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
    };

    this.transactions.set(transactionId, transaction);
    this.currentTransactionId = transactionId;

    try {
      // Limpar display
      await this.sendCommand('CLX');

      // Exibir mensagem no PinPad
      await this.sendCommand(`DSP|VALOR: R$ ${request.amount.toFixed(2)}`);
      await this.sleep(1000);
      await this.sendCommand('DSP|APROXIME/INSIRA CARTAO');

      // Iniciar transação ABECS
      const amountCents = Math.round(request.amount * 100).toString().padStart(12, '0');
      const transactionType = request.method === PaymentMethod.CREDIT ? '01' : '02'; // 01=Crédito, 02=Débito

      // Comando GCR (Solicitar Captura de Cartão)
      const gcrCommand = `GCR|${transactionType}|${amountCents}|000|${transactionId}`;
      await this.sendCommand(gcrCommand);

      return {
        transactionId,
        status: PaymentStatus.PROCESSING,
        message: 'Aguarde... Processando no PinPad',
      };
    } catch (error) {
      transaction.status = PaymentStatus.ERROR;
      this.transactions.set(transactionId, transaction);

      return {
        transactionId,
        status: PaymentStatus.ERROR,
        message: `Erro ao comunicar com PinPad: ${(error as Error).message}`,
      };
    }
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

    return {
      transactionId,
      status: transaction.status,
      authorizationCode: transaction.authorizationCode,
      receipt: transaction.receipt,
      message: this.getStatusMessage(transaction.status),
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

    try {
      // Comando CNC (Cancelamento)
      const amountCents = Math.round(transaction.amount * 100).toString().padStart(12, '0');
      const cncCommand = `CNC|${transaction.nsuHost}|${amountCents}`;
      
      await this.sendCommand(cncCommand);

      // Aguardar resposta (timeout 30s)
      const cancelResult = await this.waitForTransactionResult(30000);

      if (cancelResult) {
        transaction.status = PaymentStatus.CANCELED;
        this.transactions.set(request.transactionId, transaction);

        return {
          success: true,
          cancellationId: `canc_${crypto.randomBytes(8).toString('hex')}`,
          message: 'Transação cancelada com sucesso',
        };
      }

      return {
        success: false,
        message: 'Falha ao cancelar transação',
      };
    } catch (error) {
      return {
        success: false,
        message: `Erro ao cancelar: ${(error as Error).message}`,
      };
    }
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
      // Senha gerencial padrão Gertec: 123456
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
            message: 'Transação pendente no PinPad',
          });
        }
      });

      return pending;
    },

    closeBatch: async (): Promise<{ success: boolean; message: string }> => {
      try {
        console.log('[GertecTEF] Iniciando fechamento de lote...');
        
        // Comando ADM (Administrativo) - Fechamento
        await this.sendCommand('ADM|01');

        // Aguardar resposta (timeout 60s)
        const result = await this.waitForTransactionResult(60000);

        if (result) {
          console.log('[GertecTEF] Lote fechado com sucesso');
          return {
            success: true,
            message: 'Lote fechado com sucesso',
          };
        }

        return {
          success: false,
          message: 'Falha ao fechar lote',
        };
      } catch (error) {
        return {
          success: false,
          message: `Erro ao fechar lote: ${(error as Error).message}`,
        };
      }
    },
  };

  /**
   * Enviar comando para o PinPad
   */
  private async sendCommand(command: string): Promise<void> {
    return new Promise((resolve, reject) => {
      const fullCommand = `${command}\r\n`;
      console.log(`[GertecTEF] >>> ${command}`);

      this.port.write(fullCommand, (err) => {
        if (err) {
          console.error('[GertecTEF] Erro ao enviar comando:', err.message);
          reject(err);
        } else {
          resolve();
        }
      });
    });
  }

  /**
   * Processar resposta do PinPad
   */
  private handleResponse(data: string) {
    console.log(`[GertecTEF] <<< ${data}`);
    this.responseBuffer += data + '\n';

    // Analisar resposta ABECS
    if (data.startsWith('GCR')) {
      this.handleCardCaptureResponse(data);
    } else if (data.startsWith('CNC')) {
      this.handleCancellationResponse(data);
    } else if (data.startsWith('ADM')) {
      this.handleAdministrativeResponse(data);
    }
  }

  /**
   * Processar resposta de captura de cartão
   */
  private handleCardCaptureResponse(response: string) {
    if (!this.currentTransactionId) return;

    const transaction = this.transactions.get(this.currentTransactionId);
    if (!transaction) return;

    // Formato: GCR|status|nsuHost|authCode|...
    const parts = response.split('|');
    const status = parts[1];

    if (status === '00') {
      // Aprovado
      transaction.status = PaymentStatus.APPROVED;
      transaction.nsuHost = parts[2] || '';
      transaction.authorizationCode = parts[3] || '';
      transaction.receipt = this.generateReceipt(transaction, parts);

      console.log(`[GertecTEF] Transação ${this.currentTransactionId} APROVADA`);
    } else {
      // Recusado
      transaction.status = PaymentStatus.DECLINED;
      console.log(`[GertecTEF] Transação ${this.currentTransactionId} RECUSADA (código: ${status})`);
    }

    this.transactions.set(this.currentTransactionId, transaction);
    this.currentTransactionId = null;
  }

  /**
   * Processar resposta de cancelamento
   */
  private handleCancellationResponse(response: string) {
    const parts = response.split('|');
    const status = parts[1];

    console.log(`[GertecTEF] Cancelamento: ${status === '00' ? 'SUCESSO' : 'FALHA'}`);
  }

  /**
   * Processar resposta administrativa (fechamento)
   */
  private handleAdministrativeResponse(response: string) {
    const parts = response.split('|');
    const status = parts[1];

    console.log(`[GertecTEF] Operação administrativa: ${status === '00' ? 'SUCESSO' : 'FALHA'}`);
  }

  /**
   * Aguardar resultado de transação com timeout
   */
  private async waitForTransactionResult(timeoutMs: number): Promise<boolean> {
    return new Promise((resolve) => {
      const startTime = Date.now();

      const checkInterval = setInterval(() => {
        if (!this.currentTransactionId) {
          clearInterval(checkInterval);
          resolve(true);
          return;
        }

        if (Date.now() - startTime > timeoutMs) {
          clearInterval(checkInterval);
          resolve(false);
        }
      }, 500);
    });
  }

  /**
   * Gerar comprovante formatado
   */
  private generateReceipt(transaction: GertecTransaction, responseParts: string[]): string {
    const now = new Date();
    return `
═══════════════════════════════════
         AQUÁRIO AQUATICKET
═══════════════════════════════════

COMPROVANTE DE ${transaction.method}

Data/Hora: ${now.toLocaleString('pt-BR')}
NSU Host: ${transaction.nsuHost}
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
      [PaymentStatus.PROCESSING]: 'Processando no PinPad',
      [PaymentStatus.APPROVED]: 'Transação aprovada',
      [PaymentStatus.DECLINED]: 'Transação recusada pelo banco',
      [PaymentStatus.CANCELED]: 'Transação cancelada',
      [PaymentStatus.TIMEOUT]: 'Tempo limite excedido',
      [PaymentStatus.ERROR]: 'Erro na transação',
    };
    return messages[status] || 'Status desconhecido';
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  /**
   * Fechar conexão com PinPad
   */
  close(): void {
    if (this.port.isOpen) {
      this.port.close();
      console.log('[GertecTEF] Conexão fechada');
    }
  }
}
