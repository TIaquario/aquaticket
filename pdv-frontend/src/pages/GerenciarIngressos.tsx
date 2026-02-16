import { useState, useEffect } from 'react';
import { useAuth } from '../contexts/AuthContext';
import '../styles/GerenciarIngressos.css';

interface Ticket {
  id: string;
  name: string;
  description: string | null;
  price: number;
  stock: number;
  ticketsPerUnit: number;
  createdAt: string;
  updatedAt: string;
}

export function GerenciarIngressos() {
  const { token } = useAuth();
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [loading, setLoading] = useState(false);
  const [showModal, setShowModal] = useState(false);
  const [editingTicket, setEditingTicket] = useState<Ticket | null>(null);
  const [formData, setFormData] = useState({
    name: '',
    description: '',
    price: '',
    stock: '',
    ticketsPerUnit: '1',
  });

  useEffect(() => {
    loadTickets();
  }, []);

  const loadTickets = async () => {
    try {
      setLoading(true);
      const response = await fetch('http://localhost:3000/tickets/config', {
        headers: { Authorization: `Bearer ${token}` },
      });

      if (!response.ok) throw new Error('Erro ao carregar ingressos');

      const data = await response.json();
      setTickets(data);
    } catch (error) {
      console.error('Erro:', error);
      alert('Erro ao carregar ingressos');
    } finally {
      setLoading(false);
    }
  };

  const handleOpenModal = (ticket?: Ticket) => {
    if (ticket) {
      setEditingTicket(ticket);
      setFormData({
        name: ticket.name,
        description: ticket.description || '',
        price: ticket.price.toString(),
        stock: ticket.stock.toString(),
        ticketsPerUnit: ticket.ticketsPerUnit.toString(),
      });
    } else {
      setEditingTicket(null);
      setFormData({
        name: '',
        description: '',
        price: '',
        stock: '',
        ticketsPerUnit: '1',
      });
    }
    setShowModal(true);
  };

  const handleCloseModal = () => {
    setShowModal(false);
    setEditingTicket(null);
    setFormData({
      name: '',
      description: '',
      price: '',
      stock: '',
      ticketsPerUnit: '1',
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!formData.name || !formData.price || !formData.stock) {
      alert('Preencha todos os campos obrigatórios');
      return;
    }

    try {
      const url = editingTicket
        ? `http://localhost:3000/tickets/config/${editingTicket.id}`
        : 'http://localhost:3000/tickets/config';

      const method = editingTicket ? 'PUT' : 'POST';

      const response = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          name: formData.name,
          description: formData.description || undefined,
          price: parseFloat(formData.price),
          stock: parseInt(formData.stock),
          ticketsPerUnit: parseInt(formData.ticketsPerUnit),
        }),
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || 'Erro ao salvar ingresso');
      }

      alert(editingTicket ? 'Ingresso atualizado com sucesso!' : 'Ingresso criado com sucesso!');
      handleCloseModal();
      loadTickets();
    } catch (error) {
      console.error('Erro:', error);
      alert((error as Error).message);
    }
  };

  const handleDelete = async (id: string, name: string) => {
    if (!confirm(`Tem certeza que deseja excluir o ingresso "${name}"?`)) {
      return;
    }

    try {
      const response = await fetch(`http://localhost:3000/tickets/config/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || 'Erro ao excluir ingresso');
      }

      alert('Ingresso excluído com sucesso!');
      loadTickets();
    } catch (error) {
      console.error('Erro:', error);
      alert((error as Error).message);
    }
  };

  const handleAdjustStock = async (id: string, quantity: number) => {
    const input = prompt(`Ajustar estoque em (use + ou -):`);
    if (!input) return;

    const adjustment = parseInt(input);
    if (isNaN(adjustment)) {
      alert('Valor inválido');
      return;
    }

    try {
      const response = await fetch(`http://localhost:3000/tickets/config/${id}/stock`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ quantity: adjustment }),
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || 'Erro ao ajustar estoque');
      }

      alert('Estoque ajustado com sucesso!');
      loadTickets();
    } catch (error) {
      console.error('Erro:', error);
      alert((error as Error).message);
    }
  };

  const handleDuplicate = async (id: string, name: string) => {
    const newName = prompt(`Digite o nome para o novo ingresso (cópia de "${name}"):`, `${name} - Cópia`);
    if (!newName) return;

    try {
      const response = await fetch(`http://localhost:3000/tickets/config/${id}/duplicate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ newName }),
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || 'Erro ao duplicar ingresso');
      }

      alert('Ingresso duplicado com sucesso!');
      loadTickets();
    } catch (error) {
      console.error('Erro:', error);
      alert((error as Error).message);
    }
  };

  return (
    <div className="min-h-screen bg-gray-100">
      <div className="bg-white shadow-md p-6 mb-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <span className="text-3xl">🎫</span>
            <div>
              <h1 className="text-2xl font-bold text-gray-800">Gerenciar Ingressos</h1>
              <p className="text-gray-600">Configure tipos de ingressos, preços e estoque</p>
            </div>
          </div>
          <button
            onClick={() => handleOpenModal()}
            className="bg-blue-600 text-white px-6 py-3 rounded-lg hover:bg-blue-700 font-semibold shadow-md hover:shadow-lg transition-all"
          >
            ➕ Novo Ingresso
          </button>
        </div>
      </div>

      <main className="p-6">
        {loading ? (
          <div className="text-center py-12">
            <div className="inline-block animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
            <p className="mt-4 text-gray-600">Carregando ingressos...</p>
          </div>
        ) : tickets.length === 0 ? (
          <div className="bg-white rounded-lg shadow-lg p-12 text-center">
            <span className="text-6xl">🎫</span>
            <h2 className="text-2xl font-bold text-gray-800 mt-4">Nenhum ingresso cadastrado</h2>
            <p className="text-gray-600 mt-2">Clique em "Novo Ingresso" para começar</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {tickets.map((ticket) => (
              <div key={ticket.id} className="bg-white rounded-lg shadow-lg p-6 hover:shadow-xl transition-shadow">
                <div className="flex items-start justify-between mb-4">
                  <div>
                    <h3 className="text-xl font-bold text-gray-800">{ticket.name}</h3>
                    {ticket.description && (
                      <p className="text-sm text-gray-600 mt-1">{ticket.description}</p>
                    )}
                  </div>
                  <span
                    className={`px-3 py-1 rounded-full text-xs font-semibold ${
                      ticket.stock > 10
                        ? 'bg-green-100 text-green-800'
                        : ticket.stock > 0
                        ? 'bg-yellow-100 text-yellow-800'
                        : 'bg-red-100 text-red-800'
                    }`}
                  >
                    {ticket.stock > 0 ? `${ticket.stock} disponíveis` : 'Esgotado'}
                  </span>
                </div>

                <div className="space-y-2 mb-4">
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-gray-600">Preço:</span>
                    <span className="text-lg font-bold text-blue-600">R$ {ticket.price.toFixed(2)}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-gray-600">Ingressos por venda:</span>
                    <span className="text-sm font-semibold">{ticket.ticketsPerUnit}</span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    onClick={() => handleOpenModal(ticket)}
                    className="bg-blue-500 text-white px-4 py-2 rounded hover:bg-blue-600 text-sm font-semibold transition-all"
                  >
                    ✏️ Editar
                  </button>
                  <button
                    onClick={() => handleAdjustStock(ticket.id, ticket.stock)}
                    className="bg-green-500 text-white px-4 py-2 rounded hover:bg-green-600 text-sm font-semibold transition-all"
                  >
                    📦 Estoque
                  </button>
                  <button
                    onClick={() => handleDuplicate(ticket.id, ticket.name)}
                    className="bg-purple-500 text-white px-4 py-2 rounded hover:bg-purple-600 text-sm font-semibold transition-all"
                  >
                    📋 Duplicar
                  </button>
                  <button
                    onClick={() => handleDelete(ticket.id, ticket.name)}
                    className="bg-red-500 text-white px-4 py-2 rounded hover:bg-red-600 text-sm font-semibold transition-all"
                  >
                    🗑️ Excluir
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </main>

      {showModal && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-lg shadow-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto">
            <div className="p-6 border-b">
              <h2 className="text-2xl font-bold text-gray-800">
                {editingTicket ? 'Editar Ingresso' : 'Novo Ingresso'}
              </h2>
            </div>

            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-2">
                  Nome do Ingresso *
                </label>
                <input
                  type="text"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                  placeholder="Ex: Ingresso Inteira"
                  required
                />
              </div>

              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-2">Descrição</label>
                <textarea
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                  placeholder="Descrição opcional do ingresso"
                  rows={3}
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-2">Preço (R$) *</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={formData.price}
                    onChange={(e) => setFormData({ ...formData, price: e.target.value })}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                    placeholder="0.00"
                    required
                  />
                </div>

                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-2">Estoque *</label>
                  <input
                    type="number"
                    min="0"
                    value={formData.stock}
                    onChange={(e) => setFormData({ ...formData, stock: e.target.value })}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                    placeholder="100"
                    required
                  />
                </div>

                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-2">
                    Qtd por Venda *
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={formData.ticketsPerUnit}
                    onChange={(e) => setFormData({ ...formData, ticketsPerUnit: e.target.value })}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                    placeholder="1"
                    required
                  />
                </div>
              </div>

              <div className="flex gap-4 pt-4">
                <button
                  type="button"
                  onClick={handleCloseModal}
                  className="flex-1 bg-gray-300 text-gray-800 px-6 py-3 rounded-lg hover:bg-gray-400 font-semibold transition-all"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="flex-1 bg-blue-600 text-white px-6 py-3 rounded-lg hover:bg-blue-700 font-semibold transition-all"
                >
                  {editingTicket ? 'Atualizar' : 'Criar Ingresso'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
