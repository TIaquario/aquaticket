import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import {
  PAYMENT_METHOD_LABEL,
  normalizePaymentMethod,
  type PaymentMethodCanonical,
} from '../utils/paymentMethod';
import { apiUrl } from '../lib/apiBase';
import { exportCustomPdf, exportCustomXlsx } from '../lib/reportExport';
import { CenteredNotice } from '../components/CenteredNotice';

interface TicketInstance {
  id: string;
  status: string;
  usedCount?: number;
  maxUses?: number;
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
  amount?: number;
  fiscalData?: Record<string, unknown> | null;
}

interface Order {
  id: string;
  status: 'PAID' | 'CANCELED' | string;
  total: number;
  totalCanceled?: number;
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

interface CancelReceiptResponse {
  protocol?: string;
}

const card = 'bg-white rounded-xl border border-slate-200 shadow-sm p-5';
const input = 'w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 outline-none';
const PAGE_SIZE_OPTIONS = [10, 20, 30, 50] as const;
const normalizeText = (value: string) =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
const toNumber = (value: unknown): number => {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
};
const getOrderStatusMeta = (status: string) => {
  const normalized = String(status || '').toUpperCase();
  if (normalized === 'PAID') {
    return { label: 'Pago', className: 'border-emerald-200 bg-emerald-50 text-emerald-700' };
  }
  if (normalized === 'CANCELED') {
    return { label: 'Cancelado', className: 'border-rose-200 bg-rose-50 text-rose-700' };
  }
  return { label: 'Pendente', className: 'border-amber-200 bg-amber-50 text-amber-700' };
};

const sumPartialCanceledAmount = (transactions: Transaction[]): number =>
  (transactions || []).reduce((acc, tx) => {
    const fiscalMap =
      tx.fiscalData && typeof tx.fiscalData === 'object' && !Array.isArray(tx.fiscalData)
        ? (tx.fiscalData as Record<string, unknown>)
        : {};
    const partialCanceledAmount = toNumber(fiscalMap.partialCanceledAmount);
    const partialFinancialRefunded = toNumber(fiscalMap.partialFinancialRefunded);
    const partial = partialCanceledAmount > 0 ? partialCanceledAmount : partialFinancialRefunded;
    return acc + partial;
  }, 0);

export function EstornosVendas() {
  const { token, user, logout } = useAuth();
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [selected, setSelected] = useState<Order | null>(null);
  const [reason, setReason] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [partialQuantities, setPartialQuantities] = useState<Record<string, number>>({});
  const [refundStrategy, setRefundStrategy] = useState<
    'PROPORTIONAL' | 'PIX_FIRST' | 'CASH_FIRST' | 'PIX_ONLY' | 'CASH_ONLY'
  >('PROPORTIONAL');
  const [processing, setProcessing] = useState(false);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [operatorFilter, setOperatorFilter] = useState('TODOS');
  const [paymentFilter, setPaymentFilter] = useState<PaymentMethodCanonical | 'TODOS'>('TODOS');
  const [onlyUsedBlocked, setOnlyUsedBlocked] = useState(false);
  const [paidPage, setPaidPage] = useState(1);
  const [historyPage, setHistoryPage] = useState(1);
  const [paidPageSize, setPaidPageSize] = useState<number>(20);
  const [historyPageSize, setHistoryPageSize] = useState<number>(20);
  const [paidSearch, setPaidSearch] = useState('');
  const [historySearch, setHistorySearch] = useState('');
  const [cancelProtocols, setCancelProtocols] = useState<Record<string, string>>({});
  const [retryingRefundOrderId, setRetryingRefundOrderId] = useState<string | null>(null);
  const clearFilters = useCallback(() => {
    const now = new Date();
    const end = now.toISOString().slice(0, 10);
    const startRef = new Date(now);
    startRef.setDate(now.getDate() - 30);
    const start = startRef.toISOString().slice(0, 10);
    setStartDate(start);
    setEndDate(end);
    setOperatorFilter('TODOS');
    setPaymentFilter('TODOS');
    setOnlyUsedBlocked(false);
    setPaidSearch('');
    setHistorySearch('');
    setPaidPage(1);
    setHistoryPage(1);
  }, []);

  const notify = (type: 'success' | 'error', text: string) => {
    setNotice({ type, text });
    window.setTimeout(() => setNotice(null), 4500);
  };

  const normalizeOrder = (raw: unknown): Order => {
    const src = (raw || {}) as Record<string, unknown>;
    const id = String(src.id || src.orderId || '');
    const status = String(src.status || 'PENDING');
    const createdAt = String(src.createdAt || new Date().toISOString());
    const transactions = (src.Transaction as Transaction[]) || (src.transactions as Transaction[]) || [];
    const residualTotal = toNumber(src.total);
    const computedTotalCanceled = Number((residualTotal + sumPartialCanceledAmount(transactions)).toFixed(2));
    const providedTotalCanceled = src.totalCanceled !== undefined ? toNumber(src.totalCanceled) : null;
    const normalizedTotalCanceled =
      providedTotalCanceled !== null
        ? providedTotalCanceled
        : status === 'CANCELED'
          ? computedTotalCanceled
          : residualTotal;
    return {
      ...src,
      id,
      status,
      createdAt,
      total: residualTotal,
      totalCanceled: normalizedTotalCanceled,
      items: (src.OrderItem as OrderItem[]) || (src.items as OrderItem[]) || [],
      transactions,
      user: (src.User as Order['user']) || (src.user as Order['user']) || null,
      canceledAt: src.canceledAt ? String(src.canceledAt) : null,
      cancelReason: src.cancelReason ? String(src.cancelReason) : null,
    };
  };

  const loadOrders = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const params = new URLSearchParams();
      params.set('limit', '2000');
      if (user?.role === 'ADMIN') {
        params.set('all', 'true');
      } else {
        params.set('includeOnline', 'true');
      }
      if (startDate) params.set('startDate', startDate);
      if (endDate) params.set('endDate', endDate);

      const response = await fetch(apiUrl(`/orders/recent?${params.toString()}`), {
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
  }, [token, user?.role, logout, startDate, endDate]);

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
  }, [loadOrders]);

  useEffect(() => {
    if (!token) return;
    const candidateOrderIds = Array.from(
      new Set(
        orders
          .filter((order) => hasCancellationEvidence(order))
          .map((order) => order.id)
          .filter(Boolean)
      )
    );

    if (!candidateOrderIds.length) {
      setCancelProtocols({});
      return;
    }

    let cancelled = false;
    const loadProtocols = async () => {
      const protocolEntries = await Promise.all(
        candidateOrderIds.map(async (orderId) => {
          try {
            const response = await fetch(apiUrl(`/orders/${orderId}/cancel-receipt`), {
              headers: { Authorization: `Bearer ${token}` },
            });
            const data = (await response.json().catch(() => ({}))) as CancelReceiptResponse;
            if (!response.ok || !data.protocol) return null;
            return [orderId, String(data.protocol)] as const;
          } catch {
            return null;
          }
        })
      );

      if (cancelled) return;
      const next: Record<string, string> = {};
      protocolEntries.forEach((entry) => {
        if (!entry) return;
        next[entry[0]] = entry[1];
      });
      setCancelProtocols(next);
    };

    loadProtocols().catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [orders, token]);

  const inDateRange = useCallback((value?: string | null) => {
    if (!startDate || !endDate) return true;
    if (!value) return false;
    const dateOnly = value.slice(0, 10);
    return dateOnly >= startDate && dateOnly <= endDate;
  }, [startDate, endDate]);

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

  const getOrderPaymentSummary = (order: Order) =>
    (order.transactions || [])
      .map((tx, idx) => {
        const method = normalizePaymentMethod(tx.paymentMethod);
        return {
          id: `${order.id}-${idx}-${tx.paymentMethod}`,
          label: method ? PAYMENT_METHOD_LABEL[method] : tx.paymentMethod || 'Outro',
        };
      })
      .filter((entry, index, array) => array.findIndex((item) => item.label === entry.label) === index);

  const hasCancellationEvidence = (order: Order) => {
    if (order.status === 'CANCELED') return true;
    return (order.transactions || []).some((tx) => {
      const fiscalMap =
        tx.fiscalData && typeof tx.fiscalData === 'object' && !Array.isArray(tx.fiscalData)
          ? (tx.fiscalData as Record<string, unknown>)
          : {};
      return (
        !!fiscalMap.refundStatus ||
        (Array.isArray(fiscalMap.partialCancellations) && fiscalMap.partialCancellations.length > 0)
      );
    });
  };

  const paidOrders = useMemo(
    () => orders.filter((o) => o.status === 'PAID' && inDateRange(o.createdAt)),
    [orders, inDateRange]
  );
  const canceledOrders = useMemo(
    () => orders.filter((o) => o.status === 'CANCELED' && inDateRange(o.canceledAt || o.createdAt)),
    [orders, inDateRange]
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
        const usage = getOrderUsageSummary(order);
        const byUsage = !onlyUsedBlocked || usage.hasUsed;
        const search = normalizeText(paidSearch);
        const bySearch =
          !search ||
          normalizeText(
            [
              order.id,
              order.user?.name || '',
              getOrderPaymentMethodsLabel(order),
              ...(order.items || []).map((item) => item.ticket?.name || item.Ticket?.name || ''),
            ].join(' ')
          ).includes(search);
        return byOperator && byPayment && byUsage && bySearch;
      }),
    [paidOrders, operatorFilter, paymentFilter, onlyUsedBlocked, paidSearch]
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

  const paidUsageSummary = useMemo(() => {
    return filteredPaidOrders.reduce(
      (acc, order) => {
        const usage = getOrderUsageSummary(order);
        if (usage.hasUsed) acc.blocked += 1;
        else acc.eligible += 1;
        return acc;
      },
      { eligible: 0, blocked: 0 }
    );
  }, [filteredPaidOrders]);

  const getHistoryTypeStyle = (type: 'TOTAL' | 'PARCIAL') =>
    type === 'TOTAL'
      ? 'bg-rose-100 text-rose-700'
      : 'bg-amber-100 text-amber-700';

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
      paymentMethods: PaymentMethodCanonical[];
      protocol: string;
    }> = [];

    filteredCanceledOrders.forEach((order) => {
      entries.push({
        id: `${order.id}_TOTAL`,
        orderId: order.id,
        type: 'TOTAL',
        createdAt: order.createdAt,
        canceledAt: order.canceledAt || order.createdAt,
        reason: order.cancelReason || '-',
        amount: toNumber(order.totalCanceled ?? order.total),
        operator: order.user?.name || '-',
        paymentMethods: getOrderPaymentMethods(order),
        protocol: cancelProtocols[order.id] || '-',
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
        ? ((tx.fiscalData as Record<string, unknown>).partialCancellations as Array<Record<string, unknown>>)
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
          protocol: cancelProtocols[order.id] || '-',
        });
      });
    });

    return entries.sort((a, b) => b.canceledAt.localeCompare(a.canceledAt));
  }, [filteredCanceledOrders, filteredPaidOrders, inDateRange, cancelProtocols]);

  const filteredCancellationHistory = useMemo(() => {
    const search = normalizeText(historySearch);
    if (!search) return cancellationHistory;
    return cancellationHistory.filter((entry) =>
      normalizeText(
        [
          entry.orderId,
          entry.operator,
          entry.reason,
          entry.type,
          ...(entry.paymentMethods || []).map((method) => PAYMENT_METHOD_LABEL[method] || method),
        ].join(' ')
      ).includes(search)
    );
  }, [cancellationHistory, historySearch]);

  const ordersById = useMemo(() => {
    const map = new Map<string, Order>();
    orders.forEach((order) => map.set(order.id, order));
    return map;
  }, [orders]);

  const kpis = useMemo(() => {
    const vendido = filteredPaidOrders.reduce((sum, o) => sum + toNumber(o.total), 0);
    const cancelado = filteredCanceledOrders.reduce((sum, o) => sum + toNumber(o.totalCanceled ?? o.total), 0);
    return {
      paidCount: filteredPaidOrders.length,
      canceledCount: filteredCanceledOrders.length,
      vendido,
      cancelado,
      liquido: vendido - cancelado,
    };
  }, [filteredPaidOrders, filteredCanceledOrders]);

  const activeFilterChips = useMemo(() => {
    const chips: string[] = [];
    if (startDate || endDate) {
      chips.push(`Período: ${startDate || '...'} até ${endDate || '...'}`);
    }
    if (operatorFilter !== 'TODOS') chips.push(`Operador: ${operatorFilter}`);
    if (paymentFilter !== 'TODOS') chips.push(`Pagamento: ${PAYMENT_METHOD_LABEL[paymentFilter] || paymentFilter}`);
    if (onlyUsedBlocked) chips.push('Somente bloqueados por uso');
    if (paidSearch.trim()) chips.push(`Busca fila: "${paidSearch.trim()}"`);
    if (historySearch.trim()) chips.push(`Busca histórico: "${historySearch.trim()}"`);
    return chips;
  }, [startDate, endDate, operatorFilter, paymentFilter, onlyUsedBlocked, paidSearch, historySearch]);

  const paidQueueSummaryLabel = `Elegíveis no momento: ${paidUsageSummary.eligible}`;
  const paidBlockedSummaryLabel = `Bloqueados por uso: ${paidUsageSummary.blocked}`;

  const paidTotalPages = Math.max(1, Math.ceil(filteredPaidOrders.length / paidPageSize));
  const historyTotalPages = Math.max(1, Math.ceil(filteredCancellationHistory.length / historyPageSize));

  useEffect(() => {
    setPaidPage(1);
  }, [startDate, endDate, operatorFilter, paymentFilter, onlyUsedBlocked, paidSearch]);

  useEffect(() => {
    setHistoryPage(1);
  }, [historySearch, startDate, endDate, operatorFilter, paymentFilter]);

  useEffect(() => {
    if (paidPage > paidTotalPages) {
      setPaidPage(paidTotalPages);
    }
  }, [paidPage, paidTotalPages]);

  useEffect(() => {
    if (historyPage > historyTotalPages) {
      setHistoryPage(historyTotalPages);
    }
  }, [historyPage, historyTotalPages]);

  const pagedPaidOrders = useMemo(() => {
    const start = (paidPage - 1) * paidPageSize;
    return filteredPaidOrders.slice(start, start + paidPageSize);
  }, [filteredPaidOrders, paidPage, paidPageSize]);

  const pagedHistory = useMemo(() => {
    const start = (historyPage - 1) * historyPageSize;
    return filteredCancellationHistory.slice(start, start + historyPageSize);
  }, [filteredCancellationHistory, historyPage, historyPageSize]);

  const openModal = (order: Order) => {
    const initial: Record<string, number> = {};
    (order.items || []).forEach((item) => {
      initial[item.id] = 0;
    });
    setSelected(order);
    setReason('');
    setAdminPassword('');
    setPartialQuantities(initial);
    setRefundStrategy('PROPORTIONAL');
  };

  const closeModal = () => {
    if (processing) return;
    setSelected(null);
    setReason('');
    setAdminPassword('');
    setPartialQuantities({});
  };

  const exportXlsx = async () => {
    if (!token) return;

    try {
      const rows: Array<Record<string, unknown>> = [];

      for (const order of filteredPaidOrders) {
        rows.push({
          tipoRegistro: 'ELEGIVEL_ESTORNO',
          pedido: order.id,
          status: order.status,
          dataCriacao: order.createdAt,
          dataCancelamento: '',
          operador: order.user?.name || '',
          emailOperador: order.user?.email || '',
          formaPagamento: getOrderPaymentMethods(order).map((method) => PAYMENT_METHOD_LABEL[method]).join(' | '),
          valorTotal: toNumber(order.total),
          motivoCancelamento: '',
          protocoloCancelamento: '',
        });
      }

      for (const order of filteredCanceledOrders) {
        rows.push({
          tipoRegistro: 'CANCELADA',
          pedido: order.id,
          status: order.status,
          dataCriacao: order.createdAt,
          dataCancelamento: order.canceledAt || '',
          operador: order.user?.name || '',
          emailOperador: order.user?.email || '',
          formaPagamento: getOrderPaymentMethods(order).map((method) => PAYMENT_METHOD_LABEL[method]).join(' | '),
          valorTotal: toNumber(order.totalCanceled ?? order.total),
          motivoCancelamento: order.cancelReason || '',
          protocoloCancelamento: cancelProtocols[order.id] || '',
        });
      }

      await exportCustomXlsx(
        token,
        {
          reportTitle: 'Relatório de Estornos',
          data: rows,
        },
        `estornos_${startDate || 'inicio'}_${endDate || 'fim'}.xlsx`
      );
          notify('success', 'XLSX de estornos exportado com sucesso.');
    } catch (error) {
      notify('error', (error as Error).message);
    }
  };

  const exportPdf = async () => {
    if (!token) return;
    try {
      const rows: Array<Record<string, unknown>> = [];
      for (const order of filteredPaidOrders) {
        rows.push({
          tipoRegistro: 'ELEGIVEL_ESTORNO',
          pedido: order.id,
          status: order.status,
          dataCriacao: order.createdAt,
          operador: order.user?.name || '',
          formaPagamento: getOrderPaymentMethods(order).map((method) => PAYMENT_METHOD_LABEL[method]).join(' | '),
          valorTotal: toNumber(order.total),
        });
      }
      for (const order of filteredCanceledOrders) {
        rows.push({
          tipoRegistro: 'CANCELADA',
          pedido: order.id,
          status: order.status,
          dataCriacao: order.createdAt,
          dataCancelamento: order.canceledAt || '',
          operador: order.user?.name || '',
          formaPagamento: getOrderPaymentMethods(order).map((method) => PAYMENT_METHOD_LABEL[method]).join(' | '),
          valorTotal: toNumber(order.totalCanceled ?? order.total),
          motivoCancelamento: order.cancelReason || '',
          protocoloCancelamento: cancelProtocols[order.id] || '',
        });
      }
      await exportCustomPdf(
        token,
        {
          reportTitle: 'Relatório de Estornos',
          startDate,
          endDate,
          data: rows,
        },
        `estornos_${startDate || 'inicio'}_${endDate || 'fim'}.pdf`
      );
      notify('success', 'PDF de estornos exportado com sucesso.');
    } catch (error) {
      notify('error', (error as Error).message);
    }
  };

  function getCancelableQty(item: OrderItem) {
    const instances = item.TicketInstance || item.ticketInstances || [];
    return instances.filter((instance) => instance.status === 'VALID').length;
  }

