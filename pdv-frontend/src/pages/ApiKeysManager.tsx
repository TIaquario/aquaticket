import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../contexts/AuthContext';

interface ApiKey {
  id: string;
  name: string;
  key: string;
  isActive: boolean;
  rateLimit: number;
  description: string | null;
  lastUsedAt: string | null;
  usageCount: number;
  createdBy: string;
  createdAt: string;
}

type Notice = { type: 'success' | 'error'; text: string } | null;

const card = 'bg-white rounded-xl border border-gray-200 shadow-sm p-5';
const input = 'w-full rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500';
const label = 'block text-sm font-semibold text-slate-700 mb-1';

export function ApiKeysManager() {
  const { token } = useAuth();
  const [apiKeys, setApiKeys] = useState<ApiKey[]>([]);
  const [loading, setLoading] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showKeyModal, setShowKeyModal] = useState(false);
  const [newKeyValue, setNewKeyValue] = useState('');
  const [notice, setNotice] = useState<Notice>(null);
  const [formData, setFormData] = useState({
    name: '',
    description: '',
  });

  const notify = useCallback((type: 'success' | 'error', text: string) => {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 3500);
  }, []);
  const loadApiKeys = useCallback(async () => {
    try {
      setLoading(true);
      const response = await fetch('http://localhost:3000/api/keys', {
        headers: { Authorization: `Bearer ${token}` },
      });

      if (!response.ok) throw new Error('Erro ao carregar API Keys');

      const data = await response.json();
      setApiKeys(data);
    } catch (error) {
      console.error('Erro:', error);
      notify('error', 'Erro ao carregar API Keys.');
    } finally {
      setLoading(false);
    }
  }, [token, notify]);

  useEffect(() => {
    loadApiKeys();
  }, [loadApiKeys]);

  const handleCreateKey = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!formData.name.trim()) {
      notify('error', 'Preencha o nome da chave.');
      return;
    }

    try {
      const response = await fetch('http://localhost:3000/api/keys', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(formData),
      });

      if (!response.ok) throw new Error('Erro ao criar API Key');

      const data = await response.json();
      setNewKeyValue(data.key);
      setShowCreateModal(false);
      setShowKeyModal(true);
      setFormData({ name: '', description: '' });
      loadApiKeys();
      notify('success', 'API Key criada com sucesso.');
    } catch (error) {
      console.error('Erro:', error);
      notify('error', 'Erro ao criar API Key.');
    }
  };

  const handleRevoke = async (id: string, name: string) => {
    if (!confirm(`Deseja revogar a chave "${name}"?`)) return;

    try {
      const response = await fetch(`http://localhost:3000/api/keys/${id}/revoke`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}` },
      });

      if (!response.ok) throw new Error('Erro ao revogar chave');
      notify('success', 'Chave revogada com sucesso.');
      loadApiKeys();
    } catch (error) {
      console.error('Erro:', error);
      notify('error', 'Erro ao revogar chave.');
    }
  };

  const handleActivate = async (id: string, name: string) => {
    if (!confirm(`Deseja ativar a chave "${name}"?`)) return;

    try {
      const response = await fetch(`http://localhost:3000/api/keys/${id}/activate`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}` },
      });

      if (!response.ok) throw new Error('Erro ao ativar chave');
      notify('success', 'Chave ativada com sucesso.');
      loadApiKeys();
    } catch (error) {
      console.error('Erro:', error);
      notify('error', 'Erro ao ativar chave.');
    }
  };

  const handleUpdateRateLimit = async (id: string, currentLimit: number) => {
    const newLimit = prompt(`Rate limit atual: ${currentLimit} req/min\n\nNovo rate limit:`, currentLimit.toString());
    if (!newLimit) return;

    const rateLimit = parseInt(newLimit, 10);
    if (Number.isNaN(rateLimit) || rateLimit < 1) {
      notify('error', 'Valor inválido para rate limit.');
      return;
    }

    try {
      const response = await fetch(`http://localhost:3000/api/keys/${id}/rate-limit`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ rateLimit }),
      });

      if (!response.ok) throw new Error('Erro ao atualizar rate limit');

      notify('success', 'Rate limit atualizado.');
      loadApiKeys();
    } catch (error) {
      console.error('Erro:', error);
      notify('error', 'Erro ao atualizar rate limit.');
    }
  };

  const copyToClipboard = async (text: string) => {
    await navigator.clipboard.writeText(text);
    notify('success', 'Copiado para a area de transferencia.');
  };

  const maskKey = (key: string) => `${key.substring(0, 15)}...${key.substring(key.length - 8)}`;

  return (
    <div className="min-h-screen bg-slate-50 p-4 md:p-6 space-y-4">
      <header className={card}>
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">API Keys</h1>
            <p className="text-sm text-slate-600">Gestao de chaves para integracoes externas e e-commerce.</p>
          </div>
          <button
            onClick={() => setShowCreateModal(true)}
            className="rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
          >
            Nova API Key
          </button>
        </div>
      </header>

      {notice && (
        <div
          className={`rounded-lg border px-4 py-3 text-sm font-semibold ${
            notice.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-rose-200 bg-rose-50 text-rose-800'
          }`}
        >
          {notice.text}
        </div>
      )}

      <main className="space-y-4">
        {loading ? (
          <div className={`${card} text-center py-10 text-slate-600`}>Carregando...</div>
        ) : apiKeys.length === 0 ? (
          <div className={`${card} text-center py-10`}>
            <h2 className="text-xl font-bold text-slate-900">Nenhuma API Key cadastrada</h2>
            <p className="text-sm text-slate-600 mt-1">Crie uma chave para permitir integracoes externas.</p>
          </div>
        ) : (
          <section className={card}>
            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="min-w-full text-sm">
                <thead className="bg-slate-100">
                  <tr>
                    <th className="px-3 py-2 text-left text-xs font-semibold text-slate-600 uppercase">Nome</th>
                    <th className="px-3 py-2 text-left text-xs font-semibold text-slate-600 uppercase">Chave</th>
                    <th className="px-3 py-2 text-left text-xs font-semibold text-slate-600 uppercase">Status</th>
                    <th className="px-3 py-2 text-left text-xs font-semibold text-slate-600 uppercase">Rate limit</th>
                    <th className="px-3 py-2 text-left text-xs font-semibold text-slate-600 uppercase">Uso</th>
                    <th className="px-3 py-2 text-left text-xs font-semibold text-slate-600 uppercase">Último uso</th>
                    <th className="px-3 py-2 text-left text-xs font-semibold text-slate-600 uppercase">Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {apiKeys.map((key) => (
                    <tr key={key.id} className="border-t border-slate-200 hover:bg-slate-50">
                      <td className="px-3 py-2">
                        <div className="text-sm font-semibold text-slate-900">{key.name}</div>
                        {key.description && <div className="text-xs text-slate-500">{key.description}</div>}
                      </td>
                      <td className="px-3 py-2">
                        <code className="text-xs bg-slate-100 px-2 py-1 rounded">{maskKey(key.key)}</code>
                        <button
                          onClick={() => copyToClipboard(key.key)}
                          className="ml-2 text-xs text-blue-700 hover:text-blue-900 font-semibold"
                        >
                          Copiar
                        </button>
                      </td>
                      <td className="px-3 py-2">
                        <span
                          className={`px-2 py-1 rounded-md text-xs font-semibold ${
                            key.isActive
                              ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                              : 'bg-rose-100 text-rose-800 border border-rose-200'
                          }`}
                        >
                          {key.isActive ? 'Ativa' : 'Revogada'}
                        </span>
                      </td>
                      <td className="px-3 py-2">
                        <div className="text-sm text-slate-900">{key.rateLimit}/min</div>
                        <button
                          onClick={() => handleUpdateRateLimit(key.id, key.rateLimit)}
                          className="text-xs text-blue-700 hover:text-blue-900 font-semibold"
                        >
                          Editar
                        </button>
                      </td>
                      <td className="px-3 py-2 text-slate-600">{key.usageCount} chamadas</td>
                      <td className="px-3 py-2 text-slate-600">
                        {key.lastUsedAt ? new Date(key.lastUsedAt).toLocaleString('pt-BR') : 'Nunca usado'}
                      </td>
                      <td className="px-3 py-2">
                        {key.isActive ? (
                          <button
                            onClick={() => handleRevoke(key.id, key.name)}
                            className="rounded-md border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                          >
                            Revogar
                          </button>
                        ) : (
                          <button
                            onClick={() => handleActivate(key.id, key.name)}
                            className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
                          >
                            Ativar
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        <section className={card}>
          <h2 className="text-lg font-bold text-slate-900 mb-2">Documentação da API</h2>

          <div className="space-y-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-700 mb-1">Endpoint de compra</h3>
              <div className="rounded-lg bg-slate-900 text-slate-100 p-3 text-xs font-mono overflow-x-auto">
                POST http://localhost:3000/api/public/tickets/purchase
              </div>
            </div>

            <div>
              <h3 className="text-sm font-semibold text-slate-700 mb-1">Exemplo de request</h3>
              <pre className="rounded-lg bg-slate-900 text-slate-100 p-3 text-xs overflow-x-auto">
{`{
  "apiKey": "aqua_xxxxxxxxxxxxx",
  "customerName": "João Silva",
  "customerEmail": "joao@email.com",
  "customerPhone": "11999999999",
  "customerDocument": "12345678900",
  "items": [{ "ticketId": "id", "quantity": 2 }],
  "paymentMethod": "PIX",
  "transactionId": "TXN_123456"
}`}
              </pre>
            </div>

            <div>
              <h3 className="text-sm font-semibold text-slate-700 mb-1">Exemplo de response</h3>
              <pre className="rounded-lg bg-slate-900 text-slate-100 p-3 text-xs overflow-x-auto">
{`{
  "success": true,
  "orderId": "cmlxxx",
  "total": 150.0,
  "tickets": [{ "id": "ticket_id_1", "status": "VALID" }]
}`}
              </pre>
            </div>

            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
              Importante: os QR Codes ficam disponíveis para validação na portaria por 30 dias.
            </div>
          </div>
        </section>
      </main>

      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white shadow-2xl">
            <div className="p-5 border-b border-slate-200">
              <h2 className="text-xl font-bold text-slate-900">Nova API Key</h2>
            </div>

            <form onSubmit={handleCreateKey} className="p-5 space-y-4">
              <div>
                <label className={label}>Nome *</label>
                <input
                  type="text"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  className={input}
                  placeholder="Ex: Site oficial"
                  required
                />
              </div>

              <div>
                <label className={label}>Descrição</label>
                <textarea
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  className={input}
                  placeholder="Descrição opcional"
                  rows={3}
                />
              </div>

              <div className="flex gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="flex-1 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="flex-1 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
                >
                  Criar chave
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showKeyModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4">
          <div className="w-full max-w-2xl rounded-xl border border-slate-200 bg-white shadow-2xl">
            <div className="p-5 border-b border-emerald-200 bg-emerald-50">
              <h2 className="text-xl font-bold text-emerald-800">API Key criada</h2>
            </div>

            <div className="p-5 space-y-4">
              <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-800">
                Copie esta chave agora. Por seguranca, ela sera exibida apenas uma vez.
              </div>

              <div>
                <label className={label}>Sua API Key</label>
                <div className="rounded-lg bg-slate-900 text-emerald-300 p-3 font-mono text-xs break-all">{newKeyValue}</div>
                <button
                  onClick={() => copyToClipboard(newKeyValue)}
                  className="mt-2 w-full rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
                >
                  Copiar chave
                </button>
              </div>

              <button
                onClick={() => setShowKeyModal(false)}
                className="w-full rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700"
              >
                Entendi, fechar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}





