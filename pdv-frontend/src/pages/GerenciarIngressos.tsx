import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { API_BASE_URL } from '../lib/apiBase';

interface Ticket {
  id: string;
  name: string;
  category?: string | null;
  description: string | null;
  price: number;
  stock: number;
  ticketsPerUnit: number;
  createdAt: string;
  updatedAt: string;
}

interface TicketCategory {
  id: string;
  name: string;
  isActive: boolean;
}

const card = 'bg-white rounded-xl border border-gray-200 shadow-sm';
const cardBody = 'p-5';
const input =
  'w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none';
const label = 'block text-sm font-semibold text-gray-700 mb-1';

export function GerenciarIngressos() {
  const { token } = useAuth();
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [categories, setCategories] = useState<TicketCategory[]>([]);
  const [loading, setLoading] = useState(false);
  const [showModal, setShowModal] = useState(false);
  const [editingTicket, setEditingTicket] = useState<Ticket | null>(null);
  const [formData, setFormData] = useState({
    name: '',
    category: '',
    description: '',
    price: '',
    stock: '',
    ticketsPerUnit: '1',
  });

  const stockSummary = useMemo(() => {
    const totalTipos = tickets.length;
    const totalEstoque = tickets.reduce((sum, ticket) => sum + (ticket.stock || 0), 0);
    const esgotados = tickets.filter((ticket) => ticket.stock <= 0).length;
    return { totalTipos, totalEstoque, esgotados };
  }, [tickets]);

  useEffect(() => {
    loadTickets();
    loadCategories();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadTickets = async () => {
    try {
      setLoading(true);
      const response = await fetch(`${API_BASE_URL}/tickets/config`, {
        headers: { Authorization: `Bearer ${token}` },
      });

      if (!response.ok) throw new Error('Erro ao carregar ingressos');

      const data = await response.json();
      setTickets(Array.isArray(data) ? data : []);
    } catch (error) {
      console.error('Erro:', error);
      alert('Erro ao carregar ingressos');
    } finally {
      setLoading(false);
    }
  };

  const loadCategories = async () => {
    try {
      const response = await fetch(`${API_BASE_URL}/tickets/categories`, {
        headers: { Authorization: `Bearer ${token}` },
      });

      if (!response.ok) throw new Error('Erro ao carregar categorias');

      const data = await response.json();
      const active = (Array.isArray(data) ? data : []).filter(
        (category: TicketCategory) => category.isActive
      );
      setCategories(active);
    } catch (error) {
      console.error('Erro ao carregar categorias:', error);
      setCategories([]);
    }
  };

  const handleOpenModal = (ticket?: Ticket) => {
    if (ticket) {
      setEditingTicket(ticket);
      setFormData({
        name: ticket.name,
        category: ticket.category || '',
        description: ticket.description || '',
        price: ticket.price.toString(),
        stock: ticket.stock.toString(),
        ticketsPerUnit: ticket.ticketsPerUnit.toString(),
      });
    } else {
      setEditingTicket(null);
      setFormData({
        name: '',
        category: '',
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
      category: '',
      description: '',
      price: '',
      stock: '',
      ticketsPerUnit: '1',
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!formData.name || !formData.category || !formData.price || !formData.stock) {
      alert('Preencha todos os campos obrigatórios.');
      return;
    }

    try {
      const url = editingTicket
        ? `${API_BASE_URL}/tickets/config/${editingTicket.id}`
        : `${API_BASE_URL}/tickets/config`;

      const method = editingTicket ? 'PUT' : 'POST';

      const response = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          name: formData.name,
          category: formData.category,
          description: formData.description || undefined,
          price: parseFloat(formData.price),
          stock: parseInt(formData.stock, 10),
          ticketsPerUnit: parseInt(formData.ticketsPerUnit, 10),
        }),
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || 'Erro ao salvar ingresso');
      }

      alert(editingTicket ? 'Ingresso atualizado com sucesso!' : 'Ingresso criado com sucesso!');
      handleCloseModal();
      await Promise.all([loadTickets(), loadCategories()]);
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
      const response = await fetch(`${API_BASE_URL}/tickets/config/${id}`, {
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

  const handleAdjustStock = async (id: string) => {
    const inputValue = prompt('Ajustar estoque em (use + ou -):');
    if (!inputValue) return;

    const adjustment = parseInt(inputValue, 10);
    if (Number.isNaN(adjustment)) {
      alert('Valor inválido');
      return;
    }

    try {
      const response = await fetch(`${API_BASE_URL}/tickets/config/${id}/stock`, {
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
    const newName = prompt(`Digite o nome para o novo ingresso (cópia de "${name}"):` , `${name} - Cópia`);
    if (!newName) return;

    try {
      const response = await fetch(`${API_BASE_URL}/tickets/config/${id}/duplicate`, {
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
    <div className="p-4 md:p-6 space-y-4 bg-slate-50 min-h-screen">
      <header className={`${card} ${cardBody}`}>
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Gerenciar Ingressos</h1>
            <p className="text-sm text-slate-600">Catálogo operacional de ingressos, preços e estoque.</p>
          </div>
          <button
            onClick={() => handleOpenModal()}
            className="rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
          >
            Novo Ingresso
          </button>
        </div>
      </header>

      <section className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <div className={`${card} ${cardBody}`}>
          <p className="text-xs uppercase tracking-wide text-slate-500">Tipos cadastrados</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">{stockSummary.totalTipos}</p>
        </div>
        <div className={`${card} ${cardBody}`}>
          <p className="text-xs uppercase tracking-wide text-slate-500">Estoque total</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">{stockSummary.totalEstoque}</p>
        </div>
        <div className={`${card} ${cardBody}`}>
          <p className="text-xs uppercase tracking-wide text-slate-500">Tipos esgotados</p>
          <p className="mt-1 text-2xl font-bold text-rose-600">{stockSummary.esgotados}</p>
        </div>
      </section>

      <main className={`${card} ${cardBody}`}>
        {loading ? (
          <div className="py-10 text-center text-slate-600">Carregando ingressos...</div>
        ) : tickets.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-10 text-center">
            <h2 className="text-lg font-semibold text-slate-800">Nenhum ingresso cadastrado</h2>
            <p className="mt-1 text-sm text-slate-600">Clique em "Novo Ingresso" para começar.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            {tickets.map((ticket) => (
              <article key={ticket.id} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-lg font-semibold text-slate-900">{ticket.name}</h3>
                      {ticket.category && (
                        <span className="inline-flex rounded-full bg-indigo-100 px-2.5 py-1 text-xs font-semibold text-indigo-700">
                          {ticket.category}
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-sm text-slate-600">{ticket.description || 'Sem descrição.'}</p>
                  </div>
                  <span
                    className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${
                      ticket.stock > 10
                        ? 'bg-emerald-100 text-emerald-700'
                        : ticket.stock > 0
                          ? 'bg-amber-100 text-amber-700'
                          : 'bg-rose-100 text-rose-700'
                    }`}
                  >
                    {ticket.stock > 0 ? `${ticket.stock} disponíveis` : 'Esgotado'}
                  </span>
                </div>

                <div className="mt-4 grid grid-cols-2 gap-3 rounded-lg bg-slate-50 p-3">
                  <div>
                    <p className="text-xs uppercase tracking-wide text-slate-500">Preço</p>
                    <p className="text-lg font-bold text-blue-700">R$ {ticket.price.toFixed(2)}</p>
                  </div>
                  <div>
                    <p className="text-xs uppercase tracking-wide text-slate-500">Entradas por venda</p>
                    <p className="text-lg font-bold text-slate-800">{ticket.ticketsPerUnit}</p>
                  </div>
                </div>

                <div className="mt-4 grid grid-cols-2 gap-2">
                  <button
                    onClick={() => handleOpenModal(ticket)}
                    className="rounded-md border border-blue-200 bg-blue-50 px-3 py-2 text-sm font-semibold text-blue-700 hover:bg-blue-100"
                  >
                    Editar
                  </button>
                  <button
                    onClick={() => handleAdjustStock(ticket.id)}
                    className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-700 hover:bg-emerald-100"
                  >
                    Ajustar estoque
                  </button>
                  <button
                    onClick={() => handleDuplicate(ticket.id, ticket.name)}
                    className="rounded-md border border-violet-200 bg-violet-50 px-3 py-2 text-sm font-semibold text-violet-700 hover:bg-violet-100"
                  >
                    Duplicar
                  </button>
                  <button
                    onClick={() => handleDelete(ticket.id, ticket.name)}
                    className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-sm font-semibold text-rose-700 hover:bg-rose-100"
                  >
                    Excluir
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </main>

      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4">
          <div className="w-full max-w-2xl overflow-y-auto rounded-xl bg-white shadow-2xl max-h-[90vh]">
            <div className="border-b border-slate-200 p-5">
              <h2 className="text-xl font-bold text-slate-900">{editingTicket ? 'Editar Ingresso' : 'Novo Ingresso'}</h2>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4 p-5">
              <div>
                <label htmlFor="ticket-name" className={label}>
                  Nome do Ingresso *
                </label>
                <input
                  id="ticket-name"
                  type="text"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  className={input}
                  placeholder="Ex: Ingresso Inteira"
                  required
                />
              </div>

              <div>
                <label htmlFor="ticket-category" className={label}>
                  Categoria *
                </label>
                <input
                  id="ticket-category"
                  type="text"
                  list="ticket-category-options"
                  value={formData.category}
                  onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                  className={input}
                  placeholder="Ex: Inteira"
                  required
                />
              </div>

              <div>
                <label htmlFor="ticket-description" className={label}>Descrição</label>
                <textarea
                  id="ticket-description"
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  className={input}
                  placeholder="Descrição opcional do ingresso"
                  rows={3}
                />
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                <div>
                  <label htmlFor="ticket-price" className={label}>Preço (R$) *</label>
                  <input
                    id="ticket-price"
                    type="number"
                    step="0.01"
                    min="0"
                    value={formData.price}
                    onChange={(e) => setFormData({ ...formData, price: e.target.value })}
                    className={input}
                    placeholder="0.00"
                    required
                  />
                </div>

                <div>
                  <label htmlFor="ticket-stock" className={label}>Estoque *</label>
                  <input
                    id="ticket-stock"
                    type="number"
                    min="0"
                    value={formData.stock}
                    onChange={(e) => setFormData({ ...formData, stock: e.target.value })}
                    className={input}
                    placeholder="100"
                    required
                  />
                </div>

                <div>
                  <label htmlFor="ticket-per-unit" className={label}>Qtd por Venda *</label>
                  <input
                    id="ticket-per-unit"
                    type="number"
                    min="1"
                    value={formData.ticketsPerUnit}
                    onChange={(e) => setFormData({ ...formData, ticketsPerUnit: e.target.value })}
                    className={input}
                    placeholder="1"
                    required
                  />
                </div>
              </div>

              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={handleCloseModal}
                  className="flex-1 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="flex-1 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
                >
                  {editingTicket ? 'Atualizar' : 'Criar Ingresso'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <datalist id="ticket-category-options">
        {categories.map((category) => (
          <option key={category.id} value={category.name} />
        ))}
      </datalist>
    </div>
  );
}
