import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { CartItem } from '../App';
import axios from 'axios';

interface CheckoutPageProps {
  cart: CartItem[];
  total: number;
  clearCart: () => void;
}

export function CheckoutPage({ cart, total, clearCart }: CheckoutPageProps) {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    phone: '',
    document: '',
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!formData.name || !formData.email) {
      alert('Preencha todos os campos obrigatórios');
      return;
    }

    if (cart.length === 0) {
      alert('Carrinho vazio!');
      return;
    }

    setLoading(true);

    try {
      // Chamar API pública para criar pedido
      const response = await axios.post('http://localhost:3000/api/public/tickets/purchase', {
        apiKey: 'aqua_ac26a29607d9f068fc34a7bb592caefd72747ad42b6d8574da028161fdc5aa7f', // Gerar no dashboard admin -> API Keys
        customerName: formData.name,
        customerEmail: formData.email,
        customerPhone: formData.phone,
        customerDocument: formData.document,
        items: cart.map((item) => ({
          ticketId: item.id,
          quantity: item.quantity,
        })),
        paymentMethod: 'PIX',
        transactionId: `WEB_${Date.now()}`,
        metadata: {
          source: 'website',
          userAgent: navigator.userAgent,
        },
      });

      if (response.data.success) {
        clearCart();
        navigate(`/sucesso/${response.data.orderId}`, {
          state: { orderData: response.data },
        });
      } else {
        alert('Erro ao processar pedido: ' + response.data.error);
      }
    } catch (error: any) {
      console.error('Erro:', error);
      alert('Erro ao processar pedido: ' + (error.response?.data?.error || error.message));
    } finally {
      setLoading(false);
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setFormData({
      ...formData,
      [e.target.name]: e.target.value,
    });
  };

  if (cart.length === 0) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="bg-white rounded-xl shadow-lg p-12 text-center">
          <span className="text-6xl block mb-4">🛒</span>
          <h2 className="text-2xl font-bold text-gray-800 mb-4">Carrinho Vazio</h2>
          <p className="text-gray-600 mb-6">Adicione ingressos antes de finalizar a compra</p>
          <button
            onClick={() => navigate('/')}
            className="bg-blue-600 text-white px-8 py-3 rounded-lg hover:bg-blue-700 font-semibold"
          >
            Voltar para Ingressos
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <header className="bg-white shadow-md">
        <div className="container mx-auto px-4 py-4">
          <div className="flex items-center gap-3">
            <button
              onClick={() => navigate('/')}
              className="text-blue-600 hover:text-blue-800 font-semibold"
            >
              ← Voltar
            </button>
            <span className="text-3xl">🐠</span>
            <h1 className="text-2xl font-bold text-gray-800">Finalizar Compra</h1>
          </div>
        </div>
      </header>

      <div className="container mx-auto px-4 py-8">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          
          {/* Formulário */}
          <div className="lg:col-span-2">
            <form onSubmit={handleSubmit} className="bg-white rounded-xl shadow-lg p-8">
              <h2 className="text-2xl font-bold text-gray-800 mb-6">📝 Seus Dados</h2>

              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-2">
                    Nome Completo *
                  </label>
                  <input
                    type="text"
                    name="name"
                    value={formData.name}
                    onChange={handleChange}
                    className="w-full px-4 py-3 border-2 border-gray-300 rounded-lg focus:border-blue-500 outline-none transition-colors"
                    placeholder="João Silva"
                    required
                  />
                </div>

                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-2">
                    Email *
                  </label>
                  <input
                    type="email"
                    name="email"
                    value={formData.email}
                    onChange={handleChange}
                    className="w-full px-4 py-3 border-2 border-gray-300 rounded-lg focus:border-blue-500 outline-none transition-colors"
                    placeholder="joao@email.com"
                    required
                  />
                  <p className="text-xs text-gray-500 mt-1">
                    Os ingressos serão enviados para este email
                  </p>
                </div>

                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-2">
                    Telefone
                  </label>
                  <input
                    type="tel"
                    name="phone"
                    value={formData.phone}
                    onChange={handleChange}
                    className="w-full px-4 py-3 border-2 border-gray-300 rounded-lg focus:border-blue-500 outline-none transition-colors"
                    placeholder="(11) 99999-9999"
                  />
                </div>

                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-2">
                    CPF (opcional)
                  </label>
                  <input
                    type="text"
                    name="document"
                    value={formData.document}
                    onChange={handleChange}
                    className="w-full px-4 py-3 border-2 border-gray-300 rounded-lg focus:border-blue-500 outline-none transition-colors"
                    placeholder="000.000.000-00"
                    maxLength={14}
                  />
                  <p className="text-xs text-gray-500 mt-1">
                    Obrigatório para meia-entrada
                  </p>
                </div>
              </div>

              {/* Método de Pagamento */}
              <div className="mt-8 pt-8 border-t-2">
                <h3 className="text-xl font-bold text-gray-800 mb-4">💳 Pagamento</h3>
                <div className="bg-blue-50 border-2 border-blue-300 rounded-lg p-4">
                  <div className="flex items-center gap-3">
                    <span className="text-3xl">📱</span>
                    <div>
                      <div className="font-bold text-blue-900">PIX</div>
                      <div className="text-sm text-blue-700">Aprovação instantânea</div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Termos */}
              <div className="mt-6 bg-gray-50 rounded-lg p-4">
                <label className="flex items-start gap-3 cursor-pointer">
                  <input type="checkbox" required className="mt-1" />
                  <span className="text-sm text-gray-700">
                    Concordo com os{' '}
                    <a href="#" className="text-blue-600 hover:underline">
                      termos de uso
                    </a>{' '}
                    e{' '}
                    <a href="#" className="text-blue-600 hover:underline">
                      política de cancelamento
                    </a>
                  </span>
                </label>
              </div>

              {/* Submit */}
              <button
                type="submit"
                disabled={loading}
                className="w-full bg-green-600 text-white py-4 rounded-lg hover:bg-green-700 font-bold text-lg mt-6 shadow-lg hover:shadow-xl transition-all disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {loading ? 'Processando...' : `Pagar R$ ${total.toFixed(2)}`}
              </button>
            </form>
          </div>

          {/* Resumo do Pedido */}
          <div className="lg:col-span-1">
            <div className="bg-white rounded-xl shadow-lg p-6 sticky top-6">
              <h3 className="text-xl font-bold text-gray-800 mb-4">📋 Resumo do Pedido</h3>

              <div className="space-y-3 mb-6">
                {cart.map((item) => (
                  <div key={item.id} className="flex justify-between text-sm">
                    <div>
                      <div className="font-semibold text-gray-800">{item.name}</div>
                      <div className="text-gray-600">
                        {item.quantity}x R$ {item.price.toFixed(2)}
                      </div>
                    </div>
                    <div className="font-bold text-gray-800">
                      R$ {(item.price * item.quantity).toFixed(2)}
                    </div>
                  </div>
                ))}
              </div>

              <div className="border-t-2 pt-4">
                <div className="flex justify-between items-center text-2xl font-bold">
                  <span className="text-gray-800">Total:</span>
                  <span className="text-green-600">R$ {total.toFixed(2)}</span>
                </div>
              </div>

              <div className="mt-6 bg-yellow-50 border-2 border-yellow-300 rounded-lg p-4">
                <div className="text-sm text-yellow-800">
                  <strong>⚡ Pagamento instantâneo</strong>
                  <p className="mt-1">
                    Após a confirmação do pagamento, você receberá os ingressos por email em até 2 minutos.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
