import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { apiUrl } from '../lib/apiBase';
import { exportCustomPdf, exportCustomXlsx } from '../lib/reportExport';

type SchedulingKind = 'SOLICITACAO' | 'RESERVA' | 'AGENDAMENTO';
type SchedulingStatus = 'SOLICITADO' | 'RESERVADO' | 'CONFIRMADO' | 'CANCELADO' | 'CONCLUIDO';
type SchedulingSource = 'WHATSAPP' | 'SITE' | 'TELEFONE' | 'PRESENCIAL' | 'OUTRO';
type SchedulingPriority = 'BAIXA' | 'NORMAL' | 'ALTA' | 'URGENTE';

interface SchedulingRow {
  id: string;
  kind: SchedulingKind;
  status: SchedulingStatus;
  source: SchedulingSource;
  contactName: string;
  contactPhone: string;
  contactEmail: string | null;
  preferredDate: string;
  preferredTime: string | null;
  groupSize: number;
  notes: string | null;
  internalNotes: string | null;
  priority: SchedulingPriority;
  slaDeadline: string | null;
  confirmationChecklist: {
    signalPaymentReceived?: boolean;
    responsibleApproved?: boolean;
    finalGroupSize?: number;
    confirmationNotes?: string | null;
    confirmedBy?: string | null;
    confirmedAt?: string | null;
  } | null;
  confirmedAt: string | null;
  confirmedBy: string | null;
  createdBy: string | null;
  assignedTo: string | null;
  createdAt: string;
  updatedAt: string;
}

interface SchedulingListResponse {
  items: SchedulingRow[];
  total: number;
}

const card = 'bg-white rounded-xl border border-slate-200 shadow-sm p-5';
const input = 'w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500';
const label = 'block text-sm font-semibold text-slate-700 mb-1';

const statusOptions: SchedulingStatus[] = ['SOLICITADO', 'RESERVADO', 'CONFIRMADO', 'CANCELADO', 'CONCLUIDO'];
const kindOptions: SchedulingKind[] = ['SOLICITACAO', 'RESERVA', 'AGENDAMENTO'];
const sourceOptions: SchedulingSource[] = ['WHATSAPP', 'SITE', 'TELEFONE', 'PRESENCIAL', 'OUTRO'];
const priorityOptions: SchedulingPriority[] = ['BAIXA', 'NORMAL', 'ALTA', 'URGENTE'];

const formatDateBr = (value: string): string => {
  if (!value) return '-';
  const [year, month, day] = String(value).split('-');
  if (year && month && day) return `${day}/${month}/${year}`;
  return value;
};

