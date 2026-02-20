import { useState, useEffect, useRef } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { PrintModal } from './PrintModal';
import type { PrintModalRef } from './PrintModal';
import { hasPdvPermission, pdvPermissionDeniedMessage } from '../security/pdvPermissions';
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
  fiscalData?: {
    source?: string;
  } | null;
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

export default function UltimasVendas({ onClose }: UltimasVendasProps) {
  const { token, user } = useAuth();
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [reimprimindo, setReimprimindo] = useState<string | null>(null);
  const [ticketsToPrint, setTicketsToPrint] = useState<{ name: string; qrToken: string }[]>([]);
  const [orderIdToPrint, setOrderIdToPrint] = useState<string>('');
  const [cancelTarget, setCancelTarget] = useState<Order | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [cancelingOrderId, setCancelingOrderId] = useState<string | null>(null);
  const [partialQuantities, setPartialQuantities] = useState<Record<string, number>>({});
  const printModalRef = useRef<PrintModalRef>(null);

  useEffect(() => {
    carregarPedidos();
  }, []);

  const carregarPedidos = async () => {
    try {
      setLoading(true);
      const response = await fetch('http://localhost:3000/orders/recent?limit=20&all=true', {
        headers: {
          'Authorization': `Bearer ${token}`,
        },
      });

      if (!response.ok) {
        throw new Error('Erro ao carregar pedidos');
      }

      const data = await response.json();
      
      // Mapear para garantir compatibilidade com PascalCase
      const mappedOrders = data.map((order: any) => ({
        ...order,
        items: order.OrderItem || order.items || [],
        transactions: order.Transaction || order.transactions || [],
        user: order.User || order.user || null,
      }));
      
      setOrders(mappedOrders);
    } catch (error) {
      console.error('Erro ao carregar pedidos:', error);
      alert('Erro ao carregar ultimas vendas');
    } finally {
      setLoading(false);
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
      const response = await fetch(`http://localhost:3000/orders/${orderId}/reprint`, {
        headers: {
          'Authorization': `Bearer ${token}`,
        },
      });

      if (!response.ok) {
        throw new Error('Erro ao buscar dados para reimpressao');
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

      // Registrar reimpressao
      await fetch(`http://localhost:3000/orders/${orderId}/reprint`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
        },
        body: JSON.stringify({ reason: 'Reimpressao solicitada pelo operador' }),
      });

      // Preparar dados para impressao
      const tickets: Array<{ name: string; qrToken: string }> = mappedOrder.items.flatMap((item: OrderItem) => {
        const instances = item.TicketInstance || item.ticketInstances || [];
        return instances.map((instance: TicketInstance) => {
          const qrToken = instance.qrCode || instance.id;
          console.log('Instance:', instance);
          console.log('QR Token final:', qrToken);
          return {
            name: item.ticket?.name || item.Ticket?.name || 'Ingresso',
            qrToken,
          };
        });
      });

      console.log('Tickets preparados para impressao:', tickets);
      
      if (tickets.length === 0) {
        alert('Nenhum ingresso encontrado para reimprimir');
        return;
      }
      
      if (tickets.some((t) => !t.qrToken)) {
        alert('Erro: alguns ingressos não têm QR Code válido');
        console.error('Tickets invalidos:', tickets);
        return;
      }

      console.log('Dados para impressao:', { orderId, tickets });
      
      // Configurar dados para impressao
      setTicketsToPrint(tickets);
      setOrderIdToPrint(orderId);
      
      // Disparar impressao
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

  const abrirCancelamento = (order: Order) => {
    if (!hasPdvPermission(user?.role ?? null, 'pdv.cancel.order')) {
      alert(pdvPermissionDeniedMessage('pdv.cancel.order'));
      return;
    }
    setCancelTarget(order);
    setCancelReason('');
    setAdminPassword('');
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
    setPartialQuantities({});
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

    try {
      setCancelingOrderId(cancelTarget.id);
      const response = await fetch(`http://localhost:3000/orders/${cancelTarget.id}/cancel`, {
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
        alert(data.error || 'Falha ao cancelar venda');
        return;
      }

      alert('Venda cancelada com sucesso.');
      await carregarPedidos();
      setCancelTarget(null);
      setCancelReason('');
      setAdminPassword('');
      setPartialQuantities({});
    } catch (error) {
      console.error('Erro ao cancelar pedido:', error);
      alert('Erro ao cancelar venda');
    } finally {
      setCancelingOrderId(null);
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
      const response = await fetch(`http://localhost:3000/orders/${cancelTarget.id}/cancel-items`, {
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

  return (
    <div className="ultimas-vendas-overlay">
      <div className="ultimas-vendas-modal">
        <div className="modal-header">
          <h2>Últimas Vendas</h2>
          <button className="close-btn" onClick={onClose}>
            X
          </button>
        </div>

        <div className="modal-content">
          {loading ? (
            <div className="loading-container">
              <div className="spinner"></div>
              <p>Carregando vendas...</p>
            </div>
          ) : orders.length === 0 ? (
            <div className="empty-state">
              <p>Nenhuma venda encontrada</p>
            </div>
          ) : (
            <div className="orders-list">
              {orders.map((order) => (
                <div key={order.id} className="order-card">
                  <div className="order-header">
                    <div>
                      <span className="order-id">#{order.id.slice(0, 8)}</span>
                      {getStatusBadge(order.status)}
                      {getOrigemBadge(order)}
                    </div>
                    <span className="order-date">{formatDate(order.createdAt)}</span>
                  </div>

                  <div className="order-items">
                    {(order.items || []).map((item) => (
                      <div key={item.id} className="item-row">
                        <span>{item.quantity}x {item.ticket?.name || item.Ticket?.name || 'Ingresso'}</span>
                        <span>R$ {(item.price * item.quantity).toFixed(2)}</span>
                      </div>
                    ))}
                  </div>

                  <div className="order-footer">
                    <div className="order-total">
                      <span>Total:</span>
                      <span className="total-value">R$ {order.total.toFixed(2)}</span>
                    </div>

                    {order.status === 'PAID' && (
                      <div className="flex items-center gap-2">
                        <button
                          className="btn-reimprimir"
                          onClick={() => handleReimprimir(order.id)}
                          disabled={reimprimindo === order.id || cancelingOrderId === order.id || !hasPdvPermission(user?.role ?? null, 'pdv.reprint')}
                        >
                           {reimprimindo === order.id ? 'Reimprimindo...' : 'Reimprimir'}
                         </button>
                        <button
                          className="btn-reimprimir"
                          onClick={() => abrirCancelamento(order)}
                          disabled={cancelingOrderId === order.id || !hasPdvPermission(user?.role ?? null, 'pdv.cancel.order')}
                        >
                          {cancelingOrderId === order.id ? 'Cancelando...' : 'Cancelar venda'}
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* PrintModal para reimpressao */}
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
          <div className="w-full max-w-md rounded-xl bg-white shadow-2xl border border-slate-200">
            <div className="px-5 py-4 border-b border-slate-200">
              <h3 className="text-lg font-bold text-slate-900">Cancelar venda #{cancelTarget.id.slice(0, 8)}</h3>
              <p className="text-sm text-slate-600 mt-1">Operacao critica: exige senha gerencial.</p>
            </div>
            <div className="px-5 py-4 space-y-3">
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                <p className="text-sm font-semibold text-slate-800 mb-2">Cancelamento parcial por item</p>
                <div className="space-y-2 max-h-44 overflow-auto">
                  {(cancelTarget.items || []).map((item) => {
                    const cancelable = getCancelableQty(item);
                    const name = item.ticket?.name || item.Ticket?.name || 'Ingresso';
                    const selected = Number(partialQuantities[item.id] || 0);
                    return (
                      <div key={item.id} className="grid grid-cols-[1fr_auto_auto] items-center gap-2 text-sm">
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-800 truncate">{name}</p>
                          <p className="text-xs text-slate-500">
                            Vendido: {item.quantity} | Cancelavel: {cancelable}
                          </p>
                        </div>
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
                  placeholder="Ex.: erro de operacao, cliente desistiu..."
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
            <div className="px-5 py-4 border-t border-slate-200 flex justify-end gap-2">
              <button
                onClick={fecharCancelamento}
                disabled={!!cancelingOrderId}
                className="px-4 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 font-semibold disabled:opacity-60"
              >
                Fechar
              </button>
              <button
                onClick={confirmarCancelamentoParcial}
                disabled={!!cancelingOrderId}
                className="px-4 py-2 rounded-lg border border-amber-700 bg-amber-600 text-white hover:bg-amber-700 font-semibold disabled:opacity-60"
              >
                {cancelingOrderId ? 'Aplicando...' : 'Confirmar parcial'}
              </button>
              <button
                onClick={confirmarCancelamento}
                disabled={!!cancelingOrderId}
                className="px-4 py-2 rounded-lg border border-red-700 bg-red-600 text-white hover:bg-red-700 font-semibold disabled:opacity-60"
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
