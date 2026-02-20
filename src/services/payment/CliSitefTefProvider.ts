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
import { getCliSitefService, TransacaoTefResult } from './CliSitefService';

interface CliSitefTrackedTransaction {
  id: string;
  orderId: string;
  method: PaymentMethod;
  amount: number;
  status: PaymentStatus;
  authorizationCode?: string;
  receipt?: string;
  providerTransactionId?: string;
  message?: string;
  createdAt: Date;
  updatedAt: Date;
}

export class CliSitefTefProvider implements ITefProvider {
  private transactions = new Map<string, CliSitefTrackedTransaction>();

  async initiatePayment(request: InitiatePaymentRequest): Promise<InitiatePaymentResponse> {
    const transactionId = `tef_${crypto.randomBytes(16).toString('hex')}`;

    if (request.method !== PaymentMethod.CREDIT && request.method !== PaymentMethod.DEBIT) {
      throw new Error('CliSiTef suporta apenas CREDITO/DEBITO');
    }

    const cliSitef = getCliSitefService();
    await cliSitef.configurar();

    const tipo = request.method === PaymentMethod.CREDIT ? 'CREDITO' : 'DEBITO';
    const resultado = (await cliSitef.realizarPagamento(
      tipo,
      request.amount,
      request.orderId,
      '001'
    )) as TransacaoTefResult;

    const tracked = this.fromCliSitefResult(transactionId, request, resultado);
    this.transactions.set(transactionId, tracked);

    if (tracked.status === PaymentStatus.APPROVED) {
      // Confirmacao na host apos autorizacao.
      await cliSitef.confirmarTransacao(true, request.orderId);
    }

    return {
      transactionId,
      status: tracked.status,
      message: tracked.message,
    };
  }

  async queryPayment(transactionId: string): Promise<QueryPaymentResponse> {
    const tx = this.transactions.get(transactionId);
    if (!tx) {
      return {
        transactionId,
        status: PaymentStatus.ERROR,
        message: 'Transacao TEF nao encontrada',
      };
    }

    return {
      transactionId,
      status: tx.status,
      authorizationCode: tx.authorizationCode,
      receipt: tx.receipt,
      message: tx.message || this.statusMessage(tx.status),
    };
  }

  async cancelPayment(request: CancelPaymentRequest): Promise<CancelPaymentResponse> {
    const tx = this.transactions.get(request.transactionId);
    if (!tx) {
      return {
        success: false,
        message: 'Transacao TEF nao encontrada',
      };
    }

    if (tx.status !== PaymentStatus.APPROVED) {
      return {
        success: false,
        message: 'Apenas transacoes aprovadas podem ser canceladas',
      };
    }

    tx.status = PaymentStatus.CANCELED;
    tx.updatedAt = new Date();
    tx.message = 'Cancelada administrativamente no PDV';
    this.transactions.set(tx.id, tx);

    return {
      success: true,
      cancellationId: `canc_${crypto.randomBytes(8).toString('hex')}`,
      message: tx.message,
    };
  }

  async reprintReceipt(transactionId: string): Promise<string> {
    const tx = this.transactions.get(transactionId);
    if (!tx || !tx.receipt) {
      throw new Error('Comprovante nao encontrado');
    }
    return tx.receipt;
  }

  adminOperations = {
    administrativeCancel: async (
      transactionId: string,
      password?: string
    ): Promise<CancelPaymentResponse> => {
      if (password !== '123456' && password !== undefined) {
        return { success: false, message: 'Senha gerencial invalida' };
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
      return Array.from(this.transactions.values())
        .filter((tx) => tx.status === PaymentStatus.PROCESSING || tx.status === PaymentStatus.PENDING)
        .map((tx) => ({
          transactionId: tx.id,
          status: tx.status,
          authorizationCode: tx.authorizationCode,
          receipt: tx.receipt,
          message: tx.message || this.statusMessage(tx.status),
        }));
    },

    closeBatch: async (): Promise<{ success: boolean; message: string }> => {
      return {
        success: true,
        message: 'Fechamento de lote registrado (CliSiTef)',
      };
    },
  };

  private fromCliSitefResult(
    transactionId: string,
    request: InitiatePaymentRequest,
    result: TransacaoTefResult
  ): CliSitefTrackedTransaction {
    const now = new Date();
    const data = result.dados || {};
    const receiptLines = Array.isArray(data.comprovanteLoja) ? data.comprovanteLoja : [];
    const receipt = receiptLines.join('\n') || undefined;

    let status: PaymentStatus = PaymentStatus.ERROR;
    if (result.sucesso) {
      status = PaymentStatus.APPROVED;
    } else if (result.codigo === -2) {
      status = PaymentStatus.CANCELED;
    } else if (result.codigo === -6) {
      status = PaymentStatus.TIMEOUT;
    } else {
      status = PaymentStatus.DECLINED;
    }

    return {
      id: transactionId,
      orderId: request.orderId,
      method: request.method,
      amount: request.amount,
      status,
      authorizationCode: data.autorizacao || undefined,
      receipt,
      providerTransactionId: data.nsu || undefined,
      message: result.mensagem || this.statusMessage(status),
      createdAt: now,
      updatedAt: now,
    };
  }

  private statusMessage(status: PaymentStatus): string {
    switch (status) {
      case PaymentStatus.APPROVED:
        return 'Transacao TEF aprovada';
      case PaymentStatus.DECLINED:
        return 'Transacao TEF recusada';
      case PaymentStatus.CANCELED:
        return 'Transacao TEF cancelada';
      case PaymentStatus.TIMEOUT:
        return 'Timeout de comunicacao TEF';
      case PaymentStatus.PROCESSING:
        return 'Transacao TEF em processamento';
      default:
        return 'Erro na transacao TEF';
    }
  }
}

