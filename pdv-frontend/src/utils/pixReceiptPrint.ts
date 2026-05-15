import { printThermalReceipt } from './thermalReceiptPrint';

export interface PixReceiptPayload {
  orderId: string;
  transactionId: string;
  paymentTransactionId?: string | null;
  providerTransactionId?: string | null;
  authorizationCode?: string | null;
  amount: number;
  status: string;
  createdAt: string;
  receipt?: string;
}

interface PixReceiptPrintOptions {
  copies?: number;
}

export function printPixReceipt(payload: PixReceiptPayload, options?: PixReceiptPrintOptions): void {
  const created = new Date(payload.createdAt);
  const createdLabel = Number.isNaN(created.getTime())
    ? payload.createdAt
    : created.toLocaleString('pt-BR');
  const amount = Number(payload.amount || 0).toFixed(2);

  const baseStructured = [
    `Pedido: ${payload.orderId || '-'}`,
    `Data/Hora: ${createdLabel}`,
    `Valor: R$ ${amount}`,
    `Status: ${payload.status || '-'}`,
    `Tx interna: ${payload.transactionId || '-'}`,
    `Tx pagamento: ${payload.paymentTransactionId || '-'}`,
    `Tx provedor: ${payload.providerTransactionId || '-'}`,
    `Autorizacao: ${payload.authorizationCode || '-'}`,
  ].join('\n');

  const receiptText = String(payload.receipt || '').trim() || baseStructured;
  const totalCopies = Math.min(5, Math.max(1, Math.floor(Number(options?.copies || 2))));

  printThermalReceipt({
    title: 'Comprovante PIX',
    text: receiptText,
    copies: totalCopies,
    separateCopies: totalCopies > 1,
    mode: 'POPUP',
    fontSize: 15,
    lineHeight: 1.3,
    labelFontSize: 14,
  });
}
