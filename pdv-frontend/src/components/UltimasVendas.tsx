import { useState, useEffect, useRef } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { PrintModal } from './PrintModal';
import type { PrintModalRef } from './PrintModal';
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
  ticket: {
    id: string;
    name: string;
  };
  ticketInstances: TicketInstance[];
}

interface Transaction {
  id: string;
  paymentMethod: string;
  amount: number;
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
}

interface UltimasVendasProps {
  onClose: () => void;
}

export default function UltimasVendas({ onClose }: UltimasVendasProps) {
  const { token } = useAuth();
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [reimprimindo, setReimprimindo] = useState<string | null>(null);
  const [ticketsToPrint, setTicketsToPrint] = useState<{ name: string; qrToken: string }[]>([]);
  const [orderIdToPrint, setOrderIdToPrint] = useState<string>('');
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
      setOrders(data);
    } catch (error) {
      console.error('Erro ao carregar pedidos:', error);
      alert('Erro ao carregar últimas vendas');
    } finally {
      setLoading(false);
    }
  };

  const handleReimprimir = async (orderId: string) => {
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
        throw new Error('Erro ao buscar dados para reimpressão');
      }

      const order = await response.json();

      console.log('Pedido completo:', order);
      console.log('Items:', order.items);
      console.log('TicketInstances do primeiro item:', order.items[0]?.ticketInstances);

      // Registrar reimpressão
      await fetch(`http://localhost:3000/orders/${orderId}/reprint`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
        },
        body: JSON.stringify({ reason: 'Reimpressão solicitada pelo operador' }),
      });

      // Preparar dados para impressão
      const tickets = order.items.flatMap((item: OrderItem) => 
        item.ticketInstances.map((instance: TicketInstance) => {
          const qrToken = instance.qrCode || instance.id;
          console.log('Instance:', instance);
          console.log('QR Token final:', qrToken);
          return {
            name: item.ticket.name,
            qrToken,
          };
        })
      );

      console.log('Tickets preparados para impressão:', tickets);
      
      if (tickets.length === 0) {
        alert('Nenhum ingresso encontrado para reimprimir');
        return;
      }
      
      if (tickets.some(t => !t.qrToken)) {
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
    // Vendas online são feitas pelo usuário ecommerce@aquaticket.com
    const isOnline = order.user?.email === 'ecommerce@aquaticket.com';
    
    if (isOnline) {
      return <span className="origem-badge origem-online">🌐 Online</span>;
    }
    return <span className="origem-badge origem-fisica">🏪 Física</span>;
  };

  return (
    <div className="ultimas-vendas-overlay">
      <div className="ultimas-vendas-modal">
        <div className="modal-header">
          <h2>Últimas Vendas</h2>
          <button className="close-btn" onClick={onClose}>
            ✕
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
                    {order.items.map((item) => (
                      <div key={item.id} className="item-row">
                        <span>{item.quantity}x {item.ticket.name}</span>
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
                      <button
                        className="btn-reimprimir"
                        onClick={() => handleReimprimir(order.id)}
                        disabled={reimprimindo === order.id}
                      >
                        {reimprimindo === order.id ? 'Reimprimindo...' : '🖨️ Reimprimir'}
                      </button>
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
    </div>
  );
}
