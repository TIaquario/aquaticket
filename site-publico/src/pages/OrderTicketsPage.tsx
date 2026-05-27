import { useState, useEffect } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import axios from 'axios';
import QRCode from 'qrcode';
import { PublicHeader } from '../components/PublicHeader';
import { getCurrentPublicTheme, resolvePublicTicketImage } from '../utils/publicTheme';
import { API_BASE_URL } from '../lib/apiBase';
import { BRAND_MEMORY_SHORT } from '../lib/brandNarrative';

interface Ticket {
  id: string;
  qrCode: string;
  ticketType: string;
  ticketCategory: string;
  ticketDescription?: string | null;
  ticketImageUrl?: string | null;
  ticketImageFit?: 'CONTAIN' | 'COVER' | null;
  maxUses: number;
  usedCount: number;
}

interface Order {
  orderId: string;
  createdAt: string;
  total: number;
  Order: {
    id: string;
    createdAt: string;
    total: number;
    OrderItem: Array<{
      Ticket: {
        name: string;
        category?: string | null;
        description?: string | null;
        imageUrl?: string | null;
        imageFit?: 'CONTAIN' | 'COVER' | null;
      };
      TicketInstance: Array<{
        id: string;
        qrCode: string;
        status?: string;
        maxUses?: number;
        usedCount?: number;
      }>;
    }>;
    Transaction?: Array<{
      paymentMethod?: string;
      status?: string;
      fiscalData?: Record<string, unknown> | null;
      createdAt?: string;
    }>;
  };
}

type PaymentReceiptInfo = {
  method: string;
  status: string;
  paymentTransactionId: string;
  nsu: string;
  authorizationCode: string;
};

const extractVisitDateFromOrder = (order: Order | null): string | null => {
  const txs = order?.Order?.Transaction;
  if (!Array.isArray(txs)) return null;
  for (const tx of txs) {
    const fiscal =
      tx?.fiscalData && typeof tx.fiscalData === 'object' && !Array.isArray(tx.fiscalData)
        ? (tx.fiscalData as Record<string, unknown>)
        : null;
    const metadata =
      fiscal?.metadata && typeof fiscal.metadata === 'object' && !Array.isArray(fiscal.metadata)
        ? (fiscal.metadata as Record<string, unknown>)
        : null;
    const raw = String(metadata?.visitDate || '').trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
  }
  return null;
};

