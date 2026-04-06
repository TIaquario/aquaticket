import crypto from 'crypto';
import {
  BridgeStore,
  BridgeTransaction,
  PaymentCancelPayload,
  PaymentInitiatePayload,
  PaymentMethod,
  PaymentReprintPayload,
  PlugPagBridgeProvider,
} from '../types';

function generateReceipt(tx: BridgeTransaction): { store: string; customer: string } {
  const lines = [
    'PLUGPAG WINDOWS BRIDGE',
    `PEDIDO: ${tx.orderId}`,
    `VALOR: R$ ${(tx.amount / 100).toFixed(2)}`,
    `PAGAMENTO: ${tx.method}`,
    `NSU: ${tx.nsu || '-'}`,
    `AUTORIZACAO: ${tx.authorizationCode || '-'}`,
    `DATA: ${new Date(tx.updatedAt).toLocaleString('pt-BR')}`,
  ];
  return {
    store: [...lines, 'VIA LOJA'].join('\n'),
    customer: [...lines, 'VIA CLIENTE'].join('\n'),
  };
}

export class MockPlugPagProvider implements PlugPagBridgeProvider {
  constructor(private readonly store: BridgeStore) {}

  async initiatePayment(payload: PaymentInitiatePayload) {
    if (!payload.orderId || !Number.isFinite(Number(payload.amount)) || Number(payload.amount) <= 0) {
      return { success: false, code: 400, error: 'orderId e amount são obrigatórios.' };
    }

    const method = String(payload.method || 'CREDITO').toUpperCase() as PaymentMethod;
    if (!['CREDITO', 'DEBITO', 'PIX', 'VOUCHER'].includes(method)) {
      return { success: false, code: 400, error: `Método não suportado: ${method}` };
    }

    const config = this.store.getConfig();
    const now = new Date().toISOString();
    const tx: BridgeTransaction = {
      id: `plugpag_${crypto.randomBytes(12).toString('hex')}`,
      orderId: payload.orderId,
      amount: Number(payload.amount),
      method,
      installments: Math.max(1, Math.floor(Number(payload.installments || 1))),
      installmentType: payload.installmentType || 'A_VISTA',
      status: 'PENDING',
      brand: method === 'PIX' ? 'PIX' : 'PAGBANK',
      createdAt: now,
      updatedAt: now,
      metadata: {
        mode: 'mock',
        userReference: payload.userReference || null,
        terminalSerial: config.terminalSerial || null,
        terminalName: config.terminalName,
      },
    };

    const transactions = this.store.getTransactions();
    transactions.unshift(tx);
    this.store.setTransactions(transactions.slice(0, 300));
    this.store.appendLog('INFO', 'PAYMENT_INITIATED', 'Pagamento iniciado na bridge PlugPag Windows.', {
      transactionId: tx.id,
      orderId: tx.orderId,
      amount: tx.amount,
      method: tx.method,
    });

    setTimeout(() => {
      const current = this.store.findTransaction(tx.id);
      if (!current || current.status !== 'PENDING') return;
      current.status = 'APPROVED';
      current.updatedAt = new Date().toISOString();
      current.nsu = String(Math.floor(100000 + Math.random() * 899999));
      current.authorizationCode = crypto.randomBytes(3).toString('hex').toUpperCase();
      current.providerTransactionId = `mock_${crypto.randomBytes(8).toString('hex')}`;
      const receipts = generateReceipt(current);
      current.receiptStore = receipts.store;
      current.receiptCustomer = receipts.customer;
      this.store.setTransactions(this.store.getTransactions());
      this.store.appendLog(
        'INFO',
        'PAYMENT_APPROVED',
        'Pagamento aprovado no modo mock da bridge PlugPag Windows.',
        {
          transactionId: current.id,
          nsu: current.nsu,
          authorizationCode: current.authorizationCode,
        }
      );
    }, config.autoApproveMs);

    return {
      success: true,
      transactionId: tx.id,
      status: tx.status,
      message: 'Pagamento enviado para a bridge PlugPag Windows.',
    };
  }

  async cancelPayment(payload: PaymentCancelPayload) {
    if (!payload.transactionId) {
      return { success: false, code: 400, error: 'transactionId é obrigatório.' };
    }
    const tx = this.store.findTransaction(payload.transactionId);
    if (!tx) {
      return { success: false, code: 404, error: 'Transação não encontrada.' };
    }
    if (tx.status === 'CANCELED') {
      return { success: true, message: 'Transação já estava cancelada.', transaction: tx };
    }

    tx.status = 'CANCELED';
    tx.updatedAt = new Date().toISOString();
    tx.metadata = {
      ...(tx.metadata || {}),
      cancelReason: payload.reason || 'Cancelamento manual na bridge',
    };
    this.store.setTransactions(this.store.getTransactions());
    this.store.appendLog('WARN', 'PAYMENT_CANCELED', 'Transação cancelada na bridge PlugPag Windows.', {
      transactionId: tx.id,
      reason: payload.reason || null,
    });
    return { success: true, message: 'Transação cancelada com sucesso.', transaction: tx };
  }

  async reprintReceipt(payload: PaymentReprintPayload) {
    if (!payload.transactionId) {
      return { success: false, code: 400, error: 'transactionId é obrigatório.' };
    }
    const tx = this.store.findTransaction(payload.transactionId);
    if (!tx) {
      return { success: false, code: 404, error: 'Transação não encontrada.' };
    }
    if (!tx.receiptStore && !tx.receiptCustomer) {
      return { success: false, code: 400, error: 'Não há comprovantes disponíveis para esta transação.' };
    }
    this.store.appendLog('INFO', 'REPRINT_REQUESTED', 'Reimpressão solicitada na bridge PlugPag Windows.', {
      transactionId: tx.id,
    });
    return {
      success: true,
      message: 'Comprovantes prontos para reimpressão.',
      receiptStore: tx.receiptStore || null,
      receiptCustomer: tx.receiptCustomer || null,
    };
  }
}
