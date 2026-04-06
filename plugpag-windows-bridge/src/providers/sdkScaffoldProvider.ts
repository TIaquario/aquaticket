import {
  BridgeStore,
  PaymentCancelPayload,
  PaymentInitiatePayload,
  PaymentReprintPayload,
  PlugPagBridgeProvider,
} from '../types';

export class SdkScaffoldPlugPagProvider implements PlugPagBridgeProvider {
  constructor(private readonly store: BridgeStore) {}

  async initiatePayment(payload: PaymentInitiatePayload) {
    this.store.appendLog(
      'WARN',
      'SDK_NOT_CONNECTED',
      'Tentativa de iniciar pagamento no modo SDK sem adapter oficial conectado.',
      {
        orderId: payload.orderId || null,
        amount: Number(payload.amount || 0),
        method: payload.method || null,
      }
    );

    return {
      success: false,
      code: 501,
      error: 'SDK PlugPag Windows ainda não conectado nesta bridge.',
      message: 'Use o modo mock para validar o fluxo ou conecte o adapter oficial do fornecedor.',
    };
  }

  async cancelPayment(_payload: PaymentCancelPayload) {
    this.store.appendLog(
      'WARN',
      'SDK_CANCEL_NOT_CONNECTED',
      'Cancelamento solicitado no modo SDK sem adapter oficial conectado.'
    );
    return {
      success: false,
      code: 501,
      error: 'Cancelamento via SDK ainda não implementado nesta bridge.',
    };
  }

  async reprintReceipt(_payload: PaymentReprintPayload) {
    this.store.appendLog(
      'WARN',
      'SDK_REPRINT_NOT_CONNECTED',
      'Reimpressão solicitada no modo SDK sem adapter oficial conectado.'
    );
    return {
      success: false,
      code: 501,
      error: 'Reimpressão via SDK ainda não implementada nesta bridge.',
    };
  }
}
