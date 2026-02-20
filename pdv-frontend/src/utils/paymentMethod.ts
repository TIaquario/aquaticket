export type PaymentMethodCanonical = 'PIX' | 'CREDITO' | 'DEBITO' | 'DINHEIRO' | 'OUTROS';

export function normalizePaymentMethod(method: string): PaymentMethodCanonical {
  const value = String(method || '').trim().toUpperCase();
  if (value === 'PIX') return 'PIX';
  if (value === 'CREDITO' || value === 'CREDIT') return 'CREDITO';
  if (value === 'DEBITO' || value === 'DEBIT') return 'DEBITO';
  if (value === 'DINHEIRO' || value === 'CASH') return 'DINHEIRO';
  return 'OUTROS';
}

export const PAYMENT_METHOD_LABEL: Record<PaymentMethodCanonical, string> = {
  PIX: 'PIX',
  CREDITO: 'CRÉDITO',
  DEBITO: 'DÉBITO',
  DINHEIRO: 'DINHEIRO',
  OUTROS: 'OUTROS',
};

export function getPaymentMethodLabel(method: string): string {
  const normalized = normalizePaymentMethod(method);
  return PAYMENT_METHOD_LABEL[normalized];
}

