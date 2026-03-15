import { useEffect, useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { getPaymentMethodLabel } from '../../utils/paymentMethod';

interface PinpadStatus {
  isConnected: boolean;
  isReading: boolean;
  lastError?: string;
}

interface PendingTransaction {
  transactionId: string;
  status: string;
  authorizationCode?: string;
  message?: string;
}

interface SettlementBatch {
  batchId: string;
  count: number;
  grossAmount: number;
  matchedCount: number;
  divergentCount: number;
}

interface SettlementRow {
  dbTransactionId: string;
  orderId: string;
  method: string;
  amount: number;
  dbStatus: string;
  createdAt: string;
  paymentTransactionId: string | null;
  batchId: string;
  nsu: string | null;
  authorizationCode: string | null;
  providerTransactionId: string | null;
  lifecycleState: string | null;
  providerStatus: string | null;
  capturedAt: string | null;
  reconciliationStatus: string;
}

interface SettlementTotals {
  count: number;
  grossAmount: number;
  matchedCount: number;
  divergentCount: number;
  pendingCount: number;
  missingReferenceCount: number;
}

interface SettlementResponse {
  period: { start: string; end: string };
  totals: SettlementTotals;
  byBatch: SettlementBatch[];
  rows: SettlementRow[];
}

type Notice = { type: 'success' | 'error'; text: string } | null;
type PagamentosTab = 'monitoramento' | 'tefAdmin' | 'conciliacao' | 'metodos';

interface PaymentChannelSettings {
  pdvPaymentMethodsEnabled: string[];
  sitePaymentMethodsEnabled: string[];
  pdvPrintMode: 'BOTH' | 'TICKETS_ONLY' | 'RECEIPT_ONLY';
  pdvReceiptCopies: number;
  pdvPixReceiptCopies: number;
  pdvTefReceiptCopies: number;
  pdvAllowSingleElectronicCopy: boolean;
  pdvTicketCopies: number;
  pdvReceiptFontSize: 'NORMAL' | 'LARGE' | 'XLARGE';
  pdvTefReceiptCompact: boolean;
  pdvTicketSeparateJobs: boolean;
}

const paymentMethodOptions = [
  { value: 'PIX', label: 'PIX' },
  { value: 'DINHEIRO', label: 'Dinheiro' },
  { value: 'CREDITO', label: 'Crédito' },
  { value: 'DEBITO', label: 'Débito' },
] as const;

const defaultChannelSettings: PaymentChannelSettings = {
  pdvPaymentMethodsEnabled: ['PIX', 'DINHEIRO', 'CREDITO', 'DEBITO'],
  sitePaymentMethodsEnabled: ['PIX', 'CREDITO', 'DEBITO'],
  pdvPrintMode: 'BOTH',
  pdvReceiptCopies: 1,
  pdvPixReceiptCopies: 2,
  pdvTefReceiptCopies: 2,
  pdvAllowSingleElectronicCopy: false,
  pdvTicketCopies: 1,
  pdvReceiptFontSize: 'LARGE',
  pdvTefReceiptCompact: true,
  pdvTicketSeparateJobs: true,
};

const card =
  'bg-white rounded-xl shadow-md border border-gray-100 p-4 md:p-6 space-y-5';
const input =
  'w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 outline-none';
const label = 'block text-sm font-medium text-gray-700 mb-1';

export function Pagamentos() {
  const { token } = useAuth();
  const [loadingStatus, setLoadingStatus] = useState(false);
  const [loadingPending, setLoadingPending] = useState(false);
  const [pinpadStatus, setPinpadStatus] = useState<PinpadStatus | null>(null);
  const [pending, setPending] = useState<PendingTransaction[]>([]);
  const [hasPendingLoaded, setHasPendingLoaded] = useState(false);
  const [txId, setTxId] = useState('');
  const [managerPass, setManagerPass] = useState('');
  const [processing, setProcessing] = useState(false);
  const [activeTab, setActiveTab] = useState<PagamentosTab>('monitoramento');
  const [notice, setNotice] = useState<Notice>(null);
  const [methodsLoading, setMethodsLoading] = useState(false);
  const [methodsSaving, setMethodsSaving] = useState(false);
  const [channelSettings, setChannelSettings] = useState<PaymentChannelSettings>(defaultChannelSettings);

  const [reconciliationLoading, setReconciliationLoading] = useState(false);
  const [reconciliationData, setReconciliationData] = useState<SettlementResponse | null>(null);
  const [reconciliationFilters, setReconciliationFilters] = useState({
    startDate: new Date().toISOString().slice(0, 10),
    endDate: new Date().toISOString().slice(0, 10),
    method: '',
    status: '',
    limit: '300',
  });

  const api = 'http://localhost:3000';
  const getErrorMessage = (error: unknown) =>
    error instanceof Error ? error.message : 'Erro inesperado';

  const notify = (type: 'success' | 'error', text: string) => {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 4000);
  };

  const headers: Record<string, string> | null = token
    ? { Authorization: `Bearer ${token}` }
    : null;

  const normalizeMethod = (value: string): string => {
    const upper = String(value || '').trim().toUpperCase();
    if (upper === 'CREDIT') return 'CREDITO';
    if (upper === 'DEBIT') return 'DEBITO';
    if (upper === 'CASH') return 'DINHEIRO';
    return upper;
  };

  const loadPaymentChannelSettings = async () => {
    if (!token) return;
    setMethodsLoading(true);
    try {
      const res = await fetch(`${api}/api/settings/operational`, { headers: headers ?? undefined });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Falha ao carregar métodos por canal');
      setChannelSettings({
        pdvPaymentMethodsEnabled: Array.isArray(data?.pdvPaymentMethodsEnabled)
          ? data.pdvPaymentMethodsEnabled.map(normalizeMethod)
          : defaultChannelSettings.pdvPaymentMethodsEnabled,
        sitePaymentMethodsEnabled: Array.isArray(data?.sitePaymentMethodsEnabled)
          ? data.sitePaymentMethodsEnabled.map(normalizeMethod)
          : defaultChannelSettings.sitePaymentMethodsEnabled,
        pdvPrintMode:
          data?.pdvPrintMode === 'TICKETS_ONLY' || data?.pdvPrintMode === 'RECEIPT_ONLY'
            ? data.pdvPrintMode
            : 'BOTH',
        pdvReceiptCopies: Number.isFinite(Number(data?.pdvReceiptCopies))
          ? Math.min(5, Math.max(1, Math.floor(Number(data?.pdvReceiptCopies))))
          : 1,
        pdvPixReceiptCopies: Number.isFinite(Number(data?.pdvPixReceiptCopies))
          ? Math.min(5, Math.max(1, Math.floor(Number(data?.pdvPixReceiptCopies))))
          : 2,
        pdvTefReceiptCopies: Number.isFinite(Number(data?.pdvTefReceiptCopies))
          ? Math.min(5, Math.max(1, Math.floor(Number(data?.pdvTefReceiptCopies))))
          : 2,
        pdvAllowSingleElectronicCopy: Boolean(data?.pdvAllowSingleElectronicCopy),
        pdvTicketCopies: Number.isFinite(Number(data?.pdvTicketCopies))
          ? Math.min(5, Math.max(1, Math.floor(Number(data?.pdvTicketCopies))))
          : 1,
        pdvReceiptFontSize:
          data?.pdvReceiptFontSize === 'NORMAL' || data?.pdvReceiptFontSize === 'XLARGE'
            ? data.pdvReceiptFontSize
            : 'LARGE',
        pdvTefReceiptCompact: data?.pdvTefReceiptCompact !== false,
        pdvTicketSeparateJobs: data?.pdvTicketSeparateJobs !== false,
      });
    } catch (error: unknown) {
      notify('error', `Erro ao carregar métodos de pagamento: ${getErrorMessage(error)}`);
    } finally {
      setMethodsLoading(false);
    }
  };

  const toggleMethod = (channel: 'pdvPaymentMethodsEnabled' | 'sitePaymentMethodsEnabled', method: string) => {
    setChannelSettings((prev) => {
      const current = prev[channel] || [];
      const has = current.includes(method);
      return {
        ...prev,
        [channel]: has ? current.filter((entry) => entry !== method) : [...current, method],
      };
    });
  };

  const savePaymentChannelSettings = async () => {
    if (!token) return;
    if (channelSettings.pdvPaymentMethodsEnabled.length === 0) {
      notify('error', 'Selecione pelo menos um metodo para o PDV.');
      return;
    }
    if (channelSettings.sitePaymentMethodsEnabled.length === 0) {
      notify('error', 'Selecione pelo menos um metodo para o site publico.');
      return;
    }

    setMethodsSaving(true);
    try {
      const res = await fetch(`${api}/api/settings/operational`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(headers ?? {}),
        },
        body: JSON.stringify({
          pdvPaymentMethodsEnabled: channelSettings.pdvPaymentMethodsEnabled,
          sitePaymentMethodsEnabled: channelSettings.sitePaymentMethodsEnabled,
          pdvPrintMode: channelSettings.pdvPrintMode,
          pdvReceiptCopies: channelSettings.pdvReceiptCopies,
          pdvPixReceiptCopies: channelSettings.pdvPixReceiptCopies,
          pdvTefReceiptCopies: channelSettings.pdvTefReceiptCopies,
          pdvAllowSingleElectronicCopy: channelSettings.pdvAllowSingleElectronicCopy,
          pdvTicketCopies: channelSettings.pdvTicketCopies,
          pdvReceiptFontSize: channelSettings.pdvReceiptFontSize,
          pdvTefReceiptCompact: channelSettings.pdvTefReceiptCompact,
          pdvTicketSeparateJobs: channelSettings.pdvTicketSeparateJobs,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || 'Falha ao salvar métodos por canal');
      notify('success', 'Metodos de pagamento por canal salvos.');
      await loadPaymentChannelSettings();
    } catch (error: unknown) {
      notify('error', `Erro ao salvar métodos de pagamento: ${getErrorMessage(error)}`);
    } finally {
      setMethodsSaving(false);
    }
  };

  const applyMethodPreset = (preset: 'pix_only' | 'pix_cards' | 'recommended' | 'high_season') => {
    if (preset === 'pix_only') {
      setChannelSettings({
        pdvPaymentMethodsEnabled: ['PIX'],
        sitePaymentMethodsEnabled: ['PIX'],
        pdvPrintMode: 'BOTH',
        pdvReceiptCopies: 1,
        pdvPixReceiptCopies: 2,
        pdvTefReceiptCopies: 2,
        pdvAllowSingleElectronicCopy: false,
        pdvTicketCopies: 1,
        pdvReceiptFontSize: 'LARGE',
        pdvTefReceiptCompact: true,
        pdvTicketSeparateJobs: true,
      });
      return;
    }

    if (preset === 'pix_cards') {
      setChannelSettings({
        pdvPaymentMethodsEnabled: ['PIX', 'CREDITO', 'DEBITO'],
        sitePaymentMethodsEnabled: ['PIX', 'CREDITO', 'DEBITO'],
        pdvPrintMode: 'BOTH',
        pdvReceiptCopies: 1,
        pdvPixReceiptCopies: 2,
        pdvTefReceiptCopies: 2,
        pdvAllowSingleElectronicCopy: false,
        pdvTicketCopies: 1,
        pdvReceiptFontSize: 'LARGE',
        pdvTefReceiptCompact: true,
        pdvTicketSeparateJobs: true,
      });
      return;
    }

    if (preset === 'high_season') {
      setChannelSettings({
        pdvPaymentMethodsEnabled: ['PIX', 'DINHEIRO', 'CREDITO', 'DEBITO'],
        sitePaymentMethodsEnabled: ['PIX', 'CREDITO', 'DEBITO'],
        pdvPrintMode: 'BOTH',
        pdvReceiptCopies: 1,
        pdvPixReceiptCopies: 2,
        pdvTefReceiptCopies: 2,
        pdvAllowSingleElectronicCopy: false,
        pdvTicketCopies: 1,
        pdvReceiptFontSize: 'LARGE',
        pdvTefReceiptCompact: true,
        pdvTicketSeparateJobs: true,
      });
      return;
    }

    setChannelSettings(defaultChannelSettings);
  };

  useEffect(() => {
    if (!token) return;
    void loadPaymentChannelSettings();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  const checkPinpad = async () => {
    if (!token) {
      notify('error', 'Sessão expirada. Faça login novamente.');
      return;
    }
    setLoadingStatus(true);
    try {
      const res = await fetch(`${api}/hardware/pinpad/status`, { headers: headers ?? undefined });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Falha ao consultar pinpad');
      setPinpadStatus(data);
      notify('success', 'Status do pinpad atualizado.');
    } catch (error: unknown) {
      notify('error', `Erro no status do pinpad: ${getErrorMessage(error)}`);
    } finally {
      setLoadingStatus(false);
    }
  };

  const fetchPending = async () => {
    if (!token) {
      notify('error', 'Sessão expirada. Faça login novamente.');
      return;
    }
    setLoadingPending(true);
    try {
      const res = await fetch(`${api}/payment/tef/pending`, { headers: headers ?? undefined });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Falha ao consultar pendentes');
      setPending(data.transactions || []);
      setHasPendingLoaded(true);
      notify('success', 'Consulta de pendências concluída.');
    } catch (error: unknown) {
      notify('error', `Erro ao buscar pendentes: ${getErrorMessage(error)}`);
    } finally {
      setLoadingPending(false);
    }
  };

  const postAction = async (url: string, body: Record<string, unknown>) => {
    if (!token) {
      notify('error', 'Sessão expirada. Faça login novamente.');
      return null;
    }
    if (!txId.trim() && url !== '/payment/tef/close-batch') {
      notify('error', 'Informe um Transaction ID válido.');
      return null;
    }
    setProcessing(true);
    try {
      const res = await fetch(`${api}${url}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(headers ?? {}),
        },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Falha na operacao');
      notify('success', data.message || 'Operação executada com sucesso.');
      return data;
    } catch (error: unknown) {
      notify('error', `Erro: ${getErrorMessage(error)}`);
      return null;
    } finally {
      setProcessing(false);
    }
  };

  const closeBatch = async () => {
    if (!token) {
      notify('error', 'Sessão expirada. Faça login novamente.');
      return;
    }
    setProcessing(true);
    try {
      const res = await fetch(`${api}/payment/tef/close-batch`, {
        method: 'POST',
        headers: headers ?? undefined,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Falha ao fechar lote');
      notify('success', data.message || 'Lote fechado com sucesso.');
    } catch (error: unknown) {
      notify('error', `Erro ao fechar lote: ${getErrorMessage(error)}`);
    } finally {
      setProcessing(false);
    }
  };

  const fetchReconciliation = async () => {
    if (!token) {
      notify('error', 'Sessão expirada. Faça login novamente.');
      return;
    }

    setReconciliationLoading(true);
    try {
      const params = new URLSearchParams();
      if (reconciliationFilters.startDate) params.set('startDate', reconciliationFilters.startDate);
      if (reconciliationFilters.endDate) params.set('endDate', reconciliationFilters.endDate);
      if (reconciliationFilters.method) params.set('method', reconciliationFilters.method);
      if (reconciliationFilters.status) params.set('status', reconciliationFilters.status);
      if (reconciliationFilters.limit) params.set('limit', reconciliationFilters.limit);

      const res = await fetch(`${api}/payment/reconciliation/settlement?${params.toString()}`, {
        headers: headers ?? undefined,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Falha ao consultar conciliacao');

      setReconciliationData(data);
      notify('success', 'Concilia\u00e7\u00e3o carregada com sucesso.');
    } catch (error: unknown) {
      notify('error', `Erro ao carregar conciliacao: ${getErrorMessage(error)}`);
    } finally {
      setReconciliationLoading(false);
    }
  };

  const exportReconciliationXlsx = async () => {
    if (!token) {
      notify('error', 'Sessão expirada. Faça login novamente.');
      return;
    }
    if (!reconciliationData?.rows?.length) {
      notify('error', 'Consulte a conciliação antes de exportar.');
      return;
    }

    setReconciliationLoading(true);
    try {
      const rows = reconciliationData.rows.map((row) => ({
        pedido: row.orderId,
        metodo: getPaymentMethodLabel(row.method),
        valor: row.amount,
        statusDB: row.dbStatus,
        dataCriacao: row.createdAt,
        conciliacao: row.reconciliationStatus,
        lote: row.batchId,
        nsu: row.nsu || '',
        autorizacao: row.authorizationCode || '',
        statusProvedor: row.providerStatus || '',
      }));

      const res = await fetch(`${api}/relatorios/catalogo/xlsx-custom`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(headers ?? {}),
        },
        body: JSON.stringify({
          reportTitle: 'Concilia\u00e7\u00e3o de Pagamentos',
          data: rows,
        }),
      });

      if (!res.ok) {
        const txt = await res.text();
        throw new Error(txt || 'Falha ao exportar XLSX');
      }

      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `conciliacao_pagamentos_${new Date().toISOString().slice(0, 10)}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      notify('success', 'XLSX de conciliacao exportado.');
    } catch (error: unknown) {
      notify('error', `Erro ao exportar XLSX: ${getErrorMessage(error)}`);
    } finally {
      setReconciliationLoading(false);
    }
  };

  return (
    <div className="p-3 sm:p-4 md:p-6 space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-800">Configurações de Pagamentos</h1>
        <p className="text-sm text-gray-500 mt-1">
          Painel administrativo de TEF, pinpad e transações operacionais.
        </p>
      </div>

      {notice && (
        <div
          className={`rounded-lg px-4 py-3 text-sm font-medium ${
            notice.type === 'success'
              ? 'bg-green-50 text-green-800 border border-green-200'
              : 'bg-red-50 text-red-800 border border-red-200'
          }`}
        >
          {notice.text}
        </div>
      )}

      <section className={card}>
        <div className="overflow-x-auto pb-1">
          <div className="flex w-max min-w-full gap-2">
          {[
            { id: 'monitoramento', label: 'Monitoramento PinPad' },
            { id: 'tefAdmin', label: 'A\u00e7\u00f5es TEF' },
            { id: 'conciliacao', label: 'Concilia\u00e7\u00e3o' },
            { id: 'metodos', label: 'Esp\u00e9cies por Canal' },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as PagamentosTab)}
              className={`px-4 py-2 rounded-lg text-sm font-semibold border ${
                activeTab === tab.id
                  ? 'bg-slate-800 text-white border-slate-800'
                  : 'bg-white text-gray-700 border-gray-300 hover:bg-gray-50'
              }`}
            >
              {tab.label}
            </button>
          ))}
          </div>
        </div>
      </section>

      {activeTab === 'monitoramento' && (
      <section className={card}>
        <h2 className="text-lg font-semibold text-gray-800">Estado atual do ambiente</h2>
        <p className="text-sm text-gray-600">
          O modo TEF/PIX (mock ou real) e credenciais são definidos por variáveis de ambiente do backend (`.env`).
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <button onClick={checkPinpad} disabled={loadingStatus} className="bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700 disabled:opacity-60 text-sm font-semibold w-full">
            {loadingStatus ? 'Consultando...' : 'Status do PinPad'}
          </button>
          <button onClick={fetchPending} disabled={loadingPending} className="bg-indigo-600 text-white px-4 py-2 rounded-lg hover:bg-indigo-700 disabled:opacity-60 text-sm font-semibold w-full">
            {loadingPending ? 'Consultando...' : 'Transações pendentes'}
          </button>
        </div>

        {pinpadStatus && (
          <div className="border border-gray-200 rounded-lg p-4 text-sm bg-gray-50">
            <p>Conectado: <strong>{pinpadStatus.isConnected ? 'SIM' : 'NÃO'}</strong></p>
            <p>Lendo cartão: <strong>{pinpadStatus.isReading ? 'SIM' : 'NÃO'}</strong></p>
            {pinpadStatus.lastError && <p>Último erro: <strong>{pinpadStatus.lastError}</strong></p>}
          </div>
        )}

        {pending.length > 0 && (
          <div className="border border-gray-200 rounded-lg p-4">
            <p className="font-semibold mb-2">Pendentes:</p>
            <div className="space-y-2">
              {pending.map((p) => (
                <div key={p.transactionId} className="border border-gray-200 rounded-lg p-3 text-sm">
                  <p><strong>ID:</strong> {p.transactionId}</p>
                  <p><strong>Status:</strong> {p.status}</p>
                  {p.authorizationCode && <p><strong>Autorização:</strong> {p.authorizationCode}</p>}
                  {p.message && <p><strong>Mensagem:</strong> {p.message}</p>}
                </div>
              ))}
            </div>
          </div>
        )}

        {hasPendingLoaded && pending.length === 0 && (
          <div className="rounded-lg border border-gray-200 bg-gray-50 px-4 py-3 text-sm text-gray-600">
            Nenhuma transação pendente no momento.
          </div>
        )}
      </section>
      )}

      {activeTab === 'tefAdmin' && (
      <section className={card}>
        <h2 className="text-lg font-semibold text-gray-800">Ações administrativas TEF</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className={label}>Transaction ID</label>
            <input
              className={input}
              placeholder="ID da transação"
              value={txId}
              onChange={(e) => setTxId(e.target.value)}
            />
          </div>
          <div>
            <label className={label}>Senha gerencial</label>
            <input
              className={input}
              placeholder="Obrigatoria para cancelamento admin"
              type="password"
              value={managerPass}
              onChange={(e) => setManagerPass(e.target.value)}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-2">
          <button disabled={!txId.trim() || processing} onClick={() => postAction('/payment/tef/approve', { transactionId: txId.trim() })} className="bg-green-600 text-white px-4 py-2 rounded-lg hover:bg-green-700 disabled:opacity-60 text-sm font-semibold">
            Aprovar
          </button>
          <button disabled={!txId.trim() || processing} onClick={() => postAction('/payment/tef/decline', { transactionId: txId.trim() })} className="bg-yellow-600 text-white px-4 py-2 rounded-lg hover:bg-yellow-700 disabled:opacity-60 text-sm font-semibold">
            Recusar
          </button>
          <button disabled={!txId.trim() || processing} onClick={() => postAction('/payment/tef/reprint', { transactionId: txId.trim() })} className="bg-indigo-600 text-white px-4 py-2 rounded-lg hover:bg-indigo-700 disabled:opacity-60 text-sm font-semibold">
            Reimprimir
          </button>
          <button disabled={!txId.trim() || !managerPass.trim() || processing} onClick={() => postAction('/payment/tef/admin-cancel', { transactionId: txId.trim(), password: managerPass.trim() })} className="bg-red-600 text-white px-4 py-2 rounded-lg hover:bg-red-700 disabled:opacity-60 text-sm font-semibold">
            Cancelamento admin
          </button>
          <button disabled={processing} onClick={closeBatch} className="bg-gray-700 text-white px-4 py-2 rounded-lg hover:bg-gray-800 disabled:opacity-60 text-sm font-semibold">
            Fechar lote
          </button>
        </div>

        <div className="rounded-lg bg-blue-50 border border-blue-200 px-4 py-3 text-sm text-blue-800">
          Boas práticas: valide pendências antes de fechar lote e mantenha senha gerencial restrita à supervisão.
        </div>
      </section>
      )}

      {activeTab === 'conciliacao' && (
      <section className={card}>
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <h2 className="text-lg font-semibold text-gray-800">{'Concilia\u00e7\u00e3o financeira'}</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 w-full md:w-auto">
            <button
              onClick={fetchReconciliation}
              disabled={reconciliationLoading}
              className="bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700 disabled:opacity-60 text-sm font-semibold w-full"
            >
              {reconciliationLoading ? 'Carregando...' : 'Consultar'}
            </button>
            <button
              onClick={exportReconciliationXlsx}
              disabled={reconciliationLoading}
              className="bg-emerald-600 text-white px-4 py-2 rounded-lg hover:bg-emerald-700 disabled:opacity-60 text-sm font-semibold w-full"
            >
              Exportar XLSX
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
          <div>
            <label className={label}>Data inicial</label>
            <input
              className={input}
              type="date"
              value={reconciliationFilters.startDate}
              onChange={(e) =>
                setReconciliationFilters({ ...reconciliationFilters, startDate: e.target.value })
              }
            />
          </div>
          <div>
            <label className={label}>Data final</label>
            <input
              className={input}
              type="date"
              value={reconciliationFilters.endDate}
              onChange={(e) =>
                setReconciliationFilters({ ...reconciliationFilters, endDate: e.target.value })
              }
            />
          </div>
          <div>
            <label className={label}>Método</label>
            <select
              className={input}
              value={reconciliationFilters.method}
              onChange={(e) =>
                setReconciliationFilters({ ...reconciliationFilters, method: e.target.value })
              }
            >
              <option value="">Todos</option>
              <option value="PIX">PIX</option>
              <option value="CREDITO">CRÉDITO</option>
              <option value="DEBITO">DÉBITO</option>
              <option value="DINHEIRO">Dinheiro</option>
            </select>
          </div>
          <div>
            <label className={label}>Status DB</label>
            <input
              className={input}
              placeholder="APPROVED"
              value={reconciliationFilters.status}
              onChange={(e) =>
                setReconciliationFilters({ ...reconciliationFilters, status: e.target.value.toUpperCase() })
              }
            />
          </div>
          <div>
            <label className={label}>Limite</label>
            <input
              className={input}
              type="number"
              min={1}
              max={2000}
              value={reconciliationFilters.limit}
              onChange={(e) =>
                setReconciliationFilters({ ...reconciliationFilters, limit: e.target.value })
              }
            />
          </div>
        </div>

        {reconciliationData && (
          <>
            <div className="grid grid-cols-2 md:grid-cols-6 gap-3 text-sm">
              <div className="rounded-lg border border-gray-200 p-3 bg-gray-50">
                <p className="text-gray-500">Transacoes</p>
                <p className="font-bold text-gray-800">{reconciliationData.totals.count}</p>
              </div>
              <div className="rounded-lg border border-gray-200 p-3 bg-gray-50">
                <p className="text-gray-500">Bruto</p>
                <p className="font-bold text-gray-800">R$ {reconciliationData.totals.grossAmount.toFixed(2)}</p>
              </div>
              <div className="rounded-lg border border-green-200 p-3 bg-green-50">
                <p className="text-green-700">Capturadas</p>
                <p className="font-bold text-green-800">{reconciliationData.totals.matchedCount}</p>
              </div>
              <div className="rounded-lg border border-red-200 p-3 bg-red-50">
                <p className="text-red-700">Divergentes</p>
                <p className="font-bold text-red-800">{reconciliationData.totals.divergentCount}</p>
              </div>
              <div className="rounded-lg border border-yellow-200 p-3 bg-yellow-50">
                <p className="text-yellow-700">Pendentes</p>
                <p className="font-bold text-yellow-800">{reconciliationData.totals.pendingCount}</p>
              </div>
              <div className="rounded-lg border border-orange-200 p-3 bg-orange-50">
                <p className="text-orange-700">Sem referencia</p>
                <p className="font-bold text-orange-800">{reconciliationData.totals.missingReferenceCount}</p>
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-sm font-semibold text-gray-700">Consolidado por lote</p>
              <div className="overflow-x-auto">
                <table className="min-w-full text-xs border border-gray-200 rounded-lg overflow-hidden">
                  <thead className="bg-gray-100 text-gray-700">
                    <tr>
                      <th className="px-3 py-2 text-left">Lote</th>
                      <th className="px-3 py-2 text-right">Qtd</th>
                      <th className="px-3 py-2 text-right">Bruto</th>
                      <th className="px-3 py-2 text-right">Capturadas</th>
                      <th className="px-3 py-2 text-right">Divergentes</th>
                    </tr>
                  </thead>
                  <tbody>
                    {reconciliationData.byBatch.map((batch) => (
                      <tr key={batch.batchId} className="border-t border-gray-200">
                        <td className="px-3 py-2 font-mono">{batch.batchId}</td>
                        <td className="px-3 py-2 text-right">{batch.count}</td>
                        <td className="px-3 py-2 text-right">R$ {batch.grossAmount.toFixed(2)}</td>
                        <td className="px-3 py-2 text-right text-green-700 font-semibold">{batch.matchedCount}</td>
                        <td className="px-3 py-2 text-right text-red-700 font-semibold">{batch.divergentCount}</td>
                      </tr>
                    ))}
                    {reconciliationData.byBatch.length === 0 && (
                      <tr>
                        <td colSpan={5} className="px-3 py-4 text-center text-gray-500">Sem dados de lote no periodo.</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-sm font-semibold text-gray-700">Transacoes conciliadas</p>
              <div className="overflow-x-auto">
                <table className="min-w-full text-xs border border-gray-200 rounded-lg overflow-hidden">
                  <thead className="bg-gray-100 text-gray-700">
                    <tr>
                      <th className="px-3 py-2 text-left">Pedido</th>
                      <th className="px-3 py-2 text-left">Método</th>
                      <th className="px-3 py-2 text-right">Valor</th>
                        <th className="px-3 py-2 text-left">NSU/Autorização</th>
                      <th className="px-3 py-2 text-left">Lote</th>
                      <th className="px-3 py-2 text-left">Orquestrador</th>
                    </tr>
                  </thead>
                  <tbody>
                    {reconciliationData.rows.map((row) => (
                      <tr key={row.dbTransactionId} className="border-t border-gray-200">
                        <td className="px-3 py-2 font-mono">{row.orderId.slice(0, 10)}...</td>
                        <td className="px-3 py-2">{getPaymentMethodLabel(row.method)}</td>
                        <td className="px-3 py-2 text-right">R$ {row.amount.toFixed(2)}</td>
                        <td className="px-3 py-2 font-mono">{row.authorizationCode || row.nsu || '-'}</td>
                        <td className="px-3 py-2 font-mono">{row.batchId}</td>
                        <td className="px-3 py-2">
                          <span className={`px-2 py-1 rounded text-[11px] font-semibold ${
                            row.reconciliationStatus === 'MATCHED_CAPTURED'
                              ? 'bg-green-100 text-green-800'
                              : row.reconciliationStatus === 'DIVERGENT_FAILED'
                              ? 'bg-red-100 text-red-800'
                              : row.reconciliationStatus === 'PENDING'
                              ? 'bg-yellow-100 text-yellow-800'
                              : 'bg-gray-100 text-gray-700'
                          }`}>
                            {row.reconciliationStatus}
                          </span>
                        </td>
                      </tr>
                    ))}
                    {reconciliationData.rows.length === 0 && (
                      <tr>
                        <td colSpan={6} className="px-3 py-4 text-center text-gray-500">Nenhuma transação encontrada.</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}

        {!reconciliationData && (
          <div className="rounded-lg bg-blue-50 border border-blue-200 px-4 py-3 text-sm text-blue-800">
            Use os filtros e clique em Consultar para carregar consolidacao por lote, NSU e autorizacao.
          </div>
        )}
      </section>
      )}

      {activeTab === 'metodos' && (
      <section className={card}>
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-lg font-semibold text-gray-800">{'Esp\u00e9cies de pagamento por canal'}</h2>
          <button
            onClick={savePaymentChannelSettings}
            disabled={methodsSaving || methodsLoading}
            className="bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700 disabled:opacity-60 text-sm font-semibold"
          >
            {methodsSaving ? 'Salvando...' : 'Salvar configuração'}
          </button>
        </div>

        <p className="text-sm text-gray-600">
          Defina quais formas de pagamento ficam disponíveis no PDV e no site público.
        </p>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => applyMethodPreset('recommended')}
            className="rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
          >
            Padrão recomendado
          </button>
          <button
            type="button"
            onClick={() => applyMethodPreset('pix_cards')}
            className="rounded-lg border border-blue-300 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100"
          >
            PIX + Cartões
          </button>
          <button
            type="button"
            onClick={() => applyMethodPreset('pix_only')}
            className="rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
          >
            Somente PIX
          </button>
          <button
            type="button"
            onClick={() => applyMethodPreset('high_season')}
            className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-700 hover:bg-amber-100"
          >
            Todos PDV / Site sem dinheiro
          </button>
        </div>

        {methodsLoading ? (
          <div className="rounded-lg border border-gray-200 bg-gray-50 px-4 py-3 text-sm text-gray-600">Carregando configuracoes...</div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
              <h3 className="text-sm font-bold text-slate-800">PDV Bilheteria</h3>
              {paymentMethodOptions.map((method) => (
                <label key={`pdv-${method.value}`} className="flex items-center gap-2 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    checked={channelSettings.pdvPaymentMethodsEnabled.includes(method.value)}
                    onChange={() => toggleMethod('pdvPaymentMethodsEnabled', method.value)}
                  />
                  {method.label}
                </label>
              ))}
            </div>

            <div className="rounded-xl border border-cyan-200 bg-cyan-50 p-4 space-y-3">
              <h3 className="text-sm font-bold text-slate-800">Site publico</h3>
              {paymentMethodOptions
                .filter((method) => method.value !== 'DINHEIRO')
                .map((method) => (
                  <label key={`site-${method.value}`} className="flex items-center gap-2 text-sm text-slate-700">
                    <input
                      type="checkbox"
                      checked={channelSettings.sitePaymentMethodsEnabled.includes(method.value)}
                      onChange={() => toggleMethod('sitePaymentMethodsEnabled', method.value)}
                    />
                    {method.label}
                  </label>
                ))}
            </div>
          </div>
        )}

        <div className="rounded-xl border border-indigo-200 bg-indigo-50 p-4 space-y-3">
          <h3 className="text-sm font-bold text-slate-800">Impressao automatica no fechamento da venda (PDV)</h3>
          <p className="text-xs text-slate-600">
            Define o que sera impresso ao finalizar a venda.
          </p>
          <div className="space-y-2 text-sm text-slate-700">
            <label className="flex items-center gap-2">
              <input
                type="radio"
                name="pdvPrintMode"
                checked={channelSettings.pdvPrintMode === 'BOTH'}
                onChange={() => setChannelSettings((prev) => ({ ...prev, pdvPrintMode: 'BOTH' }))}
              />
              Ingresso + comprovante (recomendado)
            </label>
            <label className="flex items-center gap-2">
              <input
                type="radio"
                name="pdvPrintMode"
                checked={channelSettings.pdvPrintMode === 'TICKETS_ONLY'}
                onChange={() => setChannelSettings((prev) => ({ ...prev, pdvPrintMode: 'TICKETS_ONLY' }))}
              />
              Somente ingressos
            </label>
            <label className="flex items-center gap-2">
              <input
                type="radio"
                name="pdvPrintMode"
                checked={channelSettings.pdvPrintMode === 'RECEIPT_ONLY'}
                onChange={() => setChannelSettings((prev) => ({ ...prev, pdvPrintMode: 'RECEIPT_ONLY' }))}
              />
              Somente comprovante
            </label>
          </div>
          <div className="pt-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Quantidade de vias do ingresso
            </label>
            <input
              type="number"
              min={1}
              max={5}
              value={channelSettings.pdvTicketCopies}
              onChange={(e) =>
                setChannelSettings((prev) => ({
                  ...prev,
                  pdvTicketCopies: Math.min(5, Math.max(1, Math.floor(Number(e.target.value || 1)))),
                }))
              }
              className="w-28 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            />
          </div>
          <div className="pt-1">
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Quantidade de vias do comprovante de pagamento
            </label>
            <input
              type="number"
              min={1}
              max={5}
              value={channelSettings.pdvReceiptCopies}
              onChange={(e) =>
                setChannelSettings((prev) => ({
                  ...prev,
                  pdvReceiptCopies: Math.min(5, Math.max(1, Math.floor(Number(e.target.value || 1)))),
                }))
              }
              className="w-28 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            />
          </div>
          <div className="grid grid-cols-1 gap-3 pt-1 md:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Vias do comprovante PIX
              </label>
              <input
                type="number"
                min={1}
                max={5}
                value={channelSettings.pdvPixReceiptCopies}
                onChange={(e) =>
                  setChannelSettings((prev) => ({
                    ...prev,
                    pdvPixReceiptCopies: Math.min(5, Math.max(1, Math.floor(Number(e.target.value || 2)))),
                  }))
                }
                className="w-28 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Vias TEF (Crédito/Débito)
              </label>
              <input
                type="number"
                min={1}
                max={5}
                value={channelSettings.pdvTefReceiptCopies}
                onChange={(e) =>
                  setChannelSettings((prev) => ({
                    ...prev,
                    pdvTefReceiptCopies: Math.min(5, Math.max(1, Math.floor(Number(e.target.value || 2)))),
                  }))
                }
                className="w-28 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div className="mt-2 rounded-lg border border-amber-300 bg-amber-50 p-3">
            <label className="flex items-center gap-2 text-sm font-semibold text-amber-900">
              <input
                type="checkbox"
                checked={channelSettings.pdvAllowSingleElectronicCopy}
                onChange={(e) =>
                  setChannelSettings((prev) => ({
                    ...prev,
                    pdvAllowSingleElectronicCopy: e.target.checked,
                  }))
                }
              />
              Permitir 1 via em comprovante eletrônico (somente admin)
            </label>
            <p className="mt-1 text-xs text-amber-800">
              Recomendado manter desativado para garantir mínimo de 2 vias (estabelecimento e cliente) em PIX/TEF.
            </p>
          </div>
          <div className="pt-1">
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Tamanho da fonte do comprovante
            </label>
            <select
              value={channelSettings.pdvReceiptFontSize}
              onChange={(e) =>
                setChannelSettings((prev) => ({
                  ...prev,
                  pdvReceiptFontSize:
                    e.target.value === 'NORMAL' || e.target.value === 'XLARGE'
                      ? e.target.value
                      : 'LARGE',
                }))
              }
              className="w-56 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              <option value="NORMAL">Normal</option>
              <option value="LARGE">Grande (recomendado)</option>
              <option value="XLARGE">Extra grande</option>
            </select>
          </div>
          <div className="rounded-lg border border-slate-300 bg-white p-3">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
              Preview do comprovante
            </p>
            <pre
              className="overflow-auto whitespace-pre-wrap font-bold text-slate-900"
              style={{
                fontFamily: '"Courier New", monospace',
                fontSize:
                  channelSettings.pdvReceiptFontSize === 'NORMAL'
                    ? '15px'
                    : channelSettings.pdvReceiptFontSize === 'XLARGE'
                      ? '19px'
                      : '17px',
                lineHeight:
                  channelSettings.pdvReceiptFontSize === 'NORMAL'
                    ? 1.3
                    : channelSettings.pdvReceiptFontSize === 'XLARGE'
                      ? 1.45
                      : 1.4,
              }}
            >
{`********************************
*** VIA CLIENTE ***
*** COMPROVANTE OPERACIONAL ***
********************************
Pedido: #ABC123
Método: CRÉDITO
Valor: R$ 70,00
Status: APROVADO
--------------------------------
PICOTE AQUI`}
            </pre>
          </div>
          <div className="mt-2 rounded-lg border border-emerald-300 bg-emerald-50 p-3">
            <label className="flex items-center gap-2 text-sm font-semibold text-emerald-900">
              <input
                type="checkbox"
                checked={channelSettings.pdvTefReceiptCompact}
                onChange={(e) =>
                  setChannelSettings((prev) => ({
                    ...prev,
                    pdvTefReceiptCompact: e.target.checked,
                  }))
                }
              />
              Comprovante TEF resumido
            </label>
            <p className="mt-1 text-xs text-emerald-800">
              Ativado: imprime apenas dados essenciais do cartão. Desativado: imprime comprovante completo.
            </p>
          </div>
          <div className="mt-2 rounded-lg border border-cyan-300 bg-cyan-50 p-3">
            <label className="flex items-center gap-2 text-sm font-semibold text-cyan-900">
              <input
                type="checkbox"
                checked={channelSettings.pdvTicketSeparateJobs}
                onChange={(e) =>
                  setChannelSettings((prev) => ({
                    ...prev,
                    pdvTicketSeparateJobs: e.target.checked,
                  }))
                }
              />
              Modo guilhotina: cortar ingresso por ingresso
            </label>
            <p className="mt-1 text-xs text-cyan-800">
              Ativado: envia 1 ingresso por trabalho de impressão (ideal para corte automático).
            </p>
          </div>
        </div>
      </section>
      )}
    </div>
  );
}







