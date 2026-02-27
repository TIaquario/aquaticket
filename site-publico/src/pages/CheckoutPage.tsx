import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import type { CartItem } from '../App';
import axios from 'axios';
import { PublicHeader } from '../components/PublicHeader';
import { getCurrentPublicTheme, resolvePublicTicketImage } from '../utils/publicTheme';
import { usePublicOperationalStatus } from '../hooks/usePublicOperationalStatus';
import { API_BASE_URL } from '../lib/apiBase';

interface CheckoutPageProps {
  cart: CartItem[];
  total: number;
  clearCart: () => void;
  removeFromCart: (ticketId: string) => void;
  visitDate: string;
}

export function CheckoutPage({ cart, total, clearCart, removeFromCart, visitDate }: CheckoutPageProps) {
  const navigate = useNavigate();
  const { isAuthenticated, customer } = useAuth();
  const [loading, setLoading] = useState(false);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<'PIX' | 'CREDIT' | 'DEBIT'>('PIX');
  const [imageErrors, setImageErrors] = useState<Record<string, boolean>>({});
  const { operationalStatus } = usePublicOperationalStatus(visitDate);
  const publicTheme = getCurrentPublicTheme();

  useEffect(() => {
    if (!isAuthenticated) {
      alert('Você precisa fazer login para finalizar a compra.');
      navigate('/login');
    }
  }, [isAuthenticated, navigate]);

  const handleSubmit = async () => {
    if (!operationalStatus.isOpen) {
      alert(operationalStatus.message || 'Vendas online indisponiveis no momento.');
      return;
    }

    if (cart.length === 0) {
      alert('Carrinho vazio!');
      return;
    }

    if (!acceptedTerms) {
      alert('Você precisa aceitar os termos antes de continuar.');
      return;
    }

    setLoading(true);

    try {
      const API_KEY = import.meta.env.VITE_API_KEY;
      const token = localStorage.getItem('@AquaTicket:token');

      const response = await axios.post(
        `${API_BASE_URL}/api/public/purchase`,
        {
          tickets: cart.map((item) => ({
            ticketId: item.id,
            quantity: item.quantity,
          })),
          paymentMethod,
          visitDate,
        },
        {
          headers: {
            'x-api-key': API_KEY,
            Authorization: `Bearer ${token}`,
          },
        }
      );

      clearCart();
      navigate(`/sucesso/${response.data.orderId}`, {
        state: { orderData: response.data },
      });
    } catch (error: any) {
      console.error('Erro ao processar pedido:', error);
      const apiError =
        error?.response?.data?.error ||
        error?.response?.data?.details ||
        error?.response?.data?.message ||
        error?.message ||
        'Falha desconhecida';
      alert('Erro ao processar pedido: ' + apiError);
    } finally {
      setLoading(false);
    }
  };

    if (cart.length === 0 || !customer) {
    return (
      <div className="public-shell flex min-h-screen items-center justify-center px-4 py-12 text-slate-800">
        <div className="w-full max-w-xl rounded-2xl border border-cyan-300/45 bg-white/90 p-10 text-center shadow-2xl shadow-cyan-200/60">
          <h2 className="text-3xl font-black text-cyan-900">{!customer ? 'Faça login' : 'Carrinho vazio'}</h2>
          <p className="mt-3 text-slate-700">
            {!customer
              ? 'Você precisa estar logado para finalizar a compra.'
              : 'Adicione ingressos antes de finalizar o pagamento.'}
          </p>
          <button
            onClick={() => navigate(customer ? '/' : '/login')}
            className="mt-6 rounded-xl bg-cyan-400 px-8 py-3 text-sm font-black uppercase tracking-wide text-slate-950 transition hover:bg-cyan-300"
          >
            {customer ? 'Voltar para ingressos' : 'Fazer login'}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="public-shell min-h-screen text-slate-800">
      <PublicHeader
        title="Finalizar compra"
        subtitle="Confirme seus dados e conclua o pagamento"
        backTo="/"
        backLabel="Voltar"
        operationalNotice={operationalStatus}
      />

      <div className="container mx-auto px-4 py-10">
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-3">
          <section className="lg:col-span-2">
            <div className="rounded-2xl border border-cyan-300/45 bg-white/90 p-8 shadow-2xl shadow-cyan-200/60">
              <h2 className="text-2xl font-black text-cyan-900">Seus dados</h2>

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
                <div className="mt-4 rounded-xl border border-cyan-300/50 bg-cyan-100/10 p-4">
                  <div className="grid gap-2 sm:grid-cols-3">
                    <button
                      type="button"
                      onClick={() => setPaymentMethod('PIX')}
                      className={`rounded-lg border px-3 py-2 text-sm font-bold transition ${
                        paymentMethod === 'PIX'
                          ? 'border-cyan-600 bg-cyan-500 text-white'
                          : 'border-cyan-300 bg-white text-cyan-900 hover:bg-cyan-50'
                      }`}
                    >
                      PIX
                    </button>
                    <button
                      type="button"
                      onClick={() => setPaymentMethod('CREDIT')}
                      className={`rounded-lg border px-3 py-2 text-sm font-bold transition ${
                        paymentMethod === 'CREDIT'
                          ? 'border-cyan-600 bg-cyan-500 text-white'
                          : 'border-cyan-300 bg-white text-cyan-900 hover:bg-cyan-50'
                      }`}
                    >
                      Credito
                    </button>
                    <button
                      type="button"
                      onClick={() => setPaymentMethod('DEBIT')}
                      className={`rounded-lg border px-3 py-2 text-sm font-bold transition ${
                        paymentMethod === 'DEBIT'
                          ? 'border-cyan-600 bg-cyan-500 text-white'
                          : 'border-cyan-300 bg-white text-cyan-900 hover:bg-cyan-50'
                      }`}
                    >
                      Debito
                    </button>
                  </div>
                  <div className="mt-3 text-sm text-cyan-900/80">
                    Metodo selecionado:{' '}
                    <span className="font-bold">
                      {paymentMethod === 'PIX' ? 'PIX' : paymentMethod === 'CREDIT' ? 'Cartao de Credito' : 'Cartao de Debito'}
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
                onClick={handleSubmit}
                disabled={loading || !operationalStatus.isOpen}
                className="mt-6 w-full rounded-xl bg-emerald-400 py-4 text-lg font-black text-emerald-950 transition hover:bg-emerald-300 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {loading
                  ? 'Processando...'
                  : operationalStatus.isOpen
                  ? `Pagar R$ ${total.toFixed(2)}`
                  : 'Vendas online pausadas'}
              </button>
            </div>
          </section>

          <aside className="lg:col-span-1">
            <div className="sticky top-28 rounded-2xl border border-cyan-300/45 bg-white/95 p-6 shadow-2xl shadow-cyan-200/60">
              <h3 className="text-xl font-black text-cyan-900">Resumo do pedido</h3>

              <div className="mt-4 space-y-3">
                {cart.map((item) => (
                  <div key={item.id} className="rounded-xl border border-cyan-200/45 bg-cyan-50/80 p-3">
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
                <div className="flex items-center justify-between text-2xl font-black">
                  <span className="text-cyan-900">Total</span>
                  <span className="text-emerald-300">R$ {total.toFixed(2)}</span>
                </div>
              </div>

              <div className="mt-5 rounded-xl border border-amber-300/45 bg-amber-50/90 p-3 text-xs text-amber-800">
                Após o pagamento, seus ingressos ficam disponíveis em poucos segundos.
              </div>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}


