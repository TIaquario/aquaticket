import { useState, useEffect } from 'react';
import { useAuth } from '../contexts/AuthContext';

interface User {
  id: string;
  email: string;
  name: string;
  role: 'ADMIN' | 'CASHIER' | 'GATE';
  isActive: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}

interface CreateUserForm {
  email: string;
  name: string;
  password: string;
  role: 'ADMIN' | 'CASHIER' | 'GATE';
}

const card = 'bg-white rounded-xl border border-gray-200 shadow-sm p-5';
const input =
  'w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none';
const label = 'block text-sm font-semibold text-slate-700 mb-1';

export function Users() {
  const { token } = useAuth();
  const [users, setUsers] = useState<User[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [formData, setFormData] = useState<CreateUserForm>({
    email: '',
    name: '',
    password: '',
    role: 'CASHIER',
  });
  const [error, setError] = useState('');

  const fetchUsers = async () => {
    try {
      const response = await fetch('http://localhost:3000/users', {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      if (!response.ok) throw new Error('Erro ao buscar usuarios');
      const data = await response.json();
      setUsers(data);
    } catch (fetchError) {
      console.error('Erro ao buscar usuarios:', fetchError);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchUsers();
  }, []);

  const resetForm = () => {
    setFormData({ email: '', name: '', password: '', role: 'CASHIER' });
    setError('');
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    try {
      const response = await fetch('http://localhost:3000/users', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(formData),
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || 'Erro ao criar usuario');
      }

      await fetchUsers();
      setShowModal(false);
      resetForm();
      alert('Usuario criado com sucesso!');
    } catch (createError: any) {
      setError(createError.message);
    }
  };

  const handleToggleActive = async (userId: string, currentActive: boolean) => {
    try {
      const response = await fetch(`http://localhost:3000/users/${userId}/status`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ isActive: !currentActive }),
      });

      if (!response.ok) throw new Error('Erro ao atualizar usuario');
      await fetchUsers();
    } catch (toggleError) {
      console.error('Erro ao atualizar usuario:', toggleError);
      alert('Erro ao atualizar usuario');
    }
  };

  const getRoleBadge = (role: string) => {
    const styles = {
      ADMIN: 'bg-violet-100 text-violet-800 border border-violet-200',
      CASHIER: 'bg-emerald-100 text-emerald-800 border border-emerald-200',
      GATE: 'bg-blue-100 text-blue-800 border border-blue-200',
    };

    const labels = {
      ADMIN: 'Administrador',
      CASHIER: 'Caixa',
      GATE: 'Portaria',
    };

    return { style: styles[role as keyof typeof styles], label: labels[role as keyof typeof labels] };
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <p className="text-xl text-slate-600">Carregando...</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 p-4 md:p-6 space-y-4">
      <header className={card}>
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Usuarios</h1>
            <p className="text-sm text-slate-600">Controle de acesso e permissoes do sistema.</p>
          </div>
          <button
            onClick={() => setShowModal(true)}
            className="rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
          >
            Novo usuario
          </button>
        </div>
      </header>

      <main className={card}>
        <div className="overflow-x-auto rounded-lg border border-slate-200">
          <table className="min-w-full text-sm">
            <thead className="bg-slate-100">
              <tr>
                <th className="px-3 py-2 text-left font-semibold text-slate-700">Nome</th>
                <th className="px-3 py-2 text-left font-semibold text-slate-700">Email</th>
                <th className="px-3 py-2 text-left font-semibold text-slate-700">Perfil</th>
                <th className="px-3 py-2 text-left font-semibold text-slate-700">Ultimo login</th>
                <th className="px-3 py-2 text-left font-semibold text-slate-700">Status</th>
                <th className="px-3 py-2 text-left font-semibold text-slate-700">Acoes</th>
              </tr>
            </thead>
            <tbody>
              {users.map((user) => {
                const badge = getRoleBadge(user.role);
                return (
                  <tr key={user.id} className="border-t border-slate-200 hover:bg-slate-50">
                    <td className="px-3 py-2 text-slate-900">{user.name}</td>
                    <td className="px-3 py-2 text-slate-700">{user.email}</td>
                    <td className="px-3 py-2">
                      <span className={`px-2 py-1 rounded-md text-xs font-semibold ${badge.style}`}>{badge.label}</span>
                    </td>
                    <td className="px-3 py-2 text-slate-600">
                      {user.lastLoginAt ? new Date(user.lastLoginAt).toLocaleString('pt-BR') : 'Nunca'}
                    </td>
                    <td className="px-3 py-2">
                      <span
                        className={`px-2 py-1 rounded-md text-xs font-semibold ${
                          user.isActive
                            ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                            : 'bg-rose-100 text-rose-800 border border-rose-200'
                        }`}
                      >
                        {user.isActive ? 'Ativo' : 'Inativo'}
                      </span>
                    </td>
                    <td className="px-3 py-2">
                      <button
                        onClick={() => handleToggleActive(user.id, user.isActive)}
                        className={`rounded-md px-3 py-1.5 text-xs font-semibold text-white ${
                          user.isActive ? 'bg-rose-600 hover:bg-rose-700' : 'bg-emerald-600 hover:bg-emerald-700'
                        }`}
                      >
                        {user.isActive ? 'Desativar' : 'Ativar'}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </main>

      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4">
          <div className="w-full max-w-md rounded-xl bg-white shadow-2xl border border-slate-200">
            <div className="p-5 border-b border-slate-200">
              <h3 className="text-xl font-bold text-slate-900">Novo usuario</h3>
            </div>

            <form onSubmit={handleCreateUser} className="space-y-4 p-5">
              <div>
                <label className={label}>Nome completo</label>
                <input
                  type="text"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  required
                  className={input}
                  placeholder="Joao Silva"
                />
              </div>

              <div>
                <label className={label}>Email</label>
                <input
                  type="email"
                  value={formData.email}
                  onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                  required
                  className={input}
                  placeholder="joao@aquario.com"
                />
              </div>

              <div>
                <label className={label}>Senha</label>
                <input
                  type="password"
                  value={formData.password}
                  onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                  required
                  minLength={6}
                  className={input}
                  placeholder="********"
                />
              </div>

              <div>
                <label className={label}>Perfil</label>
                <select
                  value={formData.role}
                  onChange={(e) => setFormData({ ...formData, role: e.target.value as 'ADMIN' | 'CASHIER' | 'GATE' })}
                  className={input}
                >
                  <option value="CASHIER">Caixa</option>
                  <option value="GATE">Portaria</option>
                  <option value="ADMIN">Administrador</option>
                </select>
              </div>

              {error && <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</div>}

              <div className="flex gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setShowModal(false);
                    resetForm();
                  }}
                  className="flex-1 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="flex-1 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
                >
                  Criar usuario
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
