import { useState, useEffect, useRef } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { PrintModal } from './PrintModal';
import type { PrintModalRef } from './PrintModal';
import { hasPdvPermission, pdvPermissionDeniedMessage } from '../security/pdvPermissions';
import { printPixReceipt, type PixReceiptPayload } from '../utils/pixReceiptPrint';
import { printThermalReceipt } from '../utils/thermalReceiptPrint';
import { API_BASE_URL } from '../lib/apiBase';
import '../styles/UltimasVendas.css';

interface TicketInstance {
  id: string;
  status: string;
  qrCode?: string | null;
}

interface OrderItem {
  id: string;
  quantity: number;
  price: number;
  ticket?: {
    id: string;
    name: string;
  };
  Ticket?: {
    id: string;
    name: string;
  };
  ticketInstances?: TicketInstance[];
  TicketInstance?: TicketInstance[];
}

interface Transaction {
  id: string;
  paymentMethod: string;
  amount: number;
  fiscalData?: Record<string, unknown> | null;
}

interface Order {
  id: string;
  status: string;
  total: number;
  createdAt: string;
  items: OrderItem[];
  transactions: Transaction[];
  user?: {
    id: string;
    email: string;
    name: string;
  };
  saleSource?: 'ONLINE' | 'PHYSICAL';
}

interface UltimasVendasProps {
  onClose: () => void;
}

type CancelStepStatus = 'idle' | 'running' | 'done' | 'error';

interface CancelFlowState {
  financial: CancelStepStatus;
  order: CancelStepStatus;
  message: string;
}

interface CancelSummaryState {
  level: 'success' | 'warning';
  lines: string[];
}

interface CancelReceiptResponse {
  receipt?: string;
  receiptType?: string;
  protocol?: string;
  error?: string;
}

