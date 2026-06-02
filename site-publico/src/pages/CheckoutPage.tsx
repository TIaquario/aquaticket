import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import type { CartItem } from '../App';
import axios from 'axios';
import { PublicHeader } from '../components/PublicHeader';
import { getCurrentPublicTheme, resolvePublicTicketImage } from '../utils/publicTheme';
import { usePublicOperationalStatus } from '../hooks/usePublicOperationalStatus';
import { API_BASE_URL } from '../lib/apiBase';
import { trackBeginCheckout } from '../lib/googleAds';
import { BRAND_MEMORY_CHECKOUT, BRAND_MEMORY_SHORT } from '../lib/brandNarrative';

declare global {
  interface Window {
    PagSeguro?: {
      encryptCard?: (payload: {
        publicKey: string;
        holder: string;
        number: string;
        expMonth: string;
        expYear: string;
        securityCode: string;
      }) => {
        encryptedCard?: string;
        hasErrors?: boolean;
        errors?: Array<{ message?: string; code?: string }>;
      };
    };
  }
}

interface CheckoutPageProps {
  cart: CartItem[];
  total: number;
  clearCart: () => void;
  removeFromCart: (ticketId: string) => void;
  visitDate: string;
}

type PublicCardData = {
  holderName: string;
  number: string;
  expiryMonth: string;
  expiryYear: string;
  cvv: string;
};

type Card3dsData = {
  cavv: string;
  eci: string;
  xid: string;
  version: string;
  dstrans_id: string;
  status: string;
};

type CardBrand = 'VISA' | 'MASTERCARD' | 'ELO' | 'AMEX' | 'HIPERCARD' | 'DESCONHECIDA';

const PAGBANK_SDK_URL =
  import.meta.env.VITE_PAGBANK_SDK_URL ||
  'https://assets.pagseguro.com.br/checkout-sdk-js/rc/dist/browser/pagseguro.min.js';

const ensurePagBankSdk = async (): Promise<void> => {
  if (window.PagSeguro?.encryptCard) return;
  await new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>('script[data-pagbank-sdk="1"]');
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', () => reject(new Error('Falha ao carregar SDK PagBank.')), { once: true });
      return;
    }
    const script = document.createElement('script');
    script.src = PAGBANK_SDK_URL;
    script.async = true;
    script.defer = true;
    script.dataset.pagbankSdk = '1';
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Falha ao carregar SDK PagBank.'));
    document.head.appendChild(script);
  });
  if (!window.PagSeguro?.encryptCard) {
    throw new Error('SDK PagBank carregou sem função de criptografia.');
  }
};

const detectCardBrand = (digits: string): CardBrand => {
  if (!digits) return 'DESCONHECIDA';
  if (/^4/.test(digits)) return 'VISA';
  if (/^(5[1-5]|2[2-7])/.test(digits)) return 'MASTERCARD';
  if (/^(4011|4312|4389|4514|4576|5041|5066|5090|6277|6362|6363|6504|6505|6509|6516|6550)/.test(digits)) return 'ELO';
  if (/^(34|37)/.test(digits)) return 'AMEX';
  if (/^(6062|3841)/.test(digits)) return 'HIPERCARD';
  return 'DESCONHECIDA';
};

const formatCardNumber = (value: string): string => {
  const digits = value.replace(/\D/g, '').slice(0, 19);
  return digits.replace(/(.{4})/g, '$1 ').trim();
};

const formatExpiry = (value: string): string => {
  const digits = value.replace(/\D/g, '').slice(0, 6);
  if (digits.length <= 2) return digits;
  return `${digits.slice(0, 2)}/${digits.slice(2)}`;
};

const CardBrandBadge = ({ brand, active }: { brand: Exclude<CardBrand, 'DESCONHECIDA'>; active: boolean }) => {
  const base = `inline-flex items-center justify-center h-7 min-w-[52px] rounded-md border px-2 text-[9px] font-black tracking-wide transition ${
    active
      ? 'border-cyan-600 bg-cyan-500 text-white shadow-sm shadow-cyan-700/30'
      : 'border-slate-300 bg-white text-slate-600'
  }`;
  if (brand === 'VISA') {
    return (
      <span className={base} title="Visa">
        <span className="rounded px-1 py-[1px] text-[9px] font-black leading-none text-[#1a2fa3] bg-white">VISA</span>
      </span>
    );
  }
  if (brand === 'MASTERCARD') {
    return (
      <span className={`${base} gap-1`}>
        <span className="h-3 w-3 rounded-full bg-red-500" />
        <span className="-ml-1 h-3 w-3 rounded-full bg-amber-400" />
      </span>
    );
  }
  if (brand === 'ELO') {
    return (
      <span className={base} title="Elo">
        <span className="relative inline-flex items-center justify-center rounded bg-[#111] px-1.5 py-[1px] text-[9px] font-black leading-none text-white">
          ELO
          <span className="absolute -left-1.5 top-1/2 h-1.5 w-1.5 -translate-y-1/2 rounded-full bg-yellow-400" />
          <span className="absolute -right-1.5 top-1/2 h-1.5 w-1.5 -translate-y-1/2 rounded-full bg-cyan-400" />
        </span>
      </span>
    );
  }
  if (brand === 'AMEX') {
    return (
      <span className={base} title="Amex">
        <span className="rounded bg-[#2e77bb] px-1 py-[1px] text-[8px] font-black leading-none text-white">AMEX</span>
      </span>
    );
  }
  if (brand === 'HIPERCARD') {
    return (
      <span className={base} title="Hipercard">
        <span className="rounded bg-[#d72828] px-1 py-[1px] text-[8px] font-black leading-none text-white">HIPER</span>
      </span>
    );
  }
  return <span className={base}>{brand}</span>;
};

