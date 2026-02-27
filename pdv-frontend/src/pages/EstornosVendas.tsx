import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import {
  PAYMENT_METHOD_LABEL,
  normalizePaymentMethod,
  type PaymentMethodCanonical,
} from '../utils/paymentMethod';
import { apiUrl } from '../lib/apiBase';

interface TicketInstance {
  id: string;
  status: string;
}

interface OrderItem {
  id: string;
  quantity: number;
  price: number;
  ticket?: { id: string; name: string };
  Ticket?: { id: string; name: string };
  TicketInstance?: TicketInstance[];
  ticketInstances?: TicketInstance[];
}

interface Transaction {
  paymentMethod: string;
  fiscalData?: Record<string, unknown> | null;
}

interface Order {
  id: string;
  status: 'PAID' | 'CANCELED' | string;
  total: number;
  createdAt: string;
  canceledAt?: string | null;
  cancelReason?: string | null;
  items: OrderItem[];
  transactions: Transaction[];
  user?: {
    id: string;
    name: string;
    email: string;
  } | null;
}

const card = 'bg-white rounded-xl border border-slate-200 shadow-sm p-5';
const input = 'w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 outline-none';
const toNumber = (value: unknown): number => {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
};

export function EstornosVendas() {
  const { token, user, logout } = useAuth();
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [selected, setSelected] = useState<Order | null>(null);
  const [reason, setReason] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [partialQuantities, setPartialQuantities] = useState<Record<string, number>>({});
  const [processing, setProcessing] = useState(false);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [operatorFilter, setOperatorFilter] = useState('TODOS');
  const [paymentFilter, setPaymentFilter] = useState<PaymentMethodCanonical | 'TODOS'>('TODOS');

  const notify = (type: 'success' | 'error', text: string) => {
    setNotice({ type, text });
    window.setTimeout(() => setNotice(null), 4500);
  };

  const normalizeOrder = (raw: any): Order => ({
    ...raw,
    total: toNumber(raw?.total),
    items: raw.OrderItem || raw.items || [],
    transactions: raw.Transaction || raw.transactions || [],
    user: raw.User || raw.user || null,
  });

  const loadOrders = async () => {
    if (!token) return;
    setLoading(true);
    try {
      const query = user?.role === 'ADMIN' ? '?limit=180&all=true' : '?limit=180';
      const response = await fetch(apiUrl(`/orders/recent${query}`), {
        headers: { Authorization: `Bearer ${token}` },
      });

      if (response.status === 401) {
        logout();
        return;
      }
      if (!response.ok) throw new Error('Falha ao carregar vendas para estorno');

      const data = await response.json();
      setOrders((Array.isArray(data) ? data : []).map(normalizeOrder));
    } catch (error) {
      notify('error', (error as Error).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const now = new Date();
    const end = now.toISOString().slice(0, 10);
    const startRef = new Date(now);
    startRef.setDate(now.getDate() - 30);
    const start = startRef.toISOString().slice(0, 10);
    setStartDate(start);
    setEndDate(end);
  }, []);

  useEffect(() => {
    loadOrders().catch(() => undefined);
  }, [token, user?.role]);

  const inDateRange = (value?: string | null) => {
    if (!startDate || !endDate) return true;
    if (!value) return false;
    const dateOnly = value.slice(0, 10);
    return dateOnly >= startDate && dateOnly <= endDate;
  };

  const getOrderPaymentMethods = (order: Order): PaymentMethodCanonical[] =>
    Array.from(
      new Set(
        (order.transactions || [])
          .map((tx) => normalizePaymentMethod(tx.paymentMethod))
          .filter(Boolean)
      )
    );

  const getOrderPaymentMethodsLabel = (order: Order) =>
    getOrderPaymentMethods(order).map((method) => PAYMENT_METHOD_LABEL[method]).join(', ') || '-';

  const paidOrders = useMemo(
    () => orders.filter((o) => o.status === 'PAID' && inDateRange(o.createdAt)),
    [orders, startDate, endDate]
  );
  const canceledOrders = useMemo(
    () => orders.filter((o) => o.status === 'CANCELED' && inDateRange(o.canceledAt || o.createdAt)),
    [orders, startDate, endDate]
  );

  const operators = useMemo(() => {
    const values = new Set<string>();
    [...paidOrders, ...canceledOrders].forEach((order) => {
      if (order.user?.name) values.add(order.user.name);
    });
    return Array.from(values).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [paidOrders, canceledOrders]);

  const paymentMethods = useMemo<PaymentMethodCanonical[]>(() => {
    const values = new Set<PaymentMethodCanonical>();
    [...paidOrders, ...canceledOrders].forEach((order) => {
      getOrderPaymentMethods(order).forEach((method) => values.add(method));
    });
    return Array.from(values).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [paidOrders, canceledOrders]);

  const filteredPaidOrders = useMemo(
    () =>
      paidOrders.filter((order) => {
        const byOperator =
          operatorFilter === 'TODOS' ||
          (order.user?.name || '').trim().toLowerCase() === operatorFilter.trim().toLowerCase();
        const byPayment =
          paymentFilter === 'TODOS' || getOrderPaymentMethods(order).includes(paymentFilter);
        return byOperator && byPayment;
      }),
    [paidOrders, operatorFilter, paymentFilter]
  );

  const filteredCanceledOrders = useMemo(
    () =>
      canceledOrders.filter((order) => {
        const byOperator =
          operatorFilter === 'TODOS' ||
          (order.user?.name || '').trim().toLowerCase() === operatorFilter.trim().toLowerCase();
        const byPayment =
          paymentFilter === 'TODOS' || getOrderPaymentMethods(order).includes(paymentFilter);
        return byOperator && byPayment;
      }),
    [canceledOrders, operatorFilter, paymentFilter]
  );

  const cancellationHistory = useMemo(() => {
    const entries: Array<{
      id: string;
      orderId: string;
      type: 'TOTAL' | 'PARCIAL';
      createdAt: string;
      canceledAt: string;
      reason: string;
      amount: number;
      operator: string;
      paymentMethods: string[];
    }> = [];

    filteredCanceledOrders.forEach((order) => {
      entries.push({
        id: `${order.id}_TOTAL`,
        orderId: order.id,
        type: 'TOTAL',
        createdAt: order.createdAt,
        canceledAt: order.canceledAt || order.createdAt,
        reason: order.cancelReason || '-',
        amount: toNumber(order.total),
        operator: order.user?.name || '-',
        paymentMethods: getOrderPaymentMethods(order),
      });
    });

    filteredPaidOrders.forEach((order) => {
      const tx = (order.transactions || []).find(
        (item) =>
          item.fiscalData &&
          typeof item.fiscalData === 'object' &&
          Array.isArray((item.fiscalData as Record<string, unknown>).partialCancellations)
      );

      const events = tx?.fiscalData && typeof tx.fiscalData === 'object'
        ? ((tx.fiscalData as Record<string, unknown>).partialCancellations as any[])
        : [];

      events.forEach((event, idx) => {
        const at = String(event?.at || '');
        if (!inDateRange(at)) return;

        entries.push({
          id: `${order.id}_PARCIAL_${idx}`,
          orderId: order.id,
          type: 'PARCIAL',
          createdAt: order.createdAt,
          canceledAt: at || order.createdAt,
          reason: String(event?.reason || '-'),
          amount: toNumber(event?.amount),
          operator: order.user?.name || '-',
          paymentMethods: getOrderPaymentMethods(order),
        });
      });
    });

    return entries.sort((a, b) => b.canceledAt.localeCompare(a.canceledAt));
  }, [filteredCanceledOrders, filteredPaidOrders, startDate, endDate]);

  const kpis = useMemo(() => {
    const vendido = filteredPaidOrders.reduce((sum, o) => sum + toNumber(o.total), 0);
    const cancelado = filteredCanceledOrders.reduce((sum, o) => sum + toNumber(o.total), 0);
    return {
      paidCount: filteredPaidOrders.length,
      canceledCount: filteredCanceledOrders.length,
      vendido,
      cancelado,
      liquido: vendido - cancelado,
    };
  }, [filteredPaidOrders, filteredCanceledOrders]);

  const openModal = (order: Order) => {
    const initial: Record<string, number> = {};
    (order.items || []).forEach((item) => {
      initial[item.id] = 0;
    });
    setSelected(order);
    setReason('');
    setAdminPassword('');
    setPartialQuantities(initial);
  };

  const closeModal = () => {
    if (processing) return;
    setSelected(null);
    setReason('');
    setAdminPassword('');
    setPartialQuantities({});
  };

  const exportCsv = () => {
    const rows: string[] = [];
    rows.push(
      [
        'tipo_registro',
        'pedido',
        'status',
        'data_criacao',
        'data_cancelamento',
        'operador',
        'email_operador',
        'forma_pagamento',
        'valor_total',
        'motivo_cancelamento',
      ].join(',')
    );

    for (const order of filteredPaidOrders) {
      rows.push(
        [
          'ELEGIVEL_ESTORNO',
          order.id,
          order.status,
          order.createdAt,
          '',
          order.user?.name || '',
          order.user?.email || '',
          getOrderPaymentMethods(order).map((method) => PAYMENT_METHOD_LABEL[method]).join(' | '),
          toNumber(order.total).toFixed(2),
          '',
        ]
          .map((v) => `"${String(v).replace(/"/g, '""')}"`)
          .join(',')
      );
    }

    for (const order of filteredCanceledOrders) {
      rows.push(
        [
          'CANCELADA',
          order.id,
          order.status,
          order.createdAt,
          order.canceledAt || '',
          order.user?.name || '',
          order.user?.email || '',
          getOrderPaymentMethods(order).map((method) => PAYMENT_METHOD_LABEL[method]).join(' | '),
          toNumber(order.total).toFixed(2),
          order.cancelReason || '',
        ]
          .map((v) => `"${String(v).replace(/"/g, '""')}"`)
          .join(',')
      );
    }

    const csv = rows.join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `estornos_${startDate || 'inicio'}_${endDate || 'fim'}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.URL.revokeObjectURL(url);
    notify('success', 'CSV de estornos exportado.');
  };

  const getCancelableQty = (item: OrderItem) => {
    const instances = item.TicketInstance || item.ticketInstances || [];
    return instances.filter((instance) => instance.status === 'VALID').length;
  };

  const submitTotalCancel = async () => {
    if (!selected || !token) return;
    if (!reason.trim()) return notify('error', 'Informe o motivo do estorno total.');
    if (!adminPassword.trim()) return notify('error', 'Informe a senha gerencial.');

    setProcessing(true);
    try {
      const response = await fetch(apiUrl(`/orders/${selected.id}/cancel`), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          reason: reason.trim(),
          adminPassword: adminPassword.trim(),
        }),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Falha ao aplicar estorno total');

      notify('success', 'Estorno total aplicado com sucesso.');
      closeModal();
      await loadOrders();
    } catch (error) {
      notify('error', (error as Error).message);
    } finally {
      setProcessing(false);
    }
  };

  const submitPartialCancel = async () => {
    if (!selected || !token) return;
    if (!reason.trim()) return notify('error', 'Informe o motivo do estorno parcial.');
    if (!adminPassword.trim()) return notify('error', 'Informe a senha gerencial.');

    const items = (selected.items || [])
      .map((item) => ({
        orderItemId: item.id,
        quantity: Number(partialQuantities[item.id] || 0),
        max: getCancelableQty(item),
      }))
      .filter((item) => Number.isFinite(item.quantity) && item.quantity > 0);

    if (!items.length) return notify('error', 'Selecione ao menos um item para estorno parcial.');
    if (items.some((item) => item.quantity > item.max)) {
      return notify('error', 'Existe item com quantidade acima do permitido.');
    }

    setProcessing(true);
    try {
      const response = await fetch(apiUrl(`/orders/${selected.id}/cancel-items`), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          reason: reason.trim(),
          adminPassword: adminPassword.trim(),
          items: items.map((item) => ({
            orderItemId: item.orderItemId,
            quantity: item.quantity,
          })),
        }),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Falha ao aplicar estorno parcial');

      notify('success', 'Estorno parcial aplicado com sucesso.');
      closeModal();
      await loadOrders();
    } catch (error) {
      notify('error', (error as Error).message);
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 p-4 md:p-6 space-y-4">
      <section className={card}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Estornos e Cancelamentos</h1>
            <p className="text-sm text-slate-600">Gestão operacional de estorno total e parcial com trilha gerencial.</p>
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1">Início</label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1">Fim</label>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1">Operador</label>
              <select
                value={operatorFilter}
                onChange={(e) => setOperatorFilter(e.target.value)}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm min-w-[170px]"
              >
                <option value="TODOS">Todos</option>
                {operators.map((operator) => (
                  <option key={operator} value={operator}>
                    {operator}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1">Pagamento</label>
              <select
                value={paymentFilter}
                onChange={(e) => setPaymentFilter(e.target.value as PaymentMethodCanonical | 'TODOS')}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm min-w-[140px]"
              >
                <option value="TODOS">Todos</option>
                {paymentMethods.map((method) => (
                  <option key={method} value={method}>
                    {PAYMENT_METHOD_LABEL[method]}
                  </option>
                ))}
              </select>
            </div>
            <button
              onClick={() => loadOrders().catch(() => undefined)}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100"
              disabled={loading}
            >
              {loading ? 'Atualizando...' : 'Atualizar'}
            </button>
            <button
              onClick={exportCsv}
              className="rounded-lg border border-emerald-700 bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
            >
              Exportar CSV
            </button>
          </div>
        </div>
      </section>

      {notice && (
        <div
          className={`rounded-lg border px-4 py-2 text-sm font-semibold ${
            notice.type === 'success'
              ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
              : 'border-red-300 bg-red-50 text-red-800'
          }`}
        >
          {notice.text}
        </div>
      )}

      <section className="grid grid-cols-1 md:grid-cols-5 gap-3">
        <div className="rounded-lg border border-slate-200 bg-white p-3">
          <p className="text-xs text-slate-500">Vendas elegíveis</p>
          <p className="font-bold text-slate-900">{kpis.paidCount}</p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-3">
          <p className="text-xs text-slate-500">Vendas canceladas</p>
          <p className="font-bold text-slate-900">{kpis.canceledCount}</p>
        </div>
        <div className="rounded-lg border border-blue-200 bg-blue-50 p-3">
          <p className="text-xs text-blue-700">Total vendido</p>
          <p className="font-bold text-blue-900">R$ {kpis.vendido.toFixed(2)}</p>
        </div>
        <div className="rounded-lg border border-rose-200 bg-rose-50 p-3">
          <p className="text-xs text-rose-700">Total cancelado</p>
          <p className="font-bold text-rose-900">R$ {kpis.cancelado.toFixed(2)}</p>
        </div>
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3">
          <p className="text-xs text-emerald-700">Líquido</p>
          <p className="font-bold text-emerald-900">R$ {kpis.liquido.toFixed(2)}</p>
        </div>
      </section>

      <section className={card}>
        <h2 className="text-lg font-semibold text-slate-900 mb-3">Fila de Estorno (Pedidos Pagos)</h2>
        <div className="overflow-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-slate-600">
              <tr>
                <th className="px-3 py-2 text-left">Pedido</th>
                <th className="px-3 py-2 text-left">Data</th>
                <th className="px-3 py-2 text-left">Operador</th>
                <th className="px-3 py-2 text-left">Pagamento</th>
                <th className="px-3 py-2 text-right">Total</th>
                <th className="px-3 py-2 text-right">Ações</th>
              </tr>
            </thead>
            <tbody>
              {filteredPaidOrders.map((order) => (
                <tr key={order.id} className="border-t border-slate-100">
                  <td className="px-3 py-2 font-semibold text-slate-800">#{order.id.slice(0, 8)}</td>
                  <td className="px-3 py-2 text-slate-600">{new Date(order.createdAt).toLocaleString('pt-BR')}</td>
                  <td className="px-3 py-2 text-slate-600">{order.user?.name || '-'}</td>
                  <td className="px-3 py-2 text-slate-600">
                    {getOrderPaymentMethodsLabel(order)}
                  </td>
                  <td className="px-3 py-2 text-right font-semibold text-slate-800">R$ {toNumber(order.total).toFixed(2)}</td>
                  <td className="px-3 py-2 text-right">
                    <button
                      onClick={() => openModal(order)}
                      className="rounded-lg border border-amber-400 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-100"
                    >
                      Estornar
                    </button>
                  </td>
                </tr>
              ))}
              {filteredPaidOrders.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-3 py-4 text-center text-slate-500">
                    Nenhum pedido pago disponível para estorno.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className={card}>
        <h2 className="text-lg font-semibold text-slate-900 mb-3">Histórico de Cancelamentos</h2>
        <div className="overflow-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-slate-600">
              <tr>
                <th className="px-3 py-2 text-left">Pedido</th>
                <th className="px-3 py-2 text-left">Criado em</th>
                <th className="px-3 py-2 text-left">Cancelado em</th>
                <th className="px-3 py-2 text-left">Tipo</th>
                <th className="px-3 py-2 text-left">Motivo</th>
                <th className="px-3 py-2 text-right">Valor</th>
              </tr>
            </thead>
            <tbody>
              {cancellationHistory.map((entry) => (
                <tr key={entry.id} className="border-t border-slate-100">
                  <td className="px-3 py-2 font-semibold text-slate-800">#{entry.orderId.slice(0, 8)}</td>
                  <td className="px-3 py-2 text-slate-600">{new Date(entry.createdAt).toLocaleString('pt-BR')}</td>
                  <td className="px-3 py-2 text-slate-600">
                    {entry.canceledAt ? new Date(entry.canceledAt).toLocaleString('pt-BR') : '-'}
                  </td>
                  <td className="px-3 py-2 text-slate-600">
                    <span
                      className={`inline-flex rounded-full px-2 py-0.5 text-xs font-semibold ${
                        entry.type === 'TOTAL'
                          ? 'bg-rose-100 text-rose-700'
                          : 'bg-amber-100 text-amber-700'
                      }`}
                    >
                      {entry.type}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-slate-600">{entry.reason || '-'}</td>
                  <td className="px-3 py-2 text-right font-semibold text-rose-700">R$ {toNumber(entry.amount).toFixed(2)}</td>
                </tr>
              ))}
              {cancellationHistory.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-3 py-4 text-center text-slate-500">
                    Nenhum cancelamento no recorte atual.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-3xl rounded-xl border border-slate-200 bg-white shadow-2xl">
            <div className="border-b border-slate-200 px-5 py-4">
              <h3 className="text-lg font-bold text-slate-900">Estorno do pedido #{selected.id.slice(0, 8)}</h3>
              <p className="text-sm text-slate-600 mt-1">Escolha parcial por itens ou total da venda.</p>
            </div>
            <div className="px-5 py-4 space-y-4">
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                <p className="text-sm font-semibold text-slate-800 mb-2">Itens para estorno parcial</p>
                <div className="space-y-2 max-h-48 overflow-auto">
                  {(selected.items || []).map((item) => {
                    const cancelable = getCancelableQty(item);
                    const selectedQty = Number(partialQuantities[item.id] || 0);
                    const ticketName = item.ticket?.name || item.Ticket?.name || 'Ingresso';
                    return (
                      <div key={item.id} className="grid grid-cols-[1fr_auto_auto] items-center gap-2 text-sm">
                        <div>
                          <p className="font-semibold text-slate-800">{ticketName}</p>
                          <p className="text-xs text-slate-500">
                            Vendido: {item.quantity} | Cancelável: {cancelable}
                          </p>
                        </div>
                        <input
                          type="number"
                          min={0}
                          max={cancelable}
                          value={selectedQty}
                          onChange={(e) =>
                            setPartialQuantities((current) => ({
                              ...current,
                              [item.id]: Math.max(0, Number(e.target.value || 0)),
                            }))
                          }
                          className="w-24 rounded border border-slate-300 px-2 py-1 text-right"
                        />
                        <span className="text-xs text-slate-500">un</span>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1">Motivo</label>
                <textarea
                  rows={3}
                  className={input}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Ex.: erro operacional, desistência do cliente, ajuste de cobrança..."
                />
              </div>

              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1">Senha gerencial</label>
                <input
                  type="password"
                  className={input}
                  value={adminPassword}
                  onChange={(e) => setAdminPassword(e.target.value)}
                  placeholder="Obrigatória para total e parcial"
                />
              </div>
            </div>

            <div className="border-t border-slate-200 px-5 py-4 flex flex-wrap justify-end gap-2">
              <button
                onClick={closeModal}
                disabled={processing}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-60"
              >
                Fechar
              </button>
              <button
                onClick={submitPartialCancel}
                disabled={processing}
                className="rounded-lg border border-amber-700 bg-amber-600 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-700 disabled:opacity-60"
              >
                {processing ? 'Aplicando...' : 'Confirmar parcial'}
              </button>
              <button
                onClick={submitTotalCancel}
                disabled={processing}
                className="rounded-lg border border-red-700 bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-60"
              >
                {processing ? 'Cancelando...' : 'Confirmar total'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
