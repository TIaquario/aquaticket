import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import type { CartItem } from '../App';
import axios from 'axios';
import { PublicHeader } from '../components/PublicHeader';

interface CheckoutPageProps {
  cart: CartItem[];
  total: number;
  clearCart: () => void;
}

export function CheckoutPage({ cart, total, clearCart }: CheckoutPageProps) {
  const navigate = useNavigate();
  const { isAuthenticated, customer } = useAuth();
  const [loading, setLoading] = useState(false);

  // Redirecionar para login se não estiver autenticado
  useEffect(() => {
    if (!isAuthenticated) {
      alert('Você precisa fazer login para finalizar a compra');
      navigate('/login');
    }
  }, [isAuthenticated, navigate]);

  const handleSubmit = async () => {
    if (cart.length === 0) {
      alert('Carrinho vazio!');
      return;
    }

    setLoading(true);

    try {
      const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3000';
      const API_KEY = import.meta.env.VITE_API_KEY;
      const token = localStorage.getItem('@AquaTicket:token');
      
      // Chamar API pública para criar pedido
      const response = await axios.post(`${API_URL}/api/public/purchase`, {
        tickets: cart.map((item) => ({
          ticketId: item.id,
          quantity: item.quantity,
        })),
        paymentMethod: 'PIX',
      }, {
        headers: {
          'x-api-key': API_KEY,
          'Authorization': `Bearer ${token}`
        }
      });

      clearCart();
      navigate(`/sucesso/${response.data.orderId}`, {
        state: { orderData: response.data },
      });
    } catch (error: any) {
      console.error('Erro:', error);
      alert('Erro ao processar pedido: ' + (error.response?.data?.error || error.message));
    } finally {
      setLoading(false);
    }
  };

  if (cart.length === 0 || !customer) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="bg-white rounded-xl shadow-lg p-12 text-center">
          <span className="text-6xl block mb-4">🛒</span>
          <h2 className="text-2xl font-bold text-gray-800 mb-4">
            {!customer ? 'Faça Login' : 'Carrinho Vazio'}
          </h2>
          <p className="text-gray-600 mb-6">
            {!customer 
              ? 'Você precisa estar logado para finalizar a compra'
              : 'Adicione ingressos antes de finalizar a compra'
            }
          </p>
          <button
            onClick={() => navigate(customer ? '/' : '/login')}
            className="bg-blue-600 text-white px-8 py-3 rounded-lg hover:bg-blue-700 font-semibold"
          >
            {customer ? 'Voltar para Ingressos' : 'Fazer Login'}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <PublicHeader
        title="Finalizar Compra"
        subtitle="Revise os dados e confirme o pagamento"
        backTo="/"
        backLabel="Voltar"
      />

      <div className="container mx-auto px-4 py-8">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          
          {/* Confirmação */}
          <div className="lg:col-span-2">
            <div className="bg-white rounded-xl shadow-lg p-8">
              <h2 className="text-2xl font-bold text-gray-800 mb-6">📝 Seus Dados</h2>

              <div className="space-y-3 mb-6">
                <div className="flex justify-between border-b pb-2">
                  <span className="text-gray-600">Nome:</span>
                  <span className="font-semibold text-gray-800">{customer.name}</span>
                </div>
                <div className="flex justify-between border-b pb-2">
                  <span className="text-gray-600">Email:</span>
                  <span className="font-semibold text-gray-800">{customer.email}</span>
                </div>
                {customer.phone && (
                  <div className="flex justify-between border-b pb-2">
                    <span className="text-gray-600">Telefone:</span>
                    <span className="font-semibold text-gray-800">{customer.phone}</span>
                  </div>
                )}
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
                onClick={handleSubmit}
                disabled={loading}
                className="w-full bg-green-600 text-white py-4 rounded-lg hover:bg-green-700 font-bold text-lg mt-6 shadow-lg hover:shadow-xl transition-all disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {loading ? 'Processando...' : `Pagar R$ ${total.toFixed(2)}`}
              </button>
            </div>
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
                      <div className="text-xs text-slate-500">
                        {(item.category || 'Sem categoria').trim() || 'Sem categoria'}
                      </div>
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

