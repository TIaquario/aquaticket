import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { API_BASE_URL } from '../lib/apiBase';
import { CenteredNotice } from '../components/CenteredNotice';

type Role = 'ADMIN' | 'CASHIER' | 'GATE';
type Notice = { type: 'success' | 'error'; text: string } | null;

interface UserRow {
  id: string;
  email: string;
  name: string;
  role: Role;
  isActive: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}

interface CreateUserForm {
  email: string;
  name: string;
  password: string;
  role: Role;
}

interface EditUserForm {
  name: string;
  email: string;
  role: Role;
}

interface PermissionMatrix {
  pdv: {
    sell: boolean;
    reprint: boolean;
    cancelOrder: boolean;
    cancelPayment: boolean;
  };
  cash: {
    open: boolean;
    close: boolean;
    movement: boolean;
  };
  requirements: {
    managerPasswordForCancelOrder: boolean;
    managerPasswordForCancelPayment: boolean;
  };
}

const defaultPermissions: PermissionMatrix = {
  pdv: { sell: false, reprint: false, cancelOrder: false, cancelPayment: false },
  cash: { open: false, close: false, movement: false },
  requirements: {
    managerPasswordForCancelOrder: false,
    managerPasswordForCancelPayment: false,
  },
};

const card = 'bg-white rounded-xl border border-gray-200 shadow-sm p-5';
const input =
  'w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none';
const label = 'block text-sm font-semibold text-slate-700 mb-1';
const getErrorMessage = (error: unknown, fallback: string): string => {
  if (error && typeof error === 'object' && 'message' in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === 'string' && message.trim()) return message;
  }
  return fallback;
};