export function CheckoutPage({ cart, total, clearCart, removeFromCart, visitDate }: CheckoutPageProps) {
  const navigate = useNavigate();
  const { isAuthenticated, customer } = useAuth();
  const [loading, setLoading] = useState(false);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<'PIX' | 'CREDIT' | 'DEBIT'>('PIX');
  const [imageErrors, setImageErrors] = useState<Record<string, boolean>>({});
  const [uiNotice, setUiNotice] = useState<string>('');
  const [showFinalConfirmation, setShowFinalConfirmation] = useState(false);
  const [buyerConfirmed, setBuyerConfirmed] = useState(false);
  const [customerDocument, setCustomerDocument] = useState<string>(String(customer?.document || ''));
  const [cardData, setCardData] = useState<PublicCardData>({
    holderName: '',
    number: '',
    expiryMonth: '',
    expiryYear: '',
    cvv: '',
  });
  const [card3dsData, setCard3dsData] = useState<Card3dsData>({
    cavv: '',
    eci: '',
    xid: '',
    version: '',
    dstrans_id: '',
    status: '',
  });
  const cardNumberDigits = cardData.number.replace(/\D/g, '');
  const detectedBrand = detectCardBrand(cardNumberDigits);
  const { operationalStatus, loadingOperationalStatus } = usePublicOperationalStatus(visitDate);
  const publicTheme = getCurrentPublicTheme();
  const enabledMethods = operationalStatus.sitePaymentMethodsEnabled || ['PIX', 'CREDITO', 'DEBITO'];
  const cardGatewayPublicKey = String(operationalStatus.cardGatewayPublicKey || '').trim();
  const debit3dsEnabled = !!operationalStatus.debit3dsEnabled;
  const showDebitOption = enabledMethods.includes('DEBITO') && debit3dsEnabled;
  const canPayPix = enabledMethods.includes('PIX');
  const canPayCredit = enabledMethods.includes('CREDITO');
  const canPayDebit = showDebitOption;
  const hasAnyMethodEnabled = canPayPix || canPayCredit || canPayDebit;

  useEffect(() => {
    if (!isAuthenticated) {
      navigate('/login?redirectTo=%2Fcheckout', { replace: true });
    }
  }, [isAuthenticated, navigate]);

  useEffect(() => {
    if (!uiNotice) return;
    const timer = window.setTimeout(() => setUiNotice(''), 3500);
    return () => window.clearTimeout(timer);
  }, [uiNotice]);

  useEffect(() => {
    setCustomerDocument(String(customer?.document || ''));
  }, [customer?.document]);

  useEffect(() => {
    if (paymentMethod === 'PIX' && canPayPix) return;
    if (paymentMethod === 'CREDIT' && canPayCredit) return;
    if (paymentMethod === 'DEBIT' && canPayDebit) return;
    if (canPayPix) setPaymentMethod('PIX');
    else if (canPayCredit) setPaymentMethod('CREDIT');
    else if (canPayDebit) setPaymentMethod('DEBIT');
  }, [paymentMethod, canPayPix, canPayCredit, canPayDebit]);

  useEffect(() => {
    if (!isAuthenticated || cart.length === 0 || total <= 0) return;
    const signature = cart
      .map((item) => `${item.id}:${item.quantity}`)
      .sort()
      .join('|');
    const key = `@AquaTicket:ads:begin_checkout:${signature}:${total.toFixed(2)}`;
    if (sessionStorage.getItem(key)) return;
    trackBeginCheckout({
      value: Number(total),
      currency: 'BRL',
      itemCount: cart.reduce((acc, item) => acc + item.quantity, 0),
    });
    sessionStorage.setItem(key, new Date().toISOString());
  }, [isAuthenticated, cart, total]);

  const validateCheckoutBeforeSubmit = (): string | null => {
    if (loadingOperationalStatus) {
      return 'Validando disponibilidade para a data selecionada...';
    }
    if (!operationalStatus.isOpen) {
      return operationalStatus.message || 'Vendas online indisponiveis no momento.';
    }

    if (cart.length === 0) {
      return 'Carrinho vazio.';
    }

    if (!acceptedTerms) {
      return 'Voce precisa aceitar os termos antes de continuar.';
    }

    if (!hasAnyMethodEnabled) {
      return 'Nenhuma forma de pagamento esta habilitada para o site publico.';
    }

    if (paymentMethod === 'CREDIT' || paymentMethod === 'DEBIT') {
      const holder = cardData.holderName.trim();
      const numberDigits = cardData.number.replace(/\D/g, '');
      const monthDigits = cardData.expiryMonth.replace(/\D/g, '');
      const yearDigits = cardData.expiryYear.replace(/\D/g, '');
      const cvvDigits = cardData.cvv.replace(/\D/g, '');

      if (!holder || holder.length < 3) {
        return 'Informe o nome impresso no cartao.';
      }
      if (numberDigits.length < 13 || numberDigits.length > 19) {
        return 'Numero do cartao invalido.';
      }
      const month = Number(monthDigits);
      if (!monthDigits || Number.isNaN(month) || month < 1 || month > 12) {
        return 'Mes de validade invalido.';
      }
      if (yearDigits.length !== 4) {
        return 'Ano de validade invalido. Use MM/AAAA (ex.: 12/2030).';
      }
      const now = new Date();
      const currentYear = now.getFullYear();
      const currentMonth = now.getMonth() + 1;
      const normalizedYear = Number(yearDigits);
      if (Number.isNaN(normalizedYear) || normalizedYear < currentYear || normalizedYear > currentYear + 30) {
        return 'Ano de validade invalido. Use o formato MM/AAAA (ex.: 12/2030).';
      }
      if (normalizedYear === currentYear && month < currentMonth) {
        return 'Cartao vencido. Verifique a validade (MM/AAAA).';
      }
      if (cvvDigits.length < 3 || cvvDigits.length > 4) {
        return 'CVV invalido.';
      }
      const documentDigits = customerDocument.replace(/\D/g, '');
      if (documentDigits.length !== 11 && documentDigits.length !== 14) {
        return 'Informe CPF/CNPJ valido para pagamento com cartao.';
      }
      if (paymentMethod === 'CREDIT' && !cardGatewayPublicKey) {
        return 'Chave pública do PagBank não configurada. Verifique Pagamentos > Cartão (Site Público).';
      }
      if (paymentMethod === 'DEBIT') {
        if (!debit3dsEnabled) return 'Debito indisponivel sem 3DS habilitado.';
        const missing3dsFields = [
          !card3dsData.cavv.trim() ? 'cavv' : '',
          !card3dsData.eci.trim() ? 'eci' : '',
          !card3dsData.xid.trim() ? 'xid' : '',
          !card3dsData.version.trim() ? 'version' : '',
          !card3dsData.dstrans_id.trim() ? 'dstrans_id' : '',
        ].filter(Boolean);
        if (missing3dsFields.length) {
          return `Preencha os campos 3DS do débito: ${missing3dsFields.join(', ')}.`;
        }
      }
    }
    return null;
  };

  const processSubmit = async () => {
    setLoading(true);

    try {
      const API_KEY = import.meta.env.VITE_API_KEY;
      const token = localStorage.getItem('@AquaTicket:token');
      let encryptedCardPayload: string | undefined;

      if (paymentMethod === 'CREDIT') {
        await ensurePagBankSdk();
        const sdkExpYearRaw = cardData.expiryYear.replace(/\D/g, '');
        const sdkExpYear = sdkExpYearRaw.length === 2 ? `20${sdkExpYearRaw}` : sdkExpYearRaw;
        const sdkExpYearNumber = Number(sdkExpYear);
        if (!Number.isFinite(sdkExpYearNumber) || sdkExpYearNumber < 1900 || sdkExpYearNumber > 2099) {
          throw new Error('Ano de validade inválido para tokenização do cartão (use MM/AAAA).');
        }
        const encrypted = window.PagSeguro?.encryptCard?.({
          publicKey: cardGatewayPublicKey,
          holder: cardData.holderName.trim(),
          number: cardNumberDigits,
          expMonth: cardData.expiryMonth.replace(/\D/g, '').padStart(2, '0'),
          expYear: sdkExpYear,
          securityCode: cardData.cvv.replace(/\D/g, ''),
        });

        if (!encrypted || encrypted.hasErrors || !encrypted.encryptedCard) {
          const firstError = encrypted?.errors?.[0]?.message || 'Não foi possível criptografar os dados do cartão.';
          throw new Error(firstError);
        }
        encryptedCardPayload = encrypted.encryptedCard;
      }

      const response = await axios.post(
        `${API_BASE_URL}/api/public/purchase`,
        {
          tickets: cart.map((item) => ({
            ticketId: item.id,
            quantity: item.quantity,
          })),
          paymentMethod,
          visitDate,
          customerData: {
            name: String(customer?.name || '').trim(),
            email: String(customer?.email || '').trim(),
            phone: String(customer?.phone || '').trim(),
            document: customerDocument.replace(/\D/g, ''),
          },
          cardData:
            paymentMethod === 'CREDIT' || paymentMethod === 'DEBIT'
              ? {
                  holderName: cardData.holderName.trim(),
                  encryptedCard: paymentMethod === 'CREDIT' ? encryptedCardPayload : undefined,
                  number: paymentMethod === 'DEBIT' ? cardNumberDigits : undefined,
                  expiryMonth: paymentMethod === 'DEBIT' ? cardData.expiryMonth.replace(/\D/g, '') : undefined,
                  expiryYear: paymentMethod === 'DEBIT' ? cardData.expiryYear.replace(/\D/g, '') : undefined,
                  cvv:
                    paymentMethod === 'DEBIT' || paymentMethod === 'CREDIT'
                      ? cardData.cvv.replace(/\D/g, '')
                      : undefined,
                }
              : undefined,
          card3dsData:
            paymentMethod === 'DEBIT'
              ? {
                  cavv: card3dsData.cavv.trim(),
                  eci: card3dsData.eci.trim(),
                  xid: card3dsData.xid.trim(),
                  version: card3dsData.version.trim(),
                  dstrans_id: card3dsData.dstrans_id.trim(),
                  status: card3dsData.status.trim(),
                }
              : undefined,
        },
        {
          headers: {
            ...(API_KEY ? { 'x-api-key': API_KEY } : {}),
            Authorization: `Bearer ${token}`,
          },
        }
      );

      clearCart();
      navigate(`/sucesso/${response.data.orderId}`, {
        state: { orderData: response.data },
      });
    } catch (error: unknown) {
      console.error('Erro ao processar pedido:', error);
      const payload =
        (error as { response?: { data?: { error?: string; details?: string; message?: string } } })?.response?.data;
      const apiError =
        payload?.error ||
        payload?.details ||
        payload?.message ||
        (error as { message?: string })?.message ||
        'Falha desconhecida';
      const normalized = String(apiError);
      const friendly =
        normalized.includes('invalid_parameter') && !normalized.includes('[campo:')
          ? `${normalized} (verifique: nome no cartão, validade MM/AAAA, CVV e CPF do titular)`
          : normalized;
      setUiNotice('Erro ao processar pedido: ' + friendly);
    } finally {
      setLoading(false);
    }
  };

  const handleOpenFinalConfirmation = () => {
    const validationError = validateCheckoutBeforeSubmit();
    if (validationError) {
      setUiNotice(validationError);
      return;
    }
    setBuyerConfirmed(false);
    setShowFinalConfirmation(true);
  };

  const handleConfirmAndSubmit = async () => {
    if (!buyerConfirmed) {
      setUiNotice('Confirme que os dados do pedido estao corretos para concluir a compra.');
      return;
    }
    setShowFinalConfirmation(false);
    await processSubmit();
  };

    if (cart.length === 0 || !customer) {
    return (
      <div className="public-shell flex min-h-screen items-center justify-center px-4 py-12 text-slate-800">
        <div className="public-panel w-full max-w-xl rounded-2xl border border-cyan-300/45 bg-white/90 p-10 text-center shadow-2xl shadow-cyan-200/60">
          <h2 className="text-3xl font-black text-cyan-900">{!customer ? 'Faça login' : 'Carrinho vazio'}</h2>
          <p className="mt-3 text-slate-700">
            {!customer
              ? 'Você precisa estar logado para finalizar a compra.'
              : 'Adicione ingressos antes de finalizar o pagamento.'}
          </p>
          <button
            onClick={() => navigate(customer ? '/' : '/login')}
            className="public-action mt-6 rounded-xl bg-cyan-400 px-8 py-3 text-sm font-black uppercase tracking-wide text-slate-950 transition hover:bg-cyan-300"
          >
            {customer ? 'Voltar para ingressos' : 'Fazer login'}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="public-shell min-h-screen text-slate-800">
      {uiNotice && (
        <div className="pointer-events-none fixed inset-0 z-[80] flex items-center justify-center p-4">
          <div className="pointer-events-auto w-full max-w-md rounded-2xl border border-amber-300/70 bg-amber-50/95 px-4 py-3 text-sm font-semibold text-amber-800 shadow-2xl shadow-amber-900/15">
            {uiNotice}
          </div>
        </div>
      )}
      <PublicHeader
        title="Finalizar compra"
        subtitle="Confirme os detalhes e transforme esta visita em uma lembrança especial"
        backTo="/"
        backLabel="Voltar"
        operationalNotice={operationalStatus}
      />

      <section className="container mx-auto px-3 pt-7 sm:px-4 sm:pt-8">
        <div className="overflow-hidden rounded-[1.8rem] border border-cyan-300/30 bg-[linear-gradient(135deg,rgba(8,33,59,0.94),rgba(7,18,34,0.94))] text-white shadow-[0_30px_100px_rgba(8,33,59,0.2)] sm:rounded-[2.4rem]">
          <div className="grid gap-0 lg:grid-cols-[1.1fr_0.9fr]">
            <div className="relative p-5 sm:p-7 lg:p-10">
              <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top_left,rgba(34,211,238,0.16),transparent_34%),radial-gradient(circle_at_bottom_right,rgba(16,185,129,0.12),transparent_26%)]" />
              <div className="relative">
                <p className="inline-flex max-w-full rounded-full border border-cyan-100 bg-white px-3 py-2 text-[10px] font-semibold uppercase tracking-[0.2em] text-cyan-900 shadow-sm sm:px-4 sm:text-xs sm:tracking-[0.28em]">
                  Checkout oficial
                </p>
                <h2 className="mt-4 max-w-full pb-1 text-[1.82rem] font-black leading-[1.12] text-white sm:mt-5 sm:text-4xl sm:leading-[1.05] lg:text-6xl lg:leading-[0.98]">
                  Quase tudo pronto
                  <span className="block pb-1 bg-gradient-to-r from-cyan-200 via-sky-100 to-white bg-clip-text text-transparent">
                    para um dia inesquecível.
                  </span>
                </h2>
                <p className="mt-5 max-w-2xl text-base leading-relaxed text-slate-200 sm:text-lg">
                  Estamos a um passo de confirmar um passeio que pode virar uma das lembranças mais bonitas da infância em família.
                </p>
                <p className="mt-4 text-[10px] font-semibold uppercase leading-relaxed tracking-[0.14em] text-cyan-100/90 sm:text-xs sm:tracking-[0.18em]">
                  {BRAND_MEMORY_CHECKOUT}
                </p>
              </div>
            </div>
            <div className="border-t border-white/10 p-5 sm:p-7 lg:border-l lg:border-t-0 lg:p-10">
              <div className="rounded-[1.8rem] border border-cyan-200/70 bg-white/95 p-5 text-slate-950 shadow-2xl shadow-cyan-950/10">
                <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-cyan-900 sm:text-xs sm:tracking-[0.22em]">Resumo emocional</p>
                <div className="mt-4 grid gap-3 sm:grid-cols-3 lg:grid-cols-1">
                  <div className="rounded-2xl border border-slate-200 bg-slate-100 p-4">
                    <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-cyan-800 sm:text-xs sm:tracking-[0.2em]">Itens</p>
                    <p className="mt-2 text-3xl font-black text-slate-950">{cart.length}</p>
                  </div>
                  <div className="rounded-2xl border border-slate-200 bg-slate-100 p-4">
                    <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-cyan-800 sm:text-xs sm:tracking-[0.2em]">Valor</p>
                    <p className="mt-2 text-3xl font-black text-slate-950">R$ {total.toFixed(2)}</p>
                  </div>
                  <div className="rounded-2xl border border-slate-200 bg-slate-100 p-4">
                    <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-cyan-800 sm:text-xs sm:tracking-[0.2em]">Visita</p>
                    <p className="mt-2 text-xl font-black text-slate-950">{visitDate.split('-').reverse().join('/')}</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <div className="container mx-auto px-4 py-10">
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-3">
          <section className="lg:col-span-2">
            <div className="public-panel rounded-[2rem] border border-cyan-300/45 bg-[linear-gradient(180deg,rgba(255,255,255,0.95),rgba(240,249,255,0.92))] p-8 shadow-[0_26px_80px_rgba(103,232,249,0.14)]">
              <h2 className="text-2xl font-black text-cyan-900">Seus dados</h2>
              <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-700">
                Estamos a um passo de confirmar uma experiência que pode virar uma das lembranças mais bonitas da infância em família.
              </p>
              <p className="mt-3 text-xs font-semibold uppercase tracking-[0.18em] text-cyan-700">
                {BRAND_MEMORY_SHORT}
              </p>

              <div className="mt-6 space-y-3">
                <div className="flex items-center justify-between border-b border-cyan-300/40 pb-2">
                  <span className="text-slate-600">Nome</span>
                  <span className="font-bold text-cyan-900">{customer.name}</span>
                </div>
                <div className="flex items-center justify-between border-b border-cyan-300/40 pb-2">
                  <span className="text-slate-600">E-mail</span>
                  <span className="font-bold text-cyan-900">{customer.email}</span>
                </div>
                {customer.phone && (
                  <div className="flex items-center justify-between border-b border-cyan-300/40 pb-2">
                    <span className="text-slate-600">Telefone</span>
                    <span className="font-bold text-cyan-900">{customer.phone}</span>
                  </div>
                )}
              </div>

              <div className="mt-8 border-t border-cyan-300/40 pt-8">
                <h3 className="text-xl font-black text-cyan-900">Pagamento</h3>
                <div className="mt-4 rounded-[1.6rem] border border-cyan-300/50 bg-white/75 p-4 shadow-sm shadow-cyan-100/40">
                  <div className={`grid gap-2 ${showDebitOption ? 'sm:grid-cols-3' : 'sm:grid-cols-2'}`}>
                    <button
                      type="button"
                      onClick={() => setPaymentMethod('PIX')}
                      disabled={!canPayPix}
                      className={`public-action rounded-lg border px-3 py-2 text-sm font-bold transition ${
                        paymentMethod === 'PIX'
                          ? 'border-cyan-600 bg-cyan-500 text-white'
                          : 'border-cyan-300 bg-white text-cyan-900 hover:bg-cyan-50'
                      } ${!canPayPix ? 'cursor-not-allowed opacity-40' : ''}`}
                    >
                      PIX
                    </button>
                    <button
                      type="button"
                      onClick={() => setPaymentMethod('CREDIT')}
                      disabled={!canPayCredit}
                      className={`public-action rounded-lg border px-3 py-2 text-sm font-bold transition ${
                        paymentMethod === 'CREDIT'
                          ? 'border-cyan-600 bg-cyan-500 text-white'
                          : 'border-cyan-300 bg-white text-cyan-900 hover:bg-cyan-50'
                      } ${!canPayCredit ? 'cursor-not-allowed opacity-40' : ''}`}
                    >
                      Credito
                    </button>
                    {showDebitOption && (
                      <button
                        type="button"
                        onClick={() => setPaymentMethod('DEBIT')}
                        disabled={!canPayDebit}
                        className={`public-action rounded-lg border px-3 py-2 text-sm font-bold transition ${
                          paymentMethod === 'DEBIT'
                            ? 'border-cyan-600 bg-cyan-500 text-white'
                            : 'border-cyan-300 bg-white text-cyan-900 hover:bg-cyan-50'
                        } ${!canPayDebit ? 'cursor-not-allowed opacity-40' : ''}`}
                      >
                        Debito
                      </button>
                    )}
                </div>
                {(paymentMethod === 'CREDIT' || paymentMethod === 'DEBIT') && (
                  <div className="mt-4 grid gap-3 sm:grid-cols-2">
                    <div className="sm:col-span-2 flex flex-wrap items-center gap-2">
                      <span className="rounded-full border border-cyan-300 bg-cyan-50 px-3 py-1 text-xs font-bold text-cyan-900">
                        Bandeira detectada: {detectedBrand === 'DESCONHECIDA' ? 'Aguardando' : detectedBrand}
                      </span>
                      <CardBrandBadge brand="VISA" active={detectedBrand === 'VISA'} />
                      <CardBrandBadge brand="MASTERCARD" active={detectedBrand === 'MASTERCARD'} />
                      <CardBrandBadge brand="ELO" active={detectedBrand === 'ELO'} />
                      <CardBrandBadge brand="AMEX" active={detectedBrand === 'AMEX'} />
                      <CardBrandBadge brand="HIPERCARD" active={detectedBrand === 'HIPERCARD'} />
                    </div>
                    <input
                      type="text"
                      value={cardData.holderName}
                      onChange={(e) => setCardData((prev) => ({ ...prev, holderName: e.target.value }))}
                      placeholder="Nome no cartao"
                      className="rounded-lg border border-cyan-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-cyan-500"
                    />
                    <input
                      type="text"
                      value={cardData.number}
                      onChange={(e) =>
                        setCardData((prev) => ({ ...prev, number: formatCardNumber(e.target.value) }))
                      }
                      placeholder="Numero do cartao (0000 0000 0000 0000)"
                      inputMode="numeric"
                      autoComplete="cc-number"
                      className="rounded-lg border border-cyan-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-cyan-500"
                    />
                    <input
                      type="text"
                      value={formatExpiry(`${cardData.expiryMonth}${cardData.expiryYear}`)}
                      onChange={(e) => {
                        const formatted = formatExpiry(e.target.value);
                        const digits = formatted.replace(/\D/g, '');
                        setCardData((prev) => ({
                          ...prev,
                          expiryMonth: digits.slice(0, 2),
                          expiryYear: digits.slice(2, 6),
                        }));
                      }}
                      placeholder="Validade (MM/AAAA)"
                      inputMode="numeric"
                      autoComplete="cc-exp"
                      className="rounded-lg border border-cyan-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-cyan-500"
                    />
                    <input
                      type="password"
                      value={cardData.cvv}
                      onChange={(e) =>
                        setCardData((prev) => ({
                          ...prev,
                          cvv: e.target.value.replace(/\D/g, '').slice(0, 4),
                        }))
                      }
                      placeholder="CVV"
                      inputMode="numeric"
                      autoComplete="cc-csc"
                      className="rounded-lg border border-cyan-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-cyan-500"
                    />
                    <input
                      type="text"
                      value={customerDocument}
                      onChange={(e) => setCustomerDocument(e.target.value.replace(/[^\d.\-\/]/g, '').slice(0, 18))}
                      placeholder="CPF/CNPJ do titular"
                      inputMode="numeric"
                      className="sm:col-span-2 rounded-lg border border-cyan-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-cyan-500"
                    />
                    {paymentMethod === 'DEBIT' && debit3dsEnabled && (
                      <>
                        <div className="sm:col-span-2 mt-1 rounded-lg border border-cyan-300/60 bg-cyan-50 px-3 py-2">
                          <p className="text-xs font-semibold uppercase tracking-wide text-cyan-900">
                            Autenticação 3DS (débito)
                          </p>
                        </div>
                        <input
                          type="text"
                          value={card3dsData.cavv}
                          onChange={(e) => setCard3dsData((prev) => ({ ...prev, cavv: e.target.value }))}
                          placeholder="cavv"
                          className="rounded-lg border border-cyan-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-cyan-500"
                        />
                        <input
                          type="text"
                          value={card3dsData.eci}
                          onChange={(e) => setCard3dsData((prev) => ({ ...prev, eci: e.target.value }))}
                          placeholder="eci"
                          className="rounded-lg border border-cyan-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-cyan-500"
                        />
                        <input
                          type="text"
                          value={card3dsData.xid}
                          onChange={(e) => setCard3dsData((prev) => ({ ...prev, xid: e.target.value }))}
                          placeholder="xid"
                          className="rounded-lg border border-cyan-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-cyan-500"
                        />
                        <input
                          type="text"
                          value={card3dsData.version}
                          onChange={(e) => setCard3dsData((prev) => ({ ...prev, version: e.target.value }))}
                          placeholder="version (ex.: 2.2.0)"
                          className="rounded-lg border border-cyan-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-cyan-500"
                        />
                        <input
                          type="text"
                          value={card3dsData.dstrans_id}
                          onChange={(e) => setCard3dsData((prev) => ({ ...prev, dstrans_id: e.target.value }))}
                          placeholder="dstrans_id"
                          className="sm:col-span-2 rounded-lg border border-cyan-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-cyan-500"
                        />
                        <input
                          type="text"
                          value={card3dsData.status}
                          onChange={(e) => setCard3dsData((prev) => ({ ...prev, status: e.target.value }))}
                          placeholder="status (opcional)"
                          className="sm:col-span-2 rounded-lg border border-cyan-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-cyan-500"
                        />
                      </>
                    )}
                  </div>
                )}
                {!hasAnyMethodEnabled && (
                  <div className="mt-3 text-sm font-semibold text-rose-700">
                    Nenhuma forma de pagamento habilitada no site.
                    </div>
                  )}
                  <div className="mt-3 text-sm text-cyan-900/80">
                    Método selecionado:{' '}
                    <span className="font-bold">
                      {paymentMethod === 'PIX' ? 'PIX' : paymentMethod === 'CREDIT' ? 'Cartão de Crédito' : 'Cartão de Débito'}
                    </span>
                  </div>
                </div>
                <div className="mt-3 rounded-xl border border-cyan-300/50 bg-cyan-50/80 p-3 text-sm text-cyan-900">
                  Data da visita: <span className="font-bold">{visitDate.split('-').reverse().join('/')}</span>
                </div>
              </div>

              <div className="mt-6 rounded-xl border border-cyan-300/40 bg-cyan-50/80 p-4">
                <label className="flex cursor-pointer items-start gap-3 text-sm font-medium text-slate-700">
                  <input
                    type="checkbox"
                    checked={acceptedTerms}
                    onChange={(e) => setAcceptedTerms(e.target.checked)}
                    className="mt-1"
                  />
                  <span>
                    {publicTheme.policies.acceptanceLabel}
                  </span>
                </label>
                <div className="mt-4 space-y-2">
                  {[
                    { title: publicTheme.policies.termsTitle, text: publicTheme.policies.termsText },
                    { title: publicTheme.policies.privacyTitle, text: publicTheme.policies.privacyText },
                    { title: publicTheme.policies.cancellationTitle, text: publicTheme.policies.cancellationText },
                    { title: publicTheme.policies.refundTitle, text: publicTheme.policies.refundText },
                    { title: publicTheme.policies.usageTitle, text: publicTheme.policies.usageText },
                  ].map((policy) => (
                    <details key={policy.title} className="rounded-lg border border-cyan-200/50 bg-white/70 px-3 py-2">
                      <summary className="cursor-pointer text-sm font-semibold text-cyan-900">{policy.title}</summary>
                      <p className="mt-2 text-xs leading-relaxed text-slate-600">{policy.text}</p>
                    </details>
                  ))}
                </div>
              </div>

              <button
                onClick={handleOpenFinalConfirmation}
                disabled={loading || loadingOperationalStatus || !operationalStatus.isOpen || !hasAnyMethodEnabled}
                className="public-action mt-6 w-full rounded-2xl bg-gradient-to-r from-emerald-400 via-cyan-400 to-sky-400 py-4 text-lg font-black text-slate-950 transition hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {loading
                  ? 'Processando...'
                  : operationalStatus.isOpen
                  ? hasAnyMethodEnabled
                    ? `Revisar e pagar R$ ${total.toFixed(2)}`
                    : 'Sem pagamento disponivel'
                  : 'Vendas online pausadas'}
              </button>
            </div>
          </section>

          <aside className="lg:col-span-1">
            <div className="public-panel sticky top-28 rounded-[2rem] border border-cyan-300/45 bg-[linear-gradient(180deg,rgba(255,255,255,0.95),rgba(240,249,255,0.92))] p-6 shadow-[0_28px_90px_rgba(103,232,249,0.15)]">
              <h3 className="text-xl font-black text-cyan-900">Resumo do pedido</h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-700">
                Cada ingresso aqui representa um momento que pode marcar a história da sua família.
              </p>

              <div className="mt-4 space-y-3">
                {cart.map((item) => (
                  <div key={item.id} className="rounded-[1.4rem] border border-cyan-200/45 bg-white/75 p-3 shadow-sm shadow-cyan-100/40">
                    <div className="flex gap-3">
                      {(() => {
                        const imageFitClass = item.imageFit === 'COVER' ? 'object-cover' : 'object-contain';
                        return (
                          <>
                      {resolvePublicTicketImage(item.name, item.category, item.imageUrl) && !imageErrors[item.id] ? (
                        <img
                          src={resolvePublicTicketImage(item.name, item.category, item.imageUrl) || ''}
                          alt={`Imagem ${item.name}`}
                          className={`h-16 w-24 rounded-md border border-cyan-300/45 bg-[#211d74] ${imageFitClass} p-0.5`}
                          loading="lazy"
                          onError={() => setImageErrors((prev) => ({ ...prev, [item.id]: true }))}
                        />
                      ) : null}
                          </>
                        );
                      })()}
                      <div className="flex-1">
                        <div className="font-bold text-cyan-900">{item.name}</div>
                        <div className="text-xs text-cyan-900/60">{(item.category || 'Sem categoria').trim() || 'Sem categoria'}</div>
                        {item.description ? (
                          <div className="mt-1 text-xs text-slate-700">{item.description}</div>
                        ) : null}
                      </div>
                    </div>
                    <div className="mt-2 flex items-center justify-between text-sm">
                      <span className="text-slate-600">{item.quantity}x R$ {item.price.toFixed(2)}</span>
                      <div className="flex items-center gap-2">
                        <span className="font-black text-cyan-700">R$ {(item.price * item.quantity).toFixed(2)}</span>
                        <button
                          type="button"
                          onClick={() => removeFromCart(item.id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-300 bg-rose-50 px-2 py-0.5 text-xs font-bold text-rose-700 transition hover:bg-rose-100 hover:text-rose-800"
                          aria-label={`Remover ${item.name}`}
                          title="Remover ingresso"
                        >
                          X Remover
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              <div className="mt-5 border-t border-cyan-300/40 pt-4">
                <div className="rounded-[1.5rem] border border-cyan-300/40 bg-[linear-gradient(135deg,rgba(8,33,59,0.94),rgba(7,18,34,0.94))] px-5 py-4 shadow-[0_18px_50px_rgba(8,33,59,0.2)]">
                  <div className="flex items-center justify-between text-2xl font-black">
                    <span className="text-cyan-50">Total</span>
                    <span className="text-cyan-200">R$ {total.toFixed(2)}</span>
                  </div>
                  <p className="mt-2 text-xs font-semibold uppercase tracking-[0.18em] text-cyan-100/75">
                    Compra protegida e confirmação imediata
                  </p>
                </div>
              </div>

              <div className="mt-5 rounded-xl border border-amber-300/45 bg-amber-50/90 p-3 text-xs text-amber-800">
                Após o pagamento, seus ingressos ficam disponíveis em poucos segundos para você seguir rumo a um dia inesquecível.
              </div>
            </div>
          </aside>
        </div>
      </div>

      {showFinalConfirmation && (
        <div className="fixed inset-0 z-[95] flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-2xl rounded-2xl border border-cyan-300/45 bg-white p-6 shadow-2xl">
            <h3 className="text-2xl font-black text-cyan-900">Confirmação final da compra</h3>
            <p className="mt-1 text-sm text-slate-600">
              Revise os dados abaixo e confirme para concluir a compra com segurança.
            </p>

            <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
              <p className="text-sm text-slate-700">
                <span className="font-semibold">Pedido:</span>{' '}
                {cart.reduce((acc, item) => acc + item.quantity, 0)} ingresso(s) em {cart.length} item(ns)
              </p>
              <p className="mt-1 text-sm text-slate-700">
                <span className="font-semibold">Valor total:</span> R$ {total.toFixed(2)}
              </p>
              <p className="mt-3 text-sm leading-relaxed text-slate-700">{BRAND_MEMORY_CHECKOUT}</p>
              <p className="mt-1 text-sm text-slate-700">
                <span className="font-semibold">Forma de pagamento:</span>{' '}
                {paymentMethod === 'PIX' ? 'PIX' : paymentMethod === 'CREDIT' ? 'Cartao de Credito' : 'Cartao de Debito'}
              </p>
              <p className="mt-1 text-sm text-slate-700">
                <span className="font-semibold">Data da visita:</span> {visitDate.split('-').reverse().join('/')}
              </p>
            </div>

            <div className="mt-4 max-h-52 overflow-auto rounded-xl border border-slate-200">
              <table className="min-w-full text-sm">
                <thead className="bg-slate-100">
                  <tr>
                    <th className="px-3 py-2 text-left">Ingresso</th>
                    <th className="px-3 py-2 text-right">Qtd.</th>
                    <th className="px-3 py-2 text-right">Subtotal</th>
                  </tr>
                </thead>
                <tbody>
                  {cart.map((item) => (
                    <tr key={item.id} className="border-t border-slate-200">
                      <td className="px-3 py-2">{item.name}</td>
                      <td className="px-3 py-2 text-right">{item.quantity}</td>
                      <td className="px-3 py-2 text-right">R$ {(item.price * item.quantity).toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <label className="mt-4 flex items-start gap-3 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={buyerConfirmed}
                onChange={(e) => setBuyerConfirmed(e.target.checked)}
                className="mt-1"
              />
              <span>Confirmo que sou o comprador e que os dados do pedido e do pagamento estao corretos.</span>
            </label>

            <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => setShowFinalConfirmation(false)}
                className="rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-sm font-bold text-slate-700 hover:bg-slate-50"
              >
                Voltar e revisar
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmAndSubmit()}
                disabled={loading || !buyerConfirmed}
                className="rounded-xl bg-emerald-500 px-5 py-2.5 text-sm font-black text-emerald-950 hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-60"
              >
                Confirmar compra
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}


