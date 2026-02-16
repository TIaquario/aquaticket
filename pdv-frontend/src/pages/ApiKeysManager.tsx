import { useState, useEffect } from 'react';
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

export function ApiKeysManager() {
  const { token } = useAuth();
  const [apiKeys, setApiKeys] = useState<ApiKey[]>([]);
  const [loading, setLoading] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showKeyModal, setShowKeyModal] = useState(false);
  const [newKeyValue, setNewKeyValue] = useState('');
  const [formData, setFormData] = useState({
    name: '',
    description: '',
  });

  useEffect(() => {
    loadApiKeys();
  }, []);

  const loadApiKeys = async () => {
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
      alert('Erro ao carregar API Keys');
    } finally {
      setLoading(false);
    }
  };

  const handleCreateKey = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!formData.name) {
      alert('Preencha o nome da chave');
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
    } catch (error) {
      console.error('Erro:', error);
      alert('Erro ao criar API Key');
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

      alert('Chave revogada com sucesso!');
      loadApiKeys();
    } catch (error) {
      console.error('Erro:', error);
      alert('Erro ao revogar chave');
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

      alert('Chave ativada com sucesso!');
      loadApiKeys();
    } catch (error) {
      console.error('Erro:', error);
      alert('Erro ao ativar chave');
    }
  };

  const handleUpdateRateLimit = async (id: string, currentLimit: number) => {
    const newLimit = prompt(`Rate limit atual: ${currentLimit} req/min\n\nNovo rate limit:`, currentLimit.toString());
    if (!newLimit) return;

    const rateLimit = parseInt(newLimit);
    if (isNaN(rateLimit) || rateLimit < 1) {
      alert('Valor inválido');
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

      alert('Rate limit atualizado!');
      loadApiKeys();
    } catch (error) {
      console.error('Erro:', error);
      alert('Erro ao atualizar rate limit');
    }
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    alert('Copiado para a área de transferência!');
  };

  const maskKey = (key: string) => {
    return `${key.substring(0, 15)}...${key.substring(key.length - 8)}`;
  };

  return (
    <div className="min-h-screen bg-gray-100">
      <div className="bg-white shadow-md p-6 mb-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <span className="text-3xl">🔑</span>
            <div>
              <h1 className="text-2xl font-bold text-gray-800">API Keys - E-commerce</h1>
              <p className="text-gray-600">Gerencie chaves de acesso para integrações externas</p>
            </div>
          </div>
          <button
            onClick={() => setShowCreateModal(true)}
            className="bg-blue-600 text-white px-6 py-3 rounded-lg hover:bg-blue-700 font-semibold shadow-md hover:shadow-lg transition-all"
          >
            ➕ Nova API Key
          </button>
        </div>
      </div>

      <main className="p-6">
        {loading ? (
          <div className="text-center py-12">
            <div className="inline-block animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
            <p className="mt-4 text-gray-600">Carregando...</p>
          </div>
        ) : apiKeys.length === 0 ? (
          <div className="bg-white rounded-lg shadow-lg p-12 text-center">
            <span className="text-6xl">🔑</span>
            <h2 className="text-2xl font-bold text-gray-800 mt-4">Nenhuma API Key cadastrada</h2>
            <p className="text-gray-600 mt-2">Crie uma chave para permitir integrações externas</p>
          </div>
        ) : (
          <div className="bg-white rounded-lg shadow-lg overflow-hidden">
            <table className="min-w-full divide-y divide-gray-200">
              <thead className="bg-gray-50">
                <tr>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Nome</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Chave</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Status</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Rate Limit</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Uso</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Último Uso</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Ações</th>
                </tr>
              </thead>
              <tbody className="bg-white divide-y divide-gray-200">
                {apiKeys.map((key) => (
                  <tr key={key.id}>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="text-sm font-medium text-gray-900">{key.name}</div>
                      {key.description && (
                        <div className="text-xs text-gray-500">{key.description}</div>
                      )}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <code className="text-xs bg-gray-100 px-2 py-1 rounded">{maskKey(key.key)}</code>
                      <button
                        onClick={() => copyToClipboard(key.key)}
                        className="ml-2 text-blue-600 hover:text-blue-800 text-xs"
                      >
                        📋 Copiar
                      </button>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <span
                        className={`px-2 inline-flex text-xs leading-5 font-semibold rounded-full ${
                          key.isActive
                            ? 'bg-green-100 text-green-800'
                            : 'bg-red-100 text-red-800'
                        }`}
                      >
                        {key.isActive ? 'Ativa' : 'Revogada'}
                      </span>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="text-sm text-gray-900">{key.rateLimit}/min</div>
                      <button
                        onClick={() => handleUpdateRateLimit(key.id, key.rateLimit)}
                        className="text-xs text-blue-600 hover:text-blue-800"
                      >
                        Editar
                      </button>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                      {key.usageCount} chamadas
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                      {key.lastUsedAt
                        ? new Date(key.lastUsedAt).toLocaleString('pt-BR')
                        : 'Nunca usado'}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm font-medium">
                      {key.isActive ? (
                        <button
                          onClick={() => handleRevoke(key.id, key.name)}
                          className="text-red-600 hover:text-red-900"
                        >
                          🚫 Revogar
                        </button>
                      ) : (
                        <button
                          onClick={() => handleActivate(key.id, key.name)}
                          className="text-green-600 hover:text-green-900"
                        >
                          ✅ Ativar
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Documentação */}
        <div className="mt-8 bg-white rounded-lg shadow-lg p-6">
          <h2 className="text-xl font-bold text-gray-800 mb-4">📘 Documentação da API</h2>
          
          <div className="space-y-6">
            <div>
              <h3 className="text-lg font-semibold text-gray-700 mb-2">Endpoint de Compra</h3>
              <div className="bg-gray-900 text-green-400 p-4 rounded-lg font-mono text-sm overflow-x-auto">
                <p className="text-yellow-400">POST</p>
                <p>http://localhost:3000/api/public/tickets/purchase</p>
              </div>
            </div>

            <div>
              <h3 className="text-lg font-semibold text-gray-700 mb-2">Exemplo de Request</h3>
              <pre className="bg-gray-900 text-white p-4 rounded-lg text-xs overflow-x-auto">
{`{
  "apiKey": "aqua_xxxxxxxxxxxxx",
  "customerName": "João Silva",
  "customerEmail": "joao@email.com",
  "customerPhone": "11999999999",
  "customerDocument": "12345678900",
  "items": [
    {
      "ticketId": "cuid_do_ingresso",
      "quantity": 2
    }
  ],
  "paymentMethod": "PIX",
  "transactionId": "TXN_123456",
  "metadata": {
    "source": "website",
    "hotel": "Hotel Paradise"
  }
}`}
              </pre>
            </div>

            <div>
              <h3 className="text-lg font-semibold text-gray-700 mb-2">Exemplo de Response</h3>
              <pre className="bg-gray-900 text-white p-4 rounded-lg text-xs overflow-x-auto">
{`{
  "success": true,
  "orderId": "cmlxxx...",
  "total": 150.00,
  "tickets": [
    {
      "id": "ticket_id_1",
      "qrCode": "AQUA-ORDER-ITEM-0-1234567890",
      "ticketType": "Ingresso Inteira",
      "status": "VALID"
    }
  ],
  "message": "Pedido criado com sucesso! 2 ingresso(s) gerado(s)."
}`}
              </pre>
            </div>

            <div className="bg-yellow-50 border-l-4 border-yellow-400 p-4">
              <p className="text-sm text-yellow-800">
                <strong>⚠️ Importante:</strong> Os QR Codes gerados são automaticamente inseridos no Redis
                e ficam disponíveis para validação na portaria por 30 dias.
              </p>
            </div>
          </div>
        </div>
      </main>

      {/* Modal de Criação */}
      {showCreateModal && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-lg shadow-2xl max-w-md w-full">
            <div className="p-6 border-b">
              <h2 className="text-2xl font-bold text-gray-800">Nova API Key</h2>
            </div>

            <form onSubmit={handleCreateKey} className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-2">Nome *</label>
                <input
                  type="text"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                  placeholder="Ex: Site Oficial, Hotel Paradise"
                  required
                />
              </div>

              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-2">Descrição</label>
                <textarea
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                  placeholder="Descrição opcional"
                  rows={3}
                />
              </div>

              <div className="flex gap-4 pt-4">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="flex-1 bg-gray-300 text-gray-800 px-6 py-3 rounded-lg hover:bg-gray-400 font-semibold transition-all"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="flex-1 bg-blue-600 text-white px-6 py-3 rounded-lg hover:bg-blue-700 font-semibold transition-all"
                >
                  Criar Chave
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal de Exibição da Nova Chave */}
      {showKeyModal && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-lg shadow-2xl max-w-2xl w-full">
            <div className="p-6 border-b bg-green-50">
              <h2 className="text-2xl font-bold text-green-800">✅ API Key Criada!</h2>
            </div>

            <div className="p-6 space-y-4">
              <div className="bg-yellow-50 border-2 border-yellow-400 p-4 rounded-lg">
                <p className="text-sm font-bold text-yellow-800 mb-2">
                  ⚠️ ATENÇÃO: Copie esta chave agora!
                </p>
                <p className="text-xs text-yellow-700">
                  Por segurança, esta chave será exibida apenas uma vez. Salve-a em local seguro.
                </p>
              </div>

              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-2">Sua API Key:</label>
                <div className="bg-gray-900 text-green-400 p-4 rounded-lg font-mono text-sm break-all">
                  {newKeyValue}
                </div>
                <button
                  onClick={() => copyToClipboard(newKeyValue)}
                  className="mt-2 bg-blue-600 text-white px-4 py-2 rounded hover:bg-blue-700 font-semibold w-full"
                >
                  📋 Copiar Chave
                </button>
              </div>

              <button
                onClick={() => setShowKeyModal(false)}
                className="w-full bg-green-600 text-white px-6 py-3 rounded-lg hover:bg-green-700 font-semibold transition-all"
              >
                Entendi, Fechar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
