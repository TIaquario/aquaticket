import { useEffect, useRef, useState } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import axios from 'axios';
import QRCode from 'qrcode';
import { PublicHeader } from '../components/PublicHeader';
import { getCurrentPublicTheme, resolvePublicTicketImage } from '../utils/publicTheme';
import { API_BASE_URL } from '../lib/apiBase';
import { trackPurchaseConversion } from '../lib/googleAds';
import { BRAND_MEMORY_SHORT } from '../lib/brandNarrative';

interface TicketInstance {
  id: string;
  qrCode: string;
  status?: string;
  maxUses?: number;
  usedCount?: number;
}

interface OrderItem {
  Ticket: {
    name: string;
    category?: string | null;
    description?: string | null;
    imageUrl?: string | null;
    imageFit?: 'CONTAIN' | 'COVER' | null;
  };
  TicketInstance: TicketInstance[];
}

interface Order {
  id: string;
  total: number;
  createdAt: string;
  OrderItem: OrderItem[];
  Transaction?: Array<{
    paymentMethod?: string;
    status?: string;
    fiscalData?: Record<string, unknown> | null;
  }>;
}
interface PendingPaymentInfo {
  method?: string;
  status?: string;
  transactionId?: string | null;
  qrCode?: string | null;
  qrCodeBase64?: string | null;
  expiresAt?: string | null;
  pending?: boolean;
  message?: string | null;
}