const toDateTimeLocalValue = (value: string | null): string => {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

const toIsoStringFromLocal = (value: string): string => {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toISOString();
};

const priorityBadgeClass = (priority: SchedulingPriority): string => {
  if (priority === 'URGENTE') return 'bg-rose-100 text-rose-800 border border-rose-200';
  if (priority === 'ALTA') return 'bg-amber-100 text-amber-800 border border-amber-200';
  if (priority === 'BAIXA') return 'bg-slate-100 text-slate-700 border border-slate-200';
  return 'bg-blue-100 text-blue-800 border border-blue-200';
};

const priorityLabel = (priority: SchedulingPriority): string => {
  if (priority === 'URGENTE') return 'Urgente';
  if (priority === 'ALTA') return 'Alta';
  if (priority === 'BAIXA') return 'Baixa';
  return 'Normal';
};

const statusBadgeClass = (status: SchedulingStatus): string => {
  if (status === 'CONFIRMADO') return 'bg-emerald-100 text-emerald-800 border border-emerald-200';
  if (status === 'RESERVADO') return 'bg-blue-100 text-blue-800 border border-blue-200';
  if (status === 'CONCLUIDO') return 'bg-violet-100 text-violet-800 border border-violet-200';
  if (status === 'CANCELADO') return 'bg-rose-100 text-rose-800 border border-rose-200';
  return 'bg-amber-100 text-amber-800 border border-amber-200';
};

const statusLabel = (status: SchedulingStatus): string => {
  if (status === 'SOLICITADO') return 'Solicitado';
  if (status === 'RESERVADO') return 'Reservado';
  if (status === 'CONFIRMADO') return 'Confirmado';
  if (status === 'CANCELADO') return 'Cancelado';
  return 'Concluído';
};

const kindLabel = (kind: SchedulingKind): string => {
  if (kind === 'SOLICITACAO') return 'Solicitação';
  if (kind === 'RESERVA') return 'Reserva';
  return 'Agendamento';
};

const sourceLabel = (source: SchedulingSource): string => {
  if (source === 'WHATSAPP') return 'WhatsApp';
  if (source === 'SITE') return 'Site';
  if (source === 'TELEFONE') return 'Telefone';
  if (source === 'PRESENCIAL') return 'Presencial';
  return 'Outro';
};

const priorityWeight = (priority: SchedulingPriority): number => {
  if (priority === 'URGENTE') return 0;
  if (priority === 'ALTA') return 1;
  if (priority === 'NORMAL') return 2;
  return 3;
};

const hasSlaDeadlineExpired = (row: SchedulingRow): boolean => {
  if (!row.slaDeadline) return false;
  if (row.status === 'CONCLUIDO' || row.status === 'CANCELADO') return false;
  const deadline = new Date(row.slaDeadline).getTime();
  if (Number.isNaN(deadline)) return false;
  return deadline < Date.now();
};

const isSlaNearDeadline = (row: SchedulingRow): boolean => {
  if (!row.slaDeadline) return false;
  if (row.status === 'CONCLUIDO' || row.status === 'CANCELADO') return false;
  const deadline = new Date(row.slaDeadline).getTime();
  if (Number.isNaN(deadline)) return false;
  const fourHoursMs = 4 * 60 * 60 * 1000;
  const delta = deadline - Date.now();
  return delta >= 0 && delta <= fourHoursMs;
};

export function AgendamentosRetaguarda() {
  const { token, user } = useAuth();
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [savingManage, setSavingManage] = useState(false);
  const [checkingRouteHealth, setCheckingRouteHealth] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [items, setItems] = useState<SchedulingRow[]>([]);
  const [total, setTotal] = useState(0);
  const [routeHealthMessage, setRouteHealthMessage] = useState('');

  const [filterStatus, setFilterStatus] = useState<'ALL' | SchedulingStatus>('ALL');
  const [filterKind, setFilterKind] = useState<'ALL' | SchedulingKind>('ALL');
  const [filterSource, setFilterSource] = useState<'ALL' | SchedulingSource>('ALL');
  const [filterFromDate, setFilterFromDate] = useState('');
  const [filterToDate, setFilterToDate] = useState('');
  const [filterSearch, setFilterSearch] = useState('');

  const [formKind, setFormKind] = useState<SchedulingKind>('SOLICITACAO');
  const [formSource, setFormSource] = useState<SchedulingSource>('WHATSAPP');
  const [formContactName, setFormContactName] = useState('');
  const [formContactPhone, setFormContactPhone] = useState('');
  const [formContactEmail, setFormContactEmail] = useState('');
  const [formPreferredDate, setFormPreferredDate] = useState('');
  const [formPreferredTime, setFormPreferredTime] = useState('');
  const [formGroupSize, setFormGroupSize] = useState('20');
  const [formNotes, setFormNotes] = useState('');
  const [formInternalNotes, setFormInternalNotes] = useState('');
  const [formAssignedTo, setFormAssignedTo] = useState('');
  const [formPriority, setFormPriority] = useState<SchedulingPriority>('NORMAL');
  const [formSlaDeadline, setFormSlaDeadline] = useState('');

  const [manageItem, setManageItem] = useState<SchedulingRow | null>(null);
  const [manageStatus, setManageStatus] = useState<SchedulingStatus>('SOLICITADO');
  const [manageAssignedTo, setManageAssignedTo] = useState('');
  const [managePriority, setManagePriority] = useState<SchedulingPriority>('NORMAL');
  const [manageSlaDeadline, setManageSlaDeadline] = useState('');
  const [manageInternalNotes, setManageInternalNotes] = useState('');
  const [manageSignalPaymentReceived, setManageSignalPaymentReceived] = useState(false);
  const [manageResponsibleApproved, setManageResponsibleApproved] = useState(false);
  const [manageFinalGroupSize, setManageFinalGroupSize] = useState('0');
  const [manageConfirmationNotes, setManageConfirmationNotes] = useState('');

  const fetchItems = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams();
      if (filterStatus !== 'ALL') qs.set('status', filterStatus);
      if (filterKind !== 'ALL') qs.set('kind', filterKind);
      if (filterSource !== 'ALL') qs.set('source', filterSource);
      if (filterFromDate) qs.set('fromDate', filterFromDate);
      if (filterToDate) qs.set('toDate', filterToDate);
      if (filterSearch.trim()) qs.set('q', filterSearch.trim());
      qs.set('limit', '200');
      qs.set('offset', '0');

      const response = await fetch(`${apiUrl('/retaguarda/agendamentos')}?${qs.toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = (await response.json()) as SchedulingListResponse & { error?: string };
      if (!response.ok) throw new Error(data.error || 'Falha ao carregar agendamentos');

      setItems(Array.isArray(data.items) ? data.items : []);
      setTotal(Number(data.total || 0));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erro ao carregar agendamentos');
    } finally {
      setLoading(false);
    }
  }, [token, filterStatus, filterKind, filterSource, filterFromDate, filterToDate, filterSearch]);

  useEffect(() => {
    void fetchItems();
  }, [fetchItems]);

  const summary = useMemo(() => {
    const base = {
      SOLICITADO: 0,
      RESERVADO: 0,
      CONFIRMADO: 0,
      CANCELADO: 0,
      CONCLUIDO: 0,
    } as Record<SchedulingStatus, number>;
    for (const item of items) base[item.status] += 1;
    return base;
  }, [items]);

  const kanban = useMemo(() => {
    const map = new Map<SchedulingStatus, SchedulingRow[]>();
    statusOptions.forEach((status) => map.set(status, []));
    for (const item of items) {
      const list = map.get(item.status) || [];
      list.push(item);
      map.set(item.status, list);
    }
    for (const status of statusOptions) {
      const list = map.get(status) || [];
      list.sort((a, b) => {
        const aExpired = hasSlaDeadlineExpired(a);
        const bExpired = hasSlaDeadlineExpired(b);
        if (aExpired !== bExpired) return aExpired ? -1 : 1;

        const aNear = isSlaNearDeadline(a);
        const bNear = isSlaNearDeadline(b);
        if (aNear !== bNear) return aNear ? -1 : 1;

        const aPriority = priorityWeight(a.priority);
        const bPriority = priorityWeight(b.priority);
        if (aPriority !== bPriority) return aPriority - bPriority;

        const aTime = new Date(a.slaDeadline || a.createdAt).getTime();
        const bTime = new Date(b.slaDeadline || b.createdAt).getTime();
        return aTime - bTime;
      });
      map.set(status, list);
    }
    return map;
  }, [items]);

  const handleCreate = async () => {
    if (!token) return;
    setSubmitting(true);
    setError('');
    setSuccess('');
    try {
      const payload = {
        kind: formKind,
        source: formSource,
        contactName: formContactName.trim(),
        contactPhone: formContactPhone.trim(),
        contactEmail: formContactEmail.trim() || undefined,
        preferredDate: formPreferredDate,
        preferredTime: formPreferredTime || undefined,
        groupSize: Number(formGroupSize || 0),
        notes: formNotes.trim() || undefined,
        internalNotes: formInternalNotes.trim() || undefined,
        assignedTo: formAssignedTo.trim() || undefined,
        priority: formPriority,
        slaDeadline: toIsoStringFromLocal(formSlaDeadline) || undefined,
      };

      const response = await fetch(apiUrl('/retaguarda/agendamentos'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(data.error || 'Falha ao criar agendamento');

      setFormContactName('');
      setFormContactPhone('');
      setFormContactEmail('');
      setFormPreferredDate('');
      setFormPreferredTime('');
      setFormGroupSize('20');
      setFormNotes('');
      setFormInternalNotes('');
      setFormAssignedTo('');
      setFormPriority('NORMAL');
      setFormSlaDeadline('');
      setSuccess('Solicitação cadastrada com sucesso.');
      await fetchItems();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erro ao criar agendamento');
    } finally {
      setSubmitting(false);
    }
  };

  const openManage = (row: SchedulingRow) => {
    setManageItem(row);
    setManageStatus(row.status);
    setManageAssignedTo(row.assignedTo || '');
    setManagePriority(row.priority || 'NORMAL');
    setManageSlaDeadline(toDateTimeLocalValue(row.slaDeadline));
    setManageInternalNotes(row.internalNotes || '');
    setManageSignalPaymentReceived(row.confirmationChecklist?.signalPaymentReceived === true);
    setManageResponsibleApproved(row.confirmationChecklist?.responsibleApproved === true);
    setManageFinalGroupSize(String(row.confirmationChecklist?.finalGroupSize || row.groupSize || 0));
    setManageConfirmationNotes(String(row.confirmationChecklist?.confirmationNotes || ''));
  };

  const saveManage = async () => {
    if (!token || !manageItem) return;
    setSavingManage(true);
    setError('');
    setSuccess('');
    try {
      const endpoint =
        manageStatus === 'CONFIRMADO'
          ? apiUrl(`/retaguarda/agendamentos/${manageItem.id}/confirmar`)
          : apiUrl(`/retaguarda/agendamentos/${manageItem.id}/status`);
      const method = manageStatus === 'CONFIRMADO' ? 'POST' : 'PATCH';
      const body =
        manageStatus === 'CONFIRMADO'
          ? {
              finalGroupSize: Number(manageFinalGroupSize || 0),
              signalPaymentReceived: manageSignalPaymentReceived,
              responsibleApproved: manageResponsibleApproved,
              confirmationNotes: manageConfirmationNotes.trim() || undefined,
              assignedTo: manageAssignedTo.trim() || undefined,
              slaDeadline: toIsoStringFromLocal(manageSlaDeadline) || undefined,
            }
          : {
              status: manageStatus,
              assignedTo: manageAssignedTo.trim() || undefined,
              priority: managePriority,
              slaDeadline: toIsoStringFromLocal(manageSlaDeadline) || undefined,
              internalNotes: manageInternalNotes.trim() || undefined,
            };

      const response = await fetch(endpoint, {
        method,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(body),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        if (response.status === 404 && manageStatus === 'CONFIRMADO') {
          throw new Error('Endpoint de confirmação não encontrado no backend ativo. Reinicie o servidor da API para carregar a rota /retaguarda/agendamentos/:id/confirmar.');
        }
        throw new Error(data.error || 'Falha ao atualizar gestão');
      }

      setSuccess('Gestão do agendamento atualizada com sucesso.');
      setManageItem(null);
      await fetchItems();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erro ao atualizar gestão');
    } finally {
      setSavingManage(false);
    }
  };

  const exportXlsx = async () => {
    if (!token || items.length === 0) {
      setError('Não há registros para exportar.');
      return;
    }
    setError('');
    setSuccess('');
    try {
      const rows = items.map((row) => ({
        id: row.id,
        tipo: row.kind,
        status: row.status,
        prioridade: row.priority,
        origem: row.source,
        responsavel: row.contactName,
        telefone: row.contactPhone,
        email: row.contactEmail || '',
        data_desejada: row.preferredDate,
        horario_desejado: row.preferredTime || '',
        tamanho_grupo: row.groupSize,
        atendente_responsavel: row.assignedTo || '',
        sla_deadline: row.slaDeadline || '',
        observacoes_cliente: row.notes || '',
        observacoes_internas: row.internalNotes || '',
        criado_em: row.createdAt,
        atualizado_em: row.updatedAt,
      }));

      await exportCustomXlsx(
        token,
        {
          reportTitle: 'Central de Agendamentos',
          data: rows,
        },
        `agendamentos_${new Date().toISOString().slice(0, 10)}.xlsx`
      );
      setSuccess('Exportação XLSX concluída.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erro ao exportar XLSX');
    }
  };

  const exportPdf = async () => {
    if (!token || items.length === 0) {
      setError('Não há registros para exportar.');
      return;
    }
    setError('');
    setSuccess('');
    try {
      const rows = items.map((row) => ({
        id: row.id,
        tipo: row.kind,
        status: row.status,
        prioridade: row.priority,
        origem: row.source,
        responsavel: row.contactName,
        telefone: row.contactPhone,
        email: row.contactEmail || '',
        data_desejada: row.preferredDate,
        horario_desejado: row.preferredTime || '',
        tamanho_grupo: row.groupSize,
        atendente_responsavel: row.assignedTo || '',
        sla_deadline: row.slaDeadline || '',
        criado_em: row.createdAt,
      }));
      await exportCustomPdf(
        token,
        {
          reportTitle: 'Central de Agendamentos',
          data: rows,
        },
        `agendamentos_${new Date().toISOString().slice(0, 10)}.pdf`
      );
      setSuccess('Exportação PDF concluída.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erro ao exportar PDF');
    }
  };

  const checkRoutesHealth = async () => {
    if (!token) return;
    setCheckingRouteHealth(true);
    setError('');
    setSuccess('');
    setRouteHealthMessage('');
    try {
      const response = await fetch(apiUrl('/system/health/routes'), {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = (await response.json()) as {
        ok?: boolean;
        error?: string;
        missing?: Array<{ method: string; url: string; tag: string }>;
      };
      if (!response.ok) {
        if (response.status === 403) {
          throw new Error('Somente ADMIN pode verificar saúde das rotas.');
        }
        throw new Error(data.error || 'Falha ao verificar saúde das rotas.');
      }

      const missing = Array.isArray(data.missing) ? data.missing : [];
      if (data.ok) {
        setRouteHealthMessage('Saúde das rotas: OK. Todas as rotas críticas estão carregadas.');
        setSuccess('Validação de rotas concluída com sucesso.');
      } else {
        const routesText = missing.map((item) => `${item.method} ${item.url}`).join(' | ');
        setRouteHealthMessage(`Rotas ausentes: ${routesText}`);
        setError('Foram detectadas rotas críticas ausentes no backend ativo.');
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erro ao verificar saúde das rotas');
    } finally {
      setCheckingRouteHealth(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 p-4 md:p-6 space-y-4">
      <header className={card}>
        <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Central de Agendamentos</h1>
            <p className="text-sm text-slate-600">
              Gestão profissional de solicitações, reservas e agendamentos de grupos.
            </p>
          </div>
          <div className="flex flex-col items-stretch gap-2 md:items-end">
            <button
              type="button"
              onClick={() => void checkRoutesHealth()}
              disabled={checkingRouteHealth || !token}
              className="rounded-lg border border-blue-300 bg-white px-4 py-2 text-sm font-semibold text-blue-700 hover:bg-blue-50 disabled:opacity-60"
              title={user?.role !== 'ADMIN' ? 'Disponível para perfil ADMIN' : 'Verificar se rotas críticas do backend estão carregadas'}
            >
              {checkingRouteHealth ? 'Verificando rotas...' : 'Verificar saúde das rotas'}
            </button>
            {routeHealthMessage && (
              <p className="max-w-[520px] text-xs font-medium text-slate-600 md:text-right">{routeHealthMessage}</p>
            )}
          </div>
        </div>
      </header>

      {(error || success) && (
        <div className={`${card} ${error ? 'border-rose-200 bg-rose-50' : 'border-emerald-200 bg-emerald-50'}`}>
          <p className={`text-sm font-semibold ${error ? 'text-rose-700' : 'text-emerald-700'}`}>{error || success}</p>
        </div>
      )}

      <section className={`${card} grid grid-cols-2 gap-3 md:grid-cols-6`}>
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
          <p className="text-xs text-slate-500">Total</p>
          <p className="text-xl font-bold text-slate-900">{total}</p>
        </div>
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3">
          <p className="text-xs text-amber-700">Solicitado</p>
          <p className="text-xl font-bold text-amber-800">{summary.SOLICITADO}</p>
        </div>
        <div className="rounded-lg border border-blue-200 bg-blue-50 p-3">
          <p className="text-xs text-blue-700">Reservado</p>
          <p className="text-xl font-bold text-blue-800">{summary.RESERVADO}</p>
        </div>
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3">
          <p className="text-xs text-emerald-700">Confirmado</p>
          <p className="text-xl font-bold text-emerald-800">{summary.CONFIRMADO}</p>
        </div>
        <div className="rounded-lg border border-violet-200 bg-violet-50 p-3">
          <p className="text-xs text-violet-700">Concluído</p>
          <p className="text-xl font-bold text-violet-800">{summary.CONCLUIDO}</p>
        </div>
        <div className="rounded-lg border border-rose-200 bg-rose-50 p-3">
          <p className="text-xs text-rose-700">Cancelado</p>
          <p className="text-xl font-bold text-rose-800">{summary.CANCELADO}</p>
        </div>
      </section>

      <section className={`${card} space-y-3`}>
        <h2 className="text-lg font-semibold text-slate-900">Novo registro</h2>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-5">
          <div>
            <label className={label}>Tipo</label>
            <select className={input} value={formKind} onChange={(e) => setFormKind(e.target.value as SchedulingKind)}>
              {kindOptions.map((opt) => (
                <option key={opt} value={opt}>{kindLabel(opt)}</option>
              ))}
            </select>
          </div>
          <div>
            <label className={label}>Origem</label>
            <select className={input} value={formSource} onChange={(e) => setFormSource(e.target.value as SchedulingSource)}>
              {sourceOptions.map((opt) => (
                <option key={opt} value={opt}>{sourceLabel(opt)}</option>
              ))}
            </select>
          </div>
          <div>
            <label className={label}>Prioridade</label>
            <select className={input} value={formPriority} onChange={(e) => setFormPriority(e.target.value as SchedulingPriority)}>
              {priorityOptions.map((opt) => (
                <option key={opt} value={opt}>{priorityLabel(opt)}</option>
              ))}
            </select>
          </div>
          <div>
            <label className={label}>Data desejada</label>
            <input type="date" className={input} value={formPreferredDate} onChange={(e) => setFormPreferredDate(e.target.value)} />
          </div>
          <div>
            <label className={label}>Horário</label>
            <input type="time" className={input} value={formPreferredTime} onChange={(e) => setFormPreferredTime(e.target.value)} />
          </div>
          <div>
            <label className={label}>Responsável</label>
            <input className={input} value={formContactName} onChange={(e) => setFormContactName(e.target.value)} />
          </div>
          <div>
            <label className={label}>Telefone</label>
            <input className={input} value={formContactPhone} onChange={(e) => setFormContactPhone(e.target.value)} />
          </div>
          <div>
            <label className={label}>E-mail</label>
            <input className={input} value={formContactEmail} onChange={(e) => setFormContactEmail(e.target.value)} />
          </div>
          <div>
            <label className={label}>Qtd. pessoas</label>
            <input type="number" min={1} className={input} value={formGroupSize} onChange={(e) => setFormGroupSize(e.target.value)} />
          </div>
          <div>
            <label className={label}>SLA (limite)</label>
            <input type="datetime-local" className={input} value={formSlaDeadline} onChange={(e) => setFormSlaDeadline(e.target.value)} />
          </div>
          <div className="md:col-span-2">
            <label className={label}>Atendente responsável</label>
            <input className={input} value={formAssignedTo} onChange={(e) => setFormAssignedTo(e.target.value)} placeholder="Ex.: Maria Souza" />
          </div>
        </div>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <div>
            <label className={label}>Observações do cliente</label>
            <textarea className={input} rows={3} value={formNotes} onChange={(e) => setFormNotes(e.target.value)} />
          </div>
          <div>
            <label className={label}>Observações internas</label>
            <textarea className={input} rows={3} value={formInternalNotes} onChange={(e) => setFormInternalNotes(e.target.value)} />
          </div>
        </div>
        <div className="flex justify-end">
          <button
            type="button"
            onClick={handleCreate}
            disabled={submitting}
            className="rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
          >
            {submitting ? 'Salvando...' : 'Criar solicitação'}
          </button>
        </div>
      </section>

      <section className={`${card} space-y-3`}>
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-lg font-semibold text-slate-900">Filtros e acompanhamento</h2>
          <button
            type="button"
            onClick={() => void exportXlsx()}
            className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
          >
            Exportar XLSX
          </button>
          <button
            type="button"
            onClick={() => void exportPdf()}
            className="rounded-lg bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700"
          >
            Exportar PDF
          </button>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-6">
          <div>
            <label className={label}>Status</label>
            <select className={input} value={filterStatus} onChange={(e) => setFilterStatus(e.target.value as 'ALL' | SchedulingStatus)}>
              <option value="ALL">Todos</option>
              {statusOptions.map((opt) => (
                <option key={opt} value={opt}>{statusLabel(opt as SchedulingStatus)}</option>
              ))}
            </select>
          </div>
          <div>
            <label className={label}>Tipo</label>
            <select className={input} value={filterKind} onChange={(e) => setFilterKind(e.target.value as 'ALL' | SchedulingKind)}>
              <option value="ALL">Todos</option>
              {kindOptions.map((opt) => (
                <option key={opt} value={opt}>{kindLabel(opt)}</option>
              ))}
            </select>
          </div>
          <div>
            <label className={label}>Origem</label>
            <select className={input} value={filterSource} onChange={(e) => setFilterSource(e.target.value as 'ALL' | SchedulingSource)}>
              <option value="ALL">Todas</option>
              {sourceOptions.map((opt) => (
                <option key={opt} value={opt}>{sourceLabel(opt)}</option>
              ))}
            </select>
          </div>
          <div>
            <label className={label}>De</label>
            <input type="date" className={input} value={filterFromDate} onChange={(e) => setFilterFromDate(e.target.value)} />
          </div>
          <div>
            <label className={label}>Até</label>
            <input type="date" className={input} value={filterToDate} onChange={(e) => setFilterToDate(e.target.value)} />
          </div>
          <div>
            <label className={label}>Busca</label>
            <input className={input} value={filterSearch} onChange={(e) => setFilterSearch(e.target.value)} placeholder="Nome, telefone, e-mail..." />
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void fetchItems()}
            disabled={loading}
            className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
          >
            {loading ? 'Consultando...' : 'Consultar'}
          </button>
        </div>

        <div className="grid grid-cols-1 gap-3 xl:grid-cols-5">
          {statusOptions.map((status) => (
            <div key={status} className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <div className="mb-2 flex items-center justify-between">
                <h3 className="text-xs font-bold uppercase tracking-wide text-slate-700">{statusLabel(status)}</h3>
                <span className="rounded bg-white px-2 py-0.5 text-xs font-semibold text-slate-700 border border-slate-200">
                  {(kanban.get(status) || []).length}
                </span>
              </div>
              <div className="max-h-[420px] space-y-2 overflow-y-auto pr-1">
                {(kanban.get(status) || []).length === 0 ? (
                  <div className="rounded border border-dashed border-slate-300 px-2 py-3 text-center text-xs text-slate-500">Sem itens</div>
                ) : (
                  (kanban.get(status) || []).map((row) => (
                    (() => {
                      const slaExpired = hasSlaDeadlineExpired(row);
                      const slaNear = isSlaNearDeadline(row);
                      const cardClass = slaExpired
                        ? 'border-rose-300 bg-rose-50 hover:border-rose-400 hover:bg-rose-100'
                        : slaNear
                        ? 'border-amber-300 bg-amber-50 hover:border-amber-400 hover:bg-amber-100'
                        : 'border-slate-200 bg-white hover:border-blue-300 hover:bg-blue-50';
                      return (
                    <button
                      key={row.id}
                      type="button"
                      onClick={() => openManage(row)}
                      className={`w-full rounded-lg border p-2 text-left ${cardClass}`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold ${priorityBadgeClass(row.priority)}`}>
                          {priorityLabel(row.priority)}
                        </span>
                        <span className="text-[10px] text-slate-500">{kindLabel(row.kind)}</span>
                      </div>
                      <p className="mt-1 text-sm font-semibold text-slate-900 line-clamp-2">{row.contactName}</p>
                      <p className="text-xs text-slate-600">{row.groupSize} pessoa(s) • {formatDateBr(row.preferredDate)}</p>
                      <p className="text-xs text-slate-500">{row.contactPhone}</p>
                      <p className="text-xs text-slate-500">Resp.: {row.assignedTo || '-'}</p>
                      <p className={`text-xs ${slaExpired ? 'font-bold text-rose-700' : slaNear ? 'font-semibold text-amber-700' : 'text-slate-500'}`}>
                        SLA: {row.slaDeadline ? new Date(row.slaDeadline).toLocaleString('pt-BR') : '-'}
                        {slaExpired ? ' • Vencido' : slaNear ? ' • Próximo do prazo' : ''}
                      </p>
                    </button>
                      );
                    })()
                  ))
                )}
              </div>
            </div>
          ))}
        </div>

        <div className="overflow-x-auto rounded-lg border border-slate-200">
          <table className="min-w-full text-sm">
            <thead className="bg-slate-100">
              <tr>
                <th className="px-3 py-2 text-left">Data</th>
                <th className="px-3 py-2 text-left">Contato</th>
                <th className="px-3 py-2 text-left">Tipo</th>
                <th className="px-3 py-2 text-left">Origem</th>
                <th className="px-3 py-2 text-left">Status</th>
                <th className="px-3 py-2 text-left">Ações</th>
              </tr>
            </thead>
            <tbody>
              {items.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-3 py-8 text-center text-slate-500">Nenhum registro encontrado.</td>
                </tr>
              ) : (
                items.map((row) => (
                  (() => {
                    const slaExpired = hasSlaDeadlineExpired(row);
                    const slaNear = isSlaNearDeadline(row);
                    return (
                  <tr key={row.id} className="border-t border-slate-200 align-top">
                    <td className="px-3 py-2 text-slate-700">
                      <div className="font-semibold">{formatDateBr(row.preferredDate)}</div>
                      <div className="text-xs text-slate-500">{row.preferredTime || 'Sem horário'}</div>
                    </td>
                    <td className="px-3 py-2 text-slate-700">
                      <div className="font-semibold">{row.contactName}</div>
                      <div className="text-xs">{row.contactPhone}</div>
                      <div className="text-xs text-slate-500">{row.contactEmail || '-'}</div>
                      <div className="text-xs font-semibold text-slate-600 mt-1">Grupo: {row.groupSize} pessoa(s)</div>
                      <div className="text-xs text-slate-500">Resp.: {row.assignedTo || '-'}</div>
                    </td>
                    <td className="px-3 py-2 font-semibold text-slate-700">{kindLabel(row.kind)}</td>
                    <td className="px-3 py-2 text-slate-700">{sourceLabel(row.source)}</td>
                    <td className="px-3 py-2">
                      <span className={`inline-flex rounded-full px-2 py-1 text-xs font-bold ${statusBadgeClass(row.status)}`}>
                        {statusLabel(row.status)}
                      </span>
                      <div className="mt-1">
                        <span className={`inline-flex rounded-full px-2 py-1 text-xs font-bold ${priorityBadgeClass(row.priority)}`}>
                          {priorityLabel(row.priority)}
                        </span>
                      </div>
                      <div className={`mt-1 text-xs ${slaExpired ? 'font-bold text-rose-700' : slaNear ? 'font-semibold text-amber-700' : 'text-slate-500'}`}>
                        SLA: {row.slaDeadline ? new Date(row.slaDeadline).toLocaleString('pt-BR') : '-'}
                        {slaExpired ? ' • Vencido' : slaNear ? ' • Próximo do prazo' : ''}
                      </div>
                    </td>
                    <td className="px-3 py-2">
                      <button
                        type="button"
                        onClick={() => openManage(row)}
                        className="rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        Gerenciar
                      </button>
                    </td>
                  </tr>
                    );
                  })()
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {manageItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-2xl rounded-xl border border-slate-200 bg-white p-5 shadow-2xl">
            <div className="mb-4 flex items-center justify-between gap-3">
              <h3 className="text-lg font-bold text-slate-900">Gerenciar agendamento</h3>
              <button
                type="button"
                onClick={() => setManageItem(null)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Fechar
              </button>
            </div>

            <div className="mb-3 rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700">
              <p><strong>Contato:</strong> {manageItem.contactName} ({manageItem.contactPhone})</p>
              <p><strong>Visita:</strong> {formatDateBr(manageItem.preferredDate)} {manageItem.preferredTime || ''}</p>
              <p><strong>Grupo:</strong> {manageItem.groupSize} pessoa(s)</p>
              {manageItem.confirmedAt && (
                <p>
                  <strong>Confirmado em:</strong>{' '}
                  {new Date(manageItem.confirmedAt).toLocaleString('pt-BR')} por {manageItem.confirmedBy || '-'}
                </p>
              )}
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <div>
                <label className={label}>Status</label>
                <select className={input} value={manageStatus} onChange={(e) => setManageStatus(e.target.value as SchedulingStatus)}>
                  {statusOptions.map((opt) => (
                    <option key={opt} value={opt}>{statusLabel(opt as SchedulingStatus)}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className={label}>Prioridade</label>
                <select className={input} value={managePriority} onChange={(e) => setManagePriority(e.target.value as SchedulingPriority)}>
                  {priorityOptions.map((opt) => (
                    <option key={opt} value={opt}>{priorityLabel(opt)}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className={label}>Responsável do atendimento</label>
                <input className={input} value={manageAssignedTo} onChange={(e) => setManageAssignedTo(e.target.value)} />
              </div>
              <div>
                <label className={label}>SLA (limite)</label>
                <input type="datetime-local" className={input} value={manageSlaDeadline} onChange={(e) => setManageSlaDeadline(e.target.value)} />
              </div>
            </div>

            <div className="mt-3">
              <label className={label}>Observações internas</label>
              <textarea className={input} rows={4} value={manageInternalNotes} onChange={(e) => setManageInternalNotes(e.target.value)} />
            </div>

            {manageStatus === 'CONFIRMADO' && (
              <div className="mt-3 rounded-lg border border-blue-200 bg-blue-50 p-3">
                <h4 className="text-sm font-bold text-blue-900">Checklist obrigatório para confirmação</h4>
                <div className="mt-2 grid grid-cols-1 gap-3 md:grid-cols-2">
                  <label className="flex items-center gap-2 text-sm text-slate-800">
                    <input
                      type="checkbox"
                      checked={manageSignalPaymentReceived}
                      onChange={(e) => setManageSignalPaymentReceived(e.target.checked)}
                    />
                    Sinal de pagamento recebido
                  </label>
                  <label className="flex items-center gap-2 text-sm text-slate-800">
                    <input
                      type="checkbox"
                      checked={manageResponsibleApproved}
                      onChange={(e) => setManageResponsibleApproved(e.target.checked)}
                    />
                    Aprovação do responsável registrada
                  </label>
                  <div>
                    <label className={label}>Tamanho final do grupo</label>
                    <input
                      type="number"
                      min={1}
                      className={input}
                      value={manageFinalGroupSize}
                      onChange={(e) => setManageFinalGroupSize(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className={label}>Observação da confirmação</label>
                    <input
                      className={input}
                      value={manageConfirmationNotes}
                      onChange={(e) => setManageConfirmationNotes(e.target.value)}
                      placeholder="Ex.: Sinal de 50% recebido via PIX"
                    />
                  </div>
                </div>
              </div>
            )}

            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setManageItem(null)}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => void saveManage()}
                disabled={savingManage}
                className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
              >
                {savingManage ? 'Salvando...' : 'Salvar gestão'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

