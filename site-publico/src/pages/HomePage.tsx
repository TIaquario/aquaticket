import { useState, useEffect, useMemo } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import type { Ticket, CartItem } from '../App';
import { useAuth } from '../contexts/AuthContext';
import axios from 'axios';
import { PublicHeader } from '../components/PublicHeader';

interface HomePageProps {
  cart: CartItem[];
  addToCart: (ticket: Ticket) => void;
  removeFromCart: (ticketId: string) => void;
  total: number;
}

export function HomePage({ cart, addToCart, removeFromCart, total }: HomePageProps) {
  const navigate = useNavigate();
  const { isAuthenticated, customer, logout } = useAuth();
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [selectedCategory, setSelectedCategory] = useState('TODAS');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadTickets();
  }, []);

  const categories = useMemo(() => {
    const unique = new Set<string>();
    tickets.forEach((ticket) => {
      const category = (ticket.category || 'Sem categoria').trim() || 'Sem categoria';
      unique.add(category);
    });
    return ['TODAS', ...Array.from(unique).sort((a, b) => a.localeCompare(b, 'pt-BR'))];
  }, [tickets]);

  const filteredTickets = useMemo(
    () =>
      tickets.filter((ticket) => {
        if (selectedCategory === 'TODAS') return true;
        const category = (ticket.category || 'Sem categoria').trim() || 'Sem categoria';
        return category === selectedCategory;
      }),
    [tickets, selectedCategory]
  );

  const loadTickets = async () => {
    try {
      const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3000';
      const API_KEY = import.meta.env.VITE_API_KEY;

      const response = await axios.get(`${API_URL}/api/public/tickets`, {
        headers: {
          'x-api-key': API_KEY,
        },
      });
      setTickets(response.data);
    } catch (error) {
      console.error('Erro ao carregar ingressos:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleCheckout = () => {
    if (cart.length === 0) {
      alert('Adicione ingressos ao carrinho primeiro!');
      return;
    }
    navigate('/checkout');
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 to-cyan-50">
      <PublicHeader
        title="Aquario de Ubatuba"
        subtitle="Compre seus ingressos online"
        rightContent={
          <>
            {isAuthenticated ? (
              <>
                <Link to="/minha-conta" className="text-blue-700 hover:text-blue-900 font-semibold text-sm">
                  {customer?.name}
                </Link>
                <button onClick={logout} className="text-slate-600 hover:text-slate-900 text-sm">
                  Sair
                </button>
              </>
            ) : (
              <Link
                to="/login"
                className="bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700 font-semibold transition-colors"
              >
                Entrar
              </Link>
            )}

            {cart.length > 0 && (
              <div className="text-right">
                <div className="text-lg font-bold text-blue-700">R$ {total.toFixed(2)}</div>
                <div className="text-xs text-slate-600">{cart.length} item(s)</div>
              </div>
            )}
          </>
        }
      />

      <div className="bg-gradient-to-r from-blue-600 to-cyan-600 text-white py-16">
        <div className="container mx-auto px-4 text-center">
          <h2 className="text-4xl font-bold mb-4">Explore o Mundo Marinho!</h2>
          <p className="text-xl mb-6 opacity-90">
            Mais de 100 especies marinhas | Touchpool interativo | Experiencia educativa
          </p>
          <div className="flex justify-center gap-8 text-sm">
            <div className="flex items-center gap-2">
              <span>Rua Guarani, 859 - Itagua</span>
            </div>
            <div className="flex items-center gap-2">
              <span>Ter-Dom: 10h as 18h</span>
            </div>
            <div className="flex items-center gap-2">
              <span>(12) 3832-1382</span>
            </div>
          </div>
        </div>
      </div>

      <div className="container mx-auto px-4 py-12">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          <div className="lg:col-span-2">
            <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-2xl font-bold text-gray-800">Ingressos</h2>
              <select
                value={selectedCategory}
                onChange={(e) => setSelectedCategory(e.target.value)}
                className="border border-gray-300 rounded-lg px-3 py-2 text-sm bg-white text-gray-700"
              >
                {categories.map((category) => (
                  <option key={category} value={category}>
                    {category === 'TODAS' ? 'Todas categorias' : category}
                  </option>
                ))}
              </select>
            </div>

            {loading ? (
              <div className="text-center py-12">
                <div className="inline-block animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
                <p className="mt-4 text-gray-600">Carregando ingressos...</p>
              </div>
            ) : filteredTickets.length === 0 ? (
              <div className="bg-yellow-50 border-2 border-yellow-300 rounded-lg p-8 text-center">
                <h3 className="text-xl font-bold text-yellow-800 mt-4">Sem ingressos disponiveis</h3>
                <p className="text-yellow-700 mt-2">Nao ha ingressos para a categoria selecionada.</p>
              </div>
            ) : (
              <div className="space-y-4">
                {filteredTickets.map((ticket) => (
                  <div
                    key={ticket.id}
                    className="bg-white rounded-xl shadow-lg p-6 hover:shadow-xl transition-shadow border-2 border-gray-100"
                  >
                    <div className="flex items-start justify-between">
                      <div className="flex-1">
                        <h3 className="text-xl font-bold text-gray-800">{ticket.name}</h3>
                        <div className="mt-2">
                          <span className="bg-slate-100 text-slate-700 px-2 py-1 rounded text-xs font-semibold">
                            {(ticket.category || 'Sem categoria').trim() || 'Sem categoria'}
                          </span>
                        </div>
                        {ticket.description && <p className="text-gray-600 mt-2">{ticket.description}</p>}
                        <div className="mt-3 flex items-center gap-4 text-sm">
                          <span className="text-gray-500">
                            Disponivel: <strong className="text-green-600">{ticket.stock}</strong>
                          </span>
                          {ticket.ticketsPerUnit > 1 && (
                            <span className="bg-blue-100 text-blue-800 px-2 py-1 rounded text-xs font-semibold">
                              {ticket.ticketsPerUnit}x entradas
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="ml-6 text-right">
                        <div className="text-3xl font-bold text-blue-600">R$ {ticket.price.toFixed(2)}</div>
                        <button
                          onClick={() => addToCart(ticket)}
                          className="mt-3 bg-blue-600 text-white px-6 py-2 rounded-lg hover:bg-blue-700 font-semibold transition-all shadow-md hover:shadow-lg"
                        >
                          + Adicionar
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="lg:col-span-1">
            <div className="bg-white rounded-xl shadow-lg p-6 sticky top-6">
              <h3 className="text-xl font-bold text-gray-800 mb-4">Seu Carrinho</h3>

              {cart.length === 0 ? (
                <div className="text-center py-8 text-gray-500">Carrinho vazio</div>
              ) : (
                <>
                  <div className="space-y-3 mb-6 max-h-96 overflow-y-auto">
                    {cart.map((item) => (
                      <div key={item.id} className="bg-gray-50 rounded-lg p-3">
                        <div className="flex items-start justify-between">
                          <div className="flex-1">
                            <div className="font-semibold text-gray-800">{item.name}</div>
                            <div className="text-xs text-slate-500">
                              {(item.category || 'Sem categoria').trim() || 'Sem categoria'}
                            </div>
                            <div className="text-sm text-gray-600 mt-1">
                              R$ {item.price.toFixed(2)} x {item.quantity}
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            <div className="font-bold text-blue-600">R$ {(item.price * item.quantity).toFixed(2)}</div>
                            <button
                              onClick={() => removeFromCart(item.id)}
                              className="text-red-600 hover:text-red-800 font-bold text-xl"
                            >
                              -
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="border-t-2 pt-4 mb-4">
                    <div className="flex justify-between items-center text-2xl font-bold">
                      <span className="text-gray-800">Total:</span>
                      <span className="text-blue-600">R$ {total.toFixed(2)}</span>
                    </div>
                  </div>

                  <button
                    onClick={handleCheckout}
                    className="w-full bg-green-600 text-white py-4 rounded-lg hover:bg-green-700 font-bold text-lg shadow-lg hover:shadow-xl transition-all"
                  >
                    Finalizar Compra
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      </div>

      <footer className="bg-gray-800 text-white py-8 mt-12">
        <div className="container mx-auto px-4 text-center">
          <p className="text-gray-400">© 2026 Aquario de Ubatuba - Todos os direitos reservados</p>
        </div>
      </footer>
    </div>
  );
}
