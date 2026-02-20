import { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import axios from 'axios';
import { PublicHeader } from '../components/PublicHeader';

interface CustomerOrder {
  id: string;
  orderId: string;
  total: number;
  subtotal: number;
  createdAt: string;
  Order: {
    id: string;
    status: string;
    total: number;
    OrderItem: Array<{
      quantity: number;
      Ticket: {
        name: string;
      };
    }>;
  };
}

export function MyAccountPage() {
  const navigate = useNavigate();
  const { customer, isAuthenticated, logout, updateProfile } = useAuth();
  const [orders, setOrders] = useState<CustomerOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [editMode, setEditMode] = useState(false);
  const [formData, setFormData] = useState({
    name: '',
    phone: '',
    document: '',
  });

  useEffect(() => {
    if (!isAuthenticated) {
      navigate('/login');
      return;
    }

    if (customer) {
      setFormData({
        name: customer.name,
        phone: customer.phone || '',
        document: customer.document || '',
      });
    }

    loadOrders();
  }, [isAuthenticated, customer, navigate]);

  const loadOrders = async () => {
    try {
      const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3000';
      const API_KEY = import.meta.env.VITE_API_KEY;
      const token = localStorage.getItem('@AquaTicket:token');

      const response = await axios.get(`${API_URL}/api/public/orders`, {
        headers: {
          'x-api-key': API_KEY,
          'Authorization': `Bearer ${token}`
        }
      });

      setOrders(response.data);
    } catch (error) {
      console.error('Erro ao carregar pedidos:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleUpdateProfile = async (e: React.FormEvent) => {
    e.preventDefault();

    try {
      await updateProfile({
        name: formData.name,
        phone: formData.phone,
        document: formData.document,
      } as any);

      setEditMode(false);
      alert('Perfil atualizado com sucesso!');
    } catch (error: any) {
      alert(error.message || 'Erro ao atualizar perfil');
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setFormData({
      ...formData,
      [e.target.name]: e.target.value,
    });
  };

  const getStatusBadge = (status: string) => {
    const badges: Record<string, { bg: string; text: string; label: string }> = {
      PENDING: { bg: 'bg-yellow-100', text: 'text-yellow-800', label: 'Pendente' },
      PAID: { bg: 'bg-green-100', text: 'text-green-800', label: 'Pago' },
      CANCELED: { bg: 'bg-red-100', text: 'text-red-800', label: 'Cancelado' },
    };

    const badge = badges[status] || badges.PENDING;
    return (
      <span className={`${badge.bg} ${badge.text} px-3 py-1 rounded-full text-xs font-semibold`}>
        {badge.label}
      </span>
    );
  };

  if (!customer) {
    return null;
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 to-cyan-50">
      <PublicHeader
        title="Minha Conta"
        subtitle="Gerencie seu perfil e historico de pedidos"
        backTo="/"
        backLabel="Voltar"
        rightContent={(
          <button
            onClick={logout}
            className="text-red-600 hover:text-red-800 font-semibold"
          >
            Sair
          </button>
        )}
      />

      <div className="container mx-auto px-4 py-8">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          
          {/* Perfil */}
          <div className="lg:col-span-1">
            <div className="bg-white rounded-xl shadow-lg p-6">
              <div className="flex items-center justify-between mb-6">
                <h2 className="text-xl font-bold text-gray-800">👤 Perfil</h2>
                {!editMode && (
                  <button
                    onClick={() => setEditMode(true)}
                    className="text-blue-600 hover:text-blue-800 text-sm font-semibold"
                  >
                    ✏️ Editar
                  </button>
                )}
              </div>

              {editMode ? (
                <form onSubmit={handleUpdateProfile} className="space-y-4">
                  <div>
                    <label className="block text-sm font-semibold text-gray-700 mb-1">
                      Nome
                    </label>
                    <input
                      type="text"
                      name="name"
                      value={formData.name}
                      onChange={handleChange}
                      className="w-full px-3 py-2 border-2 border-gray-300 rounded-lg focus:border-blue-500 outline-none"
                      required
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-semibold text-gray-700 mb-1">
                      Telefone
                    </label>
                    <input
                      type="tel"
                      name="phone"
                      value={formData.phone}
                      onChange={handleChange}
                      className="w-full px-3 py-2 border-2 border-gray-300 rounded-lg focus:border-blue-500 outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-semibold text-gray-700 mb-1">
                      CPF
                    </label>
                    <input
                      type="text"
                      name="document"
                      value={formData.document}
                      onChange={handleChange}
                      className="w-full px-3 py-2 border-2 border-gray-300 rounded-lg focus:border-blue-500 outline-none"
                      maxLength={14}
                    />
                  </div>

                  <div className="flex gap-2">
                    <button
                      type="submit"
                      className="flex-1 bg-blue-600 text-white py-2 rounded-lg hover:bg-blue-700 font-semibold"
                    >
                      Salvar
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditMode(false)}
                      className="flex-1 bg-gray-300 text-gray-700 py-2 rounded-lg hover:bg-gray-400 font-semibold"
                    >
                      Cancelar
                    </button>
                  </div>
                </form>
              ) : (
                <div className="space-y-3">
                  <div>
                    <div className="text-xs text-gray-500">Nome</div>
                    <div className="font-semibold text-gray-800">{customer.name}</div>
                  </div>
                  <div>
                    <div className="text-xs text-gray-500">Email</div>
                    <div className="font-semibold text-gray-800">{customer.email}</div>
                  </div>
                  {customer.phone && (
                    <div>
                      <div className="text-xs text-gray-500">Telefone</div>
                      <div className="font-semibold text-gray-800">{customer.phone}</div>
                    </div>
                  )}
                  {customer.document && (
                    <div>
                      <div className="text-xs text-gray-500">CPF</div>
                      <div className="font-semibold text-gray-800">{customer.document}</div>
                    </div>
                  )}
                </div>
              )}

              {/* Stats */}
              <div className="mt-6 pt-6 border-t-2">
                <div className="grid grid-cols-2 gap-4">
                  <div className="text-center">
                    <div className="text-2xl font-bold text-blue-600">
                      {customer.loyaltyPoints || 0}
                    </div>
                    <div className="text-xs text-gray-600">Pontos</div>
                  </div>
                  <div className="text-center">
                    <div className="text-2xl font-bold text-green-600">
                      R$ {(customer.totalSpent || 0).toFixed(2)}
                    </div>
                    <div className="text-xs text-gray-600">Gasto Total</div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Pedidos */}
          <div className="lg:col-span-2">
            <div className="bg-white rounded-xl shadow-lg p-6">
              <h2 className="text-xl font-bold text-gray-800 mb-6">🎫 Meus Pedidos</h2>

              {loading ? (
                <div className="text-center py-12">
                  <div className="inline-block animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
                  <p className="mt-4 text-gray-600">Carregando pedidos...</p>
                </div>
              ) : orders.length === 0 ? (
                <div className="text-center py-12">
                  <span className="text-6xl block mb-4">🛒</span>
                  <h3 className="text-xl font-bold text-gray-800 mb-2">
                    Nenhum pedido encontrado
                  </h3>
                  <p className="text-gray-600 mb-6">
                    Você ainda não fez nenhuma compra
                  </p>
                  <Link
                    to="/"
                    className="inline-block bg-blue-600 text-white px-6 py-3 rounded-lg hover:bg-blue-700 font-semibold"
                  >
                    Comprar Ingressos
                  </Link>
                </div>
              ) : (
                <div className="space-y-4">
                  {orders.map((customerOrder) => (
                    <div
                      key={customerOrder.id}
                      className="border-2 border-gray-200 rounded-lg p-4 hover:border-blue-300 transition-colors"
                    >
                      <div className="flex items-start justify-between mb-3">
                        <div>
                          <div className="font-bold text-gray-800">
                            Pedido #{customerOrder.orderId.slice(0, 8)}
                          </div>
                          <div className="text-sm text-gray-600">
                            {new Date(customerOrder.createdAt).toLocaleDateString('pt-BR', {
                              day: '2-digit',
                              month: '2-digit',
                              year: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit'
                            })}
                          </div>
                        </div>
                        <div className="text-right">
                          {getStatusBadge(customerOrder.Order.status)}
                          <div className="text-xl font-bold text-gray-800 mt-2">
                            R$ {customerOrder.total.toFixed(2)}
                          </div>
                        </div>
                      </div>

                      <div className="space-y-1">
                        {customerOrder.Order.OrderItem.map((item, index) => (
                          <div key={index} className="text-sm text-gray-600">
                            {item.quantity}x {item.Ticket.name}
                          </div>
                        ))}
                      </div>

                      {customerOrder.Order.status === 'PAID' && (
                        <div className="mt-3 pt-3 border-t">
                          <Link
                            to={`/pedido/${customerOrder.orderId}`}
                            className="text-blue-600 hover:text-blue-800 text-sm font-semibold"
                          >
                            Ver Ingressos →
                          </Link>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

