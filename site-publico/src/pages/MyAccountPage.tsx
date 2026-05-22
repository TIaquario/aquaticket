import { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import axios from 'axios';
import { PublicHeader } from '../components/PublicHeader';
import { API_BASE_URL } from '../lib/apiBase';
import { BRAND_MEMORY_SHORT } from '../lib/brandNarrative';

interface CustomerOrder {
  id: string;
  orderId: string;
  total: number;
  createdAt: string;
  Order: {
    id: string;
    status: string;
    total: number;
    Transaction?: Array<{
      fiscalData?: unknown;
    }>;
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

const parseVisitDateFromOrder = (order: CustomerOrder): string | null => {
  const txs = order?.Order?.Transaction as Array<{ fiscalData?: unknown }> | undefined;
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

const onlyDigits = (value: string) => value.replace(/\D/g, '');

const formatCpf = (value: string) => {
  const digits = onlyDigits(value).slice(0, 11);
  return digits
    .replace(/^(\d{3})(\d)/, '$1.$2')
    .replace(/^(\d{3})\.(\d{3})(\d)/, '$1.$2.$3')
    .replace(/\.(\d{3})(\d)/, '.$1-$2');
};

const formatPhoneBr = (value: string) => {
  const digits = onlyDigits(value).slice(0, 11);
  if (digits.length <= 10) {
    return digits
      .replace(/^(\d{2})(\d)/, '($1) $2')
      .replace(/(\d{4})(\d)/, '$1-$2');
  }
  return digits
    .replace(/^(\d{2})(\d)/, '($1) $2')
    .replace(/(\d{5})(\d)/, '$1-$2');
};

const isValidCpf = (value: string) => {
  const cpf = onlyDigits(value);
  if (cpf.length !== 11) return false;
  if (/^(\d)\1{10}$/.test(cpf)) return false;

  let sum = 0;
  for (let i = 0; i < 9; i += 1) sum += Number(cpf[i]) * (10 - i);
  let first = (sum * 10) % 11;
  if (first === 10) first = 0;
  if (first !== Number(cpf[9])) return false;

  sum = 0;
  for (let i = 0; i < 10; i += 1) sum += Number(cpf[i]) * (11 - i);
  let second = (sum * 10) % 11;
  if (second === 10) second = 0;
  return second === Number(cpf[10]);
};

const isTicketInstanceUsed = (instance: { status?: string; usedCount?: number }) =>
  String(instance.status || '').toUpperCase() === 'USED' || Number(instance.usedCount || 0) > 0;

const isTicketInstanceActive = (instance: { status?: string; usedCount?: number }) =>
  String(instance.status || '').toUpperCase() !== 'INVALID';

const getOrderDisplayTotal = (order: CustomerOrder) =>
  Number(order?.Order?.total ?? order?.total ?? 0);

const getOrderActiveQuantity = (order: CustomerOrder) =>
  (order.Order?.OrderItem || []).reduce((sum, item) => {
    const instances = item.TicketInstance || [];
    if (instances.length > 0) {
      return sum + instances.filter(isTicketInstanceActive).length;
    }
    return sum + Math.max(0, Number(item.quantity || 0));
  }, 0);

const getOrderDisplayStatus = (order: CustomerOrder) => {
  const total = getOrderDisplayTotal(order);
  const activeQty = getOrderActiveQuantity(order);
  if (order.Order?.status === 'CANCELED') return 'CANCELED';
  if (total <= 0 && activeQty <= 0) return 'CANCELED';
  return order.Order?.status || 'PENDING';
};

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
  const [uiNotice, setUiNotice] = useState<string>('');
  const [retryingOrderId, setRetryingOrderId] = useState<string | null>(null);

  const filteredOrders = orders.filter((order) => {
    if (periodFilter === 'ALL') return true;
    const days = Number(periodFilter);
    const orderDate = new Date(order.createdAt).getTime();
    const threshold = Date.now() - days * 24 * 60 * 60 * 1000;
    return orderDate >= threshold;
  });

  const paidOrders = filteredOrders.filter((o) => getOrderDisplayStatus(o) === 'PAID').length;
  const pendingOrders = filteredOrders.filter((o) => getOrderDisplayStatus(o) === 'PENDING').length;
  const totalTickets = filteredOrders.reduce((acc, o) => acc + getOrderActiveQuantity(o), 0);
  const avgTicket =
    filteredOrders.length > 0
      ? filteredOrders.reduce((acc, o) => acc + getOrderDisplayTotal(o), 0) / filteredOrders.length
      : 0;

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
    const instances = (order?.OrderItem || [])
      .flatMap((item) => item.TicketInstance || [])
      .filter(isTicketInstanceActive);
    const total = instances.length;
    const used = instances.filter(isTicketInstanceUsed).length;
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

  useEffect(() => {
    if (!uiNotice) return;
    const timer = window.setTimeout(() => setUiNotice(''), 3500);
    return () => window.clearTimeout(timer);
  }, [uiNotice]);

  const loadOrders = async () => {
    try {
      const API_KEY = import.meta.env.VITE_API_KEY;
      const token = localStorage.getItem('@AquaTicket:token');

      const response = await axios.get(`${API_BASE_URL}/api/public/orders`, {
        headers: {
          ...(API_KEY ? { 'x-api-key': API_KEY } : {}),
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
      if (formData.document && !isValidCpf(formData.document)) {
        setUiNotice('CPF inválido. Confira os números informados.');
        return;
      }
      await updateProfile({
        name: formData.name,
        phone: formatPhoneBr(formData.phone),
        document: formatCpf(formData.document),
      });
      setEditMode(false);
      setUiNotice('Perfil atualizado com sucesso!');
    } catch (error: unknown) {
      setUiNotice((error as { message?: string })?.message || 'Erro ao atualizar perfil');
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

  const retryPendingPayment = async (orderId: string, paymentMethod?: 'PIX' | 'CREDIT' | 'DEBIT') => {
    try {
      setRetryingOrderId(orderId);
      const API_KEY = import.meta.env.VITE_API_KEY;
      const token = localStorage.getItem('@AquaTicket:token');

      await axios.post(
        `${API_BASE_URL}/api/public/orders/${orderId}/retry-payment`,
        paymentMethod ? { paymentMethod } : {},
        {
          headers: {
            ...(API_KEY ? { 'x-api-key': API_KEY } : {}),
            Authorization: `Bearer ${token}`,
          },
        }
      );

      setUiNotice(
        paymentMethod
          ? `Pagamento reaberto com ${paymentMethod === 'PIX' ? 'PIX' : paymentMethod === 'CREDIT' ? 'cartao de credito' : 'cartao de debito'}.`
          : 'Pagamento pendente reaberto com sucesso.'
      );
      navigate(`/sucesso/${orderId}`);
    } catch (error: unknown) {
      const payload =
        (error as { response?: { data?: { error?: string; details?: string; message?: string } } })?.response?.data;
      const message =
        payload?.error ||
        payload?.details ||
        payload?.message ||
        (error as { message?: string })?.message ||
        'Nao foi possivel reabrir o pagamento pendente.';
      setUiNotice(message);
    } finally {
      setRetryingOrderId(null);
    }
  };

  if (!customer) return null;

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
        title="Minha conta"
        subtitle="Seu histórico de experiências, ingressos e momentos especiais"
        backTo="/"
        backLabel="Voltar"
        rightContent={
          <button onClick={logout} className="public-top-link public-top-link--muted">
            Sair
          </button>
        }
      />

      <div className="container mx-auto px-4 py-10">
        <section className="public-panel mb-8 rounded-2xl border border-cyan-300/45 bg-white/90 p-6 shadow-2xl shadow-cyan-200/60">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.14em] text-cyan-700">Área do cliente</p>
              <h2 className="mt-1 text-2xl font-black text-cyan-900">Bem-vindo, {customer.name.split(' ')[0]}</h2>
              <p className="mt-1 max-w-2xl text-sm text-slate-700">
                Aqui ficam guardados os pedidos, os ingressos e as lembranças que começaram com um passeio em família.
              </p>
              <p className="mt-3 text-xs font-semibold uppercase tracking-[0.18em] text-cyan-700">
                {BRAND_MEMORY_SHORT}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link to="/" className="public-action rounded-xl border border-cyan-300/50 bg-white px-4 py-2 text-xs font-bold uppercase tracking-wide text-cyan-800 transition hover:bg-cyan-50">
                Ver catálogo
              </Link>
              <Link to="/" className="public-action rounded-xl bg-cyan-500 px-4 py-2 text-xs font-black uppercase tracking-wide text-white transition hover:bg-cyan-600">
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
              <p className="text-xs font-semibold uppercase tracking-wide text-indigo-700">Ticket médio</p>
              <p className="mt-1 text-2xl font-black text-indigo-800">R$ {avgTicket.toFixed(2)}</p>
            </div>
          </div>
        </section>

        <div className="grid grid-cols-1 gap-8 lg:grid-cols-3">
          <section className="lg:col-span-1">
            <div className="public-panel rounded-2xl border border-cyan-300/45 bg-white/90 p-6 shadow-2xl shadow-cyan-200/60">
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
                      className="public-input w-full rounded-xl border border-cyan-300/50 bg-white px-3 py-2 text-cyan-900 outline-none ring-cyan-300 transition focus:ring"
                      required
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-sm font-semibold text-cyan-900">Telefone</label>
                    <input
                      type="tel"
                      name="phone"
                      value={formData.phone}
                      onChange={(e) => setFormData({ ...formData, [e.target.name]: formatPhoneBr(e.target.value) })}
                      className="public-input w-full rounded-xl border border-cyan-300/50 bg-white px-3 py-2 text-cyan-900 outline-none ring-cyan-300 transition focus:ring"
                      placeholder="(99) 99999-9999"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-sm font-semibold text-cyan-900">CPF</label>
                    <input
                      type="text"
                      name="document"
                      value={formData.document}
                      onChange={(e) => setFormData({ ...formData, [e.target.name]: formatCpf(e.target.value) })}
                      className="public-input w-full rounded-xl border border-cyan-300/50 bg-white px-3 py-2 text-cyan-900 outline-none ring-cyan-300 transition focus:ring"
                      maxLength={14}
                      placeholder="000.000.000-00"
                    />
                  </div>

                  <div className="flex gap-2">
                    <button type="submit" className="public-action flex-1 rounded-xl bg-cyan-400 py-2 font-bold text-slate-950 transition hover:bg-cyan-300">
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
                      <p className="font-bold text-cyan-900">{formatPhoneBr(customer.phone)}</p>
                    </div>
                  )}
                  {customer.document && (
                    <div>
                      <p className="text-cyan-900/60">CPF</p>
                      <p className="font-bold text-cyan-900">{formatCpf(customer.document)}</p>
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
            <div className="public-panel rounded-2xl border border-cyan-300/45 bg-white/90 p-6 shadow-2xl shadow-cyan-200/60">
              <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-xl font-black text-cyan-900">Meus pedidos</h2>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wide text-cyan-700">Período</span>
                  <select
                    value={periodFilter}
                    onChange={(e) => setPeriodFilter(e.target.value as '7' | '30' | '90' | 'ALL')}
                    className="public-input rounded-lg border border-cyan-300/50 bg-white px-3 py-2 text-sm text-cyan-900 outline-none ring-cyan-300 focus:ring"
                  >
                    <option value="7">Últimos 7 dias</option>
                    <option value="30">Últimos 30 dias</option>
                    <option value="90">Últimos 90 dias</option>
                    <option value="ALL">Todo período</option>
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
                      {(() => {
                        const displayStatus = getOrderDisplayStatus(customerOrder);
                        const displayTotal = getOrderDisplayTotal(customerOrder);
                        const visibleItems = customerOrder.Order.OrderItem
                          .map((item) => {
                            const instances = item.TicketInstance || [];
                            const quantity =
                              instances.length > 0
                                ? instances.filter(isTicketInstanceActive).length
                                : Math.max(0, Number(item.quantity || 0));
                            return { item, quantity };
                          })
                          .filter((entry) => entry.quantity > 0);
                        return (
                          <>
                      <div className="mb-3 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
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
                          {(() => {
                            const visitDate = parseVisitDateFromOrder(customerOrder);
                            if (!visitDate) return null;
                            const [year, month, day] = visitDate.split('-');
                            const displayStatus = getOrderDisplayStatus(customerOrder);
                            const isCanceled = displayStatus === 'CANCELED';
                            return (
                              <div className="mt-1">
                                <span
                                  className={`inline-flex items-center gap-2 rounded-full px-2.5 py-1 text-[11px] font-black uppercase tracking-wide ${
                                    isCanceled
                                      ? 'border border-slate-300/70 bg-slate-100 text-slate-700'
                                      : 'border border-emerald-300/60 bg-emerald-50 text-emerald-800'
                                  }`}
                                >
                                  <span
                                    className={`inline-block h-1.5 w-1.5 rounded-full ${
                                      isCanceled ? 'bg-slate-500' : 'bg-emerald-500'
                                    }`}
                                  />
                                  {isCanceled ? 'Data de visita (histórico)' : 'Data ativa'}: {day}/{month}/{year}
                                </span>
                              </div>
                            );
                          })()}
                        </div>
                        <div className="sm:text-right">
                          {getStatusBadge(displayStatus)}
                          <p className="mt-2 text-xl font-black text-cyan-700">R$ {displayTotal.toFixed(2)}</p>
                        </div>
                      </div>

                      {displayStatus !== 'CANCELED' ? (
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
                        {visibleItems.length > 0 ? (
                          visibleItems.map((entry, index) => (
                            <p key={`${customerOrder.id}-${index}`}>{entry.quantity}x {entry.item.Ticket.name}</p>
                          ))
                        ) : (
                          <p>Nenhum ingresso ativo neste pedido.</p>
                        )}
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

                      {displayStatus === 'PAID' && (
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

                      {displayStatus === 'PENDING' && (
                        <div className="mt-3 border-t border-cyan-300/40 pt-3">
                          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-amber-800">
                            Ação para pedido pendente
                          </p>
                          <div className="grid grid-cols-1 gap-2 sm:flex sm:flex-wrap">
                            <button
                              type="button"
                              onClick={() => retryPendingPayment(customerOrder.orderId)}
                              disabled={retryingOrderId === customerOrder.orderId}
                              className="rounded-lg bg-amber-400 px-3 py-2 text-xs font-bold uppercase tracking-wide text-amber-950 transition hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-60"
                            >
                              {retryingOrderId === customerOrder.orderId ? 'Processando...' : 'Tentar novamente'}
                            </button>
                            <button
                              type="button"
                              onClick={() => retryPendingPayment(customerOrder.orderId, 'PIX')}
                              disabled={retryingOrderId === customerOrder.orderId}
                              className="rounded-lg border border-cyan-300/50 bg-white px-3 py-2 text-xs font-bold uppercase tracking-wide text-cyan-800 transition hover:bg-cyan-50 disabled:cursor-not-allowed disabled:opacity-60"
                            >
                              Pagar com PIX
                            </button>
                            <button
                              type="button"
                              onClick={() => retryPendingPayment(customerOrder.orderId, 'CREDIT')}
                              disabled={retryingOrderId === customerOrder.orderId}
                              className="rounded-lg border border-cyan-300/50 bg-white px-3 py-2 text-xs font-bold uppercase tracking-wide text-cyan-800 transition hover:bg-cyan-50 disabled:cursor-not-allowed disabled:opacity-60"
                            >
                              Cartão de crédito
                            </button>
                            <button
                              type="button"
                              onClick={() => retryPendingPayment(customerOrder.orderId, 'DEBIT')}
                              disabled={retryingOrderId === customerOrder.orderId}
                              className="rounded-lg border border-cyan-300/50 bg-white px-3 py-2 text-xs font-bold uppercase tracking-wide text-cyan-800 transition hover:bg-cyan-50 disabled:cursor-not-allowed disabled:opacity-60"
                            >
                              Cartão de débito
                            </button>
                          </div>
                        </div>
                      )}
                          </>
                        );
                      })()}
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

