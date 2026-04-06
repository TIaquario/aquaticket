import crypto from 'crypto';
import { execFile } from 'child_process';
import path from 'path';
import { promisify } from 'util';
import {
  BridgeStore,
  BridgeTransaction,
  PaymentCancelPayload,
  PaymentInitiatePayload,
  PaymentMethod,
  PaymentReprintPayload,
  PlugPagBridgeProvider,
} from '../types';

const execFileAsync = promisify(execFile);
const adapterScript = path.join(process.cwd(), 'plugpag-windows-bridge', 'python_adapter', 'plugpag_sdk_adapter.py');

type PythonAdapterResponse = {
  success: boolean;
  resultCode?: number;
  error?: string;
  message?: string;
  diagnostics?: Record<string, unknown>;
  transaction?: {
    transactionCode?: string;
    date?: string;
    time?: string;
    hostNsu?: string;
    cardBrand?: string;
    bin?: string;
    holder?: string;
    userReference?: string;
    terminalSerialNumber?: string;
    rawBuffer?: string;
  };
};

const methodMap: Record<Exclude<PaymentMethod, 'PIX'>, string> = {
  CREDITO: 'credit',
  DEBITO: 'debit',
  VOUCHER: 'voucher',
};

function buildReceipts(tx: BridgeTransaction): { store: string; customer: string } {
  const lines = [
    'PLUGPAG WINDOWS BRIDGE',
    `PEDIDO: ${tx.orderId}`,
    `VALOR: R$ ${(tx.amount / 100).toFixed(2)}`,
    `PAGAMENTO: ${tx.method}`,
    `NSU: ${tx.nsu || '-'}`,
    `AUTORIZACAO: ${tx.authorizationCode || '-'}`,
    `DATA: ${new Date(tx.updatedAt).toLocaleString('pt-BR')}`,
    `TERMINAL: ${tx.metadata?.terminalSerialNumber || '-'}`,
  ];
  return {
    store: [...lines, 'VIA LOJA'].join('\n'),
    customer: [...lines, 'VIA CLIENTE'].join('\n'),
  };
}

export class PythonSdkPlugPagProvider implements PlugPagBridgeProvider {
  constructor(private readonly store: BridgeStore) {}

  private async callAdapter(args: string[]): Promise<PythonAdapterResponse> {
    const config = this.store.getConfig();
    const command = config.pythonExecutable || 'python';
    const baseArgs = [
      adapterScript,
      '--dll-dir',
      config.dllDirectory,
      '--bluetooth-port',
      config.bluetoothPort,
      '--app-name',
      config.appName,
      '--app-version',
      config.appVersion,
      ...args,
    ];

    try {
      const { stdout } = await execFileAsync(command, baseArgs, {
        cwd: process.cwd(),
        windowsHide: true,
        timeout: 120000,
        maxBuffer: 1024 * 1024,
      });
      const parsed = JSON.parse(String(stdout || '').trim() || '{}') as PythonAdapterResponse;
      return parsed;
    } catch (error: any) {
      const stderr = String(error?.stderr || '').trim();
      const stdout = String(error?.stdout || '').trim();
      return {
        success: false,
        error:
          stderr ||
          stdout ||
          error?.message ||
          'Falha ao executar o adaptador Python do PlugPag Windows.',
      };
    }
  }

