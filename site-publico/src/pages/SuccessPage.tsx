import { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import axios from 'axios';
import QRCode from 'qrcode';
import { PublicHeader } from '../components/PublicHeader';
import { getCurrentPublicTheme, resolvePublicTicketImage } from '../utils/publicTheme';
import { API_BASE_URL } from '../lib/apiBase';

interface TicketInstance {
  id: string;
  qrCode: string;
}

interface OrderItem {
  Ticket: {
    name: string;
    category?: string | null;
    description?: string | null;
  };
  TicketInstance: TicketInstance[];
}

interface Order {
  id: string;
  total: number;
  createdAt: string;
  OrderItem: OrderItem[];
}

export function SuccessPage() {
  const { orderId } = useParams<{ orderId: string }>();
  const navigate = useNavigate();
  const { customer } = useAuth();
  const [order, setOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(true);
  const [qrImages, setQrImages] = useState<Record<string, string>>({});
  const [bannerErrors, setBannerErrors] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (orderId) loadOrder();
  }, [orderId]);

  const loadOrder = async () => {
    try {
      const API_KEY = import.meta.env.VITE_API_KEY;
      const token = localStorage.getItem('@AquaTicket:token');

      const response = await axios.get(`${API_BASE_URL}/api/public/orders/${orderId}/tickets`, {
        headers: {
          'x-api-key': API_KEY,
          Authorization: `Bearer ${token}`,
        },
      });

      const orderData = response.data.Order || response.data;
      setOrder(orderData);

      const allTickets = (orderData.OrderItem || []).flatMap((item: OrderItem) => item.TicketInstance || []);
      const images: Record<string, string> = {};

      for (const ticket of allTickets) {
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
    } catch (error) {
      console.error('Erro ao carregar pedido:', error);
    } finally {
      setLoading(false);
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
        <div className="w-full max-w-xl rounded-2xl border border-cyan-300/45 bg-white/90 p-10 text-center shadow-2xl shadow-cyan-200/60">
          <h2 className="text-2xl font-black text-cyan-900">Pedido não encontrado</h2>
          <button onClick={() => navigate('/')} className="mt-5 rounded-xl bg-cyan-400 px-6 py-3 font-bold text-slate-950 transition hover:bg-cyan-300">
            Voltar ao início
          </button>
        </div>
      </div>
    );
  }

  const allTickets = (order.OrderItem || []).flatMap((item) =>
    (item.TicketInstance || []).map((instance) => ({
      ...instance,
      ticketType: item.Ticket?.name || 'Ingresso',
      ticketCategory: (item.Ticket?.category || 'Sem categoria').trim() || 'Sem categoria',
      ticketDescription: item.Ticket?.description || null,
    }))
  );

  return (
    <div className="public-shell min-h-screen text-slate-800">
      <PublicHeader
        title="Compra realizada"
        subtitle="Seus ingressos já estão prontos"
        printHidden
        rightContent={
          <button
            onClick={() => window.print()}
            className="rounded-xl bg-emerald-400 px-5 py-2.5 text-sm font-black uppercase tracking-wide text-emerald-950 transition hover:bg-emerald-300"
          >
            Imprimir ingressos
          </button>
        }
      />

      <div className="container mx-auto px-4 py-8 print:p-0">
        <section className="mx-auto mb-8 max-w-4xl rounded-2xl border border-emerald-300/35 bg-emerald-50/85 p-6 text-center print:hidden">
          <h2 className="text-3xl font-black text-emerald-800">Pagamento confirmado</h2>
          <p className="mt-2 text-emerald-700">
            Pedido #{order.id.slice(0, 8)} | R$ {order.total.toFixed(2)}
          </p>
          <p className="mt-1 text-sm text-emerald-700">{allTickets.length} ingresso(s) para {customer?.name}</p>
        </section>

        <div className="space-y-6 print:space-y-0">
          {allTickets.map((ticket, index) => (
            <article
              key={ticket.id}
              className="mx-auto max-w-4xl overflow-hidden rounded-2xl border border-cyan-300/45 bg-white/95 shadow-2xl shadow-cyan-200/60 print:mb-6 print:max-w-full print:break-inside-avoid print:rounded-none print:shadow-none"
            >
              {resolvePublicTicketImage(ticket.ticketType, ticket.ticketCategory) && !bannerErrors[ticket.id] ? (
                <div className="border-b border-cyan-300/35 bg-cyan-50 p-2">
                  <img
                    src={resolvePublicTicketImage(ticket.ticketType, ticket.ticketCategory) || ''}
                    alt={`Imagem ${ticket.ticketType}`}
                    className="h-28 w-full rounded-lg object-cover"
                    loading="lazy"
                    onError={() => setBannerErrors((prev) => ({ ...prev, [ticket.id]: true }))}
                  />
                </div>
              ) : null}
              <div className="border-b border-cyan-300/40 bg-gradient-to-r from-cyan-100 to-sky-100 p-5 text-center">
                <img src={getCurrentPublicTheme().logoUrl || '/branding/logo-aquaticket.png'} alt="AquaTicket" className="mx-auto h-10 w-auto" />
                <p className="mt-2 text-lg font-black text-cyan-900">Aquário de Ubatuba</p>
                <p className="text-xs text-cyan-900/70">Rua Guarani, 859 - Itaguá</p>
              </div>

              <div className="p-6">
                <div className="mb-4 text-center">
                  <span className="rounded-full border border-cyan-300/50 bg-cyan-100/10 px-6 py-2 text-sm font-bold text-cyan-900">
                    {ticket.ticketType}
                  </span>
                  <p className="mt-2 text-xs text-cyan-900/65">{ticket.ticketCategory}</p>
                  {ticket.ticketDescription ? (
                    <p className="mx-auto mt-2 max-w-lg text-xs text-slate-700">{ticket.ticketDescription}</p>
                  ) : null}
                  <p className="text-xs text-cyan-900/55">Ingresso {index + 1} de {allTickets.length}</p>
                </div>

                <div className="flex flex-col items-center">
                  {qrImages[ticket.id] ? (
                    <img src={qrImages[ticket.id]} alt="QR Code" className="h-60 w-60 rounded-lg border border-cyan-300/45 bg-white p-2" />
                  ) : (
                    <div className="flex h-60 w-60 items-center justify-center rounded-lg border border-cyan-300/45 bg-white text-sm text-cyan-900/75">
                      Gerando QR Code...
                    </div>
                  )}
                  <p className="mt-3 max-w-sm break-all rounded-lg bg-cyan-50 px-3 py-2 text-center font-mono text-[11px] text-cyan-900/70">
                    {ticket.qrCode}
                  </p>
                </div>

                <div className="mt-4 rounded-xl border border-cyan-300/40 bg-cyan-50/80 p-3 text-sm text-cyan-900/80">
                  Apresente este QR Code na entrada. Válido para uso único.
                </div>
              </div>
            </article>
          ))}
        </div>

        <div className="mx-auto mt-8 flex max-w-4xl gap-4 print:hidden">
          <button
            onClick={() => navigate('/')}
            className="flex-1 rounded-xl border border-cyan-200/35 bg-cyan-50/80 py-4 text-sm font-black uppercase tracking-wide text-cyan-900 transition hover:bg-cyan-100"
          >
            Voltar ao início
          </button>
          <button
            onClick={() => navigate('/minha-conta')}
            className="flex-1 rounded-xl bg-cyan-400 py-4 text-sm font-black uppercase tracking-wide text-slate-950 transition hover:bg-cyan-300"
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