export default function UltimasVendas({ onClose }: UltimasVendasProps) {
  const { token, user } = useAuth();
  const getTodayDateInput = () => new Date().toLocaleDateString('en-CA');
  const [orders, setOrders] = useState<Order[]>([]);
  const [filterDate, setFilterDate] = useState<string>(getTodayDateInput());
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'PAID' | 'PENDING' | 'CANCELED'>('ALL');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [reimprimindo, setReimprimindo] = useState<string | null>(null);
  const [ticketsToPrint, setTicketsToPrint] = useState<{ name: string; qrToken: string; unitPrice?: number }[]>([]);
  const [orderIdToPrint, setOrderIdToPrint] = useState<string>('');
  const [pdvPixReceiptCopies, setPdvPixReceiptCopies] = useState<number>(2);
  const [pdvTefReceiptCopies, setPdvTefReceiptCopies] = useState<number>(2);
  const [cancelTarget, setCancelTarget] = useState<Order | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [cancelingOrderId, setCancelingOrderId] = useState<string | null>(null);
  const [retryingRefundOrderId, setRetryingRefundOrderId] = useState<string | null>(null);
  const [partialQuantities, setPartialQuantities] = useState<Record<string, number>>({});
  const [cancelSummary, setCancelSummary] = useState<CancelSummaryState | null>(null);
  const [cancelFlow, setCancelFlow] = useState<CancelFlowState | null>(null);
  const [cancelProtocols, setCancelProtocols] = useState<Record<string, string>>({});
  const printModalRef = useRef<PrintModalRef>(null);
  const cacheByDateRef = useRef<Map<string, { orders: Order[]; protocols: Record<string, string> }>>(new Map());
  const fetchAbortRef = useRef<AbortController | null>(null);

  const getStepVisual = (status: CancelStepStatus) => {
    if (status === 'done') {
      return {
        dotClass: 'bg-emerald-500',
        textClass: 'text-emerald-700',
        label: 'concluído',
      };
    }
    if (status === 'error') {
      return {
        dotClass: 'bg-rose-500',
        textClass: 'text-rose-700',
        label: 'erro',
      };
    }
    if (status === 'running') {
      return {
        dotClass: 'bg-amber-500 animate-pulse',
        textClass: 'text-amber-700',
        label: 'em andamento',
      };
    }
    return {
      dotClass: 'bg-slate-300',
      textClass: 'text-slate-500',
      label: 'aguardando',
    };
  };

  const normalizeOrder = (order: unknown): Order => {
    const raw = (order || {}) as Record<string, unknown>;
    return {
      ...(raw as unknown as Order),
      items: (raw.OrderItem as OrderItem[]) || (raw.items as OrderItem[]) || [],
      transactions: (raw.Transaction as Transaction[]) || (raw.transactions as Transaction[]) || [],
      user: (raw.User as Order['user']) || (raw.user as Order['user']) || undefined,
    };
  };

  useEffect(() => {
    carregarPedidos(filterDate);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterDate]);

  useEffect(() => {
    return () => {
      if (fetchAbortRef.current) {
        fetchAbortRef.current.abort();
        fetchAbortRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    const loadPrintSettings = async () => {
      if (!token) return;
      try {
        const response = await fetch(`${API_BASE_URL}/api/settings/operational`, {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        });
        if (!response.ok) return;
        const data = await response.json();
        const pixCopies = Math.min(5, Math.max(1, Number(data?.pdvPixReceiptCopies || 2)));
        const tefCopies = Math.min(5, Math.max(1, Number(data?.pdvTefReceiptCopies || 2)));
        setPdvPixReceiptCopies(pixCopies);
        setPdvTefReceiptCopies(tefCopies);
      } catch {
        // fallback para padrões locais
      }
    };
    loadPrintSettings();
  }, [token]);

  const loadCancelProtocols = async (
    mappedOrders: Order[],
    authToken: string,
    signal?: AbortSignal
  ): Promise<Record<string, string>> => {
    const ordersWithCancellation = mappedOrders.filter((order) => hasCancellationReceipt(order));
    if (!ordersWithCancellation.length) return {};

    const protocolEntries = await Promise.all(
      ordersWithCancellation.map(async (order) => {
        try {
          const receiptResp = await fetch(`${API_BASE_URL}/orders/${order.id}/cancel-receipt`, {
            headers: {
              Authorization: `Bearer ${authToken}`,
            },
            signal,
          });
          const receiptData = (await receiptResp.json().catch(() => ({}))) as CancelReceiptResponse;
          if (!receiptResp.ok || !receiptData.protocol) return null;
          return [order.id, String(receiptData.protocol)] as const;
        } catch {
          return null;
        }
      })
    );

    const nextProtocols: Record<string, string> = {};
    protocolEntries.forEach((entry) => {
      if (!entry) return;
      nextProtocols[entry[0]] = entry[1];
    });
    return nextProtocols;
  };

  const carregarPedidos = async (targetDate?: string) => {
    if (!token) return;
    try {
      const effectiveDate = (targetDate || filterDate || '').trim();
      const cacheKey = effectiveDate || getTodayDateInput();
      const cached = cacheByDateRef.current.get(cacheKey);

      if (cached) {
        setOrders(cached.orders);
        setCancelProtocols(cached.protocols);
        setLoading(false);
        setRefreshing(true);
      } else {
        setLoading(true);
      }

      if (fetchAbortRef.current) {
        fetchAbortRef.current.abort();
      }
      const controller = new AbortController();
      fetchAbortRef.current = controller;

      const query = new URLSearchParams({
        limit: '60',
        all: 'true',
      });
      if (effectiveDate) query.set('date', effectiveDate);
      const response = await fetch(`${API_BASE_URL}/orders/recent?${query.toString()}`, {
        headers: {
          'Authorization': `Bearer ${token}`,
        },
        signal: controller.signal,
      });

      if (!response.ok) {
        throw new Error('Erro ao carregar pedidos');
      }

      const data = await response.json();
      const mappedOrders = (Array.isArray(data) ? data : []).map(normalizeOrder);

      setOrders(mappedOrders);
      setLoading(false);
      setRefreshing(false);

      const nextProtocols = await loadCancelProtocols(mappedOrders, token, controller.signal);
      setCancelProtocols(nextProtocols);
      cacheByDateRef.current.set(cacheKey, { orders: mappedOrders, protocols: nextProtocols });
    } catch (error) {
      if ((error as Error)?.name === 'AbortError') return;
      console.error('Erro ao carregar pedidos:', error);
      alert('Erro ao carregar últimas vendas');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  const handleReimprimir = async (orderId: string) => {
    if (!hasPdvPermission(user?.role ?? null, 'pdv.reprint')) {
      alert(pdvPermissionDeniedMessage('pdv.reprint'));
      return;
    }
    if (!window.confirm('Deseja reimprimir os ingressos deste pedido?')) {
      return;
    }

    try {
      setReimprimindo(orderId);

      // Buscar dados do pedido
      const response = await fetch(`${API_BASE_URL}/orders/${orderId}/reprint`, {
        headers: {
          'Authorization': `Bearer ${token}`,
        },
      });

      if (!response.ok) {
        throw new Error('Erro ao buscar dados para reimpressão');
      }

      const order = await response.json();

      // Mapear para garantir compatibilidade
      const mappedOrder = {
        ...order,
        items: order.OrderItem || order.items || [],
      };

      console.log('Pedido completo:', mappedOrder);
      console.log('Items:', mappedOrder.items);
      console.log('TicketInstances do primeiro item:', mappedOrder.items[0]?.TicketInstance || mappedOrder.items[0]?.ticketInstances);

      // Registrar reimpressão
      await fetch(`${API_BASE_URL}/orders/${orderId}/reprint`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
        },
        body: JSON.stringify({ reason: 'Reimpressão solicitada pelo operador' }),
      });

      // Preparar dados para impressão
      const tickets: Array<{ name: string; qrToken: string; unitPrice?: number }> = mappedOrder.items.flatMap((item: OrderItem) => {
        const instances = item.TicketInstance || item.ticketInstances || [];
        return instances.map((instance: TicketInstance) => {
          const qrToken = instance.qrCode || instance.id;
          console.log('Instance:', instance);
          console.log('QR Token final:', qrToken);
          return {
            name: item.ticket?.name || item.Ticket?.name || 'Ingresso',
            qrToken,
            unitPrice: Number(item.price || 0),
          };
        });
      });

      console.log('Tickets preparados para impressão:', tickets);
      
      if (tickets.length === 0) {
        alert('Nenhum ingresso encontrado para reimprimir');
        return;
      }
      
      if (tickets.some((t) => !t.qrToken)) {
        alert('Erro: alguns ingressos não têm QR Code válido');
        console.error('Tickets inválidos:', tickets);
        return;
      }

      console.log('Dados para impressão:', { orderId, tickets });
      
      // Configurar dados para impressão
      setTicketsToPrint(tickets);
      setOrderIdToPrint(orderId);
      
      // Disparar impressão
      setTimeout(() => {
        printModalRef.current?.handlePrint();
      }, 100);
    } catch (error) {
      console.error('Erro ao reimprimir:', error);
      alert('Erro ao reimprimir pedido');
    } finally {
      setReimprimindo(null);
    }
  };

  const handleComprovantePix = async (orderId: string) => {
    if (!hasPdvPermission(user?.role ?? null, 'pdv.reprint')) {
      alert(pdvPermissionDeniedMessage('pdv.reprint'));
      return;
    }
    try {
      const response = await fetch(`${API_BASE_URL}/payment/pix/receipt/${orderId}`, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      const data = (await response.json().catch(() => ({}))) as PixReceiptPayload & { error?: string };
      if (!response.ok) {
        alert(data.error || 'Erro ao carregar comprovante PIX');
        return;
      }
      if (!data?.orderId) {
        alert('Comprovante PIX não encontrado.');
        return;
      }
      printPixReceipt(data, { copies: pdvPixReceiptCopies });
    } catch (error) {
      console.error('Erro ao reimprimir comprovante PIX:', error);
      alert('Erro ao reimprimir comprovante PIX');
    }
  };

  const hasPixTransaction = (order: Order) =>
    (order.transactions || []).some((tx) => String(tx.paymentMethod || '').toUpperCase() === 'PIX');

  const hasTefTransaction = (order: Order) =>
    (order.transactions || []).some((tx) => {
      const method = String(tx.paymentMethod || '').toUpperCase();
      if (!(method === 'CREDITO' || method === 'CREDIT' || method === 'DEBITO' || method === 'DEBIT')) {
        return false;
      }
      const txId = extractPaymentTransactionId(tx);
      return txId.startsWith('tef_');
    });

  const hasCancellationReceipt = (order: Order) => {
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

  const extractPaymentTransactionId = (tx: Transaction): string => {
    const fiscalMap =
      tx.fiscalData && typeof tx.fiscalData === 'object' && !Array.isArray(tx.fiscalData)
        ? (tx.fiscalData as Record<string, unknown>)
        : {};
    return String(fiscalMap.paymentTransactionId || '').trim();
  };

  const printTefReceipt = (content: string, title: string, copies = 1) => {
    const totalCopies = Math.min(5, Math.max(1, Math.floor(Number(copies || 1))));
    printThermalReceipt({
      title,
      text: String(content || ''),
      copies: totalCopies,
      separateCopies: totalCopies > 1,
      mode: 'POPUP',
      fontSize: 14,
      lineHeight: 1.3,
      labelFontSize: 14,
    });
  };

  const handleComprovanteTef = async (order: Order) => {
    if (!hasPdvPermission(user?.role ?? null, 'pdv.reprint')) {
      alert(pdvPermissionDeniedMessage('pdv.reprint'));
      return;
    }
    try {
      const tefTxIds = Array.from(
        new Set(
          (order.transactions || [])
            .filter((tx) => {
              const method = String(tx.paymentMethod || '').toUpperCase();
              return method === 'CREDITO' || method === 'CREDIT' || method === 'DEBITO' || method === 'DEBIT';
            })
            .map((tx) => extractPaymentTransactionId(tx))
            .filter((txId) => txId.startsWith('tef_'))
        )
      );

      if (!tefTxIds.length) {
        alert('Não há transação TEF associada a este pedido.');
        return;
      }

      const receipts: string[] = [];
      for (const txId of tefTxIds) {
        const response = await fetch(`${API_BASE_URL}/payment/tef/reprint`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ transactionId: txId }),
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok || !data?.receipt) {
          receipts.push(`TEF ${txId}\nFalha ao obter comprovante.`);
          continue;
        }
        receipts.push(`TEF ${txId}\n${String(data.receipt)}`);
      }

      printTefReceipt(
        receipts.join('\n\n--------------------------------\n\n'),
        `COMPROVANTE TEF - PEDIDO ${order.id.slice(0, 8)}`,
        pdvTefReceiptCopies
      );
    } catch (error) {
      console.error('Erro ao reimprimir comprovante TEF:', error);
      alert('Erro ao reimprimir comprovante TEF');
    }
  };

  const handleComprovanteCancelamento = async (orderId: string) => {
    if (!hasPdvPermission(user?.role ?? null, 'pdv.reprint')) {
      alert(pdvPermissionDeniedMessage('pdv.reprint'));
      return;
    }
    try {
      const response = await fetch(`${API_BASE_URL}/orders/${orderId}/cancel-receipt`, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });
      const data = (await response.json().catch(() => ({}))) as CancelReceiptResponse;
      if (!response.ok || !data?.receipt) {
        alert(data.error || 'Erro ao carregar comprovante de cancelamento');
        return;
      }
      if (data.protocol) {
        setCancelProtocols((current) => ({ ...current, [orderId]: String(data.protocol) }));
      }
      const receiptType = String(data.receiptType || '').toUpperCase();
      let titlePrefix = 'COMPROVANTE CANCELAMENTO';
      if (receiptType === 'PARCIAL') titlePrefix = 'COMPROVANTE ESTORNO PARCIAL';
      if (receiptType === 'MISTO') titlePrefix = 'COMPROVANTE CANCELAMENTO / ESTORNO';
      if (receiptType === 'TOTAL') titlePrefix = 'COMPROVANTE CANCELAMENTO TOTAL';
      printTefReceipt(String(data.receipt), `${titlePrefix} - PEDIDO ${orderId.slice(0, 8)}`, pdvTefReceiptCopies);
    } catch (error) {
      console.error('Erro ao imprimir comprovante de cancelamento:', error);
      alert('Erro ao imprimir comprovante de cancelamento');
    }
  };

  const abrirCancelamento = (order: Order) => {
    if (!hasPdvPermission(user?.role ?? null, 'pdv.cancel.order')) {
      alert(pdvPermissionDeniedMessage('pdv.cancel.order'));
      return;
    }
    setCancelTarget(order);
    setCancelReason('');
    setAdminPassword('');
    setCancelSummary(null);
    setCancelFlow(null);
    const initialQuantities: Record<string, number> = {};
    (order.items || []).forEach((item) => {
      initialQuantities[item.id] = 0;
    });
    setPartialQuantities(initialQuantities);
  };

  const fecharCancelamento = () => {
    if (cancelingOrderId) return;
    setCancelTarget(null);
    setCancelReason('');
    setAdminPassword('');
    setCancelSummary(null);
    setCancelFlow(null);
    setPartialQuantities({});
  };

  const buildFinancialSummary = (financialSync: Array<Record<string, unknown>>) => {
    const lines = financialSync.map((entry) => {
      const method = String(entry.paymentMethod || 'PAGAMENTO').toUpperCase();
      const status = String(entry.status || 'DESCONHECIDO').toUpperCase();
      const message = String(entry.message || '').trim();
      return `${method}: ${status}${message ? ` - ${message}` : ''}`;
    });
    const hasPending = financialSync.some((entry) => String(entry.status || '').toUpperCase() !== 'CANCELED');
    return { level: hasPending ? 'warning' as const : 'success' as const, lines };
  };

  const confirmarCancelamento = async () => {
    if (!cancelTarget) return;
    if (!cancelReason.trim()) {
      alert('Informe o motivo do cancelamento.');
      return;
    }
    if (!adminPassword.trim()) {
      alert('Informe a senha gerencial.');
      return;
    }
    const totalItems = (cancelTarget.items || []).reduce((acc, item) => acc + Number(item.quantity || 0), 0);
    const totalValue = Number(cancelTarget.total || 0).toFixed(2);
    const confirmMessage =
      `Confirma o cancelamento total da venda #${cancelTarget.id.slice(0, 8)}?\n\n` +
      `Itens da venda: ${totalItems}\n` +
      `Valor total: R$ ${totalValue}\n` +
      `Motivo: ${cancelReason.trim()}`;
    if (!window.confirm(confirmMessage)) {
      return;
    }

    try {
      setCancelingOrderId(cancelTarget.id);
      setCancelFlow({
        financial: 'running',
        order: 'idle',
        message: 'Etapa 1/2: cancelando financeiro (PIX/Cartão)...',
      });
      const response = await fetch(`${API_BASE_URL}/orders/${cancelTarget.id}/cancel`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          reason: cancelReason.trim(),
          adminPassword: adminPassword.trim(),
        }),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        const errorMessage = String(data.error || 'Falha ao cancelar venda');
        const lower = errorMessage.toLowerCase();
        if (lower.includes('senha gerencial invalida')) {
          setCancelFlow({
            financial: 'error',
            order: 'idle',
            message: 'Senha gerencial inválida. Cancelamento bloqueado.',
          });
        } else if (lower.includes('financeir') || lower.includes('transação') || lower.includes('transacao')) {
          setCancelFlow({
            financial: 'error',
            order: 'idle',
            message: errorMessage,
          });
        } else {
          setCancelFlow({
            financial: 'done',
            order: 'error',
            message: errorMessage,
          });
        }
        alert(errorMessage);
        return;
      }

      setCancelFlow({
        financial: 'done',
        order: 'running',
        message: 'Etapa 2/2: finalizando cancelamento da venda...',
      });

      const financialSync = Array.isArray(data.financialSync) ? (data.financialSync as Array<Record<string, unknown>>) : [];
      if (financialSync.length) {
        setCancelSummary(buildFinancialSummary(financialSync));
      } else {
        setCancelSummary({
          level: 'success',
          lines: ['Venda cancelada com sucesso.'],
        });
      }
      setCancelFlow({
        financial: 'done',
        order: 'done',
        message: 'Cancelamento total concluído com sucesso.',
      });
      await carregarPedidos();
    } catch (error) {
      console.error('Erro ao cancelar pedido:', error);
      setCancelFlow({
        financial: 'error',
        order: 'idle',
        message: 'Erro inesperado ao cancelar venda.',
      });
      alert('Erro ao cancelar venda');
    } finally {
      setCancelingOrderId(null);
    }
  };

  const reprocessarEstornoPendente = async () => {
    if (!cancelTarget) return;
    if (!adminPassword.trim()) {
      alert('Informe a senha gerencial.');
      return;
    }

    try {
      setRetryingRefundOrderId(cancelTarget.id);
      const response = await fetch(`${API_BASE_URL}/orders/${cancelTarget.id}/refund/retry`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ adminPassword: adminPassword.trim() }),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        alert(data.error || 'Falha ao reprocessar estorno pendente');
        return;
      }

      const financialSync = Array.isArray(data.financialSync) ? (data.financialSync as Array<Record<string, unknown>>) : [];
      if (financialSync.length) {
        setCancelSummary(buildFinancialSummary(financialSync));
      } else {
        setCancelSummary({
          level: 'success',
          lines: [String(data.message || 'Nenhum estorno pendente para reprocessar.')],
        });
      }

      await carregarPedidos();
    } catch (error) {
      console.error('Erro ao reprocessar estorno:', error);
      alert('Erro ao reprocessar estorno pendente');
    } finally {
      setRetryingRefundOrderId(null);
    }
  };

  const getCancelableQty = (item: OrderItem) => {
    const instances = item.TicketInstance || item.ticketInstances || [];
    return instances.filter((instance) => instance.status === 'VALID').length;
  };

  const confirmarCancelamentoParcial = async () => {
    if (!cancelTarget) return;
    if (!cancelReason.trim()) {
      alert('Informe o motivo do cancelamento.');
      return;
    }
    if (!adminPassword.trim()) {
      alert('Informe a senha gerencial.');
      return;
    }

    const selectedItems = (cancelTarget.items || [])
      .map((item) => ({
        orderItemId: item.id,
        quantity: Number(partialQuantities[item.id] || 0),
        max: getCancelableQty(item),
      }))
      .filter((item) => Number.isFinite(item.quantity) && item.quantity > 0);

    if (!selectedItems.length) {
      alert('Informe ao menos 1 item com quantidade para cancelamento parcial.');
      return;
    }
    if (selectedItems.some((item) => item.quantity > item.max)) {
      alert('Existe item com quantidade acima do permitido para cancelamento parcial.');
      return;
    }

    try {
      setCancelingOrderId(cancelTarget.id);
      const response = await fetch(`${API_BASE_URL}/orders/${cancelTarget.id}/cancel-items`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          reason: cancelReason.trim(),
          adminPassword: adminPassword.trim(),
          items: selectedItems.map((item) => ({
            orderItemId: item.orderItemId,
            quantity: item.quantity,
          })),
        }),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        alert(data.error || 'Falha ao cancelar parcialmente');
        return;
      }

      alert('Cancelamento parcial aplicado com sucesso.');
      await carregarPedidos();
      setCancelTarget(null);
      setCancelReason('');
      setAdminPassword('');
      setPartialQuantities({});
    } catch (error) {
      console.error('Erro ao cancelar parcialmente:', error);
      alert('Erro ao cancelar parcialmente');
    } finally {
      setCancelingOrderId(null);
    }
  };

  const formatDate = (dateString: string) => {
    const date = new Date(dateString);
    return date.toLocaleString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'PAID':
        return <span className="status-badge status-paid">Pago</span>;
      case 'CANCELED':
        return <span className="status-badge status-canceled">Cancelado</span>;
      default:
        return <span className="status-badge status-pending">Pendente</span>;
    }
  };

  const getStatusLabel = (status: string) => {
    const normalized = String(status || '').toUpperCase();
    if (normalized === 'PAID') return 'Pago';
    if (normalized === 'CANCELED') return 'Cancelado';
    return 'Pendente';
  };

  const getOrigemBadge = (order: Order) => {
    const isOnlineBySource = order.saleSource === 'ONLINE';
    const isOnlineByUser = order.user?.email === 'ecommerce@aquaticket.com';
    const isOnlineByTransaction = (order.transactions || []).some((tx: Transaction) => {
      const source = tx?.fiscalData?.source;
      return source === 'external_api' || source === 'site_public';
    });
    const isOnline = isOnlineBySource || isOnlineByUser || isOnlineByTransaction;

    if (isOnline) {
      return <span className="origem-badge origem-online">Online</span>;
    }
    return <span className="origem-badge origem-fisica">Física</span>;
  };

  const normalizePaymentMethodLabel = (method: string) => {
    const normalized = String(method || '').trim().toUpperCase();
    if (normalized === 'PIX') return 'PIX';
    if (normalized === 'DINHEIRO' || normalized === 'CASH' || normalized === 'MONEY') return 'Dinheiro';
    if (normalized === 'CREDITO' || normalized === 'CREDIT') return 'Crédito';
    if (normalized === 'DEBITO' || normalized === 'DEBIT') return 'Débito';
    return normalized || 'Outro';
  };

  const isSplitPayment = (order: Order) => (order.transactions || []).length > 1;

  const getPaymentBreakdown = (order: Order) => {
    const txs = (order.transactions || []).filter((tx) => Number(tx.amount) > 0);
    return txs
      .map((tx) => `${normalizePaymentMethodLabel(tx.paymentMethod)} R$ ${Number(tx.amount || 0).toFixed(2)}`)
      .join(' + ');
  };

  const getPaymentSummary = (order: Order) =>
    (order.transactions || [])
      .filter((tx) => Number(tx.amount) > 0)
      .map((tx, idx) => ({
        id: `${order.id}-${idx}-${tx.paymentMethod}`,
        label: normalizePaymentMethodLabel(tx.paymentMethod),
        amount: Number(tx.amount || 0),
      }));

  const partialSelection = cancelTarget
    ? (cancelTarget.items || []).reduce(
        (acc, item) => {
          const selected = Math.max(0, Number(partialQuantities[item.id] || 0));
          if (!selected) return acc;
          acc.items += 1;
          acc.units += selected;
          acc.value += selected * Number(item.price || 0);
          return acc;
        },
        { items: 0, units: 0, value: 0 }
      )
    : { items: 0, units: 0, value: 0 };

  const hasPartialSelection = partialSelection.units > 0;
  const filteredOrders = (() => {
    const normalizedSearch = searchTerm.trim().toLowerCase();
    return orders.filter((order) => {
      const normalizedStatus = String(order.status || '').toUpperCase();
      const statusOk =
        statusFilter === 'ALL' ||
        (statusFilter === 'PENDING'
          ? normalizedStatus !== 'PAID' && normalizedStatus !== 'CANCELED'
          : normalizedStatus === statusFilter);
      if (!statusOk) return false;
      if (!normalizedSearch) return true;
      const paymentText = (order.transactions || [])
        .map((tx) => normalizePaymentMethodLabel(tx.paymentMethod))
        .join(' ')
        .toLowerCase();
      const itemText = (order.items || [])
        .map((item) => item.ticket?.name || item.Ticket?.name || 'ingresso')
        .join(' ')
        .toLowerCase();
      const haystack = [
        order.id,
        order.user?.name || '',
        order.user?.email || '',
        paymentText,
        itemText,
        getStatusLabel(order.status),
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(normalizedSearch);
    });
  })();

  const paidCount = filteredOrders.filter((order) => order.status === 'PAID').length;
  const canceledCount = filteredOrders.filter((order) => order.status === 'CANCELED').length;
  const pendingCount = filteredOrders.length - paidCount - canceledCount;

  return (
    <div className="ultimas-vendas-overlay">
      <div className="ultimas-vendas-modal">
        <div className="modal-header">
          <div className="modal-header-copy">
            <h2>Últimas Vendas</h2>
            <p>Reimpressão, comprovantes e cancelamentos das vendas filtradas por data.</p>
          </div>
          <div className="ultimas-vendas-header-actions">
            <div className="ultimas-vendas-date-filter ultimas-vendas-date-filter-date">
              <label htmlFor="ultimas-vendas-date">Data</label>
              <div className="ultimas-vendas-inline-row">
                <input
                  id="ultimas-vendas-date"
                  type="date"
                  value={filterDate}
                  max={new Date().toLocaleDateString('en-CA')}
                  onChange={(e) => setFilterDate(e.target.value)}
                />
                <button
                  type="button"
                  className="btn-reload-day"
                  onClick={() => carregarPedidos(filterDate)}
                  disabled={loading || refreshing}
                >
                  {loading || refreshing ? 'Atualizando...' : 'Atualizar'}
                </button>
              </div>
            </div>
            <div className="ultimas-vendas-date-filter">
              <label htmlFor="ultimas-vendas-status">Status</label>
              <select
                id="ultimas-vendas-status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'ALL' | 'PAID' | 'PENDING' | 'CANCELED')}
                className="ultimas-vendas-field"
              >
                <option value="ALL">Todos</option>
                <option value="PAID">Pago</option>
                <option value="PENDING">Pendente</option>
                <option value="CANCELED">Cancelado</option>
              </select>
            </div>
            <div className="ultimas-vendas-date-filter">
              <label htmlFor="ultimas-vendas-search">Buscar</label>
              <input
                id="ultimas-vendas-search"
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="pedido, cliente, pagamento..."
                className="ultimas-vendas-field"
              />
            </div>
            <div className="ultimas-vendas-actions-row">
              <button
                type="button"
                className="btn-reload-day btn-light"
                onClick={() => {
                  setSearchTerm('');
                  setStatusFilter('ALL');
                }}
              >
                Limpar
              </button>
            </div>
          </div>
          <button className="close-btn" onClick={onClose} aria-label="Fechar últimas vendas">
            ×
          </button>
        </div>

        <div className="modal-content">
          {!loading && orders.length > 0 && (
            <div className="ultimas-vendas-summary mb-4 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-700">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold">{filteredOrders.length} de {orders.length} vendas exibidas</span>
                <span className="text-slate-500">
                  Exibindo dia {filterDate ? new Date(`${filterDate}T00:00:00`).toLocaleDateString('pt-BR') : 'atual'}.
                </span>
              </div>
              {refreshing ? (
                <div className="mt-2 text-xs font-semibold uppercase tracking-[0.08em] text-cyan-700">
                  Atualizando em segundo plano...
                </div>
              ) : null}
              <div className="ultimas-vendas-summary-grid">
                <div className="ultimas-vendas-summary-card">
                  <span className="ultimas-vendas-summary-label">Pagas</span>
                  <strong>{paidCount}</strong>
                </div>
                <div className="ultimas-vendas-summary-card">
                  <span className="ultimas-vendas-summary-label">Pendentes</span>
                  <strong>{pendingCount}</strong>
                </div>
                <div className="ultimas-vendas-summary-card">
                  <span className="ultimas-vendas-summary-label">Canceladas</span>
                  <strong>{canceledCount}</strong>
                </div>
                <div className="ultimas-vendas-summary-card ultimas-vendas-summary-card-wide">
                  <span className="ultimas-vendas-summary-label">Foco do operador</span>
                  <strong>Ingressos, comprovantes e cancelamentos</strong>
                </div>
              </div>
            </div>
          )}
          {loading ? (
            <div className="loading-container">
              <div className="spinner"></div>
              <p>Carregando vendas...</p>
            </div>
          ) : filteredOrders.length === 0 ? (
            <div className="empty-state">
              <p>Nenhuma venda encontrada para os filtros selecionados</p>
            </div>
          ) : (
            <div className="orders-list">
              {filteredOrders.map((order) => (
                <div key={order.id} className="order-card">
                  <div className="order-header">
                    <div>
                      <span className="order-id">#{order.id.slice(0, 8)}</span>
                      {getStatusBadge(order.status)}
                      {getOrigemBadge(order)}
                      {isSplitPayment(order) && (
                        <span className="pagamento-badge pagamento-split">Pagamento dividido</span>
                      )}
                    </div>
                    <span className="order-date">{formatDate(order.createdAt)}</span>
                  </div>

                  <div className="order-context-strip">
                    <span>Itens: {(order.items || []).reduce((acc, item) => acc + Number(item.quantity || 0), 0)}</span>
                    <span>Pagamento: {isSplitPayment(order) ? 'Dividido' : getPaymentSummary(order)[0]?.label || '-'}</span>
                    {order.user?.name && <span>Operador: {order.user.name}</span>}
                  </div>

                  <div className="order-items">
                    {(order.items || []).map((item) => (
                      <div key={item.id} className="item-row">
                        <span>{item.quantity}x {item.ticket?.name || item.Ticket?.name || 'Ingresso'}</span>
                        <span>R$ {(item.price * item.quantity).toFixed(2)}</span>
                      </div>
                    ))}
                  </div>

                  <div className="order-financial-strip">
                    <div className="order-payment-chips">
                      {getPaymentSummary(order).map((payment) => (
                        <span key={payment.id} className="order-payment-chip">
                          <strong>{payment.label}</strong>
                          <span>R$ {payment.amount.toFixed(2)}</span>
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="order-footer">
                    <div className="order-total">
                      <span>Total:</span>
                      <span className="total-value">R$ {order.total.toFixed(2)}</span>
                      {isSplitPayment(order) && (
                        <span className="payment-breakdown">{getPaymentBreakdown(order)}</span>
                      )}
                      {cancelProtocols[order.id] && (
                        <span className="payment-breakdown">Protocolo canc.: {cancelProtocols[order.id]}</span>
                      )}
                    </div>

                    {order.status === 'PAID' && (
                      <div className="order-actions-panel">
                        <div className="order-action-group">
                          <span className="order-action-label">Ingressos</span>
                          <button
                            className="btn-reimprimir btn-ticket"
                            onClick={() => handleReimprimir(order.id)}
                            disabled={
                              reimprimindo === order.id ||
                              cancelingOrderId === order.id ||
                              !hasPdvPermission(user?.role ?? null, 'pdv.reprint')
                            }
                          >
                            {reimprimindo === order.id ? 'Reimprimindo...' : 'Reimprimir ingressos'}
                          </button>
                        </div>

                        <div className="order-action-group">
                          <span className="order-action-label">Comprovantes</span>
                          <div className="order-action-buttons">
                            {hasCancellationReceipt(order) && (
                              <button
                                className="btn-reimprimir btn-cancel-receipt"
                                onClick={() => handleComprovanteCancelamento(order.id)}
                                disabled={cancelingOrderId === order.id || !hasPdvPermission(user?.role ?? null, 'pdv.reprint')}
                              >
                                Comp. cancel.
                              </button>
                            )}
                            {hasPixTransaction(order) && (
                              <button
                                className="btn-reimprimir btn-pix"
                                onClick={() => handleComprovantePix(order.id)}
                                disabled={cancelingOrderId === order.id || !hasPdvPermission(user?.role ?? null, 'pdv.reprint')}
                              >
                                PIX
                              </button>
                            )}
                            {hasTefTransaction(order) && (
                              <button
                                className="btn-reimprimir btn-tef"
                                onClick={() => handleComprovanteTef(order)}
                                disabled={cancelingOrderId === order.id || !hasPdvPermission(user?.role ?? null, 'pdv.reprint')}
                              >
                                TEF
                              </button>
                            )}
                          </div>
                        </div>

                        <div className="order-action-group order-action-group-danger">
                          <span className="order-action-label">Cancelamento</span>
                          <button
                            className="btn-reimprimir btn-danger"
                            onClick={() => abrirCancelamento(order)}
                            disabled={cancelingOrderId === order.id || !hasPdvPermission(user?.role ?? null, 'pdv.cancel.order')}
                          >
                            {cancelingOrderId === order.id ? 'Cancelando...' : 'Cancelar venda'}
                          </button>
                        </div>
                      </div>
                    )}
                    {order.status === 'CANCELED' && (
                      <div className="order-actions-panel order-actions-panel-single">
                        <div className="order-action-group">
                          <span className="order-action-label">Comprovantes</span>
                          <button
                            className="btn-reimprimir btn-cancel-receipt"
                            onClick={() => handleComprovanteCancelamento(order.id)}
                            disabled={!hasPdvPermission(user?.role ?? null, 'pdv.reprint')}
                          >
                            Comprovante de cancelamento
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* PrintModal para reimpressão */}
      {ticketsToPrint.length > 0 && (
        <PrintModal
          ref={printModalRef}
          tickets={ticketsToPrint}
          orderId={orderIdToPrint}
          onAfterPrint={() => {
            setTicketsToPrint([]);
            setOrderIdToPrint('');
            setReimprimindo(null);
          }}
        />
      )}

      {cancelTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4">
          <div className="cancel-modal w-full max-w-2xl rounded-xl bg-white shadow-2xl border border-slate-200">
            <div className="px-5 py-4 border-b border-slate-200">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="text-lg font-bold text-slate-900">Cancelar venda #{cancelTarget.id.slice(0, 8)}</h3>
                  <p className="text-sm text-slate-600 mt-1">Operação crítica: exige senha gerencial.</p>
                </div>
                <div className="cancel-modal-order-summary">
                  <span className="cancel-modal-summary-label">Total da venda</span>
                  <strong>R$ {Number(cancelTarget.total || 0).toFixed(2)}</strong>
                </div>
              </div>
            </div>
              <div className="cancel-modal-body px-5 py-4 space-y-4">
                <div className="cancel-mode-grid">
                  <div className="cancel-mode-card">
                    <span className="cancel-mode-step">1</span>
                    <div>
                      <p className="cancel-mode-title">Cancelamento parcial</p>
                      <p className="cancel-mode-text">Escolha quantidades específicas por item e preserve o restante da venda.</p>
                    </div>
                  </div>
                  <div className="cancel-mode-card cancel-mode-card-danger">
                    <span className="cancel-mode-step">2</span>
                    <div>
                      <p className="cancel-mode-title">Cancelamento total</p>
                      <p className="cancel-mode-text">Cancela toda a venda e sincroniza o financeiro antes de encerrar o pedido.</p>
                    </div>
                  </div>
                </div>

                <div className="cancel-confirmation-strip">
                  <div className="cancel-confirmation-block">
                    <span className="cancel-confirmation-label">Parcial selecionado</span>
                    <strong>{hasPartialSelection ? `${partialSelection.units} unidade(s)` : 'Nenhuma seleção'}</strong>
                    <span>Valor estimado: R$ {partialSelection.value.toFixed(2)}</span>
                  </div>
                  <div className="cancel-confirmation-block cancel-confirmation-block-danger">
                    <span className="cancel-confirmation-label">Total da venda</span>
                    <strong>R$ {Number(cancelTarget.total || 0).toFixed(2)}</strong>
                    <span>Use o total somente quando toda a venda deve ser cancelada.</span>
                  </div>
                </div>

                {cancelFlow && (
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                    <p className="text-sm font-semibold text-slate-800 mb-2">Progresso do cancelamento</p>
                    <div className="space-y-1 text-xs">
                      <div className="flex items-center gap-2">
                        <span className={`h-2.5 w-2.5 rounded-full ${getStepVisual(cancelFlow.financial).dotClass}`} />
                        <p className={getStepVisual(cancelFlow.financial).textClass}>
                          1. Financeiro (PIX/Cartão): {getStepVisual(cancelFlow.financial).label}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className={`h-2.5 w-2.5 rounded-full ${getStepVisual(cancelFlow.order).dotClass}`} />
                        <p className={getStepVisual(cancelFlow.order).textClass}>
                          2. Venda (pedido): {getStepVisual(cancelFlow.order).label}
                        </p>
                      </div>
                    </div>
                    <p className="mt-2 text-xs text-slate-700">{cancelFlow.message}</p>
                  </div>
                )}
                {cancelSummary && (
                  <div
                    className={`rounded-lg border p-3 ${
                      cancelSummary.level === 'success'
                        ? 'border-emerald-300 bg-emerald-50'
                        : 'border-amber-300 bg-amber-50'
                    }`}
                  >
                    <p
                      className={`text-sm font-semibold ${
                        cancelSummary.level === 'success' ? 'text-emerald-800' : 'text-amber-800'
                      }`}
                    >
                      Resultado financeiro do cancelamento
                    </p>
                    <ul className="mt-2 space-y-1 text-xs text-slate-700">
                      {cancelSummary.lines.map((line, idx) => (
                        <li key={`cancel-summary-${idx}`}>- {line}</li>
                      ))}
                    </ul>
                  </div>
                )}
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                <div className="cancel-section-header">
                  <div>
                    <p className="text-sm font-semibold text-slate-800">Cancelamento parcial por item</p>
                    <p className="text-xs text-slate-500 mt-1">Defina somente o que deve ser estornado ou cancelado nesta venda.</p>
                  </div>
                  <div className="cancel-selection-summary">
                    <span>{partialSelection.items} item(ns)</span>
                    <span>{partialSelection.units} unidade(s)</span>
                    <strong>R$ {partialSelection.value.toFixed(2)}</strong>
                  </div>
                </div>
                {!hasPartialSelection && (
                  <div className="cancel-empty-warning">
                    Nenhum item selecionado para cancelamento parcial. Ajuste as quantidades abaixo para habilitar a confirmação parcial.
                  </div>
                )}
                <div className="space-y-2 max-h-52 overflow-auto mt-3">
                  {(cancelTarget.items || []).map((item) => {
                    const cancelable = getCancelableQty(item);
                    const name = item.ticket?.name || item.Ticket?.name || 'Ingresso';
                    const selected = Number(partialQuantities[item.id] || 0);
                    return (
                      <div key={item.id} className="cancel-item-row">
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-800 truncate">{name}</p>
                          <p className="text-xs text-slate-500">
                            Vendido: {item.quantity} | Cancelável: {cancelable} | Unitário: R$ {Number(item.price || 0).toFixed(2)}
                          </p>
                        </div>
                        <div className="cancel-item-input">
                          <input
                            type="number"
                            min={0}
                            max={cancelable}
                            value={selected}
                            onChange={(e) =>
                              setPartialQuantities((current) => ({
                                ...current,
                                [item.id]: Math.max(0, Number(e.target.value || 0)),
                              }))
                            }
                            className="w-20 rounded border border-slate-300 px-2 py-1 text-right"
                          />
                          <span className="text-xs text-slate-500">un</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1">Motivo</label>
                <textarea
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  rows={3}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-blue-500"
                  placeholder="Ex.: erro de operação, cliente desistiu..."
                />
              </div>
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1">Senha gerencial</label>
                <input
                  type="password"
                  value={adminPassword}
                  onChange={(e) => setAdminPassword(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-blue-500"
                  placeholder="Informe a senha de administrador"
                />
              </div>
            </div>
            <div className="cancel-modal-footer px-5 py-4 border-t border-slate-200 flex justify-end gap-2">
              <button
                onClick={fecharCancelamento}
                disabled={!!cancelingOrderId || !!retryingRefundOrderId}
                className="px-4 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 font-semibold disabled:opacity-60"
              >
                Fechar
              </button>
              <button
                onClick={reprocessarEstornoPendente}
                disabled={!!cancelingOrderId || !!retryingRefundOrderId}
                className="px-4 py-2 rounded-lg border border-blue-700 bg-blue-600 text-white hover:bg-blue-700 font-semibold disabled:opacity-60"
              >
                {retryingRefundOrderId ? 'Reprocessando...' : 'Reprocessar estorno pendente'}
              </button>
              <button
                onClick={confirmarCancelamentoParcial}
                disabled={!!cancelingOrderId || !!retryingRefundOrderId || !hasPartialSelection}
                className="cancel-action-btn cancel-action-btn-partial px-4 py-2 rounded-lg border border-amber-700 bg-amber-600 text-white hover:bg-amber-700 font-semibold disabled:opacity-60"
              >
                {cancelingOrderId ? 'Aplicando...' : 'Confirmar parcial'}
              </button>
              <button
                onClick={confirmarCancelamento}
                disabled={!!cancelingOrderId || !!retryingRefundOrderId}
                className="cancel-action-btn cancel-action-btn-total px-4 py-2 rounded-lg border border-red-700 bg-red-600 text-white hover:bg-red-700 font-semibold disabled:opacity-60"
              >
                {cancelingOrderId ? 'Cancelando...' : 'Confirmar total'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