  async initiatePayment(payload: PaymentInitiatePayload) {
    if (!payload.orderId || !Number.isFinite(Number(payload.amount)) || Number(payload.amount) <= 0) {
      return { success: false, code: 400, error: 'orderId e amount são obrigatórios.' };
    }

    const method = String(payload.method || 'CREDITO').toUpperCase() as PaymentMethod;
    if (method === 'PIX') {
      return {
        success: false,
        code: 400,
        error: 'O SDK PlugPag Windows 1.x não expõe pagamento PIX por esta DLL.',
      };
    }
    if (!['CREDITO', 'DEBITO', 'VOUCHER'].includes(method)) {
      return { success: false, code: 400, error: `Método não suportado: ${method}` };
    }
    if (payload.installmentType === 'EMISSOR') {
      return {
        success: false,
        code: 400,
        error: 'Parcelamento emissor não está documentado neste SDK Windows 1.x.',
      };
    }

    const txId = `plugpag_${crypto.randomBytes(12).toString('hex')}`;
    const response = await this.callAdapter([
      'pay',
      '--amount',
      String(Math.round(Number(payload.amount))),
      '--method',
      methodMap[method as Exclude<PaymentMethod, 'PIX'>],
      '--installments',
      String(Math.max(1, Math.floor(Number(payload.installments || 1)))),
      '--installment-type',
      payload.installmentType === 'LOJA' ? 'seller' : 'avista',
      '--user-reference',
      String(payload.userReference || txId).slice(0, 10),
    ]);

    if (!response.success) {
      this.store.appendLog('ERROR', 'SDK_PAYMENT_ERROR', 'Falha no pagamento via adaptador Python PlugPag.', {
        orderId: payload.orderId,
        method,
        error: response.error || response.message || 'Erro desconhecido',
      });
      return {
        success: false,
        code: 502,
        error: response.error || response.message || 'Falha ao processar pagamento no PlugPag.',
      };
    }

    const now = new Date().toISOString();
    const tx: BridgeTransaction = {
      id: txId,
      orderId: payload.orderId,
      amount: Number(payload.amount),
      method,
      installments: Math.max(1, Math.floor(Number(payload.installments || 1))),
      installmentType: payload.installmentType === 'LOJA' ? 'LOJA' : 'A_VISTA',
      status: response.resultCode === 0 ? 'APPROVED' : 'DECLINED',
      nsu: response.transaction?.hostNsu || undefined,
      authorizationCode: response.transaction?.transactionCode || undefined,
      brand: response.transaction?.cardBrand || 'PAGBANK',
      providerTransactionId: response.transaction?.transactionCode || undefined,
      createdAt: now,
      updatedAt: now,
      metadata: {
        mode: 'sdk-python',
        resultCode: response.resultCode ?? null,
        userReference: response.transaction?.userReference || payload.userReference || null,
        terminalSerialNumber: response.transaction?.terminalSerialNumber || null,
        bin: response.transaction?.bin || null,
        holder: response.transaction?.holder || null,
        diagnostics: response.diagnostics || null,
        rawBuffer: response.transaction?.rawBuffer || null,
      },
    };

    const receipts = buildReceipts(tx);
    tx.receiptStore = receipts.store;
    tx.receiptCustomer = receipts.customer;

    const transactions = this.store.getTransactions();
    transactions.unshift(tx);
    this.store.setTransactions(transactions.slice(0, 300));
    this.store.appendLog(
      response.resultCode === 0 ? 'INFO' : 'WARN',
      response.resultCode === 0 ? 'SDK_PAYMENT_APPROVED' : 'SDK_PAYMENT_DECLINED',
      response.message || 'Pagamento processado pelo adaptador Python PlugPag.',
      {
        transactionId: tx.id,
        nsu: tx.nsu || null,
        authorizationCode: tx.authorizationCode || null,
        brand: tx.brand || null,
      }
    );

    return {
      success: true,
      transactionId: tx.id,
      status: tx.status,
      message: response.message || 'Pagamento processado via PlugPag Windows.',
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

    const response = await this.callAdapter(['cancel']);
    if (!response.success) {
      this.store.appendLog('ERROR', 'SDK_CANCEL_ERROR', 'Falha no estorno via adaptador Python PlugPag.', {
        transactionId: payload.transactionId,
        error: response.error || response.message || 'Erro desconhecido',
      });
      return {
        success: false,
        code: 502,
        error: response.error || response.message || 'Falha ao estornar no PlugPag.',
      };
    }

    tx.status = 'CANCELED';
    tx.updatedAt = new Date().toISOString();
    tx.metadata = {
      ...(tx.metadata || {}),
      cancelReason: payload.reason || 'Cancelamento solicitado pela bridge',
      cancelResultCode: response.resultCode ?? null,
    };
    this.store.setTransactions(this.store.getTransactions());
    this.store.appendLog('WARN', 'SDK_PAYMENT_CANCELED', 'Transação cancelada via adaptador Python PlugPag.', {
      transactionId: tx.id,
      reason: payload.reason || null,
    });

    return {
      success: true,
      message: response.message || 'Transação cancelada com sucesso no PlugPag.',
      transaction: tx,
    };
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
    this.store.appendLog('INFO', 'SDK_REPRINT_READY', 'Comprovante preparado para reimpressão pela bridge.', {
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
