import { useState, useEffect } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import axios from 'axios';
import QRCode from 'qrcode';
import { PublicHeader } from '../components/PublicHeader';

interface Ticket {
  id: string;
  qrCode: string;
  ticketType: string;
  status: string;
}

interface Order {
  id: string;
  orderId: string;
  total: number;
  createdAt: string;
  Order: {
    id: string;
    status: string;
    total: number;
    createdAt: string;
    OrderItem: Array<{
      quantity: number;
      Ticket: {
        name: string;
        category?: string | null;
      };
      TicketInstance: Ticket[];
    }>;
  };
}

export function OrderTicketsPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { isAuthenticated, customer } = useAuth();
  const [order, setOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(true);
  const [qrImages, setQrImages] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!isAuthenticated) {
      navigate('/login');
      return;
    }
    loadOrder();
  }, [isAuthenticated, id, navigate]);

  const loadOrder = async () => {
    try {
      const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3000';
      const API_KEY = import.meta.env.VITE_API_KEY;
      const token = localStorage.getItem('@AquaTicket:token');

      const response = await axios.get(`${API_URL}/api/public/orders/${id}/tickets`, {
        headers: {
          'x-api-key': API_KEY,
          'Authorization': `Bearer ${token}`
        }
      });

      // Backend retorna { Order: {...} }
      const orderData = response.data.Order ? response.data : { Order: response.data };
      setOrder(orderData);

      // Gerar QR Codes
      const tickets = (orderData.Order?.OrderItem || []).flatMap((item: any) => item.TicketInstance || []);
      const images: Record<string, string> = {};

      for (const ticket of tickets) {
        try {
          const qrDataUrl = await QRCode.toDataURL(ticket.qrCode, {
            width: 256,
            margin: 2,
            color: {
              dark: '#000000',
              light: '#FFFFFF'
            }
          });
          images[ticket.id] = qrDataUrl;
        } catch (error) {
          console.error('Erro ao gerar QR Code:', error);
        }
      }

      setQrImages(images);
    } catch (error) {
      console.error('Erro ao carregar pedido:', error);
      alert('Erro ao carregar ingressos');
    } finally {
      setLoading(false);
    }
  };

  const handleDownloadPDF = () => {
    window.print();
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <div className="inline-block animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
          <p className="mt-4 text-gray-600">Carregando ingressos...</p>
        </div>
      </div>
    );
  }

  if (!order) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="bg-white rounded-xl shadow-lg p-12 text-center">
          <span className="text-6xl block mb-4">❌</span>
          <h2 className="text-2xl font-bold text-gray-800 mb-4">Pedido não encontrado</h2>
          <Link
            to="/minha-conta"
            className="inline-block bg-blue-600 text-white px-6 py-3 rounded-lg hover:bg-blue-700 font-semibold"
          >
            Voltar para Minha Conta
          </Link>
        </div>
      </div>
    );
  }

  const allTickets = (order.Order?.OrderItem || []).flatMap(item => 
    (item.TicketInstance || []).map(instance => ({
      ...instance,
      ticketType: item.Ticket?.name || 'Ingresso',
      ticketCategory: item.Ticket?.category || 'Sem categoria',
    }))
  );

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 to-cyan-50">
      <PublicHeader
        title="Meus Ingressos"
        subtitle="Visualize e imprima seus ingressos"
        backTo="/minha-conta"
        backLabel="Voltar"
        printHidden
        rightContent={(
          <button
            onClick={handleDownloadPDF}
            className="bg-green-600 text-white px-5 py-2.5 rounded-lg hover:bg-green-700 font-semibold"
          >
            Imprimir / PDF
          </button>
        )}
      />

      <div className="container mx-auto px-4 py-8">
        {/* Info do Pedido - Ocultar na impressão */}
        <div className="bg-white rounded-xl shadow-lg p-6 mb-6 print:hidden">
          <h2 className="text-xl font-bold text-gray-800 mb-4">Informações do Pedido</h2>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <div className="text-sm text-gray-600">Número do Pedido</div>
              <div className="font-semibold">#{order.Order?.id?.slice(0, 8) || order.orderId?.slice(0, 8) || 'N/A'}</div>
            </div>
            <div>
              <div className="text-sm text-gray-600">Data</div>
              <div className="font-semibold">
                {new Date(order.Order?.createdAt || order.createdAt).toLocaleDateString('pt-BR')}
              </div>
            </div>
            <div>
              <div className="text-sm text-gray-600">Cliente</div>
              <div className="font-semibold">{customer?.name}</div>
            </div>
            <div>
              <div className="text-sm text-gray-600">Total</div>
              <div className="font-semibold text-green-600">R$ {(order.Order?.total || order.total || 0).toFixed(2)}</div>
            </div>
          </div>
        </div>

        {/* Ingressos */}
        <div className="space-y-4">
          {allTickets.map((ticket, index) => (
            <div
              key={ticket.id}
              className="bg-white rounded-xl shadow-lg p-8 print:break-inside-avoid print:mb-8"
            >
              {/* Cabeçalho */}
              <div className="text-center border-b-2 border-dashed border-gray-300 pb-6 mb-6">
                <div className="text-4xl mb-2">🐠</div>
                <h3 className="text-2xl font-bold text-blue-900">Aquário de Ubatuba</h3>
                <p className="text-gray-600">Rua Guarani, 859 - Itaguá</p>
                <p className="text-gray-600">(12) 3832-1382</p>
              </div>

              {/* Tipo de Ingresso */}
              <div className="text-center mb-6">
                <div className="inline-block bg-blue-100 text-blue-800 px-6 py-2 rounded-full font-bold text-lg">
                  {ticket.ticketType}
                </div>
                <div className="mt-2">
                  <span className="inline-block bg-slate-100 text-slate-700 px-3 py-1 rounded-full font-semibold text-xs">
                    {ticket.ticketCategory}
                  </span>
                </div>
                <div className="text-sm text-gray-600 mt-2">
                  Ingresso #{index + 1} de {allTickets.length}
                </div>
              </div>

              {/* QR Code */}
              <div className="flex flex-col items-center mb-6">
                {qrImages[ticket.id] ? (
                  <img
                    src={qrImages[ticket.id]}
                    alt="QR Code"
                    className="w-64 h-64 border-4 border-gray-200 rounded-lg"
                  />
                ) : (
                  <div className="w-64 h-64 bg-gray-200 flex items-center justify-center rounded-lg">
                    <span className="text-gray-500">Gerando QR Code...</span>
                  </div>
                )}
                <div className="mt-4 text-center">
                  <div className="text-xs text-gray-500 font-mono break-all max-w-xs">
                    {ticket.qrCode}
                  </div>
                </div>
              </div>

              {/* Informações */}
              <div className="bg-gray-50 rounded-lg p-4">
                <h4 className="font-bold text-gray-800 mb-3">ℹ️ Informações Importantes</h4>
                <ul className="text-sm text-gray-700 space-y-2">
                  <li>✓ Válido para um único uso</li>
                  <li>✓ Apresente este QR Code na entrada</li>
                  <li>✓ Não é necessário imprimir (pode mostrar no celular)</li>
                  <li>✓ Horário de funcionamento: Ter-Dom, 10h às 18h</li>
                  <li>✓ Em caso de dúvidas: contato@aquariodeubatuba.com.br</li>
                </ul>
              </div>

              {/* Rodapé */}
              <div className="text-center mt-6 pt-6 border-t border-gray-200">
                <p className="text-sm text-gray-600">
                  Pedido #{order.Order?.id?.slice(0, 8) || order.orderId?.slice(0, 8) || 'N/A'} • {new Date(order.Order?.createdAt || order.createdAt).toLocaleDateString('pt-BR')}
                </p>
                <p className="text-sm text-gray-600">{customer?.name} • {customer?.email}</p>
              </div>
            </div>
          ))}
        </div>

        {/* Botão Voltar - Ocultar na impressão */}
        <div className="text-center mt-8 print:hidden">
          <Link
            to="/minha-conta"
            className="inline-block bg-gray-600 text-white px-8 py-3 rounded-lg hover:bg-gray-700 font-semibold"
          >
            Voltar para Minha Conta
          </Link>
        </div>
      </div>

      {/* Estilos de impressão */}
      <style>{`
        @media print {
          body {
            background: white !important;
          }
          .print\\:hidden {
            display: none !important;
          }
          .print\\:break-inside-avoid {
            break-inside: avoid;
            page-break-inside: avoid;
          }
          .print\\:mb-8 {
            margin-bottom: 2rem !important;
          }
        }
      `}</style>
    </div>
  );
}

