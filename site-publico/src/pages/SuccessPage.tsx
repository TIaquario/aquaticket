import { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import axios from 'axios';
import QRCode from 'qrcode';
import { PublicHeader } from '../components/PublicHeader';

interface TicketInstance {
  id: string;
  qrCode: string;
  status: string;
}

interface OrderItem {
  quantity: number;
  Ticket: {
    name: string;
    category?: string | null;
  };
  TicketInstance: TicketInstance[];
}

interface Order {
  id: string;
  total: number;
  status: string;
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

  useEffect(() => {
    if (orderId) {
      loadOrder();
    }
  }, [orderId]);

  const loadOrder = async () => {
    try {
      const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3000';
      const API_KEY = import.meta.env.VITE_API_KEY;
      const token = localStorage.getItem('@AquaTicket:token');

      const response = await axios.get(`${API_URL}/api/public/orders/${orderId}/tickets`, {
        headers: {
          'x-api-key': API_KEY,
          'Authorization': `Bearer ${token}`
        }
      });

      const orderData = response.data.Order || response.data;
      setOrder(orderData);

      // Gerar QR Codes
      const allTickets = (orderData.OrderItem || []).flatMap((item: OrderItem) => item.TicketInstance || []);
      const images: Record<string, string> = {};

      for (const ticket of allTickets) {
        try {
          const qrDataUrl = await QRCode.toDataURL(ticket.qrCode, {
            width: 300,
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
    } finally {
      setLoading(false);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <div className="inline-block animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mb-4"></div>
          <p className="text-gray-600">Carregando seus ingressos...</p>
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
          <button
            onClick={() => navigate('/')}
            className="bg-blue-600 text-white px-6 py-3 rounded-lg hover:bg-blue-700 font-semibold"
          >
            Voltar ao Início
          </button>
        </div>
      </div>
    );
  }

  const allTickets = (order.OrderItem || []).flatMap(item => 
    (item.TicketInstance || []).map(instance => ({
      ...instance,
      ticketType: item.Ticket?.name || 'Ingresso',
      ticketCategory: item.Ticket?.category || 'Sem categoria',
    }))
  );

  return (
    <div className="min-h-screen bg-gradient-to-br from-green-50 to-blue-50">
      <PublicHeader
        title="Compra Realizada"
        subtitle="Seus ingressos estao prontos"
        printHidden
        rightContent={(
          <button
            onClick={handlePrint}
            className="bg-green-600 text-white px-5 py-2.5 rounded-lg hover:bg-green-700 font-semibold"
          >
            Imprimir Ingressos
          </button>
        )}
      />

      <div className="container mx-auto px-4 py-8 print:p-0">
        {/* Success Banner - Ocultar na impressão */}
        <div className="max-w-4xl mx-auto bg-gradient-to-r from-green-500 to-green-600 text-white rounded-2xl p-8 text-center mb-8 print:hidden">
          <div className="text-6xl mb-4">✅</div>
          <h2 className="text-3xl font-bold mb-2">Pagamento Confirmado!</h2>
          <p className="text-lg opacity-90">
            Pedido #{order.id.slice(0, 8)} • R$ {order.total.toFixed(2)}
          </p>
          <p className="text-md opacity-90 mt-2">
            {allTickets.length} ingresso(s) • {customer?.name}
          </p>
        </div>

        {/* Ingressos */}
        <div className="space-y-6 print:space-y-0">
          {allTickets.map((ticket, index) => (
            <div
              key={ticket.id}
              className="max-w-4xl mx-auto bg-white rounded-xl shadow-2xl overflow-hidden print:break-inside-avoid print:mb-8 print:max-w-full print:shadow-none print:rounded-none"
            >
              {/* Cabeçalho */}
              <div className="bg-gradient-to-r from-blue-600 to-cyan-600 text-white p-6 text-center">
                <div className="text-5xl mb-2">🐠</div>
                <h3 className="text-3xl font-bold">Aquário de Ubatuba</h3>
                <p className="text-sm opacity-90 mt-1">Rua Guarani, 859 - Itaguá • (12) 3832-1382</p>
              </div>

              {/* Corpo do Ingresso */}
              <div className="p-8">
                {/* Tipo de Ingresso */}
                <div className="text-center mb-6">
                  <div className="inline-block bg-blue-100 text-blue-800 px-8 py-3 rounded-full font-bold text-2xl">
                    {ticket.ticketType}
                  </div>
                  <div className="mt-2">
                    <span className="inline-block bg-slate-100 text-slate-700 px-3 py-1 rounded-full font-semibold text-xs">
                      {ticket.ticketCategory}
                    </span>
                  </div>
                  <div className="text-gray-600 mt-2">
                    Ingresso #{index + 1} de {allTickets.length}
                  </div>
                </div>

                {/* QR Code */}
                <div className="flex flex-col items-center mb-6">
                  {qrImages[ticket.id] ? (
                    <div className="bg-white p-4 rounded-xl shadow-lg border-4 border-gray-200">
                      <img
                        src={qrImages[ticket.id]}
                        alt="QR Code"
                        className="w-72 h-72"
                      />
                    </div>
                  ) : (
                    <div className="w-72 h-72 bg-gray-200 flex items-center justify-center rounded-xl">
                      <span className="text-gray-500">Gerando QR Code...</span>
                    </div>
                  )}
                  <div className="mt-4 text-center bg-gray-100 px-4 py-2 rounded-lg">
                    <div className="text-xs text-gray-500 font-mono break-all max-w-sm">
                      {ticket.qrCode}
                    </div>
                  </div>
                </div>

                {/* Informações do Cliente */}
                <div className="bg-gray-50 rounded-lg p-4 mb-6">
                  <div className="grid grid-cols-2 gap-4 text-sm">
                    <div>
                      <div className="text-gray-600">Cliente</div>
                      <div className="font-semibold">{customer?.name}</div>
                    </div>
                    <div>
                      <div className="text-gray-600">Email</div>
                      <div className="font-semibold">{customer?.email}</div>
                    </div>
                    <div>
                      <div className="text-gray-600">Pedido</div>
                      <div className="font-semibold">#{order.id.slice(0, 8)}</div>
                    </div>
                    <div>
                      <div className="text-gray-600">Data</div>
                      <div className="font-semibold">
                        {new Date(order.createdAt).toLocaleDateString('pt-BR')}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Instruções */}
                <div className="bg-yellow-50 border-2 border-yellow-300 rounded-lg p-4">
                  <h4 className="font-bold text-yellow-900 mb-2">📱 Como Usar</h4>
                  <ul className="text-sm text-yellow-900 space-y-1">
                    <li>✓ Apresente este QR Code na entrada</li>
                    <li>✓ Pode ser no celular ou impresso</li>
                    <li>✓ Válido para um único uso</li>
                    <li>✓ Traga documento com foto</li>
                  </ul>
                </div>

                {/* Horários */}
                <div className="mt-4 text-center text-sm text-gray-600">
                  <p><strong>Horário:</strong> Terça a Domingo, 10h às 18h</p>
                  <p className="mt-1">Dúvidas: contato@aquariodeubatuba.com.br</p>
                </div>
              </div>

              {/* Rodapé com código de barras visual */}
              <div className="bg-gray-800 text-white p-4 text-center text-xs">
                <div className="font-mono opacity-75">
                  {ticket.id.toUpperCase()} • AQUÁRIO DE UBATUBA • BILHETERIA ONLINE
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Botões de Ação - Ocultar na impressão */}
        <div className="max-w-4xl mx-auto mt-8 flex gap-4 print:hidden">
          <button
            onClick={() => navigate('/')}
            className="flex-1 bg-gray-600 text-white py-4 rounded-lg hover:bg-gray-700 font-semibold text-lg"
          >
            🏠 Voltar ao Início
          </button>
          <button
            onClick={() => navigate('/minha-conta')}
            className="flex-1 bg-blue-600 text-white py-4 rounded-lg hover:bg-blue-700 font-semibold text-lg"
          >
            👤 Minha Conta
          </button>
        </div>

        {/* Aviso de Email - Ocultar na impressão */}
        <div className="max-w-4xl mx-auto mt-6 bg-blue-50 border-2 border-blue-300 rounded-lg p-6 text-center print:hidden">
          <p className="text-blue-900">
            📧 <strong>Uma cópia foi enviada para seu email!</strong>
          </p>
          <p className="text-sm text-blue-800 mt-2">
            Não recebeu? Verifique sua caixa de spam ou entre em contato conosco.
          </p>
        </div>
      </div>

      {/* Estilos de impressão */}
      <style>{`
        @media print {
          * {
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
            color-adjust: exact !important;
          }
          
          body {
            background: white !important;
            margin: 0;
            padding: 0;
          }
          
          /* Ocultar elementos não relacionados ao ingresso */
          .print\\:hidden {
            display: none !important;
          }
          
          /* Ocultar fundo da página */
          body > div,
          .min-h-screen {
            background: white !important;
            min-height: auto !important;
          }
          
          /* Remover padding/margin do container */
          .container {
            padding: 0 !important;
            margin: 0 !important;
            max-width: 100% !important;
          }
          
          /* Remover espaçamentos desnecessários */
          .space-y-6 {
            margin: 0 !important;
            padding: 0 !important;
          }
          
          .print\\:space-y-0 {
            gap: 0 !important;
          }
          
          .print\\:p-0 {
            padding: 0 !important;
          }
          
          .print\\:max-w-full {
            max-width: 100% !important;
          }
          
          .print\\:shadow-none {
            box-shadow: none !important;
          }
          
          .print\\:rounded-none {
            border-radius: 0 !important;
          }
          
          /* Cada ingresso em uma página */
          .print\\:break-inside-avoid {
            break-inside: avoid;
            page-break-inside: avoid;
            page-break-after: always;
            margin: 0 !important;
            max-width: 100% !important;
          }
          
          /* Remover page-break do último ingresso */
          .print\\:break-inside-avoid:last-child {
            page-break-after: auto;
          }
          
          .print\\:mb-8 {
            margin-bottom: 0 !important;
          }
          
          @page {
            margin: 1cm;
            size: A4 portrait;
          }
        }
      `}</style>
    </div>
  );
}

