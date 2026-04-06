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
  receiptStore?: string;
  receiptCustomer?: string;
  providerTransactionId?: string;
  nsuSitef?: string;
  nsuHost?: string;
  transactionDateTime?: string;
  metadata?: Record<string, unknown>;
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
      providerTransactionId: tracked.providerTransactionId,
      authorizationCode: tracked.authorizationCode,
      receipt: tracked.receipt,
      receiptStore: tracked.receiptStore,
      receiptCustomer: tracked.receiptCustomer,
      nsuSitef: tracked.nsuSitef,
      nsuHost: tracked.nsuHost,
      transactionDateTime: tracked.transactionDateTime,
      message: tracked.message,
      metadata: tracked.metadata,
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
      providerTransactionId: tx.providerTransactionId,
      authorizationCode: tx.authorizationCode,
      receipt: tx.receipt,
      receiptStore: tx.receiptStore,
      receiptCustomer: tx.receiptCustomer,
      nsuSitef: tx.nsuSitef,
      nsuHost: tx.nsuHost,
      transactionDateTime: tx.transactionDateTime,
      message: tx.message || this.statusMessage(tx.status),
      metadata: tx.metadata,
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

    return await this.executeAdministrativeCancel(tx, request.reason);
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
      const tx = this.transactions.get(transactionId);
      if (!tx) {
        return {
          success: false,
          message: 'Transacao TEF nao encontrada',
        };
      }
      if (tx.status !== PaymentStatus.APPROVED) {
        return {
          success: false,
          message: 'Apenas transacoes aprovadas podem ser canceladas administrativamente',
        };
      }
      return await this.executeAdministrativeCancel(tx, 'Cancelamento administrativo');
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
          providerTransactionId: tx.providerTransactionId,
          authorizationCode: tx.authorizationCode,
          receipt: tx.receipt,
          receiptStore: tx.receiptStore,
          receiptCustomer: tx.receiptCustomer,
          nsuSitef: tx.nsuSitef,
          nsuHost: tx.nsuHost,
          transactionDateTime: tx.transactionDateTime,
          message: tx.message || this.statusMessage(tx.status),
          metadata: tx.metadata,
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
    const receiptStoreLines = Array.isArray(data.comprovanteLoja) ? data.comprovanteLoja : [];
    const receiptCustomerLines = Array.isArray(data.comprovanteCliente) ? data.comprovanteCliente : [];
    const receiptStore = receiptStoreLines.join('\n') || undefined;
    const receiptCustomer = receiptCustomerLines.join('\n') || undefined;
    const receipt = receiptStore || receiptCustomer || undefined;
    const nsuSitef = this.normalizeOptionalString(data.nsu || data.nsuSitef);
    const nsuHost = this.normalizeOptionalString(
      data.nsuHost || data.nsu_host || data.hostNsu || data.nsuRede || data.nsu_rede
    );
    const transactionDateTime = this.normalizeOptionalString(
      data.dataHoraTransacao || data.data_hora_transacao || data.transactionDateTime || now.toISOString()
    );
    const rede = this.normalizeOptionalString(data.rede);
    const sitefRawFields =
      data.todosOsDados && typeof data.todosOsDados === 'object' && !Array.isArray(data.todosOsDados)
        ? (data.todosOsDados as Record<string, unknown>)
        : undefined;
    const undoAttempted = Boolean(data.desfazimentoTentado);
    const undoSuccessful =
      typeof data.desfazimentoSucesso === 'boolean' ? data.desfazimentoSucesso : undefined;
    const undoMessage = this.normalizeOptionalString(data.desfazimentoMensagem);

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
      receiptStore,
      receiptCustomer,
      receipt,
      providerTransactionId: nsuSitef,
      nsuSitef,
      nsuHost,
      transactionDateTime,
      metadata: {
        tefProvider: 'clisitef',
        network: rede,
        nsuSitef,
        nsuHost,
        authorizationCode: this.normalizeOptionalString(data.autorizacao),
        receiptStore,
        receiptCustomer,
        transactionDateTime,
        undoAttempted,
        undoSuccessful,
        undoMessage,
        sitefRawFields,
      },
      message: result.mensagem || this.statusMessage(status),
      createdAt: now,
      updatedAt: now,
    };
  }

  private normalizeOptionalString(value: unknown): string | undefined {
    if (typeof value !== 'string') return undefined;
    const normalized = value.trim();
    return normalized ? normalized : undefined;
  }

  private async executeAdministrativeCancel(
    tx: CliSitefTrackedTransaction,
    reason?: string
  ): Promise<CancelPaymentResponse> {
    const cliSitef = getCliSitefService();
    await cliSitef.configurar();

    try {
      const result = (await cliSitef.realizarCancelamentoAdministrativo({
        valor: tx.amount,
        cupomFiscal: tx.orderId,
        operador: '001',
        transactionId: tx.id,
        nsuSitef: tx.nsuSitef || tx.providerTransactionId,
        nsuHost: tx.nsuHost,
        authorizationCode: tx.authorizationCode,
        orderId: tx.orderId,
      })) as TransacaoTefResult;

      if (!result.sucesso) {
        return {
          success: false,
          message: result.mensagem || 'Cancelamento administrativo recusado pelo CliSiTef',
        };
      }

      tx.status = PaymentStatus.CANCELED;
      tx.updatedAt = new Date();
      tx.message = result.mensagem || reason || 'Cancelamento administrativo autorizado';

      const data = result.dados || {};
      const receiptStore = Array.isArray(data.comprovanteLoja)
        ? data.comprovanteLoja.join('\n') || undefined
        : undefined;
      const receiptCustomer = Array.isArray(data.comprovanteCliente)
        ? data.comprovanteCliente.join('\n') || undefined
        : undefined;

      tx.receiptStore = receiptStore || tx.receiptStore;
      tx.receiptCustomer = receiptCustomer || tx.receiptCustomer;
      tx.receipt = tx.receiptStore || tx.receiptCustomer || tx.receipt;
      tx.nsuSitef = this.normalizeOptionalString(data.nsuSitef || data.nsu) || tx.nsuSitef;
      tx.nsuHost = this.normalizeOptionalString(data.nsuHost) || tx.nsuHost;
      tx.transactionDateTime =
        this.normalizeOptionalString(data.dataHoraTransacao || data.transactionDateTime) ||
        tx.transactionDateTime;
      tx.metadata = {
        ...(tx.metadata ?? {}),
        cancellation: {
          reason: reason || 'Cancelamento administrativo',
          approvedAt: new Date().toISOString(),
          sessionId: result.sessionId || null,
          nsuSitef: this.normalizeOptionalString(data.nsuSitef || data.nsu) || null,
          nsuHost: this.normalizeOptionalString(data.nsuHost) || null,
          receiptStore,
          receiptCustomer,
        },
      };

      this.transactions.set(tx.id, tx);

      return {
        success: true,
        cancellationId: result.sessionId || `canc_${crypto.randomBytes(8).toString('hex')}`,
        message: tx.message,
      };
    } catch (error) {
      return {
        success: false,
        message: (error as Error).message || 'Falha ao executar cancelamento administrativo no CliSiTef',
      };
    }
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

