/* eslint-disable react-hooks/exhaustive-deps */
import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { useLocation, useNavigate } from 'react-router-dom';
import { API_BASE_URL } from '../../lib/apiBase';
import { exportCustomPdf, exportCustomXlsx } from '../../lib/reportExport';
import { CenteredNotice } from '../../components/CenteredNotice';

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

interface DreResponse {
  period: { start: string; end: string };
  assumptions: {
    rates: {
      pixFeeRate: number;
      debitFeeRate: number;
      creditFeeRate: number;
      cashFeeRate: number;
    };
    fixedCost: number;
  };
  summary: {
    paidOrders: number;
    canceledOrders: number;
    courtesyOrders: number;
    ticketsSold: number;
    avgTicket: number;
    grossRevenue: number;
    cancellationsValue: number;
    netRevenue: number;
    courtesyReferenceValue: number;
    estimatedTaxes: number;
    serviceFees: number;
    paymentFees: number;
    contributionMargin: number;
    netOperationalResult: number;
    netMarginPct: number;
  };
  paymentMix: {
    grossByMethod: Record<string, number>;
    feesByMethod: Record<string, number>;
  };
  topTickets: Array<{
    ticketName: string;
    category: string;
    quantity: number;
    gross: number;
  }>;
}

interface AutoReconciliationResponse {
  status: 'HEALTHY' | 'WARNING' | 'CRITICAL';
  metrics: {
    total: number;
    pendingPct: number;
    divergentPct: number;
    missingReferencePct: number;
  };
  alerts: Array<{
    severity: 'warning' | 'critical';
    code: string;
    message: string;
  }>;
}

interface DreSnapshotRow {
  id: string;
  snapshotDate: string;
  summary: {
    grossRevenue: number;
    netRevenue: number;
    netOperationalResult: number;
    netMarginPct: number;
    ticketsSold: number;
    paidOrders: number;
    canceledOrders: number;
    courtesyOrders: number;
  };
  updatedAt: string;
}

interface DreSchedulerStatusResponse {
  enabled: boolean;
  scheduleLocal: string;
  nextRunAt: string | null;
  fixedCost: string | null;
  rates: {
    pixFeeRate: string | null;
    debitFeeRate: string | null;
    creditFeeRate: string | null;
    cashFeeRate: string | null;
  };
}

interface FinanceiroContaItem {
  id: string;
  kind: 'RECEBER' | 'PAGAR';
  description: string;
  counterparty: string | null;
  category: string | null;
  status: 'ABERTO' | 'PAGO' | 'CANCELADO' | 'VENCIDO';
  amount: number;
  dueDate: string;
  paidAt: string | null;
  paidAmount: number | null;
  accountId?: string | null;
  costCenterId?: string | null;
  sourceType?: string;
  sourceId?: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

interface FinanceiroContasResponse {
  period: { start: string; end: string };
  totals: {
    receber: number;
    pagar: number;
    aberto: number;
    pago: number;
    vencido: number;
  };
  rows: FinanceiroContaItem[];
}

interface FinanceiroContasResumoResponse {
  period: { start: string; end: string };
  summary: {
    counts: {
      total: number;
      receber: number;
      pagar: number;
      aberto: number;
      pago: number;
      vencido: number;
      cancelado: number;
    };
    amounts: {
      outstandingReceber: number;
      outstandingPagar: number;
      overdueReceber: number;
      overduePagar: number;
      paidReceber: number;
      paidPagar: number;
    };
    aging: {
      receber: {
        current: number;
        overdue_1_30: number;
        overdue_31_60: number;
        overdue_61_90: number;
        overdue_90_plus: number;
      };
      pagar: {
        current: number;
        overdue_1_30: number;
        overdue_31_60: number;
        overdue_61_90: number;
        overdue_90_plus: number;
      };
    };
    dueWindow: {
      next7DaysReceber: number;
      next7DaysPagar: number;
    };
    topCategories: Array<{ category: string; amount: number }>;
  };
}

interface FluxoCaixaRow {
  day: string;
  salesInflow: number;
  ticketSalesAmount: number;
  ticketOrdersCount: number;
  ticketsSold: number;
  contasReceberPaid: number;
  contasPagarPaid: number;
  projectedReceber: number;
  projectedPagar: number;
  realizedNet: number;
  projectedNet: number;
}

interface FluxoCaixaResponse {
  period: { start: string; end: string };
  totals: {
    realizedInflow: number;
    ticketSalesAmount: number;
    ticketOrdersCount: number;
    ticketsSold: number;
    realizedOutflow: number;
    realizedNet: number;
    projectedReceber: number;
    projectedPagar: number;
    projectedNet: number;
  };
  rows: FluxoCaixaRow[];
}

interface FinanceiroPlanoContaItem {
  id: string;
  code: string;
  name: string;
  kind: 'RECEBER' | 'PAGAR';
  parentId: string | null;
  isActive: boolean;
}

interface FinanceiroPlanoContaResponse {
  total: number;
  rows: FinanceiroPlanoContaItem[];
}

interface FinanceiroCentroCustoItem {
  id: string;
  code: string;
  name: string;
  description: string | null;
  isActive: boolean;
}

interface FinanceiroCentroCustoResponse {
  total: number;
  rows: FinanceiroCentroCustoItem[];
}

interface FinanceiroCategoriaItem {
  id: string;
  code: string;
  name: string;
  description: string | null;
  isActive: boolean;
  usageCount: number;
}

interface FinanceiroCategoriaResponse {
  total: number;
  rows: FinanceiroCategoriaItem[];
}

interface FinanceiroLancamentoItem {
  id: string;
  kind: 'RECEBER' | 'PAGAR';
  description: string;
  counterparty: string | null;
  category: string | null;
  amount: number;
  dueDate: string;
  accountId: string | null;
  accountCode: string | null;
  accountName: string | null;
  costCenterId: string | null;
  costCenterCode: string | null;
  costCenterName: string | null;
  status: 'ABERTO' | 'PAGO' | 'CANCELADO' | 'VENCIDO';
  notes: string | null;
  createdAt: string;
}

interface FinanceiroLancamentoResponse {
  total: number;
  rows: FinanceiroLancamentoItem[];
}

interface FinanceiroEstruturaResumoResponse {
  period: { start: string; end: string };
  stats: {
    totalPlanoAtivo: number;
    totalCentroAtivo: number;
    totalLancamentos: number;
  };
  byAccount: Array<{
    accountId: string | null;
    label: string;
    outstandingReceber: number;
    outstandingPagar: number;
    paidReceber: number;
    paidPagar: number;
  }>;
  byCostCenter: Array<{
    costCenterId: string | null;
    label: string;
    outstandingReceber: number;
    outstandingPagar: number;
    paidReceber: number;
    paidPagar: number;
  }>;
}

interface FinanceiroOrcamentoRow {
  id: string;
  year: number;
  month: number;
  kind: 'RECEBER' | 'PAGAR';
  accountId: string | null;
  accountCode: string | null;
  accountName: string | null;
  costCenterId: string | null;
  costCenterCode: string | null;
  costCenterName: string | null;
  plannedAmount: number;
  notes: string | null;
}

interface FinanceiroOrcamentoResponse {
  period: { year: number; month: number };
  totals: { receber: number; pagar: number; net: number };
  rows: FinanceiroOrcamentoRow[];
}

interface FinanceiroFechamentoStatusResponse {
  year: number;
  month: number;
  status: 'ABERTO' | 'FECHADO';
  closedBy: string | null;
  closedAt: string | null;
  notes: string | null;
}

interface FinanceiroOrcamentoVsRealizadoResponse {
  period: { start: string; end: string };
  planned: { receber: number; pagar: number; net: number };
  realized: { receber: number; pagar: number; net: number };
  variance: { receber: number; pagar: number; net: number };
}

interface FinanceiroCobrancaItem {
  id: string;
  description: string;
  counterparty: string | null;
  amount: number;
  dueDate: string;
  status: 'ABERTO' | 'VENCIDO';
  contacts: number;
  lastContactAt: string | null;
}

interface FinanceiroCobrancaResponse {
  total: number;
  rows: FinanceiroCobrancaItem[];
}

interface ConciliacaoBancariaResumo {
  totalEntries: number;
  matchedEntries: number;
  unmatchedEntries: number;
  matchedAmount: number;
  matchPct: number;
}

interface ConciliacaoBancariaMatchRow {
  id: string;
  txDate: string;
  description: string;
  amount: number;
  direction: 'IN' | 'OUT' | string;
  documentRef: string | null;
  matchedContaId: string | null;
  matchedAt: string | null;
  matchScore: number | null;
  matchRule: string | null;
  manualMatch: boolean;
  matchNote: string | null;
  conta: {
    kind: 'RECEBER' | 'PAGAR' | string;
    description: string | null;
    amount: number | null;
    paidAt: string | null;
  } | null;
}

interface ConciliacaoManualSuggestion {
  contaId: string;
  score: number;
  reason: string;
  amountDiff: number;
  dayDiff: number;
  row: FinanceiroContaItem;
}

type Notice = { type: 'success' | 'error'; text: string } | null;
type FinanceView = 'visao' | 'conciliacao' | 'dre' | 'snapshots' | 'scheduler' | 'contas';
type ContasSubView = 'resumo' | 'receber' | 'pagar' | 'fluxo' | 'estrutura';
type ContasRouteMode = 'mixed' | 'receber' | 'pagar' | 'fluxo' | 'estrutura';
type EstruturaTab = 'visao' | 'orcamento' | 'cadastros' | 'lancamentos' | 'cobranca' | 'conciliacaoBancaria';

const card = 'bg-white rounded-xl shadow-md border border-gray-100 p-4 md:p-6 space-y-5';
const input =
  'w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 outline-none';
const label = 'block text-sm font-medium text-gray-700 mb-1';
const getConciliationStatusMeta = (status: string) => {
  switch (status) {
    case 'MATCHED_CAPTURED':
      return {
        label: 'Conciliado',
        className: 'bg-green-100 text-green-800',
      };
    case 'DIVERGENT_FAILED':
      return {
        label: 'Divergente',
        className: 'bg-red-100 text-red-800',
      };
    case 'PENDING':
      return {
        label: 'Pendente',
        className: 'bg-yellow-100 text-yellow-800',
      };
    default:
      return {
        label: status || 'Sem status',
        className: 'bg-gray-100 text-gray-700',
      };
  }
};
const formatDateBr = (dateStr: string): string => {
  const [year, month, day] = dateStr.split('-').map(Number);
  if (!year || !month || !day) return dateStr;
  return `${String(day).padStart(2, '0')}/${String(month).padStart(2, '0')}/${year}`;
};

export function FinanceiroConciliacao() {
  const { token } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const api = API_BASE_URL;

  const [notice, setNotice] = useState<Notice>(null);
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<SettlementResponse | null>(null);
  const [dreLoading, setDreLoading] = useState(false);
  const [dreData, setDreData] = useState<DreResponse | null>(null);
  const [autoLoading, setAutoLoading] = useState(false);
  const [autoData, setAutoData] = useState<AutoReconciliationResponse | null>(null);
  const [snapshotLoading, setSnapshotLoading] = useState(false);
  const [snapshotRows, setSnapshotRows] = useState<DreSnapshotRow[]>([]);
  const [schedulerLoading, setSchedulerLoading] = useState(false);
  const [schedulerStatus, setSchedulerStatus] = useState<DreSchedulerStatusResponse | null>(null);
  const [schedulerUnavailable, setSchedulerUnavailable] = useState(false);
  const [contasLoading, setContasLoading] = useState(false);
  const [contasSubView, setContasSubView] = useState<ContasSubView>('resumo');
  const [estruturaTab, setEstruturaTab] = useState<EstruturaTab>('visao');
  const [contasData, setContasData] = useState<FinanceiroContasResponse | null>(null);
  const [contasResumoData, setContasResumoData] = useState<FinanceiroContasResumoResponse | null>(null);
  const [fluxoData, setFluxoData] = useState<FluxoCaixaResponse | null>(null);
  const [planoContasData, setPlanoContasData] = useState<FinanceiroPlanoContaResponse | null>(null);
  const [centrosCustoData, setCentrosCustoData] = useState<FinanceiroCentroCustoResponse | null>(null);
  const [categoriasData, setCategoriasData] = useState<FinanceiroCategoriaResponse | null>(null);
  const [categoriaFeatureAvailable, setCategoriaFeatureAvailable] = useState(true);
  const [hasUserGesture, setHasUserGesture] = useState(false);
  const [lancamentosData, setLancamentosData] = useState<FinanceiroLancamentoResponse | null>(null);
  const [estruturaResumoData, setEstruturaResumoData] = useState<FinanceiroEstruturaResumoResponse | null>(null);
  const [orcamentoData, setOrcamentoData] = useState<FinanceiroOrcamentoResponse | null>(null);
  const [fechamentoStatusData, setFechamentoStatusData] = useState<FinanceiroFechamentoStatusResponse | null>(null);
  const [orcamentoVsRealizadoData, setOrcamentoVsRealizadoData] = useState<FinanceiroOrcamentoVsRealizadoResponse | null>(null);
  const [cobrancaData, setCobrancaData] = useState<FinanceiroCobrancaResponse | null>(null);
  const [conciliacaoBankLoading, setConciliacaoBankLoading] = useState(false);
  const [conciliacaoBankRows, setConciliacaoBankRows] = useState<ConciliacaoBancariaMatchRow[]>([]);
  const [conciliacaoBankResumo, setConciliacaoBankResumo] = useState<ConciliacaoBancariaResumo | null>(null);
  const [conciliacaoBankFilters, setConciliacaoBankFilters] = useState({
    startDate: new Date().toISOString().slice(0, 10),
    endDate: new Date().toISOString().slice(0, 10),
    status: 'ALL',
    limit: '1000',
  });
  const [conciliacaoCsvText, setConciliacaoCsvText] = useState('');
  const [conciliacaoImportFormat, setConciliacaoImportFormat] = useState<'CSV' | 'OFX' | 'JSON' | 'CNAB'>('CSV');
  const [conciliacaoCsvDelimiter, setConciliacaoCsvDelimiter] = useState<',' | ';'>(';');
  const [conciliacaoSkipDuplicates, setConciliacaoSkipDuplicates] = useState(true);
  const [conciliacaoCnabLayout, setConciliacaoCnabLayout] = useState<'AUTO' | '240' | '400'>('AUTO');
  const [conciliacaoCnabDirection, setConciliacaoCnabDirection] = useState<'IN' | 'OUT'>('IN');
  const [conciliacaoAutoParams, setConciliacaoAutoParams] = useState({
    toleranceAmount: '0.01',
    maxDayDiff: '1',
    overwriteExisting: false,
  });
  const [conciliacaoManual, setConciliacaoManual] = useState({
    extratoId: '',
    contaId: '',
    note: '',
    force: false,
  });
  const [activeView, setActiveView] = useState<FinanceView>('visao');
  const [filters, setFilters] = useState({
    startDate: new Date().toISOString().slice(0, 10),
    endDate: new Date().toISOString().slice(0, 10),
    method: '',
    status: '',
    limit: '1000',
  });
  const [search, setSearch] = useState({
    orderId: '',
    nsu: '',
    transactionId: '',
  });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [dreFilters, setDreFilters] = useState({
    startDate: new Date().toISOString().slice(0, 10),
    endDate: new Date().toISOString().slice(0, 10),
    pixFeeRate: '0.99',
    debitFeeRate: '1.99',
    creditFeeRate: '3.49',
    cashFeeRate: '0',
    fixedCost: '0',
  });
  const [autoThresholds, setAutoThresholds] = useState({
    pendingMaxPct: '5',
    divergentMaxPct: '1.5',
    missingReferenceMaxPct: '0.5',
  });
  const [snapshotFilters, setSnapshotFilters] = useState({
    startDate: new Date().toISOString().slice(0, 10),
    endDate: new Date().toISOString().slice(0, 10),
  });
  const [contaFilters, setContaFilters] = useState({
    startDate: new Date().toISOString().slice(0, 10),
    endDate: new Date().toISOString().slice(0, 10),
    kind: '',
    status: '',
    search: '',
  });
  const [newConta, setNewConta] = useState({
    kind: 'PAGAR',
    description: '',
    counterparty: '',
    category: '',
    accountId: '',
    costCenterId: '',
    amount: '',
    dueDate: new Date().toISOString().slice(0, 10),
    notes: '',
  });
  const [newPlanoConta, setNewPlanoConta] = useState({
    code: '',
    name: '',
    kind: 'RECEBER',
    parentId: '',
    isActive: true,
  });
  const [newCentroCusto, setNewCentroCusto] = useState({
    code: '',
    name: '',
    description: '',
    isActive: true,
  });
  const [newCategoriaFinanceira, setNewCategoriaFinanceira] = useState({
    name: '',
    description: '',
    isActive: true,
  });
  const [newLancamento, setNewLancamento] = useState({
    kind: 'PAGAR',
    description: '',
    counterparty: '',
    category: '',
    accountId: '',
    costCenterId: '',
    amount: '',
    dueDate: new Date().toISOString().slice(0, 10),
    notes: '',
  });
  const [budgetPeriod, setBudgetPeriod] = useState({
    year: new Date().getFullYear().toString(),
    month: String(new Date().getMonth() + 1).padStart(2, '0'),
  });
  const [newBudget, setNewBudget] = useState({
    kind: 'RECEBER',
    accountId: '',
    costCenterId: '',
    plannedAmount: '',
    notes: '',
  });
  const [closeNotes, setCloseNotes] = useState('');
  const [cobrancaContato, setCobrancaContato] = useState({
    contaId: '',
    channel: 'WHATSAPP',
    note: '',
    nextActionDate: '',
  });

  const contasRouteMode = useMemo<ContasRouteMode>(() => {
    if (location.pathname === '/financeiro/contas/receber') return 'receber';
    if (location.pathname === '/financeiro/contas/pagar') return 'pagar';
    if (location.pathname === '/financeiro/contas/fluxo') return 'fluxo';
    if (location.pathname === '/financeiro/contas/estrutura') return 'estrutura';
    return location.pathname.startsWith('/financeiro/contas') ? 'mixed' : 'mixed';
  }, [location.pathname]);
  const forcedKindByRoute = useMemo<'RECEBER' | 'PAGAR' | ''>(() => {
    if (contasRouteMode === 'receber') return 'RECEBER';
    if (contasRouteMode === 'pagar') return 'PAGAR';
    return '';
  }, [contasRouteMode]);
  const estruturaTabs = useMemo<Array<{ id: EstruturaTab; label: string }>>(
    () => [
      { id: 'visao', label: 'Visão Estrutural' },
      { id: 'orcamento', label: 'Orçamento e Fechamento' },
      { id: 'cadastros', label: 'Planos e Centros' },
      { id: 'lancamentos', label: 'Lançamentos' },
      { id: 'cobranca', label: 'Régua de Cobrança' },
      { id: 'conciliacaoBancaria', label: 'Conciliação Bancária' },
    ],
    []
  );

  const buildHeaders = (): HeadersInit =>
    token
      ? {
          Authorization: `Bearer ${token}`,
        }
      : {};

  const notify = (type: 'success' | 'error', text: string) => {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 4000);
  };

  const getErrorMessage = (error: unknown) =>
    error instanceof Error ? error.message : 'Erro inesperado';

  const fetchWithFallback = async (
    primaryUrl: string,
    fallbackUrl: string | null,
    init: RequestInit,
    parseAs: 'json' | 'blob'
  ) => {
    let response = await fetch(primaryUrl, init);
    if (response.status === 404 && fallbackUrl) {
      response = await fetch(fallbackUrl, init);
    }

    if (parseAs === 'blob') {
      if (!response.ok) {
        const txt = await response.text().catch(() => '');
        throw new Error(txt || `Falha na requisicao (${response.status})`);
      }
      return response.blob();
    }

    const json = await response.json().catch(() => null);
    if (!response.ok) {
      throw new Error(json?.error || `Falha na requisicao (${response.status})`);
    }
    return json;
  };

