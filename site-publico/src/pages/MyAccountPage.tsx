import { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import axios from 'axios';
import { PublicHeader } from '../components/PublicHeader';
import { API_BASE_URL } from '../lib/apiBase';

interface CustomerOrder {
  id: string;
  orderId: string;
  total: number;
  createdAt: string;
  Order: {
    id: string;
    status: string;
    total: number;
    OrderItem: Array<{
      quantity: number;
      Ticket: {
        name: string;
      };
      TicketInstance?: Array<{
        id: string;
        status?: string;
        usedCount?: number;
      }>;
    }>;
  };
}

export function MyAccountPage() {
  const navigate = useNavigate();
  const { customer, isAuthenticated, logout, updateProfile } = useAuth();
  const [orders, setOrders] = useState<CustomerOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [editMode, setEditMode] = useState(false);
  const [periodFilter, setPeriodFilter] = useState<'7' | '30' | '90' | 'ALL'>('30');
  const [formData, setFormData] = useState({
    name: '',
    phone: '',
    document: '',
  });

  const filteredOrders = orders.filter((order) => {
    if (periodFilter === 'ALL') return true;
    const days = Number(periodFilter);
    const orderDate = new Date(order.createdAt).getTime();
    const threshold = Date.now() - days * 24 * 60 * 60 * 1000;
    return orderDate >= threshold;
  });

  const paidOrders = filteredOrders.filter((o) => o.Order?.status === 'PAID').length;
  const pendingOrders = filteredOrders.filter((o) => o.Order?.status === 'PENDING').length;
  const totalTickets = filteredOrders.reduce(
    (acc, o) => acc + (o.Order?.OrderItem || []).reduce((sum, i) => sum + i.quantity, 0),
    0
  );
  const avgTicket =
    filteredOrders.length > 0 ? filteredOrders.reduce((acc, o) => acc + o.total, 0) / filteredOrders.length : 0;

  const getStepClass = (active: boolean) =>
    active
      ? 'border-cyan-500 bg-cyan-500 text-white'
      : 'border-cyan-300/50 bg-white text-cyan-700';

  const getTimelineState = (order: CustomerOrder['Order']) => {
    const status = order?.status || 'PENDING';
    if (status === 'CANCELED') return { paid: false, issued: false, used: false };

    const instances = (order?.OrderItem || []).flatMap((item) => item.TicketInstance || []);
    const hasInstances = instances.length > 0;
    const hasUsedInstance = instances.some(
      (instance) =>
        String(instance.status || '').toUpperCase() === 'USED' ||
        Number(instance.usedCount || 0) > 0
    );

    if (status === 'PAID') {
      return { paid: true, issued: hasInstances, used: hasUsedInstance };
    }
    return { paid: false, issued: false, used: false };
  };

  const getUsageSummary = (order: CustomerOrder['Order']) => {
    const instances = (order?.OrderItem || []).flatMap((item) => item.TicketInstance || []);
    const total = instances.length;
    const used = instances.filter(
      (instance) =>
        String(instance.status || '').toUpperCase() === 'USED' ||
        Number(instance.usedCount || 0) > 0
    ).length;
    return { used, total };
  };

  useEffect(() => {
    if (!isAuthenticated) {
      navigate('/login');
      return;
    }

    if (customer) {
      setFormData({
        name: customer.name,
        phone: customer.phone || '',
        document: customer.document || '',
      });
    }

    loadOrders();
  }, [isAuthenticated, customer, navigate]);

  const loadOrders = async () => {
    try {
      const API_KEY = import.meta.env.VITE_API_KEY;
      const token = localStorage.getItem('@AquaTicket:token');

      const response = await axios.get(`${API_BASE_URL}/api/public/orders`, {
        headers: {
          'x-api-key': API_KEY,
          Authorization: `Bearer ${token}`,
        },
      });

      setOrders(response.data);
    } catch (error) {
      console.error('Erro ao carregar pedidos:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleUpdateProfile = async (e: React.FormEvent) => {
    e.preventDefault();

    try {
      await updateProfile({
        name: formData.name,
        phone: formData.phone,
        document: formData.document,
      } as any);
      setEditMode(false);
      alert('Perfil atualizado com sucesso!');
    } catch (error: any) {
      alert(error.message || 'Erro ao atualizar perfil');
    }
  };

  const getStatusBadge = (status: string) => {
    const classes: Record<string, string> = {
      PENDING: 'border-amber-300/45 bg-amber-50/90 text-amber-800',
      PAID: 'border-emerald-300/45 bg-emerald-50/90 text-emerald-800',
      CANCELED: 'border-rose-300/45 bg-rose-50/90 text-rose-800',
    };

    const labels: Record<string, string> = {
      PENDING: 'Pendente',
      PAID: 'Pago',
      CANCELED: 'Cancelado',
    };

    return (
      <span className={`rounded-full border px-3 py-1 text-xs font-bold ${classes[status] || classes.PENDING}`}>
        {labels[status] || labels.PENDING}
      </span>
    );
  };

  if (!customer) return null;

  return (
    <div className="public-shell min-h-screen text-slate-800">
      <PublicHeader
        title="Minha conta"
        subtitle="Gerencie perfil e histórico de pedidos"
        backTo="/"
        backLabel="Voltar"
        rightContent={
          <button onClick={logout} className="public-top-link public-top-link--muted">
            Sair
          </button>
        }
      />

      <div className="container mx-auto px-4 py-10">
        <section className="mb-8 rounded-2xl border border-cyan-300/45 bg-white/90 p-6 shadow-2xl shadow-cyan-200/60">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.14em] text-cyan-700">Area do cliente</p>
              <h2 className="mt-1 text-2xl font-black text-cyan-900">Bem-vindo, {customer.name.split(' ')[0]}</h2>
              <p className="mt-1 text-sm text-slate-700">Acompanhe pedidos, ingressos e dados do seu perfil em tempo real.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link to="/" className="rounded-xl border border-cyan-300/50 bg-white px-4 py-2 text-xs font-bold uppercase tracking-wide text-cyan-800 transition hover:bg-cyan-50">
                Ver catalogo
              </Link>
              <Link to="/" className="rounded-xl bg-cyan-500 px-4 py-2 text-xs font-black uppercase tracking-wide text-white transition hover:bg-cyan-600">
                Comprar ingressos
              </Link>
            </div>
          </div>
          <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-cyan-300/45 bg-cyan-50/80 p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-cyan-700">Pedidos pagos</p>
              <p className="mt-1 text-2xl font-black text-cyan-900">{paidOrders}</p>
            </div>
            <div className="rounded-xl border border-amber-300/45 bg-amber-50/80 p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-amber-700">Pendentes</p>
              <p className="mt-1 text-2xl font-black text-amber-800">{pendingOrders}</p>
            </div>
            <div className="rounded-xl border border-emerald-300/45 bg-emerald-50/80 p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-emerald-700">Ingressos emitidos</p>
              <p className="mt-1 text-2xl font-black text-emerald-800">{totalTickets}</p>
            </div>
            <div className="rounded-xl border border-indigo-300/45 bg-indigo-50/80 p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-indigo-700">Ticket medio</p>
              <p className="mt-1 text-2xl font-black text-indigo-800">R$ {avgTicket.toFixed(2)}</p>
            </div>
          </div>
        </section>

        <div className="grid grid-cols-1 gap-8 lg:grid-cols-3">
          <section className="lg:col-span-1">
            <div className="rounded-2xl border border-cyan-300/45 bg-white/90 p-6 shadow-2xl shadow-cyan-200/60">
              <div className="mb-5 flex items-center justify-between">
                <h2 className="text-xl font-black text-cyan-900">Perfil</h2>
                {!editMode && (
                  <button onClick={() => setEditMode(true)} className="text-sm font-bold text-cyan-700 hover:text-cyan-900">
                    Editar
                  </button>
                )}
              </div>

              {editMode ? (
                <form onSubmit={handleUpdateProfile} className="space-y-4">
                  <div>
                    <label className="mb-1 block text-sm font-semibold text-cyan-900">Nome</label>
                    <input
                      type="text"
                      name="name"
                      value={formData.name}
                      onChange={(e) => setFormData({ ...formData, [e.target.name]: e.target.value })}
                      className="w-full rounded-xl border border-cyan-300/50 bg-white px-3 py-2 text-cyan-900 outline-none ring-cyan-300 transition focus:ring"
                      required
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-sm font-semibold text-cyan-900">Telefone</label>
                    <input
                      type="tel"
                      name="phone"
                      value={formData.phone}
                      onChange={(e) => setFormData({ ...formData, [e.target.name]: e.target.value })}
                      className="w-full rounded-xl border border-cyan-300/50 bg-white px-3 py-2 text-cyan-900 outline-none ring-cyan-300 transition focus:ring"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-sm font-semibold text-cyan-900">CPF</label>
                    <input
                      type="text"
                      name="document"
                      value={formData.document}
                      onChange={(e) => setFormData({ ...formData, [e.target.name]: e.target.value })}
                      className="w-full rounded-xl border border-cyan-300/50 bg-white px-3 py-2 text-cyan-900 outline-none ring-cyan-300 transition focus:ring"
                      maxLength={14}
                    />
                  </div>

                  <div className="flex gap-2">
                    <button type="submit" className="flex-1 rounded-xl bg-cyan-400 py-2 font-bold text-slate-950 transition hover:bg-cyan-300">
                      Salvar
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditMode(false)}
                      className="flex-1 rounded-xl border border-cyan-200/35 bg-white/80 py-2 font-bold text-cyan-900 transition hover:bg-cyan-50"
                    >
                      Cancelar
                    </button>
                  </div>
                </form>
              ) : (
                <div className="space-y-3 text-sm">
                  <div>
                    <p className="text-cyan-900/60">Nome</p>
                    <p className="font-bold text-cyan-900">{customer.name}</p>
                  </div>
                  <div>
                    <p className="text-cyan-900/60">E-mail</p>
                    <p className="font-bold text-cyan-900">{customer.email}</p>
                  </div>
                  {customer.phone && (
                    <div>
                      <p className="text-cyan-900/60">Telefone</p>
                      <p className="font-bold text-cyan-900">{customer.phone}</p>
                    </div>
                  )}
                  {customer.document && (
                    <div>
                      <p className="text-cyan-900/60">CPF</p>
                      <p className="font-bold text-cyan-900">{customer.document}</p>
                    </div>
                  )}
                </div>
              )}

              <div className="mt-6 grid grid-cols-2 gap-3 border-t border-cyan-300/40 pt-5 text-center">
                <div className="rounded-xl border border-cyan-300/40 bg-cyan-100/10 p-3">
                  <p className="text-2xl font-black text-cyan-900">{customer.loyaltyPoints || 0}</p>
                  <p className="text-xs text-cyan-900/65">Pontos</p>
                </div>
                <div className="rounded-xl border border-cyan-300/40 bg-cyan-100/10 p-3">
                  <p className="text-xl font-black text-emerald-700">R$ {(customer.totalSpent || 0).toFixed(2)}</p>
                  <p className="text-xs text-cyan-900/65">Total gasto</p>
                </div>
              </div>
            </div>
          </section>

          <section className="lg:col-span-2">
            <div className="rounded-2xl border border-cyan-300/45 bg-white/90 p-6 shadow-2xl shadow-cyan-200/60">
              <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-xl font-black text-cyan-900">Meus pedidos</h2>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wide text-cyan-700">Periodo</span>
                  <select
                    value={periodFilter}
                    onChange={(e) => setPeriodFilter(e.target.value as '7' | '30' | '90' | 'ALL')}
                    className="rounded-lg border border-cyan-300/50 bg-white px-3 py-2 text-sm text-cyan-900 outline-none ring-cyan-300 focus:ring"
                  >
                    <option value="7">Ultimos 7 dias</option>
                    <option value="30">Ultimos 30 dias</option>
                    <option value="90">Ultimos 90 dias</option>
                    <option value="ALL">Todo periodo</option>
                  </select>
                </div>
              </div>

              {loading ? (
                <div className="py-12 text-center">
                  <div className="inline-block h-12 w-12 animate-spin rounded-full border-b-2 border-cyan-300" />
                  <p className="mt-4 text-cyan-900/80">Carregando pedidos...</p>
                </div>
              ) : filteredOrders.length === 0 ? (
                <div className="py-12 text-center">
                  <h3 className="text-xl font-black text-cyan-900">Nenhum pedido encontrado</h3>
                  <p className="mt-2 text-cyan-900/65">Nao encontramos pedidos para o periodo selecionado.</p>
                  <Link to="/" className="mt-5 inline-block rounded-xl bg-cyan-400 px-6 py-3 font-bold text-slate-950 transition hover:bg-cyan-300">
                    Comprar ingressos
                  </Link>
                </div>
              ) : (
                <div className="space-y-4">
                  {filteredOrders.map((customerOrder) => (
                    <article key={customerOrder.id} className="rounded-xl border border-cyan-300/40 bg-cyan-50/80 p-4">
                      <div className="mb-3 flex items-start justify-between gap-3">
                        <div>
                          <p className="font-black text-cyan-900">Pedido #{customerOrder.orderId.slice(0, 8)}</p>
                          <p className="text-sm text-cyan-900/60">
                            {new Date(customerOrder.createdAt).toLocaleDateString('pt-BR', {
                              day: '2-digit',
                              month: '2-digit',
                              year: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </p>
                        </div>
                        <div className="text-right">
                          {getStatusBadge(customerOrder.Order.status)}
                          <p className="mt-2 text-xl font-black text-cyan-700">R$ {customerOrder.total.toFixed(2)}</p>
                        </div>
                      </div>

                      {customerOrder.Order.status !== 'CANCELED' ? (
                        <div className="mb-3 flex flex-wrap items-center gap-2 text-[11px] font-semibold uppercase tracking-wide">
                          {(() => {
                            const state = getTimelineState(customerOrder.Order);
                            return (
                              <>
                                <span className={`rounded-full border px-2.5 py-1 ${getStepClass(state.paid)}`}>Pagamento</span>
                                <span className="text-cyan-500">→</span>
                                <span className={`rounded-full border px-2.5 py-1 ${getStepClass(state.issued)}`}>Emitido</span>
                                <span className="text-cyan-500">→</span>
                                <span className={`rounded-full border px-2.5 py-1 ${getStepClass(state.used)}`}>Utilizado</span>
                              </>
                            );
                          })()}
                        </div>
                      ) : (
                        <div className="mb-3 rounded-lg border border-rose-300/45 bg-rose-50 px-3 py-2 text-xs font-semibold uppercase tracking-wide text-rose-700">
                          Fluxo encerrado: pedido cancelado
                        </div>
                      )}

                      <div className="space-y-1 text-sm text-slate-700">
                        {customerOrder.Order.OrderItem.map((item, index) => (
                          <p key={`${customerOrder.id}-${index}`}>{item.quantity}x {item.Ticket.name}</p>
                        ))}
                      </div>

                      {(() => {
                        const usage = getUsageSummary(customerOrder.Order);
                        if (!usage.total) return null;
                        return (
                          <div className="mt-3 rounded-lg border border-cyan-300/40 bg-white px-3 py-2 text-xs font-semibold uppercase tracking-wide text-cyan-800">
                            Utilizados {usage.used}/{usage.total}
                          </div>
                        );
                      })()}

                      {customerOrder.Order.status === 'PAID' && (
                        <div className="mt-3 flex flex-wrap items-center gap-3 border-t border-cyan-300/40 pt-3">
                          <Link to={`/pedido/${customerOrder.orderId}`} className="text-sm font-bold text-cyan-700 hover:text-cyan-900">
                            Ver ingressos
                          </Link>
                          <Link
                            to={`/pedido/${customerOrder.orderId}`}
                            target="_blank"
                            rel="noreferrer"
                            className="rounded-lg border border-cyan-300/50 bg-white px-3 py-1.5 text-xs font-bold uppercase tracking-wide text-cyan-800 transition hover:bg-cyan-50"
                          >
                            Comprovante / PDF
                          </Link>
                        </div>
                      )}
                    </article>
                  ))}
                </div>
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}