export function OrderTicketsPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { isAuthenticated, customer } = useAuth();
  const [order, setOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(true);
  const [qrImages, setQrImages] = useState<Record<string, string>>({});
  const [bannerErrors, setBannerErrors] = useState<Record<string, boolean>>({});
  const [uiNotice, setUiNotice] = useState<string>('');

  useEffect(() => {
    if (!isAuthenticated) {
      navigate('/login');
      return;
    }
    loadOrder();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAuthenticated, id, navigate]);

  useEffect(() => {
    if (!uiNotice) return;
    const timer = window.setTimeout(() => setUiNotice(''), 3500);
    return () => window.clearTimeout(timer);
  }, [uiNotice]);

  const loadOrder = async () => {
    try {
      const API_KEY = import.meta.env.VITE_API_KEY;
      const token = localStorage.getItem('@AquaTicket:token');

      const response = await axios.get(`${API_BASE_URL}/api/public/orders/${id}/tickets`, {
        headers: {
          ...(API_KEY ? { 'x-api-key': API_KEY } : {}),
          Authorization: `Bearer ${token}`,
        },
      });

      const orderData = response.data.Order ? response.data : { Order: response.data };
      setOrder(orderData);

      const tickets = (orderData.Order?.OrderItem || []).flatMap(
        (item: { TicketInstance?: Array<{ id: string; qrCode: string; status?: string; maxUses?: number; usedCount?: number }> }) =>
          (item.TicketInstance || []).filter((instance) => String(instance.status || '').toUpperCase() !== 'INVALID')
      );
      const images: Record<string, string> = {};

      for (const ticket of tickets) {
        const qrDataUrl = await QRCode.toDataURL(ticket.qrCode, {
          width: 220,
          margin: 2,
          color: {
            dark: '#001428',
            light: '#FFFFFF',
          },
        });
        images[ticket.id] = qrDataUrl;
      }

      setQrImages(images);
    } catch (error) {
      console.error('Erro ao carregar pedido:', error);
      setUiNotice('Erro ao carregar ingressos.');
    } finally {
      setLoading(false);
    }
  };

    if (loading) {
    return (
      <div className="public-shell flex min-h-screen items-center justify-center text-slate-800">
        <div className="text-center">
          <div className="inline-block h-12 w-12 animate-spin rounded-full border-b-2 border-cyan-300" />
          <p className="mt-4 text-cyan-900/80">Carregando ingressos...</p>
        </div>
      </div>
    );
  }

  if (!order) {
    return (
      <div className="public-shell flex min-h-screen items-center justify-center px-4 text-slate-800">
        <div className="public-panel w-full max-w-xl rounded-2xl border border-cyan-300/45 bg-white/90 p-10 text-center shadow-2xl shadow-cyan-200/60">
          <h2 className="text-2xl font-black text-cyan-900">Pedido não encontrado</h2>
          <Link to="/minha-conta" className="public-action mt-5 inline-block rounded-xl bg-cyan-400 px-6 py-3 font-bold text-slate-950 transition hover:bg-cyan-300">
            Voltar para minha conta
          </Link>
        </div>
      </div>
    );
  }

  const allTickets: Ticket[] = (order.Order?.OrderItem || []).flatMap((item) =>
    (item.TicketInstance || [])
      .filter((instance) => String(instance.status || '').toUpperCase() !== 'INVALID')
      .map((instance) => ({
      id: instance.id,
      qrCode: instance.qrCode,
      ticketType: item.Ticket?.name || 'Ingresso',
      ticketCategory: (item.Ticket?.category || 'Sem categoria').trim() || 'Sem categoria',
      ticketDescription: item.Ticket?.description || null,
      ticketImageUrl: item.Ticket?.imageUrl || null,
      ticketImageFit: item.Ticket?.imageFit || null,
      maxUses: Math.max(1, Number(instance.maxUses || 1)),
      usedCount: Math.max(0, Number(instance.usedCount || 0)),
    }))
  );
  const totalEntradas = allTickets.reduce((acc, ticket) => acc + ticket.maxUses, 0);
  const visitDate = extractVisitDateFromOrder(order);
  const visitDateLabel = visitDate ? visitDate.split('-').reverse().join('/') : null;
  const paymentInfos: PaymentReceiptInfo[] = (order.Order?.Transaction || []).map((tx) => {
    const fiscal =
      tx.fiscalData && typeof tx.fiscalData === 'object' && !Array.isArray(tx.fiscalData)
        ? (tx.fiscalData as Record<string, unknown>)
        : {};
    const nsu = String(
      fiscal.nsu || fiscal.nsuSitef || fiscal.nsuHost || fiscal.providerTransactionId || ''
    ).trim();
    const authorizationCode = String(fiscal.authorizationCode || fiscal.authCode || '').trim();
    const paymentTransactionId = String(fiscal.paymentTransactionId || '').trim();
    return {
      method: String(tx.paymentMethod || '-').toUpperCase(),
      status: String(tx.status || '-').toUpperCase(),
      paymentTransactionId: paymentTransactionId || '-',
      nsu: nsu || '-',
      authorizationCode: authorizationCode || '-',
    };
  });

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
        title="Meus ingressos"
        subtitle="Visualize, imprima e guarde seus ingressos com carinho"
        backTo="/minha-conta"
        backLabel="Voltar"
        printHidden
        rightContent={
          <button
            onClick={() => window.print()}
            className="public-action w-full rounded-xl bg-emerald-400 px-4 py-2.5 text-xs font-black uppercase tracking-wide text-emerald-950 transition hover:bg-emerald-300 sm:w-auto sm:px-5 sm:text-sm"
          >
            Imprimir / PDF
          </button>
        }
      />

      <div className="container mx-auto px-4 py-8">
        <div className="public-panel mb-6 rounded-2xl border border-cyan-300/45 bg-white/90 p-6 print:hidden">
          <h2 className="text-xl font-black text-cyan-900">Informações do pedido</h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-700">{BRAND_MEMORY_SHORT}</p>
          <div className="mt-4 grid grid-cols-2 gap-4 text-sm">
            <div>
              <p className="text-cyan-900/60">Pedido</p>
              <p className="font-bold text-cyan-900">#{order.Order?.id?.slice(0, 8) || order.orderId.slice(0, 8)}</p>
            </div>
            <div>
              <p className="text-cyan-900/60">Data</p>
              <p className="font-bold text-cyan-900">{new Date(order.Order?.createdAt || order.createdAt).toLocaleDateString('pt-BR')}</p>
            </div>
            <div>
              <p className="text-cyan-900/60">Válido para</p>
              {visitDateLabel ? (
                <span className="inline-flex items-center gap-2 rounded-full border border-emerald-300/60 bg-emerald-50 px-3 py-1 text-xs font-black uppercase tracking-wide text-emerald-800">
                  <span className="inline-block h-2 w-2 rounded-full bg-emerald-500" />
                  Data ativa: {visitDateLabel}
                </span>
              ) : (
                <p className="font-bold text-cyan-900">-</p>
              )}
            </div>
            <div>
              <p className="text-cyan-900/60">Cliente</p>
              <p className="font-bold text-cyan-900">{customer?.name}</p>
            </div>
            <div>
              <p className="text-cyan-900/60">Total</p>
              <p className="font-black text-emerald-700">R$ {(order.Order?.total || order.total).toFixed(2)}</p>
            </div>
            <div>
              <p className="text-cyan-900/60">QR Codes</p>
              <p className="font-bold text-cyan-900">{allTickets.length}</p>
            </div>
            <div>
              <p className="text-cyan-900/60">Entradas totais</p>
              <p className="font-bold text-cyan-900">{totalEntradas}</p>
            </div>
          </div>
        </div>
        {paymentInfos.length > 0 ? (
          <div className="public-panel mb-6 rounded-2xl border border-cyan-300/45 bg-white/90 p-6 print:hidden">
            <h2 className="text-xl font-black text-cyan-900">Dados do pagamento</h2>
            <div className="mt-4 space-y-3">
              {paymentInfos.map((info, index) => (
                <div key={`${info.paymentTransactionId}-${index}`} className="overflow-hidden rounded-xl border border-cyan-300/35 bg-cyan-50/60 p-4">
                  <div className="grid grid-cols-1 gap-2 text-sm sm:grid-cols-2">
                    <p><span className="text-cyan-900/60">Método:</span> <span className="font-bold text-cyan-900">{info.method}</span></p>
                    <p><span className="text-cyan-900/60">Status:</span> <span className="font-bold text-cyan-900">{info.status}</span></p>
                    <p className="min-w-0"><span className="text-cyan-900/60">Transação:</span> <span className="block break-all font-mono text-xs text-cyan-900 sm:text-sm">{info.paymentTransactionId}</span></p>
                    <p className="min-w-0"><span className="text-cyan-900/60">NSU:</span> <span className="block break-all font-mono text-xs text-cyan-900 sm:text-sm">{info.nsu}</span></p>
                    <p className="min-w-0 sm:col-span-2"><span className="text-cyan-900/60">Autorização:</span> <span className="block break-all font-mono text-xs text-cyan-900 sm:text-sm">{info.authorizationCode}</span></p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : null}

        <div className="space-y-4">
          {allTickets.map((ticket, index) => (
            <article key={ticket.id} className="public-panel-soft rounded-2xl border border-cyan-300/40 bg-white/95 p-6 print:break-inside-avoid print:mb-6">
              {resolvePublicTicketImage(ticket.ticketType, ticket.ticketCategory, ticket.ticketImageUrl) && !bannerErrors[ticket.id] ? (
                <div className="mb-4 overflow-hidden rounded-xl border border-cyan-300/40 bg-cyan-50 p-2 print:hidden">
                  <img
                    src={resolvePublicTicketImage(ticket.ticketType, ticket.ticketCategory, ticket.ticketImageUrl) || ''}
                    alt={`Imagem ${ticket.ticketType}`}
                    className={`h-28 w-full rounded-lg ${ticket.ticketImageFit === 'CONTAIN' ? 'object-contain' : 'object-cover'}`}
                    loading="lazy"
                    onError={() => setBannerErrors((prev) => ({ ...prev, [ticket.id]: true }))}
                  />
                </div>
              ) : null}
              <div className="mb-5 border-b border-cyan-300/40 pb-4 text-center print:hidden">
                <img src={getCurrentPublicTheme().logoUrl || '/branding/logo-aquaticket.png'} alt="AquaTicket" className="mx-auto h-8 w-auto" />
                <h3 className="mt-2 text-xl font-black text-cyan-900">Aquário de Ubatuba</h3>
                <p className="text-sm text-cyan-900/65">Rua Guarani, 859 - Itaguá</p>
              </div>

              <div className="text-center">
                <span className="rounded-full border border-cyan-300/50 bg-cyan-100/10 px-5 py-2 text-sm font-bold text-cyan-900">
                  {ticket.ticketType}
                </span>
                <p className="mt-2 text-xs text-cyan-900/65">{ticket.ticketCategory}</p>
                {ticket.ticketDescription ? (
                  <p className="mx-auto mt-2 max-w-lg text-xs text-slate-700">{ticket.ticketDescription}</p>
                ) : null}
                <p className="mt-1 text-xs text-cyan-900/55 print:hidden">Ingresso {index + 1} de {allTickets.length}</p>
              </div>

              <div className="mt-5 flex flex-col items-center">
                {qrImages[ticket.id] ? (
                  <img src={qrImages[ticket.id]} alt="QR Code" className="h-56 w-56 rounded-lg border border-cyan-300/45 bg-white p-2" />
                ) : (
                  <div className="flex h-56 w-56 items-center justify-center rounded-lg border border-cyan-300/45 bg-white text-sm text-cyan-900/75">
                    Gerando QR Code...
                  </div>
                )}
                <p className="mt-3 max-w-xs break-all rounded-lg bg-cyan-50 px-3 py-2 text-center font-mono text-[11px] text-cyan-900/70">
                  {ticket.qrCode}
                </p>
              </div>

              <div className="mt-5 rounded-xl border border-cyan-300/40 bg-cyan-50/80 p-3 text-sm text-cyan-900/75">
                Válido para {ticket.maxUses} entrada(s). Restantes: {Math.max(0, ticket.maxUses - ticket.usedCount)}.
                {visitDateLabel ? ` Data da visita: ${visitDateLabel}.` : ''}
              </div>
            </article>
          ))}
        </div>
      </div>

      <style>{`
        @media print {
          body { background: #fff !important; }
          .print\\:hidden { display: none !important; }
          .print\\:break-inside-avoid { break-inside: avoid; page-break-inside: avoid; }
          .print\\:mb-6 { margin-bottom: 1.5rem !important; }
        }
      `}</style>
    </div>
  );
}