export function Users() {
  const { token, user: currentUser } = useAuth();
  const [users, setUsers] = useState<UserRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [globalError, setGlobalError] = useState('');
  const [notice, setNotice] = useState<Notice>(null);
  const [search, setSearch] = useState('');

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [createError, setCreateError] = useState('');
  const [createForm, setCreateForm] = useState<CreateUserForm>({
    email: '',
    name: '',
    password: '',
    role: 'CASHIER',
  });

  const [editingUser, setEditingUser] = useState<UserRow | null>(null);
  const [editError, setEditError] = useState('');
  const [editForm, setEditForm] = useState<EditUserForm>({
    name: '',
    email: '',
    role: 'CASHIER',
  });

  const [passwordUser, setPasswordUser] = useState<UserRow | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [passwordError, setPasswordError] = useState('');

  const [permissionUser, setPermissionUser] = useState<UserRow | null>(null);
  const [permissions, setPermissions] = useState<PermissionMatrix>(defaultPermissions);
  const [permissionsError, setPermissionsError] = useState('');
  const [permissionsLoading, setPermissionsLoading] = useState(false);

  const notify = (type: 'success' | 'error', text: string) => {
    setNotice({ type, text });
    window.setTimeout(() => setNotice(null), 4000);
  };

  const fetchUsers = async () => {
    if (!token) return;
    setLoading(true);
    setGlobalError('');
    try {
      const response = await fetch(`${API_BASE_URL}/users`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok) {
        const errorData = await response.json().catch(() => null);
        throw new Error(errorData?.error || 'Erro ao carregar usuários');
      }
      const data = (await response.json()) as UserRow[];
      setUsers(data);
    } catch (error: unknown) {
      const message = getErrorMessage(error, 'Falha ao carregar usuários');
      setGlobalError(message);
      notify('error', message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchUsers().catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  const filteredUsers = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return users;
    return users.filter((item) => {
      return (
        item.name.toLowerCase().includes(query) ||
        item.email.toLowerCase().includes(query) ||
        item.role.toLowerCase().includes(query)
      );
    });
  }, [users, search]);

  const getRoleBadge = (role: Role) => {
    const styles: Record<Role, string> = {
      ADMIN: 'bg-violet-100 text-violet-800 border border-violet-200',
      CASHIER: 'bg-emerald-100 text-emerald-800 border border-emerald-200',
      GATE: 'bg-blue-100 text-blue-800 border border-blue-200',
    };
    const labels: Record<Role, string> = {
      ADMIN: 'Administrador',
      CASHIER: 'Caixa',
      GATE: 'Portaria',
    };
    return { style: styles[role], label: labels[role] };
  };

  const openEditModal = (target: UserRow) => {
    setEditingUser(target);
    setEditError('');
    setEditForm({
      name: target.name,
      email: target.email,
      role: target.role,
    });
  };

  const openPasswordModal = (target: UserRow) => {
    setPasswordUser(target);
    setNewPassword('');
    setPasswordError('');
  };

  const openPermissionsModal = async (target: UserRow) => {
    if (!token) return;
    setPermissionUser(target);
    setPermissionsError('');
    setPermissionsLoading(true);
    try {
      const response = await fetch(`${API_BASE_URL}/users/${target.id}/access`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (response.status === 404) {
        throw new Error('Backend desatualizado: reinicie o servidor para habilitar permissões por usuário.');
      }
      if (!response.ok) {
        const errorData = await response.json().catch(() => null);
        throw new Error(errorData?.error || 'Erro ao carregar permissões');
      }
      const data = await response.json();
      setPermissions({
        pdv: {
          sell: data?.effectivePermissions?.pdv?.sell === true,
          reprint: data?.effectivePermissions?.pdv?.reprint === true,
          cancelOrder: data?.effectivePermissions?.pdv?.cancelOrder === true,
          cancelPayment: data?.effectivePermissions?.pdv?.cancelPayment === true,
        },
        cash: {
          open: data?.effectivePermissions?.cash?.open === true,
          close: data?.effectivePermissions?.cash?.close === true,
          movement: data?.effectivePermissions?.cash?.movement === true,
        },
        requirements: {
          managerPasswordForCancelOrder: data?.effectivePermissions?.requirements?.managerPasswordForCancelOrder === true,
          managerPasswordForCancelPayment: data?.effectivePermissions?.requirements?.managerPasswordForCancelPayment === true,
        },
      });
    } catch (error: unknown) {
      const message = getErrorMessage(error, 'Falha ao carregar permissões');
      setPermissionsError(message);
      notify('error', message);
    } finally {
      setPermissionsLoading(false);
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setCreateError('');
    try {
      const response = await fetch(`${API_BASE_URL}/users`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(createForm),
      });
      if (!response.ok) {
        const errorData = await response.json().catch(() => null);
        throw new Error(errorData?.error || 'Erro ao criar usuário');
      }
      setShowCreateModal(false);
      setCreateForm({ email: '', name: '', password: '', role: 'CASHIER' });
      await fetchUsers();
      notify('success', 'Usuário criado com sucesso.');
    } catch (error: unknown) {
      const message = getErrorMessage(error, 'Falha ao criar usuário');
      setCreateError(message);
      notify('error', message);
    }
  };

  const handleUpdateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !editingUser) return;
    setEditError('');
    try {
      const response = await fetch(`${API_BASE_URL}/users/${editingUser.id}/profile`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(editForm),
      });
      if (!response.ok) {
        const errorData = await response.json().catch(() => null);
        throw new Error(errorData?.error || 'Erro ao atualizar perfil');
      }
      setEditingUser(null);
      await fetchUsers();
      notify('success', 'Perfil atualizado com sucesso.');
    } catch (error: unknown) {
      const message = getErrorMessage(error, 'Falha ao atualizar perfil');
      setEditError(message);
      notify('error', message);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !passwordUser) return;
    setPasswordError('');
    try {
      const response = await fetch(`${API_BASE_URL}/users/${passwordUser.id}/reset-password`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ newPassword }),
      });
      if (!response.ok) {
        const errorData = await response.json().catch(() => null);
        throw new Error(errorData?.error || 'Erro ao redefinir senha');
      }
      setPasswordUser(null);
      setNewPassword('');
      await fetchUsers();
      notify('success', 'Senha redefinida com sucesso.');
    } catch (error: unknown) {
      const message = getErrorMessage(error, 'Falha ao redefinir senha');
      setPasswordError(message);
      notify('error', message);
    }
  };

  const handleSavePermissions = async () => {
    if (!token || !permissionUser) return;
    setPermissionsError('');
    setPermissionsLoading(true);
    try {
      const response = await fetch(`${API_BASE_URL}/users/${permissionUser.id}/access`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ permissions }),
      });
      if (response.status === 404) {
        throw new Error('Backend desatualizado: reinicie o servidor para habilitar permissões por usuário.');
      }
      if (!response.ok) {
        const errorData = await response.json().catch(() => null);
        throw new Error(errorData?.error || 'Erro ao salvar permissões');
      }
      setPermissionUser(null);
      await fetchUsers();
      notify('success', 'Permissões salvas com sucesso.');
    } catch (error: unknown) {
      const message = getErrorMessage(error, 'Falha ao salvar permissões');
      setPermissionsError(message);
      notify('error', message);
    } finally {
      setPermissionsLoading(false);
    }
  };

  const handleToggleActive = async (target: UserRow) => {
    if (!token) return;
    if (target.id === currentUser?.id && target.isActive) {
      notify('error', 'Não é permitido desativar o próprio usuário logado.');
      return;
    }
    try {
      const response = await fetch(`${API_BASE_URL}/users/${target.id}/status`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ isActive: !target.isActive }),
      });
      if (!response.ok) {
        const errorData = await response.json().catch(() => null);
        throw new Error(errorData?.error || 'Erro ao alterar status');
      }
      await fetchUsers();
      notify('success', `Usuário ${target.isActive ? 'desativado' : 'ativado'} com sucesso.`);
    } catch (error: unknown) {
      notify('error', getErrorMessage(error, 'Falha ao atualizar status'));
    }
  };

  const togglePermission = <
    S extends keyof PermissionMatrix,
    K extends keyof PermissionMatrix[S]
  >(
    section: S,
    key: K
  ) => {
    setPermissions((prev) => ({
      ...prev,
      [section]: {
        ...prev[section],
        [key]: !prev[section][key],
      },
    }));
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <p className="text-xl text-slate-600">Carregando usuários...</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 p-3 sm:p-4 md:p-6 space-y-4">
      <CenteredNotice notice={notice} />
      <header className={card}>
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Usuários</h1>
            <p className="text-sm text-slate-600">
              Controle total de perfil, senha e permissões operacionais.
            </p>
          </div>
          <div className="flex flex-col sm:flex-row sm:items-center gap-2 w-full lg:w-auto">
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm w-full sm:w-72"
              placeholder="Buscar por nome, email ou perfil"
            />
            <button
              onClick={() => setShowCreateModal(true)}
              className="rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 w-full sm:w-auto"
            >
              Novo usuário
            </button>
          </div>
        </div>
        {globalError && (
          <div className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
            {globalError}
          </div>
        )}
      </header>

      <main className={card}>
        <div className="space-y-3 md:hidden">
          {filteredUsers.map((item) => {
            const badge = getRoleBadge(item.role);
            return (
              <article key={item.id} className="rounded-lg border border-slate-200 bg-white p-3 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold text-slate-900">{item.name}</p>
                    <p className="text-sm text-slate-600 break-all">{item.email}</p>
                  </div>
                  <span className={`px-2 py-1 rounded-md text-xs font-semibold ${badge.style}`}>{badge.label}</span>
                </div>
                <div className="text-xs text-slate-600">
                  Último login: {item.lastLoginAt ? new Date(item.lastLoginAt).toLocaleString('pt-BR') : 'Nunca'}
                </div>
                <div>
                  <span
                    className={`px-2 py-1 rounded-md text-xs font-semibold ${
                      item.isActive
                        ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                        : 'bg-rose-100 text-rose-800 border border-rose-200'
                    }`}
                  >
                    {item.isActive ? 'Ativo' : 'Inativo'}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    onClick={() => openEditModal(item)}
                    className="rounded-md px-3 py-1.5 text-xs font-semibold border border-slate-300 text-slate-700 hover:bg-slate-100"
                  >
                    Perfil
                  </button>
                  <button
                    onClick={() => openPasswordModal(item)}
                    className="rounded-md px-3 py-1.5 text-xs font-semibold border border-amber-300 text-amber-800 bg-amber-50 hover:bg-amber-100"
                  >
                    Senha
                  </button>
                  <button
                    onClick={() => openPermissionsModal(item)}
                    className="rounded-md px-3 py-1.5 text-xs font-semibold border border-blue-300 text-blue-800 bg-blue-50 hover:bg-blue-100"
                  >
                    Permissões
                  </button>
                  <button
                    onClick={() => handleToggleActive(item)}
                    className={`rounded-md px-3 py-1.5 text-xs font-semibold text-white ${
                      item.isActive ? 'bg-rose-600 hover:bg-rose-700' : 'bg-emerald-600 hover:bg-emerald-700'
                    }`}
                  >
                    {item.isActive ? 'Desativar' : 'Ativar'}
                  </button>
                </div>
              </article>
            );
          })}
        </div>

        <div className="hidden md:block overflow-x-auto rounded-lg border border-slate-200">
          <table className="min-w-full text-sm">
            <thead className="bg-slate-100">
              <tr>
                <th className="px-3 py-2 text-left font-semibold text-slate-700">Nome</th>
                <th className="px-3 py-2 text-left font-semibold text-slate-700">Email</th>
                <th className="px-3 py-2 text-left font-semibold text-slate-700">Perfil</th>
                <th className="px-3 py-2 text-left font-semibold text-slate-700">Último login</th>
                <th className="px-3 py-2 text-left font-semibold text-slate-700">Status</th>
                <th className="px-3 py-2 text-left font-semibold text-slate-700">Ações</th>
              </tr>
            </thead>
            <tbody>
              {filteredUsers.map((item) => {
                const badge = getRoleBadge(item.role);
                return (
                  <tr key={item.id} className="border-t border-slate-200 hover:bg-slate-50">
                    <td className="px-3 py-2 text-slate-900">{item.name}</td>
                    <td className="px-3 py-2 text-slate-700">{item.email}</td>
                    <td className="px-3 py-2">
                      <span className={`px-2 py-1 rounded-md text-xs font-semibold ${badge.style}`}>{badge.label}</span>
                    </td>
                    <td className="px-3 py-2 text-slate-600">
                      {item.lastLoginAt ? new Date(item.lastLoginAt).toLocaleString('pt-BR') : 'Nunca'}
                    </td>
                    <td className="px-3 py-2">
                      <span
                        className={`px-2 py-1 rounded-md text-xs font-semibold ${
                          item.isActive
                            ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                            : 'bg-rose-100 text-rose-800 border border-rose-200'
                        }`}
                      >
                        {item.isActive ? 'Ativo' : 'Inativo'}
                      </span>
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex flex-wrap gap-2">
                        <button
                          onClick={() => openEditModal(item)}
                          className="rounded-md px-3 py-1.5 text-xs font-semibold border border-slate-300 text-slate-700 hover:bg-slate-100"
                        >
                          Perfil
                        </button>
                        <button
                          onClick={() => openPasswordModal(item)}
                          className="rounded-md px-3 py-1.5 text-xs font-semibold border border-amber-300 text-amber-800 bg-amber-50 hover:bg-amber-100"
                        >
                          Senha
                        </button>
                        <button
                          onClick={() => openPermissionsModal(item)}
                          className="rounded-md px-3 py-1.5 text-xs font-semibold border border-blue-300 text-blue-800 bg-blue-50 hover:bg-blue-100"
                        >
                          Permissoes
                        </button>
                        <button
                          onClick={() => handleToggleActive(item)}
                          className={`rounded-md px-3 py-1.5 text-xs font-semibold text-white ${
                            item.isActive ? 'bg-rose-600 hover:bg-rose-700' : 'bg-emerald-600 hover:bg-emerald-700'
                          }`}
                        >
                          {item.isActive ? 'Desativar' : 'Ativar'}
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </main>

      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4">
          <div className="w-full max-w-md rounded-xl bg-white shadow-2xl border border-slate-200">
            <div className="p-5 border-b border-slate-200">
              <h3 className="text-xl font-bold text-slate-900">Novo usuário</h3>
            </div>
            <form onSubmit={handleCreateUser} className="space-y-4 p-5">
              <div>
                <label className={label}>Nome completo</label>
                <input value={createForm.name} onChange={(e) => setCreateForm({ ...createForm, name: e.target.value })} className={input} required />
              </div>
              <div>
                <label className={label}>Email</label>
                <input type="email" value={createForm.email} onChange={(e) => setCreateForm({ ...createForm, email: e.target.value })} className={input} required />
              </div>
              <div>
                <label className={label}>Senha</label>
                <input type="password" minLength={6} value={createForm.password} onChange={(e) => setCreateForm({ ...createForm, password: e.target.value })} className={input} required />
              </div>
              <div>
                <label className={label}>Perfil</label>
                <select value={createForm.role} onChange={(e) => setCreateForm({ ...createForm, role: e.target.value as Role })} className={input}>
                  <option value="CASHIER">Caixa</option>
                  <option value="GATE">Portaria</option>
                  <option value="ADMIN">Administrador</option>
                </select>
              </div>
              {createError && <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{createError}</div>}
              <div className="flex gap-3">
                <button type="button" onClick={() => setShowCreateModal(false)} className="flex-1 rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50">Cancelar</button>
                <button type="submit" className="flex-1 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700">Criar usuário</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {editingUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4">
          <div className="w-full max-w-md rounded-xl bg-white shadow-2xl border border-slate-200">
            <div className="p-5 border-b border-slate-200">
              <h3 className="text-xl font-bold text-slate-900">Editar perfil</h3>
            </div>
            <form onSubmit={handleUpdateProfile} className="space-y-4 p-5">
              <div>
                <label className={label}>Nome completo</label>
                <input value={editForm.name} onChange={(e) => setEditForm({ ...editForm, name: e.target.value })} className={input} required />
              </div>
              <div>
                <label className={label}>Email</label>
                <input type="email" value={editForm.email} onChange={(e) => setEditForm({ ...editForm, email: e.target.value })} className={input} required />
              </div>
              <div>
                <label className={label}>Perfil</label>
                <select value={editForm.role} onChange={(e) => setEditForm({ ...editForm, role: e.target.value as Role })} className={input}>
                  <option value="CASHIER">Caixa</option>
                  <option value="GATE">Portaria</option>
                  <option value="ADMIN">Administrador</option>
                </select>
              </div>
              {editError && <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{editError}</div>}
              <div className="flex gap-3">
                <button type="button" onClick={() => setEditingUser(null)} className="flex-1 rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50">Cancelar</button>
                <button type="submit" className="flex-1 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700">Salvar perfil</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {passwordUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4">
          <div className="w-full max-w-md rounded-xl bg-white shadow-2xl border border-slate-200">
            <div className="p-5 border-b border-slate-200">
              <h3 className="text-xl font-bold text-slate-900">Redefinir senha</h3>
              <p className="mt-1 text-sm text-slate-600">{passwordUser.name}</p>
            </div>
            <form onSubmit={handleResetPassword} className="space-y-4 p-5">
              <div>
                <label className={label}>Nova senha</label>
                <input type="password" minLength={6} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} className={input} required />
              </div>
              {passwordError && <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{passwordError}</div>}
              <div className="flex gap-3">
                <button type="button" onClick={() => setPasswordUser(null)} className="flex-1 rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50">Cancelar</button>
                <button type="submit" className="flex-1 rounded-lg bg-amber-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-amber-700">Salvar senha</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {permissionUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4">
          <div className="w-full max-w-2xl rounded-xl bg-white shadow-2xl border border-slate-200">
            <div className="p-5 border-b border-slate-200">
              <h3 className="text-xl font-bold text-slate-900">Permissoes operacionais</h3>
              <p className="mt-1 text-sm text-slate-600">{permissionUser.name} ({permissionUser.role})</p>
            </div>
            <div className="space-y-5 p-5">
              {permissionsLoading ? (
                <p className="text-sm text-slate-600">Carregando permissões...</p>
              ) : (
                <>
                  <section className="rounded-lg border border-slate-200 p-4">
                    <h4 className="font-bold text-slate-800 mb-3">PDV</h4>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                      {[
                        ['sell', 'Realizar venda'],
                        ['reprint', 'Reimprimir ingresso'],
                        ['cancelOrder', 'Cancelar venda'],
                        ['cancelPayment', 'Cancelar pagamento'],
                      ].map(([key, text]) => (
                        <label key={key} className="flex items-center gap-2 text-sm text-slate-700">
                          <input
                            type="checkbox"
                            checked={permissions.pdv[key as keyof PermissionMatrix['pdv']]}
                            onChange={() => togglePermission('pdv', key as keyof PermissionMatrix['pdv'])}
                          />
                          <span>{text}</span>
                        </label>
                      ))}
                    </div>
                  </section>

                  <section className="rounded-lg border border-slate-200 p-4">
                    <h4 className="font-bold text-slate-800 mb-3">Caixa</h4>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                      {[
                        ['open', 'Abrir caixa'],
                        ['close', 'Fechar caixa'],
                        ['movement', 'Movimentacoes de caixa'],
                      ].map(([key, text]) => (
                        <label key={key} className="flex items-center gap-2 text-sm text-slate-700">
                          <input
                            type="checkbox"
                            checked={permissions.cash[key as keyof PermissionMatrix['cash']]}
                            onChange={() => togglePermission('cash', key as keyof PermissionMatrix['cash'])}
                          />
                          <span>{text}</span>
                        </label>
                      ))}
                    </div>
                  </section>

                  <section className="rounded-lg border border-slate-200 p-4">
                    <h4 className="font-bold text-slate-800 mb-3">Requisitos</h4>
                    <div className="grid grid-cols-1 gap-2">
                      {[
                        ['managerPasswordForCancelOrder', 'Exigir senha gerencial para cancelar venda'],
                        ['managerPasswordForCancelPayment', 'Exigir senha gerencial para cancelar pagamento'],
                      ].map(([key, text]) => (
                        <label key={key} className="flex items-center gap-2 text-sm text-slate-700">
                          <input
                            type="checkbox"
                            checked={permissions.requirements[key as keyof PermissionMatrix['requirements']]}
                            onChange={() => togglePermission('requirements', key as keyof PermissionMatrix['requirements'])}
                          />
                          <span>{text}</span>
                        </label>
                      ))}
                    </div>
                  </section>
                </>
              )}

              {permissionsError && (
                <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
                  {permissionsError}
                </div>
              )}

              <div className="flex gap-3">
                <button type="button" onClick={() => setPermissionUser(null)} className="flex-1 rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50">Cancelar</button>
                <button type="button" onClick={handleSavePermissions} disabled={permissionsLoading} className="flex-1 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60">Salvar permissões</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
