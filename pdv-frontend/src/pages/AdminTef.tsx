import { useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import '../styles/AdminTef.css';

interface PendingTransaction {
  transactionId: string;
  status: string;
  message?: string;
}

export function AdminTef() {
  const { token } = useAuth();
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string>('');
  const [pendingTransactions, setPendingTransactions] = useState<PendingTransaction[]>([]);
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [selectedTransactionId, setSelectedTransactionId] = useState<string>('');
  const [adminPassword, setAdminPassword] = useState<string>('');

  // Fechar lote TEF
  const handleCloseBatch = async () => {
    if (!confirm('Deseja realmente fechar o lote TEF?')) return;

    try {
      setLoading(true);
      const response = await fetch('http://localhost:3000/payment/tef/close-batch', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
        },
      });

      const data = await response.json();
      
      if (response.ok && data.success) {
        setMessage(`✅ ${data.message}`);
      } else {
        setMessage(`❌ Erro ao fechar lote: ${data.message || 'Erro desconhecido'}`);
      }
    } catch (error) {
      setMessage('❌ Erro ao comunicar com o servidor');
      console.error(error);
    } finally {
      setLoading(false);
      setTimeout(() => setMessage(''), 5000);
    }
  };

  // Consultar transações pendentes
  const handleQueryPending = async () => {
    try {
      setLoading(true);
      const response = await fetch('http://localhost:3000/payment/tef/pending', {
        headers: {
          'Authorization': `Bearer ${token}`,
        },
      });

      const data = await response.json();

      if (response.ok) {
        setPendingTransactions(data.transactions || []);
        if (data.transactions.length === 0) {
          setMessage('✅ Nenhuma transação pendente');
          setTimeout(() => setMessage(''), 3000);
        }
      } else {
        setMessage('❌ Erro ao consultar transações pendentes');
      }
    } catch (error) {
      setMessage('❌ Erro ao comunicar com o servidor');
      console.error(error);
    } finally {
      setLoading(false);
    }
  };

  // Abrir modal de cancelamento administrativo
  const handleOpenCancelModal = (transactionId: string) => {
    setSelectedTransactionId(transactionId);
    setShowPasswordModal(true);
    setAdminPassword('');
  };

  // Cancelamento administrativo
  const handleAdminCancel = async () => {
    if (!adminPassword) {
      alert('Digite a senha gerencial');
      return;
    }

    try {
      setLoading(true);
      const response = await fetch('http://localhost:3000/payment/tef/admin-cancel', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
        },
        body: JSON.stringify({
          transactionId: selectedTransactionId,
          password: adminPassword,
        }),
      });

      const data = await response.json();

      if (response.ok && data.success) {
        setMessage(`✅ ${data.message}`);
        setShowPasswordModal(false);
        handleQueryPending(); // Atualizar lista
      } else {
        setMessage(`❌ ${data.message || 'Erro ao cancelar transação'}`);
      }
    } catch (error) {
      setMessage('❌ Erro ao comunicar com o servidor');
      console.error(error);
    } finally {
      setLoading(false);
      setTimeout(() => setMessage(''), 5000);
    }
  };

  // Reimpressão de comprovante
  const handleReprint = async (transactionId: string) => {
    try {
      setLoading(true);
      const response = await fetch('http://localhost:3000/payment/tef/reprint', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
        },
        body: JSON.stringify({ transactionId }),
      });

      const data = await response.json();

      if (response.ok && data.receipt) {
        // Abrir janela de impressão
        const printWindow = window.open('', '', 'width=300,height=600');
        if (printWindow) {
          printWindow.document.write('<pre>' + data.receipt + '</pre>');
          printWindow.document.close();
          printWindow.print();
        }
        setMessage('✅ Comprovante enviado para impressão');
      } else {
        setMessage('❌ Erro ao obter comprovante');
      }
    } catch (error) {
      setMessage('❌ Erro ao comunicar com o servidor');
      console.error(error);
    } finally {
      setLoading(false);
      setTimeout(() => setMessage(''), 3000);
    }
  };

  return (
    <div className="min-h-screen bg-gray-100">
      {/* Header */}
      <div className="bg-white shadow-md p-6 mb-6">
        <div className="flex items-center gap-3">
          <span className="text-3xl">🏦</span>
          <div>
            <h1 className="text-2xl font-bold text-gray-800">Administração TEF</h1>
            <p className="text-gray-600">Gerenciar terminal de pagamento</p>
          </div>
        </div>
      </div>

      <main className="p-6 max-w-5xl mx-auto">
        {/* Message Alert */}
        {message && (
          <div className={`alert ${message.startsWith('✅') ? 'alert-success' : 'alert-error'}`}>
            {message}
          </div>
        )}

        {/* Ações Principais */}
        <div className="bg-white rounded-lg shadow-lg p-6 mb-6">
          <h2 className="text-xl font-bold text-gray-800 mb-4">Operações Administrativas</h2>
          
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <button
              onClick={handleCloseBatch}
              disabled={loading}
              className="admin-button admin-button-primary"
            >
              <span className="text-2xl">📊</span>
              <div>
                <div className="font-bold">Fechar Lote TEF</div>
                <div className="text-sm opacity-80">Finalizar transações do dia</div>
              </div>
            </button>

            <button
              onClick={handleQueryPending}
              disabled={loading}
              className="admin-button admin-button-secondary"
            >
              <span className="text-2xl">🔍</span>
              <div>
                <div className="font-bold">Consultar Pendentes</div>
                <div className="text-sm opacity-80">Verificar transações em aberto</div>
              </div>
            </button>
          </div>
        </div>

        {/* Transações Pendentes */}
        {pendingTransactions.length > 0 && (
          <div className="bg-white rounded-lg shadow-lg p-6">
            <h2 className="text-xl font-bold text-gray-800 mb-4">
              Transações Pendentes ({pendingTransactions.length})
            </h2>

            <div className="overflow-x-auto">
              <table className="transaction-table">
                <thead>
                  <tr>
                    <th>ID da Transação</th>
                    <th>Status</th>
                    <th>Mensagem</th>
                    <th>Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {pendingTransactions.map((tx) => (
                    <tr key={tx.transactionId}>
                      <td className="font-mono text-sm">{tx.transactionId}</td>
                      <td>
                        <span className={`badge badge-${tx.status.toLowerCase()}`}>
                          {tx.status}
                        </span>
                      </td>
                      <td className="text-sm text-gray-600">{tx.message || '-'}</td>
                      <td>
                        <div className="action-buttons">
                          <button
                            onClick={() => handleOpenCancelModal(tx.transactionId)}
                            className="action-btn action-btn-cancel"
                            title="Cancelar"
                          >
                            ❌
                          </button>
                          <button
                            onClick={() => handleReprint(tx.transactionId)}
                            className="action-btn action-btn-print"
                            title="Reimprimir"
                          >
                            🖨️
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Informações */}
        <div className="bg-blue-50 border-2 border-blue-200 rounded-lg p-6 mt-6">
          <h3 className="font-bold text-blue-900 mb-2">ℹ️ Informações Importantes</h3>
          <ul className="text-blue-800 text-sm space-y-1">
            <li>• <strong>Fechar Lote:</strong> Execute ao final do expediente para enviar transações ao banco</li>
            <li>• <strong>Cancelamento Administrativo:</strong> Requer senha gerencial</li>
            <li>• <strong>Reimpressão:</strong> Disponível apenas para transações aprovadas</li>
            <li>• <strong>Pendentes:</strong> Transações que não foram concluídas no terminal</li>
          </ul>
        </div>
      </main>

      {/* Modal de Senha Gerencial */}
      {showPasswordModal && (
        <div className="modal-overlay">
          <div className="modal-content">
            <h3 className="modal-title">🔐 Cancelamento Administrativo</h3>
            <p className="modal-description">
              Digite a senha gerencial para confirmar o cancelamento
            </p>

            <input
              type="password"
              value={adminPassword}
              onChange={(e) => setAdminPassword(e.target.value)}
              placeholder="Senha gerencial"
              className="modal-input"
              autoFocus
            />

            <div className="modal-buttons">
              <button
                onClick={() => setShowPasswordModal(false)}
                className="modal-btn modal-btn-cancel"
              >
                Cancelar
              </button>
              <button
                onClick={handleAdminCancel}
                disabled={loading || !adminPassword}
                className="modal-btn modal-btn-confirm"
              >
                {loading ? 'Processando...' : 'Confirmar'}
              </button>
            </div>

            <p className="modal-hint">Senha padrão: 123456</p>
          </div>
        </div>
      )}
    </div>
  );
}
