export type PdvCustomerConfirmationSnapshot = {
  sessionId: string;
  total: number;
  paymentMethodLabel: string;
  splitInfo: string | null;
  items: Array<{
    name: string;
    quantity: number;
    ticketsPerUnit: number;
    entriesTotal: number;
    unitPrice: number;
    subtotal: number;
    imageUrl?: string | null;
    imageFit?: 'CONTAIN' | 'COVER' | null;
  }>;
};

export type PdvCustomerPixMirrorSnapshot = {
  orderId: string;
  amount: number;
  qrCodeBase64: string;
  qrCodeText: string;
  status: string;
  message: string;
  timeRemaining: number;
  awaitingFinalization?: boolean;
  finalizationHint?: string;
};

export type PdvCustomerSuccessSnapshot = {
  orderId: string;
  total: number;
  paymentMethodLabel: string;
  entriesCount: number;
  itemName: string;
  itemImageUrl?: string | null;
  items: Array<{
    name: string;
    quantity: number;
    ticketsPerUnit: number;
    entriesTotal: number;
    unitPrice: number;
    subtotal: number;
    imageUrl?: string | null;
    imageFit?: 'CONTAIN' | 'COVER' | null;
  }>;
};

export type PdvCustomerBridgePayload =
  | { type: 'CUSTOMER_SCREEN_READY'; ts: number }
  | { type: 'REQUEST_CONFIRMATION'; snapshot: PdvCustomerConfirmationSnapshot }
  | { type: 'SHOW_PIX'; snapshot: PdvCustomerPixMirrorSnapshot }
  | { type: 'SHOW_SUCCESS'; snapshot: PdvCustomerSuccessSnapshot }
  | { type: 'CUSTOMER_CONFIRM_RESPONSE'; sessionId: string; action: 'confirm' | 'cancel' }
  | { type: 'FOCUS_OPERATOR_WINDOW'; reason: 'confirm' | 'cancel' }
  | { type: 'CLEAR_PIX' }
  | { type: 'CLEAR_CONFIRMATION' };

export type PdvCustomerBridgeEnvelope = {
  eventId: string;
  createdAt: number;
  payload: PdvCustomerBridgePayload;
};

export const PDV_CUSTOMER_BRIDGE_CHANNEL = 'pdv_customer_confirmation_bridge_v1';
export const PDV_CUSTOMER_BRIDGE_STORAGE_KEY = 'pdv_customer_confirmation_bridge_event_v1';

export const createPdvCustomerBridgeChannel = (): BroadcastChannel | null => {
  if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') return null;
  try {
    return new BroadcastChannel(PDV_CUSTOMER_BRIDGE_CHANNEL);
  } catch {
    return null;
  }
};

export const publishPdvCustomerBridgeEvent = (
  channel: BroadcastChannel | null,
  payload: PdvCustomerBridgePayload
): PdvCustomerBridgeEnvelope => {
  const envelope: PdvCustomerBridgeEnvelope = {
    eventId: `bridge_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`,
    createdAt: Date.now(),
    payload,
  };

  try {
    channel?.postMessage(envelope);
  } catch {
    // no-op
  }

  try {
    localStorage.setItem(PDV_CUSTOMER_BRIDGE_STORAGE_KEY, JSON.stringify(envelope));
  } catch {
    // no-op
  }

  return envelope;
};

export const parsePdvCustomerBridgeEnvelope = (
  raw: string | null | undefined
): PdvCustomerBridgeEnvelope | null => {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<PdvCustomerBridgeEnvelope>;
    if (!parsed || typeof parsed !== 'object') return null;
    if (typeof parsed.eventId !== 'string') return null;
    if (typeof parsed.createdAt !== 'number') return null;
    if (!parsed.payload || typeof parsed.payload !== 'object') return null;
    return parsed as PdvCustomerBridgeEnvelope;
  } catch {
    return null;
  }
};
