import { useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { getBrandPrintProfile } from '../constants/brandPrint';

interface PendingTransaction {
  transactionId: string;
  status: string;
  message?: string;
}

const card = 'bg-white rounded-xl border border-gray-200 shadow-sm p-5';

type MessageType = 'success' | 'error' | null;

export function AdminTef() {
  const { token } = useAuth();
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string>('');
  const [messageType, setMessageType] = useState<MessageType>(null);
  const [pendingTransactions, setPendingTransactions] = useState<PendingTransaction[]>([]);
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [selectedTransactionId, setSelectedTransactionId] = useState<string>('');
  const [adminPassword, setAdminPassword] = useState<string>('');

  const showSuccess = (text: string, timeoutMs = 5000) => {
    setMessage(text);
    setMessageType('success');
    setTimeout(() => {
      setMessage('');
      setMessageType(null);
    }, timeoutMs);
  };

  const showError = (text: string, timeoutMs = 5000) => {
    setMessage(text);
    setMessageType('error');
    setTimeout(() => {
      setMessage('');
      setMessageType(null);
    }, timeoutMs);
  };

  const handleCloseBatch = async () => {
    if (!confirm('Deseja realmente fechar o lote TEF?')) return;

    try {
      setLoading(true);
      const response = await fetch('http://localhost:3000/payment/tef/close-batch', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({}),
      });

      const data = await response.json();
      if (response.ok && data.success) {
        showSuccess(data.message || 'Lote fechado com sucesso.');
      } else {
        showError(`Erro ao fechar lote: ${data.message || 'Erro desconhecido'}`);
      }
    } catch (error) {
      showError('Erro ao comunicar com o servidor.');
      console.error(error);
    } finally {
      setLoading(false);
    }
  };

  const handleQueryPending = async () => {
    try {
      setLoading(true);
      const response = await fetch('http://localhost:3000/payment/tef/pending', {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      const data = await response.json();

      if (response.ok) {
        const txs = data.transactions || [];
        setPendingTransactions(txs);
        if (txs.length === 0) {
          showSuccess('Nenhuma transação pendente.', 3000);
        }
      } else {
        showError('Erro ao consultar transações pendentes.');
      }
    } catch (error) {
      showError('Erro ao comunicar com o servidor.');
      console.error(error);
    } finally {
      setLoading(false);
    }
  };

  const handleOpenCancelModal = (transactionId: string) => {
    setSelectedTransactionId(transactionId);
    setShowPasswordModal(true);
    setAdminPassword('');
  };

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
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          transactionId: selectedTransactionId,
          password: adminPassword,
        }),
      });

      const data = await response.json();

      if (response.ok && data.success) {
        showSuccess(data.message || 'Transação cancelada com sucesso.');
        setShowPasswordModal(false);
        await handleQueryPending();
      } else {
        showError(data.message || 'Erro ao cancelar transação.');
      }
    } catch (error) {
      showError('Erro ao comunicar com o servidor.');
      console.error(error);
    } finally {
      setLoading(false);
    }
  };

  const handleReprint = async (transactionId: string) => {
    try {
      setLoading(true);
      const response = await fetch('http://localhost:3000/payment/tef/reprint', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ transactionId }),
      });

      const data = await response.json();

      if (response.ok && data.receipt) {
        const brand = getBrandPrintProfile();
        const printWindow = window.open('', '', 'width=300,height=600');
        if (printWindow) {
          printWindow.document.write(`
            <html>
              <head>
                <meta charset="utf-8" />
                <title>Comprovante TEF</title>
                <style>
                  @page { size: 80mm auto; margin: 0; }
                  html, body {
                    margin: 0;
                    padding: 0;
                    width: 80mm;
                    max-width: 80mm;
                    background: #fff;
                    color: #000;
                    font-family: "Courier New", monospace;
                    font-size: 14px;
                    font-weight: 800;
                    line-height: 1.3;
                    -webkit-print-color-adjust: exact;
                    print-color-adjust: exact;
                  }
                  .receipt-wrap {
                    box-sizing: border-box;
                    width: 80mm;
                    max-width: 80mm;
                    padding: 2mm;
                  }
                  .logo-wrap { text-align: center; margin-bottom: 6px; }
                  .logo { width: 30mm; height: auto; }
                  .title {
                    text-align: center;
                    font-size: 16px;
                    font-weight: 900;
                    margin: 0 0 6px 0;
                  }
                  .sep {
                    border-top: 2px dashed #000;
                    margin: 6px 0;
                  }
                  pre {
                    margin: 0;
                    white-space: pre-wrap;
                    word-break: break-word;
                    color: #000;
                    font-size: 14px;
                    font-weight: 800;
                  }
                </style>
              </head>
              <body>
                <div class="receipt-wrap">
                  <div class="logo-wrap"><img class="logo" src="${String(brand.logoUrl || '/branding/logo-aquaticket.png')}" alt="Logo ${String(brand.displayName || 'AquaTicket')}" /></div>
                  <div class="title">COMPROVANTE TEF</div>
                  <div class="sep"></div>
                  <pre>${String((brand.displayName || 'AquaTicket').toUpperCase())}\nCNPJ: ${String(brand.cnpj || '-')}\n${String(brand.addressLine || '')}\n${String(brand.cityLine || '')}\n</pre>
                  <div class="sep"></div>
                  <pre>${String(data.receipt)}</pre>
                </div>
              </body>
            </html>
          `);
          printWindow.document.close();
          printWindow.print();
        }
        showSuccess('Comprovante enviado para impressão.', 3000);
      } else {
        showError('Erro ao obter comprovante.');
      }
    } catch (error) {
      showError('Erro ao comunicar com o servidor.');
      console.error(error);
    } finally {
      setLoading(false);
    }
  };

  const badgeClass = (status: string) => {
    const normalized = status.toLowerCase();
    if (normalized.includes('aprov')) return 'bg-emerald-100 text-emerald-800 border border-emerald-200';
    if (normalized.includes('pend') || normalized.includes('proc')) return 'bg-amber-100 text-amber-800 border border-amber-200';
    if (normalized.includes('err') || normalized.includes('recus')) return 'bg-rose-100 text-rose-800 border border-rose-200';
    return 'bg-slate-100 text-slate-800 border border-slate-200';
  };

  const badgeLabel = (status: string) => {
    const normalized = status.toLowerCase();
    if (normalized.includes('aprov')) return 'Aprovada';
    if (normalized.includes('pend')) return 'Pendente';
    if (normalized.includes('proc')) return 'Em processamento';
    if (normalized.includes('err')) return 'Erro';
    if (normalized.includes('recus')) return 'Recusada';
    if (normalized.includes('cancel')) return 'Cancelada';
    return status;
  };

  return (
    <div className="min-h-screen bg-slate-50 p-4 md:p-6 space-y-4">
      <header className={card}>
        <h1 className="text-2xl font-bold text-slate-900">Administração TEF</h1>
        <p className="text-sm text-slate-600">Operações administrativas e suporte de transações do terminal.</p>
      </header>

      <main className="max-w-6xl mx-auto space-y-4">
        {message && (
          <div
            className={`rounded-lg border px-4 py-3 text-sm font-semibold ${
              messageType === 'success'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-rose-200 bg-rose-50 text-rose-800'
            }`}
          >
            {message}
          </div>
        )}

        <section className={card}>
          <h2 className="text-lg font-semibold text-slate-900 mb-3">Operações administrativas</h2>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <button
              onClick={handleCloseBatch}
              disabled={loading}
              className="rounded-lg border border-blue-200 bg-blue-50 px-4 py-4 text-left hover:bg-blue-100 disabled:opacity-60"
            >
              <p className="font-semibold text-blue-900">Fechar lote TEF</p>
              <p className="text-sm text-blue-700 mt-1">Finaliza as transações e envia para conciliação.</p>
            </button>

            <button
              onClick={handleQueryPending}
              disabled={loading}
              className="rounded-lg border border-violet-200 bg-violet-50 px-4 py-4 text-left hover:bg-violet-100 disabled:opacity-60"
            >
              <p className="font-semibold text-violet-900">Consultar pendentes</p>
              <p className="text-sm text-violet-700 mt-1">Lista transações em aberto no terminal.</p>
            </button>
          </div>
        </section>

        {pendingTransactions.length > 0 && (
          <section className={card}>
            <h2 className="text-lg font-semibold text-slate-900 mb-3">
              Transações pendentes ({pendingTransactions.length})
            </h2>

            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="min-w-full text-sm">
                <thead className="bg-slate-100">
                  <tr>
                    <th className="px-3 py-2 text-left font-semibold text-slate-700">ID da transação</th>
                    <th className="px-3 py-2 text-left font-semibold text-slate-700">Status</th>
                    <th className="px-3 py-2 text-left font-semibold text-slate-700">Mensagem</th>
                    <th className="px-3 py-2 text-left font-semibold text-slate-700">Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {pendingTransactions.map((tx) => (
                    <tr key={tx.transactionId} className="border-t border-slate-200 hover:bg-slate-50">
                      <td className="px-3 py-2 font-mono text-xs text-slate-800">{tx.transactionId}</td>
                      <td className="px-3 py-2">
                        <span className={`px-2 py-1 rounded-md text-xs font-semibold ${badgeClass(tx.status)}`}>
                          {badgeLabel(tx.status)}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-slate-600">{tx.message || '-'}</td>
                      <td className="px-3 py-2">
                        <div className="flex gap-2">
                          <button
                            onClick={() => handleOpenCancelModal(tx.transactionId)}
                            className="rounded-md border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                            title="Cancelar"
                          >
                            Cancelar
                          </button>
                          <button
                            onClick={() => handleReprint(tx.transactionId)}
                            className="rounded-md border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100"
                            title="Reimprimir"
                          >
                            Reimprimir
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        <section className="rounded-xl border border-blue-200 bg-blue-50 p-5">
          <h3 className="font-semibold text-blue-900 mb-2">Informações importantes</h3>
          <ul className="list-disc pl-5 text-sm text-blue-800 space-y-1">
            <li><strong>Fechar lote:</strong> execute no fim do expediente para consolidação.</li>
            <li><strong>Cancelamento administrativo:</strong> requer senha gerencial.</li>
            <li><strong>Reimpressão:</strong> use para transações aprovadas com perda de comprovante.</li>
            <li><strong>Pendentes:</strong> indicam transações não concluídas no terminal.</li>
          </ul>
        </section>
      </main>

      {showPasswordModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white shadow-2xl p-5">
            <h3 className="text-xl font-bold text-slate-900">Cancelamento administrativo</h3>
            <p className="text-sm text-slate-600 mt-1">
              Informe a senha gerencial para cancelar a transação selecionada.
            </p>

            <input
              type="password"
              value={adminPassword}
              onChange={(e) => setAdminPassword(e.target.value)}
              placeholder="Senha gerencial"
              className="mt-4 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500"
              autoFocus
            />

            <div className="mt-4 flex gap-3">
              <button
                onClick={() => setShowPasswordModal(false)}
                className="flex-1 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancelar
              </button>
              <button
                onClick={handleAdminCancel}
                disabled={loading || !adminPassword}
                className="flex-1 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
              >
                {loading ? 'Processando...' : 'Confirmar'}
              </button>
            </div>

            <p className="mt-3 text-xs text-slate-500">Senha padrão: 123456</p>
          </div>
        </div>
      )}
    </div>
  );
}
