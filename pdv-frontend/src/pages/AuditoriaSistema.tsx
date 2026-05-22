import { useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { API_BASE_URL } from '../lib/apiBase';
import { exportCustomPdf, exportCustomXlsx } from '../lib/reportExport';

type AuditStatus = 'SUCCESS' | 'FAILURE';

interface AuditLog {
  id: string;
  user_id: string | null;
  user_email: string | null;
  user_role: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  status: AuditStatus;
  details: unknown;
  ip_address: string | null;
  user_agent: string | null;
  created_at: string;
}

interface PdvAuditActionSummary {
  action: string;
  total: number;
  success_count: number;
  failure_count: number;
  last_event_at: string;
}

interface PdvAuditOperatorSummary {
  user_id: string | null;
  user_email: string | null;
  user_role: string | null;
  total: number;
  success_count: number;
  failure_count: number;
  last_event_at: string;
}

interface PdvAuditSummaryResponse {
  totals: {
    total: number;
    success: number;
    failure: number;
  };
  byAction: PdvAuditActionSummary[];
  byOperator: PdvAuditOperatorSummary[];
  recentEvents: AuditLog[];
}

type AuditFilters = {
  action: string;
  entityType: string;
  status: 'ALL' | AuditStatus;
  userId: string;
  startDate: string;
  endDate: string;
  limit: number;
};

const card = 'bg-white rounded-xl border border-gray-200 shadow-sm p-5';
const input = 'w-full rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500';
const label = 'block text-sm font-semibold text-slate-700 mb-1';

const defaultFilters: AuditFilters = {
  action: '',
  entityType: '',
  status: 'ALL',
  userId: '',
  startDate: '',
  endDate: '',
  limit: 120,
};

const PDV_AUDIT_ACTIONS = new Set([
  'PDV_ORDER_CREATE',
  'PDV_ORDER_CANCEL',
  'PDV_ORDER_REPRINT',
  'PDV_PAYMENT_CANCEL',
  'CAIXA_ABRIR',
  'CAIXA_FECHAR',
  'CAIXA_MOVIMENTACAO_CREATE',
]);

export function AuditoriaSistema() {
  const { token, user } = useAuth();
  const location = useLocation();

  const [loading, setLoading] = useState(false);
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [pdvSummary, setPdvSummary] = useState<PdvAuditSummaryResponse | null>(null);
  const [error, setError] = useState('');
  const [summaryError, setSummaryError] = useState('');
  const [initialized, setInitialized] = useState(false);
  const [filters, setFilters] = useState<AuditFilters>(defaultFilters);

  const filterStorageKey = useMemo(() => {
    const identity = user?.id || user?.email || 'anon';
    return `auditoria_filtros:${identity}`;
  }, [user?.id, user?.email]);

  const statusBadge = (status: AuditStatus) => {
    if (status === 'SUCCESS') return 'bg-emerald-100 text-emerald-800 border border-emerald-200';
    return 'bg-rose-100 text-rose-800 border border-rose-200';
  };

  const buildSummaryFromLogs = (items: AuditLog[]): PdvAuditSummaryResponse => {
    const pdvLogs = items.filter((l) => PDV_AUDIT_ACTIONS.has(l.action));
    const byActionMap = new Map<string, PdvAuditActionSummary>();
    const byOperatorMap = new Map<string, PdvAuditOperatorSummary>();

    for (const log of pdvLogs) {
      const actionRow = byActionMap.get(log.action) || {
        action: log.action,
        total: 0,
        success_count: 0,
        failure_count: 0,
        last_event_at: log.created_at,
      };
      actionRow.total += 1;
      if (log.status === 'SUCCESS') actionRow.success_count += 1;
      if (log.status === 'FAILURE') actionRow.failure_count += 1;
      if (new Date(log.created_at).getTime() > new Date(actionRow.last_event_at).getTime()) {
        actionRow.last_event_at = log.created_at;
      }
      byActionMap.set(log.action, actionRow);

      const operatorKey = `${log.user_id || ''}::${log.user_email || ''}::${log.user_role || ''}`;
      const operatorRow = byOperatorMap.get(operatorKey) || {
        user_id: log.user_id,
        user_email: log.user_email,
        user_role: log.user_role,
        total: 0,
        success_count: 0,
        failure_count: 0,
        last_event_at: log.created_at,
      };
      operatorRow.total += 1;
      if (log.status === 'SUCCESS') operatorRow.success_count += 1;
      if (log.status === 'FAILURE') operatorRow.failure_count += 1;
      if (new Date(log.created_at).getTime() > new Date(operatorRow.last_event_at).getTime()) {
        operatorRow.last_event_at = log.created_at;
      }
      byOperatorMap.set(operatorKey, operatorRow);
    }

    const byAction = Array.from(byActionMap.values()).sort((a, b) => b.total - a.total || a.action.localeCompare(b.action));
    const byOperator = Array.from(byOperatorMap.values()).sort((a, b) => b.total - a.total);
    const total = pdvLogs.length;
    const success = pdvLogs.filter((l) => l.status === 'SUCCESS').length;
    const failure = pdvLogs.filter((l) => l.status === 'FAILURE').length;
    const recentEvents = [...pdvLogs]
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
      .slice(0, Math.max(10, Math.min(filters.limit, 500)));

    return {
      totals: { total, success, failure },
      byAction,
      byOperator,
      recentEvents,
    };
  };

  const fetchLogs = async () => {
    if (!token) return;
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams();
      if (filters.action.trim()) qs.set('action', filters.action.trim());
      if (filters.entityType.trim()) qs.set('entityType', filters.entityType.trim());
      if (filters.status !== 'ALL') qs.set('status', filters.status);
      if (filters.userId.trim()) qs.set('userId', filters.userId.trim());
      if (filters.startDate.trim()) qs.set('startDate', `${filters.startDate.trim()}T00:00:00.000Z`);
      if (filters.endDate.trim()) qs.set('endDate', `${filters.endDate.trim()}T23:59:59.999Z`);
      qs.set('limit', String(filters.limit));

      const response = await fetch(`${API_BASE_URL}/system/audit/logs?${qs.toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Erro ao carregar trilha de auditoria');
      setLogs(Array.isArray(data.logs) ? data.logs : []);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erro inesperado');
    } finally {
      setLoading(false);
    }
  };

  const fetchPdvSummary = async () => {
    if (!token) return;
    setSummaryLoading(true);
    setSummaryError('');
    try {
      const qs = new URLSearchParams();
      if (filters.userId.trim()) qs.set('userId', filters.userId.trim());
      if (filters.startDate.trim()) qs.set('startDate', `${filters.startDate.trim()}T00:00:00.000Z`);
      if (filters.endDate.trim()) qs.set('endDate', `${filters.endDate.trim()}T23:59:59.999Z`);
      qs.set('limit', String(filters.limit));

      const response = await fetch(`${API_BASE_URL}/pdv/auditoria/resumo?${qs.toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
      });

      if (response.status === 404) {
        const fallbackQs = new URLSearchParams();
        if (filters.userId.trim()) fallbackQs.set('userId', filters.userId.trim());
        if (filters.startDate.trim()) fallbackQs.set('startDate', `${filters.startDate.trim()}T00:00:00.000Z`);
        if (filters.endDate.trim()) fallbackQs.set('endDate', `${filters.endDate.trim()}T23:59:59.999Z`);
        fallbackQs.set('limit', String(Math.max(200, filters.limit)));

        const fallbackResponse = await fetch(`${API_BASE_URL}/system/audit/logs?${fallbackQs.toString()}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const fallbackData = await fallbackResponse.json();
        if (!fallbackResponse.ok) {
          throw new Error(fallbackData.error || 'Erro ao carregar fallback de auditoria');
        }
        const fallbackLogs = Array.isArray(fallbackData.logs) ? (fallbackData.logs as AuditLog[]) : [];
        setPdvSummary(buildSummaryFromLogs(fallbackLogs));
        return;
      }

      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Erro ao carregar resumo executivo do PDV');
      setPdvSummary(data as PdvAuditSummaryResponse);
    } catch (e) {
      setSummaryError(e instanceof Error ? e.message : 'Erro inesperado');
      setPdvSummary(null);
    } finally {
      setSummaryLoading(false);
    }
  };

  const consultAll = async () => {
    await Promise.all([fetchLogs(), fetchPdvSummary()]);
  };

  const applyPreset = (preset: 'today' | 'last7' | 'failures' | 'financeiro' | 'pdv') => {
    const now = new Date();
    const today = now.toISOString().slice(0, 10);

    if (preset === 'today') {
      setFilters((s) => ({ ...s, startDate: today, endDate: today, status: 'ALL', action: '', entityType: '' }));
      return;
    }

    if (preset === 'last7') {
      const start = new Date(now);
      start.setDate(start.getDate() - 6);
      setFilters((s) => ({
        ...s,
        startDate: start.toISOString().slice(0, 10),
        endDate: today,
        status: 'ALL',
        action: '',
        entityType: '',
      }));
      return;
    }

    if (preset === 'failures') {
      const start = new Date(now);
      start.setDate(start.getDate() - 14);
      setFilters((s) => ({
        ...s,
        startDate: start.toISOString().slice(0, 10),
        endDate: today,
        status: 'FAILURE',
        action: '',
        entityType: '',
      }));
      return;
    }

    if (preset === 'financeiro') {
      setFilters((s) => ({ ...s, entityType: 'FINANCEIRO_CONTA', status: 'ALL', action: '' }));
      return;
    }

    setFilters((s) => ({ ...s, action: 'PDV_', entityType: '', status: 'ALL' }));
  };

  const exportXlsx = async () => {
    if (!token || !logs.length) return;
    try {
      const rows = logs.map((row) => ({
        dataHora: new Date(row.created_at).toLocaleString('pt-BR'),
        acao: row.action,
        status: row.status,
        entidade: row.entity_type,
        idEntidade: row.entity_id || '',
        usuario: row.user_email || '',
        perfil: row.user_role || '',
        ip: row.ip_address || '',
        detalhes: JSON.stringify(row.details || {}),
      }));

      await exportCustomXlsx(
        token,
        {
          reportTitle: 'Auditoria do Sistema',
          data: rows,
        },
        `auditoria_sistema_${new Date().toISOString().slice(0, 10)}.xlsx`
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Falha ao exportar XLSX');
    }
  };

  const exportPdf = async () => {
    if (!token || !logs.length) return;
    try {
      const rows = logs.map((row) => ({
        dataHora: new Date(row.created_at).toLocaleString('pt-BR'),
        acao: row.action,
        status: row.status,
        entidade: row.entity_type,
        idEntidade: row.entity_id || '',
        usuario: row.user_email || '',
        perfil: row.user_role || '',
        ip: row.ip_address || '',
        detalhes: JSON.stringify(row.details || {}),
      }));
      await exportCustomPdf(
        token,
        {
          reportTitle: 'Auditoria do Sistema',
          startDate: filters.startDate,
          endDate: filters.endDate,
          data: rows,
        },
        `auditoria_sistema_${new Date().toISOString().slice(0, 10)}.pdf`
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Falha ao exportar PDF');
    }
  };

  useEffect(() => {
    try {
      const raw = localStorage.getItem(filterStorageKey);
      if (!raw) {
        setInitialized(true);
        return;
      }
      const parsed = JSON.parse(raw) as Partial<AuditFilters>;
      if (parsed && typeof parsed === 'object') {
        setFilters((s) => ({ ...s, ...parsed }));
      }
    } catch {
      // noop
    } finally {
      setInitialized(true);
    }
  }, [filterStorageKey]);

  useEffect(() => {
    if (!initialized) return;
    localStorage.setItem(filterStorageKey, JSON.stringify(filters));
  }, [filterStorageKey, filters, initialized]);

  useEffect(() => {
    if (!token || !initialized) return;
    consultAll().catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, initialized]);

  useEffect(() => {
    if (!initialized) return;
    const qs = new URLSearchParams(location.search);
    const action = qs.get('action') || '';
    const status = qs.get('status');
    const entityType = qs.get('entityType') || '';
    if (!action && !status && !entityType) return;
    setFilters((s) => ({
      ...s,
      action: action || s.action,
      entityType: entityType || s.entityType,
      status: status === 'SUCCESS' || status === 'FAILURE' ? status : s.status,
    }));
  }, [location.search, initialized]);

  const totalSuccess = useMemo(
    () => pdvSummary?.totals.success ?? logs.filter((l) => l.status === 'SUCCESS').length,
    [logs, pdvSummary]
  );
  const totalFailure = useMemo(
    () => pdvSummary?.totals.failure ?? logs.filter((l) => l.status === 'FAILURE').length,
    [logs, pdvSummary]
  );
  const totalEventos = useMemo(
    () => pdvSummary?.totals.total ?? logs.length,
    [logs.length, pdvSummary]
  );
  const activeFilterChips = useMemo(() => {
    const chips: string[] = [];
    if (filters.startDate || filters.endDate) {
      chips.push(`Periodo: ${filters.startDate || '...'} ate ${filters.endDate || '...'}`);
    }
    if (filters.action.trim()) chips.push(`Acao: ${filters.action.trim()}`);
    if (filters.entityType.trim()) chips.push(`Entidade: ${filters.entityType.trim()}`);
    if (filters.status !== 'ALL') chips.push(`Status: ${filters.status === 'SUCCESS' ? 'Sucesso' : 'Falha'}`);
    if (filters.userId.trim()) chips.push(`Usuario: ${filters.userId.trim()}`);
    if (filters.limit !== defaultFilters.limit) chips.push(`Limite: ${filters.limit}`);
    return chips;
  }, [filters]);

  return (
    <div className="min-h-screen bg-slate-50 p-4 md:p-6 space-y-4">
      <header className={card}>
        <h1 className="text-2xl font-bold text-slate-900">Auditoria do Sistema</h1>
        <p className="text-sm text-slate-600">Rastreabilidade de ações críticas para compliance, segurança e gestão.</p>
      </header>

      <section className={`${card} space-y-4`}>
        <div className="flex flex-wrap gap-2">
          <button onClick={() => applyPreset('today')} className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100">Hoje</button>
          <button onClick={() => applyPreset('last7')} className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100">Últimos 7 dias</button>
          <button onClick={() => applyPreset('failures')} className="rounded-lg border border-rose-300 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100">Falhas</button>
          <button onClick={() => applyPreset('pdv')} className="rounded-lg border border-indigo-300 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100">PDV</button>
          <button onClick={() => applyPreset('financeiro')} className="rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100">Financeiro</button>
          <button onClick={() => setFilters(defaultFilters)} className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100">Limpar filtros</button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <div>
            <label className={label}>Ação</label>
            <input className={input} value={filters.action} onChange={(e) => setFilters((s) => ({ ...s, action: e.target.value }))} placeholder="Ex: PDV_ORDER_CREATE" />
          </div>
          <div>
            <label className={label}>Entidade</label>
            <input className={input} value={filters.entityType} onChange={(e) => setFilters((s) => ({ ...s, entityType: e.target.value }))} placeholder="Ex: ORDER" />
          </div>
          <div>
            <label className={label}>Status</label>
            <select className={input} value={filters.status} onChange={(e) => setFilters((s) => ({ ...s, status: e.target.value as AuditFilters['status'] }))}>
              <option value="ALL">Todos</option>
              <option value="SUCCESS">Sucesso</option>
              <option value="FAILURE">Falha</option>
            </select>
          </div>
          <div>
            <label className={label}>ID do usuário</label>
            <input className={input} value={filters.userId} onChange={(e) => setFilters((s) => ({ ...s, userId: e.target.value }))} placeholder="Opcional" />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <div>
            <label className={label}>Início</label>
            <input type="date" className={input} value={filters.startDate} onChange={(e) => setFilters((s) => ({ ...s, startDate: e.target.value }))} />
          </div>
          <div>
            <label className={label}>Fim</label>
            <input type="date" className={input} value={filters.endDate} onChange={(e) => setFilters((s) => ({ ...s, endDate: e.target.value }))} />
          </div>
          <div>
            <label className={label}>Limite</label>
            <input type="number" min={10} max={500} className={input} value={filters.limit} onChange={(e) => setFilters((s) => ({ ...s, limit: Math.max(10, Math.min(500, Number(e.target.value) || 120)) }))} />
          </div>
          <div className="flex items-end gap-2">
            <button onClick={consultAll} disabled={loading || summaryLoading} className="flex-1 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60">
              {loading || summaryLoading ? 'Carregando...' : 'Consultar'}
            </button>
            <button onClick={exportXlsx} disabled={!logs.length} className="rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60">
              XLSX
            </button>
            <button onClick={exportPdf} disabled={!logs.length} className="rounded-lg bg-rose-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-60">
              PDF
            </button>
          </div>
        </div>

        {activeFilterChips.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Filtros ativos:</span>
            {activeFilterChips.map((chip) => (
              <span
                key={chip}
                className="inline-flex rounded-full border border-cyan-200 bg-cyan-50 px-3 py-1 text-xs font-semibold text-cyan-800"
              >
                {chip}
              </span>
            ))}
          </div>
        )}
      </section>

      <section className={`${card} grid grid-cols-1 md:grid-cols-4 gap-3`}>
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
          <p className="text-sm text-slate-500">Eventos</p>
          <p className="text-xl font-bold text-slate-900">{totalEventos}</p>
        </div>
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3">
          <p className="text-sm text-emerald-700">Sucesso</p>
          <p className="text-xl font-bold text-emerald-800">{totalSuccess}</p>
        </div>
        <div className="rounded-lg border border-rose-200 bg-rose-50 p-3">
          <p className="text-sm text-rose-700">Falha</p>
          <p className="text-xl font-bold text-rose-800">{totalFailure}</p>
        </div>
        <div className="rounded-lg border border-indigo-200 bg-indigo-50 p-3">
          <p className="text-sm text-indigo-700">Falha %</p>
          <p className="text-xl font-bold text-indigo-800">{totalEventos > 0 ? `${((totalFailure / totalEventos) * 100).toFixed(1)}%` : '0.0%'}</p>
        </div>
      </section>

      {error && <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700">{error}</div>}
      {summaryError && <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-700">{summaryError}</div>}

      <section className={card}>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-bold text-slate-900">Resumo Executivo PDV</h2>
          <span className="text-xs font-semibold text-slate-500">{summaryLoading ? 'Atualizando...' : 'Atualizado'}</span>
        </div>

        {!pdvSummary ? (
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-6 text-center text-sm text-slate-500">
            Resumo executivo indisponível para os filtros atuais.
          </div>
        ) : (
          <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
            <div className="rounded-lg border border-slate-200 overflow-hidden">
              <div className="bg-slate-100 px-3 py-2 text-sm font-semibold text-slate-700">Por ação</div>
              <div className="max-h-[320px] overflow-auto">
                <table className="min-w-full text-sm">
                  <thead className="bg-white sticky top-0">
                    <tr>
                      <th className="px-3 py-2 text-left">Ação</th>
                      <th className="px-3 py-2 text-right">Total</th>
                      <th className="px-3 py-2 text-right">Falhas</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pdvSummary.byAction.map((row) => (
                      <tr key={row.action} className="border-t border-slate-200">
                        <td className="px-3 py-2 font-mono text-xs">{row.action}</td>
                        <td className="px-3 py-2 text-right font-semibold">{row.total}</td>
                        <td className="px-3 py-2 text-right text-rose-700 font-semibold">{row.failure_count}</td>
                      </tr>
                    ))}
                    {pdvSummary.byAction.length === 0 && (
                      <tr>
                        <td colSpan={3} className="px-3 py-4 text-center text-slate-500">Sem eventos no período.</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 overflow-hidden">
              <div className="bg-slate-100 px-3 py-2 text-sm font-semibold text-slate-700">Por operador</div>
              <div className="max-h-[320px] overflow-auto">
                <table className="min-w-full text-sm">
                  <thead className="bg-white sticky top-0">
                    <tr>
                      <th className="px-3 py-2 text-left">Usuário</th>
                      <th className="px-3 py-2 text-right">Total</th>
                      <th className="px-3 py-2 text-right">Falhas</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pdvSummary.byOperator.map((row) => (
                      <tr key={`${row.user_id || 'anon'}_${row.user_email || ''}`} className="border-t border-slate-200">
                        <td className="px-3 py-2">
                          <div className="font-semibold text-slate-800">{row.user_email || '-'}</div>
                          <div className="text-xs text-slate-500">{row.user_role || '-'}</div>
                        </td>
                        <td className="px-3 py-2 text-right font-semibold">{row.total}</td>
                        <td className="px-3 py-2 text-right text-rose-700 font-semibold">{row.failure_count}</td>
                      </tr>
                    ))}
                    {pdvSummary.byOperator.length === 0 && (
                      <tr>
                        <td colSpan={3} className="px-3 py-4 text-center text-slate-500">Sem eventos no período.</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 overflow-hidden">
              <div className="bg-slate-100 px-3 py-2 text-sm font-semibold text-slate-700">Eventos recentes PDV</div>
              <div className="max-h-[320px] overflow-auto divide-y divide-slate-200">
                {pdvSummary.recentEvents.length === 0 && (
                  <div className="px-3 py-4 text-center text-sm text-slate-500">Sem eventos recentes.</div>
                )}
                {pdvSummary.recentEvents.map((event) => (
                  <div key={event.id} className="px-3 py-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs text-slate-700">{event.action}</span>
                      <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${statusBadge(event.status)}`}>{event.status}</span>
                    </div>
                    <div className="text-xs text-slate-500 mt-1">{new Date(event.created_at).toLocaleString('pt-BR')}</div>
                    <div className="text-xs text-slate-600">{event.user_email || '-'}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </section>

      <section className={card}>
        <h2 className="text-lg font-bold text-slate-900 mb-3">Eventos detalhados</h2>
        <div className="overflow-x-auto rounded-lg border border-slate-200">
          <table className="min-w-full text-sm">
            <thead className="bg-slate-100">
              <tr>
                <th className="px-3 py-2 text-left font-semibold text-slate-700">Data</th>
                <th className="px-3 py-2 text-left font-semibold text-slate-700">Ação</th>
                <th className="px-3 py-2 text-left font-semibold text-slate-700">Status</th>
                <th className="px-3 py-2 text-left font-semibold text-slate-700">Entidade</th>
                <th className="px-3 py-2 text-left font-semibold text-slate-700">Usuário</th>
                <th className="px-3 py-2 text-left font-semibold text-slate-700">Detalhes</th>
              </tr>
            </thead>
            <tbody>
              {logs.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-3 py-8 text-center text-slate-500">Nenhum evento para os filtros atuais.</td>
                </tr>
              ) : (
                logs.map((row) => (
                  <tr key={row.id} className="border-t border-slate-200 align-top">
                    <td className="px-3 py-2 text-slate-600 whitespace-nowrap">{new Date(row.created_at).toLocaleString('pt-BR')}</td>
                    <td className="px-3 py-2 font-mono text-xs text-slate-800">{row.action}</td>
                    <td className="px-3 py-2">
                      <span className={`px-2 py-1 rounded-md text-xs font-semibold ${statusBadge(row.status)}`}>{row.status}</span>
                    </td>
                    <td className="px-3 py-2 text-slate-700">
                      <div className="font-semibold">{row.entity_type}</div>
                      <div className="text-xs text-slate-500">{row.entity_id || '-'}</div>
                    </td>
                    <td className="px-3 py-2 text-slate-700">
                      <div>{row.user_email || '-'}</div>
                      <div className="text-xs text-slate-500">{row.user_role || '-'}</div>
                    </td>
                    <td className="px-3 py-2 text-xs text-slate-600 max-w-[480px]">
                      <pre className="whitespace-pre-wrap break-all">{JSON.stringify(row.details || {}, null, 2)}</pre>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

