import { useEffect, useState } from 'react';
import { useParams, useLocation, useNavigate } from 'react-router-dom';

interface Ticket {
  id: string;
  qrCode: string;
  ticketType: string;
  status: string;
}

interface OrderData {
  orderId: string;
  total: number;
  tickets: Ticket[];
  message: string;
}

export function SuccessPage() {
  const { orderId } = useParams<{ orderId: string }>();
  const location = useLocation();
  const navigate = useNavigate();
  const [orderData, setOrderData] = useState<OrderData | null>(null);

  useEffect(() => {
    if (location.state?.orderData) {
      setOrderData(location.state.orderData);
    }
  }, [location]);

  if (!orderData) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <div className="inline-block animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mb-4"></div>
          <p className="text-gray-600">Carregando...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-green-50 to-blue-50">
      {/* Header */}
      <header className="bg-white shadow-md">
        <div className="container mx-auto px-4 py-4">
          <div className="flex items-center gap-3">
            <span className="text-3xl">🐠</span>
            <h1 className="text-2xl font-bold text-gray-800">Aquário de Ubatuba</h1>
          </div>
        </div>
      </header>

      <div className="container mx-auto px-4 py-12">
        {/* Success Message */}
        <div className="max-w-4xl mx-auto bg-white rounded-2xl shadow-2xl overflow-hidden">
          
          {/* Success Banner */}
          <div className="bg-gradient-to-r from-green-500 to-green-600 text-white p-8 text-center">
            <div className="text-6xl mb-4">✅</div>
            <h2 className="text-3xl font-bold mb-2">Compra Realizada com Sucesso!</h2>
            <p className="text-lg opacity-90">
              Seus ingressos foram enviados para o seu email
            </p>
          </div>

          {/* Order Info */}
          <div className="p-8">
            <div className="bg-blue-50 border-2 border-blue-300 rounded-lg p-6 mb-8">
              <h3 className="text-xl font-bold text-blue-900 mb-4">📧 Verifique seu Email</h3>
              <p className="text-blue-800 mb-2">
                Enviamos uma mensagem com todos os seus ingressos e QR Codes.
              </p>
              <p className="text-sm text-blue-700">
                <strong>Pedido:</strong> #{orderId?.substring(0, 8).toUpperCase()}
              </p>
              <p className="text-sm text-blue-700">
                <strong>Total:</strong> R$ {orderData.total.toFixed(2)}
              </p>
              <p className="text-sm text-blue-700">
                <strong>Ingressos:</strong> {orderData.tickets.length} ingresso(s)
              </p>
            </div>

            {/* Tickets Display */}
            <h3 className="text-2xl font-bold text-gray-800 mb-4">🎫 Seus Ingressos</h3>
            <div className="space-y-4 mb-8">
              {orderData.tickets.map((ticket, index) => (
                <div
                  key={ticket.id}
                  className="bg-gradient-to-r from-blue-50 to-cyan-50 border-2 border-blue-300 rounded-xl p-6"
                >
                  <div className="flex items-start justify-between">
                    <div>
                      <h4 className="text-lg font-bold text-gray-800">
                        Ingresso {index + 1} - {ticket.ticketType}
                      </h4>
                      <p className="text-sm text-gray-600 mt-1">ID: {ticket.id}</p>
                      <p className="text-xs text-gray-500 mt-2 font-mono bg-white px-3 py-2 rounded inline-block">
                        {ticket.qrCode}
                      </p>
                    </div>
                    <div className="text-center">
                      <div className="w-32 h-32 bg-white border-2 border-gray-300 rounded-lg flex items-center justify-center">
                        <span className="text-4xl">📱</span>
                      </div>
                      <p className="text-xs text-gray-600 mt-2">QR Code no email</p>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Instructions */}
            <div className="bg-yellow-50 border-2 border-yellow-300 rounded-xl p-6 mb-8">
              <h3 className="text-xl font-bold text-yellow-900 mb-4">📱 Como Usar</h3>
              <ol className="space-y-2 text-yellow-900">
                <li className="flex items-start gap-2">
                  <span className="font-bold">1.</span>
                  <span>Salve o email ou tire um print dos QR Codes</span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-bold">2.</span>
                  <span>Na entrada do aquário, apresente o QR Code</span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-bold">3.</span>
                  <span>Traga um documento com foto</span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-bold">4.</span>
                  <span>Aproveite sua visita! 🐠</span>
                </li>
              </ol>
            </div>

            {/* Info */}
            <div className="bg-gray-50 rounded-xl p-6 mb-6">
              <h4 className="font-bold text-gray-800 mb-3">ℹ️ Informações Importantes</h4>
              <ul className="text-sm text-gray-700 space-y-2">
                <li>✓ <strong>Horário:</strong> Terça a domingo, 10h às 18h</li>
                <li>✓ <strong>Endereço:</strong> Rua Guarani, 859 - Itaguá, Ubatuba/SP</li>
                <li>✓ <strong>Validade:</strong> Ingressos válidos por 30 dias</li>
                <li>✓ <strong>Cancelamento:</strong> Até 48h antes da visita</li>
              </ul>
            </div>

            {/* Actions */}
            <div className="flex gap-4">
              <button
                onClick={() => navigate('/')}
                className="flex-1 bg-blue-600 text-white py-3 rounded-lg hover:bg-blue-700 font-semibold transition-all"
              >
                🏠 Voltar ao Início
              </button>
              <button
                onClick={() => window.print()}
                className="flex-1 bg-gray-600 text-white py-3 rounded-lg hover:bg-gray-700 font-semibold transition-all"
              >
                🖨️ Imprimir Ingressos
              </button>
            </div>
          </div>
        </div>

        {/* Email Reminder */}
        <div className="max-w-4xl mx-auto mt-8 text-center">
          <p className="text-gray-600">
            Não recebeu o email? Verifique sua caixa de spam ou{' '}
            <a href="mailto:contato@aquariodeubatuba.com.br" className="text-blue-600 hover:underline font-semibold">
              entre em contato
            </a>
          </p>
        </div>
      </div>
    </div>
  );
}