  const fetchSettlement = async () => {
    if (!token) {
      notify('error', 'Sessão expirada. Faça login novamente.');
      return;
    }
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (filters.startDate) params.set('startDate', filters.startDate);
      if (filters.endDate) params.set('endDate', filters.endDate);
      if (filters.method) params.set('method', filters.method);
      if (filters.status) params.set('status', filters.status);
      if (filters.limit) params.set('limit', filters.limit);

      const res = await fetch(`${api}/payment/reconciliation/settlement?${params.toString()}`, {
        headers: buildHeaders(),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Falha ao consultar Conciliação');
      setData(json);
      setPage(1);
      notify('success', 'Conciliação carregada.');
    } catch (error: unknown) {
      notify('error', `Erro na Conciliação: ${getErrorMessage(error)}`);
    } finally {
      setLoading(false);
    }
  };

  const exportXlsx = async () => {
    if (!token) {
      notify('error', 'Sessão expirada. Faça login novamente.');
      return;
    }
    if (!data?.rows?.length) {
      notify('error', 'Consulte a conciliação antes de exportar.');
      return;
    }
    setLoading(true);
    try {
      const rows = data.rows.map((row) => ({
        pedido: row.orderId,
        metodo: row.method,
        valor: row.amount,
        statusDB: row.dbStatus,
        criadoEm: row.createdAt,
        conciliacao: row.reconciliationStatus,
        lote: row.batchId,
        nsu: row.nsu || '',
        autorizacao: row.authorizationCode || '',
        statusProvedor: row.providerStatus || '',
      }));

      await exportCustomXlsx(
        token,
        {
          reportTitle: 'Conciliacao Financeira',
          data: rows,
        },
        `conciliacao_financeira_${new Date().toISOString().slice(0, 10)}.xlsx`
      );
      notify('success', 'XLSX exportado.');
    } catch (error: unknown) {
      notify('error', `Erro ao exportar: ${getErrorMessage(error)}`);
    } finally {
      setLoading(false);
    }
  };

  const fetchDre = async () => {
    if (!token) {
      notify('error', 'Sessão expirada. Faça login novamente.');
      return;
    }
    setDreLoading(true);
    try {
      const params = new URLSearchParams();
      Object.entries(dreFilters).forEach(([key, value]) => {
        if (value) params.set(key, value);
      });

      const res = await fetch(`${api}/financeiro/dre?${params.toString()}`, {
        headers: buildHeaders(),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Falha ao gerar DRE');
      setDreData(json);
      notify('success', 'DRE operacional carregado.');
    } catch (error: unknown) {
      notify('error', `Erro no DRE: ${getErrorMessage(error)}`);
    } finally {
      setDreLoading(false);
    }
  };

  const exportDreXlsx = async () => {
    if (!token) {
      notify('error', 'Sessão expirada. Faça login novamente.');
      return;
    }
    if (!dreData) {
      notify('error', 'Gere o DRE antes de exportar.');
      return;
    }
    setDreLoading(true);
    try {
      const rows: Array<Record<string, unknown>> = [
        {
          secao: 'Resumo',
          receitaBruta: dreData.summary.grossRevenue,
          cancelamentos: dreData.summary.cancellationsValue,
          receitaLiquida: dreData.summary.netRevenue,
          ingressosVendidos: dreData.summary.ticketsSold,
          pedidosPagos: dreData.summary.paidOrders,
          pedidosCancelados: dreData.summary.canceledOrders,
          ticketMedio: dreData.summary.avgTicket,
          resultadoOperacional: dreData.summary.netOperationalResult,
          margemLiquidaPct: dreData.summary.netMarginPct,
        },
      ];

      dreData.topTickets.forEach((ticket) => {
        rows.push({
          secao: 'Top ingressos',
          ingresso: ticket.ticketName,
          categoria: ticket.category,
          quantidade: ticket.quantity,
          faturamento: ticket.gross,
        });
      });

      await exportCustomXlsx(
        token,
        {
          reportTitle: 'DRE Operacional',
          data: rows,
        },
        `dre_bilheteria_${new Date().toISOString().slice(0, 10)}.xlsx`
      );
      notify('success', 'DRE XLSX exportado.');
    } catch (error: unknown) {
      notify('error', `Erro ao exportar DRE: ${getErrorMessage(error)}`);
    } finally {
      setDreLoading(false);
    }
  };

  const fetchAutoHealth = async () => {
    if (!token) {
      notify('error', 'Sessão expirada. Faça login novamente.');
      return;
    }
    setAutoLoading(true);
    try {
      const params = new URLSearchParams();
      if (filters.startDate) params.set('startDate', filters.startDate);
      if (filters.endDate) params.set('endDate', filters.endDate);
      if (filters.method) params.set('method', filters.method);
      if (filters.limit) params.set('limit', filters.limit);
      params.set('pendingMaxPct', autoThresholds.pendingMaxPct);
      params.set('divergentMaxPct', autoThresholds.divergentMaxPct);
      params.set('missingReferenceMaxPct', autoThresholds.missingReferenceMaxPct);

      const res = await fetch(`${api}/financeiro/reconciliation/auto?${params.toString()}`, {
        headers: buildHeaders(),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Falha ao gerar health automático');
      setAutoData(json);
      notify('success', `Health da Conciliação: ${json.status}`);
    } catch (error: unknown) {
      notify('error', `Erro no health automático: ${getErrorMessage(error)}`);
    } finally {
      setAutoLoading(false);
    }
  };

  const fetchSnapshotHistory = async () => {
    if (!token) {
      notify('error', 'Sessão expirada. Faça login novamente.');
      return;
    }
    setSnapshotLoading(true);
    try {
      const params = new URLSearchParams();
      if (snapshotFilters.startDate) params.set('startDate', snapshotFilters.startDate);
      if (snapshotFilters.endDate) params.set('endDate', snapshotFilters.endDate);
      params.set('limit', '120');

      const res = await fetch(`${api}/financeiro/dre/snapshots?${params.toString()}`, {
        headers: buildHeaders(),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Falha ao consultar snapshots');
      setSnapshotRows(json.rows || []);
      notify('success', `Histórico carregado (${json.total || 0} snapshots).`);
    } catch (error: unknown) {
      notify('error', `Erro ao consultar snapshots: ${getErrorMessage(error)}`);
    } finally {
      setSnapshotLoading(false);
    }
  };

  const generateDailySnapshot = async () => {
    if (!token) {
      notify('error', 'Sessão expirada. Faça login novamente.');
      return;
    }
    setSnapshotLoading(true);
    try {
      const res = await fetch(`${api}/financeiro/dre/snapshot/daily`, {
        method: 'POST',
        headers: {
          ...buildHeaders(),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          date: snapshotFilters.endDate || new Date().toISOString().slice(0, 10),
          pixFeeRate: dreFilters.pixFeeRate,
          debitFeeRate: dreFilters.debitFeeRate,
          creditFeeRate: dreFilters.creditFeeRate,
          cashFeeRate: dreFilters.cashFeeRate,
          fixedCost: dreFilters.fixedCost,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Falha ao gerar snapshot Diário');
      notify('success', json.message || 'Snapshot Diário salvo.');
      await fetchSnapshotHistory();
    } catch (error: unknown) {
      notify('error', `Erro ao gerar snapshot Diário: ${getErrorMessage(error)}`);
    } finally {
      setSnapshotLoading(false);
    }
  };

  const runSnapshotBackfill = async () => {
    if (!token) {
      notify('error', 'Sessão expirada. Faça login novamente.');
      return;
    }
    setSnapshotLoading(true);
    try {
      const res = await fetch(`${api}/financeiro/dre/snapshot/backfill`, {
        method: 'POST',
        headers: {
          ...buildHeaders(),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          startDate: snapshotFilters.startDate,
          endDate: snapshotFilters.endDate,
          pixFeeRate: dreFilters.pixFeeRate,
          debitFeeRate: dreFilters.debitFeeRate,
          creditFeeRate: dreFilters.creditFeeRate,
          cashFeeRate: dreFilters.cashFeeRate,
          fixedCost: dreFilters.fixedCost,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Falha no backfill de snapshots');
      notify('success', json.message || 'Backfill concluido.');
      await fetchSnapshotHistory();
    } catch (error: unknown) {
      notify('error', `Erro no backfill: ${getErrorMessage(error)}`);
    } finally {
      setSnapshotLoading(false);
    }
  };

  const fetchSchedulerStatus = async () => {
    if (!token) return;
    setSchedulerLoading(true);
    try {
      const res = await fetch(`${api}/financeiro/dre/snapshot/scheduler-status`, {
        headers: buildHeaders(),
      });
      if (res.status === 404) {
        setSchedulerUnavailable(true);
        setSchedulerStatus(null);
        return;
      }
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Falha ao consultar scheduler');
      setSchedulerUnavailable(false);
      setSchedulerStatus(json);
    } catch (error: unknown) {
      notify('error', `Erro ao consultar scheduler: ${getErrorMessage(error)}`);
    } finally {
      setSchedulerLoading(false);
    }
  };

  const fetchContas = async () => {
    if (!token) {
      notify('error', 'Sessão expirada. Faça login novamente.');
      return;
    }
    setContasLoading(true);
    try {
      const contasEndpointBase =
        forcedKindByRoute === 'RECEBER'
          ? `${api}/financeiro/contas/receber`
          : forcedKindByRoute === 'PAGAR'
          ? `${api}/financeiro/contas/pagar`
          : `${api}/financeiro/contas`;
      const resumoEndpointBase =
        forcedKindByRoute === 'RECEBER'
          ? `${api}/financeiro/contas/receber/resumo`
          : forcedKindByRoute === 'PAGAR'
          ? `${api}/financeiro/contas/pagar/resumo`
          : `${api}/financeiro/contas/resumo`;
      const contasFallbackUrl =
        forcedKindByRoute === 'RECEBER' || forcedKindByRoute === 'PAGAR'
          ? `${api}/financeiro/contas`
          : null;
      const resumoFallbackUrl =
        forcedKindByRoute === 'RECEBER' || forcedKindByRoute === 'PAGAR'
          ? `${api}/financeiro/contas/resumo`
          : null;

      const params = new URLSearchParams();
      params.set('startDate', contaFilters.startDate);
      params.set('endDate', contaFilters.endDate);
      params.set('limit', '200');
      const effectiveKind = forcedKindByRoute || contaFilters.kind;
      if (effectiveKind) params.set('kind', effectiveKind);
      if (contaFilters.status) params.set('status', contaFilters.status);
      if (contaFilters.search) params.set('search', contaFilters.search);

      const [contasJson, resumoJson] = await Promise.all([
        fetchWithFallback(
          `${contasEndpointBase}?${params.toString()}`,
          contasFallbackUrl ? `${contasFallbackUrl}?${params.toString()}` : null,
          { headers: buildHeaders() },
          'json'
        ),
        fetchWithFallback(
          `${resumoEndpointBase}?${params.toString()}`,
          resumoFallbackUrl ? `${resumoFallbackUrl}?${params.toString()}` : null,
          { headers: buildHeaders() },
          'json'
        ),
      ]);

      const [fluxoRes, planoRes, centroRes, categoriaRes, lancRes, estruturaRes, orcRes, fechamentoRes, orcVsRes, cobrancaRes] = await Promise.all([
        fetch(
          `${api}/financeiro/fluxo-caixa?startDate=${encodeURIComponent(contaFilters.startDate)}&endDate=${encodeURIComponent(contaFilters.endDate)}`,
          { headers: buildHeaders() }
        ),
        fetch(`${api}/financeiro/plano-contas?active=true`, { headers: buildHeaders() }),
        fetch(`${api}/financeiro/centros-custo?active=true`, { headers: buildHeaders() }),
        categoriaFeatureAvailable
          ? fetch(`${api}/financeiro/categorias?active=true`, { headers: buildHeaders() })
          : Promise.resolve(new Response(JSON.stringify({ total: 0, rows: [] }), { status: 200 })),
        fetch(`${api}/financeiro/lancamentos?startDate=${encodeURIComponent(contaFilters.startDate)}&endDate=${encodeURIComponent(contaFilters.endDate)}&limit=300`, { headers: buildHeaders() }),
        fetch(`${api}/financeiro/estrutura/resumo?startDate=${encodeURIComponent(contaFilters.startDate)}&endDate=${encodeURIComponent(contaFilters.endDate)}`, { headers: buildHeaders() }),
        fetch(`${api}/financeiro/orcamento?year=${encodeURIComponent(budgetPeriod.year)}&month=${encodeURIComponent(String(Number(budgetPeriod.month)))}`, { headers: buildHeaders() }),
        fetch(`${api}/financeiro/fechamento-status?year=${encodeURIComponent(budgetPeriod.year)}&month=${encodeURIComponent(String(Number(budgetPeriod.month)))}`, { headers: buildHeaders() }),
        fetch(`${api}/financeiro/orcamento-vs-realizado?startDate=${encodeURIComponent(contaFilters.startDate)}&endDate=${encodeURIComponent(contaFilters.endDate)}`, { headers: buildHeaders() }),
        fetch(`${api}/financeiro/cobranca/receber?startDate=${encodeURIComponent(contaFilters.startDate)}&endDate=${encodeURIComponent(contaFilters.endDate)}&onlyOverdue=true&limit=200`, { headers: buildHeaders() }),
      ]);
      const fluxoJson = await fluxoRes.json();
      if (!fluxoRes.ok) throw new Error(fluxoJson.error || 'Falha ao consultar fluxo de caixa');
      const planoJson = await planoRes.json();
      if (!planoRes.ok) throw new Error(planoJson.error || 'Falha ao consultar plano de contas');
      const centroJson = await centroRes.json();
      if (!centroRes.ok) throw new Error(centroJson.error || 'Falha ao consultar centros de custo');
      let categoriaJson: FinanceiroCategoriaResponse = { total: 0, rows: [] };
      if (categoriaRes.status !== 404) {
        const parsed = await categoriaRes.json();
        if (!categoriaRes.ok) throw new Error(parsed.error || 'Falha ao consultar categorias financeiras');
        categoriaJson = parsed;
        setCategoriaFeatureAvailable(true);
      } else {
        if (categoriaFeatureAvailable) {
          notify('error', 'Categorias financeiras indisponíveis neste backend. Reinicie o servidor para atualizar as rotas.');
        }
        setCategoriaFeatureAvailable(false);
      }
      const lancJson = await lancRes.json();
      if (!lancRes.ok) throw new Error(lancJson.error || 'Falha ao consultar lançamentos');
      const estruturaJson = await estruturaRes.json();
      if (!estruturaRes.ok) throw new Error(estruturaJson.error || 'Falha ao consultar estrutura financeira');
      const orcJson = await orcRes.json();
      if (!orcRes.ok) throw new Error(orcJson.error || 'Falha ao consultar orçamento');
      const fechamentoJson = await fechamentoRes.json();
      if (!fechamentoRes.ok) throw new Error(fechamentoJson.error || 'Falha ao consultar fechamento');
      const orcVsJson = await orcVsRes.json();
      if (!orcVsRes.ok) throw new Error(orcVsJson.error || 'Falha ao consultar orçamento x realizado');
      const cobrancaJson = await cobrancaRes.json();
      if (!cobrancaRes.ok) throw new Error(cobrancaJson.error || 'Falha ao consultar carteira de cobrança');

      setContasData(contasJson);
      setContasResumoData(resumoJson);
      setFluxoData(fluxoJson);
      setPlanoContasData(planoJson);
      setCentrosCustoData(centroJson);
      setCategoriasData(categoriaJson);
      setLancamentosData(lancJson);
      setEstruturaResumoData(estruturaJson);
      setOrcamentoData(orcJson);
      setFechamentoStatusData(fechamentoJson);
      setOrcamentoVsRealizadoData(orcVsJson);
      setCobrancaData(cobrancaJson);
    } catch (error: unknown) {
      notify('error', `Erro financeiro: ${getErrorMessage(error)}`);
    } finally {
      setContasLoading(false);
    }
  };

  const fetchConciliacaoBancaria = async (showSuccessNotice = false) => {
    if (!token) return;
    setConciliacaoBankLoading(true);
    try {
      const params = new URLSearchParams();
      params.set('startDate', conciliacaoBankFilters.startDate);
      params.set('endDate', conciliacaoBankFilters.endDate);
      params.set('status', conciliacaoBankFilters.status);
      params.set('limit', conciliacaoBankFilters.limit || '1000');

      const [resumoRes, matchesRes] = await Promise.all([
        fetch(
          `${api}/financeiro/conciliacao-bancaria/resumo?startDate=${encodeURIComponent(
            conciliacaoBankFilters.startDate
          )}&endDate=${encodeURIComponent(conciliacaoBankFilters.endDate)}`,
          { headers: buildHeaders() }
        ),
        fetch(`${api}/financeiro/conciliacao-bancaria/matches?${params.toString()}`, {
          headers: buildHeaders(),
        }),
      ]);

      const resumoJson = await resumoRes.json().catch(() => null);
      if (!resumoRes.ok) throw new Error(resumoJson?.error || 'Falha ao consultar resumo de conciliação bancária');

      const matchesJson = await matchesRes.json().catch(() => null);
      if (!matchesRes.ok) throw new Error(matchesJson?.error || 'Falha ao consultar matches da conciliação bancária');

      setConciliacaoBankResumo(resumoJson as ConciliacaoBancariaResumo);
      setConciliacaoBankRows((matchesJson?.rows || []) as ConciliacaoBancariaMatchRow[]);
      if (showSuccessNotice) {
        notify('success', `Conciliação bancária carregada (${matchesJson?.total || 0} linhas).`);
      }
    } catch (error: unknown) {
      notify('error', `Erro na conciliação bancária: ${getErrorMessage(error)}`);
    } finally {
      setConciliacaoBankLoading(false);
    }
  };

  const importConciliacaoCsv = async () => {
    if (!token) return;
    const inputText = conciliacaoCsvText.trim();
    if (!inputText) {
      notify(
        'error',
        conciliacaoImportFormat === 'OFX'
          ? 'Cole o conteúdo do OFX para importar.'
          : conciliacaoImportFormat === 'JSON'
          ? 'Cole o conteúdo JSON para importar.'
          : conciliacaoImportFormat === 'CNAB'
          ? 'Cole o conteúdo CNAB para importar.'
          : 'Cole o conteúdo do CSV para importar.'
      );
      return;
    }

    setConciliacaoBankLoading(true);
    try {
      let parsedJsonPayload: unknown = null;
      if (conciliacaoImportFormat === 'JSON') {
        try {
          parsedJsonPayload = JSON.parse(inputText);
        } catch {
          throw new Error('JSON inválido para importação bancária');
        }
      }

      const endpoint =
        conciliacaoImportFormat === 'OFX'
          ? `${api}/financeiro/conciliacao-bancaria/import-ofx`
          : conciliacaoImportFormat === 'JSON'
          ? `${api}/financeiro/conciliacao-bancaria/import-json`
          : conciliacaoImportFormat === 'CNAB'
          ? `${api}/financeiro/conciliacao-bancaria/import-cnab`
          : `${api}/financeiro/conciliacao-bancaria/import-csv`;
      const payload =
        conciliacaoImportFormat === 'OFX'
          ? {
              ofxText: inputText,
              skipDuplicates: conciliacaoSkipDuplicates,
            }
          : conciliacaoImportFormat === 'JSON'
          ? {
              payload: parsedJsonPayload,
              skipDuplicates: conciliacaoSkipDuplicates,
            }
          : conciliacaoImportFormat === 'CNAB'
          ? {
              cnabText: inputText,
              layout: conciliacaoCnabLayout,
              direction: conciliacaoCnabDirection,
              skipDuplicates: conciliacaoSkipDuplicates,
            }
          : {
              csvText: inputText,
              delimiter: conciliacaoCsvDelimiter,
            };
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          ...buildHeaders(),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) throw new Error(json?.error || `Falha ao importar ${conciliacaoImportFormat} de extrato`);
      notify('success', `${json?.message || 'Extrato importado'} (${json?.imported || 0} linha(s)).`);
      await fetchConciliacaoBancaria();
    } catch (error: unknown) {
      notify('error', `Erro ao importar extrato: ${getErrorMessage(error)}`);
    } finally {
      setConciliacaoBankLoading(false);
    }
  };

  const runAutoMatchConciliacao = async () => {
    if (!token) return;
    setConciliacaoBankLoading(true);
    try {
      const res = await fetch(`${api}/financeiro/conciliacao-bancaria/auto-match`, {
        method: 'POST',
        headers: {
          ...buildHeaders(),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          startDate: conciliacaoBankFilters.startDate,
          endDate: conciliacaoBankFilters.endDate,
          toleranceAmount: conciliacaoAutoParams.toleranceAmount,
          maxDayDiff: conciliacaoAutoParams.maxDayDiff,
          overwriteExisting: conciliacaoAutoParams.overwriteExisting,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) throw new Error(json?.error || 'Falha ao executar conciliação automática');
      notify('success', `${json?.message || 'Conciliação automática concluída'} (${json?.matched || 0} match(es)).`);
      await fetchConciliacaoBancaria();
    } catch (error: unknown) {
      notify('error', `Erro no auto-match: ${getErrorMessage(error)}`);
    } finally {
      setConciliacaoBankLoading(false);
    }
  };

  const runManualMatchConciliacao = async () => {
    if (!token) return;
    if (!conciliacaoManual.extratoId || !conciliacaoManual.contaId) {
      notify('error', 'Selecione o lançamento de extrato e a conta paga.');
      return;
    }
    setConciliacaoBankLoading(true);
    try {
      const res = await fetch(`${api}/financeiro/conciliacao-bancaria/manual-match`, {
        method: 'POST',
        headers: {
          ...buildHeaders(),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          extratoId: conciliacaoManual.extratoId,
          contaId: conciliacaoManual.contaId,
          note: conciliacaoManual.note,
          force: conciliacaoManual.force,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) throw new Error(json?.error || 'Falha ao registrar match manual');
      notify('success', json?.message || 'Match manual registrado.');
      await fetchConciliacaoBancaria();
    } catch (error: unknown) {
      notify('error', `Erro no match manual: ${getErrorMessage(error)}`);
    } finally {
      setConciliacaoBankLoading(false);
    }
  };

  const exportConciliacaoBancariaXlsx = async () => {
    if (!token) return;
    if (!conciliacaoBankRows.length) {
      notify('error', 'Nenhuma linha de conciliação bancária para exportar.');
      return;
    }
    setConciliacaoBankLoading(true);
    try {
      const rows = conciliacaoBankRows.map((row) => ({
        data: row.txDate,
        descricao: row.description,
        direcao: row.direction,
        valor: row.amount,
        documento: row.documentRef || '',
        status: row.matchedContaId ? 'MATCHED' : 'UNMATCHED',
        contaId: row.matchedContaId || '',
        score: row.matchScore || 0,
        regra: row.matchRule || '',
      }));

      await exportCustomXlsx(
        token,
        {
          reportTitle: 'Auditoria da Conciliacao Bancaria',
          data: rows,
        },
        `conciliacao_bancaria_${conciliacaoBankFilters.startDate}_${conciliacaoBankFilters.endDate}.xlsx`
      );
      notify('success', 'XLSX de auditoria da conciliação bancária exportado.');
    } catch (error: unknown) {
      notify('error', `Erro ao exportar conciliação bancária: ${getErrorMessage(error)}`);
    } finally {
      setConciliacaoBankLoading(false);
    }
  };

  const createConta = async (kindOverride?: 'RECEBER' | 'PAGAR') => {
    if (!token) {
      notify('error', 'Sessão expirada. Faça login novamente.');
      return;
    }
    if (!newConta.description.trim() || !newConta.amount || !newConta.dueDate) {
      notify('error', 'Preencha Descrição, valor e vencimento da conta.');
      return;
    }
    setContasLoading(true);
    try {
      const payload = {
        ...newConta,
        kind: kindOverride || newConta.kind,
      };

      const res = await fetch(`${api}/financeiro/contas`, {
        method: 'POST',
        headers: {
          ...buildHeaders(),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Falha ao cadastrar conta');

      notify(
        'success',
        payload.kind === 'RECEBER'
          ? 'Conta a receber cadastrada com sucesso.'
          : 'Conta a pagar cadastrada com sucesso.'
      );
      setNewConta((prev) => ({
        ...prev,
        description: '',
        counterparty: '',
        category: '',
        accountId: '',
        costCenterId: '',
        amount: '',
        notes: '',
      }));
      await fetchContas();
    } catch (error: unknown) {
      notify('error', `Erro ao cadastrar conta: ${getErrorMessage(error)}`);
    } finally {
      setContasLoading(false);
    }
  };

  const createPlanoConta = async () => {
    if (!token) {
      notify('error', 'Sessão expirada. Faça login novamente.');
      return;
    }
    if (!newPlanoConta.name.trim()) {
      notify('error', 'Preencha o nome do plano de contas.');
      return;
    }
    setContasLoading(true);
    try {
      const res = await fetch(`${api}/financeiro/plano-contas`, {
        method: 'POST',
        headers: {
          ...buildHeaders(),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ ...newPlanoConta, code: nextPlanoCode }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Falha ao criar plano de contas');
      notify('success', 'Plano de contas cadastrado.');
      setNewPlanoConta({ code: '', name: '', kind: 'RECEBER', parentId: '', isActive: true });
      await fetchContas();
    } catch (error: unknown) {
      notify('error', `Erro no plano de contas: ${getErrorMessage(error)}`);
    } finally {
      setContasLoading(false);
    }
  };

  const createCentroCusto = async () => {
    if (!token) {
      notify('error', 'Sessão expirada. Faça login novamente.');
      return;
    }
    if (!newCentroCusto.name.trim()) {
      notify('error', 'Preencha o nome do centro de custo.');
      return;
    }
    setContasLoading(true);
    try {
      const res = await fetch(`${api}/financeiro/centros-custo`, {
        method: 'POST',
        headers: {
          ...buildHeaders(),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ ...newCentroCusto, code: nextCentroCode }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Falha ao criar centro de custo');
      notify('success', 'Centro de custo cadastrado.');
      setNewCentroCusto({ code: '', name: '', description: '', isActive: true });
      await fetchContas();
    } catch (error: unknown) {
      notify('error', `Erro no centro de custo: ${getErrorMessage(error)}`);
    } finally {
      setContasLoading(false);
    }
  };

  const createCategoriaFinanceira = async () => {
    if (!token) {
      notify('error', 'Sessão expirada. Faça login novamente.');
      return;
    }
    if (!categoriaFeatureAvailable) {
      notify('error', 'Cadastro de categoria financeira indisponivel: backend sem rota /financeiro/categorias.');
      return;
    }
    if (!newCategoriaFinanceira.name.trim()) {
      notify('error', 'Preencha o nome da categoria financeira.');
      return;
    }
    setContasLoading(true);
    try {
      const res = await fetch(`${api}/financeiro/categorias`, {
        method: 'POST',
        headers: {
          ...buildHeaders(),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ ...newCategoriaFinanceira, code: nextCategoriaCode }),
      });
      const json = await res.json().catch(() => ({ error: 'Resposta inválida' }));
      if (res.status === 404) {
        setCategoriaFeatureAvailable(false);
        throw new Error('Rota /financeiro/categorias não encontrada no backend em execução.');
      }
      if (!res.ok) throw new Error(json.error || 'Falha ao criar categoria financeira');
      notify('success', 'Categoria financeira cadastrada.');
      setNewCategoriaFinanceira({ name: '', description: '', isActive: true });
      await fetchContas();
    } catch (error: unknown) {
      notify('error', `Erro na categoria financeira: ${getErrorMessage(error)}`);
    } finally {
      setContasLoading(false);
    }
  };

  const createLancamentoManual = async () => {
    if (!token) {
      notify('error', 'Sessão expirada. Faça login novamente.');
      return;
    }
    if (!newLancamento.description.trim() || !newLancamento.amount || !newLancamento.dueDate) {
      notify('error', 'Preencha descrição, valor e vencimento do lançamento.');
      return;
    }
    setContasLoading(true);
    try {
      const res = await fetch(`${api}/financeiro/lancamentos`, {
        method: 'POST',
        headers: {
          ...buildHeaders(),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(newLancamento),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Falha ao criar lançamento manual');
      notify('success', 'Lançamento manual criado e vinculado.');
      setNewLancamento((prev) => ({
        ...prev,
        description: '',
        counterparty: '',
        category: '',
        accountId: '',
        costCenterId: '',
        amount: '',
        notes: '',
      }));
      await fetchContas();
    } catch (error: unknown) {
      notify('error', `Erro ao criar lançamento: ${getErrorMessage(error)}`);
    } finally {
      setContasLoading(false);
    }
  };

  const saveBudget = async () => {
    if (!token) {
      notify('error', 'Sessão expirada. Faça login novamente.');
      return;
    }
    if (!newBudget.plannedAmount) {
      notify('error', 'Informe o valor planejado.');
      return;
    }
    setContasLoading(true);
    try {
      const res = await fetch(`${api}/financeiro/orcamento`, {
        method: 'POST',
        headers: {
          ...buildHeaders(),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          year: Number(budgetPeriod.year),
          month: Number(budgetPeriod.month),
          kind: newBudget.kind,
          accountId: newBudget.accountId || null,
          costCenterId: newBudget.costCenterId || null,
          plannedAmount: newBudget.plannedAmount,
          notes: newBudget.notes,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Falha ao salvar orçamento');
      notify('success', 'Orçamento salvo.');
      setNewBudget((prev) => ({ ...prev, plannedAmount: '', notes: '' }));
      await fetchContas();
    } catch (error: unknown) {
      notify('error', `Erro no orçamento: ${getErrorMessage(error)}`);
    } finally {
      setContasLoading(false);
    }
  };

  const closeMonth = async () => {
    if (!token) return;
    setContasLoading(true);
    try {
      const res = await fetch(`${api}/financeiro/fechamento/close`, {
        method: 'POST',
        headers: {
          ...buildHeaders(),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          year: Number(budgetPeriod.year),
          month: Number(budgetPeriod.month),
          notes: closeNotes,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Falha ao fechar período');
      notify('success', json.message || 'Período fechado.');
      await fetchContas();
    } catch (error: unknown) {
      notify('error', `Erro no fechamento: ${getErrorMessage(error)}`);
    } finally {
      setContasLoading(false);
    }
  };

  const reopenMonth = async () => {
    if (!token) return;
    setContasLoading(true);
    try {
      const res = await fetch(`${api}/financeiro/fechamento/reopen`, {
        method: 'POST',
        headers: {
          ...buildHeaders(),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          year: Number(budgetPeriod.year),
          month: Number(budgetPeriod.month),
          notes: closeNotes,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Falha ao reabrir período');
      notify('success', json.message || 'Período reaberto.');
      await fetchContas();
    } catch (error: unknown) {
      notify('error', `Erro na reabertura: ${getErrorMessage(error)}`);
    } finally {
      setContasLoading(false);
    }
  };

  const registerCollectionContact = async () => {
    if (!token) return;
    if (!cobrancaContato.contaId || !cobrancaContato.note.trim()) {
      notify('error', 'Selecione a conta e informe a observação de contato.');
      return;
    }
    setContasLoading(true);
    try {
      const res = await fetch(`${api}/financeiro/cobranca/receber/${encodeURIComponent(cobrancaContato.contaId)}/registrar-contato`, {
        method: 'POST',
        headers: {
          ...buildHeaders(),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          channel: cobrancaContato.channel,
          note: cobrancaContato.note,
          nextActionDate: cobrancaContato.nextActionDate || undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Falha ao registrar contato');
      notify('success', 'Contato de cobrança registrado.');
      setCobrancaContato((prev) => ({ ...prev, note: '', nextActionDate: '' }));
      await fetchContas();
    } catch (error: unknown) {
      notify('error', `Erro na cobrança: ${getErrorMessage(error)}`);
    } finally {
      setContasLoading(false);
    }
  };

  const marcarContaComoPaga = async (id: string) => {
    if (!token) {
      notify('error', 'Sessão expirada. Faça login novamente.');
      return;
    }
    setContasLoading(true);
    try {
      const res = await fetch(`${api}/financeiro/contas/${id}/pay`, {
        method: 'PATCH',
        headers: {
          ...buildHeaders(),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({}),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Falha ao baixar conta');
      notify('success', 'Conta baixada.');
      await fetchContas();
    } catch (error: unknown) {
      notify('error', `Erro ao baixar conta: ${getErrorMessage(error)}`);
    } finally {
      setContasLoading(false);
    }
  };

  const atualizarStatusConta = async (id: string, status: 'ABERTO' | 'CANCELADO' | 'VENCIDO') => {
    if (!token) {
      notify('error', 'Sessão expirada. Faça login novamente.');
      return;
    }
    setContasLoading(true);
    try {
      const res = await fetch(`${api}/financeiro/contas/${id}/status`, {
        method: 'PATCH',
        headers: {
          ...buildHeaders(),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ status }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Falha ao atualizar status');
      notify('success', 'Status da conta atualizado.');
      await fetchContas();
    } catch (error: unknown) {
      notify('error', `Erro ao atualizar status: ${getErrorMessage(error)}`);
    } finally {
      setContasLoading(false);
    }
  };

  const exportarContasXlsx = async () => {
    if (!token) {
      notify('error', 'Sessão expirada. Faça login novamente.');
      return;
    }
    if (!contasData?.rows?.length) {
      notify('error', 'Carregue contas/fluxo antes de exportar.');
      return;
    }
    setContasLoading(true);
    try {
      const effectiveKind = forcedKindByRoute || contaFilters.kind;
      const rows = contasData.rows.map((row) => ({
        tipo: row.kind,
        descricao: row.description,
        contraparte: row.counterparty || '',
        categoria: row.category || '',
        status: row.status,
        valor: row.amount,
        vencimento: row.dueDate,
        pagoEm: row.paidAt || '',
        valorPago: row.paidAmount || 0,
        origem: row.sourceType,
      }));

      const stamp = new Date().toISOString().slice(0, 10);
      const reportTitle =
        effectiveKind === 'RECEBER'
          ? 'Contas a Receber'
          : effectiveKind === 'PAGAR'
          ? 'Contas a Pagar'
          : 'Contas Financeiras';
      const filename =
        effectiveKind === 'RECEBER'
          ? `financeiro_contas_receber_${stamp}.xlsx`
          : effectiveKind === 'PAGAR'
          ? `financeiro_contas_pagar_${stamp}.xlsx`
          : `financeiro_contas_${stamp}.xlsx`;
      await exportCustomXlsx(token, { reportTitle, data: rows }, filename);
      notify(
        'success',
        effectiveKind === 'RECEBER'
          ? 'XLSX de contas a receber exportado.'
          : effectiveKind === 'PAGAR'
          ? 'XLSX de contas a pagar exportado.'
          : 'XLSX de contas exportado.'
      );
    } catch (error: unknown) {
      notify('error', `Erro ao exportar XLSX: ${getErrorMessage(error)}`);
    } finally {
      setContasLoading(false);
    }
  };

  const exportarContasPdf = async () => {
    if (!token) {
      notify('error', 'Sessão expirada. Faça login novamente.');
      return;
    }
    if (!contasData?.rows?.length) {
      notify('error', 'Carregue contas/fluxo antes de exportar.');
      return;
    }
    setContasLoading(true);
    try {
      const effectiveKind = forcedKindByRoute || contaFilters.kind;
      const rows = contasData.rows.map((row) => ({
        tipo: row.kind,
        descricao: row.description,
        contraparte: row.counterparty || '',
        categoria: row.category || '',
        status: row.status,
        valor: row.amount,
        vencimento: row.dueDate,
        pagoEm: row.paidAt || '',
        valorPago: row.paidAmount || 0,
        origem: row.sourceType,
      }));
      const stamp = new Date().toISOString().slice(0, 10);
      const reportTitle =
        effectiveKind === 'RECEBER'
          ? 'Contas a Receber'
          : effectiveKind === 'PAGAR'
          ? 'Contas a Pagar'
          : 'Contas Financeiras';
      const filename =
        effectiveKind === 'RECEBER'
          ? `financeiro_contas_receber_${stamp}.pdf`
          : effectiveKind === 'PAGAR'
          ? `financeiro_contas_pagar_${stamp}.pdf`
          : `financeiro_contas_${stamp}.pdf`;
      await exportCustomPdf(
        token,
        {
          reportTitle,
          startDate: contaFilters.startDate,
          endDate: contaFilters.endDate,
          data: rows,
        },
        filename
      );
      notify(
        'success',
        effectiveKind === 'RECEBER'
          ? 'PDF de contas a receber exportado.'
          : effectiveKind === 'PAGAR'
          ? 'PDF de contas a pagar exportado.'
          : 'PDF de contas exportado.'
      );
    } catch (error: unknown) {
      notify('error', `Erro ao exportar PDF: ${getErrorMessage(error)}`);
    } finally {
      setContasLoading(false);
    }
  };

  const exportConciliacaoBancariaPdf = async () => {
    if (!token) return;
    if (!conciliacaoBankRows.length) {
      notify('error', 'Nenhuma linha de conciliação bancária para exportar.');
      return;
    }
    setConciliacaoBankLoading(true);
    try {
      const rows = conciliacaoBankRows.map((row) => ({
        data: row.txDate,
        descricao: row.description,
        direcao: row.direction,
        valor: row.amount,
        documento: row.documentRef || '',
        status: row.matchedContaId ? 'MATCHED' : 'UNMATCHED',
        contaId: row.matchedContaId || '',
        score: row.matchScore || 0,
        regra: row.matchRule || '',
      }));
      await exportCustomPdf(
        token,
        {
          reportTitle: 'Auditoria da Conciliacao Bancaria',
          startDate: conciliacaoBankFilters.startDate,
          endDate: conciliacaoBankFilters.endDate,
          data: rows,
        },
        `conciliacao_bancaria_${conciliacaoBankFilters.startDate}_${conciliacaoBankFilters.endDate}.pdf`
      );
      notify('success', 'PDF de auditoria da conciliação bancária exportado.');
    } catch (error: unknown) {
      notify('error', `Erro ao exportar conciliação bancária em PDF: ${getErrorMessage(error)}`);
    } finally {
      setConciliacaoBankLoading(false);
    }
  };

  const exportDrePdf = async () => {
    if (!token) {
      notify('error', 'Sessão expirada. Faça login novamente.');
      return;
    }
    if (!dreData) {
      notify('error', 'Gere o DRE antes de exportar.');
      return;
    }
    setDreLoading(true);
    try {
      const rows: Array<Record<string, unknown>> = [
        {
          secao: 'Resumo',
          receitaBruta: dreData.summary.grossRevenue,
          cancelamentos: dreData.summary.cancellationsValue,
          receitaLiquida: dreData.summary.netRevenue,
          ingressosVendidos: dreData.summary.ticketsSold,
          pedidosPagos: dreData.summary.paidOrders,
          pedidosCancelados: dreData.summary.canceledOrders,
          ticketMedio: dreData.summary.avgTicket,
          resultadoOperacional: dreData.summary.netOperationalResult,
          margemLiquidaPct: dreData.summary.netMarginPct,
        },
      ];
      dreData.topTickets.forEach((ticket) => {
        rows.push({
          secao: 'Top ingressos',
          ingresso: ticket.ticketName,
          categoria: ticket.category,
          quantidade: ticket.quantity,
          faturamento: ticket.gross,
        });
      });
      await exportCustomPdf(
        token,
        {
          reportTitle: 'DRE Operacional',
          startDate: dreFilters.startDate,
          endDate: dreFilters.endDate,
          data: rows,
        },
        `dre_bilheteria_${new Date().toISOString().slice(0, 10)}.pdf`
      );
      notify('success', 'DRE PDF exportado.');
    } catch (error: unknown) {
      notify('error', `Erro ao exportar DRE PDF: ${getErrorMessage(error)}`);
    } finally {
      setDreLoading(false);
    }
  };

  const exportPdf = async () => {
    if (!token) {
      notify('error', 'Sessão expirada. Faça login novamente.');
      return;
    }
    if (!data?.rows?.length) {
      notify('error', 'Consulte a conciliação antes de exportar.');
      return;
    }
    setLoading(true);
    try {
      const rows = data.rows.map((row) => ({
        pedido: row.orderId,
        metodo: row.method,
        valor: row.amount,
        statusDB: row.dbStatus,
        criadoEm: row.createdAt,
        conciliacao: row.reconciliationStatus,
        lote: row.batchId,
        nsu: row.nsu || '',
        autorizacao: row.authorizationCode || '',
        statusProvedor: row.providerStatus || '',
      }));
      await exportCustomPdf(
        token,
        {
          reportTitle: 'Conciliacao Financeira',
          startDate: filters.startDate,
          endDate: filters.endDate,
          data: rows,
        },
        `conciliacao_financeira_${new Date().toISOString().slice(0, 10)}.pdf`
      );
      notify('success', 'PDF exportado.');
    } catch (error: unknown) {
      notify('error', `Erro ao exportar PDF: ${getErrorMessage(error)}`);
    } finally {
      setLoading(false);
    }
  };

  const filteredRows = useMemo(() => {
    if (!data) return [];
    return data.rows.filter((row) => {
      const orderMatch = search.orderId
        ? row.orderId.toLowerCase().includes(search.orderId.toLowerCase())
        : true;
      const nsuValue = `${row.nsu || ''} ${row.authorizationCode || ''}`.toLowerCase();
      const nsuMatch = search.nsu ? nsuValue.includes(search.nsu.toLowerCase()) : true;
      const txValue =
        `${row.paymentTransactionId || ''} ${row.dbTransactionId} ${row.providerTransactionId || ''}`.toLowerCase();
      const txMatch = search.transactionId
        ? txValue.includes(search.transactionId.toLowerCase())
        : true;
      return orderMatch && nsuMatch && txMatch;
    });
  }, [data, search]);

  const contasReceberRows = useMemo(
    () => (contasData?.rows || []).filter((row) => row.kind === 'RECEBER'),
    [contasData]
  );

  const contasPagarRows = useMemo(
    () => (contasData?.rows || []).filter((row) => row.kind === 'PAGAR'),
    [contasData]
  );
  const contasPagasRows = useMemo(
    () => (contasData?.rows || []).filter((row) => row.status === 'PAGO'),
    [contasData]
  );
  const selectedExtratoRow = useMemo(
    () => conciliacaoBankRows.find((row) => row.id === conciliacaoManual.extratoId) || null,
    [conciliacaoBankRows, conciliacaoManual.extratoId]
  );
  const contasPagasCandidatas = useMemo(() => {
    const expectedKind =
      selectedExtratoRow?.direction === 'IN'
        ? 'RECEBER'
        : selectedExtratoRow?.direction === 'OUT'
        ? 'PAGAR'
        : '';
    return contasPagasRows.filter((row) => (expectedKind ? row.kind === expectedKind : true));
  }, [contasPagasRows, selectedExtratoRow]);
  const sugestoesMatchManual = useMemo<ConciliacaoManualSuggestion[]>(() => {
    if (!selectedExtratoRow) return [];
    const targetAmount = Number(selectedExtratoRow.amount || 0);
    const targetDay = new Date(selectedExtratoRow.txDate);
    targetDay.setHours(0, 0, 0, 0);

    return contasPagasCandidatas
      .map((row) => {
        const paidValue = Number(row.paidAmount ?? row.amount ?? 0);
        const amountDiff = Math.abs(paidValue - targetAmount);
        const rowDay = new Date(row.paidAt || row.dueDate);
        rowDay.setHours(0, 0, 0, 0);
        const dayDiff = Math.abs(Math.round((rowDay.getTime() - targetDay.getTime()) / (24 * 60 * 60 * 1000)));
        const docBonus =
          selectedExtratoRow.documentRef && row.description.toLowerCase().includes(selectedExtratoRow.documentRef.toLowerCase())
            ? 12
            : 0;
        const score = Math.max(
          0,
          Number((100 - amountDiff * 100 - dayDiff * 6 + docBonus).toFixed(2))
        );
        let reason = 'Compatibilidade por valor e data';
        if (docBonus > 0) reason = 'Documento de referência encontrado na descrição da conta';
        else if (amountDiff <= 0.01 && dayDiff <= 1) reason = 'Match forte por valor e data';
        else if (amountDiff <= 1 && dayDiff <= 2) reason = 'Match provável com pequena divergência';
        return { contaId: row.id, score, reason, amountDiff: Number(amountDiff.toFixed(2)), dayDiff, row };
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, 5);
  }, [selectedExtratoRow, contasPagasCandidatas]);
  const conciliacaoExceptionStats = useMemo(() => {
    const total = conciliacaoBankRows.length;
    const pendentes = conciliacaoBankRows.filter((row) => !row.matchedContaId).length;
    const semDocumento = conciliacaoBankRows.filter((row) => !row.documentRef).length;
    const matchManual = conciliacaoBankRows.filter((row) => row.manualMatch).length;
    const matchFraco = conciliacaoBankRows.filter((row) => row.matchScore !== null && row.matchScore < 80).length;
    return { total, pendentes, semDocumento, matchManual, matchFraco };
  }, [conciliacaoBankRows]);

  const tendenciaD30 = useMemo(() => {
    if (!fluxoData?.rows?.length) {
      return {
        receber: [] as Array<{ day: string; value: number }>,
        pagar: [] as Array<{ day: string; value: number }>,
        saldoAcumulado: [] as Array<{ day: string; value: number }>,
        receberTotal: 0,
        pagarTotal: 0,
        receberAvg: 0,
        pagarAvg: 0,
        receberPico: null as { day: string; value: number } | null,
        pagarPico: null as { day: string; value: number } | null,
        saldoFinal: 0,
        saldoMin: 0,
        saldoMax: 0,
        saldoCritico: null as { day: string; value: number } | null,
        saldoDiasNegativos: 0,
      };
    }

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const end = new Date(today);
    end.setDate(end.getDate() + 30);

    const rows = fluxoData.rows
      .filter((row) => {
        const d = new Date(row.day);
        d.setHours(0, 0, 0, 0);
        return d >= today && d <= end;
      })
      .sort((a, b) => a.day.localeCompare(b.day));

    const receber = rows.map((row) => ({ day: row.day, value: row.projectedReceber }));
    const pagar = rows.map((row) => ({ day: row.day, value: row.projectedPagar }));
    let runningSaldo = 0;
    const saldoAcumulado = rows.map((row) => {
      runningSaldo += row.projectedReceber - row.projectedPagar;
      return { day: row.day, value: runningSaldo };
    });

    const receberTotal = receber.reduce((acc, item) => acc + item.value, 0);
    const pagarTotal = pagar.reduce((acc, item) => acc + item.value, 0);
    const receberAvg = receber.length ? receberTotal / receber.length : 0;
    const pagarAvg = pagar.length ? pagarTotal / pagar.length : 0;

    const receberPico = receber.length
      ? receber.reduce((max, item) => (item.value > max.value ? item : max), receber[0])
      : null;
    const pagarPico = pagar.length
      ? pagar.reduce((max, item) => (item.value > max.value ? item : max), pagar[0])
      : null;
    const saldoFinal = saldoAcumulado.length ? saldoAcumulado[saldoAcumulado.length - 1].value : 0;
    const saldoMin = saldoAcumulado.length
      ? saldoAcumulado.reduce((min, item) => (item.value < min ? item.value : min), saldoAcumulado[0].value)
      : 0;
    const saldoMax = saldoAcumulado.length
      ? saldoAcumulado.reduce((max, item) => (item.value > max ? item.value : max), saldoAcumulado[0].value)
      : 0;
    const saldoCritico = saldoAcumulado.length
      ? saldoAcumulado.reduce((min, item) => (item.value < min.value ? item : min), saldoAcumulado[0])
      : null;
    const saldoDiasNegativos = saldoAcumulado.filter((item) => item.value < 0).length;

    return {
      receber,
      pagar,
      saldoAcumulado,
      receberTotal,
      pagarTotal,
      receberAvg,
      pagarAvg,
      receberPico,
      pagarPico,
      saldoFinal,
      saldoMin,
      saldoMax,
      saldoCritico,
      saldoDiasNegativos,
    };
  }, [fluxoData]);

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const pagedRows = filteredRows.slice(
    (currentPage - 1) * pageSize,
    currentPage * pageSize
  );
  const views: Array<{ id: FinanceView; label: string }> = [
    { id: 'visao', label: 'Visão Executiva' },
    { id: 'contas', label: 'Contas & Fluxo' },
    { id: 'conciliacao', label: 'Conciliação' },
    { id: 'dre', label: 'DRE' },
    { id: 'snapshots', label: 'Snapshots' },
    { id: 'scheduler', label: 'Scheduler' },
  ];
  const contasTabs = useMemo<Array<{ id: ContasSubView; label: string }>>(() => {
    if (contasRouteMode === 'receber') {
      return [
        { id: 'receber', label: `Contas a Receber (${contasReceberRows.length})` },
        { id: 'fluxo', label: `Fluxo Diário (${fluxoData?.rows?.length || 0})` },
      ];
    }
    if (contasRouteMode === 'pagar') {
      return [
        { id: 'pagar', label: `Contas a Pagar (${contasPagarRows.length})` },
        { id: 'fluxo', label: `Fluxo Diário (${fluxoData?.rows?.length || 0})` },
      ];
    }
    if (contasRouteMode === 'fluxo') {
      return [
        { id: 'fluxo', label: `Fluxo Diário (${fluxoData?.rows?.length || 0})` },
        { id: 'receber', label: `Contas a Receber (${contasReceberRows.length})` },
        { id: 'pagar', label: `Contas a Pagar (${contasPagarRows.length})` },
        { id: 'estrutura', label: 'Estrutura Financeira' },
      ];
    }
    if (contasRouteMode === 'estrutura') {
      return [
        { id: 'estrutura', label: 'Estrutura Financeira' },
        { id: 'receber', label: `Contas a Receber (${contasReceberRows.length})` },
        { id: 'pagar', label: `Contas a Pagar (${contasPagarRows.length})` },
        { id: 'fluxo', label: `Fluxo Diário (${fluxoData?.rows?.length || 0})` },
      ];
    }
    return [
      { id: 'resumo', label: 'Resumo Executivo' },
      { id: 'receber', label: `Contas a Receber (${contasReceberRows.length})` },
      { id: 'pagar', label: `Contas a Pagar (${contasPagarRows.length})` },
      { id: 'fluxo', label: `Fluxo Diário (${fluxoData?.rows?.length || 0})` },
      { id: 'estrutura', label: 'Estrutura Financeira' },
    ];
  }, [contasRouteMode, contasReceberRows.length, contasPagarRows.length, fluxoData?.rows?.length]);

  const nextPlanoCode = useMemo(() => {
    const prefix = newPlanoConta.kind === 'RECEBER' ? 'PCR' : 'PCP';
    const rows = (planoContasData?.rows || []).filter((row) =>
      (row.code || '').toUpperCase().startsWith(`${prefix}-`)
    );
    let max = 0;
    for (const row of rows) {
      const suffix = (row.code || '').slice(prefix.length + 1);
      if (!/^\d+$/.test(suffix)) continue;
      const value = Number(suffix);
      if (value > max) max = value;
    }
    return `${prefix}-${String(max + 1).padStart(4, '0')}`;
  }, [newPlanoConta.kind, planoContasData]);

  const nextCentroCode = useMemo(() => {
    const prefix = 'CC';
    const rows = (centrosCustoData?.rows || []).filter((row) =>
      (row.code || '').toUpperCase().startsWith(`${prefix}-`)
    );
    let max = 0;
    for (const row of rows) {
      const suffix = (row.code || '').slice(prefix.length + 1);
      if (!/^\d+$/.test(suffix)) continue;
      const value = Number(suffix);
      if (value > max) max = value;
    }
    return `${prefix}-${String(max + 1).padStart(4, '0')}`;
  }, [centrosCustoData]);

  const nextCategoriaCode = useMemo(() => {
    const prefix = 'CAT';
    const rows = (categoriasData?.rows || []).filter((row) =>
      (row.code || '').toUpperCase().startsWith(`${prefix}-`)
    );
    let max = 0;
    for (const row of rows) {
      const suffix = (row.code || '').slice(prefix.length + 1);
      if (!/^\d+$/.test(suffix)) continue;
      const value = Number(suffix);
      if (value > max) max = value;
    }
    return `${prefix}-${String(max + 1).padStart(4, '0')}`;
  }, [categoriasData]);
  const journeySteps = [
    {
      id: 'diagnostico',
      title: '1. Diagnóstico',
      subtitle: 'Revisar KPIs, risco D+30 e caixa projetado.',
      target: 'resumo' as ContasSubView,
      deadlineHour: 10,
      deadlineLabel: 'até 10:00',
    },
    {
      id: 'receita',
      title: '2. Receita',
      subtitle: 'Priorizar contas a receber vencidas e críticas.',
      target: 'receber' as ContasSubView,
      deadlineHour: 14,
      deadlineLabel: 'até 14:00',
    },
    {
      id: 'desembolso',
      title: '3. Desembolso',
      subtitle: 'Ordenar pagamentos por vencimento e impacto.',
      target: 'pagar' as ContasSubView,
      deadlineHour: 17,
      deadlineLabel: 'até 17:00',
    },
    {
      id: 'governanca',
      title: '4. Governança',
      subtitle: 'Atualizar orçamento, centros, plano e fechamento.',
      target: 'estrutura' as ContasSubView,
      deadlineHour: 19,
      deadlineLabel: 'até 19:00',
    },
  ] as const;
  const journeyStorageKey = useMemo(() => {
    const today = new Date().toISOString().slice(0, 10);
    return `financeiro_jornada_${today}`;
  }, []);
  const journeyAlertedStorageKey = useMemo(() => {
    const today = new Date().toISOString().slice(0, 10);
    return `financeiro_jornada_alerted_${today}`;
  }, []);
  const [journeyDone, setJourneyDone] = useState<Record<string, boolean>>({});
  const [journeyAlerted, setJourneyAlerted] = useState<Record<string, boolean>>({});
  const [journeyHot, setJourneyHot] = useState<Record<string, boolean>>({});
  const [nowTick, setNowTick] = useState(() => Date.now());
  const journeyProgress = useMemo(() => {
    const total = journeySteps.length;
    const done = journeySteps.filter((step) => journeyDone[step.id]).length;
    return {
      total,
      done,
      pct: total > 0 ? Math.round((done / total) * 100) : 0,
    };
  }, [journeyDone]);
  const nowHour = useMemo(() => {
    const d = new Date(nowTick);
    return d.getHours() + d.getMinutes() / 60;
  }, [nowTick]);
  const delayedSteps = useMemo(
    () => journeySteps.filter((step) => !journeyDone[step.id] && nowHour >= step.deadlineHour),
    [journeyDone, nowHour]
  );

  const toggleJourneyStep = (id: string) => {
    setJourneyDone((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const playSoftDelayAlert = () => {
    if (!hasUserGesture) return;
    try {
      const browserWindow = window as Window & {
        AudioContext?: typeof AudioContext;
        webkitAudioContext?: typeof AudioContext;
      };
      const AudioCtor = browserWindow.AudioContext || browserWindow.webkitAudioContext;
      if (!AudioCtor) return;
      const audioCtx = new AudioCtor();
      const oscillator = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      oscillator.type = 'sine';
      oscillator.frequency.value = 880;
      gain.gain.value = 0.02;
      oscillator.connect(gain);
      gain.connect(audioCtx.destination);
      oscillator.start();
      oscillator.stop(audioCtx.currentTime + 0.12);
    } catch {
      // navegador pode bloquear áudio automático
    }
  };

  useEffect(() => {
    const unlock = () => setHasUserGesture(true);
    window.addEventListener('pointerdown', unlock, { once: true });
    window.addEventListener('keydown', unlock, { once: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);

  const resetJourneyDay = () => {
    const reset = Object.fromEntries(journeySteps.map((step) => [step.id, false]));
    setJourneyDone(reset);
    setJourneyAlerted(reset);
    setJourneyHot(reset);
  };

  useEffect(() => {
    if (token) {
      fetchSnapshotHistory().catch(() => undefined);
      fetchSchedulerStatus().catch(() => undefined);
      fetchContas().catch(() => undefined);
      const interval = setInterval(() => {
        fetchSchedulerStatus().catch(() => undefined);
      }, 60000);
      return () => clearInterval(interval);
    }
  }, [token]);

  useEffect(() => {
    if (token) {
      fetchContas().catch(() => undefined);
    }
  }, [budgetPeriod.year, budgetPeriod.month]);

  useEffect(() => {
    const reset = Object.fromEntries(journeySteps.map((step) => [step.id, false]));
    try {
      const raw = localStorage.getItem(journeyStorageKey);
      if (!raw) {
        setJourneyDone(reset);
        return;
      }
      const parsed = JSON.parse(raw) as Record<string, boolean>;
      setJourneyDone({ ...reset, ...parsed });
    } catch {
      setJourneyDone(reset);
    }
  }, [journeyStorageKey]);

  useEffect(() => {
    try {
      localStorage.setItem(journeyStorageKey, JSON.stringify(journeyDone));
    } catch {
      // ignore localStorage errors
    }
  }, [journeyDone, journeyStorageKey]);

  useEffect(() => {
    const reset = Object.fromEntries(journeySteps.map((step) => [step.id, false]));
    try {
      const raw = localStorage.getItem(journeyAlertedStorageKey);
      if (!raw) {
        setJourneyAlerted(reset);
        return;
      }
      const parsed = JSON.parse(raw) as Record<string, boolean>;
      setJourneyAlerted({ ...reset, ...parsed });
    } catch {
      setJourneyAlerted(reset);
    }
  }, [journeyAlertedStorageKey]);

  useEffect(() => {
    try {
      localStorage.setItem(journeyAlertedStorageKey, JSON.stringify(journeyAlerted));
    } catch {
      // ignore localStorage errors
    }
  }, [journeyAlerted, journeyAlertedStorageKey]);

  useEffect(() => {
    const newDelayed = delayedSteps.filter((step) => !journeyAlerted[step.id]);
    if (newDelayed.length === 0) return;
    setJourneyAlerted((prev) => {
      const next = { ...prev };
      newDelayed.forEach((step) => {
        next[step.id] = true;
      });
      return next;
    });
    setJourneyHot((prev) => {
      const next = { ...prev };
      newDelayed.forEach((step) => {
        next[step.id] = true;
      });
      return next;
    });
    const timeout = window.setTimeout(() => {
      setJourneyHot((prev) => {
        const next = { ...prev };
        newDelayed.forEach((step) => {
          next[step.id] = false;
        });
        return next;
      });
    }, 8000);
    playSoftDelayAlert();
    const first = newDelayed[0];
    notify('error', `Etapa em atraso: ${first.title} (${first.deadlineLabel})`);
    return () => window.clearTimeout(timeout);
  }, [delayedSteps, journeyAlerted]);

  useEffect(() => {
    const timer = setInterval(() => setNowTick(Date.now()), 60000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (location.pathname.startsWith('/financeiro/contas')) {
      setActiveView('contas');
      if (location.pathname === '/financeiro/contas/receber') {
        setContasSubView('receber');
        setContaFilters((prev) => ({ ...prev, kind: 'RECEBER' }));
      } else if (location.pathname === '/financeiro/contas/pagar') {
        setContasSubView('pagar');
        setContaFilters((prev) => ({ ...prev, kind: 'PAGAR' }));
      } else if (location.pathname === '/financeiro/contas/fluxo') {
        setContasSubView('fluxo');
        setContaFilters((prev) => ({ ...prev, kind: '' }));
      } else if (location.pathname === '/financeiro/contas/estrutura') {
        setContasSubView('estrutura');
        setEstruturaTab('visao');
        setContaFilters((prev) => ({ ...prev, kind: '' }));
      } else if (location.pathname === '/financeiro/contas') {
        setContasSubView('resumo');
        setContaFilters((prev) => ({ ...prev, kind: '' }));
      }
      return;
    }
    if (location.pathname === '/financeiro/conciliacao' && activeView === 'contas') {
      setActiveView('visao');
    }
  }, [location.pathname, activeView]);

  useEffect(() => {
    if (!token) return;
    if (activeView !== 'contas') return;
    fetchContas().catch(() => undefined);
  }, [contasRouteMode]);

  useEffect(() => {
    setConciliacaoBankFilters((prev) => ({
      ...prev,
      startDate: contaFilters.startDate,
      endDate: contaFilters.endDate,
    }));
  }, [contaFilters.startDate, contaFilters.endDate]);

  useEffect(() => {
    if (!token) return;
    if (activeView !== 'contas') return;
    if (contasSubView !== 'estrutura') return;
    if (estruturaTab !== 'conciliacaoBancaria') return;
    fetchConciliacaoBancaria().catch(() => undefined);
  }, [
    token,
    activeView,
    contasSubView,
    estruturaTab,
    conciliacaoBankFilters.startDate,
    conciliacaoBankFilters.endDate,
    conciliacaoBankFilters.status,
  ]);

  const contaActiveFilterChips = useMemo(() => {
    const chips: string[] = [];
    if (contaFilters.startDate || contaFilters.endDate) {
      chips.push(`Periodo: ${contaFilters.startDate || '...'} ate ${contaFilters.endDate || '...'}`);
    }
    const effectiveKind = forcedKindByRoute || contaFilters.kind;
    if (effectiveKind === 'RECEBER') chips.push('Tipo: Receber');
    if (effectiveKind === 'PAGAR') chips.push('Tipo: Pagar');
    if (contaFilters.status) {
      const statusLabel: Record<string, string> = {
        ABERTO: 'Aberto',
        PAGO: 'Pago',
        VENCIDO: 'Vencido',
        CANCELADO: 'Cancelado',
      };
      chips.push(`Status: ${statusLabel[contaFilters.status] || contaFilters.status}`);
    }
    if (contaFilters.search.trim()) chips.push(`Busca: ${contaFilters.search.trim()}`);
    return chips;
  }, [contaFilters, forcedKindByRoute]);

  const conciliacaoBankActiveFilterChips = useMemo(() => {
    const chips: string[] = [];
    if (conciliacaoBankFilters.startDate || conciliacaoBankFilters.endDate) {
      chips.push(
        `Periodo: ${conciliacaoBankFilters.startDate || '...'} ate ${conciliacaoBankFilters.endDate || '...'}`
      );
    }
    if (conciliacaoBankFilters.status !== 'ALL') {
      chips.push(`Status: ${conciliacaoBankFilters.status === 'MATCHED' ? 'Conciliados' : 'Pendentes'}`);
    }
    if ((conciliacaoBankFilters.limit || '').trim()) {
      chips.push(`Limite: ${conciliacaoBankFilters.limit.trim()}`);
    }
    return chips;
  }, [conciliacaoBankFilters]);

  return (
    <div className="p-3 sm:p-4 md:p-6 space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-800">Financeiro ERP</h1>
        <p className="text-sm text-gray-500 mt-1">
          Painel financeiro modular: contas, fluxo de caixa, Conciliação, DRE, snapshots e scheduler.
        </p>
      </div>

      <CenteredNotice notice={notice} />

      <section className={`${card} space-y-4`}>
        <div className="overflow-x-auto pb-1">
          <div className="flex w-max min-w-full gap-2">
          {views.map((view) => (
            <button
              key={view.id}
              onClick={() => {
                if (view.id === 'contas') {
                  navigate('/financeiro/contas');
                  return;
                }
                if (view.id === 'conciliacao') {
                  navigate('/financeiro/conciliacao');
                  setActiveView('conciliacao');
                  return;
                }
                setActiveView(view.id);
              }}
              className={`px-4 py-2 rounded-lg text-sm font-semibold border transition-all ${
                activeView === view.id
                  ? 'bg-blue-600 text-white border-blue-600'
                  : 'bg-gray-50 text-gray-700 border-gray-300 hover:bg-gray-100'
              }`}
            >
              {view.label}
            </button>
          ))}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600">
          Acompanhe caixa, contas, conciliação e resultado em um único painel com visão operacional e executiva.
        </div>

        {activeView === 'visao' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-800 bg-gradient-to-r from-slate-900 via-slate-800 to-blue-900 text-white p-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="text-xs uppercase tracking-wide text-blue-200">Cockpit Executivo</p>
                <h2 className="text-xl font-bold">Financeiro de Alta Gestão</h2>
                <p className="text-sm text-slate-200 mt-1">
                  Resultado consolidado, risco de caixa e direcionamento estratégico da operação.
                </p>
              </div>
              <div className="flex flex-wrap gap-2 text-xs">
                <span className={`px-2 py-1 rounded border ${
                  autoData?.status === 'CRITICAL'
                    ? 'bg-red-500/20 border-red-300 text-red-100'
                    : autoData?.status === 'WARNING'
                    ? 'bg-amber-500/20 border-amber-300 text-amber-100'
                    : 'bg-emerald-500/20 border-emerald-300 text-emerald-100'
                }`}>
                  Conciliação: {autoData?.status || 'N/A'}
                </span>
                <span className="px-2 py-1 rounded border bg-blue-500/20 border-blue-300 text-blue-100">
                  Margem líquida: {dreData ? `${dreData.summary.netMarginPct.toFixed(2)}%` : 'N/A'}
                </span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 xl:grid-cols-6 gap-3 text-sm">
            <div className="rounded-lg border border-gray-200 p-3 bg-white">
              <p className="text-gray-500">Receita líquida</p>
              <p className="font-bold text-gray-900">{dreData ? `R$ ${dreData.summary.netRevenue.toFixed(2)}` : 'N/A'}</p>
            </div>
            <div className="rounded-lg border border-sky-200 p-3 bg-sky-50">
              <p className="text-sky-700">Resultado operacional</p>
              <p className={`font-bold ${dreData && dreData.summary.netOperationalResult < 0 ? 'text-red-700' : 'text-sky-800'}`}>
                {dreData ? `R$ ${dreData.summary.netOperationalResult.toFixed(2)}` : 'N/A'}
              </p>
            </div>
            <div className="rounded-lg border border-blue-200 p-3 bg-blue-50">
              <p className="text-blue-700">Caixa realizado</p>
              <p className={`font-bold ${fluxoData && fluxoData.totals.realizedNet < 0 ? 'text-red-700' : 'text-blue-800'}`}>
                {fluxoData ? `R$ ${fluxoData.totals.realizedNet.toFixed(2)}` : 'N/A'}
              </p>
            </div>
            <div className="rounded-lg border border-violet-200 p-3 bg-violet-50">
              <p className="text-violet-700">Caixa projetado</p>
              <p className={`font-bold ${fluxoData && fluxoData.totals.projectedNet < 0 ? 'text-red-700' : 'text-violet-800'}`}>
                {fluxoData ? `R$ ${fluxoData.totals.projectedNet.toFixed(2)}` : 'N/A'}
              </p>
            </div>
            <div className="rounded-lg border border-emerald-200 p-3 bg-emerald-50">
              <p className="text-emerald-700">A receber em aberto</p>
              <p className="font-bold text-emerald-800">
                R$ {contasResumoData?.summary.amounts.outstandingReceber.toFixed(2) || '0.00'}
              </p>
            </div>
            <div className="rounded-lg border border-rose-200 p-3 bg-rose-50">
              <p className="text-rose-700">A pagar em aberto</p>
              <p className="font-bold text-rose-800">
                R$ {contasResumoData?.summary.amounts.outstandingPagar.toFixed(2) || '0.00'}
              </p>
            </div>
          </div>

          {(autoData?.status === 'CRITICAL' || (fluxoData?.totals.projectedNet || 0) < 0 || tendenciaD30.saldoFinal < 0) && (
            <div className="rounded-lg border border-red-200 p-3 bg-red-50">
              <p className="text-red-700 font-semibold">Risco executivo em aberto</p>
              <p className="text-red-800 text-sm">
                {autoData?.status === 'CRITICAL'
                  ? 'Conciliação crítica detectada. Tratar divergências antes do fechamento.'
                  : tendenciaD30.saldoFinal < 0
                  ? 'Saldo acumulado D+30 negativo. Replanejar pagamentos e antecipações.'
                  : 'Projeção líquida negativa. Reavaliar despesas e curva de recebimentos.'}
              </p>
            </div>
          )}
        </div>
        )}
      </section>

      {activeView === 'visao' && (
      <section className={card}>
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          <div className="rounded-lg border border-gray-200 bg-gray-50 p-4">
            <h3 className="font-semibold text-gray-800">Prioridades estratégicas do dia</h3>
            <div className="mt-3 space-y-2 text-sm">
              <div className="flex items-center justify-between border border-gray-200 rounded bg-white p-2">
                <span className="text-gray-600">Cobertura de contas em aberto</span>
                <span className={`font-bold ${(contasResumoData?.summary.amounts.outstandingReceber || 0) >= (contasResumoData?.summary.amounts.outstandingPagar || 0) ? 'text-emerald-700' : 'text-red-700'}`}>
                  {(contasResumoData?.summary.amounts.outstandingReceber || 0) >= (contasResumoData?.summary.amounts.outstandingPagar || 0) ? 'Saudável' : 'Atenção'}
                </span>
              </div>
              <div className="flex items-center justify-between border border-gray-200 rounded bg-white p-2">
                <span className="text-gray-600">Risco de caixa D+30</span>
                <span className={`font-bold ${tendenciaD30.saldoFinal < 0 ? 'text-red-700' : 'text-emerald-700'}`}>
                  {tendenciaD30.saldoFinal < 0 ? 'Crítico' : 'Controlado'}
                </span>
              </div>
              <div className="flex items-center justify-between border border-gray-200 rounded bg-white p-2">
                <span className="text-gray-600">Disciplina de conciliação</span>
                <span className={`font-bold ${autoData?.status === 'CRITICAL' ? 'text-red-700' : autoData?.status === 'WARNING' ? 'text-amber-700' : 'text-emerald-700'}`}>
                  {autoData?.status || 'N/A'}
                </span>
              </div>
            </div>
          </div>

          <div className="rounded-lg border border-gray-200 bg-white p-4">
            <h3 className="font-semibold text-gray-800">Acesso rápido por domínio</h3>
            <div className="mt-3 grid grid-cols-1 md:grid-cols-2 gap-2">
              <button onClick={() => navigate('/financeiro/contas')} className="rounded-lg border border-blue-200 bg-blue-50 text-blue-800 px-4 py-3 text-sm font-semibold hover:bg-blue-100 text-left">
                Contas e Fluxo
              </button>
              <button onClick={() => {
                navigate('/financeiro/conciliacao');
                setActiveView('conciliacao');
              }} className="rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-800 px-4 py-3 text-sm font-semibold hover:bg-emerald-100 text-left">
                Conciliação
              </button>
              <button onClick={() => setActiveView('dre')} className="rounded-lg border border-violet-200 bg-violet-50 text-violet-800 px-4 py-3 text-sm font-semibold hover:bg-violet-100 text-left">
                DRE operacional
              </button>
              <button onClick={() => setActiveView('snapshots')} className="rounded-lg border border-amber-200 bg-amber-50 text-amber-800 px-4 py-3 text-sm font-semibold hover:bg-amber-100 text-left">
                Histórico de snapshots
              </button>
            </div>
          </div>
        </div>
      </section>
      )}

      {activeView === 'scheduler' && (
      <section className={card}>
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <h2 className="text-lg font-semibold text-gray-800">Scheduler DRE</h2>
          <button
            onClick={fetchSchedulerStatus}
            disabled={schedulerLoading}
            className="bg-slate-700 text-white px-4 py-2 rounded-lg hover:bg-slate-800 disabled:opacity-60 text-sm font-semibold"
          >
            {schedulerLoading ? 'Atualizando...' : 'Atualizar status'}
          </button>
        </div>

        {schedulerUnavailable ? (
          <div className="rounded-lg border border-yellow-200 bg-yellow-50 px-4 py-3 text-sm text-yellow-800">
            Endpoint do scheduler não encontrado no backend atual (404). Reinicie o backend para carregar as rotas novas.
          </div>
        ) : schedulerStatus ? (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-sm">
            <div className="rounded-lg border border-gray-200 p-3 bg-gray-50">
              <p className="text-gray-500">Status</p>
              <p className={`font-bold ${schedulerStatus.enabled ? 'text-green-700' : 'text-red-700'}`}>
                {schedulerStatus.enabled ? 'ATIVO' : 'DESATIVADO'}
              </p>
            </div>
            <div className="rounded-lg border border-gray-200 p-3 bg-gray-50">
              <p className="text-gray-500">Horario configurado</p>
              <p className="font-bold text-gray-800">{schedulerStatus.scheduleLocal}</p>
            </div>
            <div className="rounded-lg border border-gray-200 p-3 bg-gray-50">
              <p className="text-gray-500">Próxima execução</p>
              <p className="font-bold text-gray-800">
                {schedulerStatus.nextRunAt
                  ? new Date(schedulerStatus.nextRunAt).toLocaleString('pt-BR')
                  : '-'}
              </p>
            </div>
          </div>
        ) : (
          <p className="text-sm text-gray-500">Sem dados do scheduler.</p>
        )}
      </section>
      )}

      {activeView === 'contas' && (
      <section className={card}>
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <h2 className="text-lg font-semibold text-gray-800">
            {contasRouteMode === 'receber'
              ? 'Contas a Receber'
              : contasRouteMode === 'pagar'
              ? 'Contas a Pagar'
              : contasRouteMode === 'fluxo'
              ? 'Fluxo de Caixa'
              : contasRouteMode === 'estrutura'
              ? 'Estrutura Financeira (Plano de Contas e Centros de Custo)'
              : 'Contas a Pagar / Receber e Fluxo Diário'}
          </h2>
          <div className="flex gap-2">
            <button
              onClick={fetchContas}
              disabled={contasLoading}
              className="bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700 disabled:opacity-60 text-sm font-semibold"
            >
              {contasLoading ? 'Atualizando...' : 'Atualizar contas e fluxo'}
            </button>
            <button
              onClick={exportarContasXlsx}
              disabled={contasLoading}
              className="bg-emerald-600 text-white px-4 py-2 rounded-lg hover:bg-emerald-700 disabled:opacity-60 text-sm font-semibold"
            >
              Exportar XLSX
            </button>
            <button
              onClick={exportarContasPdf}
              disabled={contasLoading}
              className="bg-rose-600 text-white px-4 py-2 rounded-lg hover:bg-rose-700 disabled:opacity-60 text-sm font-semibold"
            >
              Exportar PDF
            </button>
          </div>
        </div>

        <div className="overflow-x-auto pb-1">
          <div className="flex w-max min-w-full gap-2">
          <button
            onClick={() => navigate('/financeiro/contas/receber')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold border ${
              contasRouteMode === 'receber' ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-white text-emerald-700 border-emerald-300'
            }`}
          >
            Contas a Receber
          </button>
          <button
            onClick={() => navigate('/financeiro/contas/pagar')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold border ${
              contasRouteMode === 'pagar' ? 'bg-rose-600 text-white border-rose-600' : 'bg-white text-rose-700 border-rose-300'
            }`}
          >
            Contas a Pagar
          </button>
          <button
            onClick={() => navigate('/financeiro/contas/fluxo')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold border ${
              contasRouteMode === 'fluxo' ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-blue-700 border-blue-300'
            }`}
          >
            Fluxo de Caixa
          </button>
          <button
            onClick={() => navigate('/financeiro/contas/estrutura')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold border ${
              contasRouteMode === 'estrutura' ? 'bg-violet-600 text-white border-violet-600' : 'bg-white text-violet-700 border-violet-300'
            }`}
          >
            Estrutura Financeira
          </button>
          <button
            onClick={() => navigate('/financeiro/contas')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold border ${
              contasRouteMode === 'mixed' ? 'bg-slate-800 text-white border-slate-800' : 'bg-white text-slate-700 border-slate-300'
            }`}
          >
            Visão completa
          </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
          <div>
            <label className={label}>Inicio</label>
            <input
              className={input}
              type="date"
              value={contaFilters.startDate}
              onChange={(e) => setContaFilters({ ...contaFilters, startDate: e.target.value })}
            />
          </div>
          <div>
            <label className={label}>Fim</label>
            <input
              className={input}
              type="date"
              value={contaFilters.endDate}
              onChange={(e) => setContaFilters({ ...contaFilters, endDate: e.target.value })}
            />
          </div>
          <div>
            <label className={label}>Tipo</label>
            {contasRouteMode === 'mixed' || contasRouteMode === 'fluxo' || contasRouteMode === 'estrutura' ? (
              <select
                className={input}
                value={contaFilters.kind}
                onChange={(e) => setContaFilters({ ...contaFilters, kind: e.target.value })}
              >
                <option value="">Todos</option>
                <option value="RECEBER">Receber</option>
                <option value="PAGAR">Pagar</option>
              </select>
            ) : (
              <input
                className={`${input} bg-gray-100 text-gray-700`}
                value={contasRouteMode === 'receber' ? 'Receber' : 'Pagar'}
                readOnly
              />
            )}
          </div>
          <div>
            <label className={label}>Status</label>
            <select
              className={input}
              value={contaFilters.status}
              onChange={(e) => setContaFilters({ ...contaFilters, status: e.target.value })}
            >
              <option value="">Todos</option>
              <option value="ABERTO">Aberto</option>
              <option value="PAGO">Pago</option>
              <option value="VENCIDO">Vencido</option>
              <option value="CANCELADO">Cancelado</option>
            </select>
          </div>
          <div>
            <label className={label}>Busca</label>
            <input
              className={input}
              placeholder="Descrição, favorecido, categoria"
              value={contaFilters.search}
              onChange={(e) => setContaFilters({ ...contaFilters, search: e.target.value })}
            />
          </div>
        </div>

        {contaActiveFilterChips.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Filtros ativos:</span>
            {contaActiveFilterChips.map((chip) => (
              <span
                key={chip}
                className="inline-flex rounded-full border border-cyan-200 bg-cyan-50 px-3 py-1 text-xs font-semibold text-cyan-800"
              >
                {chip}
              </span>
            ))}
          </div>
        )}

        {contasRouteMode === 'mixed' && (
        <div className="rounded-lg border border-cyan-200 bg-cyan-50 p-4 space-y-3">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <h3 className="font-semibold text-cyan-900">Jornada Operacional Financeira</h3>
            <div className="flex items-center gap-2">
              <span className="text-xs text-cyan-700">{`Progresso do dia: ${journeyProgress.done}/${journeyProgress.total} (${journeyProgress.pct}%)`}</span>
              {delayedSteps.length > 0 && (
                <span className="text-[11px] px-2 py-1 rounded border border-red-300 bg-red-100 text-red-800">
                  {`${delayedSteps.length} etapa(s) em atraso`}
                </span>
              )}
              <button
                onClick={resetJourneyDay}
                className="text-[11px] px-2 py-1 rounded border border-cyan-300 bg-white text-cyan-800 hover:bg-cyan-100"
              >
                Resetar dia
              </button>
            </div>
          </div>
          <div className="h-2 rounded-full bg-cyan-100 border border-cyan-200 overflow-hidden">
            <div className="h-full bg-cyan-600" style={{ width: `${journeyProgress.pct}%` }} />
          </div>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-2 text-sm">
            {journeySteps.map((step) => (
              <div
                key={step.id}
                className={`rounded border p-3 text-left transition-colors ${
                  journeyDone[step.id]
                    ? 'border-emerald-300 bg-emerald-50'
                    : nowHour >= step.deadlineHour
                    ? journeyHot[step.id]
                      ? 'border-red-400 bg-red-50 animate-pulse'
                      : 'border-red-300 bg-red-50'
                    : 'border-gray-200 bg-white'
                }`}
              >
                <button
                  onClick={() => setContasSubView(step.target)}
                  className="w-full text-left"
                >
                  <p className="font-semibold text-gray-800">{step.title}</p>
                  <p className="text-gray-600 text-xs">{step.subtitle}</p>
                  <p className="text-[11px] mt-1 text-gray-500">{`Prazo: ${step.deadlineLabel}`}</p>
                </button>
                <button
                  onClick={() => toggleJourneyStep(step.id)}
                  className={`mt-2 text-[11px] px-2 py-1 rounded border ${
                    journeyDone[step.id]
                      ? 'border-emerald-300 bg-emerald-100 text-emerald-800'
                      : nowHour >= step.deadlineHour
                      ? 'border-red-300 bg-red-100 text-red-800'
                      : 'border-gray-300 bg-gray-100 text-gray-700'
                  }`}
                >
                  {journeyDone[step.id] ? 'Concluído' : nowHour >= step.deadlineHour ? 'Em atraso' : 'Marcar concluído'}
                </button>
              </div>
            ))}
          </div>
        </div>
        )}

        <div className="flex flex-wrap gap-2 border-b border-gray-200 pb-3">
          {contasTabs.map((tab) => (
            <button
              key={tab.id}
              onClick={() => {
                if (contasRouteMode !== 'mixed') {
                  if (tab.id === 'receber') navigate('/financeiro/contas/receber');
                  if (tab.id === 'pagar') navigate('/financeiro/contas/pagar');
                  if (tab.id === 'fluxo') navigate('/financeiro/contas/fluxo');
                  if (tab.id === 'estrutura') navigate('/financeiro/contas/estrutura');
                }
                setContasSubView(tab.id as ContasSubView);
                if (tab.id === 'receber') {
                  setContaFilters((prev) => ({ ...prev, kind: 'RECEBER' }));
                } else if (tab.id === 'pagar') {
                  setContaFilters((prev) => ({ ...prev, kind: 'PAGAR' }));
                } else if (tab.id === 'fluxo' || tab.id === 'resumo') {
                  setContaFilters((prev) => ({ ...prev, kind: '' }));
                }
              }}
              className={`px-4 py-2 rounded-lg text-sm font-semibold border ${
                contasSubView === tab.id
                  ? 'bg-slate-800 text-white border-slate-800'
                  : 'bg-white text-gray-700 border-gray-300 hover:bg-gray-50'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {contasSubView === 'resumo' && (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 text-sm">
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 space-y-3">
            <h3 className="text-sm font-semibold text-emerald-900">KPIs - Contas a Receber</h3>
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded border border-emerald-200 bg-white p-3">
                <p className="text-emerald-700">Em aberto</p>
                <p className="font-bold text-emerald-800">
                  R$ {contasResumoData?.summary.amounts.outstandingReceber.toFixed(2) || '0.00'}
                </p>
              </div>
              <div className="rounded border border-red-200 bg-white p-3">
                <p className="text-red-700">Vencido</p>
                <p className="font-bold text-red-800">
                  R$ {contasResumoData?.summary.amounts.overdueReceber.toFixed(2) || '0.00'}
                </p>
              </div>
              <div className="rounded border border-blue-200 bg-white p-3">
                <p className="text-blue-700">Próx. 7 dias</p>
                <p className="font-bold text-blue-800">
                  R$ {contasResumoData?.summary.dueWindow.next7DaysReceber.toFixed(2) || '0.00'}
                </p>
              </div>
              <div className="rounded border border-slate-200 bg-white p-3">
                <p className="text-slate-700">Recebido</p>
                <p className="font-bold text-slate-800">
                  R$ {contasResumoData?.summary.amounts.paidReceber.toFixed(2) || '0.00'}
                </p>
              </div>
            </div>
            <div className="text-[11px] text-emerald-800">
              Aging: 1-30 {`R$ ${contasResumoData?.summary.aging.receber.overdue_1_30.toFixed(2) || '0.00'}`} | 31-60 {`R$ ${contasResumoData?.summary.aging.receber.overdue_31_60.toFixed(2) || '0.00'}`} | 61-90 {`R$ ${contasResumoData?.summary.aging.receber.overdue_61_90.toFixed(2) || '0.00'}`} | 90+ {`R$ ${contasResumoData?.summary.aging.receber.overdue_90_plus.toFixed(2) || '0.00'}`}
            </div>
          </div>

          <div className="rounded-lg border border-rose-200 bg-rose-50 p-4 space-y-3">
            <h3 className="text-sm font-semibold text-rose-900">KPIs - Contas a Pagar</h3>
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded border border-rose-200 bg-white p-3">
                <p className="text-rose-700">Em aberto</p>
                <p className="font-bold text-rose-800">
                  R$ {contasResumoData?.summary.amounts.outstandingPagar.toFixed(2) || '0.00'}
                </p>
              </div>
              <div className="rounded border border-orange-200 bg-white p-3">
                <p className="text-orange-700">Vencido</p>
                <p className="font-bold text-orange-800">
                  R$ {contasResumoData?.summary.amounts.overduePagar.toFixed(2) || '0.00'}
                </p>
              </div>
              <div className="rounded border border-violet-200 bg-white p-3">
                <p className="text-violet-700">Próx. 7 dias</p>
                <p className="font-bold text-violet-800">
                  R$ {contasResumoData?.summary.dueWindow.next7DaysPagar.toFixed(2) || '0.00'}
                </p>
              </div>
              <div className="rounded border border-slate-200 bg-white p-3">
                <p className="text-slate-700">Pago</p>
                <p className="font-bold text-slate-800">
                  R$ {contasResumoData?.summary.amounts.paidPagar.toFixed(2) || '0.00'}
                </p>
              </div>
            </div>
            <div className="text-[11px] text-rose-800">
              Aging: 1-30 {`R$ ${contasResumoData?.summary.aging.pagar.overdue_1_30.toFixed(2) || '0.00'}`} | 31-60 {`R$ ${contasResumoData?.summary.aging.pagar.overdue_31_60.toFixed(2) || '0.00'}`} | 61-90 {`R$ ${contasResumoData?.summary.aging.pagar.overdue_61_90.toFixed(2) || '0.00'}`} | 90+ {`R$ ${contasResumoData?.summary.aging.pagar.overdue_90_plus.toFixed(2) || '0.00'}`}
            </div>
          </div>
        </div>
        )}

        {contasSubView === 'resumo' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-sm">
          <div className="rounded-lg border border-amber-200 p-3 bg-amber-50">
            <p className="text-amber-700">Total em aberto (geral)</p>
            <p className="font-bold text-amber-800">R$ {contasData?.totals.aberto.toFixed(2) || '0.00'}</p>
          </div>
          <div className="rounded-lg border border-blue-200 p-3 bg-blue-50">
            <p className="text-blue-700">Realizado (net)</p>
            <p className="font-bold text-blue-800">R$ {fluxoData?.totals.realizedNet.toFixed(2) || '0.00'}</p>
          </div>
          <div className="rounded-lg border border-emerald-200 p-3 bg-emerald-50">
            <p className="text-emerald-700">Vendas de ingressos</p>
            <p className="font-bold text-emerald-800">R$ {fluxoData?.totals.ticketSalesAmount.toFixed(2) || '0.00'}</p>
            <p className="text-[11px] text-emerald-700">
              {fluxoData?.totals.ticketsSold || 0} ingresso(s) em {fluxoData?.totals.ticketOrdersCount || 0} pedido(s)
            </p>
          </div>
          <div className="rounded-lg border border-violet-200 p-3 bg-violet-50">
            <p className="text-violet-700">Projetado (net)</p>
            <p className="font-bold text-violet-800">R$ {fluxoData?.totals.projectedNet.toFixed(2) || '0.00'}</p>
          </div>
        </div>
        )}

        {contasSubView === 'resumo' && (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 text-sm">
          <div className="rounded-lg border border-emerald-200 bg-white p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-semibold text-emerald-800">Tendência D+30 - Receber</h3>
              <span className="text-[11px] text-gray-500">Base: projetado por dia</span>
            </div>
            <div className="h-28 flex items-end gap-1 bg-emerald-50/60 border border-emerald-100 rounded p-2">
              {tendenciaD30.receber.length ? (
                tendenciaD30.receber.map((item) => {
                  const max = Math.max(...tendenciaD30.receber.map((i) => i.value), 1);
                  const pct = Math.max(6, (item.value / max) * 100);
                  return (
                    <div
                      key={`rec-${item.day}`}
                      className="flex-1 rounded-t bg-emerald-500/80 hover:bg-emerald-500"
                      style={{ height: `${pct}%` }}
                      title={`${formatDateBr(item.day)}: R$ ${item.value.toFixed(2)}`}
                    />
                  );
                })
              ) : (
                <div className="w-full h-full flex items-center justify-center text-gray-500">
                  Sem projeção D+30 no período filtrado
                </div>
              )}
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div className="rounded border border-emerald-100 bg-emerald-50 p-2">
                <p className="text-emerald-700">Total D+30</p>
                <p className="font-bold text-emerald-800">R$ {tendenciaD30.receberTotal.toFixed(2)}</p>
              </div>
              <div className="rounded border border-emerald-100 bg-emerald-50 p-2">
                <p className="text-emerald-700">Média diária</p>
                <p className="font-bold text-emerald-800">R$ {tendenciaD30.receberAvg.toFixed(2)}</p>
              </div>
              <div className="rounded border border-emerald-100 bg-emerald-50 p-2">
                <p className="text-emerald-700">Pico</p>
                <p className="font-bold text-emerald-800">
                  {tendenciaD30.receberPico ? `R$ ${tendenciaD30.receberPico.value.toFixed(2)}` : 'R$ 0.00'}
                </p>
                <p className="text-[11px] text-emerald-700">
                  {tendenciaD30.receberPico ? formatDateBr(tendenciaD30.receberPico.day) : '-'}
                </p>
              </div>
            </div>
          </div>

          <div className="rounded-lg border border-rose-200 bg-white p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-semibold text-rose-800">Tendência D+30 - Pagar</h3>
              <span className="text-[11px] text-gray-500">Base: projetado por dia</span>
            </div>
            <div className="h-28 flex items-end gap-1 bg-rose-50/60 border border-rose-100 rounded p-2">
              {tendenciaD30.pagar.length ? (
                tendenciaD30.pagar.map((item) => {
                  const max = Math.max(...tendenciaD30.pagar.map((i) => i.value), 1);
                  const pct = Math.max(6, (item.value / max) * 100);
                  return (
                    <div
                      key={`pag-${item.day}`}
                      className="flex-1 rounded-t bg-rose-500/80 hover:bg-rose-500"
                      style={{ height: `${pct}%` }}
                      title={`${formatDateBr(item.day)}: R$ ${item.value.toFixed(2)}`}
                    />
                  );
                })
              ) : (
                <div className="w-full h-full flex items-center justify-center text-gray-500">
                  Sem projeção D+30 no período filtrado
                </div>
              )}
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div className="rounded border border-rose-100 bg-rose-50 p-2">
                <p className="text-rose-700">Total D+30</p>
                <p className="font-bold text-rose-800">R$ {tendenciaD30.pagarTotal.toFixed(2)}</p>
              </div>
              <div className="rounded border border-rose-100 bg-rose-50 p-2">
                <p className="text-rose-700">Média diária</p>
                <p className="font-bold text-rose-800">R$ {tendenciaD30.pagarAvg.toFixed(2)}</p>
              </div>
              <div className="rounded border border-rose-100 bg-rose-50 p-2">
                <p className="text-rose-700">Pico</p>
                <p className="font-bold text-rose-800">
                  {tendenciaD30.pagarPico ? `R$ ${tendenciaD30.pagarPico.value.toFixed(2)}` : 'R$ 0.00'}
                </p>
                <p className="text-[11px] text-rose-700">
                  {tendenciaD30.pagarPico ? formatDateBr(tendenciaD30.pagarPico.day) : '-'}
                </p>
              </div>
            </div>
          </div>
        </div>
        )}

        {contasSubView === 'resumo' && (
        <div className="rounded-lg border border-indigo-200 bg-white p-4 space-y-3 text-sm">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold text-indigo-800">Saldo Acumulado Projetado D+30</h3>
            <span className="text-[11px] text-gray-500">Base: receber - pagar acumulado por dia</span>
          </div>
          <div className="h-32 flex items-end gap-1 bg-indigo-50/60 border border-indigo-100 rounded p-2">
            {tendenciaD30.saldoAcumulado.length ? (
              tendenciaD30.saldoAcumulado.map((item) => {
                const range = Math.max(tendenciaD30.saldoMax - tendenciaD30.saldoMin, 1);
                const pct = Math.max(8, ((item.value - tendenciaD30.saldoMin) / range) * 100);
                const isCritical = tendenciaD30.saldoCritico?.day === item.day;
                const tone = isCritical
                  ? 'bg-red-500/90 hover:bg-red-500'
                  : item.value < 0
                    ? 'bg-amber-500/80 hover:bg-amber-500'
                    : 'bg-indigo-500/80 hover:bg-indigo-500';

                return (
                  <div
                    key={`saldo-${item.day}`}
                    className={`flex-1 rounded-t ${tone}`}
                    style={{ height: `${pct}%` }}
                    title={`${formatDateBr(item.day)}: R$ ${item.value.toFixed(2)}`}
                  />
                );
              })
            ) : (
              <div className="w-full h-full flex items-center justify-center text-gray-500">
                Sem curva D+30 no período filtrado
              </div>
            )}
          </div>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-2">
            <div className="rounded border border-indigo-100 bg-indigo-50 p-2">
              <p className="text-indigo-700">Saldo final D+30</p>
              <p className={`font-bold ${tendenciaD30.saldoFinal < 0 ? 'text-red-700' : 'text-indigo-800'}`}>
                R$ {tendenciaD30.saldoFinal.toFixed(2)}
              </p>
            </div>
            <div className="rounded border border-red-100 bg-red-50 p-2">
              <p className="text-red-700">Ponto crítico</p>
              <p className="font-bold text-red-800">
                {tendenciaD30.saldoCritico ? `R$ ${tendenciaD30.saldoCritico.value.toFixed(2)}` : 'R$ 0.00'}
              </p>
              <p className="text-[11px] text-red-700">
                {tendenciaD30.saldoCritico ? formatDateBr(tendenciaD30.saldoCritico.day) : '-'}
              </p>
            </div>
            <div className="rounded border border-slate-200 bg-slate-50 p-2">
              <p className="text-slate-700">Amplitude da curva</p>
              <p className="font-bold text-slate-800">
                R$ {(tendenciaD30.saldoMax - tendenciaD30.saldoMin).toFixed(2)}
              </p>
            </div>
            <div className="rounded border border-amber-200 bg-amber-50 p-2">
              <p className="text-amber-700">Dias em saldo negativo</p>
              <p className="font-bold text-amber-800">{tendenciaD30.saldoDiasNegativos}</p>
            </div>
          </div>
        </div>
        )}

        {(contasSubView === 'receber' || contasSubView === 'pagar') && (
        <div className="grid grid-cols-1 md:grid-cols-9 gap-3 border border-gray-200 rounded-lg p-4 bg-gray-50">
          <div>
            <label className={label}>Contexto</label>
            <input
              className={`${input} bg-gray-100 text-gray-700`}
              value={contasSubView === 'receber' ? 'Contas a Receber' : 'Contas a Pagar'}
              readOnly
            />
          </div>
          <div className="md:col-span-2">
            <label className={label}>Descrição</label>
            <input
              className={input}
              value={newConta.description}
              onChange={(e) => setNewConta({ ...newConta, description: e.target.value })}
            />
          </div>
          <div>
            <label className={label}>Valor</label>
            <input
              className={input}
              type="number"
              min="0"
              step="0.01"
              value={newConta.amount}
              onChange={(e) => setNewConta({ ...newConta, amount: e.target.value })}
            />
          </div>
          <div>
            <label className={label}>Vencimento</label>
            <input
              className={input}
              type="date"
              value={newConta.dueDate}
              onChange={(e) => setNewConta({ ...newConta, dueDate: e.target.value })}
            />
          </div>
          <div>
            <label className={label}>Categoria</label>
            <select
              className={input}
              value={newConta.category}
              onChange={(e) => setNewConta({ ...newConta, category: e.target.value })}
            >
              <option value="">Sem categoria</option>
              {(categoriasData?.rows || []).map((c) => (
                <option key={c.id} value={c.name}>{c.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className={label}>Plano de contas</label>
            <select
              className={input}
              value={newConta.accountId}
              onChange={(e) => setNewConta({ ...newConta, accountId: e.target.value })}
            >
              <option value="">Sem plano</option>
              {(planoContasData?.rows || [])
                .filter((p) => p.kind === (contasSubView === 'receber' ? 'RECEBER' : 'PAGAR'))
                .map((p) => (
                  <option key={p.id} value={p.id}>{`${p.code} - ${p.name}`}</option>
                ))}
            </select>
          </div>
          <div>
            <label className={label}>Centro de custo</label>
            <select
              className={input}
              value={newConta.costCenterId}
              onChange={(e) => setNewConta({ ...newConta, costCenterId: e.target.value })}
            >
              <option value="">Sem centro</option>
              {(centrosCustoData?.rows || []).map((c) => (
                <option key={c.id} value={c.id}>{`${c.code} - ${c.name}`}</option>
              ))}
            </select>
          </div>
          <div className="flex items-end">
            <button
              onClick={() => createConta(contasSubView === 'receber' ? 'RECEBER' : 'PAGAR')}
              disabled={contasLoading}
              className="w-full bg-emerald-600 text-white px-4 py-2 rounded-lg hover:bg-emerald-700 disabled:opacity-60 text-sm font-semibold"
            >
              {contasSubView === 'receber' ? 'Cadastrar recebivel' : 'Cadastrar conta a pagar'}
            </button>
          </div>
        </div>
        )}

        {contasSubView === 'receber' && (
        <div className="grid grid-cols-1 gap-4">
          <div className="space-y-2">
            <h3 className="text-sm font-semibold text-emerald-800">Contas a Receber</h3>
            <div className="overflow-x-auto">
              <table className="min-w-full text-xs border border-emerald-200 rounded-lg overflow-hidden">
                <thead className="bg-emerald-50 text-emerald-900">
                  <tr>
                    <th className="px-3 py-2 text-left">Vencimento</th>
                    <th className="px-3 py-2 text-left">Descrição</th>
                    <th className="px-3 py-2 text-right">Valor</th>
                    <th className="px-3 py-2 text-left">Status</th>
                    <th className="px-3 py-2 text-left">Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {contasReceberRows.map((row) => (
                    <tr key={row.id} className="border-t border-emerald-100">
                      <td className="px-3 py-2 font-mono">{formatDateBr(row.dueDate)}</td>
                      <td className="px-3 py-2">
                        <div className="font-medium text-gray-800">{row.description}</div>
                        <div className="text-[11px] text-gray-500">{row.counterparty || row.category || '-'}</div>
                      </td>
                      <td className="px-3 py-2 text-right font-semibold">R$ {row.amount.toFixed(2)}</td>
                      <td className="px-3 py-2">{row.status}</td>
                      <td className="px-3 py-2 space-x-1">
                        {row.status === 'PAGO' ? (
                          <span className="text-green-700 text-[11px]">Recebido em {row.paidAt ? new Date(row.paidAt).toLocaleDateString('pt-BR') : '-'}</span>
                        ) : (
                          <>
                            <button
                              onClick={() => marcarContaComoPaga(row.id)}
                              className="px-2 py-1 rounded bg-blue-600 text-white hover:bg-blue-700 text-[11px] font-semibold"
                            >
                              Marcar recebido
                            </button>
                            {row.status !== 'CANCELADO' && (
                              <button
                                onClick={() => atualizarStatusConta(row.id, 'CANCELADO')}
                                className="px-2 py-1 rounded bg-rose-600 text-white hover:bg-rose-700 text-[11px] font-semibold"
                              >
                                Cancelar
                              </button>
                            )}
                            {row.status === 'CANCELADO' && (
                              <button
                                onClick={() => atualizarStatusConta(row.id, 'ABERTO')}
                                className="px-2 py-1 rounded bg-slate-600 text-white hover:bg-slate-700 text-[11px] font-semibold"
                              >
                                Reabrir
                              </button>
                            )}
                          </>
                        )}
                      </td>
                    </tr>
                  ))}
                  {!contasReceberRows.length && (
                    <tr>
                      <td colSpan={5} className="px-3 py-4 text-center text-gray-500">
                        Sem contas a receber no período/filtros.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
        )}

        {contasSubView === 'pagar' && (
        <div className="grid grid-cols-1 gap-4">
          <div className="space-y-2">
            <h3 className="text-sm font-semibold text-rose-800">Contas a Pagar</h3>
            <div className="overflow-x-auto">
              <table className="min-w-full text-xs border border-rose-200 rounded-lg overflow-hidden">
                <thead className="bg-rose-50 text-rose-900">
                  <tr>
                    <th className="px-3 py-2 text-left">Vencimento</th>
                    <th className="px-3 py-2 text-left">Descrição</th>
                    <th className="px-3 py-2 text-right">Valor</th>
                    <th className="px-3 py-2 text-left">Status</th>
                    <th className="px-3 py-2 text-left">Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {contasPagarRows.map((row) => (
                    <tr key={row.id} className="border-t border-rose-100">
                      <td className="px-3 py-2 font-mono">{formatDateBr(row.dueDate)}</td>
                      <td className="px-3 py-2">
                        <div className="font-medium text-gray-800">{row.description}</div>
                        <div className="text-[11px] text-gray-500">{row.counterparty || row.category || '-'}</div>
                      </td>
                      <td className="px-3 py-2 text-right font-semibold">R$ {row.amount.toFixed(2)}</td>
                      <td className="px-3 py-2">{row.status}</td>
                      <td className="px-3 py-2 space-x-1">
                        {row.status === 'PAGO' ? (
                          <span className="text-green-700 text-[11px]">Pago em {row.paidAt ? new Date(row.paidAt).toLocaleDateString('pt-BR') : '-'}</span>
                        ) : (
                          <>
                            <button
                              onClick={() => marcarContaComoPaga(row.id)}
                              className="px-2 py-1 rounded bg-blue-600 text-white hover:bg-blue-700 text-[11px] font-semibold"
                            >
                              Marcar pago
                            </button>
                            {row.status !== 'CANCELADO' && (
                              <button
                                onClick={() => atualizarStatusConta(row.id, 'CANCELADO')}
                                className="px-2 py-1 rounded bg-rose-600 text-white hover:bg-rose-700 text-[11px] font-semibold"
                              >
                                Cancelar
                              </button>
                            )}
                            {row.status === 'CANCELADO' && (
                              <button
                                onClick={() => atualizarStatusConta(row.id, 'ABERTO')}
                                className="px-2 py-1 rounded bg-slate-600 text-white hover:bg-slate-700 text-[11px] font-semibold"
                              >
                                Reabrir
                              </button>
                            )}
                          </>
                        )}
                      </td>
                    </tr>
                  ))}
                  {!contasPagarRows.length && (
                    <tr>
                      <td colSpan={5} className="px-3 py-4 text-center text-gray-500">
                        Sem contas a pagar no período/filtros.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
        )}

        {contasSubView === 'fluxo' && (
        <div className="overflow-x-auto">
          <table className="min-w-full text-xs border border-gray-200 rounded-lg overflow-hidden">
            <thead className="bg-gray-100 text-gray-700">
              <tr>
                <th className="px-3 py-2 text-left">Dia</th>
                <th className="px-3 py-2 text-right">Entradas vendas</th>
                <th className="px-3 py-2 text-right">Vendas ingressos</th>
                <th className="px-3 py-2 text-right">Qtd ingressos</th>
                <th className="px-3 py-2 text-right">Recebimentos contas</th>
                <th className="px-3 py-2 text-right">Pagamentos de contas</th>
                <th className="px-3 py-2 text-right">Liquido realizado</th>
                <th className="px-3 py-2 text-right">Liquido projetado</th>
              </tr>
            </thead>
            <tbody>
              {(fluxoData?.rows || []).map((row) => (
                <tr key={row.day} className="border-t border-gray-200">
                  <td className="px-3 py-2 font-mono">{formatDateBr(row.day)}</td>
                  <td className="px-3 py-2 text-right">R$ {row.salesInflow.toFixed(2)}</td>
                  <td className="px-3 py-2 text-right font-semibold text-emerald-700">
                    R$ {row.ticketSalesAmount.toFixed(2)}
                  </td>
                  <td className="px-3 py-2 text-right">
                    {row.ticketsSold} <span className="text-gray-400">({row.ticketOrdersCount} pedido(s))</span>
                  </td>
                  <td className="px-3 py-2 text-right">R$ {row.contasReceberPaid.toFixed(2)}</td>
                  <td className="px-3 py-2 text-right">R$ {row.contasPagarPaid.toFixed(2)}</td>
                  <td className={`px-3 py-2 text-right font-semibold ${row.realizedNet >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                    R$ {row.realizedNet.toFixed(2)}
                  </td>
                  <td className={`px-3 py-2 text-right font-semibold ${row.projectedNet >= 0 ? 'text-blue-700' : 'text-rose-700'}`}>
                    R$ {row.projectedNet.toFixed(2)}
                  </td>
                </tr>
              ))}
              {!fluxoData?.rows?.length && (
                <tr>
                  <td colSpan={8} className="px-3 py-4 text-center text-gray-500">
                    Sem dados de fluxo para o período.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        )}

        {contasSubView === 'estrutura' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-sm">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <p className="text-slate-700">Planos ativos</p>
              <p className="font-bold text-slate-800">{estruturaResumoData?.stats.totalPlanoAtivo || 0}</p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <p className="text-slate-700">Centros ativos</p>
              <p className="font-bold text-slate-800">{estruturaResumoData?.stats.totalCentroAtivo || 0}</p>
            </div>
            <div className="rounded-lg border border-blue-200 bg-blue-50 p-3">
              <p className="text-blue-700">Lançamentos no período</p>
              <p className="font-bold text-blue-800">{estruturaResumoData?.stats.totalLancamentos || 0}</p>
            </div>
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3">
              <p className="text-amber-700">Contas em aberto</p>
              <p className="font-bold text-amber-800">R$ {contasData?.totals.aberto.toFixed(2) || '0.00'}</p>
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-2">
            <div className="flex flex-wrap gap-2">
              {estruturaTabs.map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => setEstruturaTab(tab.id)}
                  className={`px-3 py-2 rounded-lg text-xs font-semibold border transition-all ${
                    estruturaTab === tab.id
                      ? 'bg-slate-800 text-white border-slate-800'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {estruturaTab === 'orcamento' && (
          <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-3">
            <h3 className="font-semibold text-slate-800">Orçamento e Fechamento Mensal</h3>
            <div className="grid grid-cols-1 md:grid-cols-6 gap-2">
              <div>
                <label className={label}>Ano</label>
                <input className={input} value={budgetPeriod.year} onChange={(e) => setBudgetPeriod({ ...budgetPeriod, year: e.target.value })} />
              </div>
              <div>
                <label className={label}>Mês</label>
                <input className={input} value={budgetPeriod.month} onChange={(e) => setBudgetPeriod({ ...budgetPeriod, month: e.target.value })} />
              </div>
              <div>
                <label className={label}>Natureza</label>
                <select className={input} value={newBudget.kind} onChange={(e) => setNewBudget({ ...newBudget, kind: e.target.value })}>
                  <option value="RECEBER">Receber</option>
                  <option value="PAGAR">Pagar</option>
                </select>
              </div>
              <div>
                <label className={label}>Valor planejado</label>
                <input className={input} type="number" min="0" step="0.01" value={newBudget.plannedAmount} onChange={(e) => setNewBudget({ ...newBudget, plannedAmount: e.target.value })} />
              </div>
              <div className="md:col-span-2">
                <label className={label}>Observação</label>
                <input className={input} value={newBudget.notes} onChange={(e) => setNewBudget({ ...newBudget, notes: e.target.value })} />
              </div>
              <div>
                <label className={label}>Plano</label>
                <select className={input} value={newBudget.accountId} onChange={(e) => setNewBudget({ ...newBudget, accountId: e.target.value })}>
                  <option value="">Sem plano</option>
                  {(planoContasData?.rows || [])
                    .filter((p) => p.kind === newBudget.kind)
                    .map((p) => (
                      <option key={p.id} value={p.id}>{`${p.code} - ${p.name}`}</option>
                    ))}
                </select>
              </div>
              <div>
                <label className={label}>Centro</label>
                <select className={input} value={newBudget.costCenterId} onChange={(e) => setNewBudget({ ...newBudget, costCenterId: e.target.value })}>
                  <option value="">Sem centro</option>
                  {(centrosCustoData?.rows || []).map((c) => (
                    <option key={c.id} value={c.id}>{`${c.code} - ${c.name}`}</option>
                  ))}
                </select>
              </div>
              <div className="md:col-span-2">
                <label className={label}>Notas fechamento</label>
                <input className={input} value={closeNotes} onChange={(e) => setCloseNotes(e.target.value)} />
              </div>
              <div className="flex items-end">
                <button onClick={saveBudget} disabled={contasLoading} className="w-full bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700 disabled:opacity-60 text-sm font-semibold">Salvar orçamento</button>
              </div>
              <div className="flex items-end">
                {fechamentoStatusData?.status === 'FECHADO' ? (
                  <button onClick={reopenMonth} disabled={contasLoading} className="w-full bg-amber-600 text-white px-4 py-2 rounded-lg hover:bg-amber-700 disabled:opacity-60 text-sm font-semibold">Reabrir mês</button>
                ) : (
                  <button onClick={closeMonth} disabled={contasLoading} className="w-full bg-rose-600 text-white px-4 py-2 rounded-lg hover:bg-rose-700 disabled:opacity-60 text-sm font-semibold">Fechar mês</button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-4 gap-2 text-sm">
              <div className="rounded border border-slate-200 bg-slate-50 p-2">
                <p className="text-slate-600">Status período</p>
                <p className={`font-bold ${fechamentoStatusData?.status === 'FECHADO' ? 'text-rose-700' : 'text-emerald-700'}`}>
                  {fechamentoStatusData?.status || 'ABERTO'}
                </p>
              </div>
              <div className="rounded border border-emerald-200 bg-emerald-50 p-2">
                <p className="text-emerald-700">Planejado (net)</p>
                <p className="font-bold text-emerald-800">R$ {orcamentoData?.totals.net.toFixed(2) || '0.00'}</p>
              </div>
              <div className="rounded border border-blue-200 bg-blue-50 p-2">
                <p className="text-blue-700">Realizado (net)</p>
                <p className="font-bold text-blue-800">R$ {orcamentoVsRealizadoData?.realized.net.toFixed(2) || '0.00'}</p>
              </div>
              <div className="rounded border border-violet-200 bg-violet-50 p-2">
                <p className="text-violet-700">Desvio (net)</p>
                <p className={`font-bold ${(orcamentoVsRealizadoData?.variance.net || 0) < 0 ? 'text-red-700' : 'text-violet-800'}`}>
                  R$ {orcamentoVsRealizadoData?.variance.net.toFixed(2) || '0.00'}
                </p>
              </div>
            </div>
          </div>
          )}

          {estruturaTab === 'cadastros' && (
          <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 space-y-3">
              <h3 className="font-semibold text-emerald-900">Novo Plano de Contas</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                <div>
                  <label className={label}>Código (automático)</label>
                  <input className={`${input} bg-slate-100 text-slate-700`} value={nextPlanoCode} readOnly />
                </div>
                <div>
                  <label className={label}>Natureza</label>
                  <select className={input} value={newPlanoConta.kind} onChange={(e) => setNewPlanoConta({ ...newPlanoConta, kind: e.target.value })}>
                    <option value="RECEBER">Receber</option>
                    <option value="PAGAR">Pagar</option>
                  </select>
                </div>
                <div className="md:col-span-2">
                  <label className={label}>Nome</label>
                  <input className={input} value={newPlanoConta.name} onChange={(e) => setNewPlanoConta({ ...newPlanoConta, name: e.target.value })} />
                </div>
              </div>
              <button onClick={createPlanoConta} disabled={contasLoading} className="bg-emerald-600 text-white px-4 py-2 rounded-lg hover:bg-emerald-700 disabled:opacity-60 text-sm font-semibold">
                Cadastrar plano
              </button>
            </div>

            <div className="rounded-lg border border-violet-200 bg-violet-50 p-4 space-y-3">
              <h3 className="font-semibold text-violet-900">Novo Centro de Custo</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                <div>
                  <label className={label}>Código (automático)</label>
                  <input className={`${input} bg-slate-100 text-slate-700`} value={nextCentroCode} readOnly />
                </div>
                <div>
                  <label className={label}>Nome</label>
                  <input className={input} value={newCentroCusto.name} onChange={(e) => setNewCentroCusto({ ...newCentroCusto, name: e.target.value })} />
                </div>
                <div className="md:col-span-2">
                  <label className={label}>Descrição</label>
                  <input className={input} value={newCentroCusto.description} onChange={(e) => setNewCentroCusto({ ...newCentroCusto, description: e.target.value })} />
                </div>
              </div>
              <button onClick={createCentroCusto} disabled={contasLoading} className="bg-violet-600 text-white px-4 py-2 rounded-lg hover:bg-violet-700 disabled:opacity-60 text-sm font-semibold">
                Cadastrar centro
              </button>
            </div>

            <div className="rounded-lg border border-sky-200 bg-sky-50 p-4 space-y-3">
              <h3 className="font-semibold text-sky-900">Nova Categoria Financeira</h3>
              <div className="grid grid-cols-1 gap-2">
                <div>
                  <label className={label}>Código (automático)</label>
                  <input className={`${input} bg-slate-100 text-slate-700`} value={nextCategoriaCode} readOnly />
                </div>
                <div>
                  <label className={label}>Nome</label>
                  <input className={input} value={newCategoriaFinanceira.name} onChange={(e) => setNewCategoriaFinanceira({ ...newCategoriaFinanceira, name: e.target.value })} />
                </div>
                <div>
                  <label className={label}>Descrição</label>
                  <input className={input} value={newCategoriaFinanceira.description} onChange={(e) => setNewCategoriaFinanceira({ ...newCategoriaFinanceira, description: e.target.value })} />
                </div>
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={newCategoriaFinanceira.isActive}
                    onChange={(e) => setNewCategoriaFinanceira({ ...newCategoriaFinanceira, isActive: e.target.checked })}
                  />
                  Ativa
                </label>
              </div>
              <button onClick={createCategoriaFinanceira} disabled={contasLoading} className="bg-sky-600 text-white px-4 py-2 rounded-lg hover:bg-sky-700 disabled:opacity-60 text-sm font-semibold">
                Cadastrar categoria
              </button>
              {!categoriaFeatureAvailable && (
                <div className="rounded border border-amber-200 bg-amber-50 px-2 py-1 text-[11px] text-amber-800">
                  Backend atual sem rota de categorias. Reinicie o servidor para carregar a atualização.
                </div>
              )}
              <div className="max-h-28 overflow-auto rounded border border-sky-100 bg-white px-2 py-1 text-xs text-slate-700">
                {(categoriasData?.rows || []).length === 0 ? (
                  <p>Nenhuma categoria ativa.</p>
                ) : (
                  (categoriasData?.rows || []).map((c) => (
                    <p key={c.id}>{`${c.code} - ${c.name}`}</p>
                  ))
                )}
              </div>
            </div>
          </div>
          )}

          {estruturaTab === 'lancamentos' && (
          <div className="rounded-lg border border-blue-200 bg-blue-50 p-4 space-y-3">
            <h3 className="font-semibold text-blue-900">Lançamento Manual</h3>
            <div className="grid grid-cols-1 md:grid-cols-8 gap-2">
              <div>
                <label className={label}>Natureza</label>
                <select className={input} value={newLancamento.kind} onChange={(e) => setNewLancamento({ ...newLancamento, kind: e.target.value })}>
                  <option value="PAGAR">Pagar</option>
                  <option value="RECEBER">Receber</option>
                </select>
              </div>
              <div className="md:col-span-2">
                <label className={label}>Descrição</label>
                <input className={input} value={newLancamento.description} onChange={(e) => setNewLancamento({ ...newLancamento, description: e.target.value })} />
              </div>
              <div>
                <label className={label}>Categoria</label>
                <select className={input} value={newLancamento.category} onChange={(e) => setNewLancamento({ ...newLancamento, category: e.target.value })}>
                  <option value="">Sem categoria</option>
                  {(categoriasData?.rows || []).map((c) => (
                    <option key={c.id} value={c.name}>{c.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className={label}>Valor</label>
                <input className={input} type="number" min="0" step="0.01" value={newLancamento.amount} onChange={(e) => setNewLancamento({ ...newLancamento, amount: e.target.value })} />
              </div>
              <div>
                <label className={label}>Vencimento</label>
                <input className={input} type="date" value={newLancamento.dueDate} onChange={(e) => setNewLancamento({ ...newLancamento, dueDate: e.target.value })} />
              </div>
              <div>
                <label className={label}>Plano</label>
                <select className={input} value={newLancamento.accountId} onChange={(e) => setNewLancamento({ ...newLancamento, accountId: e.target.value })}>
                  <option value="">Sem plano</option>
                  {(planoContasData?.rows || [])
                    .filter((p) => p.kind === newLancamento.kind)
                    .map((p) => (
                      <option key={p.id} value={p.id}>{`${p.code} - ${p.name}`}</option>
                    ))}
                </select>
              </div>
              <div>
                <label className={label}>Centro</label>
                <select className={input} value={newLancamento.costCenterId} onChange={(e) => setNewLancamento({ ...newLancamento, costCenterId: e.target.value })}>
                  <option value="">Sem centro</option>
                  {(centrosCustoData?.rows || []).map((c) => (
                    <option key={c.id} value={c.id}>{`${c.code} - ${c.name}`}</option>
                  ))}
                </select>
              </div>
              <div className="flex items-end">
                <button onClick={createLancamentoManual} disabled={contasLoading} className="w-full bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700 disabled:opacity-60 text-sm font-semibold">
                  Lançar
                </button>
              </div>
            </div>
          </div>
          )}

          {estruturaTab === 'visao' && (
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            <div className="overflow-x-auto">
              <table className="min-w-full text-xs border border-gray-200 rounded-lg overflow-hidden">
                <thead className="bg-gray-100 text-gray-700">
                  <tr>
                    <th className="px-3 py-2 text-left">Plano de contas</th>
                    <th className="px-3 py-2 text-right">Rec. aberto</th>
                    <th className="px-3 py-2 text-right">Pag. aberto</th>
                  </tr>
                </thead>
                <tbody>
                  {(estruturaResumoData?.byAccount || []).map((row) => (
                    <tr key={`acc-${row.label}`} className="border-t border-gray-200">
                      <td className="px-3 py-2">{row.label}</td>
                      <td className="px-3 py-2 text-right text-emerald-700 font-semibold">R$ {row.outstandingReceber.toFixed(2)}</td>
                      <td className="px-3 py-2 text-right text-rose-700 font-semibold">R$ {row.outstandingPagar.toFixed(2)}</td>
                    </tr>
                  ))}
                  {!estruturaResumoData?.byAccount?.length && (
                    <tr>
                      <td colSpan={3} className="px-3 py-4 text-center text-gray-500">Sem dados por plano no período.</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            <div className="overflow-x-auto">
              <table className="min-w-full text-xs border border-gray-200 rounded-lg overflow-hidden">
                <thead className="bg-gray-100 text-gray-700">
                  <tr>
                    <th className="px-3 py-2 text-left">Centro de custo</th>
                    <th className="px-3 py-2 text-right">Rec. aberto</th>
                    <th className="px-3 py-2 text-right">Pag. aberto</th>
                  </tr>
                </thead>
                <tbody>
                  {(estruturaResumoData?.byCostCenter || []).map((row) => (
                    <tr key={`cc-${row.label}`} className="border-t border-gray-200">
                      <td className="px-3 py-2">{row.label}</td>
                      <td className="px-3 py-2 text-right text-emerald-700 font-semibold">R$ {row.outstandingReceber.toFixed(2)}</td>
                      <td className="px-3 py-2 text-right text-rose-700 font-semibold">R$ {row.outstandingPagar.toFixed(2)}</td>
                    </tr>
                  ))}
                  {!estruturaResumoData?.byCostCenter?.length && (
                    <tr>
                      <td colSpan={3} className="px-3 py-4 text-center text-gray-500">Sem dados por centro no período.</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
          )}

          {estruturaTab === 'lancamentos' && (
          <div className="overflow-x-auto">
            <table className="min-w-full text-xs border border-gray-200 rounded-lg overflow-hidden">
              <thead className="bg-gray-100 text-gray-700">
                <tr>
                  <th className="px-3 py-2 text-left">Vencimento</th>
                  <th className="px-3 py-2 text-left">Descrição</th>
                  <th className="px-3 py-2 text-left">Plano</th>
                  <th className="px-3 py-2 text-left">Centro</th>
                  <th className="px-3 py-2 text-right">Valor</th>
                  <th className="px-3 py-2 text-left">Status</th>
                </tr>
              </thead>
              <tbody>
                {(lancamentosData?.rows || []).map((row) => (
                  <tr key={row.id} className="border-t border-gray-200">
                    <td className="px-3 py-2 font-mono">{formatDateBr(row.dueDate)}</td>
                    <td className="px-3 py-2">{row.description}</td>
                    <td className="px-3 py-2">{row.accountCode ? `${row.accountCode} - ${row.accountName}` : '-'}</td>
                    <td className="px-3 py-2">{row.costCenterCode ? `${row.costCenterCode} - ${row.costCenterName}` : '-'}</td>
                    <td className="px-3 py-2 text-right font-semibold">R$ {row.amount.toFixed(2)}</td>
                    <td className="px-3 py-2">{row.status}</td>
                  </tr>
                ))}
                {!lancamentosData?.rows?.length && (
                  <tr>
                    <td colSpan={6} className="px-3 py-4 text-center text-gray-500">Sem lançamentos no período.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          )}

          {estruturaTab === 'cobranca' && (
          <div className="rounded-lg border border-orange-200 bg-orange-50 p-4 space-y-3">
            <h3 className="font-semibold text-orange-900">Régua de Cobrança (Contas a Receber)</h3>
            <div className="grid grid-cols-1 md:grid-cols-5 gap-2">
              <div className="md:col-span-2">
                <label className={label}>Conta em cobrança</label>
                <select
                  className={input}
                  value={cobrancaContato.contaId}
                  onChange={(e) => setCobrancaContato({ ...cobrancaContato, contaId: e.target.value })}
                >
                  <option value="">Selecione</option>
                  {(cobrancaData?.rows || []).map((row) => (
                    <option key={row.id} value={row.id}>
                      {`${formatDateBr(row.dueDate)} | ${row.description} | R$ ${row.amount.toFixed(2)}`}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={label}>Canal</label>
                <select
                  className={input}
                  value={cobrancaContato.channel}
                  onChange={(e) => setCobrancaContato({ ...cobrancaContato, channel: e.target.value })}
                >
                  <option value="WHATSAPP">WhatsApp</option>
                  <option value="EMAIL">E-mail</option>
                  <option value="PHONE">Telefone</option>
                  <option value="MANUAL">Manual</option>
                </select>
              </div>
              <div>
                <label className={label}>Próxima ação</label>
                <input
                  className={input}
                  type="date"
                  value={cobrancaContato.nextActionDate}
                  onChange={(e) => setCobrancaContato({ ...cobrancaContato, nextActionDate: e.target.value })}
                />
              </div>
              <div className="flex items-end">
                <button onClick={registerCollectionContact} disabled={contasLoading} className="w-full bg-orange-600 text-white px-4 py-2 rounded-lg hover:bg-orange-700 disabled:opacity-60 text-sm font-semibold">
                  Registrar contato
                </button>
              </div>
              <div className="md:col-span-5">
                <label className={label}>Observação de cobrança</label>
                <input
                  className={input}
                  value={cobrancaContato.note}
                  onChange={(e) => setCobrancaContato({ ...cobrancaContato, note: e.target.value })}
                />
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="min-w-full text-xs border border-orange-200 rounded-lg overflow-hidden">
                <thead className="bg-orange-100 text-orange-900">
                  <tr>
                    <th className="px-3 py-2 text-left">Vencimento</th>
                    <th className="px-3 py-2 text-left">Descrição</th>
                    <th className="px-3 py-2 text-right">Valor</th>
                    <th className="px-3 py-2 text-left">Status</th>
                    <th className="px-3 py-2 text-right">Contatos</th>
                    <th className="px-3 py-2 text-left">Último contato</th>
                  </tr>
                </thead>
                <tbody>
                  {(cobrancaData?.rows || []).map((row) => (
                    <tr key={`cob-${row.id}`} className="border-t border-orange-200">
                      <td className="px-3 py-2 font-mono">{formatDateBr(row.dueDate)}</td>
                      <td className="px-3 py-2">{row.description}</td>
                      <td className="px-3 py-2 text-right font-semibold">R$ {row.amount.toFixed(2)}</td>
                      <td className="px-3 py-2">{row.status}</td>
                      <td className="px-3 py-2 text-right">{row.contacts}</td>
                      <td className="px-3 py-2">{row.lastContactAt ? new Date(row.lastContactAt).toLocaleString('pt-BR') : '-'}</td>
                    </tr>
                  ))}
                  {!cobrancaData?.rows?.length && (
                    <tr>
                      <td colSpan={6} className="px-3 py-4 text-center text-gray-500">Sem contas vencidas na régua.</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
          )}

          {estruturaTab === 'conciliacaoBancaria' && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-5 gap-3 text-sm">
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                <p className="text-slate-700">Extrato no período</p>
                <p className="font-bold text-slate-900">{conciliacaoBankResumo?.totalEntries || 0}</p>
              </div>
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3">
                <p className="text-emerald-700">Conciliados</p>
                <p className="font-bold text-emerald-800">{conciliacaoBankResumo?.matchedEntries || 0}</p>
              </div>
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-3">
                <p className="text-amber-700">Pendentes</p>
                <p className="font-bold text-amber-800">{conciliacaoBankResumo?.unmatchedEntries || 0}</p>
              </div>
              <div className="rounded-lg border border-blue-200 bg-blue-50 p-3">
                <p className="text-blue-700">Valor conciliado</p>
                <p className="font-bold text-blue-800">R$ {(conciliacaoBankResumo?.matchedAmount || 0).toFixed(2)}</p>
              </div>
              <div className="rounded-lg border border-violet-200 bg-violet-50 p-3">
                <p className="text-violet-700">Acurácia</p>
                <p className="font-bold text-violet-800">{(conciliacaoBankResumo?.matchPct || 0).toFixed(2)}%</p>
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <h3 className="font-semibold text-slate-800">Filtros da Conciliação Bancária</h3>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => fetchConciliacaoBancaria(true)}
                    disabled={conciliacaoBankLoading}
                    className="bg-slate-700 text-white px-3 py-2 rounded-lg hover:bg-slate-800 disabled:opacity-60 text-xs font-semibold"
                  >
                    {conciliacaoBankLoading ? 'Atualizando...' : 'Atualizar'}
                  </button>
                  <button
                    onClick={exportConciliacaoBancariaXlsx}
                    disabled={conciliacaoBankLoading}
                    className="bg-emerald-600 text-white px-3 py-2 rounded-lg hover:bg-emerald-700 disabled:opacity-60 text-xs font-semibold"
                  >
                    Exportar auditoria XLSX
                  </button>
                  <button
                    onClick={exportConciliacaoBancariaPdf}
                    disabled={conciliacaoBankLoading}
                    className="bg-rose-600 text-white px-3 py-2 rounded-lg hover:bg-rose-700 disabled:opacity-60 text-xs font-semibold"
                  >
                    Exportar auditoria PDF
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-6 gap-2">
                <div>
                  <label className={label}>Início</label>
                  <input
                    className={input}
                    type="date"
                    value={conciliacaoBankFilters.startDate}
                    onChange={(e) => setConciliacaoBankFilters((prev) => ({ ...prev, startDate: e.target.value }))}
                  />
                </div>
                <div>
                  <label className={label}>Fim</label>
                  <input
                    className={input}
                    type="date"
                    value={conciliacaoBankFilters.endDate}
                    onChange={(e) => setConciliacaoBankFilters((prev) => ({ ...prev, endDate: e.target.value }))}
                  />
                </div>
                <div>
                  <label className={label}>Status</label>
                  <select
                    className={input}
                    value={conciliacaoBankFilters.status}
                    onChange={(e) => setConciliacaoBankFilters((prev) => ({ ...prev, status: e.target.value }))}
                  >
                    <option value="ALL">Todos</option>
                    <option value="UNMATCHED">Pendentes</option>
                    <option value="MATCHED">Conciliados</option>
                  </select>
                </div>
                <div>
                  <label className={label}>Limite</label>
                  <input
                    className={input}
                    value={conciliacaoBankFilters.limit}
                    onChange={(e) => setConciliacaoBankFilters((prev) => ({ ...prev, limit: e.target.value }))}
                  />
                </div>
                <div>
                  <label className={label}>Formato importação</label>
                  <select
                    className={input}
                    value={conciliacaoImportFormat}
                    onChange={(e) =>
                      setConciliacaoImportFormat(
                        e.target.value === 'OFX'
                          ? 'OFX'
                          : e.target.value === 'JSON'
                          ? 'JSON'
                          : e.target.value === 'CNAB'
                          ? 'CNAB'
                          : 'CSV'
                      )
                    }
                  >
                    <option value="CSV">CSV</option>
                    <option value="OFX">OFX</option>
                    <option value="JSON">JSON (API Banco)</option>
                    <option value="CNAB">CNAB (Retorno)</option>
                  </select>
                </div>
                {conciliacaoImportFormat === 'CSV' ? (
                  <div>
                    <label className={label}>Delimitador CSV</label>
                    <select
                      className={input}
                      value={conciliacaoCsvDelimiter}
                      onChange={(e) => setConciliacaoCsvDelimiter(e.target.value === ';' ? ';' : ',')}
                    >
                      <option value=";">Ponto e vírgula (;)</option>
                      <option value=",">Vírgula (,)</option>
                    </select>
                  </div>
                ) : conciliacaoImportFormat === 'CNAB' ? (
                  <>
                    <div>
                      <label className={label}>Layout CNAB</label>
                      <select
                        className={input}
                        value={conciliacaoCnabLayout}
                        onChange={(e) =>
                          setConciliacaoCnabLayout(
                            e.target.value === '240'
                              ? '240'
                              : e.target.value === '400'
                              ? '400'
                              : 'AUTO'
                          )
                        }
                      >
                        <option value="AUTO">Auto</option>
                        <option value="240">CNAB 240</option>
                        <option value="400">CNAB 400</option>
                      </select>
                    </div>
                    <div>
                      <label className={label}>Direção padrão</label>
                      <select
                        className={input}
                        value={conciliacaoCnabDirection}
                        onChange={(e) => setConciliacaoCnabDirection(e.target.value === 'OUT' ? 'OUT' : 'IN')}
                      >
                        <option value="IN">Entrada (recebimento)</option>
                        <option value="OUT">Saída (pagamento)</option>
                      </select>
                    </div>
                  </>
                ) : (
                  <label className="flex items-center gap-2 text-sm pt-7">
                    <input
                      type="checkbox"
                      checked={conciliacaoSkipDuplicates}
                      onChange={(e) => setConciliacaoSkipDuplicates(e.target.checked)}
                    />
                    Pular duplicidades (FITID/descrição)
                  </label>
                )}
                {conciliacaoImportFormat === 'CNAB' && (
                  <label className="flex items-center gap-2 text-sm pt-7">
                    <input
                      type="checkbox"
                      checked={conciliacaoSkipDuplicates}
                      onChange={(e) => setConciliacaoSkipDuplicates(e.target.checked)}
                    />
                    Pular duplicidades por data/valor/documento
                  </label>
                )}
              </div>

              {conciliacaoBankActiveFilterChips.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Filtros ativos:</span>
                  {conciliacaoBankActiveFilterChips.map((chip) => (
                    <span
                      key={chip}
                      className="inline-flex rounded-full border border-cyan-200 bg-cyan-50 px-3 py-1 text-xs font-semibold text-cyan-800"
                    >
                      {chip}
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-sm">
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-3">
                <p className="text-amber-700">Pendências</p>
                <p className="font-bold text-amber-800">{conciliacaoExceptionStats.pendentes}</p>
              </div>
              <div className="rounded-lg border border-rose-200 bg-rose-50 p-3">
                <p className="text-rose-700">Match fraco (&lt; 80)</p>
                <p className="font-bold text-rose-800">{conciliacaoExceptionStats.matchFraco}</p>
              </div>
              <div className="rounded-lg border border-violet-200 bg-violet-50 p-3">
                <p className="text-violet-700">Match manual</p>
                <p className="font-bold text-violet-800">{conciliacaoExceptionStats.matchManual}</p>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                <p className="text-slate-700">Sem documento de referência</p>
                <p className="font-bold text-slate-800">{conciliacaoExceptionStats.semDocumento}</p>
              </div>
            </div>

            <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
              <div className="rounded-lg border border-blue-200 bg-blue-50 p-4 space-y-3">
                <h3 className="font-semibold text-blue-900">{`Importar Extrato (${conciliacaoImportFormat})`}</h3>
                <input
                  type="file"
                  accept={
                    conciliacaoImportFormat === 'OFX'
                      ? '.ofx,text/plain,application/x-ofx'
                      : conciliacaoImportFormat === 'JSON'
                      ? '.json,application/json,text/plain'
                      : conciliacaoImportFormat === 'CNAB'
                      ? '.ret,.txt,text/plain'
                      : '.csv,text/csv'
                  }
                  className="text-xs"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    const name = file.name.toLowerCase();
                    if (name.endsWith('.ofx')) setConciliacaoImportFormat('OFX');
                    if (name.endsWith('.json')) setConciliacaoImportFormat('JSON');
                    if (name.endsWith('.csv')) setConciliacaoImportFormat('CSV');
                    if (name.endsWith('.ret') || name.endsWith('.txt')) setConciliacaoImportFormat('CNAB');
                    file
                      .text()
                      .then((text) => setConciliacaoCsvText(text))
                      .catch(() => notify('error', 'Não foi possível ler o arquivo de extrato.'));
                  }}
                />
                <textarea
                  className={`${input} min-h-[140px] font-mono text-xs`}
                  value={conciliacaoCsvText}
                  onChange={(e) => setConciliacaoCsvText(e.target.value)}
                  placeholder={
                    conciliacaoImportFormat === 'OFX'
                      ? 'Cole aqui o conteúdo OFX (com STMTTRN).'
                      : conciliacaoImportFormat === 'JSON'
                      ? 'Cole aqui o JSON (array de transações ou {"transactions": [...] }).'
                      : conciliacaoImportFormat === 'CNAB'
                      ? 'Cole aqui o CNAB retorno (240 ou 400).'
                      : 'Cole aqui o conteúdo CSV do extrato bancário (com cabeçalho).'
                  }
                />
                <button
                  onClick={importConciliacaoCsv}
                  disabled={conciliacaoBankLoading}
                  className="bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700 disabled:opacity-60 text-sm font-semibold"
                >
                  {`Importar ${conciliacaoImportFormat}`}
                </button>
              </div>

              <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 space-y-3">
                <h3 className="font-semibold text-emerald-900">Auto-match</h3>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                  <div>
                    <label className={label}>Tolerância (R$)</label>
                    <input
                      className={input}
                      value={conciliacaoAutoParams.toleranceAmount}
                      onChange={(e) => setConciliacaoAutoParams((prev) => ({ ...prev, toleranceAmount: e.target.value }))}
                    />
                  </div>
                  <div>
                    <label className={label}>Diferença de dias</label>
                    <input
                      className={input}
                      value={conciliacaoAutoParams.maxDayDiff}
                      onChange={(e) => setConciliacaoAutoParams((prev) => ({ ...prev, maxDayDiff: e.target.value }))}
                    />
                  </div>
                  <label className="flex items-center gap-2 text-sm pt-7">
                    <input
                      type="checkbox"
                      checked={conciliacaoAutoParams.overwriteExisting}
                      onChange={(e) => setConciliacaoAutoParams((prev) => ({ ...prev, overwriteExisting: e.target.checked }))}
                    />
                    Sobrescrever matches existentes
                  </label>
                </div>
                <button
                  onClick={runAutoMatchConciliacao}
                  disabled={conciliacaoBankLoading}
                  className="bg-emerald-600 text-white px-4 py-2 rounded-lg hover:bg-emerald-700 disabled:opacity-60 text-sm font-semibold"
                >
                  Executar auto-match
                </button>
              </div>
            </div>

            <div className="rounded-lg border border-violet-200 bg-violet-50 p-4 space-y-3">
              <h3 className="font-semibold text-violet-900">Match manual</h3>
              <div className="grid grid-cols-1 md:grid-cols-5 gap-2">
                <div className="md:col-span-2">
                  <label className={label}>Lançamento de extrato</label>
                  <select
                    className={input}
                    value={conciliacaoManual.extratoId}
                    onChange={(e) =>
                      setConciliacaoManual((prev) => ({ ...prev, extratoId: e.target.value, contaId: '' }))
                    }
                  >
                    <option value="">Selecione</option>
                    {conciliacaoBankRows
                      .filter((row) => !row.matchedContaId)
                      .map((row) => (
                        <option key={row.id} value={row.id}>
                          {`${formatDateBr(row.txDate)} | ${row.direction} | R$ ${row.amount.toFixed(2)} | ${row.description}`}
                        </option>
                      ))}
                  </select>
                </div>
                <div className="md:col-span-2">
                  <label className={label}>Conta paga</label>
                  <select
                    className={input}
                    value={conciliacaoManual.contaId}
                    onChange={(e) => setConciliacaoManual((prev) => ({ ...prev, contaId: e.target.value }))}
                  >
                    <option value="">Selecione</option>
                    {contasPagasCandidatas.map((row) => (
                      <option key={row.id} value={row.id}>
                        {`${formatDateBr(row.dueDate)} | ${row.kind} | R$ ${(row.paidAmount ?? row.amount).toFixed(2)} | ${row.description}`}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex items-end">
                  <button
                    onClick={runManualMatchConciliacao}
                    disabled={conciliacaoBankLoading}
                    className="w-full bg-violet-600 text-white px-4 py-2 rounded-lg hover:bg-violet-700 disabled:opacity-60 text-sm font-semibold"
                  >
                    Vincular match
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-5 gap-2">
                <div className="md:col-span-4">
                  <label className={label}>Observação</label>
                  <input
                    className={input}
                    value={conciliacaoManual.note}
                    onChange={(e) => setConciliacaoManual((prev) => ({ ...prev, note: e.target.value }))}
                    placeholder="Observação opcional para auditoria"
                  />
                </div>
                <label className="flex items-center gap-2 text-sm pt-7">
                  <input
                    type="checkbox"
                    checked={conciliacaoManual.force}
                    onChange={(e) => setConciliacaoManual((prev) => ({ ...prev, force: e.target.checked }))}
                  />
                  Forçar match
                </label>
              </div>
              {selectedExtratoRow && (
                <div className="rounded border border-violet-200 bg-white p-3 space-y-2">
                  <h4 className="text-sm font-semibold text-violet-900">Sugestões inteligentes</h4>
                  {sugestoesMatchManual.length ? (
                    <div className="space-y-1">
                      {sugestoesMatchManual.map((sug) => (
                        <button
                          key={sug.contaId}
                          onClick={() => setConciliacaoManual((prev) => ({ ...prev, contaId: sug.contaId }))}
                          className="w-full text-left rounded border border-violet-200 px-2 py-2 hover:bg-violet-50"
                        >
                          <p className="text-xs font-semibold text-slate-800">
                            {`${sug.row.kind} | ${sug.row.description} | R$ ${(sug.row.paidAmount ?? sug.row.amount).toFixed(2)}`}
                          </p>
                          <p className="text-[11px] text-slate-600">
                            {`Score ${sug.score.toFixed(2)} | Δvalor R$ ${sug.amountDiff.toFixed(2)} | Δdias ${sug.dayDiff} | ${sug.reason}`}
                          </p>
                        </button>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-slate-500">Sem sugestões automáticas para este lançamento de extrato.</p>
                  )}
                </div>
              )}
            </div>

            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="min-w-full text-xs">
                <thead className="bg-slate-100 text-slate-800">
                  <tr>
                    <th className="px-3 py-2 text-left">Data</th>
                    <th className="px-3 py-2 text-left">Descrição</th>
                    <th className="px-3 py-2 text-left">Direção</th>
                    <th className="px-3 py-2 text-right">Valor</th>
                    <th className="px-3 py-2 text-left">Match</th>
                    <th className="px-3 py-2 text-left">Conta vinculada</th>
                    <th className="px-3 py-2 text-left">Detalhes</th>
                  </tr>
                </thead>
                <tbody>
                  {conciliacaoBankRows.map((row) => (
                    <tr key={row.id} className="border-t border-slate-200">
                      <td className="px-3 py-2 font-mono">{formatDateBr(row.txDate)}</td>
                      <td className="px-3 py-2">{row.description}</td>
                      <td className="px-3 py-2">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                            row.direction === 'IN' ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
                          }`}
                        >
                          {row.direction === 'IN' ? 'Entrada' : 'Saída'}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-right font-semibold">R$ {row.amount.toFixed(2)}</td>
                      <td className="px-3 py-2">
                        {row.matchedContaId ? (
                          <span className="inline-flex px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[11px] font-semibold">
                            {row.matchRule === 'MANUAL' ? 'Manual' : 'Automático'}
                          </span>
                        ) : (
                          <span className="inline-flex px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[11px] font-semibold">
                            Pendente
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2">
                        {row.conta
                          ? `${row.conta.kind} | R$ ${(row.conta.amount || 0).toFixed(2)} | ${row.conta.description || '-'}`
                          : '-'}
                      </td>
                      <td className="px-3 py-2">
                        <p>{row.documentRef ? `Doc: ${row.documentRef}` : 'Sem documento'}</p>
                        <p className="text-slate-500">
                          {row.matchScore !== null ? `Score ${row.matchScore.toFixed(2)}` : 'Sem score'}
                        </p>
                      </td>
                    </tr>
                  ))}
                  {!conciliacaoBankRows.length && (
                    <tr>
                      <td colSpan={7} className="px-3 py-4 text-center text-gray-500">
                        Sem dados de conciliação bancária no período filtrado.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
          )}
        </div>
        )}
      </section>
      )}

      {activeView === 'conciliacao' && (
      <section className={card}>
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <h2 className="text-lg font-semibold text-gray-800">Health automático da Conciliação</h2>
          <button
            onClick={fetchAutoHealth}
            disabled={autoLoading}
            className="bg-indigo-600 text-white px-4 py-2 rounded-lg hover:bg-indigo-700 disabled:opacity-60 text-sm font-semibold"
          >
            {autoLoading ? 'Processando...' : 'Executar health'}
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className={label}>Máx. pendente (%)</label>
            <input
              className={input}
              value={autoThresholds.pendingMaxPct}
              onChange={(e) => setAutoThresholds({ ...autoThresholds, pendingMaxPct: e.target.value })}
            />
          </div>
          <div>
            <label className={label}>Máx. divergente (%)</label>
            <input
              className={input}
              value={autoThresholds.divergentMaxPct}
              onChange={(e) => setAutoThresholds({ ...autoThresholds, divergentMaxPct: e.target.value })}
            />
          </div>
          <div>
            <label className={label}>Máx. sem referência (%)</label>
            <input
              className={input}
              value={autoThresholds.missingReferenceMaxPct}
              onChange={(e) =>
                setAutoThresholds({ ...autoThresholds, missingReferenceMaxPct: e.target.value })
              }
            />
          </div>
        </div>

        {autoData && (
          <div className="space-y-3">
            <div
              className={`rounded-lg px-4 py-3 border text-sm font-semibold ${
                autoData.status === 'HEALTHY'
                  ? 'bg-green-50 border-green-200 text-green-800'
                  : autoData.status === 'WARNING'
                  ? 'bg-yellow-50 border-yellow-200 text-yellow-800'
                  : 'bg-red-50 border-red-200 text-red-800'
              }`}
            >
              Status automático: {autoData.status}
            </div>

            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-sm">
              <div className="rounded-lg border border-gray-200 p-3 bg-gray-50">
                <p className="text-gray-500">Pendente (%)</p>
                <p className="font-bold text-gray-800">{autoData.metrics.pendingPct.toFixed(2)}%</p>
              </div>
              <div className="rounded-lg border border-gray-200 p-3 bg-gray-50">
                <p className="text-gray-500">Divergente (%)</p>
                <p className="font-bold text-gray-800">{autoData.metrics.divergentPct.toFixed(2)}%</p>
              </div>
              <div className="rounded-lg border border-gray-200 p-3 bg-gray-50">
                <p className="text-gray-500">Sem referência (%)</p>
                <p className="font-bold text-gray-800">{autoData.metrics.missingReferencePct.toFixed(2)}%</p>
              </div>
              <div className="rounded-lg border border-gray-200 p-3 bg-gray-50">
                <p className="text-gray-500">Total de transações</p>
                <p className="font-bold text-gray-800">{autoData.metrics.total}</p>
              </div>
            </div>

            {autoData.alerts.length > 0 && (
              <div className="space-y-2">
                {autoData.alerts.map((alert) => (
                  <div
                    key={alert.code}
                    className={`rounded-lg border px-3 py-2 text-sm ${
                      alert.severity === 'critical'
                        ? 'bg-red-50 border-red-200 text-red-800'
                        : 'bg-yellow-50 border-yellow-200 text-yellow-800'
                    }`}
                  >
                    {alert.code}: {alert.message}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </section>
      )}

      {activeView === 'dre' && (
      <section className={card}>
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <h2 className="text-lg font-semibold text-gray-800">DRE operacional da bilheteria</h2>
          <div className="flex gap-2">
            <button
              onClick={fetchDre}
              disabled={dreLoading}
              className="bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700 disabled:opacity-60 text-sm font-semibold"
            >
              {dreLoading ? 'Gerando...' : 'Gerar DRE'}
            </button>
            <button
              onClick={exportDreXlsx}
              disabled={dreLoading}
              className="bg-emerald-600 text-white px-4 py-2 rounded-lg hover:bg-emerald-700 disabled:opacity-60 text-sm font-semibold"
            >
              Exportar DRE XLSX
            </button>
            <button
              onClick={exportDrePdf}
              disabled={dreLoading}
              className="bg-rose-600 text-white px-4 py-2 rounded-lg hover:bg-rose-700 disabled:opacity-60 text-sm font-semibold"
            >
              Exportar DRE PDF
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-7 gap-4">
          <div>
            <label className={label}>Data inicial</label>
            <input
              className={input}
              type="date"
              value={dreFilters.startDate}
              onChange={(e) => setDreFilters({ ...dreFilters, startDate: e.target.value })}
            />
          </div>
          <div>
            <label className={label}>Data final</label>
            <input
              className={input}
              type="date"
              value={dreFilters.endDate}
              onChange={(e) => setDreFilters({ ...dreFilters, endDate: e.target.value })}
            />
          </div>
          <div>
            <label className={label}>Taxa PIX (%)</label>
            <input
              className={input}
              value={dreFilters.pixFeeRate}
              onChange={(e) => setDreFilters({ ...dreFilters, pixFeeRate: e.target.value })}
            />
          </div>
          <div>
            <label className={label}>Taxa Débito (%)</label>
            <input
              className={input}
              value={dreFilters.debitFeeRate}
              onChange={(e) => setDreFilters({ ...dreFilters, debitFeeRate: e.target.value })}
            />
          </div>
          <div>
            <label className={label}>Taxa Crédito (%)</label>
            <input
              className={input}
              value={dreFilters.creditFeeRate}
              onChange={(e) => setDreFilters({ ...dreFilters, creditFeeRate: e.target.value })}
            />
          </div>
          <div>
            <label className={label}>Taxa Dinheiro (%)</label>
            <input
              className={input}
              value={dreFilters.cashFeeRate}
              onChange={(e) => setDreFilters({ ...dreFilters, cashFeeRate: e.target.value })}
            />
          </div>
          <div>
            <label className={label}>Custo fixo (R$)</label>
            <input
              className={input}
              value={dreFilters.fixedCost}
              onChange={(e) => setDreFilters({ ...dreFilters, fixedCost: e.target.value })}
            />
          </div>
        </div>

        {dreData && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 md:grid-cols-5 gap-3 text-sm">
              <div className="rounded-lg border border-gray-200 p-3 bg-gray-50">
                <p className="text-gray-500">Receita bruta</p>
                <p className="font-bold text-gray-800">R$ {dreData.summary.grossRevenue.toFixed(2)}</p>
              </div>
              <div className="rounded-lg border border-red-200 p-3 bg-red-50">
                <p className="text-red-700">Cancelamentos</p>
                <p className="font-bold text-red-800">R$ {dreData.summary.cancellationsValue.toFixed(2)}</p>
              </div>
              <div className="rounded-lg border border-blue-200 p-3 bg-blue-50">
                <p className="text-blue-700">Receita Líquida</p>
                <p className="font-bold text-blue-800">R$ {dreData.summary.netRevenue.toFixed(2)}</p>
              </div>
              <div className="rounded-lg border border-yellow-200 p-3 bg-yellow-50">
                <p className="text-yellow-700">Taxas + impostos</p>
                <p className="font-bold text-yellow-800">
                  R$ {(dreData.summary.estimatedTaxes + dreData.summary.serviceFees + dreData.summary.paymentFees).toFixed(2)}
                </p>
              </div>
              <div className="rounded-lg border border-green-200 p-3 bg-green-50">
                <p className="text-green-700">Resultado operacional</p>
                <p className="font-bold text-green-800">R$ {dreData.summary.netOperationalResult.toFixed(2)}</p>
              </div>
            </div>
            <div className="text-sm text-gray-600">
              Margem líquida: <strong>{dreData.summary.netMarginPct.toFixed(2)}%</strong> | Ingressos vendidos: <strong>{dreData.summary.ticketsSold}</strong>
            </div>
          </div>
        )}
      </section>
      )}

      {activeView === 'snapshots' && (
      <section className={card}>
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <h2 className="text-lg font-semibold text-gray-800">Snapshots Diários do DRE</h2>
          <div className="flex gap-2">
            <button
              onClick={generateDailySnapshot}
              disabled={snapshotLoading}
              className="bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700 disabled:opacity-60 text-sm font-semibold"
            >
              Gerar snapshot do dia
            </button>
            <button
              onClick={runSnapshotBackfill}
              disabled={snapshotLoading}
              className="bg-violet-600 text-white px-4 py-2 rounded-lg hover:bg-violet-700 disabled:opacity-60 text-sm font-semibold"
            >
              Backfill período
            </button>
            <button
              onClick={fetchSnapshotHistory}
              disabled={snapshotLoading}
              className="bg-emerald-600 text-white px-4 py-2 rounded-lg hover:bg-emerald-700 disabled:opacity-60 text-sm font-semibold"
            >
              Atualizar Histórico
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className={label}>Data inicial</label>
            <input
              className={input}
              type="date"
              value={snapshotFilters.startDate}
              onChange={(e) => setSnapshotFilters({ ...snapshotFilters, startDate: e.target.value })}
            />
          </div>
          <div>
            <label className={label}>Data final</label>
            <input
              className={input}
              type="date"
              value={snapshotFilters.endDate}
              onChange={(e) => setSnapshotFilters({ ...snapshotFilters, endDate: e.target.value })}
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full text-xs border border-gray-200 rounded-lg overflow-hidden">
            <thead className="bg-gray-100 text-gray-700">
              <tr>
                <th className="px-3 py-2 text-left">Data Snapshot</th>
                <th className="px-3 py-2 text-right">Receita Líquida</th>
                <th className="px-3 py-2 text-right">Resultado operacional</th>
                <th className="px-3 py-2 text-right">Margem</th>
                <th className="px-3 py-2 text-right">Ingressos</th>
                <th className="px-3 py-2 text-right">Pedidos pagos</th>
                <th className="px-3 py-2 text-left">Atualizado em</th>
              </tr>
            </thead>
            <tbody>
              {snapshotRows.map((row) => (
                <tr key={row.id} className="border-t border-gray-200">
                  <td className="px-3 py-2 font-mono">{formatDateBr(row.snapshotDate)}</td>
                  <td className="px-3 py-2 text-right">R$ {row.summary.netRevenue.toFixed(2)}</td>
                  <td className="px-3 py-2 text-right">R$ {row.summary.netOperationalResult.toFixed(2)}</td>
                  <td className="px-3 py-2 text-right">{row.summary.netMarginPct.toFixed(2)}%</td>
                  <td className="px-3 py-2 text-right">{row.summary.ticketsSold}</td>
                  <td className="px-3 py-2 text-right">{row.summary.paidOrders}</td>
                  <td className="px-3 py-2">{new Date(row.updatedAt).toLocaleString('pt-BR')}</td>
                </tr>
              ))}
              {snapshotRows.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-3 py-4 text-center text-gray-500">
                    Nenhum snapshot encontrado. Gere o snapshot do dia ou rode backfill.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
      )}

      {activeView === 'conciliacao' && (
      <section className={`${card} space-y-4`}>
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div>
            <h2 className="text-lg font-semibold text-gray-800">Filtros de conciliação</h2>
            <p className="text-sm text-gray-500 mt-1">Defina o recorte para consultar divergências, pendências e lotes conciliados.</p>
          </div>
          <div className="flex gap-2">
            <button
              onClick={fetchSettlement}
              disabled={loading}
              className="bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700 disabled:opacity-60 text-sm font-semibold"
            >
              {loading ? 'Carregando...' : 'Consultar'}
            </button>
            <button
              onClick={exportXlsx}
              disabled={loading}
              className="bg-emerald-600 text-white px-4 py-2 rounded-lg hover:bg-emerald-700 disabled:opacity-60 text-sm font-semibold"
            >
              Exportar XLSX
            </button>
            <button
              onClick={exportPdf}
              disabled={loading}
              className="bg-rose-600 text-white px-4 py-2 rounded-lg hover:bg-rose-700 disabled:opacity-60 text-sm font-semibold"
            >
              Exportar PDF
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
          <div>
            <label className={label}>Data inicial</label>
            <input
              className={input}
              type="date"
              value={filters.startDate}
              onChange={(e) => setFilters({ ...filters, startDate: e.target.value })}
            />
          </div>
          <div>
            <label className={label}>Data final</label>
            <input
              className={input}
              type="date"
              value={filters.endDate}
              onChange={(e) => setFilters({ ...filters, endDate: e.target.value })}
            />
          </div>
          <div>
            <label className={label}>Método</label>
            <select
              className={input}
              value={filters.method}
              onChange={(e) => setFilters({ ...filters, method: e.target.value })}
            >
              <option value="">Todos</option>
              <option value="PIX">PIX</option>
              <option value="CREDITO">Crédito</option>
              <option value="DEBITO">Débito</option>
              <option value="DINHEIRO">Dinheiro</option>
            </select>
          </div>
          <div>
            <label className={label}>Status DB</label>
            <input
              className={input}
              placeholder="APPROVED"
              value={filters.status}
              onChange={(e) => setFilters({ ...filters, status: e.target.value.toUpperCase() })}
            />
          </div>
          <div>
            <label className={label}>Limite</label>
            <input
              className={input}
              type="number"
              min={1}
              max={2000}
              value={filters.limit}
              onChange={(e) => setFilters({ ...filters, limit: e.target.value })}
            />
          </div>
        </div>
      </section>
      )}

      {activeView === 'conciliacao' && (
      <section className={`${card} space-y-3`}>
        <div>
          <h2 className="text-lg font-semibold text-gray-800">Busca e paginação</h2>
          <p className="text-sm text-gray-500 mt-1">
            Refine a auditoria por identificadores da transação e controle o volume exibido por página.
          </p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <div>
            <label className={label}>Buscar por Order ID</label>
            <input
              className={input}
              value={search.orderId}
              onChange={(e) => {
                setSearch({ ...search, orderId: e.target.value });
                setPage(1);
              }}
              placeholder="order / pedido..."
            />
          </div>
          <div>
            <label className={label}>Buscar por NSU/Autorização</label>
            <input
              className={input}
              value={search.nsu}
              onChange={(e) => {
                setSearch({ ...search, nsu: e.target.value });
                setPage(1);
              }}
              placeholder="nsu/Autorização..."
            />
          </div>
          <div>
            <label className={label}>Buscar por Transaction ID</label>
            <input
              className={input}
              value={search.transactionId}
              onChange={(e) => {
                setSearch({ ...search, transactionId: e.target.value });
                setPage(1);
              }}
              placeholder="payment / db / provider..."
            />
          </div>
          <div>
            <label className={label}>Itens por página</label>
            <select
              className={input}
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setPage(1);
              }}
            >
              <option value={25}>25</option>
              <option value={50}>50</option>
              <option value={100}>100</option>
              <option value={200}>200</option>
            </select>
          </div>
        </div>
        <div className="mt-3 grid grid-cols-2 md:grid-cols-4 gap-3 rounded-lg border border-gray-200 bg-gray-50 p-3 text-sm">
          <div>
            <p className="text-gray-500">Registros filtrados</p>
            <p className="font-bold text-gray-800">{filteredRows.length}</p>
          </div>
          <div>
            <p className="text-gray-500">Página atual</p>
            <p className="font-bold text-gray-800">{currentPage} de {totalPages}</p>
          </div>
          <div>
            <p className="text-gray-500">Itens por página</p>
            <p className="font-bold text-gray-800">{pageSize}</p>
          </div>
          <div>
            <p className="text-gray-500">Método filtrado</p>
            <p className="font-bold text-gray-800">{filters.method || 'Todos'}</p>
          </div>
        </div>
      </section>
      )}

      {data && activeView === 'conciliacao' && (
        <>
          <section className={`${card} space-y-3`}>
            <div>
              <h2 className="text-lg font-semibold text-gray-800">Resumo da conciliação</h2>
              <p className="text-sm text-gray-500">Veja rapidamente volume, valor bruto, divergências e pendências do recorte atual.</p>
            </div>
            <div className="grid grid-cols-2 md:grid-cols-6 gap-3 text-sm">
              <div className="rounded-lg border border-gray-200 p-3 bg-gray-50">
                <p className="text-gray-500">Transações</p>
                <p className="font-bold text-gray-800">{data.totals.count}</p>
              </div>
              <div className="rounded-lg border border-gray-200 p-3 bg-gray-50">
                <p className="text-gray-500">Bruto</p>
                <p className="font-bold text-gray-800">R$ {data.totals.grossAmount.toFixed(2)}</p>
              </div>
              <div className="rounded-lg border border-green-200 p-3 bg-green-50">
                <p className="text-green-700">Capturadas</p>
                <p className="font-bold text-green-800">{data.totals.matchedCount}</p>
              </div>
              <div className="rounded-lg border border-red-200 p-3 bg-red-50">
                <p className="text-red-700">Divergentes</p>
                <p className="font-bold text-red-800">{data.totals.divergentCount}</p>
              </div>
              <div className="rounded-lg border border-yellow-200 p-3 bg-yellow-50">
                <p className="text-yellow-700">Pendentes</p>
                <p className="font-bold text-yellow-800">{data.totals.pendingCount}</p>
              </div>
              <div className="rounded-lg border border-orange-200 p-3 bg-orange-50">
                <p className="text-orange-700">Sem referência</p>
                <p className="font-bold text-orange-800">{data.totals.missingReferenceCount}</p>
              </div>
            </div>
          </section>

          <section className={`${card} space-y-3`}>
            <div>
              <h2 className="text-lg font-semibold text-gray-800">Consolidado por lote</h2>
              <p className="text-sm text-gray-500">Compare quantidade, valor bruto e divergências por lote processado.</p>
            </div>
            <div className="space-y-3 md:hidden">
              {data.byBatch.map((batch) => (
                <div key={`${batch.batchId}-mobile`} className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-500">Lote</p>
                      <p className="font-mono text-sm font-bold text-gray-800">{batch.batchId}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-500">Bruto</p>
                      <p className="text-base font-bold text-gray-900">R$ {batch.grossAmount.toFixed(2)}</p>
                    </div>
                  </div>
                  <div className="mt-3 grid grid-cols-3 gap-2 text-center text-xs">
                    <div className="rounded-lg border border-gray-200 bg-gray-50 px-2 py-2">
                      <p className="text-gray-500">Qtd</p>
                      <p className="font-bold text-gray-800">{batch.count}</p>
                    </div>
                    <div className="rounded-lg border border-green-200 bg-green-50 px-2 py-2">
                      <p className="text-green-700">Capturadas</p>
                      <p className="font-bold text-green-800">{batch.matchedCount}</p>
                    </div>
                    <div className="rounded-lg border border-red-200 bg-red-50 px-2 py-2">
                      <p className="text-red-700">Divergentes</p>
                      <p className="font-bold text-red-800">{batch.divergentCount}</p>
                    </div>
                  </div>
                </div>
              ))}
              {data.byBatch.length === 0 && (
                <div className="rounded-xl border border-gray-200 bg-gray-50 px-4 py-5 text-center text-sm text-gray-500">
                  Sem dados de lote no período.
                </div>
              )}
            </div>
            <div className="hidden overflow-x-auto md:block">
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
                  {data.byBatch.map((batch) => (
                    <tr key={batch.batchId} className="border-t border-gray-200">
                      <td className="px-3 py-2 font-mono">{batch.batchId}</td>
                      <td className="px-3 py-2 text-right">{batch.count}</td>
                      <td className="px-3 py-2 text-right">R$ {batch.grossAmount.toFixed(2)}</td>
                      <td className="px-3 py-2 text-right text-green-700 font-semibold">{batch.matchedCount}</td>
                      <td className="px-3 py-2 text-right text-red-700 font-semibold">{batch.divergentCount}</td>
                    </tr>
                  ))}
                  {data.byBatch.length === 0 && (
                    <tr>
                      <td colSpan={5} className="px-3 py-4 text-center text-gray-500">
                        Sem dados de lote no período.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>

          <section className={`${card} space-y-3`}>
            <div>
              <h2 className="text-lg font-semibold text-gray-800">Transações ({filteredRows.length})</h2>
              <p className="text-sm text-gray-500">Audite linha a linha e avance pelas páginas sem perder o contexto do recorte.</p>
            </div>
            <div className="flex items-center justify-between text-sm">
              <p className="text-gray-600">
                Página {currentPage} de {totalPages} · exibindo {pagedRows.length} registro(s)
              </p>
              <div className="flex gap-2">
                <button
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  disabled={currentPage <= 1}
                  className="px-3 py-1 rounded border border-gray-300 text-gray-700 disabled:opacity-50"
                >
                  Anterior
                </button>
                <button
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  disabled={currentPage >= totalPages}
                  className="px-3 py-1 rounded border border-gray-300 text-gray-700 disabled:opacity-50"
                >
                  Próxima
                </button>
              </div>
            </div>
            <div className="space-y-3 md:hidden">
              {pagedRows.map((row) => {
                const statusMeta = getConciliationStatusMeta(row.reconciliationStatus);
                return (
                  <div key={`${row.dbTransactionId}-mobile`} className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-500">Pedido</p>
                        <p className="font-mono text-sm font-bold text-gray-800">{row.orderId.slice(0, 10)}...</p>
                      </div>
                      <span className={`inline-flex rounded-full px-2 py-1 text-[11px] font-semibold ${statusMeta.className}`}>
                        {statusMeta.label}
                      </span>
                    </div>

                    <div className="mt-3 grid grid-cols-1 gap-3">
                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-500">Método</p>
                          <p className="text-sm font-semibold text-gray-700">{row.method}</p>
                        </div>
                        <div className="text-right">
                          <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-500">Valor</p>
                          <p className="text-base font-bold text-gray-900">R$ {row.amount.toFixed(2)}</p>
                        </div>
                      </div>
                      <div>
                        <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-500">ID da transação</p>
                        <p className="font-mono text-xs text-gray-700 break-all">{row.paymentTransactionId || row.dbTransactionId}</p>
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-500">NSU/Autorização</p>
                          <p className="font-mono text-xs text-gray-700 break-all">{row.authorizationCode || row.nsu || '-'}</p>
                        </div>
                        <div>
                          <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-500">Lote</p>
                          <p className="font-mono text-xs text-gray-700 break-all">{row.batchId}</p>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
              {pagedRows.length === 0 && (
                <div className="rounded-xl border border-gray-200 bg-gray-50 px-4 py-5 text-center text-sm text-gray-500">
                  Nenhuma transação encontrada com os filtros atuais.
                </div>
              )}
            </div>
            <div className="hidden overflow-x-auto md:block">
              <table className="min-w-full text-xs border border-gray-200 rounded-lg overflow-hidden">
                <thead className="bg-gray-100 text-gray-700">
                  <tr>
                    <th className="px-3 py-2 text-left">Pedido</th>
                    <th className="px-3 py-2 text-left">Método</th>
                    <th className="px-3 py-2 text-right">Valor</th>
                    <th className="px-3 py-2 text-left">ID da transação</th>
                    <th className="px-3 py-2 text-left">NSU/Autorização</th>
                    <th className="px-3 py-2 text-left">Lote</th>
                    <th className="px-3 py-2 text-left">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {pagedRows.map((row) => {
                    const statusMeta = getConciliationStatusMeta(row.reconciliationStatus);
                    return (
                    <tr key={row.dbTransactionId} className="border-t border-gray-200">
                      <td className="px-3 py-2 font-mono">{row.orderId.slice(0, 10)}...</td>
                      <td className="px-3 py-2">{row.method}</td>
                      <td className="px-3 py-2 text-right">R$ {row.amount.toFixed(2)}</td>
                      <td className="px-3 py-2 font-mono">
                        {row.paymentTransactionId || row.dbTransactionId}
                      </td>
                      <td className="px-3 py-2 font-mono">{row.authorizationCode || row.nsu || '-'}</td>
                      <td className="px-3 py-2 font-mono">{row.batchId}</td>
                      <td className="px-3 py-2">
                        <span className={`px-2 py-1 rounded text-[11px] font-semibold ${statusMeta.className}`}>
                          {statusMeta.label}
                        </span>
                      </td>
                    </tr>
                    );
                  })}
                  {pagedRows.length === 0 && (
                    <tr>
                      <td colSpan={7} className="px-3 py-4 text-center text-gray-500">
                        Nenhuma transação encontrada com os filtros atuais.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}










