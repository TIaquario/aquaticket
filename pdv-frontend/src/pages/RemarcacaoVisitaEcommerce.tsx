import { useCallback, useMemo, useRef, useState } from 'react';
import { apiUrl } from '../lib/apiBase';
import { useAuth } from '../contexts/AuthContext';
import { CenteredNotice } from '../components/CenteredNotice';

type Row = {
  id: string;
  createdAt: string;
  status: string;
  total: number;
  visitDate: string | null;
  customerEmail: string | null;
  items: Array<{ id: string; ticketName: string; quantity: number; used: number }>;
};

type StatusFilter = 'ALL' | 'PAID' | 'PENDING' | 'CANCELED';

const card = 'bg-white rounded-xl border border-slate-200 shadow-sm p-5';
const input = 'w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 outline-none';
const inputError = 'border-rose-400 focus:ring-rose-500';

function normalizeStatus(status: string): StatusFilter {
  const normalized = String(status || '').toUpperCase();
  if (normalized === 'PAID') return 'PAID';
  if (normalized === 'PENDING') return 'PENDING';
  if (normalized === 'CANCELED') return 'CANCELED';
  return 'ALL';
}

function statusLabel(status: string): string {
  const normalized = normalizeStatus(status);
  if (normalized === 'PAID') return 'Pago';
  if (normalized === 'PENDING') return 'Pendente';
  if (normalized === 'CANCELED') return 'Cancelado';
  return status || 'Não definido';
}