export function SuccessPage() {
  const { orderId } = useParams<{ orderId: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const { customer } = useAuth();
  const [order, setOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(true);
  const [qrImages, setQrImages] = useState<Record<string, string>>({});
  const [pendingPayment, setPendingPayment] = useState<PendingPaymentInfo | null>(null);
  const [pendingQrImage, setPendingQrImage] = useState<string>('');
  const [copiedPixKey, setCopiedPixKey] = useState(false);
  const [bannerErrors, setBannerErrors] = useState<Record<string, boolean>>({});
  const conversionSentRef = useRef(false);
  const API_KEY = import.meta.env.VITE_API_KEY;

  useEffect(() => {
    if (orderId) loadOrder();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orderId]);

  useEffect(() => {
    const stateOrder = (location.state as { orderData?: any } | null)?.orderData;
    const statePayment = stateOrder?.payment as PendingPaymentInfo | undefined;
    if (!statePayment?.pending) return;
    setPendingPayment(statePayment);

    const base64 = String(statePayment.qrCodeBase64 || '').trim();
    const qr = String(statePayment.qrCode || '').trim();
    if (base64) {
      setPendingQrImage(base64);
      return;
    }
    if (qr) {
      QRCode.toDataURL(qr, {
        width: 240,
        margin: 2,
        color: {
          dark: '#001428',
          light: '#FFFFFF',
        },
      })
        .then((dataUrl) => setPendingQrImage(dataUrl))
        .catch(() => undefined);
    }
  }, [location.state]);

  useEffect(() => {
    if (!orderId) return;
    if (!pendingPayment?.pending) return;
    const timer = window.setTimeout(() => {
      loadOrder();
    }, 4000);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orderId, pendingPayment?.pending, pendingPayment?.status]);

  useEffect(() => {
    void fetch(`${API_BASE_URL}/api/public/theme-analytics`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(API_KEY ? { 'x-api-key': API_KEY } : {}),
      },
      body: JSON.stringify({
        eventType: 'purchase_completed',
        variantId: 'post_checkout',
      }),
    }).catch(() => undefined);
  }, [API_KEY]);

  useEffect(() => {
    if (!order || conversionSentRef.current) return;
    if (pendingPayment?.pending) return;
    trackPurchaseConversion({
      value: Number(order.total || 0),
      currency: 'BRL',
      transactionId: String(order.id || ''),
    });
    conversionSentRef.current = true;
  }, [order, pendingPayment?.pending]);

  const loadOrder = async () => {
    try {
      const apiKey = import.meta.env.VITE_API_KEY;
      const token = localStorage.getItem('@AquaTicket:token');

      const response = await axios.get(`${API_BASE_URL}/api/public/orders/${orderId}/tickets`, {
        headers: {
          ...(apiKey ? { 'x-api-key': apiKey } : {}),
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
      });

      const orderData = response.data.Order || response.data;
      const paymentData = (response.data?.payment || null) as PendingPaymentInfo | null;
      setPendingPayment(paymentData?.pending ? paymentData : null);
      setOrder(orderData);

      const allInstances = (orderData.OrderItem || []).flatMap((item: OrderItem) =>
        (item.TicketInstance || []).filter((instance) => String(instance.status || '').toUpperCase() !== 'INVALID')
      );
      const images: Record<string, string> = {};

      for (const ticket of allInstances) {
        const qrDataUrl = await QRCode.toDataURL(ticket.qrCode, {
          width: 240,
          margin: 2,
          color: {
            dark: '#001428',
            light: '#FFFFFF',
          },
        });
        images[ticket.id] = qrDataUrl;
      }

      setQrImages(images);

      if (paymentData?.pending && paymentData.qrCodeBase64) {
        setPendingQrImage(String(paymentData.qrCodeBase64));
      } else if (paymentData?.pending && paymentData.qrCode) {
        const pendingQrDataUrl = await QRCode.toDataURL(String(paymentData.qrCode), {
          width: 240,
          margin: 2,
          color: {
            dark: '#001428',
            light: '#FFFFFF',
          },
        });
        setPendingQrImage(pendingQrDataUrl);
      } else {
        setPendingQrImage('');
      }
    } catch (error) {
      console.error('Erro ao carregar pedido:', error);
    } finally {
      setLoading(false);
    }
  };

  const pendingPixCopyPaste = String(pendingPayment?.qrCode || '').trim();
  const pendingStatusLabel = (() => {
    const status = String(pendingPayment?.status || '').toUpperCase();
    if (status === 'ATIVA' || status === 'PENDING' || status === 'PROCESSING') return 'Aguardando pagamento';
    if (status === 'APPROVED') return 'Pagamento confirmado';
    if (status === 'EXPIRED' || status === 'TIMEOUT') return 'Pagamento expirado';
    if (status === 'CANCELED') return 'Pagamento cancelado';
    return status || 'Aguardando pagamento';
  })();
  const pendingStatusMessage = (() => {
    const message = String(pendingPayment?.message || '').trim();
    const normalized = message.toUpperCase();
    if (!message) return '';
    if (normalized.includes('BRADESCO PIX HTTP 404') || normalized.includes('NAOENCONTRADO')) {
      return '';
    }
    if (normalized === 'ATIVA' || normalized === 'PENDING' || normalized === 'PROCESSING') return '';
    if (normalized === pendingStatusLabel.toUpperCase()) return '';
    return message;
  })();
  const copyPendingPixKey = async () => {
    if (!pendingPixCopyPaste) return;
    try {
      await navigator.clipboard.writeText(pendingPixCopyPaste);
      setCopiedPixKey(true);
      window.setTimeout(() => setCopiedPixKey(false), 1800);
    } catch (error) {
      console.error('Erro ao copiar chave PIX:', error);
    }
  };

  if (loading) {
    return (
      <div className="public-shell flex min-h-screen items-center justify-center text-slate-800">
        <div className="text-center">
          <div className="inline-block h-12 w-12 animate-spin rounded-full border-b-2 border-cyan-300" />
          <p className="mt-4 text-cyan-900/80">Carregando seus ingressos...</p>
        </div>
      </div>
    );
  }

  if (!order) {
    return (
      <div className="public-shell flex min-h-screen items-center justify-center px-4 text-slate-800">
        <div className="public-panel w-full max-w-xl rounded-2xl border border-cyan-300/45 bg-white/90 p-10 text-center shadow-2xl shadow-cyan-200/60">
          <h2 className="text-2xl font-black text-cyan-900">Pedido não encontrado</h2>
          <button
            onClick={() => navigate('/')}
            className="public-action mt-5 rounded-xl bg-cyan-400 px-6 py-3 font-bold text-slate-950 transition hover:bg-cyan-300"
          >
            Voltar ao início
          </button>
        </div>
      </div>
    );
  }

  const allTickets = (order.OrderItem || []).flatMap((item) =>
    (item.TicketInstance || [])
      .filter((instance) => String(instance.status || '').toUpperCase() !== 'INVALID')
      .map((instance) => ({
      ...instance,
      ticketType: item.Ticket?.name || 'Ingresso',
      ticketCategory: (item.Ticket?.category || 'Sem categoria').trim() || 'Sem categoria',
      ticketDescription: item.Ticket?.description || null,
      ticketImageUrl: item.Ticket?.imageUrl || null,
      ticketImageFit: item.Ticket?.imageFit || null,
      maxUses: Math.max(1, Number(instance.maxUses || 1)),
      usedCount: Math.max(0, Number(instance.usedCount || 0)),
    }))
  );

  const totalEntradas = allTickets.reduce((acc, ticket) => acc + Math.max(1, Number(ticket.maxUses || 1)), 0);
  const isPendingPurchase = Boolean(pendingPayment?.pending);
  const paymentInfos = (order.Transaction || []).map((tx) => {
    const fiscal =
      tx.fiscalData && typeof tx.fiscalData === 'object' && !Array.isArray(tx.fiscalData)
        ? (tx.fiscalData as Record<string, unknown>)
        : {};
    return {
      method: String(tx.paymentMethod || '-').toUpperCase(),
      status: String(tx.status || '-').toUpperCase(),
      paymentTransactionId: String(fiscal.paymentTransactionId || '-'),
      nsu: String(fiscal.nsu || fiscal.nsuSitef || fiscal.nsuHost || fiscal.providerTransactionId || '-'),
      authorizationCode: String(fiscal.authorizationCode || fiscal.authCode || '-'),
    };
  });

  return (
    <div className="public-shell min-h-screen text-slate-800">
      <PublicHeader
        title={isPendingPurchase ? 'Aguardando pagamento' : 'Compra realizada'}
        subtitle={isPendingPurchase ? 'Pagamento em andamento' : 'Seus ingressos já estão prontos'}
        printHidden
        rightContent={!isPendingPurchase ? (
          <button
            onClick={() => window.print()}
            className="public-action w-full rounded-xl bg-emerald-400 px-4 py-2.5 text-xs font-black uppercase tracking-wide text-emerald-950 transition hover:bg-emerald-300 sm:w-auto sm:px-5 sm:text-sm"
          >
            Imprimir ingressos
          </button>
        ) : undefined}
      />

      <div className="container mx-auto px-3 py-7 sm:px-4 sm:py-8 print:p-0">
        {isPendingPurchase ? (
          <section className="mx-auto mb-6 max-w-3xl rounded-2xl border border-amber-300/50 bg-amber-50 p-5 text-amber-950 print:hidden">
            <p className="text-xs font-bold uppercase tracking-[0.16em]">Pagamento em andamento</p>
            <p className="mt-2 text-lg font-black">{pendingStatusLabel}</p>
            <p className="mt-2 text-sm font-semibold">
              {pendingStatusMessage || 'Aguardando confirmação do PIX. Esta tela atualiza automaticamente.'}
            </p>
            {pendingQrImage ? (
              <div className="mt-4 flex justify-center">
                <img src={pendingQrImage} alt="QR Code PIX pendente" className="h-56 w-56 rounded-xl border border-amber-300 bg-white p-2" />
              </div>
            ) : null}
            {pendingPixCopyPaste ? (
              <div className="mt-4 rounded-xl border border-amber-300 bg-white/80 p-3">
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-amber-800">Ou copie a chave PIX:</p>
                <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                  <code className="flex-1 break-all rounded-lg bg-amber-100/70 px-3 py-2 text-xs text-amber-900">
                    {pendingPixCopyPaste}
                  </code>
                  <button
                    type="button"
                    onClick={() => void copyPendingPixKey()}
                    className="rounded-lg bg-amber-500 px-4 py-2 text-sm font-bold text-white transition hover:bg-amber-600"
                  >
                    {copiedPixKey ? 'Copiado!' : 'Copiar'}
                  </button>
                </div>
              </div>
            ) : null}
          </section>
        ) : null}
        {!isPendingPurchase ? (
        <section className="mx-auto mb-8 max-w-6xl overflow-hidden rounded-[1.8rem] border border-cyan-300/25 bg-[linear-gradient(135deg,rgba(8,33,59,0.94),rgba(7,18,34,0.94))] text-white shadow-[0_30px_100px_rgba(8,33,59,0.28)] sm:rounded-[32px] print:hidden">
          <div className="grid gap-0 lg:grid-cols-[1.12fr_0.88fr]">
            <div className="relative p-5 sm:p-8 lg:p-10">
              <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top_left,rgba(34,211,238,0.18),transparent_30%),radial-gradient(circle_at_bottom_right,rgba(16,185,129,0.12),transparent_26%)]" />
              <div className="relative">
                <p className="inline-flex max-w-full rounded-full border border-cyan-100 bg-white px-3 py-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-cyan-900 shadow-sm sm:px-4 sm:text-xs sm:tracking-[0.28em]">
                  Compra concluída com sucesso
                </p>
                <h2 className="mt-4 max-w-full pb-1 text-[1.82rem] font-black leading-[1.12] text-white sm:mt-5 sm:text-4xl sm:leading-[1.05] lg:text-6xl lg:leading-[0.98]">
                  Seus ingressos
                  <span className="block pb-1 bg-gradient-to-r from-cyan-200 via-sky-100 to-white bg-clip-text text-transparent">
                    já estão prontos.
                  </span>
                </h2>
                <p className="mt-5 max-w-2xl text-base leading-relaxed text-slate-200 sm:text-lg lg:text-xl">
                  Alguns dos momentos mais bonitos da infância nascem em passeios assim. Guarde estes ingressos com carinho: eles abrem a porta para uma memória especial em família.
                </p>
                <p className="mt-4 text-[10px] font-semibold uppercase leading-relaxed tracking-[0.14em] text-cyan-100/90 sm:text-xs sm:tracking-[0.18em]">
                  {BRAND_MEMORY_SHORT}
                </p>

                <div className="mt-8 grid gap-3 sm:grid-cols-3">
                  <div className="rounded-2xl border border-slate-200 bg-white/95 p-4 text-slate-950 shadow-sm">
                    <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-cyan-800 sm:text-xs sm:tracking-[0.22em]">Pedido</p>
                    <p className="mt-2 text-2xl font-black text-slate-950">#{order.id.slice(0, 8)}</p>
                  </div>
                  <div className="rounded-2xl border border-slate-200 bg-white/95 p-4 text-slate-950 shadow-sm">
                    <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-cyan-800 sm:text-xs sm:tracking-[0.22em]">Valor</p>
                    <p className="mt-2 text-2xl font-black text-slate-950">R$ {order.total.toFixed(2)}</p>
                  </div>
                  <div className="rounded-2xl border border-slate-200 bg-white/95 p-4 text-slate-950 shadow-sm">
                    <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-cyan-800 sm:text-xs sm:tracking-[0.22em]">Entradas</p>
                    <p className="mt-2 text-2xl font-black text-slate-950">{totalEntradas}</p>
                  </div>
                </div>
              </div>
            </div>

            <div className="relative flex items-center justify-center overflow-hidden border-t border-white/10 p-5 sm:p-8 lg:border-l lg:border-t-0">
              <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(34,211,238,0.12),transparent_38%)]" />
              <div className="relative w-full max-w-md rounded-[28px] border border-cyan-200/70 bg-white/95 p-5 text-slate-950 shadow-2xl shadow-cyan-950/10">
                <div className="flex items-center justify-between gap-4">
                  <span className="rounded-full border border-cyan-200 bg-cyan-50 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.2em] text-cyan-900 sm:tracking-[0.24em]">
                    Visitante
                  </span>
                  <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-600 sm:text-xs sm:tracking-[0.22em]">
                    {allTickets.length} QR Code(s)
                  </span>
                </div>
                <p className="mt-4 text-2xl font-black text-slate-950 sm:text-3xl">
                  {customer?.name || 'Ingresso em nome do titular'}
                </p>
                <p className="mt-2 text-sm leading-relaxed text-slate-700">
                  Apresente o QR Code na portaria. Se preferir, imprima agora e leve uma via física.
                </p>
                <div className="mt-5 rounded-2xl border border-cyan-200 bg-cyan-50 p-4">
                  <p className="text-sm font-semibold text-cyan-950">
                    {allTickets.length} ingresso(s) digitais prontos para uso
                  </p>
                  <p className="mt-2 text-sm text-slate-700">
                    Hoje é dia de viver uma lembrança que pode acompanhar sua família por muitos anos.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>
        ) : null}

        <div className="space-y-6 print:space-y-0">
          {!isPendingPurchase && paymentInfos.length > 0 ? (
            <section className="mx-auto max-w-5xl rounded-[1.4rem] border border-cyan-300/35 bg-white/90 p-5 shadow-sm print:hidden">
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-cyan-700">Dados do pagamento</p>
              <div className="mt-3 space-y-2">
                {paymentInfos.map((info, index) => (
                  <div key={`${info.paymentTransactionId}-${index}`} className="overflow-hidden rounded-xl border border-cyan-200/50 bg-cyan-50/70 p-3 text-cyan-950">
                    <p className="text-sm font-bold">
                      {info.method} • {info.status}
                    </p>
                    <p className="mt-1 min-w-0 break-all font-mono text-xs sm:text-sm">
                      NSU {info.nsu}
                    </p>
                    <p className="mt-1 min-w-0 break-all font-mono text-xs sm:text-sm">
                      AUT {info.authorizationCode}
                    </p>
                    <p className="mt-1 min-w-0 break-all font-mono text-xs text-cyan-900/85 sm:text-sm">
                      TX {info.paymentTransactionId}
                    </p>
                  </div>
                ))}
              </div>
            </section>
          ) : null}
          {!isPendingPurchase ? (
          <section className="mx-auto max-w-5xl rounded-[2rem] border border-cyan-300/35 bg-[linear-gradient(135deg,rgba(255,255,255,0.95),rgba(240,249,255,0.92))] p-6 shadow-[0_24px_70px_rgba(103,232,249,0.14)] print:hidden">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.18em] text-cyan-700">Memória em família</p>
                <h3 className="mt-2 text-2xl font-black text-cyan-950">
                  O passeio está confirmado. Agora é hora de viver uma lembrança que vai durar por muitos anos.
                </h3>
              </div>
              <div className="rounded-[1.6rem] border border-cyan-300/35 bg-white/80 px-5 py-4 text-right shadow-sm shadow-cyan-100/40">
                <p className="text-xs font-bold uppercase tracking-[0.18em] text-cyan-700">Visitante titular</p>
                <p className="mt-2 text-lg font-black text-cyan-950">{customer?.name || 'Titular da compra'}</p>
              </div>
            </div>
          </section>
          ) : null}
          {!isPendingPurchase && allTickets.map((ticket, index) => (
            <article
              key={ticket.id}
              className="mx-auto max-w-5xl overflow-hidden rounded-[28px] border border-cyan-300/35 bg-white/95 shadow-[0_24px_80px_rgba(6,182,212,0.12)] print:mb-6 print:max-w-full print:break-inside-avoid print:rounded-none print:shadow-none"
            >
              {resolvePublicTicketImage(ticket.ticketType, ticket.ticketCategory, ticket.ticketImageUrl) && !bannerErrors[ticket.id] ? (
                <div className="border-b border-cyan-300/25 bg-cyan-50/90 p-3 print:hidden">
                  <img
                    src={resolvePublicTicketImage(ticket.ticketType, ticket.ticketCategory, ticket.ticketImageUrl) || ''}
                    alt={`Imagem ${ticket.ticketType}`}
                    className={`h-36 w-full rounded-2xl ${ticket.ticketImageFit === 'CONTAIN' ? 'object-contain' : 'object-cover'}`}
                    loading="lazy"
                    onError={() => setBannerErrors((prev) => ({ ...prev, [ticket.id]: true }))}
                  />
                </div>
              ) : null}

              <div className="border-b border-cyan-300/30 bg-[linear-gradient(135deg,rgba(224,247,255,0.92),rgba(240,249,255,0.96))] p-5 text-center print:hidden">
                <img
                  src={getCurrentPublicTheme().logoUrl || '/branding/logo-aquaticket.png'}
                  alt="AquaTicket"
                  className="mx-auto h-8 w-auto"
                />
                <p className="mt-2 text-lg font-black text-cyan-900">Aquário de Ubatuba</p>
                <p className="text-xs text-cyan-900/70">Rua Guarani, 859 - Itaguá</p>
              </div>

              <div className="grid gap-0 lg:grid-cols-[0.9fr_1.1fr]">
                <div className="border-b border-cyan-200/35 p-6 lg:border-b-0 lg:border-r">
                  <div className="mb-4 text-center lg:text-left">
                    <p className="text-xs font-semibold uppercase tracking-[0.26em] text-cyan-700">Ingresso digital</p>
                    <p className="mt-2 text-3xl font-black text-cyan-950">{ticket.ticketType}</p>
                    <p className="mt-1 text-sm text-cyan-900/70">{ticket.ticketCategory}</p>
                    {ticket.ticketDescription ? (
                      <p className="mt-3 max-w-lg text-sm leading-relaxed text-slate-700">{ticket.ticketDescription}</p>
                    ) : null}
                    <p className="mt-3 text-xs font-semibold uppercase tracking-[0.2em] text-cyan-800/70 print:hidden">
                      Ingresso {index + 1} de {allTickets.length}
                    </p>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1">
                    <div className="rounded-2xl border border-cyan-200/50 bg-cyan-50/85 p-4">
                      <p className="text-xs font-semibold uppercase tracking-[0.22em] text-cyan-700">Uso</p>
                      <p className="mt-2 text-xl font-black text-cyan-950">{ticket.maxUses} entrada(s)</p>
                    </div>
                    <div className="rounded-2xl border border-cyan-200/50 bg-cyan-50/85 p-4">
                      <p className="text-xs font-semibold uppercase tracking-[0.22em] text-cyan-700">Status</p>
                    <p className="mt-2 text-base font-bold text-cyan-950">
                      {ticket.usedCount ? `${Math.max(0, ticket.maxUses - ticket.usedCount)} restante(s)` : 'Pronto para uso'}
                    </p>
                    </div>
                  </div>
                </div>

                <div className="p-6">
                  <div className="flex flex-col items-center">
                    {qrImages[ticket.id] ? (
                      <img
                        src={qrImages[ticket.id]}
                        alt="QR Code"
                        className="h-64 w-64 rounded-2xl border border-cyan-300/35 bg-white p-3 shadow-[0_16px_40px_rgba(6,182,212,0.12)]"
                      />
                    ) : (
                      <div className="flex h-64 w-64 items-center justify-center rounded-2xl border border-cyan-300/45 bg-white text-sm text-cyan-900/75">
                        Gerando QR Code...
                      </div>
                    )}
                    <p className="mt-4 max-w-md break-all rounded-xl bg-cyan-50 px-3 py-2 text-center font-mono text-[11px] text-cyan-900/70">
                      {ticket.qrCode}
                    </p>
                  </div>

                  <div className="mt-5 rounded-2xl border border-cyan-300/30 bg-[linear-gradient(135deg,rgba(236,254,255,0.92),rgba(240,249,255,0.96))] p-4 text-sm text-cyan-950">
                    <p className="font-bold">Apresente este QR Code na entrada.</p>
                    <p className="mt-2 leading-relaxed">
                      Válido para {ticket.maxUses} entrada(s)
                      {ticket.usedCount ? `, com ${Math.max(0, ticket.maxUses - ticket.usedCount)} restante(s).` : '.'}
                    </p>
                  </div>
                </div>
              </div>
            </article>
          ))}
        </div>

        <div className="mx-auto mt-8 flex max-w-5xl gap-4 print:hidden">
          <button
            onClick={() => navigate('/')}
            className="public-action flex-1 rounded-xl border border-cyan-200/35 bg-cyan-50/80 py-4 text-sm font-black uppercase tracking-wide text-cyan-900 transition hover:bg-cyan-100"
          >
            Voltar ao início
          </button>
          <button
            onClick={() => navigate('/minha-conta')}
            className="public-action flex-1 rounded-xl bg-cyan-400 py-4 text-sm font-black uppercase tracking-wide text-slate-950 transition hover:bg-cyan-300"
          >
            Minha conta
          </button>
        </div>
      </div>

      <style>{`
        @media print {
          body { background: #fff !important; }
          .print\\:hidden { display: none !important; }
          .print\\:break-inside-avoid { break-inside: avoid; page-break-inside: avoid; }
          .print\\:mb-6 { margin-bottom: 1.5rem !important; }
          .print\\:max-w-full { max-width: 100% !important; }
          .print\\:rounded-none { border-radius: 0 !important; }
          .print\\:shadow-none { box-shadow: none !important; }
          .print\\:space-y-0 > * + * { margin-top: 0 !important; }
          .print\\:p-0 { padding: 0 !important; }
        }
      `}</style>
    </div>
  );
}