function getUsedQty(item: OrderItem) {
  const instances = item.TicketInstance || item.ticketInstances || [];
  return instances
    .filter((instance) => String(instance.status || '').toUpperCase() !== 'INVALID')
    .reduce((sum, instance) => sum + Number(instance.usedCount || 0), 0);
}

function getTotalEntries(item: OrderItem) {
  const instances = item.TicketInstance || item.ticketInstances || [];
  return instances
    .filter((instance) => String(instance.status || '').toUpperCase() !== 'INVALID')
    .reduce((sum, instance) => sum + Math.max(1, Number(instance.maxUses || 1)), 0);
}

  function getOrderUsageSummary(order: Order) {
    const used = (order.items || []).reduce((sum, item) => sum + getUsedQty(item), 0);
    const total = (order.items || []).reduce((sum, item) => sum + getTotalEntries(item), 0);
    return {
      used,
      total,
      hasUsed: used > 0,
    };
  }

  const hasPendingRefundRetry = (order: Order) =>
    (order.transactions || []).some((tx) => {
      const fiscalMap =
        tx.fiscalData && typeof tx.fiscalData === 'object' && !Array.isArray(tx.fiscalData)
          ? (tx.fiscalData as Record<string, unknown>)
          : {};
      return String(fiscalMap.refundStatus || '').toUpperCase() === 'REFUND_PENDING';
    });

  const hasManualRefundAction = (order: Order) =>
    (order.transactions || []).some((tx) => {
      const paymentMethod = String(tx.paymentMethod || '').toUpperCase();
      if (paymentMethod !== 'PIX') return false;
      const fiscalMap =
        tx.fiscalData && typeof tx.fiscalData === 'object' && !Array.isArray(tx.fiscalData)
          ? (tx.fiscalData as Record<string, unknown>)
          : {};
      const refundStatus = String(fiscalMap.refundStatus || '').toUpperCase();
      const alreadyManual = Boolean(fiscalMap.manualRefundRegisteredAt);
      const refundMessage = String(fiscalMap.refundMessage || '').toLowerCase();
      const looksLikeNoBankRefund =
        refundMessage.includes('sem liquidacao') ||
        refundMessage.includes('sem referencia') ||
        refundMessage.includes('administrativo');
      return refundStatus === 'CANCELED' && looksLikeNoBankRefund && !alreadyManual;
    });

  const retryPendingRefund = async (order: Order) => {
    if (!token) return;
    const adminPasswordInput = window.prompt('Informe a senha gerencial para retentar o estorno pendente:');
    if (!adminPasswordInput || !adminPasswordInput.trim()) {
      notify('error', 'Senha gerencial é obrigatória para retentar estorno.');
      return;
    }

    setRetryingRefundOrderId(order.id);
    try {
      const response = await fetch(apiUrl(`/orders/${order.id}/refund/retry`), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          adminPassword: adminPasswordInput.trim(),
        }),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Falha ao retentar estorno pendente');

      notify('success', String(data.message || 'Retentativa de estorno executada com sucesso.'));
      await loadOrders();
    } catch (error) {
      notify('error', (error as Error).message);
    } finally {
      setRetryingRefundOrderId(null);
    }
  };

  const registerManualRefund = async (order: Order) => {
    if (!token) return;
    const adminPasswordInput = window.prompt('Informe a senha gerencial para registrar devolução manual:');
    if (!adminPasswordInput || !adminPasswordInput.trim()) {
      notify('error', 'Senha gerencial é obrigatória.');
      return;
    }
    const protocolInput = window.prompt('Informe o protocolo/comprovante da devolução no banco:');
    if (!protocolInput || !protocolInput.trim()) {
      notify('error', 'Protocolo da devolução manual é obrigatório.');
      return;
    }
    const noteInput = window.prompt('Observação (opcional):', 'Devolução realizada manualmente no banco');

    setRetryingRefundOrderId(order.id);
    try {
      const response = await fetch(apiUrl(`/orders/${order.id}/refund/manual-register`), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          adminPassword: adminPasswordInput.trim(),
          protocol: protocolInput.trim(),
          note: String(noteInput || '').trim(),
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Falha ao registrar devolução manual');

      notify('success', String(data.message || 'Devolução manual registrada.'));
      await loadOrders();
    } catch (error) {
      notify('error', (error as Error).message);
    } finally {
      setRetryingRefundOrderId(null);
    }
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
    if (partialRefundPreview.missing > 0) {
      return notify('error', `Saldo insuficiente para a estratégia escolhida. Falta R$ ${partialRefundPreview.missing.toFixed(2)}.`);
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
          refundStrategy,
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

  const partialSelectedTotal = useMemo(() => {
    if (!selected) return 0;
    return Number(
      (selected.items || []).reduce((sum, item) => {
        const qty = Number(partialQuantities[item.id] || 0);
        if (!Number.isFinite(qty) || qty <= 0) return sum;
        return sum + qty * Number(item.price || 0);
      }, 0).toFixed(2)
    );
  }, [selected, partialQuantities]);

  const partialRefundPreview = useMemo(() => {
    if (!selected || partialSelectedTotal <= 0) {
      return { allocations: [] as Array<{ method: string; amount: number }>, missing: 0 };
    }

    const toAvailable = (tx: Transaction) => {
      const fiscalMap =
        tx.fiscalData && typeof tx.fiscalData === 'object' && !Array.isArray(tx.fiscalData)
          ? (tx.fiscalData as Record<string, unknown>)
          : {};
      const refunded = toNumber(fiscalMap.partialFinancialRefunded);
      return Number(Math.max(0, toNumber(tx.amount) - refunded).toFixed(2));
    };

    const base = (selected.transactions || [])
      .map((tx) => ({
        method: String(tx.paymentMethod || '').toUpperCase(),
        available: toAvailable(tx),
        allocate: 0,
      }))
      .filter((entry) => entry.available > 0);

    const sortByPriority = (entries: typeof base) => {
      if (refundStrategy === 'PIX_FIRST') {
        return [...entries].sort((a, b) => {
          const pa = a.method === 'PIX' ? 0 : a.method === 'DINHEIRO' ? 2 : 1;
          const pb = b.method === 'PIX' ? 0 : b.method === 'DINHEIRO' ? 2 : 1;
          return pa - pb;
        });
      }
      if (refundStrategy === 'CASH_FIRST') {
        return [...entries].sort((a, b) => {
          const pa = a.method === 'DINHEIRO' ? 0 : a.method === 'PIX' ? 1 : 2;
          const pb = b.method === 'DINHEIRO' ? 0 : b.method === 'PIX' ? 1 : 2;
          return pa - pb;
        });
      }
      return entries;
    };

    const applyExclusive = (entries: typeof base) => {
      if (refundStrategy === 'PIX_ONLY') return entries.filter((entry) => entry.method === 'PIX');
      if (refundStrategy === 'CASH_ONLY') return entries.filter((entry) => entry.method === 'DINHEIRO' || entry.method === 'CASH');
      return entries;
    };

    let remaining = partialSelectedTotal;
    if (refundStrategy === 'PROPORTIONAL') {
      const totalAvailable = base.reduce((sum, entry) => sum + entry.available, 0);
      if (totalAvailable > 0) {
        let allocated = 0;
        for (let i = 0; i < base.length; i++) {
          const entry = base[i];
          if (i === base.length - 1) {
            entry.allocate = Number(Math.max(0, Math.min(entry.available, remaining - allocated)).toFixed(2));
          } else {
            const share = (remaining * entry.available) / totalAvailable;
            entry.allocate = Number(Math.max(0, Math.min(entry.available, share)).toFixed(2));
          }
          allocated = Number((allocated + entry.allocate).toFixed(2));
        }
      }
    } else {
      for (const entry of sortByPriority(applyExclusive(base))) {
        if (remaining <= 0) break;
        entry.allocate = Number(Math.min(entry.available, remaining).toFixed(2));
        remaining = Number((remaining - entry.allocate).toFixed(2));
      }
    }

    const byMethod = new Map<string, number>();
    base.forEach((entry) => {
      if (entry.allocate <= 0) return;
      byMethod.set(entry.method, Number(((byMethod.get(entry.method) || 0) + entry.allocate).toFixed(2)));
    });

    const allocatedTotal = Number(Array.from(byMethod.values()).reduce((sum, value) => sum + value, 0).toFixed(2));
    const missing = Number(Math.max(0, partialSelectedTotal - allocatedTotal).toFixed(2));
    const allocations = Array.from(byMethod.entries()).map(([method, amount]) => ({ method, amount }));
    return { allocations, missing };
  }, [selected, partialSelectedTotal, refundStrategy]);

  return (
    <div className="min-h-screen bg-slate-50 p-4 md:p-6 space-y-4">
      <section className={`${card} space-y-4`}>
        <div className="flex flex-col gap-3 xl:flex-row xl:items-start xl:justify-between">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-cyan-700">Operação • Financeiro</p>
            <h1 className="mt-1 text-2xl font-bold text-slate-900">Estornos e Cancelamentos</h1>
            <p className="mt-2 text-sm text-slate-600">Acompanhe estornos totais e parciais com contexto operacional e trilha gerencial.</p>
          </div>
          <div className="grid w-full grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3 2xl:w-auto 2xl:min-w-[860px]">
            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1">Início</label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className={input}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1">Fim</label>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className={input}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1">Operador</label>
              <select
                value={operatorFilter}
                onChange={(e) => setOperatorFilter(e.target.value)}
                className={input}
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
                className={input}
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
              className="w-full rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100"
              disabled={loading}
            >
              {loading ? 'Atualizando...' : 'Atualizar'}
            </button>
            <button
              type="button"
              onClick={clearFilters}
              className="w-full rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100"
            >
              Limpar filtros
            </button>
            <button
              type="button"
              onClick={() => setOnlyUsedBlocked((v) => !v)}
              className={`w-full rounded-lg border px-4 py-2 text-sm font-semibold ${
                onlyUsedBlocked
                  ? 'border-rose-600 bg-rose-600 text-white hover:bg-rose-700'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
              }`}
            >
              {onlyUsedBlocked ? 'Mostrando bloqueados por uso' : 'Filtrar bloqueados por uso'}
            </button>
            <button
              onClick={exportXlsx}
              className="w-full rounded-lg border border-emerald-700 bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
            >
              Exportar XLSX
            </button>
            <button
              onClick={exportPdf}
              className="w-full rounded-lg border border-rose-700 bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700"
            >
              Exportar PDF
            </button>
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600">
          A fila mostra vendas elegíveis e bloqueios por uso. O histórico mantém a trilha gerencial dos cancelamentos já realizados.
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Filtros ativos:</span>
          {activeFilterChips.length === 0 ? (
            <span className="inline-flex rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-semibold text-slate-500">
              Nenhum (visual padrão)
            </span>
          ) : (
            activeFilterChips.map((chip) => (
              <span key={chip} className="inline-flex rounded-full border border-cyan-200 bg-cyan-50 px-3 py-1 text-xs font-semibold text-cyan-800">
                {chip}
              </span>
            ))
          )}
        </div>
      </section>

      <CenteredNotice notice={notice} />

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

      <section className={`${card} space-y-3`}>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">Fila de estorno</h2>
            <p className="text-sm text-slate-500 mt-1">Priorize vendas elegíveis e identifique rapidamente os bloqueios por uso.</p>
          </div>
          <div className="grid w-full grid-cols-1 gap-2 text-xs sm:w-auto sm:grid-cols-[minmax(220px,1fr)_auto_auto] sm:items-center">
            <input
              value={paidSearch}
              onChange={(e) => setPaidSearch(e.target.value)}
              className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm outline-none focus:ring-2 focus:ring-blue-500"
              placeholder="Buscar pedido, operador, pagamento..."
            />
            <span className="text-slate-500">Itens por página</span>
            <select
              value={paidPageSize}
              onChange={(e) => {
                setPaidPageSize(Number(e.target.value || 20));
                setPaidPage(1);
              }}
              className="rounded-md border border-slate-300 px-2 py-1 text-sm"
            >
              {PAGE_SIZE_OPTIONS.map((size) => (
                <option key={size} value={size}>
                  {size}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="mb-3 flex flex-wrap gap-2 text-xs">
          <span className="inline-flex rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 font-semibold text-emerald-700">
            {paidQueueSummaryLabel}
          </span>
          <span className="inline-flex rounded-full border border-rose-200 bg-rose-50 px-3 py-1 font-semibold text-rose-700">
            {paidBlockedSummaryLabel}
          </span>
        </div>
        <div className="space-y-3 md:hidden">
          {pagedPaidOrders.map((order) => {
            const usage = getOrderUsageSummary(order);
            const hasPendingRefund = hasPendingRefundRetry(order);
            const statusMeta = getOrderStatusMeta(order.status);
            return (
              <div key={`${order.id}-mobile`} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="font-bold text-slate-900">#{order.id.slice(0, 8)}</p>
                    <p className="text-xs text-slate-500">{new Date(order.createdAt).toLocaleString('pt-BR')}</p>
                    <span className={`mt-2 inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold ${statusMeta.className}`}>
                      {statusMeta.label}
                    </span>
                  </div>
                  <div className="text-right">
                    <p className="text-xs text-slate-500">Total</p>
                    <p className="text-lg font-bold text-slate-900">R$ {toNumber(order.total).toFixed(2)}</p>
                  </div>
                </div>

                <div className="mt-3 grid grid-cols-1 gap-3">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Operador</p>
                    <p className="text-sm text-slate-700">{order.user?.name || '-'}</p>
                  </div>
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Pagamento</p>
                    <div className="mt-1 flex flex-wrap gap-1.5">
                      {getOrderPaymentSummary(order).map((payment) => (
                        <span
                          key={`${payment.id}-mobile`}
                          className="inline-flex rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-semibold text-slate-700"
                        >
                          {payment.label}
                        </span>
                      ))}
                    </div>
                  </div>
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Uso de ingresso</p>
                    <div className="mt-1 flex flex-wrap items-center gap-2">
                      <span className="text-xs font-semibold text-slate-700">
                        {usage.used}/{usage.total} entrada(s) usada(s)
                      </span>
                      {usage.hasUsed ? (
                        <span className="inline-flex rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-semibold text-rose-700">
                          Bloqueado para estorno
                        </span>
                      ) : (
                        <span className="inline-flex rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                          Elegível para estorno
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="mt-4 grid grid-cols-1 gap-2">
                  <button
                    onClick={() => openModal(order)}
                    disabled={usage.hasUsed}
                    title={usage.hasUsed ? 'Venda com ingresso já utilizado não pode ser estornada' : 'Estornar venda'}
                    className="w-full rounded-lg border border-amber-400 bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-800 hover:bg-amber-100 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    Estornar
                  </button>
                  {hasPendingRefund && (
                    <button
                      onClick={() => retryPendingRefund(order)}
                      disabled={retryingRefundOrderId === order.id}
                      className="w-full rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-800 hover:bg-emerald-100 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {retryingRefundOrderId === order.id ? 'Retentando...' : 'Retentar estorno pendente'}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
          {pagedPaidOrders.length === 0 && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-5 text-center text-sm text-slate-500">
              Nenhum pedido pago disponível para estorno.
            </div>
          )}
        </div>
        <div className="hidden overflow-auto md:block">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-slate-600">
              <tr>
                <th className="px-3 py-2 text-left">Pedido</th>
                <th className="px-3 py-2 text-left">Data</th>
                <th className="px-3 py-2 text-left">Operador</th>
                <th className="px-3 py-2 text-left">Pagamento</th>
                <th className="px-3 py-2 text-left">Uso de ingresso</th>
                <th className="px-3 py-2 text-right">Total</th>
                <th className="px-3 py-2 text-right">Ações</th>
              </tr>
            </thead>
            <tbody>
              {pagedPaidOrders.map((order) => {
                const usage = getOrderUsageSummary(order);
                const hasPendingRefund = hasPendingRefundRetry(order);
                const statusMeta = getOrderStatusMeta(order.status);
                return (
                  <tr key={order.id} className="border-t border-slate-100">
                    <td className="px-3 py-2 font-semibold text-slate-800">#{order.id.slice(0, 8)}</td>
                    <td className="px-3 py-2 text-slate-600">{new Date(order.createdAt).toLocaleString('pt-BR')}</td>
                    <td className="px-3 py-2 text-slate-600">{order.user?.name || '-'}</td>
                    <td className="px-3 py-2 text-slate-600">
                      <div className="flex flex-wrap gap-1.5">
                        {getOrderPaymentSummary(order).map((payment) => (
                          <span
                            key={payment.id}
                            className="inline-flex rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-semibold text-slate-700"
                          >
                            {payment.label}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="px-3 py-2 text-slate-700">
                      <div className="flex flex-col gap-1">
                        <span className="text-xs font-semibold">
                          {usage.used}/{usage.total} entrada(s) usada(s)
                        </span>
                        {usage.hasUsed ? (
                          <span className="inline-flex w-fit rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-semibold text-rose-700">
                            Bloqueado para estorno
                          </span>
                        ) : (
                          <span className="inline-flex w-fit rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                            Elegível para estorno
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-3 py-2 text-right font-semibold text-slate-800">R$ {toNumber(order.total).toFixed(2)}</td>
                    <td className="px-3 py-2 text-right">
                      <div className="flex justify-end gap-2">
                        <span className={`inline-flex rounded-full border px-2 py-1 text-[11px] font-semibold ${statusMeta.className}`}>
                          {statusMeta.label}
                        </span>
                        <button
                          onClick={() => openModal(order)}
                          disabled={usage.hasUsed}
                          title={usage.hasUsed ? 'Venda com ingresso já utilizado não pode ser estornada' : 'Estornar venda'}
                          className="rounded-lg border border-amber-400 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-100 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          Estornar
                        </button>
                        {hasPendingRefund && (
                          <button
                            onClick={() => retryPendingRefund(order)}
                            disabled={retryingRefundOrderId === order.id}
                            className="rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            {retryingRefundOrderId === order.id ? 'Retentando...' : 'Retentar'}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {pagedPaidOrders.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-3 py-4 text-center text-slate-500">
                    Nenhum pedido pago disponível para estorno.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        {filteredPaidOrders.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm">
            <span className="text-slate-500">
              Página {paidPage} de {paidTotalPages} • {filteredPaidOrders.length} registro(s)
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPaidPage((prev) => Math.max(1, prev - 1))}
                disabled={paidPage <= 1}
                className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
              >
                Anterior
              </button>
              <button
                type="button"
                onClick={() => setPaidPage((prev) => Math.min(paidTotalPages, prev + 1))}
                disabled={paidPage >= paidTotalPages}
                className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
              >
                Próxima
              </button>
            </div>
          </div>
        )}
      </section>

      <section className={`${card} space-y-3`}>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">Histórico de cancelamentos</h2>
            <p className="text-sm text-slate-500 mt-1">Consulte motivo, protocolo e valor para auditoria rápida do período.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <input
              value={historySearch}
              onChange={(e) => setHistorySearch(e.target.value)}
              className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm outline-none focus:ring-2 focus:ring-blue-500 md:min-w-[260px]"
              placeholder="Buscar pedido, operador, motivo..."
            />
            <span className="text-slate-500">Itens por página</span>
            <select
              value={historyPageSize}
              onChange={(e) => {
                setHistoryPageSize(Number(e.target.value || 20));
                setHistoryPage(1);
              }}
              className="rounded-md border border-slate-300 px-2 py-1 text-sm"
            >
              {PAGE_SIZE_OPTIONS.map((size) => (
                <option key={size} value={size}>
                  {size}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="space-y-3 md:hidden">
          {pagedHistory.map((entry) => {
            const orderFromHistory = ordersById.get(entry.orderId);
            const hasPendingRefund = orderFromHistory ? hasPendingRefundRetry(orderFromHistory) : false;
            const hasManualRefund = orderFromHistory ? hasManualRefundAction(orderFromHistory) : false;
            return (
            <div key={`${entry.id}-mobile`} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-bold text-slate-900">#{entry.orderId.slice(0, 8)}</p>
                  <p className="mt-1 text-xs text-slate-500">
                    Criado em {new Date(entry.createdAt).toLocaleString('pt-BR')}
                  </p>
                </div>
                <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-semibold ${getHistoryTypeStyle(entry.type)}`}>
                  {entry.type}
                </span>
              </div>

              <div className="mt-3 grid grid-cols-1 gap-3">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Cancelado em</p>
                  <p className="text-sm text-slate-700">
                    {entry.canceledAt ? new Date(entry.canceledAt).toLocaleString('pt-BR') : '-'}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Motivo</p>
                  <p className="text-sm text-slate-700">{entry.reason || '-'}</p>
                </div>
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Protocolo</p>
                  <p className="font-mono text-xs text-slate-700">{entry.protocol || '-'}</p>
                </div>
              </div>

              <div className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-rose-700">Valor</p>
                <p className="text-base font-bold text-rose-700">R$ {toNumber(entry.amount).toFixed(2)}</p>
              </div>
              {(hasPendingRefund || hasManualRefund) && orderFromHistory && (
                <div className="mt-3 grid grid-cols-1 gap-2">
                  {hasPendingRefund && (
                    <button
                      onClick={() => retryPendingRefund(orderFromHistory)}
                      disabled={retryingRefundOrderId === entry.orderId}
                      className="w-full rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-800 hover:bg-emerald-100 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {retryingRefundOrderId === entry.orderId ? 'Retentando...' : 'Retentar estorno pendente'}
                    </button>
                  )}
                  {hasManualRefund && (
                    <button
                      onClick={() => registerManualRefund(orderFromHistory)}
                      disabled={retryingRefundOrderId === entry.orderId}
                      className="w-full rounded-lg border border-indigo-300 bg-indigo-50 px-3 py-2 text-sm font-semibold text-indigo-800 hover:bg-indigo-100 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {retryingRefundOrderId === entry.orderId ? 'Salvando...' : 'Forçar devolução administrativa'}
                    </button>
                  )}
                </div>
              )}
            </div>
          )})}
          {pagedHistory.length === 0 && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-5 text-center text-sm text-slate-500">
              Nenhum cancelamento no recorte atual.
            </div>
          )}
        </div>
        <div className="hidden overflow-auto md:block">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-slate-600">
              <tr>
                <th className="px-3 py-2 text-left">Pedido</th>
                <th className="px-3 py-2 text-left">Criado em</th>
                <th className="px-3 py-2 text-left">Cancelado em</th>
                <th className="px-3 py-2 text-left">Tipo</th>
                <th className="px-3 py-2 text-left">Motivo</th>
                <th className="px-3 py-2 text-left">Protocolo</th>
                <th className="px-3 py-2 text-right">Valor</th>
                <th className="px-3 py-2 text-right">Ações</th>
              </tr>
            </thead>
            <tbody>
              {pagedHistory.map((entry) => {
                const orderFromHistory = ordersById.get(entry.orderId);
                const hasPendingRefund = orderFromHistory ? hasPendingRefundRetry(orderFromHistory) : false;
                const hasManualRefund = orderFromHistory ? hasManualRefundAction(orderFromHistory) : false;
                return (
                <tr key={entry.id} className="border-t border-slate-100">
                  <td className="px-3 py-2 font-semibold text-slate-800">#{entry.orderId.slice(0, 8)}</td>
                  <td className="px-3 py-2 text-slate-600">{new Date(entry.createdAt).toLocaleString('pt-BR')}</td>
                  <td className="px-3 py-2 text-slate-600">
                    {entry.canceledAt ? new Date(entry.canceledAt).toLocaleString('pt-BR') : '-'}
                  </td>
                  <td className="px-3 py-2 text-slate-600">
                    <span
                      className={`inline-flex rounded-full px-2 py-0.5 text-xs font-semibold ${getHistoryTypeStyle(entry.type)}`}
                    >
                      {entry.type}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-slate-600">{entry.reason || '-'}</td>
                  <td className="px-3 py-2 text-slate-700 font-mono text-xs">{entry.protocol || '-'}</td>
                  <td className="px-3 py-2 text-right font-semibold text-rose-700">R$ {toNumber(entry.amount).toFixed(2)}</td>
                  <td className="px-3 py-2 text-right">
                    {(hasPendingRefund || hasManualRefund) && orderFromHistory ? (
                      <div className="flex justify-end gap-2">
                        {hasPendingRefund && (
                          <button
                            onClick={() => retryPendingRefund(orderFromHistory)}
                            disabled={retryingRefundOrderId === entry.orderId}
                            className="rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            {retryingRefundOrderId === entry.orderId ? 'Retentando...' : 'Retentar'}
                          </button>
                        )}
                        {hasManualRefund && (
                          <button
                            onClick={() => registerManualRefund(orderFromHistory)}
                            disabled={retryingRefundOrderId === entry.orderId}
                            className="rounded-lg border border-indigo-300 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-800 hover:bg-indigo-100 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            {retryingRefundOrderId === entry.orderId ? 'Salvando...' : 'Forçar devolução'}
                          </button>
                        )}
                      </div>
                    ) : (
                      <span className="text-xs text-slate-400">-</span>
                    )}
                  </td>
                </tr>
              )})}
              {pagedHistory.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-3 py-4 text-center text-slate-500">
                    Nenhum cancelamento no recorte atual.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        {filteredCancellationHistory.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm">
            <span className="text-slate-500">
              Página {historyPage} de {historyTotalPages} • {filteredCancellationHistory.length} registro(s)
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setHistoryPage((prev) => Math.max(1, prev - 1))}
                disabled={historyPage <= 1}
                className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
              >
                Anterior
              </button>
              <button
                type="button"
                onClick={() => setHistoryPage((prev) => Math.min(historyTotalPages, prev + 1))}
                disabled={historyPage >= historyTotalPages}
                className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
              >
                Próxima
              </button>
            </div>
          </div>
        )}
      </section>

      {selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-3xl rounded-xl border border-slate-200 bg-white shadow-2xl">
            <div className="border-b border-slate-200 px-5 py-4">
              <h3 className="text-lg font-bold text-slate-900">Estorno do pedido #{selected.id.slice(0, 8)}</h3>
              <p className="text-sm text-slate-600 mt-1">Escolha estorno parcial por item ou estorno total da venda.</p>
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
                            Vendido: {item.quantity} | Usado: {getUsedQty(item)} | Entradas: {getTotalEntries(item)} | Cancelável: {cancelable}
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
                <label className="block text-sm font-semibold text-slate-700 mb-1">Prioridade do estorno financeiro</label>
                <select
                  className={input}
                  value={refundStrategy}
                  onChange={(e) =>
                    setRefundStrategy(
                      e.target.value as 'PROPORTIONAL' | 'PIX_FIRST' | 'CASH_FIRST' | 'PIX_ONLY' | 'CASH_ONLY'
                    )
                  }
                >
                  <option value="PROPORTIONAL">Proporcional (Recomendado)</option>
                  <option value="PIX_FIRST">PIX primeiro</option>
                  <option value="CASH_FIRST">Dinheiro primeiro</option>
                  <option value="PIX_ONLY">Somente PIX (Exclusivo)</option>
                  <option value="CASH_ONLY">Somente Dinheiro (Exclusivo)</option>
                </select>
                <p className="mt-1 text-xs text-slate-500">
                  Define como o valor parcial será distribuído entre as parcelas de pagamento.
                </p>
              </div>

              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                <p className="text-sm font-semibold text-slate-800 mb-2">Prévia financeira do estorno parcial</p>
                <p className="text-sm text-slate-700">Valor selecionado: <span className="font-semibold">R$ {partialSelectedTotal.toFixed(2)}</span></p>
                <div className="mt-2 space-y-1 text-sm text-slate-600">
                  {partialRefundPreview.allocations.length === 0 && (
                    <p>Nenhum valor alocado ainda.</p>
                  )}
                  {partialRefundPreview.allocations.map((entry) => (
                    <p key={entry.method}>
                      {PAYMENT_METHOD_LABEL[normalizePaymentMethod(entry.method) || 'PIX'] || entry.method}: R$ {entry.amount.toFixed(2)}
                    </p>
                  ))}
                </div>
                {partialRefundPreview.missing > 0 && (
                  <p className="mt-2 text-sm font-semibold text-rose-700">
                    Saldo insuficiente para esta estratégia. Falta R$ {partialRefundPreview.missing.toFixed(2)}.
                  </p>
                )}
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


