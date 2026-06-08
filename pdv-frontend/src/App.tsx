import './index.css';
import { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { useHotkeys } from 'react-hotkeys-hook';
import { useCreateOrder } from './hooks/useCreateOrder';
import { useGetTickets } from './hooks/useGetTickets';
import type { Ticket } from './hooks/useGetTickets';
import { PrintModal } from './components/PrintModal';
import type { PrintModalRef } from './components/PrintModal';
import type { GeneratedTicket } from './hooks/useCreateOrder';
import { useAuth } from './contexts/AuthContext';
import UltimasVendas from './components/UltimasVendas';
import { PaymentPixModal } from './components/PaymentPixModal';
import { PaymentTefModal } from './components/PaymentTefModal';
import { hasPdvPermission, pdvPermissionDeniedMessage } from './security/pdvPermissions';
import { API_BASE_URL, apiUrl } from './lib/apiBase';
import { promptPassword } from './utils/passwordPrompt';
import { printThermalReceipt } from './utils/thermalReceiptPrint';
import {
  createPdvCustomerBridgeChannel,
  parsePdvCustomerBridgeEnvelope,
  PDV_CUSTOMER_BRIDGE_STORAGE_KEY,
  publishPdvCustomerBridgeEvent,
  type PdvCustomerBridgeEnvelope,
  type PdvCustomerConfirmationSnapshot,
  type PdvCustomerSuccessSnapshot,
} from './lib/pdvCustomerScreenBridge';

interface CartItem extends Ticket { quantity: number; }
type PdvView = 'venda' | 'catalogo' | 'operacao';
type BrowserWindowWithAudio = Window & {
  AudioContext?: typeof AudioContext;
  webkitAudioContext?: typeof AudioContext;
};
type OrderMutationError = {
  response?: { status?: number; data?: { error?: string } };
  message?: string;
};
type PdvPaymentMethod = 'PIX' | 'DINHEIRO' | 'CREDITO' | 'DEBITO';
type PaymentPart = {
  paymentMethod: PdvPaymentMethod;
  amount: number;
  transactionId?: string;
  receipt?: string;
};
type PdvReceiptFontSize = 'NORMAL' | 'LARGE' | 'XLARGE';
const card = 'bg-white rounded-xl border border-slate-200 shadow-sm p-5';
const input = 'w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 outline-none';
const label = 'block text-sm font-medium text-slate-700 mb-1';
const AUTO_CUSTOMER_SCREEN_KEY = 'pdv_customer_screen_auto_open';

const normalizePdvPaymentMethod = (value: unknown): string => {
  const method = String(value || '').trim().toUpperCase();
  if (method === 'CREDIT') return 'CREDITO';
  if (method === 'DEBIT') return 'DEBITO';
  if (method === 'CASH' || method === 'MONEY') return 'DINHEIRO';
  return method;
};

const paymentMethodLabel = (method: string): string => {
  const normalized = normalizePdvPaymentMethod(method);
  if (normalized === 'DINHEIRO') return 'DINHEIRO';
  if (normalized === 'CREDITO') return 'CREDITO';
  if (normalized === 'DEBITO') return 'DEBITO';
  if (normalized === 'PIX') return 'PIX';
  return normalized || 'OUTRO';
};

const paymentMethodReceiptTitle = (method: string): string => {
  const normalized = normalizePdvPaymentMethod(method);
  if (normalized === 'CREDITO') return 'Comprovante Credito';
  if (normalized === 'DEBITO') return 'Comprovante Debito';
  if (normalized === 'PIX') return 'Comprovante PIX';
  if (normalized === 'DINHEIRO') return 'Comprovante Dinheiro';
  return `Comprovante ${paymentMethodLabel(normalized)}`;
};

const formatReceiptAmount = (amount: number): string =>
  `R$ ${Number(amount || 0).toFixed(2).replace('.', ',')}`;

const normalizeReceiptLine = (line: string): string =>
  String(line || '')
    .replace(/\s+/g, ' ')
    .trim();

const ELECTRONIC_RECEIPT_SEPARATOR = '\n\n================================\n\n';

const normalizeTicketNameKey = (value: unknown): string =>
  String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

function App() {
  const { token, user, logout } = useAuth();
  const isCashier = user?.role === 'CASHIER';
  const canReprint = hasPdvPermission(user?.role ?? null, 'pdv.reprint');
  const [cart, setCart] = useState<CartItem[]>([]);
  const [printData, setPrintData] = useState<{ tickets: GeneratedTicket[]; orderId: string } | null>(null);
  const [pendingReceiptPrint, setPendingReceiptPrint] = useState<{
    title: string;
    text: string;
    receiptType: 'ELECTRONIC' | 'CASH';
    copies: number;
    chunkTitles?: string[];
  } | null>(null);
  const [pendingCashReceiptPrint, setPendingCashReceiptPrint] = useState<{
    title: string;
    text: string;
    copies: number;
  } | null>(null);
  const [vendasPausadas, setVendasPausadas] = useState(false);
  const [caixaAberto, setCaixaAberto] = useState(false);
  const [showUltimasVendas, setShowUltimasVendas] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<string>('PIX');
  const [pdvPaymentMethodsEnabled, setPdvPaymentMethodsEnabled] = useState<string[]>(['PIX', 'DINHEIRO', 'CREDITO', 'DEBITO']);
  const [pdvPrintMode, setPdvPrintMode] = useState<'BOTH' | 'TICKETS_ONLY' | 'RECEIPT_ONLY'>('BOTH');
  const [pdvReceiptCopies, setPdvReceiptCopies] = useState<number>(1);
  const [pdvPixReceiptCopies, setPdvPixReceiptCopies] = useState<number>(2);
  const [pdvTefReceiptCopies, setPdvTefReceiptCopies] = useState<number>(2);
  const [pdvAllowSingleElectronicCopy, setPdvAllowSingleElectronicCopy] = useState<boolean>(false);
  const [pdvTicketCopies, setPdvTicketCopies] = useState<number>(1);
  const [pdvTicketSeparateJobs, setPdvTicketSeparateJobs] = useState<boolean>(true);
  const [pdvReceiptFontSize, setPdvReceiptFontSize] = useState<PdvReceiptFontSize>('LARGE');
  const [pdvTefReceiptCompact, setPdvTefReceiptCompact] = useState<boolean>(true);
  const [showBuyerConfirmModal, setShowBuyerConfirmModal] = useState(false);
  const [pendingBuyerConfirmation, setPendingBuyerConfirmation] = useState<PdvCustomerConfirmationSnapshot | null>(null);
  const [pendingCustomerSuccessSnapshot, setPendingCustomerSuccessSnapshot] = useState<PdvCustomerSuccessSnapshot | null>(null);
  const [customerScreenOnline, setCustomerScreenOnline] = useState(false);
  const [autoCustomerScreenMode, setAutoCustomerScreenMode] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return localStorage.getItem(AUTO_CUSTOMER_SCREEN_KEY) === 'true';
  });
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [pendingOrderId, setPendingOrderId] = useState<string>('');
  const [paymentModalAmount, setPaymentModalAmount] = useState<number>(0);
  const [splitPaymentEnabled, setSplitPaymentEnabled] = useState(false);
  const [splitPrimaryAmount, setSplitPrimaryAmount] = useState('');
  const [cashReceivedAmount, setCashReceivedAmount] = useState('');
  const [splitPrimaryMethod, setSplitPrimaryMethod] = useState<PdvPaymentMethod>('DINHEIRO');
  const [splitSecondaryMethod, setSplitSecondaryMethod] = useState<PdvPaymentMethod>('PIX');
  const [modalPaymentMethod, setModalPaymentMethod] = useState<PdvPaymentMethod>('PIX');
  const [activePaymentPart, setActivePaymentPart] = useState<PaymentPart | null>(null);
  const [partialApprovedParts, setPartialApprovedParts] = useState<PaymentPart[]>([]);
  const [lockedRemainingMethod, setLockedRemainingMethod] = useState<PdvPaymentMethod | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<string>('TODAS');
  const [ticketCodeInput, setTicketCodeInput] = useState('');
  const [ticketCodeFeedback, setTicketCodeFeedback] = useState<string | null>(null);
  const [criticalNotice, setCriticalNotice] = useState<string | null>(null);
  const [criticalHot, setCriticalHot] = useState(false);
  const [pdvAlerted, setPdvAlerted] = useState<Record<string, boolean>>({});
  const [sessionExpired, setSessionExpired] = useState(false);
  const [activeView, setActiveView] = useState<PdvView>('venda');
  const [operatorCompactMode, setOperatorCompactMode] = useState(false);
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(null);
  const pdvAlertedRef = useRef<Record<string, boolean>>({});
  const printModalRef = useRef<PrintModalRef>(null);
  const ticketCodeInputRef = useRef<HTMLInputElement | null>(null);
  const checkoutInFlightRef = useRef(false);
  const buyerConfirmWindowRef = useRef<Window | null>(null);
  const customerBridgeRef = useRef<BroadcastChannel | null>(null);
  const customerScreenReadyAtRef = useRef<number>(0);
  const consumedBridgeEventsRef = useRef<Set<string>>(new Set());
  const attemptedAutoOpenRef = useRef(false);
  const paymentFinalizeInFlightRef = useRef(false);
  const handledPaymentTransactionsRef = useRef<Set<string>>(new Set());
  const customerSuccessClearTimerRef = useRef<number | null>(null);
  const pendingCustomerSuccessSnapshotRef = useRef<PdvCustomerSuccessSnapshot | null>(null);
  const customerSuccessPublishedBeforePrintRef = useRef(false);
  const pendingPaymentPartsRef = useRef<PaymentPart[]>([]);
  const completedPaymentPartsRef = useRef<PaymentPart[]>([]);
  const activePaymentPartRef = useRef<PaymentPart | null>(null);
  const printFlowPerfRef = useRef<Record<string, number>>({});
  const pdvAlertStorageKey = useMemo(() => {
    const today = new Date().toISOString().slice(0, 10);
    return `pdv_critical_alerted_${today}`;
  }, []);

  const createOrderMutation = useCreateOrder();
  const { data: availableTickets, isLoading: isLoadingTickets, error: ticketsError } = useGetTickets(token || undefined);

  useEffect(() => {
    if (printData && printModalRef.current) {
      if (printFlowPerfRef.current.orderSuccessAt) {
        const elapsed = Math.round(performance.now() - printFlowPerfRef.current.orderSuccessAt);
        console.log(`[PDV][PrintPerf] printData pronto em ${elapsed}ms`);
      }
      printModalRef.current.handlePrint();
    }
  }, [printData]);

  useEffect(() => {
    pendingCustomerSuccessSnapshotRef.current = pendingCustomerSuccessSnapshot;
  }, [pendingCustomerSuccessSnapshot]);

  const markPrintPerf = useCallback((label: string) => {
    if (typeof performance === 'undefined') return;
    const now = performance.now();
    printFlowPerfRef.current[label] = now;
    if (label === 'orderSuccessAt') {
      console.log('[PDV][PrintPerf] venda aprovada, iniciando fluxo de impressao');
      return;
    }
    const base = printFlowPerfRef.current.orderSuccessAt;
    if (base) {
      console.log(`[PDV][PrintPerf] ${label}: ${Math.round(now - base)}ms`);
    }
  }, []);

  const receiptTypography = useMemo(() => {
    if (pdvReceiptFontSize === 'NORMAL') {
      return { bodyFontSize: 15, bodyLineHeight: 1.3, labelFontSize: 14 };
    }
    if (pdvReceiptFontSize === 'XLARGE') {
      return { bodyFontSize: 19, bodyLineHeight: 1.45, labelFontSize: 17 };
    }
    return { bodyFontSize: 17, bodyLineHeight: 1.4, labelFontSize: 16 };
  }, [pdvReceiptFontSize]);

  const printReceiptText = useCallback((title: string, text: string, copyLabel?: string) => {
    printThermalReceipt({
      title: title || 'Comprovante',
      text: String(text || ''),
      copyLabel,
      copies: 1,
      mode: 'IFRAME',
      fontSize: receiptTypography.bodyFontSize,
      lineHeight: receiptTypography.bodyLineHeight,
      labelFontSize: receiptTypography.labelFontSize,
    });
  }, [receiptTypography]);

  const printReceiptCopies = useCallback((
    title: string,
    text: string,
    copies: number,
    options?: { receiptType?: 'ELECTRONIC' | 'CASH'; allowSingleElectronicCopy?: boolean; chunkTitles?: string[] }
  ) => {
    const compactCardReceipt = (rawText: string): string => {
      const original = String(rawText || '').trim();
      if (!original) return original;
      const upper = original.toUpperCase();
      const looksLikeTef =
        upper.includes('TRANSACAO') ||
        upper.includes('AUTORIZACAO') ||
        upper.includes('NSU') ||
        upper.includes('REDE:') ||
        upper.includes('CARTAO:');
      if (!looksLikeTef) return original;

      const lines = original
        .split(/\r?\n/)
        .map(normalizeReceiptLine)
        .filter(Boolean);

      const pick = (pattern: RegExp): string => lines.find((line) => pattern.test(line.toUpperCase())) || '';

      const tx = pick(/^TRANSACAO[:\s]/);
      const valor = pick(/^VALOR[:\s]/);
      const data = pick(/^DATA[:\s]/);
      const hora = pick(/^HORA[:\s]/);
      const nsu = pick(/^NSU[:\s]/);
      const auth = pick(/^AUTORIZACAO[:\s]/);
      const rede = pick(/^REDE[:\s]/);
      const cartao = pick(/^CARTAO[:\s]/);
      const parcelas = pick(/^PARCELAS?[:\s]/);

      const compactLines = [
        'AQUATICKET - COMPROVANTE TEF',
        tx || 'TRANSACAO: CARTAO',
        valor || '',
        data ? `${data}${hora ? ` | ${hora}` : ''}` : hora,
        nsu || '',
        auth || '',
        rede || '',
        cartao || '',
        parcelas || '',
        'STATUS: APROVADO',
      ].filter(Boolean);

      return compactLines.join('\n');
    };

    const originalText = String(text || '');
    const electronicReceiptChunks =
      options?.receiptType === 'ELECTRONIC'
        ? originalText
            .split(ELECTRONIC_RECEIPT_SEPARATOR)
            .map((chunk) => String(chunk || '').trim())
            .filter(Boolean)
        : [originalText.trim()].filter(Boolean);
    const chunksToPrint =
      electronicReceiptChunks.length > 0
        ? electronicReceiptChunks
        : [originalText.trim()].filter(Boolean);
    const isElectronic = options?.receiptType === 'ELECTRONIC';
    const allowSingleElectronicCopy = options?.allowSingleElectronicCopy === true;
    const requestedCopies = Math.floor(Number(copies || 1));
    const isCash = options?.receiptType === 'CASH';
    const totalCopies = isCash
      ? 1
      : isElectronic
        ? Math.min(5, Math.max(allowSingleElectronicCopy ? 1 : 2, requestedCopies))
        : Math.min(5, Math.max(1, requestedCopies));

    const labels = isElectronic
      ? Array.from({ length: totalCopies }, (_, i) =>
          totalCopies === 1
            ? 'VIA CLIENTE'
            : i % 2 === 0
              ? 'VIA LOJA'
              : 'VIA CLIENTE'
        )
      : isCash
        ? Array.from({ length: totalCopies }, () => 'VIA CLIENTE')
      : Array.from({ length: totalCopies }, (_, i) =>
          totalCopies === 1
            ? 'VIA LOJA'
            : i % 2 === 0
              ? 'VIA LOJA'
              : 'VIA CLIENTE'
        );

    const normalizedChunkTitles = Array.isArray(options?.chunkTitles)
      ? options?.chunkTitles.map((value) => String(value || '').trim())
      : [];
    const jobs: Array<{ title: string; text: string; copyLabel: string }> = [];
    const totalReceiptChunks = chunksToPrint.length;
    for (const [chunkIndex, chunk] of chunksToPrint.entries()) {
      const textToPrint = pdvTefReceiptCompact ? compactCardReceipt(chunk) : chunk;
      const chunkTitle =
        normalizedChunkTitles[chunkIndex] ||
        (totalReceiptChunks > 1
          ? `${title} ${chunkIndex + 1}/${totalReceiptChunks}`
          : title);
      for (let i = 0; i < totalCopies; i++) {
        const copyLabel = labels[i];
        jobs.push({ title: chunkTitle, text: textToPrint, copyLabel });
      }
    }

    const printJobAt = (jobIndex: number) => {
      const job = jobs[jobIndex];
      if (!job) return;
      const isLastJob = jobIndex >= jobs.length - 1;
      if (!isLastJob) {
        let advanced = false;
        const advance = () => {
          if (advanced) return;
          advanced = true;
          printJobAt(jobIndex + 1);
        };
        window.addEventListener('focus', advance, { once: true });
        window.setTimeout(advance, 1400);
      }
      printReceiptText(job.title, job.text, job.copyLabel);
    };

    printJobAt(0);
  }, [printReceiptText, pdvTefReceiptCompact]);

  const duplicateTicketsForCopies = useCallback((tickets: GeneratedTicket[], copies: number): GeneratedTicket[] => {
    const totalCopies = Math.min(5, Math.max(1, Math.floor(Number(copies || 1))));
    if (!Array.isArray(tickets) || tickets.length === 0 || totalCopies <= 1) return tickets || [];
    const duplicated: GeneratedTicket[] = [];
    for (let copy = 0; copy < totalCopies; copy++) {
      for (const ticket of tickets) duplicated.push(ticket);
    }
    return duplicated;
  }, []);

  const buildCashReceiptText = useCallback((orderId: string, amount: number, receivedAmount?: number) => {
    const now = new Date().toLocaleString('pt-BR');
    const normalizedReceived = Number(receivedAmount || 0);
    const change = normalizedReceived > 0 ? Number((normalizedReceived - Number(amount || 0)).toFixed(2)) : 0;
    return [
      `PEDIDO: ${String(orderId || '').slice(0, 12)}`,
      `DATA/HORA: ${now}`,
      `VALOR: R$ ${Number(amount || 0).toFixed(2)}`,
      'PAGAMENTO: DINHEIRO',
      normalizedReceived > 0 ? `RECEBIDO: R$ ${normalizedReceived.toFixed(2)}` : '',
      normalizedReceived > 0 ? `TROCO: R$ ${Math.max(change, 0).toFixed(2)}` : '',
    ].join('\n');
  }, []);

  const appendPaymentBreakdownToReceipt = useCallback(
    (
      baseText: string | null | undefined,
      params: { total: number; mainMethod: string; splitParts?: PaymentPart[] | null }
    ) => {
      const parts = Array.isArray(params.splitParts) && params.splitParts.length > 0
        ? params.splitParts
        : [{ paymentMethod: params.mainMethod as PdvPaymentMethod, amount: Number(params.total), transactionId: undefined }];
      const totalFromParts = Number(parts.reduce((acc, part) => acc + Number(part.amount || 0), 0).toFixed(2));

      const lines: string[] = [
        'Resumo dos pagamentos aprovados:',
        `Total da venda: R$ ${Number(params.total || 0).toFixed(2)}`,
        `Total recebido: R$ ${totalFromParts.toFixed(2)}`,
      ];

      const resumoPartes = parts
        .map((part) => `${paymentMethodLabel(part.paymentMethod)} R$ ${Number(part.amount || 0).toFixed(2)}`)
        .join(' + ');
      if (resumoPartes) lines.push(`Pagamentos: ${resumoPartes}`);
      const receiptBase = String(baseText || '').trim();
      return `${receiptBase}${receiptBase ? '\n' : ''}--------------------------------\n${lines.join('\n')}`;
    },
    []
  );

  const loadPaymentReceipt = useCallback(
    async (params: { orderId: string; transactionId?: string; method: string; fallbackText?: string }) => {
      const method = String(params.method || '').toUpperCase();
      if (!token) return params.fallbackText || null;

      try {
        if (method === 'PIX') {
          const response = await fetch(`${API_BASE_URL}/payment/pix/receipt/${params.orderId}`, {
            headers: {
              Authorization: `Bearer ${token}`,
            },
          });
          if (!response.ok) return params.fallbackText || null;
          const data = await response.json();
          const receipt = String(data?.receipt || '').trim();
          return receipt || params.fallbackText || null;
        }

        if ((method === 'CREDITO' || method === 'DEBITO') && params.transactionId) {
          const response = await fetch(`${API_BASE_URL}/payment/tef/reprint`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({ transactionId: params.transactionId }),
          });
          if (!response.ok) return params.fallbackText || null;
          const data = await response.json();
          const receipt = String(data?.receipt || '').trim();
          return receipt || params.fallbackText || null;
        }

        if (method === 'DINHEIRO') {
          return params.fallbackText || null;
        }

        return params.fallbackText || null;
      } catch {
        return params.fallbackText || null;
      }
    },
    [token]
  );

  useEffect(() => {
    try {
      const raw = localStorage.getItem(pdvAlertStorageKey);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Record<string, boolean>;
      pdvAlertedRef.current = parsed;
      setPdvAlerted(parsed);
    } catch {
      // ignore
    }
  }, [pdvAlertStorageKey]);

  useEffect(() => {
    pdvAlertedRef.current = pdvAlerted;
  }, [pdvAlerted]);

  useEffect(() => {
    try {
      localStorage.setItem(pdvAlertStorageKey, JSON.stringify(pdvAlerted));
    } catch {
      // ignore
    }
  }, [pdvAlerted, pdvAlertStorageKey]);

  const playSoftCriticalAlert = useCallback(() => {
    try {
      const browserWindow = window as BrowserWindowWithAudio;
      const AudioCtor = browserWindow.AudioContext || browserWindow.webkitAudioContext;
      if (!AudioCtor) return;
      const audioCtx = new AudioCtor();
      const oscillator = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      oscillator.type = 'sine';
      oscillator.frequency.value = 720;
      gain.gain.value = 0.02;
      oscillator.connect(gain);
      gain.connect(audioCtx.destination);
      oscillator.start();
      oscillator.stop(audioCtx.currentTime + 0.12);
    } catch {
      // browser can block autoplay sound
    }
  }, []);

  const triggerCriticalNotice = useCallback(
    (code: string, text: string) => {
      if (pdvAlertedRef.current[code]) return;
      const next = { ...pdvAlertedRef.current, [code]: true };
      pdvAlertedRef.current = next;
      setPdvAlerted(next);
      setCriticalNotice(text);
      setCriticalHot(true);
      playSoftCriticalAlert();
      window.setTimeout(() => setCriticalHot(false), 8000);
    },
    [playSoftCriticalAlert]
  );

  useEffect(() => {
    const loadPdvPaymentSettings = async () => {
      if (!token) return;
      try {
        const response = await fetch(`${API_BASE_URL}/api/settings/operational`, {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        });
        if (!response.ok) return;
        const data = await response.json();
        if (Array.isArray(data?.pdvPaymentMethodsEnabled) && data.pdvPaymentMethodsEnabled.length > 0) {
          const normalized = Array.from(
            new Set<string>(
              (data.pdvPaymentMethodsEnabled as unknown[])
                .map((method) => normalizePdvPaymentMethod(method))
                .filter((method) => ['PIX', 'DINHEIRO', 'CREDITO', 'DEBITO'].includes(method))
            )
          );
          if (normalized.length > 0) {
            setPdvPaymentMethodsEnabled(normalized);
          }
        }
        if (data?.pdvPrintMode === 'TICKETS_ONLY' || data?.pdvPrintMode === 'RECEIPT_ONLY') {
          setPdvPrintMode(data.pdvPrintMode);
        } else {
          setPdvPrintMode('BOTH');
        }
        if (Number.isFinite(Number(data?.pdvReceiptCopies))) {
          setPdvReceiptCopies(Math.min(5, Math.max(1, Math.floor(Number(data.pdvReceiptCopies)))));
        } else {
          setPdvReceiptCopies(1);
        }
        if (Number.isFinite(Number(data?.pdvPixReceiptCopies))) {
          setPdvPixReceiptCopies(Math.min(5, Math.max(1, Math.floor(Number(data.pdvPixReceiptCopies)))));
        } else {
          setPdvPixReceiptCopies(2);
        }
        if (Number.isFinite(Number(data?.pdvTefReceiptCopies))) {
          setPdvTefReceiptCopies(Math.min(5, Math.max(1, Math.floor(Number(data.pdvTefReceiptCopies)))));
        } else {
          setPdvTefReceiptCopies(2);
        }
        if (data?.pdvReceiptFontSize === 'NORMAL' || data?.pdvReceiptFontSize === 'XLARGE') {
          setPdvReceiptFontSize(data.pdvReceiptFontSize);
        } else {
          setPdvReceiptFontSize('LARGE');
        }
        setPdvTefReceiptCompact(data?.pdvTefReceiptCompact !== false);
        setPdvAllowSingleElectronicCopy(Boolean(data?.pdvAllowSingleElectronicCopy));
        if (Number.isFinite(Number(data?.pdvTicketCopies))) {
          setPdvTicketCopies(Math.min(5, Math.max(1, Math.floor(Number(data.pdvTicketCopies)))));
        } else {
          setPdvTicketCopies(1);
        }
        setPdvTicketSeparateJobs(data?.pdvTicketSeparateJobs !== false);
      } catch {
        // keep defaults
      }
    };
    if (token) void loadPdvPaymentSettings();
  }, [token]);

  const applyFinalPrintFlow = useCallback((params: {
    orderId: string;
    tickets: GeneratedTicket[];
    receiptTitle: string;
    receiptText: string | null;
    receiptType: 'ELECTRONIC' | 'CASH';
    electronicMethods?: string[] | null;
    receiptChunkTitles?: string[] | null;
  }) => {
    markPrintPerf('applyFinalPrintFlow');
    const receipt = params.receiptText?.trim() || '';
    const hasTickets = Array.isArray(params.tickets) && params.tickets.length > 0;
    const cartNamePricePairs = cart.map((item) => ({
      key: normalizeTicketNameKey(item.name),
      price: Number(item.price || 0),
    }));
    const priceByTicketName = new Map(cartNamePricePairs.map((entry) => [entry.key, entry.price]));
    const normalizedTickets = hasTickets
      ? params.tickets.map((ticket) => {
          const ticketKey = normalizeTicketNameKey(ticket.name);
          const directPrice = priceByTicketName.get(ticketKey);
          const fuzzyPair = cartNamePricePairs.find(
            (entry) =>
              entry.key &&
              ticketKey &&
              (entry.key.includes(ticketKey) || ticketKey.includes(entry.key))
          );
          const fallbackPrice = directPrice ?? fuzzyPair?.price;
          const resolvedPrice = Number(ticket.unitPrice ?? ticket.price ?? fallbackPrice ?? 0);
          return {
            ...ticket,
            unitPrice: Number.isFinite(resolvedPrice) ? resolvedPrice : 0,
          };
        })
      : [];
    const printableTickets = hasTickets ? duplicateTicketsForCopies(normalizedTickets, pdvTicketCopies) : [];
    const normalizedElectronicMethods = Array.isArray(params.electronicMethods)
      ? params.electronicMethods
          .map((method) => normalizePdvPaymentMethod(method))
          .filter((method) => method === 'PIX' || method === 'CREDITO' || method === 'DEBITO')
      : [];
    const receiptCopies =
      params.receiptType === 'CASH'
        ? pdvReceiptCopies
        : normalizedElectronicMethods.length === 0 || normalizedElectronicMethods.includes('PIX') && normalizedElectronicMethods.length === 1
          ? pdvPixReceiptCopies
          : normalizedElectronicMethods.every((method) => method === 'CREDITO' || method === 'DEBITO')
            ? pdvTefReceiptCopies
            : Math.max(pdvPixReceiptCopies, pdvTefReceiptCopies);
    const normalizedReceiptCopies =
      params.receiptType === 'ELECTRONIC' && !pdvAllowSingleElectronicCopy
        ? Math.max(2, receiptCopies)
        : Math.max(1, receiptCopies);

    if (pdvPrintMode === 'RECEIPT_ONLY') {
      if (receipt) {
        printReceiptCopies(params.receiptTitle, receipt, normalizedReceiptCopies, {
          receiptType: params.receiptType,
          allowSingleElectronicCopy: pdvAllowSingleElectronicCopy,
          chunkTitles: params.receiptChunkTitles || undefined,
        });
      }
      return;
    }

    if (pdvPrintMode === 'TICKETS_ONLY') {
      if (hasTickets) {
        markPrintPerf('setPrintData_tickets_only');
        setPrintData({ tickets: printableTickets, orderId: params.orderId });
      }
      return;
    }

    if (hasTickets) {
      if (receipt) {
        setPendingReceiptPrint({
          title: params.receiptTitle,
          text: receipt,
          receiptType: params.receiptType,
          copies: normalizedReceiptCopies,
          chunkTitles: params.receiptChunkTitles || undefined,
        });
      }
      markPrintPerf('setPrintData_both');
      setPrintData({ tickets: printableTickets, orderId: params.orderId });
      return;
    }

    if (receipt) {
      printReceiptCopies(params.receiptTitle, receipt, normalizedReceiptCopies, {
        receiptType: params.receiptType,
        allowSingleElectronicCopy: pdvAllowSingleElectronicCopy,
        chunkTitles: params.receiptChunkTitles || undefined,
      });
    }
  }, [cart, pdvPrintMode, pdvReceiptCopies, pdvPixReceiptCopies, pdvTefReceiptCopies, pdvAllowSingleElectronicCopy, pdvTicketCopies, printReceiptCopies, duplicateTicketsForCopies, markPrintPerf]);

  useEffect(() => {
    const current = normalizePdvPaymentMethod(paymentMethod);
    const enabled = (pdvPaymentMethodsEnabled || []).map((method) => normalizePdvPaymentMethod(method));
    if (enabled.includes(current)) return;
    if (enabled.includes('PIX')) setPaymentMethod('PIX');
    else if (enabled.includes('DINHEIRO')) setPaymentMethod('DINHEIRO');
    else if (enabled.includes('CREDITO')) setPaymentMethod('CREDITO');
    else if (enabled.includes('DEBITO')) setPaymentMethod('DEBITO');
  }, [paymentMethod, pdvPaymentMethodsEnabled]);

  useEffect(() => {
    const checkVendasStatus = async () => {
      try {
        if (!isCashier) {
          const response = await fetch(`${API_BASE_URL}/dashboard/metrics`, {
            headers: {
              Authorization: `Bearer ${token}`,
            },
          });
          if (response.ok) {
            const data = await response.json();
            setVendasPausadas(!!data.vendasPausadas);
          } else if (response.status === 401) {
            setSessionExpired(true);
            logout();
            return;
          } else {
            setVendasPausadas(false);
          }
        } else {
          // Caixa não consulta endpoint administrativo para evitar 403/404 no console
          setVendasPausadas(false);
        }

        const caixaResponse = await fetch(`${API_BASE_URL}/caixa/status`, {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        });

        if (caixaResponse.ok) {
          const caixaData = await caixaResponse.json();
          setCaixaAberto(!!caixaData?.isOpen);
          return;
        }

        if (caixaResponse.status === 401) {
          setSessionExpired(true);
          logout();
          return;
        }

        setCaixaAberto(false);
        triggerCriticalNotice('caixa_status_error', 'Não foi possível validar status do caixa.');
      } catch (error) {
        console.error('Erro ao verificar status de vendas:', error);
        setCaixaAberto(false);
        triggerCriticalNotice('backend_unreachable', 'PDV sem conexão com o servidor. Revise rede e API.');
      }
    };

    if (token) {
      checkVendasStatus();
      const interval = setInterval(checkVendasStatus, 5000);
      return () => clearInterval(interval);
    }
  }, [token, triggerCriticalNotice, logout, isCashier]);

  const total = cart.reduce((acc, item) => acc + item.price * item.quantity, 0);
  const totalEntradas = cart.reduce((acc, item) => acc + item.quantity * item.ticketsPerUnit, 0);
  const ticketCategories = useMemo(() => {
    const set = new Set<string>();
    (availableTickets || []).forEach((ticket) => {
      const category = (ticket.category || 'Sem categoria').trim() || 'Sem categoria';
      set.add(category);
    });
    return ['TODAS', ...Array.from(set).sort((a, b) => a.localeCompare(b, 'pt-BR'))];
  }, [availableTickets]);
  const filteredTickets = useMemo(
    () =>
      (availableTickets || []).filter((ticket) => {
        if (selectedCategory === 'TODAS') return true;
        const category = (ticket.category || 'Sem categoria').trim() || 'Sem categoria';
        return category === selectedCategory;
      }),
    [availableTickets, selectedCategory]
  );
  const lowStockCount = useMemo(
    () => (filteredTickets || []).filter((ticket) => (ticket.stock || 0) <= 10).length,
    [filteredTickets]
  );
  const selectedTicket = useMemo(() => {
    if (!selectedTicketId) return null;
    return (availableTickets || []).find((ticket) => ticket.id === selectedTicketId) || null;
  }, [availableTickets, selectedTicketId]);
  const ticketByCode = useMemo(() => {
    const map = new Map<string, Ticket>();
    (availableTickets || []).forEach((ticket) => {
      const code = String(ticket.code || '').trim().toUpperCase();
      if (code) map.set(code, ticket);
    });
    return map;
  }, [availableTickets]);
  const canSell = hasPdvPermission(user?.role ?? null, 'pdv.sell');
  const effectiveCompactMode = isCashier ? true : operatorCompactMode;
  const paymentSelectDisabled =
    cart.length === 0 ||
    createOrderMutation.isPending ||
    !!pendingBuyerConfirmation ||
    checkoutInFlightRef.current ||
    paymentFinalizeInFlightRef.current;
  const paymentSelectDisabledReason =
    pendingBuyerConfirmation
        ? 'Aguardando Confirmação do comprador na tela touch.'
      : createOrderMutation.isPending || checkoutInFlightRef.current || paymentFinalizeInFlightRef.current
        ? 'Processando venda. Aguarde para alterar o pagamento.'
        : cart.length === 0
          ? 'Adicione itens ao carrinho para escolher o pagamento.'
          : null;
  const canChangePaymentByShortcut = !paymentSelectDisabled && activeView === 'venda' && !showPaymentModal;
  const enabledPdvMethods = useMemo(
    () => (pdvPaymentMethodsEnabled || []).map((method) => normalizePdvPaymentMethod(method)),
    [pdvPaymentMethodsEnabled]
  );
  const canUsePix = enabledPdvMethods.includes('PIX');
  const canUseCash = enabledPdvMethods.includes('DINHEIRO');
  const canUseCredit = enabledPdvMethods.includes('CREDITO');
  const canUseDebit = enabledPdvMethods.includes('DEBITO');
  const hasEnabledPdvPaymentMethod = canUsePix || canUseCash || canUseCredit || canUseDebit;
  const enabledPaymentMethodOptions = enabledPdvMethods.filter((method): method is PdvPaymentMethod =>
    method === 'PIX' || method === 'DINHEIRO' || method === 'CREDITO' || method === 'DEBITO'
  );
  const partialApprovedAmount = Number(
    partialApprovedParts.reduce((acc, part) => acc + Number(part.amount || 0), 0).toFixed(2)
  );
  const partialRemainingAmount = Number((total - partialApprovedAmount).toFixed(2));
  const hasPartialApproved = partialApprovedAmount > 0;
  const remainingMethodForResume = (
    lockedRemainingMethod ||
    (splitPaymentEnabled ? splitSecondaryMethod : (paymentMethod as PdvPaymentMethod))
  ) as PdvPaymentMethod;
  const buyerConfirmTotal = hasPartialApproved ? Math.max(partialRemainingAmount, 0) : total;
  const splitPrimaryAmountNumber = Number(splitPrimaryAmount);
  const cashReceivedNumber = Number(cashReceivedAmount);
  const cashChange = Number((cashReceivedNumber - total).toFixed(2));
  const splitSecondaryAmount = Number((total - (Number.isFinite(splitPrimaryAmountNumber) ? splitPrimaryAmountNumber : 0)).toFixed(2));
  const splitPrimaryAmountFilled = splitPrimaryAmount.trim().length > 0;
  const splitValidationError = !splitPaymentEnabled
    ? null
    : splitPrimaryMethod === 'DINHEIRO' && splitSecondaryMethod === 'DINHEIRO'
      ? 'No pagamento dividido, use ao menos uma forma eletrônica (PIX/CRÉDITO/DÉBITO).'
      : !splitPrimaryAmountFilled
        ? 'Informe o valor da forma 1 para concluir o pagamento dividido.'
        : !Number.isFinite(splitPrimaryAmountNumber) || splitPrimaryAmountNumber <= 0
          ? 'Informe um valor válido para a primeira parte.'
          : splitSecondaryAmount <= 0
            ? 'O valor da primeira parte deve ser menor que o total da venda.'
            : null;
  const paymentSummaryLabel = paymentMethodLabel(paymentMethod);
  const splitPrimaryLabel = paymentMethodLabel(splitPrimaryMethod);
  const splitSecondaryLabel = paymentMethodLabel(splitSecondaryMethod);
  const buyerConfirmPaymentLabel = hasPartialApproved
    ? `RESTANTE - ${paymentMethodLabel(remainingMethodForResume)}`
    : splitPaymentEnabled
      ? '2 FORMAS'
      : paymentSummaryLabel;
  const buyerConfirmSplitInfo = hasPartialApproved
    ? `Já aprovado: R$ ${partialApprovedAmount.toFixed(2)} | Restante: R$ ${Math.max(partialRemainingAmount, 0).toFixed(2)} em ${paymentMethodLabel(remainingMethodForResume)}`
    : splitPaymentEnabled
      ? `${splitPrimaryLabel} R$ ${Number.isFinite(splitPrimaryAmountNumber) ? splitPrimaryAmountNumber.toFixed(2) : '0.00'} + ${splitSecondaryLabel} R$ ${Number.isFinite(splitSecondaryAmount) ? splitSecondaryAmount.toFixed(2) : '0.00'}`
      : null;

  useEffect(() => {
    activePaymentPartRef.current = activePaymentPart;
  }, [activePaymentPart]);
  const finalizeDisabled =
    cart.length === 0 ||
    !!splitValidationError ||
    createOrderMutation.isPending ||
    !!pendingBuyerConfirmation ||
    checkoutInFlightRef.current ||
    paymentFinalizeInFlightRef.current ||
    vendasPausadas ||
    !caixaAberto ||
    !canSell ||
    !hasEnabledPdvPaymentMethod ||
    (!splitPaymentEnabled &&
      paymentMethod === 'DINHEIRO' &&
      (!cashReceivedAmount.trim() || !Number.isFinite(cashReceivedNumber) || cashReceivedNumber < total));
  const finalizeDisabledReason = !hasEnabledPdvPaymentMethod
    ? 'Nenhuma forma de pagamento habilitada para o PDV.'
    : !caixaAberto
    ? 'Caixa fechado. Abra o caixa antes de finalizar a venda.'
    : !canSell
      ? pdvPermissionDeniedMessage('pdv.sell')
    : vendasPausadas
      ? 'Vendas pausadas. Contate a administracao.'
      : pendingBuyerConfirmation
        ? 'Aguardando Confirmação do comprador na tela do cliente.'
      : createOrderMutation.isPending || checkoutInFlightRef.current || paymentFinalizeInFlightRef.current
        ? 'Processamento em andamento. Aguarde a conclusao.'
        : cart.length === 0
          ? 'Carrinho vazio. Adicione ingressos para finalizar.'
          : splitValidationError
            ? splitValidationError
          : !splitPaymentEnabled && paymentMethod === 'DINHEIRO' && !cashReceivedAmount.trim()
            ? 'Informe o valor recebido em dinheiro para calcular o troco.'
          : !splitPaymentEnabled &&
            paymentMethod === 'DINHEIRO' &&
            (!Number.isFinite(cashReceivedNumber) || cashReceivedNumber < total)
            ? 'Valor recebido em dinheiro deve ser maior ou igual ao total.'
          : null;

  const createBuyerConfirmationSnapshot = useCallback((): PdvCustomerConfirmationSnapshot => {
    const sessionId = `buyer_confirm_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
    return {
      sessionId,
      total: buyerConfirmTotal,
      paymentMethodLabel: buyerConfirmPaymentLabel,
      splitInfo: buyerConfirmSplitInfo,
      items: cart.map((item) => ({
        name: item.name,
        quantity: item.quantity,
        ticketsPerUnit: Number(item.ticketsPerUnit || 1),
        entriesTotal: Number(item.quantity) * Number(item.ticketsPerUnit || 1),
        unitPrice: item.price,
        subtotal: Number((item.quantity * item.price).toFixed(2)),
        imageUrl: item.imageUrl || null,
        imageFit: item.imageFit || 'CONTAIN',
      })),
    };
  }, [cart, buyerConfirmTotal, buyerConfirmPaymentLabel, buyerConfirmSplitInfo]);

  const closeBuyerConfirmationWindow = useCallback(() => {
    if (buyerConfirmWindowRef.current && !buyerConfirmWindowRef.current.closed) {
      buyerConfirmWindowRef.current.close();
    }
    buyerConfirmWindowRef.current = null;
  }, []);

  const publishBridgeEvent = useCallback((payload: Parameters<typeof publishPdvCustomerBridgeEvent>[1]) => {
    publishPdvCustomerBridgeEvent(customerBridgeRef.current, payload);
  }, []);

  const publishPixMirror = useCallback((snapshot: {
    orderId: string;
    amount: number;
    qrCodeBase64: string;
    qrCodeText: string;
    status: string;
    message: string;
    timeRemaining: number;
    awaitingFinalization?: boolean;
    finalizationHint?: string;
  }) => {
    publishBridgeEvent({ type: 'SHOW_PIX', snapshot });
  }, [publishBridgeEvent]);

  const clearPixMirror = useCallback(() => {
    publishBridgeEvent({ type: 'CLEAR_PIX' });
  }, [publishBridgeEvent]);

  const publishCustomerSuccess = useCallback((snapshot: PdvCustomerSuccessSnapshot) => {
    publishBridgeEvent({ type: 'SHOW_SUCCESS', snapshot });
  }, [publishBridgeEvent]);

  const scheduleCustomerSuccessReset = useCallback(() => {
    if (customerSuccessClearTimerRef.current) {
      window.clearTimeout(customerSuccessClearTimerRef.current);
    }
    customerSuccessClearTimerRef.current = window.setTimeout(() => {
      publishBridgeEvent({ type: 'CLEAR_CONFIRMATION' });
      customerSuccessClearTimerRef.current = null;
    }, 3200);
  }, [publishBridgeEvent]);

  const requestAdminConfirmation = useCallback(async (): Promise<boolean> => {
    const adminPassword = (await promptPassword('Senha admin para confirmar no caixa')) || '';
    if (!adminPassword.trim()) {
      alert('Confirma??o abortada: senha admin obrigat?ria.');
      return false;
    }
    if (!token) {
      alert('Sess?o inv?lida. Fa?a login novamente.');
      return false;
    }
    try {
      const response = await fetch(apiUrl('/admin/verify-password'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ adminPassword: adminPassword.trim() }),
      });
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        alert(body.error || 'Senha admin inválida.');
        return false;
      }
      return true;
    } catch {
      alert('Falha ao validar senha admin.');
      return false;
    }
  }, [token]);

  const openDedicatedCustomerScreen = useCallback(() => {
    const features = 'popup=yes,width=1200,height=860,menubar=no,toolbar=no,location=no,status=no,resizable=yes,scrollbars=yes';
    const win = window.open('/pdv/confirmacao-cliente', 'pdv_customer_screen', features);
    if (win) {
      buyerConfirmWindowRef.current = win;
      win.focus();
    }
    return !!win;
  }, []);

  const bringOperatorPdvToFront = useCallback(() => {
    setActiveView('venda');

    const focusOperatorWindow = () => {
      try {
        window.focus();
        document.body?.focus();
        buyerConfirmWindowRef.current?.blur();
      } catch {
        // O navegador pode limitar foco entre janelas, mas tentamos em alguns frames do clique do comprador.
      }
    };

    focusOperatorWindow();
    window.setTimeout(focusOperatorWindow, 80);
    window.setTimeout(focusOperatorWindow, 220);
    window.setTimeout(focusOperatorWindow, 420);
  }, []);

  const focusTicketCodeInput = useCallback(() => {
    if (!isCashier) return;
    if (activeView !== 'venda') return;
    if (showPaymentModal) return;
    const input = ticketCodeInputRef.current;
    if (!input) return;
    window.requestAnimationFrame(() => {
      input.focus();
    });
  }, [isCashier, activeView, showPaymentModal]);

  const focusTicketCodeInputForNextSale = useCallback(() => {
    if (!isCashier) return;
    setActiveView('venda');

    const focusInput = () => {
      const input = ticketCodeInputRef.current;
      if (!input) return;
      input.focus();
      input.select();
    };

    window.requestAnimationFrame(focusInput);
    window.setTimeout(focusInput, 80);
    window.setTimeout(focusInput, 220);
    window.setTimeout(focusInput, 450);
  }, [isCashier]);

  useEffect(() => {
    if (!showBuyerConfirmModal) return;
    if (cart.length === 0 || showPaymentModal) {
      setShowBuyerConfirmModal(false);
    }
  }, [showBuyerConfirmModal, cart.length, showPaymentModal]);

  useEffect(() => {
    localStorage.setItem(AUTO_CUSTOMER_SCREEN_KEY, autoCustomerScreenMode ? 'true' : 'false');
  }, [autoCustomerScreenMode]);

  const addToCart = useCallback((ticket: Ticket) => {
    setSelectedTicketId(ticket.id);
    setCart((currentCart) => {
      const existingItem = currentCart.find((item) => item.id === ticket.id);
      const maxPerOrder = ticket.maxPerOrder || Number.MAX_SAFE_INTEGER;
      if (existingItem) {
        if (existingItem.quantity >= maxPerOrder) {
          return currentCart;
        }
        return currentCart.map((item) =>
          item.id === ticket.id ? { ...item, quantity: item.quantity + 1 } : item
        );
      }
      return [...currentCart, { ...ticket, quantity: 1 }];
    });
  }, []);

  const playFeedbackTone = useCallback((type: 'ok' | 'error') => {
    try {
      const browserWindow = window as BrowserWindowWithAudio;
      const AudioCtor = browserWindow.AudioContext || browserWindow.webkitAudioContext;
      if (!AudioCtor) return;
      const audioCtx = new AudioCtor();
      const gain = audioCtx.createGain();
      gain.connect(audioCtx.destination);
      gain.gain.value = 0.03;

      const createTone = (freq: number, start: number, duration: number) => {
        const osc = audioCtx.createOscillator();
        osc.type = 'sine';
        osc.frequency.value = freq;
        osc.connect(gain);
        osc.start(audioCtx.currentTime + start);
        osc.stop(audioCtx.currentTime + start + duration);
      };

      if (type === 'ok') {
        createTone(940, 0, 0.06);
      } else {
        createTone(420, 0, 0.05);
        createTone(320, 0.06, 0.07);
      }
    } catch {
      // browser can block autoplay sound
    }
  }, []);

  const parseTicketCodeInput = useCallback((raw: string): { code: string; quantity: number } | null => {
    const value = raw.trim().toUpperCase();
    if (!value) return null;

    const parts = value.split('*').map((p) => p.trim()).filter(Boolean);
    if (parts.length === 1) return { code: parts[0], quantity: 1 };
    if (parts.length !== 2) return null;

    const maybeQtyFirst = Number(parts[0]);
    const maybeQtyLast = Number(parts[1]);
    if (Number.isInteger(maybeQtyLast) && maybeQtyLast > 0) {
      return { code: parts[0], quantity: maybeQtyLast };
    }
    if (Number.isInteger(maybeQtyFirst) && maybeQtyFirst > 0) {
      return { code: parts[1], quantity: maybeQtyFirst };
    }
    return null;
  }, []);

  const clearCurrentSale = useCallback((feedback?: string, options?: { preserveCustomerSuccess?: boolean }) => {
    setPendingBuyerConfirmation(null);
    setShowBuyerConfirmModal(false);
    if (!options?.preserveCustomerSuccess) {
      publishBridgeEvent({ type: 'CLEAR_CONFIRMATION' });
    }
    clearPixMirror();
    setSplitPaymentEnabled(false);
    setSplitPrimaryAmount('');
    setSplitPrimaryMethod('DINHEIRO');
    setSplitSecondaryMethod('PIX');
    setActivePaymentPart(null);
    setPartialApprovedParts([]);
    setLockedRemainingMethod(null);
    pendingPaymentPartsRef.current = [];
    completedPaymentPartsRef.current = [];
    setCart([]);
    setSelectedTicketId(null);
    setTicketCodeInput('');
    if (feedback) {
      setTicketCodeFeedback(feedback);
    } else {
      setTicketCodeFeedback(null);
    }
    focusTicketCodeInputForNextSale();
  }, [focusTicketCodeInputForNextSale, publishBridgeEvent, clearPixMirror]);

  const addByTicketCode = useCallback(() => {
    const parsed = parseTicketCodeInput(ticketCodeInput);
    if (!parsed) {
      setTicketCodeFeedback('Formato inválido. Use CODIGO ou CODIGO*QTD (ex: 8163*3).');
      playFeedbackTone('error');
      return false;
    }

    const { code, quantity } = parsed;
    const found = ticketByCode.get(code);
    if (!found) {
      setTicketCodeFeedback(`Código "${code}" não encontrado.`);
      playFeedbackTone('error');
      return false;
    }

    if (vendasPausadas) {
      setTicketCodeFeedback('Vendas pausadas no momento.');
      playFeedbackTone('error');
      return false;
    }

    if (!caixaAberto) {
      setTicketCodeFeedback('Caixa fechado. Abra o caixa para vender.');
      playFeedbackTone('error');
      return false;
    }

    if (!canSell) {
      setTicketCodeFeedback(pdvPermissionDeniedMessage('pdv.sell'));
      playFeedbackTone('error');
      return false;
    }

    const inCart = cart.find((item) => item.id === found.id);
    const maxPerOrder = found.maxPerOrder || Number.MAX_SAFE_INTEGER;
    const currentQty = inCart?.quantity || 0;
    const availableToAdd = Math.max(0, maxPerOrder - currentQty);
    if (availableToAdd <= 0) {
      setTicketCodeFeedback(`Limite por pedido atingido para ${found.name}.`);
      playFeedbackTone('error');
      return false;
    }

    const qtyToAdd = Math.min(quantity, availableToAdd);
    setCart((currentCart) => {
      const existingItem = currentCart.find((item) => item.id === found.id);
      if (existingItem) {
        return currentCart.map((item) =>
          item.id === found.id ? { ...item, quantity: item.quantity + qtyToAdd } : item
        );
      }
      return [...currentCart, { ...found, quantity: qtyToAdd }];
    });
    setSelectedTicketId(found.id);
    setTicketCodeInput('');
    setTicketCodeFeedback(
      qtyToAdd < quantity
        ? `${found.name}: adicionados ${qtyToAdd}. Limite por pedido atingido.`
        : `${found.name}: ${qtyToAdd} ingresso(s) adicionado(s).`
    );
    playFeedbackTone('ok');
    focusTicketCodeInput();
    return true;
  }, [ticketCodeInput, ticketByCode, vendasPausadas, caixaAberto, canSell, cart, focusTicketCodeInput, parseTicketCodeInput, playFeedbackTone]);

  const removeFromCart = useCallback((ticketId: string) => {
    setCart((currentCart) => {
      const existingItem = currentCart.find((item) => item.id === ticketId);
      if (existingItem && existingItem.quantity > 1) {
        return currentCart.map((item) =>
          item.id === ticketId ? { ...item, quantity: item.quantity - 1 } : item
        );
      }
      return currentCart.filter((item) => item.id !== ticketId);
    });
  }, []);

  const openPaymentModalForPart = useCallback((part: PaymentPart) => {
    const tempOrderId = `temp_${Date.now()}_${Math.random().toString(36).substring(7)}`;
    setPendingOrderId(tempOrderId);
    setModalPaymentMethod(part.paymentMethod);
    setPaymentModalAmount(part.amount);
    setActivePaymentPart(part);
    paymentFinalizeInFlightRef.current = false;
    setShowPaymentModal(true);
    checkoutInFlightRef.current = false;
  }, []);

  const finalizeOrderWithPayments = useCallback(
    (approvedParts: PaymentPart[]) => {
      if (!user) return;

      const electronicParts = approvedParts.filter((part) => part.paymentMethod !== 'DINHEIRO');
      const mainPayment = approvedParts[0]?.paymentMethod || paymentMethod;
      const mainTransaction = electronicParts[0]?.transactionId;
      const useSplitPayload = approvedParts.length > 1;

      const payload = {
        userId: user.id,
        items: cart.map(({ id, quantity }) => ({ ticketId: id, quantity })),
        paymentMethod: mainPayment,
        transactionId: mainTransaction,
        splitPayments: useSplitPayload
          ? approvedParts.map((part) => ({
              paymentMethod: part.paymentMethod,
              amount: part.amount,
              transactionId: part.transactionId,
            }))
          : undefined,
        token: token || undefined,
      };

      createOrderMutation.mutate(payload, {
        onSuccess: async (data) => {
          markPrintPerf('orderSuccessAt');
          const cashParts = approvedParts.filter((part) => part.paymentMethod === 'DINHEIRO');
          const fallbackReceipt = approvedParts
            .map((part, index) => `${index + 1}. ${paymentMethodLabel(part.paymentMethod)} R$ ${part.amount.toFixed(2)}${part.transactionId ? ` (TX: ${part.transactionId})` : ''}`)
            .join('\n');
          const immediateElectronicReceipt = appendPaymentBreakdownToReceipt(
            electronicParts
              .map((part, index) =>
                (part.receipt && String(part.receipt).trim()) ||
                `COMPROVANTE ${index + 1}\n${paymentMethodLabel(part.paymentMethod)}\nVALOR: R$ ${Number(part.amount || 0).toFixed(2)}\nTX: ${String(part.transactionId || 'N/A')}`
              )
              .filter(Boolean)
              .join(ELECTRONIC_RECEIPT_SEPARATOR) || fallbackReceipt,
            {
              total,
              mainMethod: mainPayment,
              splitParts: approvedParts,
            }
          );
          const electronicReceiptChunkTitles = (() => {
            const totals = electronicParts.reduce<Record<string, number>>((acc, part) => {
              const normalized = normalizePdvPaymentMethod(part.paymentMethod);
              acc[normalized] = (acc[normalized] || 0) + 1;
              return acc;
            }, {});
            const seen: Record<string, number> = {};
            return electronicParts.map((part) => {
              const normalized = normalizePdvPaymentMethod(part.paymentMethod);
              const baseTitle = `${paymentMethodReceiptTitle(normalized)} - ${formatReceiptAmount(Number(part.amount || 0))}`;
              if ((totals[normalized] || 0) <= 1) return baseTitle;
              seen[normalized] = (seen[normalized] || 0) + 1;
              return `${baseTitle} ${seen[normalized]}/${totals[normalized]}`;
            });
          })();
          applyFinalPrintFlow({
            orderId: data.orderId,
            tickets: data.tickets,
            receiptTitle: 'Comprovante Pagamento',
            receiptText: immediateElectronicReceipt,
            receiptType: 'ELECTRONIC',
            electronicMethods: electronicParts.map((part) => part.paymentMethod),
            receiptChunkTitles: electronicReceiptChunkTitles,
          });
          void (async () => {
            const receiptChunks = await Promise.all(
              electronicParts.map(async (part, index) => {
                const partFallback =
                  (part.receipt && String(part.receipt).trim()) ||
                  `COMPROVANTE ${index + 1}\n${paymentMethodLabel(part.paymentMethod)}\nVALOR: R$ ${Number(part.amount || 0).toFixed(2)}\nTX: ${String(part.transactionId || 'N/A')}`;
                const partReceipt = await loadPaymentReceipt({
                  orderId: data.orderId,
                  transactionId: part.transactionId,
                  method: part.paymentMethod,
                  fallbackText: partFallback,
                });
                return String(partReceipt || '').trim();
              })
            );
            const mergedElectronicReceipt = receiptChunks.filter(Boolean).join(ELECTRONIC_RECEIPT_SEPARATOR);
            const preferredReceiptText =
              mergedElectronicReceipt ||
              electronicParts.find((part) => part.receipt)?.receipt ||
              buildCashReceiptText(data.orderId, total);
            const receipt = preferredReceiptText || (await loadPaymentReceipt({
              orderId: data.orderId,
              transactionId: mainTransaction,
              method: mainPayment,
              fallbackText: buildCashReceiptText(data.orderId, total),
            }));
            const receiptWithBreakdown = appendPaymentBreakdownToReceipt(receipt || fallbackReceipt, {
              total,
              mainMethod: mainPayment,
              splitParts: approvedParts,
            });
            markPrintPerf('receiptReady');
            setPendingReceiptPrint((current) => {
              if (!current) return current;
              return {
                ...current,
                text: receiptWithBreakdown,
                chunkTitles: electronicReceiptChunkTitles,
              };
            });
          })();
          if (cashParts.length > 0 && pdvPrintMode !== 'TICKETS_ONLY') {
            const cashTotal = Number(
              cashParts.reduce((acc, part) => acc + Number(part.amount || 0), 0).toFixed(2)
            );
            const cashReceipt = buildCashReceiptText(data.orderId, cashTotal);
            const hasTicketsToPrint =
              Array.isArray(data.tickets) && data.tickets.length > 0 && pdvPrintMode !== 'RECEIPT_ONLY';
            if (hasTicketsToPrint) {
              setPendingCashReceiptPrint({
                title: 'Comprovante Dinheiro',
                text: cashReceipt,
                copies: 1,
              });
            } else {
              window.setTimeout(() => {
                printReceiptCopies('Comprovante Dinheiro', cashReceipt, 1, {
                  receiptType: 'CASH',
                  allowSingleElectronicCopy: true,
                });
              }, 1400);
            }
          }
          const successSnapshot: PdvCustomerSuccessSnapshot = {
            orderId: data.orderId,
            total,
            paymentMethodLabel: buyerConfirmPaymentLabel,
            entriesCount: cart.reduce((acc, item) => acc + (item.quantity * Number(item.ticketsPerUnit || 1)), 0),
            itemName: cart.length > 1 ? `${cart[0]?.name || 'Ingresso confirmado'} +${cart.length - 1} tipo(s)` : (cart[0]?.name || 'Ingresso confirmado'),
            itemImageUrl: cart[0]?.imageUrl || null,
            items: cart.map((item) => ({
              name: item.name,
              quantity: item.quantity,
              ticketsPerUnit: Number(item.ticketsPerUnit || 1),
              entriesTotal: item.quantity * Number(item.ticketsPerUnit || 1),
              unitPrice: Number(item.price || 0),
              subtotal: item.quantity * Number(item.price || 0),
              imageUrl: item.imageUrl || null,
              imageFit: item.imageFit || 'CONTAIN',
            })),
          };
          setPendingCustomerSuccessSnapshot(successSnapshot);
          markPrintPerf('customerSuccessPrePublished');
          publishCustomerSuccess(successSnapshot);
          customerSuccessPublishedBeforePrintRef.current = true;
          setSplitPaymentEnabled(false);
          setSplitPrimaryAmount('');
          setSplitPrimaryMethod('DINHEIRO');
          setSplitSecondaryMethod('PIX');
          clearCurrentSale('Venda finalizada com sucesso.', { preserveCustomerSuccess: true });
          setShowPaymentModal(false);
          setPendingOrderId('');
          setPaymentModalAmount(0);
          setActivePaymentPart(null);
          setPartialApprovedParts([]);
          setLockedRemainingMethod(null);
          pendingPaymentPartsRef.current = [];
          completedPaymentPartsRef.current = [];
          playFeedbackTone('ok');
          paymentFinalizeInFlightRef.current = false;
          checkoutInFlightRef.current = false;
          focusTicketCodeInputForNextSale();
        },
        onError: (error: unknown) => {
          const err = error as OrderMutationError;
          console.error('Falha ao criar venda ap?s pagamentos:', error);
          setShowPaymentModal(false);
          setPaymentModalAmount(0);
          setActivePaymentPart(null);
          setPartialApprovedParts([...approvedParts]);
          pendingPaymentPartsRef.current = [];
          completedPaymentPartsRef.current = [...approvedParts];
          playFeedbackTone('error');
          if (err.response?.status === 409 && `${err.response?.data?.error || ''}`.toLowerCase().includes('caixa')) {
            triggerCriticalNotice('caixa_fechado', 'Caixa fechado detectado no PDV.');
            alert('Caixa fechado. Abra o caixa em "Fechar Caixa" antes de realizar vendas.');
          } else {
            triggerCriticalNotice('finalizacao_falhou', 'Falha cr?tica ao finalizar venda ap?s pagamentos.');
            alert(`Erro ao finalizar venda:\n${err.response?.data?.error || err.message || 'Erro inesperado'}`);
          }
          paymentFinalizeInFlightRef.current = false;
          checkoutInFlightRef.current = false;
        },
      });
    },
    [user, paymentMethod, cart, token, createOrderMutation, buildCashReceiptText, total, loadPaymentReceipt, appendPaymentBreakdownToReceipt, applyFinalPrintFlow, printReceiptCopies, pdvPrintMode, pdvReceiptCopies, pdvAllowSingleElectronicCopy, clearCurrentSale, playFeedbackTone, triggerCriticalNotice, publishCustomerSuccess, scheduleCustomerSuccessReset, buyerConfirmPaymentLabel, focusTicketCodeInputForNextSale]
  );

  const continuePaymentSequence = useCallback(() => {
    const next = pendingPaymentPartsRef.current.shift();
    if (!next) {
      paymentFinalizeInFlightRef.current = true;
      finalizeOrderWithPayments([...completedPaymentPartsRef.current]);
      return;
    }

    if (next.paymentMethod === 'DINHEIRO') {
      completedPaymentPartsRef.current.push(next);
      setPartialApprovedParts([...completedPaymentPartsRef.current]);
      continuePaymentSequence();
      return;
    }

    openPaymentModalForPart(next);
  }, [finalizeOrderWithPayments, openPaymentModalForPart]);

  const executeCheckoutFlow = useCallback(() => {
    if (
      showPaymentModal ||
      cart.length === 0 ||
      createOrderMutation.isPending ||
      checkoutInFlightRef.current ||
      paymentFinalizeInFlightRef.current ||
      !user ||
      !hasEnabledPdvPaymentMethod
    ) {
      return;
    }
    checkoutInFlightRef.current = true;
    const abortCheckoutFlow = (message: string) => {
      publishBridgeEvent({ type: 'CLEAR_CONFIRMATION' });
      alert(message);
      checkoutInFlightRef.current = false;
    };
    if (!hasPdvPermission(user.role, 'pdv.sell')) {
      abortCheckoutFlow(pdvPermissionDeniedMessage('pdv.sell'));
      return;
    }
    if (!caixaAberto) {
      triggerCriticalNotice('caixa_fechado', 'Caixa fechado detectado no PDV.');
      alert('Caixa fechado. Abra o caixa em "Fechamento de Caixa" antes de vender.');
      window.location.href = '/fechamento-caixa';
      checkoutInFlightRef.current = false;
      return;
    }
    if (!enabledPdvMethods.includes(normalizePdvPaymentMethod(paymentMethod))) {
      abortCheckoutFlow('Forma de pagamento desabilitada para o PDV. Ajuste em Configurações > Pagamentos.');
      return;
    }

    if (completedPaymentPartsRef.current.length > 0) {
      const approvedTotal = Number(
        completedPaymentPartsRef.current.reduce((acc, part) => acc + Number(part.amount || 0), 0).toFixed(2)
      );
      const remaining = Number((total - approvedTotal).toFixed(2));

      if (remaining <= 0) {
        paymentFinalizeInFlightRef.current = true;
        finalizeOrderWithPayments([...completedPaymentPartsRef.current]);
        return;
      }

      const remainingMethod = (
        lockedRemainingMethod ||
        (splitPaymentEnabled ? splitSecondaryMethod : (paymentMethod as PdvPaymentMethod))
      ) as PdvPaymentMethod;
      if (remainingMethod === 'DINHEIRO' && remaining < 1) {
        abortCheckoutFlow('Para saldo restante menor que R$ 1,00, use PIX ou CARTÃO.');
        return;
      }
      const remainingPart: PaymentPart = {
        paymentMethod: remainingMethod,
        amount: remaining,
      };
      pendingPaymentPartsRef.current = [remainingPart];
      continuePaymentSequence();
      return;
    }

    if (splitPaymentEnabled) {
      if (!enabledPdvMethods.includes(normalizePdvPaymentMethod(splitPrimaryMethod))) {
        abortCheckoutFlow('Primeira forma de pagamento desabilitada no PDV.');
        return;
      }
      if (!enabledPdvMethods.includes(normalizePdvPaymentMethod(splitSecondaryMethod))) {
        abortCheckoutFlow('Segunda forma de pagamento desabilitada no PDV.');
        return;
      }
      if (splitPrimaryMethod === 'DINHEIRO' && splitSecondaryMethod === 'DINHEIRO') {
        abortCheckoutFlow('No pagamento dividido, use ao menos uma forma eletrônica (PIX/CRÉDITO/DÉBITO).');
        return;
      }
      if (!splitPrimaryAmount.trim()) {
        abortCheckoutFlow('Informe o valor da forma 1 para concluir o pagamento dividido.');
        return;
      }
      const firstAmount = Number(splitPrimaryAmount);
      if (!Number.isFinite(firstAmount) || firstAmount <= 0) {
        abortCheckoutFlow('Informe um valor válido para a primeira parte.');
        return;
      }
      const secondAmount = Number((total - firstAmount).toFixed(2));
      if (secondAmount <= 0) {
        abortCheckoutFlow('O valor da primeira parte deve ser menor que o total da venda.');
        return;
      }

      pendingPaymentPartsRef.current = [
        { paymentMethod: splitPrimaryMethod, amount: Number(firstAmount.toFixed(2)) },
        { paymentMethod: splitSecondaryMethod, amount: Number(secondAmount.toFixed(2)) },
      ];
      completedPaymentPartsRef.current = [];
      setPartialApprovedParts([]);
      setLockedRemainingMethod(splitSecondaryMethod);
      continuePaymentSequence();
      return;
    }

    // Para dinheiro: cria pedido diretamente (pagamento ja confirmado)
    if (paymentMethod === 'DINHEIRO') {
      if (!cashReceivedAmount.trim()) {
        abortCheckoutFlow('Informe o valor recebido em dinheiro.');
        return;
      }
      if (!Number.isFinite(cashReceivedNumber) || cashReceivedNumber < total) {
        abortCheckoutFlow('Valor recebido em dinheiro deve ser maior ou igual ao total da venda.');
        return;
      }
      setPartialApprovedParts([]);
      setLockedRemainingMethod(null);
      const payload = {
        userId: user.id,
        items: cart.map(({ id, quantity }) => ({ ticketId: id, quantity })),
        paymentMethod,
        token: token || undefined,
      };

      createOrderMutation.mutate(payload, {
        onSuccess: async (data) => {
          markPrintPerf('orderSuccessAt');
          console.log('Venda criada (DINHEIRO), acionando impress?o:', data);
          const fallback = buildCashReceiptText(data.orderId, total, cashReceivedNumber);
          const receipt = await loadPaymentReceipt({
            orderId: data.orderId,
            method: 'DINHEIRO',
            fallbackText: fallback,
          });
          applyFinalPrintFlow({
            orderId: data.orderId,
            tickets: data.tickets,
            receiptTitle: 'Comprovante Dinheiro',
            receiptText: receipt || fallback,
            receiptType: 'CASH',
            electronicMethods: [],
          });
          const successSnapshot: PdvCustomerSuccessSnapshot = {
            orderId: data.orderId,
            total,
            paymentMethodLabel: buyerConfirmPaymentLabel,
            entriesCount: cart.reduce((acc, item) => acc + (item.quantity * Number(item.ticketsPerUnit || 1)), 0),
            itemName: cart.length > 1 ? `${cart[0]?.name || 'Ingresso confirmado'} +${cart.length - 1} tipo(s)` : (cart[0]?.name || 'Ingresso confirmado'),
            itemImageUrl: cart[0]?.imageUrl || null,
            items: cart.map((item) => ({
              name: item.name,
              quantity: item.quantity,
              ticketsPerUnit: Number(item.ticketsPerUnit || 1),
              entriesTotal: item.quantity * Number(item.ticketsPerUnit || 1),
              unitPrice: Number(item.price || 0),
              subtotal: item.quantity * Number(item.price || 0),
              imageUrl: item.imageUrl || null,
              imageFit: item.imageFit || 'CONTAIN',
            })),
          };
          setPendingCustomerSuccessSnapshot(successSnapshot);
          markPrintPerf('customerSuccessPrePublished');
          publishCustomerSuccess(successSnapshot);
          customerSuccessPublishedBeforePrintRef.current = true;
          setSplitPaymentEnabled(false);
          setSplitPrimaryAmount('');
          setCashReceivedAmount('');
          setSplitPrimaryMethod('DINHEIRO');
          setSplitSecondaryMethod('PIX');
          clearCurrentSale('Venda finalizada com sucesso.', { preserveCustomerSuccess: true });
          playFeedbackTone('ok');
          checkoutInFlightRef.current = false;
        },
        onError: (error: unknown) => {
          const err = error as OrderMutationError;
          console.error('Falha ao criar venda:', error);
          playFeedbackTone('error');
          if (err.response?.status === 403) {
            triggerCriticalNotice('vendas_pausadas', 'Vendas pausadas no servidor. Operação bloqueada para o caixa.');
            alert('VENDAS PAUSADAS\n\nAs vendas estão temporariamente pausadas. Contate o gerente ou acesse o Dashboard para retomar as vendas.');
          } else if (err.response?.status === 409 && `${err.response?.data?.error || ''}`.toLowerCase().includes('caixa')) {
            triggerCriticalNotice('caixa_fechado', 'Caixa fechado detectado no PDV.');
            alert('Caixa fechado. Abra o caixa em "Fechar Caixa" antes de realizar vendas.');
          } else if (err.response?.data?.error) {
            alert(`Erro ao criar a venda:\n${err.response.data.error}`);
          } else {
            alert(`Erro ao criar a venda:\n${err.message || 'Erro inesperado'}`);
          }
          checkoutInFlightRef.current = false;
        },
      });
      return;
    }

    // Para PIX/CREDITO/DEBITO: abre modal de pagamento antes
    pendingPaymentPartsRef.current = [{ paymentMethod: paymentMethod as PdvPaymentMethod, amount: Number(total.toFixed(2)) }];
    completedPaymentPartsRef.current = [];
    setPartialApprovedParts([]);
    setLockedRemainingMethod(null);
    continuePaymentSequence();
  }, [showPaymentModal, cart.length, createOrderMutation.isPending, user, hasEnabledPdvPaymentMethod, caixaAberto, enabledPdvMethods, paymentMethod, splitPaymentEnabled, splitPrimaryMethod, splitSecondaryMethod, splitPrimaryAmount, cashReceivedAmount, cashReceivedNumber, total, triggerCriticalNotice, createOrderMutation, token, buildCashReceiptText, loadPaymentReceipt, applyFinalPrintFlow, clearCurrentSale, playFeedbackTone, continuePaymentSequence, finalizeOrderWithPayments, lockedRemainingMethod, publishBridgeEvent, publishCustomerSuccess, scheduleCustomerSuccessReset, buyerConfirmPaymentLabel, cart, markPrintPerf]);

  const handleCheckout = useCallback(() => {
    if (
      finalizeDisabled ||
      showPaymentModal ||
      showBuyerConfirmModal ||
      pendingBuyerConfirmation ||
      cart.length === 0 ||
      createOrderMutation.isPending ||
      checkoutInFlightRef.current ||
      paymentFinalizeInFlightRef.current ||
      !user ||
      !hasEnabledPdvPaymentMethod
    ) {
      return;
    }
    const snapshot = createBuyerConfirmationSnapshot();
    setPendingBuyerConfirmation(snapshot);

    if (!customerScreenOnline) {
      const opened = openDedicatedCustomerScreen();
      if (!opened) {
        setShowBuyerConfirmModal(true);
        return;
      }
    }

    publishBridgeEvent({ type: 'REQUEST_CONFIRMATION', snapshot });
  }, [finalizeDisabled, showPaymentModal, showBuyerConfirmModal, pendingBuyerConfirmation, cart.length, createOrderMutation.isPending, user, hasEnabledPdvPaymentMethod, createBuyerConfirmationSnapshot, customerScreenOnline, openDedicatedCustomerScreen, publishBridgeEvent]);

  useEffect(() => {
    const consumeBridgeEnvelope = (envelope: PdvCustomerBridgeEnvelope | null) => {
      if (!envelope || consumedBridgeEventsRef.current.has(envelope.eventId)) return;
      consumedBridgeEventsRef.current.add(envelope.eventId);

      if (envelope.payload.type === 'CUSTOMER_SCREEN_READY') {
        customerScreenReadyAtRef.current = Date.now();
        setCustomerScreenOnline(true);
        return;
      }

      if (envelope.payload.type === 'FOCUS_OPERATOR_WINDOW') {
        bringOperatorPdvToFront();
        return;
      }

      if (envelope.payload.type === 'CUSTOMER_CONFIRM_RESPONSE') {
        if (!pendingBuyerConfirmation || envelope.payload.sessionId !== pendingBuyerConfirmation.sessionId) return;
        bringOperatorPdvToFront();
        setPendingBuyerConfirmation(null);
        if (envelope.payload.action === 'confirm') {
          executeCheckoutFlow();
        } else {
          publishBridgeEvent({ type: 'CLEAR_CONFIRMATION' });
          alert('Confirma??o cancelada pelo comprador.');
        }
      }
    };

    const channel = createPdvCustomerBridgeChannel();
    customerBridgeRef.current = channel;
    const onChannelMessage = (event: MessageEvent) => {
      consumeBridgeEnvelope(event.data as PdvCustomerBridgeEnvelope);
    };
    channel?.addEventListener('message', onChannelMessage as EventListener);

    const onStorage = (event: StorageEvent) => {
      if (event.key !== PDV_CUSTOMER_BRIDGE_STORAGE_KEY) return;
      consumeBridgeEnvelope(parsePdvCustomerBridgeEnvelope(event.newValue));
    };
    window.addEventListener('storage', onStorage);

    const offlineWatch = window.setInterval(() => {
      if (Date.now() - customerScreenReadyAtRef.current > 6000) {
        setCustomerScreenOnline(false);
      }
    }, 1000);

    return () => {
      window.clearInterval(offlineWatch);
      window.removeEventListener('storage', onStorage);
      channel?.removeEventListener('message', onChannelMessage as EventListener);
      channel?.close();
      customerBridgeRef.current = null;
    };
  }, [pendingBuyerConfirmation, executeCheckoutFlow, publishBridgeEvent, bringOperatorPdvToFront]);

  useEffect(() => {
    const onBeforeUnload = () => closeBuyerConfirmationWindow();
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [closeBuyerConfirmationWindow]);

  useEffect(() => {
    if (!autoCustomerScreenMode) return;
    if (attemptedAutoOpenRef.current) return;
    if (!token || !user) return;
    if (customerScreenOnline) return;

    attemptedAutoOpenRef.current = true;
    const timer = window.setTimeout(() => {
      openDedicatedCustomerScreen();
    }, 700);
    return () => window.clearTimeout(timer);
  }, [autoCustomerScreenMode, token, user, customerScreenOnline, openDedicatedCustomerScreen]);

  useEffect(() => {
    if (!showPaymentModal || modalPaymentMethod !== 'PIX') return;
    if (customerScreenOnline) return;
    openDedicatedCustomerScreen();
  }, [showPaymentModal, modalPaymentMethod, customerScreenOnline, openDedicatedCustomerScreen]);

  useEffect(() => {
    return () => {
      if (customerSuccessClearTimerRef.current) {
        window.clearTimeout(customerSuccessClearTimerRef.current);
      }
    };
  }, []);

  // Callback quando pagamento e aprovado
  const handlePaymentSuccess = useCallback((transactionId: string, inlineReceipt?: string) => {
    if (!transactionId) {
      return;
    }

    if (paymentFinalizeInFlightRef.current) {
      // Ja em finalizacao: evita modal travado em caso de callback tardio/duplicado
      setShowPaymentModal(false);
      setPendingOrderId('');
      setPaymentModalAmount(0);
      setActivePaymentPart(null);
      checkoutInFlightRef.current = false;
      return;
    }

    if (handledPaymentTransactionsRef.current.has(transactionId)) {
      // Duplicata de callback (polling + clique em concluir): so fecha modal
      setShowPaymentModal(false);
      setPendingOrderId('');
      setPaymentModalAmount(0);
      setActivePaymentPart(null);
      checkoutInFlightRef.current = false;
      return;
    }

    const currentPart =
      activePaymentPart ||
      activePaymentPartRef.current ||
      (modalPaymentMethod
        ? {
            paymentMethod: modalPaymentMethod as PdvPaymentMethod,
            amount: Number(Number(paymentModalAmount || 0).toFixed(2)),
          }
        : null);
    if (!currentPart) {
      console.warn('[PDV] Pagamento aprovado recebido sem etapa ativa', {
        transactionId,
        modalPaymentMethod,
        paymentModalAmount,
      });
      return;
    }

    handledPaymentTransactionsRef.current.add(transactionId);

    completedPaymentPartsRef.current.push({
      ...currentPart,
      transactionId,
      receipt: inlineReceipt,
    });
    setPartialApprovedParts([...completedPaymentPartsRef.current]);

    const approvedTotal = Number(
      completedPaymentPartsRef.current.reduce((acc, part) => acc + Number(part.amount || 0), 0).toFixed(2)
    );
    const remaining = Number((total - approvedTotal).toFixed(2));
    if (remaining > 0) {
      const nextMethod = pendingPaymentPartsRef.current[0]?.paymentMethod
        || lockedRemainingMethod
        || (splitPaymentEnabled ? splitSecondaryMethod : (paymentMethod as PdvPaymentMethod));
      setTicketCodeFeedback(
        `Pagamento parcial confirmado: R$ ${approvedTotal.toFixed(2)}. ` +
        `Falta R$ ${Math.max(remaining, 0).toFixed(2)} em ${paymentMethodLabel(nextMethod as PdvPaymentMethod)} para concluir a venda.`
      );
    } else {
      setTicketCodeFeedback('Pagamento confirmado. Finalizando venda...');
    }

    setShowPaymentModal(false);
    setPendingOrderId('');
    setPaymentModalAmount(0);
    setActivePaymentPart(null);
    // Evita "buraco" visual na tela do comprador: só limpa o espelho PIX
    // quando ainda existe próxima etapa de pagamento.
    if (remaining > 0) {
      clearPixMirror();
    }
    checkoutInFlightRef.current = false;
    continuePaymentSequence();
  }, [
    activePaymentPart,
    continuePaymentSequence,
    modalPaymentMethod,
    paymentModalAmount,
    clearPixMirror,
    total,
    lockedRemainingMethod,
    splitPaymentEnabled,
    splitSecondaryMethod,
    paymentMethod,
  ]);

  // Callback quando pagamento e cancelado
  const handlePaymentCancel = useCallback(() => {
    const currentPart = activePaymentPart;
    const currentMethod = paymentMethod as PdvPaymentMethod;
    setShowPaymentModal(false);
    setPendingOrderId('');
    setPaymentModalAmount(0);
    setActivePaymentPart(null);
    clearPixMirror();
    pendingPaymentPartsRef.current = [];
    if (completedPaymentPartsRef.current.length > 0) {
      const approvedTotal = Number(
        completedPaymentPartsRef.current.reduce((acc, part) => acc + Number(part.amount || 0), 0).toFixed(2)
      );
      const remaining = Number((total - approvedTotal).toFixed(2));
      const enforcedMethod = (currentPart?.paymentMethod || currentMethod) as PdvPaymentMethod;
      setLockedRemainingMethod(enforcedMethod);
      setPartialApprovedParts([...completedPaymentPartsRef.current]);
      setTicketCodeFeedback(
        `Pagamento parcial Já aprovado: R$ ${approvedTotal.toFixed(2)}. Restante pendente: R$ ${Math.max(remaining, 0).toFixed(2)}.`
      );
      alert(
        `Pagamento parcial confirmado (R$ ${approvedTotal.toFixed(2)}).\n` +
          `N?o cancele a venda. Ajuste a forma de pagamento do restante e conclua a cobran?a.`
      );
    } else {
      completedPaymentPartsRef.current = [];
      setPartialApprovedParts([]);
      setLockedRemainingMethod(null);
    }
    paymentFinalizeInFlightRef.current = false;
    checkoutInFlightRef.current = false;
    focusTicketCodeInput();
  }, [activePaymentPart, paymentMethod, focusTicketCodeInput, total, clearPixMirror]);

  const handleCancelSaleBeforePayment = useCallback(() => {
    if (completedPaymentPartsRef.current.length > 0) {
      const approvedTotal = Number(
        completedPaymentPartsRef.current.reduce((acc, part) => acc + Number(part.amount || 0), 0).toFixed(2)
      );
      alert(
        `Não é permitido cancelar: já existe pagamento aprovado de R$ ${approvedTotal.toFixed(2)}.\n` +
          'Finalize a venda cobrando o valor restante.'
      );
      return;
    }
    if (cart.length === 0) return;
    const confirmed = window.confirm('Cancelar a venda atual e limpar o carrinho?');
    if (!confirmed) return;
    clearCurrentSale('Venda cancelada antes do pagamento.');
    playFeedbackTone('error');
  }, [cart.length, clearCurrentSale, playFeedbackTone]);

  useEffect(() => {
    focusTicketCodeInput();
  }, [focusTicketCodeInput, cart.length, selectedCategory, paymentMethod]);

  const previousCartLengthRef = useRef(0);
  useEffect(() => {
    const previousLength = previousCartLengthRef.current;
    const cartJustEmptied = previousLength > 0 && cart.length === 0;

    if (cart.length === 0 && selectedTicketId) {
      setSelectedTicketId(null);
    }

    if (cartJustEmptied) {
      setPendingBuyerConfirmation(null);
      setShowBuyerConfirmModal(false);
      setShowPaymentModal(false);
      setPendingOrderId('');
      setPaymentModalAmount(0);
      setActivePaymentPart(null);
      setPartialApprovedParts([]);
      setLockedRemainingMethod(null);
      pendingPaymentPartsRef.current = [];
      completedPaymentPartsRef.current = [];
      publishBridgeEvent({ type: 'CLEAR_CONFIRMATION' });
      clearPixMirror();
      setTicketCodeFeedback('Venda cancelada.');
    }

    previousCartLengthRef.current = cart.length;
  }, [cart.length, selectedTicketId, publishBridgeEvent, clearPixMirror]);

  useEffect(() => {
    if (!splitPaymentEnabled) return;
    if (!enabledPaymentMethodOptions.includes(splitPrimaryMethod)) {
      setSplitPrimaryMethod((enabledPaymentMethodOptions[0] || 'DINHEIRO') as PdvPaymentMethod);
    }
    if (!enabledPaymentMethodOptions.includes(splitSecondaryMethod)) {
      setSplitSecondaryMethod((enabledPaymentMethodOptions[1] || enabledPaymentMethodOptions[0] || 'PIX') as PdvPaymentMethod);
    }
  }, [splitPaymentEnabled, enabledPaymentMethodOptions, splitPrimaryMethod, splitSecondaryMethod]);

  useEffect(() => {
    if (splitPaymentEnabled) return;
    if (paymentMethod !== 'DINHEIRO' && cashReceivedAmount) {
      setCashReceivedAmount('');
    }
  }, [splitPaymentEnabled, paymentMethod, cashReceivedAmount]);

  useEffect(() => {
    if (isCashier && activeView === 'operacao') {
      setActiveView('venda');
    }
  }, [isCashier, activeView]);

  useEffect(() => {
    if (isCashier && !operatorCompactMode) {
      setOperatorCompactMode(true);
    }
  }, [isCashier, operatorCompactMode]);

  useHotkeys('f1', () => filteredTickets && filteredTickets[0] && addToCart(filteredTickets[0]), { preventDefault: true, enabled: !!filteredTickets && !!filteredTickets[0] && !checkoutInFlightRef.current && !paymentFinalizeInFlightRef.current }, [addToCart, filteredTickets]);
  useHotkeys('f2', () => filteredTickets && filteredTickets[1] && addToCart(filteredTickets[1]), { preventDefault: true, enabled: !!filteredTickets && !!filteredTickets[1] && !checkoutInFlightRef.current && !paymentFinalizeInFlightRef.current }, [addToCart, filteredTickets]);
  useHotkeys('f3', () => filteredTickets && filteredTickets[2] && addToCart(filteredTickets[2]), { preventDefault: true, enabled: !!filteredTickets && !!filteredTickets[2] && !checkoutInFlightRef.current && !paymentFinalizeInFlightRef.current }, [addToCart, filteredTickets]);
  useHotkeys('f4', () => filteredTickets && filteredTickets[3] && addToCart(filteredTickets[3]), { preventDefault: true, enabled: !!filteredTickets && !!filteredTickets[3] && !checkoutInFlightRef.current && !paymentFinalizeInFlightRef.current }, [addToCart, filteredTickets]);
  useHotkeys(
    'alt+1,ctrl+1,f9',
    () => setPaymentMethod('PIX'),
    { preventDefault: true, enabled: canChangePaymentByShortcut && canUsePix, enableOnFormTags: true },
    [canChangePaymentByShortcut, canUsePix]
  );
  useHotkeys(
    'alt+2,ctrl+2,f10',
    () => setPaymentMethod('DINHEIRO'),
    { preventDefault: true, enabled: canChangePaymentByShortcut && canUseCash, enableOnFormTags: true },
    [canChangePaymentByShortcut, canUseCash]
  );
  useHotkeys(
    'alt+3,ctrl+3,f11',
    () => setPaymentMethod('CREDITO'),
    { preventDefault: true, enabled: canChangePaymentByShortcut && canUseCredit, enableOnFormTags: true },
    [canChangePaymentByShortcut, canUseCredit]
  );
  useHotkeys(
    'alt+4,ctrl+4,f12',
    () => setPaymentMethod('DEBITO'),
    { preventDefault: true, enabled: canChangePaymentByShortcut && canUseDebit, enableOnFormTags: true },
    [canChangePaymentByShortcut, canUseDebit]
  );
  useHotkeys(
    'f8,ctrl+enter',
    handleCheckout,
    {
      preventDefault: true,
      enableOnFormTags: true,
      enabled:
        cart.length > 0 &&
        !finalizeDisabled &&
        !createOrderMutation.isPending &&
        !checkoutInFlightRef.current &&
        !paymentFinalizeInFlightRef.current &&
        !showPaymentModal &&
        caixaAberto &&
        canSell &&
        hasEnabledPdvPaymentMethod,
    },
    [handleCheckout, cart.length, finalizeDisabled, createOrderMutation.isPending, caixaAberto, canSell, showPaymentModal, hasEnabledPdvPaymentMethod]
  );
  useHotkeys(
    'esc',
    () => {
      if (showPaymentModal || cart.length === 0) return;
      const targetTicketId = selectedTicketId || cart[cart.length - 1]?.id;
      if (!targetTicketId) return;
      removeFromCart(targetTicketId);
      setTicketCodeFeedback('Item removido da venda.');
      playFeedbackTone('error');
      focusTicketCodeInput();
    },
    {
      preventDefault: true,
      enableOnFormTags: true,
      enabled:
        activeView === 'venda' &&
        cart.length > 0 &&
        !createOrderMutation.isPending &&
        !checkoutInFlightRef.current &&
        !paymentFinalizeInFlightRef.current,
    },
    [activeView, cart, selectedTicketId, createOrderMutation.isPending, showPaymentModal, removeFromCart, playFeedbackTone, focusTicketCodeInput]
  );
  useHotkeys(
    'ctrl+backspace',
    () => {
      if (showPaymentModal || cart.length === 0) return;
      clearCurrentSale('Venda limpa por atalho.');
      playFeedbackTone('error');
    },
    {
      preventDefault: true,
      enableOnFormTags: true,
      enabled:
        activeView === 'venda' &&
        cart.length > 0 &&
        !createOrderMutation.isPending &&
        !checkoutInFlightRef.current &&
        !paymentFinalizeInFlightRef.current,
    },
    [activeView, cart.length, createOrderMutation.isPending, showPaymentModal, clearCurrentSale, playFeedbackTone]
  );

  return (
    <div className="min-h-screen bg-slate-50 p-3 md:p-4 space-y-3">
      {sessionExpired && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-2 text-sm font-semibold text-amber-800">
          Sessão expirada. Faça login novamente.
        </div>
      )}
      {criticalNotice && (
        <div
          className={`rounded-lg border px-4 py-2 text-sm font-semibold transition-all ${
            criticalHot
              ? 'border-red-400 bg-red-50 text-red-900 animate-pulse'
              : 'border-red-300 bg-red-50 text-red-800'
          }`}
        >
          {`Alerta crítico PDV: ${criticalNotice}`}
        </div>
      )}

      <section className="max-w-7xl mx-auto">
        <div className="mb-1">
          <h1 className="text-base font-bold tracking-wide text-slate-800">PDV Bilheteria</h1>
          {!effectiveCompactMode && <p className="text-[11px] text-slate-500">Operação rápida de caixa</p>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {[
            { id: 'venda', label: 'Operação de Venda' },
            { id: 'catalogo', label: 'Catálogo' },
            { id: 'operacao', label: 'Monitor Operacional' },
          ]
            .filter((view) => !(isCashier && view.id === 'operacao'))
            .map((view) => (
            <button
              key={view.id}
              onClick={() => setActiveView(view.id as PdvView)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all ${
                activeView === view.id
                  ? 'bg-slate-800 text-white border-slate-800'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
              }`}
            >
              {view.label}
            </button>
          ))}
          {canReprint && (
            <button
              onClick={() => setShowUltimasVendas(true)}
              className="ml-auto px-3 py-1.5 rounded-lg text-xs font-semibold border bg-slate-800 text-white border-slate-800 hover:bg-slate-700"
            >
              Últimas Vendas
            </button>
          )}
          {!isCashier && (
            <button
              type="button"
              onClick={() => setOperatorCompactMode((v) => !v)}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold border bg-white text-slate-700 border-slate-300 hover:bg-slate-50"
              title="Alternar visual compacto para operador"
            >
              {operatorCompactMode ? 'Modo compacto: ON' : 'Modo compacto: OFF'}
            </button>
          )}
          {vendasPausadas && (
            <span className="text-xs px-2 py-1 rounded border border-red-300 bg-red-100 text-red-800 font-semibold">
              Vendas pausadas
            </span>
          )}
          {!caixaAberto && (
            <span className="text-xs px-2 py-1 rounded border border-amber-300 bg-amber-100 text-amber-800 font-semibold">
              Caixa fechado
            </span>
          )}
        </div>
      </section>

      {activeView === 'venda' && (
      <main className="max-w-7xl mx-auto">
        <div className="max-w-7xl mx-auto grid grid-cols-1 xl:grid-cols-3 gap-3">
          <div className={`${card} !p-3 xl:col-span-2`}>
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900">Venda rápida por código</h2>
            </div>
            <div className="mb-3 rounded-lg border border-slate-200 bg-slate-50 p-2.5">
              <div className="grid grid-cols-1 gap-2 md:grid-cols-[1fr_auto]">
                <input
                  ref={ticketCodeInputRef}
                  type="text"
                  value={ticketCodeInput}
                  onChange={(e) => {
                    setTicketCodeInput(e.target.value);
                    if (ticketCodeFeedback) setTicketCodeFeedback(null);
                  }}
                  onBlur={() => {
                    window.setTimeout(() => {
                      const active = document.activeElement as HTMLElement | null;
                      if (!active || active === document.body) {
                        focusTicketCodeInput();
                      }
                    }, 60);
                  }}
                  onKeyDown={(e) => {
                    if (e.key !== 'Enter') return;
                    e.preventDefault();
                    if (ticketCodeInput.trim()) {
                      addByTicketCode();
                      return;
                    }
                    if (!finalizeDisabled) handleCheckout();
                  }}
                  placeholder="Digite o código do ingresso e pressione Enter"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-blue-500"
                />
                <button
                  type="button"
                  onClick={addByTicketCode}
                  className="rounded-lg border border-blue-300 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-800 hover:bg-blue-100"
                >
                  Adicionar por código
                </button>
              </div>
              <p className="mt-1.5 text-xs text-slate-600">
                Enter com código: adiciona ingresso. Enter com campo vazio: finaliza venda.
              </p>
              {ticketCodeFeedback && (
                <p className="mt-1 text-xs font-semibold text-slate-800">{ticketCodeFeedback}</p>
              )}
            </div>
            <div className="mb-2 grid grid-cols-1 gap-2 lg:grid-cols-3">
              {cart.length > 0 && !effectiveCompactMode && (
              <div className="rounded-xl border border-slate-200 bg-white p-2.5">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Selecionado</p>
                {!selectedTicket ? (
                  <p className="mt-2 text-sm text-slate-500">Digite o código para selecionar.</p>
                ) : (
                  <div className="mt-1.5 flex items-start gap-2">
                    <div className="h-14 w-20 overflow-hidden rounded border border-slate-200 bg-slate-50">
                      {selectedTicket.imageUrl ? (
                        <img
                          src={selectedTicket.imageUrl}
                          alt={selectedTicket.name}
                          className={`h-full w-full ${selectedTicket.imageFit === 'COVER' ? 'object-cover' : 'object-contain'}`}
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-[10px] font-semibold text-slate-400">
                          Sem imagem
                        </div>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold text-slate-900">{selectedTicket.name}</p>
                      <p className="mt-0.5 text-xs font-semibold text-slate-700">
                        {selectedTicket.code || '-'} | R$ {selectedTicket.price.toFixed(2)}
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-600">
                        Categoria: {(selectedTicket.category || 'Sem categoria').trim() || 'Sem categoria'}
                      </p>
                      <div className="mt-1.5 flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => removeFromCart(selectedTicket.id)}
                          className="rounded border border-rose-300 bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700"
                          disabled={createOrderMutation.isPending || vendasPausadas}
                        >
                          -1
                        </button>
                        <button
                          type="button"
                          onClick={() => addToCart(selectedTicket)}
                          className="rounded border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700"
                          disabled={createOrderMutation.isPending || vendasPausadas || !caixaAberto || !canSell}
                        >
                          +1
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
              )}

              <div className={`rounded-xl border border-slate-200 bg-white p-2.5 ${cart.length > 0 && !effectiveCompactMode ? 'lg:col-span-2' : 'lg:col-span-3'}`}>
                <div className="mb-2 flex items-center justify-between">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Ingressos adicionados</p>
                  <span className="text-xs font-semibold text-slate-600">{cart.length} item(ns)</span>
                </div>
                {cart.length === 0 ? (
                  <p className="text-sm text-slate-500">Carrinho vazio.</p>
                ) : (
                  <div className="max-h-52 space-y-1.5 overflow-y-auto pr-1">
                    {cart.map((item) => (
                      <div key={item.id} className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5">
                        <div className="min-w-0 pr-2">
                          <div className="flex items-start gap-2">
                            <div className="h-12 w-16 shrink-0 overflow-hidden rounded border border-slate-200 bg-white">
                              {item.imageUrl ? (
                                <img
                                  src={item.imageUrl}
                                  alt={item.name}
                                  className={`h-full w-full ${item.imageFit === 'COVER' ? 'object-cover' : 'object-contain'}`}
                                />
                              ) : (
                                <div className="flex h-full w-full items-center justify-center text-[9px] font-semibold text-slate-400">
                                  Sem img
                                </div>
                              )}
                            </div>
                            <div className="min-w-0">
                              <p className="truncate text-sm font-semibold text-slate-900">{item.name}</p>
                              <p className="text-[11px] text-slate-600">
                                Cod: {item.code || '-'} | Cat: {(item.category || 'Sem categoria').trim() || 'Sem categoria'}
                              </p>
                              <p className="text-[11px] text-slate-600">
                                R$ {item.price.toFixed(2)} | Subtotal R$ {(item.price * item.quantity).toFixed(2)}
                              </p>
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => removeFromCart(item.id)}
                            className="rounded border border-rose-300 bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700"
                            disabled={createOrderMutation.isPending || vendasPausadas}
                          >
                            -
                          </button>
                          <span className="w-8 text-center text-xs font-bold text-slate-900">{item.quantity}x</span>
                          <button
                            type="button"
                            onClick={() => addToCart(item)}
                            className="rounded border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700"
                            disabled={createOrderMutation.isPending || vendasPausadas || !caixaAberto || !canSell}
                          >
                            +
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
            {vendasPausadas && (
              <div className="mb-4 p-4 rounded-lg border border-red-300 bg-red-50 text-red-800 text-sm">
                <p className="font-semibold">Vendas temporariamente pausadas.</p>
                <p className="mt-1">
                  Contate o gerente ou acesse o Dashboard para retomar as vendas.
                </p>
              </div>
            )}
            {!caixaAberto && (
              <div className="mb-4 p-4 rounded-lg border border-amber-300 bg-amber-50 text-amber-800 text-sm">
                <p className="font-semibold">Caixa fechado.</p>
                <p className="mt-1">Abra o caixa para habilitar a bilheteria.</p>
                <button
                  onClick={() => (window.location.href = '/fechamento-caixa')}
                  className="mt-3 px-3 py-2 rounded border border-amber-400 bg-white hover:bg-amber-100 font-semibold"
                >
                  Ir para abertura de caixa
                </button>
              </div>
            )}
          </div>

          <aside className={`${card} !p-3 xl:sticky xl:top-3 self-start`}>
            <div className="rounded-xl border border-slate-200 bg-white p-2">
              <div className="mb-2 grid grid-cols-2 gap-2 md:grid-cols-4">
                <div className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5">
                  <p className="text-[11px] uppercase tracking-wide text-slate-500">Itens</p>
                  <p className="text-sm font-bold text-slate-900">{cart.length}</p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5">
                  <p className="text-[11px] uppercase tracking-wide text-slate-500">Entradas</p>
                  <p className="text-sm font-bold text-slate-900">{totalEntradas}</p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 md:col-span-2">
                  <div className="flex items-center justify-between">
                    <p className="text-[11px] uppercase tracking-wide text-slate-500">Total</p>
                    <p className="text-2xl font-bold text-slate-900">R$ {total.toFixed(2)}</p>
                  </div>
                </div>
              </div>
              <div className="mt-2">
                <label className={label}>Forma de Pagamento</label>
                <div className="relative group">
                  <select
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value)}
                    className={input}
                    disabled={paymentSelectDisabled}
                  >
                    {canUsePix && <option value="PIX">PIX</option>}
                    {canUseCash && <option value="DINHEIRO">DINHEIRO</option>}
                    {canUseCredit && <option value="CREDITO">CREDITO</option>}
                    {canUseDebit && <option value="DEBITO">DEBITO</option>}
                  </select>
                  {paymentSelectDisabled && paymentSelectDisabledReason && (
                    <span className="pointer-events-none absolute -top-8 left-0 z-10 whitespace-nowrap rounded-md bg-slate-900 px-2 py-1 text-[11px] font-semibold text-white opacity-0 transition-opacity group-hover:opacity-100">
                      {paymentSelectDisabledReason}
                    </span>
                  )}
                </div>
              </div>
              {!splitPaymentEnabled && paymentMethod === 'DINHEIRO' && (
                <div className="mt-2 rounded-lg border border-emerald-200 bg-emerald-50 p-2">
                  <label className="mb-1 block text-[11px] font-semibold text-emerald-800">Valor recebido (dinheiro)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    className="w-full rounded-lg border border-emerald-300 px-2 py-1.5 text-sm"
                    value={cashReceivedAmount}
                    onChange={(e) => setCashReceivedAmount(e.target.value)}
                    placeholder="0,00"
                  />
                  <div className="mt-2 rounded-lg border border-emerald-400 bg-emerald-100 px-2 py-1.5">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-800">Troco</p>
                    <p className="text-lg font-black leading-tight text-emerald-900">R$ {Math.max(cashChange, 0).toFixed(2)}</p>
                  </div>
                </div>
              )}

              {enabledPaymentMethodOptions.length >= 2 && (
                <div className="mt-2 rounded-lg border border-slate-200 bg-slate-50 p-2">
                  <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                    <input
                      type="checkbox"
                      checked={splitPaymentEnabled}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setSplitPaymentEnabled(checked);
                        if (!checked) {
                          setSplitPrimaryAmount('');
                          setCashReceivedAmount('');
                        } else {
                          setSplitPrimaryMethod(paymentMethod as PdvPaymentMethod);
                          setSplitSecondaryMethod((enabledPaymentMethodOptions.find((method) => method !== paymentMethod) || enabledPaymentMethodOptions[0]) as PdvPaymentMethod);
                        }
                      }}
                      disabled={paymentSelectDisabled}
                    />
                    Usar 2 formas de pagamento
                  </label>
                  {splitPaymentEnabled && (
                    <div className="mt-2 grid grid-cols-1 gap-2">
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="mb-1 block text-[11px] font-semibold text-slate-700">Forma 1</label>
                          <select
                            value={splitPrimaryMethod}
                            onChange={(e) => setSplitPrimaryMethod(e.target.value as PdvPaymentMethod)}
                            className="w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                          >
                            {enabledPaymentMethodOptions.map((method) => (
                              <option key={`split-primary-${method}`} value={method}>
                                {paymentMethodLabel(method)}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="mb-1 block text-[11px] font-semibold text-slate-700">Forma 2</label>
                          <select
                            value={splitSecondaryMethod}
                            onChange={(e) => setSplitSecondaryMethod(e.target.value as PdvPaymentMethod)}
                            className="w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                          >
                            {enabledPaymentMethodOptions.map((method) => (
                              <option key={`split-secondary-${method}`} value={method}>
                                {paymentMethodLabel(method)}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-semibold text-slate-700">Valor da forma 1</label>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          className="w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                          value={splitPrimaryAmount}
                          onChange={(e) => setSplitPrimaryAmount(e.target.value)}
                          placeholder="0,00"
                        />
                      </div>
                      <p className="text-[11px] text-slate-600">
                        Restante na forma 2 ({paymentMethodLabel(splitSecondaryMethod)}): <strong>R$ {Number.isFinite(splitSecondaryAmount) ? splitSecondaryAmount.toFixed(2) : '0.00'}</strong>
                      </p>
                      <p className="text-[11px] text-slate-500">
                        Exemplos: PIX + CARTÃO, CRÉDITO + DÉBITO, ou dois CARTÕES.
                      </p>
                    </div>
                  )}
                </div>
              )}

              {partialApprovedParts.length > 0 && (
                <div className="mt-2 rounded-lg border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900">
                  <p className="font-bold">Pagamento parcial aprovado</p>
                  <p>J? recebido: R$ {partialApprovedAmount.toFixed(2)}</p>
                  <p>Restante para concluir: R$ {Math.max(partialRemainingAmount, 0).toFixed(2)}</p>
                  <div className="mt-2 rounded-lg border border-amber-200 bg-white/70 px-2 py-1.5">
                    <p className="text-[11px] font-semibold text-amber-900">Forma do restante</p>
                    <p className="text-sm font-bold text-slate-900">{paymentMethodLabel(remainingMethodForResume)}</p>
                  </div>
                  <button
                    type="button"
                    onClick={handleCheckout}
                    disabled={partialRemainingAmount <= 0 || finalizeDisabled}
                    className="mt-2 w-full rounded-lg border border-amber-500 bg-amber-500 px-3 py-2 text-sm font-bold text-white transition hover:bg-amber-600 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    Cobrar restante em {paymentMethodLabel(remainingMethodForResume)}
                  </button>
                </div>
              )}

              <div className="relative mt-2">
                <button
                  onClick={handleCheckout}
                  disabled={finalizeDisabled}
                  className="w-full bg-emerald-600 text-white font-semibold py-1.5 text-sm rounded-lg hover:bg-emerald-700 transition-colors duration-200 disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  {createOrderMutation.isPending ? 'Processando...' : !caixaAberto ? 'Caixa fechado' : vendasPausadas ? 'Vendas pausadas' : 'Finalizar venda'}
                </button>
                {finalizeDisabled && finalizeDisabledReason && (
                  <span className="pointer-events-none absolute -top-8 left-1/2 -translate-x-1/2 z-10 whitespace-nowrap rounded-md bg-slate-900 px-2 py-1 text-[11px] font-semibold text-white opacity-0 transition-opacity group-hover:opacity-100">
                    {finalizeDisabledReason}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => openDedicatedCustomerScreen()}
                className="mt-2 w-full rounded-lg border border-cyan-300 bg-cyan-50 py-1.5 text-sm font-semibold text-cyan-800 transition hover:bg-cyan-100"
              >
                {customerScreenOnline ? 'Reabrir tela do comprador' : 'Abrir tela do comprador'}
              </button>
              <label className="mt-2 flex cursor-pointer items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                <span className="text-xs font-semibold text-slate-700">Modo 2 telas automático</span>
                <input
                  type="checkbox"
                  checked={autoCustomerScreenMode}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setAutoCustomerScreenMode(checked);
                    if (checked) {
                      openDedicatedCustomerScreen();
                    }
                  }}
                />
              </label>
              <p className={`mt-1 text-center text-[11px] font-semibold ${customerScreenOnline ? 'text-emerald-600' : 'text-slate-500'}`}>
                Tela cliente: {customerScreenOnline ? 'online' : 'offline'}
              </p>
              <button
                type="button"
                onClick={handleCancelSaleBeforePayment}
                disabled={cart.length === 0 || createOrderMutation.isPending || checkoutInFlightRef.current || paymentFinalizeInFlightRef.current}
                className="mt-2 w-full rounded-lg border border-rose-300 bg-rose-50 py-1.5 text-sm font-semibold text-rose-700 transition hover:bg-rose-100 disabled:cursor-not-allowed disabled:opacity-60"
              >
                Cancelar venda
              </button>
              {vendasPausadas && (
                <p className="text-red-600 text-sm mt-2 text-center font-semibold">
                  As vendas est?o pausadas. Acesse o Dashboard para retomar.
                </p>
              )}
              {createOrderMutation.isError && !vendasPausadas && (
                <p className="text-red-500 text-sm mt-2">
                  Falha ao conectar. Tentando novamente... ({createOrderMutation.failureCount})
                </p>
              )}
            </div>
          </aside>
        </div>
      </main>
      )}

      {activeView === 'catalogo' && (
      <main className="max-w-7xl mx-auto">
        <section className={card}>
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-lg font-semibold text-slate-900">Catálogo de ingressos</h2>
            <div className="flex items-center gap-2">
              <select
                className="border border-slate-300 rounded-lg px-2 py-1 text-xs font-semibold text-slate-700 bg-white"
                value={selectedCategory}
                onChange={(e) => setSelectedCategory(e.target.value)}
              >
                {ticketCategories.map((category) => (
                  <option key={category} value={category}>
                    {category === 'TODAS' ? 'Todas as categorias' : category}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => setActiveView('venda')}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Voltar para venda
              </button>
            </div>
          </div>

          <div className="mb-4 grid grid-cols-2 gap-2 md:grid-cols-3">
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
              <p className="text-[11px] uppercase tracking-wide text-slate-500">Itens visíveis</p>
              <p className="text-base font-bold text-slate-900">{filteredTickets?.length || 0}</p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
              <p className="text-[11px] uppercase tracking-wide text-slate-500">Baixo estoque</p>
              <p className="text-base font-bold text-amber-700">{lowStockCount}</p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
              <p className="text-[11px] uppercase tracking-wide text-slate-500">Categoria ativa</p>
              <p className="text-sm font-bold text-slate-900">
                {selectedCategory === 'TODAS' ? 'Todas' : selectedCategory}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {isLoadingTickets && <p className="text-center text-slate-500">Carregando ingressos...</p>}
            {ticketsError && <p className="text-red-500 text-center">Erro ao carregar ingressos: {ticketsError.message}</p>}
            {filteredTickets?.map((ticket, index) => {
              const currentInCart = cart.find((item) => item.id === ticket.id)?.quantity || 0;
              const maxPerOrder = ticket.maxPerOrder || Number.MAX_SAFE_INTEGER;
              const reachedMax = currentInCart >= maxPerOrder;
              const hasBatchPrice =
                typeof ticket.basePrice === 'number' &&
                ticket.basePrice > 0 &&
                ticket.basePrice !== ticket.price &&
                !!ticket.activeBatchName;

              return (
                <div key={ticket.id} className="relative group">
                  <button
                    onClick={() => {
                      addToCart(ticket);
                      setActiveView('venda');
                    }}
                    className="w-full rounded-xl border border-slate-200 bg-white p-4 text-left hover:border-blue-300 hover:bg-blue-50 transition-colors flex flex-col gap-2 disabled:opacity-60 disabled:cursor-not-allowed shadow-sm"
                    disabled={createOrderMutation.isPending || vendasPausadas || reachedMax || !caixaAberto || !canSell}
                  >
                    <div className="h-20 w-full overflow-hidden rounded-lg border border-slate-200 bg-slate-50">
                      {ticket.imageUrl ? (
                        <img
                          src={ticket.imageUrl}
                          alt={ticket.name}
                          className={`h-full w-full ${ticket.imageFit === 'COVER' ? 'object-cover' : 'object-contain'}`}
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-xs font-semibold text-slate-400">
                          Sem imagem
                        </div>
                      )}
                    </div>
                    <div className="flex justify-between items-center w-full">
                      <span className="font-semibold text-slate-900">{ticket.name} - R$ {ticket.price.toFixed(2)}</span>
                      <span className="text-xs bg-slate-800 text-white font-bold px-2 py-1 rounded">F{index + 1}</span>
                    </div>
                    {ticket.code && (
                      <span className="text-xs bg-indigo-100 text-indigo-800 px-2 py-1 rounded self-start font-semibold">
                        Código: {ticket.code}
                      </span>
                    )}
                    <span className="text-xs bg-slate-100 text-slate-700 px-2 py-1 rounded self-start font-semibold">
                      {(ticket.category || 'Sem categoria').trim() || 'Sem categoria'}
                    </span>
                    {hasBatchPrice && (
                      <span className="text-xs bg-amber-100 text-amber-900 px-2 py-1 rounded self-start font-semibold">
                        Lote ativo: {ticket.activeBatchName} (de R$ {Number(ticket.basePrice).toFixed(2)})
                      </span>
                    )}
                    {ticket.maxPerOrder && ticket.maxPerOrder < 9999 && (
                      <span className="text-xs bg-blue-100 text-blue-800 px-2 py-1 rounded self-start font-semibold">
                        Limite por pedido: {ticket.maxPerOrder}
                      </span>
                    )}
                  </button>
                  {reachedMax && (
                    <span className="pointer-events-none absolute -top-8 left-0 z-10 whitespace-nowrap rounded-md bg-slate-900 px-2 py-1 text-[11px] font-semibold text-white opacity-0 transition-opacity group-hover:opacity-100">
                      Limite máximo por pedido: {maxPerOrder}
                    </span>
                  )}
                </div>
              );
            })}
            {!isLoadingTickets && !ticketsError && filteredTickets?.length === 0 && (
              <p className="col-span-2 text-center text-slate-500">Nenhum ingresso disponível para a categoria selecionada.</p>
            )}
          </div>
        </section>
      </main>
      )}

      {activeView === 'operacao' && (
      <main className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-3 gap-6">
        <section className={`${card} lg:col-span-2 space-y-4`}>
          <h2 className="text-lg font-semibold text-slate-900">Status do PDV</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <p className="text-xs uppercase tracking-wide text-slate-500">Caixa</p>
              <p className={`font-bold ${caixaAberto ? 'text-emerald-700' : 'text-amber-700'}`}>
                {caixaAberto ? 'Aberto' : 'Fechado'}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <p className="text-xs uppercase tracking-wide text-slate-500">Vendas</p>
              <p className={`font-bold ${vendasPausadas ? 'text-rose-700' : 'text-emerald-700'}`}>
                {vendasPausadas ? 'Pausadas' : 'Ativas'}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <p className="text-xs uppercase tracking-wide text-slate-500">Sessão</p>
              <p className={`font-bold ${sessionExpired ? 'text-rose-700' : 'text-blue-700'}`}>
                {sessionExpired ? 'Expirada' : 'Válida'}
              </p>
            </div>
          </div>
          <div className="rounded-lg border border-blue-200 bg-blue-50 p-4 text-sm text-blue-900">
            <p className="font-semibold">Atalhos operacionais</p>
            <p className="mt-1">F1 a F4 adicionam ingressos do catálogo.</p>
            <p>F8 finaliza a venda quando o caixa estiver aberto.</p>
          </div>
        </section>

        <aside className={`${card} space-y-3`}>
          <h2 className="text-lg font-semibold text-slate-900">Ações Rápidas</h2>
          <button
            onClick={() => setActiveView('venda')}
            className="w-full px-4 py-2 rounded-lg border border-blue-300 bg-blue-50 text-blue-800 font-semibold hover:bg-blue-100"
          >
            Voltar para venda
          </button>
          <button
            onClick={() => (window.location.href = '/fechamento-caixa')}
            className="w-full px-4 py-2 rounded-lg border border-amber-300 bg-amber-50 text-amber-800 font-semibold hover:bg-amber-100"
          >
            Abrir/Fechar caixa
          </button>
          <button
            onClick={() => setShowUltimasVendas(true)}
            className="w-full px-4 py-2 rounded-lg border border-slate-300 bg-slate-50 text-slate-800 font-semibold hover:bg-slate-100"
          >
            Ver últimas vendas
          </button>
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm">
            <p className="text-slate-600">Ingressos ativos no catálogo</p>
            <p className="font-bold text-slate-900">{availableTickets?.length || 0}</p>
          </div>
        </aside>
      </main>
      )}

      {printData && (
        <PrintModal
          ref={printModalRef}
          tickets={printData.tickets}
          orderId={printData.orderId}
          separateJobs={pdvTicketSeparateJobs}
          onAfterPrint={() => {
            setPrintData(null);
            if (pendingCustomerSuccessSnapshot) {
              if (!customerSuccessPublishedBeforePrintRef.current) {
                markPrintPerf('customerSuccessPublished');
                publishCustomerSuccess(pendingCustomerSuccessSnapshot);
              } else {
                markPrintPerf('customerSuccessAlreadyPublished');
              }
              scheduleCustomerSuccessReset();
              setPendingCustomerSuccessSnapshot(null);
              customerSuccessPublishedBeforePrintRef.current = false;
            }
            if (pendingReceiptPrint?.text) {
              printReceiptCopies(pendingReceiptPrint.title, pendingReceiptPrint.text, pendingReceiptPrint.copies, {
                receiptType: pendingReceiptPrint.receiptType,
                allowSingleElectronicCopy: pdvAllowSingleElectronicCopy,
                chunkTitles: pendingReceiptPrint.chunkTitles,
              });
              if (pendingCashReceiptPrint?.text) {
                const cashReceiptJob = pendingCashReceiptPrint;
                let cashReceiptPrinted = false;
                const printCashAfterFocus = () => {
                  if (cashReceiptPrinted) return;
                  cashReceiptPrinted = true;
                  printReceiptCopies(
                    cashReceiptJob.title,
                    cashReceiptJob.text,
                    cashReceiptJob.copies,
                    {
                      receiptType: 'CASH',
                      allowSingleElectronicCopy: true,
                    }
                  );
                };
                // Evita perder o segundo comprovante quando o timer dispara enquanto
                // o dialogo de impressao do primeiro ainda esta aberto.
                window.addEventListener('focus', printCashAfterFocus, { once: true });
                // Fallback: alguns navegadores/driver nao disparam "focus" ao fechar o print dialog.
                // Nesse caso, dispara automaticamente apos pequeno atraso.
                window.setTimeout(printCashAfterFocus, 1200);
                setPendingCashReceiptPrint(null);
              }
              setPendingReceiptPrint(null);
            } else if (pendingCashReceiptPrint?.text) {
              printReceiptCopies(
                pendingCashReceiptPrint.title,
                pendingCashReceiptPrint.text,
                pendingCashReceiptPrint.copies,
                {
                  receiptType: 'CASH',
                  allowSingleElectronicCopy: true,
                }
              );
              setPendingCashReceiptPrint(null);
            }
            focusTicketCodeInputForNextSale();
          }}
        />
      )}

      {showUltimasVendas && (
        <UltimasVendas onClose={() => setShowUltimasVendas(false)} />
      )}

      {pendingBuyerConfirmation && (
        <div className="fixed inset-0 z-[69] flex items-center justify-center bg-slate-950/50 p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-slate-500">Tela do comprador</p>
            <h3 className="mt-1 text-lg font-bold text-slate-900">Aguardando confirmação no touch</h3>
            <p className="mt-2 text-sm text-slate-600">
              O pedido foi enviado para a tela do cliente. Aguarde o comprador confirmar para prosseguir com o pagamento.
            </p>
            <p className={`mt-1 text-xs font-semibold ${customerScreenOnline ? 'text-emerald-600' : 'text-rose-600'}`}>
              Status da tela: {customerScreenOnline ? 'Online' : 'Offline'}
            </p>
            <div className="mt-4 flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setPendingBuyerConfirmation(null);
                  publishBridgeEvent({ type: 'CLEAR_CONFIRMATION' });
                }}
                className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  openDedicatedCustomerScreen();
                  if (pendingBuyerConfirmation) {
                    publishBridgeEvent({ type: 'REQUEST_CONFIRMATION', snapshot: pendingBuyerConfirmation });
                  }
                }}
                className="flex-1 rounded-lg border border-cyan-300 bg-cyan-50 px-3 py-2 text-sm font-semibold text-cyan-700 hover:bg-cyan-100"
              >
                Abrir tela cliente
              </button>
              <button
                type="button"
                onClick={() => setShowBuyerConfirmModal(true)}
                className="flex-1 rounded-lg border border-blue-300 bg-blue-50 px-3 py-2 text-sm font-semibold text-blue-700 hover:bg-blue-100"
              >
                Confirmar no caixa
              </button>
            </div>
          </div>
        </div>
      )}

      {showBuyerConfirmModal && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-xl rounded-2xl border border-slate-200 bg-white shadow-2xl">
            <div className="border-b border-slate-200 px-5 py-4">
              <p className="text-xs font-semibold uppercase tracking-[0.22em] text-slate-500">Confirmação do comprador</p>
              <h3 className="mt-1 text-xl font-bold text-slate-900">Revise o pedido antes de concluir</h3>
            </div>
            <div className="space-y-4 px-5 py-4">
              <div className="max-h-44 space-y-2 overflow-auto pr-1">
                {cart.map((item) => (
                  <div key={item.id} className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                    <div className="flex items-center justify-between gap-3">
                      <p className="text-sm font-semibold text-slate-900">{item.name}</p>
                      <p className="text-sm font-bold text-slate-900">x{item.quantity}</p>
                    </div>
                    <p className="text-xs text-slate-600">
                      {item.quantity} x R$ {item.price.toFixed(2)} = R$ {(item.quantity * item.price).toFixed(2)}
                    </p>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700 sm:grid-cols-2">
                <p className="font-semibold">{hasPartialApproved ? 'Valor restante' : 'Valor total'}</p>
                <p className="text-right text-base font-bold text-slate-900">R$ {(hasPartialApproved ? Math.max(partialRemainingAmount, 0) : total).toFixed(2)}</p>
                <p className="font-semibold">Forma de pagamento</p>
                <p className="text-right font-semibold text-slate-900">{buyerConfirmPaymentLabel}</p>
                {hasPartialApproved ? (
                  <>
                    <p className="font-semibold">Já aprovado</p>
                    <p className="text-right text-xs font-semibold text-emerald-700">R$ {partialApprovedAmount.toFixed(2)}</p>
                  </>
                ) : splitPaymentEnabled && (
                  <>
                    <p className="font-semibold">Pagamento dividido</p>
                    <p className="text-right text-xs font-semibold text-slate-900">
                      {splitPrimaryLabel} R$ {Number.isFinite(splitPrimaryAmountNumber) ? splitPrimaryAmountNumber.toFixed(2) : '0.00'} + {splitSecondaryLabel} R$ {Number.isFinite(splitSecondaryAmount) ? splitSecondaryAmount.toFixed(2) : '0.00'}
                    </p>
                  </>
                )}
              </div>
            </div>
            <div className="flex flex-col-reverse gap-2 border-t border-slate-200 px-5 py-4 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => setShowBuyerConfirmModal(false)}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                Voltar
              </button>
              <button
                type="button"
                onClick={async () => {
                  const allowed = await requestAdminConfirmation();
                  if (!allowed) return;
                  setPendingBuyerConfirmation(null);
                  publishBridgeEvent({ type: 'CLEAR_CONFIRMATION' });
                  setShowBuyerConfirmModal(false);
                  executeCheckoutFlow();
                }}
                className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
              >
                Confirmar e prosseguir
              </button>
            </div>
          </div>
        </div>
      )}

      {showPaymentModal && modalPaymentMethod === 'PIX' && (
        <PaymentPixModal
          orderId={pendingOrderId}
          amount={paymentModalAmount > 0 ? paymentModalAmount : total}
          awaitingFinalization={splitPaymentEnabled || hasPartialApproved}
          finalizationHint={
            splitPaymentEnabled
              ? 'Após o PIX, o caixa concluirá a segunda forma de pagamento.'
              : hasPartialApproved
                ? 'Após este PIX, o caixa concluirá o restante da venda.'
                : ''
          }
          onSuccess={handlePaymentSuccess}
          onCancel={handlePaymentCancel}
          onMirrorUpdate={publishPixMirror}
          onMirrorClear={clearPixMirror}
        />
      )}

      {showPaymentModal && (modalPaymentMethod === 'CREDITO' || modalPaymentMethod === 'DEBITO') && (
        <PaymentTefModal
          orderId={pendingOrderId}
          amount={paymentModalAmount > 0 ? paymentModalAmount : total}
          method={modalPaymentMethod as 'CREDITO' | 'DEBITO'}
          onSuccess={handlePaymentSuccess}
          onCancel={handlePaymentCancel}
        />
      )}
    </div>
  );
}

export default App;