export function RemarcacaoVisitaEcommerce() {
  const { token, logout } = useAuth();
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedOrderId, setSelectedOrderId] = useState('');
  const [newVisitDate, setNewVisitDate] = useState('');
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null);
  const [formFeedback, setFormFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{ visitDate?: string; reason?: string }>({});
  const [formHighlight, setFormHighlight] = useState(false);
  const formSectionRef = useRef<HTMLElement | null>(null);
  const dateInputRef = useRef<HTMLInputElement | null>(null);

  const notify = (type: 'success' | 'error' | 'info', text: string) => {
    setNotice({ type, text });
    window.setTimeout(() => setNotice(null), 5000);
  };

  const formatBrDate = (value?: string | null) => {
    if (!value) return '-';
    if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value.split('-').reverse().join('/');
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) return '-';
    return parsed.toLocaleDateString('pt-BR');
  };

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (query.trim()) params.set('q', query.trim());
      params.set('limit', '120');
      const response = await fetch(apiUrl(`/orders/ecommerce/visit-date/search?${params.toString()}`), {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (response.status === 401) {
        logout();
        return;
      }
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Falha ao buscar pedidos.');
      setRows(Array.isArray(data) ? data : []);
    } catch (error) {
      notify('error', (error as Error).message);
    } finally {
      setLoading(false);
    }
  }, [token, query, logout]);

  const applyReschedule = useCallback(async () => {
    if (!token) return;

    if (!selectedOrderId) {
      notify('error', 'Selecione um pedido.');
      setFormFeedback({ type: 'error', text: 'Selecione um pedido para continuar.' });
      formSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }

    const nextErrors: { visitDate?: string; reason?: string } = {};
    if (!newVisitDate) nextErrors.visitDate = 'Informe a nova data da visita.';
    if (!reason.trim()) nextErrors.reason = 'Informe o motivo da remarcação.';

    if (nextErrors.visitDate || nextErrors.reason) {
      setFieldErrors(nextErrors);
      setFormFeedback({
        type: 'error',
        text: 'Preencha os campos obrigatórios para salvar a remarcação.',
      });
      notify('error', 'Preencha os campos obrigatórios.');
      formSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }

    setFieldErrors({});
    setFormFeedback(null);
    setSaving(true);
    try {
      const response = await fetch(apiUrl(`/orders/${selectedOrderId}/ecommerce/visit-date`), {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          visitDate: newVisitDate,
          reason: reason.trim(),
        }),
      });
      if (response.status === 401) {
        logout();
        return;
      }
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Falha ao remarcar data de visita.');

      const savedDate = String(data.visitDate || newVisitDate);
      setRows((current) =>
        current.map((row) => (row.id === selectedOrderId ? { ...row, visitDate: savedDate } : row)),
      );
      setNewVisitDate(savedDate);

      notify('success', 'Data de visita remarcada com sucesso.');
      setFormFeedback({
        type: 'success',
        text: `Remarcação salva com sucesso. Nova data: ${formatBrDate(savedDate)}.`,
      });
      formSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (error) {
      notify('error', (error as Error).message);
      setFormFeedback({
        type: 'error',
        text: (error as Error).message || 'Falha ao salvar remarcação.',
      });
      formSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } finally {
      setSaving(false);
    }
  }, [token, selectedOrderId, newVisitDate, reason, logout]);

  const filteredRows = useMemo(() => {
    if (statusFilter === 'ALL') return rows;
    return rows.filter((row) => normalizeStatus(row.status) === statusFilter);
  }, [rows, statusFilter]);

  const selected = useMemo(
    () => filteredRows.find((row) => row.id === selectedOrderId) || rows.find((row) => row.id === selectedOrderId) || null,
    [filteredRows, rows, selectedOrderId],
  );

  const stats = useMemo(() => {
    const paid = rows.filter((row) => normalizeStatus(row.status) === 'PAID').length;
    const pending = rows.filter((row) => normalizeStatus(row.status) === 'PENDING').length;
    const canceled = rows.filter((row) => normalizeStatus(row.status) === 'CANCELED').length;
    return { total: rows.length, paid, pending, canceled };
  }, [rows]);

  const statusBadgeClass = (status: string) => {
    const normalized = normalizeStatus(status);
    if (normalized === 'PAID') return 'border-emerald-300 bg-emerald-50 text-emerald-800';
    if (normalized === 'PENDING') return 'border-amber-300 bg-amber-50 text-amber-800';
    if (normalized === 'CANCELED') return 'border-rose-300 bg-rose-50 text-rose-800';
    return 'border-slate-300 bg-slate-100 text-slate-700';
  };

  const focusRescheduleForm = useCallback(() => {
    formSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    window.setTimeout(() => {
      dateInputRef.current?.focus();
      dateInputRef.current?.showPicker?.();
    }, 320);
    setFormHighlight(true);
    window.setTimeout(() => setFormHighlight(false), 1400);
  }, []);

  const clearFilters = () => {
    setQuery('');
    setStatusFilter('ALL');
    void load();
  };

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-slate-200 bg-gradient-to-r from-slate-50 via-white to-cyan-50 p-4 shadow-sm sm:p-5">
        <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-cyan-700">Operação • E-commerce</p>
        <h1 className="mt-1 text-2xl font-bold text-slate-900">Remarcação de visita (E-commerce)</h1>
        <p className="mt-2 text-sm text-slate-600">Altere a data de visita escolhida no calendário para pedidos do site público.</p>
      </div>

      <CenteredNotice notice={notice} />

      <section className={card}>
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_220px_auto_auto]">
          <input
            className={input}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') void load();
            }}
            placeholder="Buscar por pedido, e-mail ou texto livre"
          />
          <select
            className={input}
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value as StatusFilter)}
          >
            <option value="ALL">Todos os status</option>
            <option value="PAID">Pago</option>
            <option value="PENDING">Pendente</option>
            <option value="CANCELED">Cancelado</option>
          </select>
          <button
            className="w-full rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50 xl:w-auto"
            onClick={() => void load()}
            disabled={loading}
          >
            {loading ? 'Buscando...' : 'Buscar'}
          </button>
          <button
            className="w-full rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 xl:w-auto"
            onClick={clearFilters}
            type="button"
          >
            Limpar
          </button>
        </div>
        <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm"><strong>{stats.total}</strong> pedidos</div>
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800"><strong>{stats.paid}</strong> pagos</div>
          <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800"><strong>{stats.pending}</strong> pendentes</div>
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800"><strong>{stats.canceled}</strong> cancelados</div>
        </div>
      </section>

      <section className={card}>
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="text-lg font-semibold text-slate-900">Pedidos encontrados</h2>
          <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            {filteredRows.length} resultado(s)
          </span>
        </div>
        <div className="space-y-2">
          {filteredRows.length === 0 && <p className="text-sm text-slate-500">Nenhum pedido encontrado com os filtros atuais.</p>}
          {filteredRows.map((row) => (
            <button
              key={row.id}
              type="button"
              className={`w-full rounded-lg border p-3 text-left transition ${
                selectedOrderId === row.id
                  ? 'border-blue-500 bg-blue-50'
                  : 'border-slate-200 bg-white hover:border-slate-300'
              }`}
              onClick={() => {
                setSelectedOrderId(row.id);
                setNewVisitDate(row.visitDate || '');
                setReason('');
                setFormFeedback(null);
                setFieldErrors({});
                focusRescheduleForm();
              }}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-slate-900">#{row.id}</span>
                <span className="text-sm text-slate-500">
                  {new Date(row.createdAt).toLocaleString('pt-BR')} • {row.customerEmail || 'sem e-mail'}
                </span>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-slate-700">
                <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-bold uppercase tracking-wide ${statusBadgeClass(row.status)}`}>
                  <span className="h-1.5 w-1.5 rounded-full bg-current" />
                  {statusLabel(row.status)}
                </span>
                <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-700">
                  Total: R$ {Number(row.total || 0).toFixed(2)}
                </span>
                <span className="rounded-full border border-cyan-200 bg-cyan-50 px-2.5 py-1 text-xs font-semibold text-cyan-800">
                  Data visita: {row.visitDate ? formatBrDate(row.visitDate) : 'não definida'}
                </span>
              </div>
            </button>
          ))}
        </div>
      </section>

      <section
        ref={formSectionRef}
        className={`${card} transition-all duration-500 ${
          formHighlight ? 'ring-2 ring-emerald-400 ring-offset-2 ring-offset-slate-100' : ''
        }`}
      >
        <h2 className="mb-3 text-lg font-semibold text-slate-900">Aplicar remarcação</h2>
        {!selected && <p className="text-sm text-slate-500">Selecione um pedido acima para continuar.</p>}
        {selected && (
          <div className="space-y-3">
            {formFeedback && (
              <div
                className={`rounded-lg border px-3 py-2 text-sm ${
                  formFeedback.type === 'success'
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                    : 'border-rose-200 bg-rose-50 text-rose-700'
                }`}
              >
                {formFeedback.text}
              </div>
            )}
            <div className="sticky top-0 z-10 rounded-xl border border-cyan-200 bg-cyan-50/95 p-3 text-sm backdrop-blur-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-semibold text-cyan-900">Resumo do pedido selecionado</p>
                <span className={`rounded-full border px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide ${statusBadgeClass(selected.status)}`}>
                  {statusLabel(selected.status)}
                </span>
              </div>
              <div className="mt-2 grid gap-2 text-xs text-slate-700 md:grid-cols-3">
                <p>Pedido: <strong>#{selected.id}</strong></p>
                <p>Cliente: <strong>{selected.customerEmail || 'sem e-mail'}</strong></p>
                <p>Valor: <strong>R$ {Number(selected.total || 0).toFixed(2)}</strong></p>
                <p>Criado em: <strong>{new Date(selected.createdAt).toLocaleString('pt-BR')}</strong></p>
                <p>Data atual da visita: <strong>{formatBrDate(selected.visitDate)}</strong></p>
                <p>Nova data selecionada: <strong>{formatBrDate(newVisitDate)}</strong></p>
              </div>
              {String(selected.status).toUpperCase() === 'CANCELED' && (
                <div className="mt-2 rounded-lg border border-rose-300 bg-rose-50 px-2 py-1 text-xs font-semibold text-rose-700">
                  Atenção: pedido cancelado. A remarcação não reativa pagamentos.
                </div>
              )}
              {!selected.visitDate && (
                <div className="mt-2 rounded-lg border border-amber-300 bg-amber-50 px-2 py-1 text-xs font-semibold text-amber-700">
                  Pedido sem data de visita anterior registrada.
                </div>
              )}
            </div>
            <div className="grid gap-3 md:grid-cols-2">
              <label className="text-sm font-medium text-slate-700">
                Nova data de visita
                <input
                  ref={dateInputRef}
                  type="date"
                  className={`${input} ${fieldErrors.visitDate ? inputError : ''}`}
                  value={newVisitDate}
                  onChange={(event) => {
                    setNewVisitDate(event.target.value);
                    setFieldErrors((current) => ({ ...current, visitDate: undefined }));
                  }}
                />
                {fieldErrors.visitDate && (
                  <span className="mt-1 block text-xs font-semibold text-rose-600">{fieldErrors.visitDate}</span>
                )}
              </label>
              <label className="text-sm font-medium text-slate-700">
                Motivo da remarcação
                <input
                  className={`${input} ${fieldErrors.reason ? inputError : ''}`}
                  value={reason}
                  onChange={(event) => {
                    setReason(event.target.value);
                    setFieldErrors((current) => ({ ...current, reason: undefined }));
                  }}
                  placeholder="Ex.: solicitação do cliente"
                />
                {fieldErrors.reason && (
                  <span className="mt-1 block text-xs font-semibold text-rose-600">{fieldErrors.reason}</span>
                )}
              </label>
            </div>
            <div className="flex justify-end">
              <button
                className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                onClick={() => void applyReschedule()}
                disabled={saving}
              >
                {saving ? 'Salvando...' : 'Salvar remarcação'}
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
