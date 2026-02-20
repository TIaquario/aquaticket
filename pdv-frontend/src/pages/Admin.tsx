import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts';
import { useAuth } from '../contexts/AuthContext';
import { QueuesMonitor } from '../components/QueuesMonitor';

interface DashboardMetrics {
  visitantesAtuais: number;
  capacidadeMaxima: number;
  percentualOcupacao: number;
  vendasHoje: {
    total: number;
    quantidade: number;
  };
  vendasOnline: {
    total: number;
    quantidade: number;
  };
  vendasFisica: {
    total: number;
    quantidade: number;
  };
  vendasPorCategoria: Array<{
    categoria: string;
    total: number;
    ingressos: number;
    quantidade: number;
    participacaoPct: number;
  }>;
  alertasExecutivos?: {
    mixCategoria: Array<{
      categoria: string;
      media7dPct: number;
      hojePct: number;
      quedaPct: number;
    }>;
    rupturaEstoqueCategoria: Array<{
      categoria: string;
      ingressosAtivosSemEstoque: number;
    }>;
  };
  vendasPorHora: Array<{
    hora: number;
    total: number;
    quantidade: number;
  }>;
  vendasPausadas: boolean;
}

interface MovimentacaoFiscal {
  id: string;
  orderId: string;
  status: string;
  contingencia: boolean;
  errorLog: string | null;
  createdAt: string;
  order: {
    id: string;
    total: number;
    createdAt: string;
  };
}

interface FiscalStatus {
  movimentacoes: MovimentacaoFiscal[];
  summary: {
    total: number;
    contingencia: number;
    falha: number;
    enviado: number;
    processando: number;
  };
}

interface PdvAuditActionSummary {
  action: string;
  total: number;
  success_count: number;
  failure_count: number;
  last_event_at: string;
}

interface PdvAuditSummary {
  totals: {
    total: number;
    success: number;
    failure: number;
  };
  byAction: PdvAuditActionSummary[];
}

interface AuditLogFallback {
  action: string;
  status: 'SUCCESS' | 'FAILURE';
  created_at: string;
}

const card = 'bg-white rounded-xl border border-gray-200 shadow-sm p-5';
const PDV_AUDIT_ACTIONS = new Set([
  'PDV_ORDER_CREATE',
  'PDV_ORDER_CANCEL',
  'PDV_ORDER_REPRINT',
  'PDV_PAYMENT_CANCEL',
  'CAIXA_ABRIR',
  'CAIXA_FECHAR',
  'CAIXA_MOVIMENTACAO_CREATE',
]);

const buildPdvSummaryFallback = (logs: AuditLogFallback[]): PdvAuditSummary => {
  const selected = logs.filter((l) => PDV_AUDIT_ACTIONS.has(l.action));
  const map = new Map<string, PdvAuditActionSummary>();
  for (const row of selected) {
    const curr = map.get(row.action) || {
      action: row.action,
      total: 0,
      success_count: 0,
      failure_count: 0,
      last_event_at: row.created_at,
    };
    curr.total += 1;
    if (row.status === 'SUCCESS') curr.success_count += 1;
    if (row.status === 'FAILURE') curr.failure_count += 1;
    if (new Date(row.created_at).getTime() > new Date(curr.last_event_at).getTime()) {
      curr.last_event_at = row.created_at;
    }
    map.set(row.action, curr);
  }
  const byAction = Array.from(map.values()).sort((a, b) => b.failure_count - a.failure_count || b.total - a.total);
  return {
    totals: {
      total: selected.length,
      success: selected.filter((l) => l.status === 'SUCCESS').length,
      failure: selected.filter((l) => l.status === 'FAILURE').length,
    },
    byAction,
  };
};

export function Admin() {
  const { token } = useAuth();
  const [metrics, setMetrics] = useState<DashboardMetrics | null>(null);
  const [fiscalStatus, setFiscalStatus] = useState<FiscalStatus | null>(null);
  const [pdvAuditSummary, setPdvAuditSummary] = useState<PdvAuditSummary | null>(null);
  const [pdvAuditWarning, setPdvAuditWarning] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isToggling, setIsToggling] = useState(false);
  const [capacidadeInput, setCapacidadeInput] = useState('');
  const [metasCategoria, setMetasCategoria] = useState<Record<string, number>>({});

  const fetchData = async () => {
    if (!token) return;
    try {
      const [metricsRes, fiscalRes] = await Promise.all([
        fetch('http://localhost:3000/dashboard/metrics', {
          headers: { Authorization: `Bearer ${token}` },
        }),
        fetch('http://localhost:3000/fiscal/status', {
          headers: { Authorization: `Bearer ${token}` },
        }),
      ]);

      if (!metricsRes.ok) throw new Error(`Erro ao buscar metricas: ${metricsRes.status}`);
      if (!fiscalRes.ok) throw new Error(`Erro ao buscar status fiscal: ${fiscalRes.status}`);

      const metricsData = await metricsRes.json();
      const fiscalData = await fiscalRes.json();

      setMetrics(metricsData);
      setFiscalStatus(fiscalData);
      setPdvAuditWarning('');
      if (metricsData?.capacidadeMaxima) {
        setCapacidadeInput(metricsData.capacidadeMaxima.toString());
      }

      try {
        const today = new Date().toISOString().slice(0, 10);
        const summaryRes = await fetch(`http://localhost:3000/pdv/auditoria/resumo?startDate=${today}T00:00:00.000Z&endDate=${today}T23:59:59.999Z&limit=300`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (summaryRes.ok) {
          const summaryData = await summaryRes.json();
          setPdvAuditSummary(summaryData);
        } else if (summaryRes.status === 404) {
          const logsRes = await fetch(`http://localhost:3000/system/audit/logs?startDate=${today}T00:00:00.000Z&endDate=${today}T23:59:59.999Z&limit=500`, {
            headers: { Authorization: `Bearer ${token}` },
          });
          if (!logsRes.ok) {
            throw new Error('Falha no fallback de auditoria');
          }
          const logsData = await logsRes.json();
          const logs = Array.isArray(logsData.logs) ? (logsData.logs as AuditLogFallback[]) : [];
          setPdvAuditSummary(buildPdvSummaryFallback(logs));
          setPdvAuditWarning('Resumo PDV em fallback (backend sem rota dedicada).');
        } else {
          throw new Error(`Falha ao consultar resumo PDV (${summaryRes.status})`);
        }
      } catch (auditError) {
        console.error('Erro ao carregar resumo de auditoria PDV:', auditError);
        setPdvAuditSummary(null);
        setPdvAuditWarning('Resumo PDV indisponivel no momento.');
      }
    } catch (error) {
      console.error('Erro ao buscar dados:', error);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (!token) return;
    fetchData();
    const interval = setInterval(fetchData, 10000);
    return () => clearInterval(interval);
  }, [token]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem('dashboard_metas_categoria');
      if (!raw) return;
      const parsed = JSON.parse(raw) as Record<string, number>;
      setMetasCategoria(parsed);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem('dashboard_metas_categoria', JSON.stringify(metasCategoria));
    } catch {
      // ignore
    }
  }, [metasCategoria]);

  const handleToggleVendas = async () => {
    if (!metrics || !token) return;
    setIsToggling(true);
    try {
      const response = await fetch('http://localhost:3000/dashboard/toggle-vendas', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ pausar: !metrics.vendasPausadas }),
      });
      if (response.ok) await fetchData();
    } catch (error) {
      console.error('Erro ao alterar status de vendas:', error);
    } finally {
      setIsToggling(false);
    }
  };

  const handleUpdateCapacidade = async () => {
    if (!token) return;
    const capacidade = parseInt(capacidadeInput, 10);
    if (!capacidade || capacidade <= 0) {
      alert('Capacidade invalida');
      return;
    }
    try {
      const response = await fetch('http://localhost:3000/dashboard/capacidade', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ capacidade }),
      });
      if (response.ok) {
        await fetchData();
        alert('Capacidade atualizada com sucesso');
      }
    } catch (error) {
      console.error('Erro ao atualizar capacidade:', error);
    }
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <p className="text-xl text-slate-600">Carregando...</p>
      </div>
    );
  }

  if (!metrics || !fiscalStatus) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <p className="text-xl text-rose-600">Erro ao carregar dados</p>
      </div>
    );
  }

  const vendasPorHoraChart = Array.from({ length: 24 }, (_, i) => {
    const horaData = metrics.vendasPorHora?.find((v) => v.hora === i);
    return {
      hora: `${i}h`,
      total: horaData?.total || 0,
      quantidade: horaData?.quantidade || 0,
    };
  });

  const ocupacaoTone =
    metrics.percentualOcupacao >= 90
      ? 'bg-rose-50 border-rose-200 text-rose-800'
      : metrics.percentualOcupacao >= 70
        ? 'bg-amber-50 border-amber-200 text-amber-800'
        : 'bg-emerald-50 border-emerald-200 text-emerald-800';

  const getFailures = (action: string) =>
    pdvAuditSummary?.byAction.find((row) => row.action === action)?.failure_count || 0;
  const falhasCaixa = getFailures('CAIXA_ABRIR') + getFailures('CAIXA_FECHAR') + getFailures('CAIXA_MOVIMENTACAO_CREATE');
  const falhasCancelamento = getFailures('PDV_ORDER_CANCEL') + getFailures('PDV_PAYMENT_CANCEL');
  const falhasVenda = getFailures('PDV_ORDER_CREATE');
  const falhasReimpressao = getFailures('PDV_ORDER_REPRINT');
  const falhasTotaisPdv = pdvAuditSummary?.totals.failure || 0;
  const hasCriticalOperationalIssue = falhasCaixa > 0 || falhasCancelamento > 0 || falhasVenda > 0;

  return (
    <div className="min-h-screen bg-slate-50 p-4 md:p-6 space-y-4">
      <header className={card}>
        <h1 className="text-2xl font-bold text-slate-900">Dashboard Executivo</h1>
        <p className="text-sm text-slate-600">Visao consolidada do sistema com controles operacionais e fiscais.</p>
      </header>

      <main className="space-y-4">
        <section className={card}>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <h2 className="text-lg font-semibold text-slate-900">Alertas Operacionais do PDV (hoje)</h2>
            {pdvAuditWarning && (
              <span className="text-xs font-semibold text-amber-700 bg-amber-50 border border-amber-200 rounded px-2 py-1">
                {pdvAuditWarning}
              </span>
            )}
          </div>

          {hasCriticalOperationalIssue ? (
            <div className="rounded-lg border border-rose-300 bg-rose-50 p-3 mb-3">
              <p className="text-sm font-semibold text-rose-900">
                Foram detectadas falhas operacionais criticas. Priorize caixa e cancelamentos.
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                <Link to="/auditoria/sistema?action=CAIXA_FECHAR&status=FAILURE" className="rounded bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700">
                  Ver falhas de caixa
                </Link>
                <Link to="/auditoria/sistema?action=PDV_ORDER_CANCEL&status=FAILURE" className="rounded bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700">
                  Ver falhas de cancelamento
                </Link>
                <Link to="/auditoria/sistema?action=PDV_PAYMENT_CANCEL&status=FAILURE" className="rounded bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700">
                  Falhas de cancelamento pagamento
                </Link>
              </div>
            </div>
          ) : (
            <div className="rounded-lg border border-emerald-300 bg-emerald-50 p-3 mb-3">
              <p className="text-sm font-semibold text-emerald-900">
                Sem falhas operacionais criticas registradas hoje no PDV.
              </p>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <p className="text-xs text-slate-500">Falhas PDV (total)</p>
              <p className="text-2xl font-bold text-slate-900">{falhasTotaisPdv}</p>
            </div>
            <div className="rounded-lg border border-rose-200 bg-rose-50 p-3">
              <p className="text-xs text-rose-700">Falhas de caixa</p>
              <p className="text-2xl font-bold text-rose-700">{falhasCaixa}</p>
            </div>
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3">
              <p className="text-xs text-amber-700">Falhas de cancelamento</p>
              <p className="text-2xl font-bold text-amber-700">{falhasCancelamento}</p>
            </div>
            <div className="rounded-lg border border-blue-200 bg-blue-50 p-3">
              <p className="text-xs text-blue-700">Falhas de venda</p>
              <p className="text-2xl font-bold text-blue-700">{falhasVenda}</p>
            </div>
            <div className="rounded-lg border border-violet-200 bg-violet-50 p-3">
              <p className="text-xs text-violet-700">Falhas de reimpressao</p>
              <p className="text-2xl font-bold text-violet-700">{falhasReimpressao}</p>
            </div>
          </div>
        </section>

        <QueuesMonitor />

        <section className={card}>
          <h2 className="text-lg font-semibold text-slate-900 mb-3">Acessos rapidos</h2>
          <div className="flex flex-wrap gap-2">
            <Link to="/users" className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700">
              Usuarios
            </Link>
            <Link to="/cortesia" className="rounded-lg bg-violet-600 px-4 py-2 text-sm font-semibold text-white hover:bg-violet-700">
              Cortesias
            </Link>
            <Link to="/relatorio/cortesias" className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700">
              Relatorio Cortesias
            </Link>
            <Link to="/auditoria/sistema" className="rounded-lg bg-slate-700 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800">
              Auditoria do Sistema
            </Link>
            <Link to="/auditoria/sistema?action=CAIXA_FECHAR&status=FAILURE" className="rounded-lg bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700">
              Falhas de fechamento
            </Link>
          </div>
        </section>

        <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <article className={`${card} border ${ocupacaoTone}`}>
            <p className="text-sm font-semibold">Ocupacao do Aquario</p>
            <p className="mt-1 text-3xl font-extrabold">{metrics.percentualOcupacao}%</p>
            <p className="mt-1 text-sm">{metrics.visitantesAtuais} / {metrics.capacidadeMaxima} visitantes</p>
            <div className="mt-3 flex gap-2">
              <input
                type="number"
                value={capacidadeInput}
                onChange={(e) => setCapacidadeInput(e.target.value)}
                className="w-28 rounded-lg border border-slate-300 px-2 py-1.5 text-sm text-slate-900"
                placeholder="Capacidade"
              />
              <button
                onClick={handleUpdateCapacidade}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-100"
              >
                Atualizar
              </button>
            </div>
          </article>

          <article className={card}>
            <p className="text-sm font-semibold text-slate-500">Vendas do dia</p>
            <p className="mt-1 text-3xl font-extrabold text-emerald-700">R$ {metrics.vendasHoje.total.toFixed(2)}</p>
            <p className="mt-2 text-sm text-slate-600">{metrics.vendasHoje.quantidade} vendas realizadas</p>
          </article>

          <article className={card}>
            <p className="text-sm font-semibold text-slate-500">Controle de vendas</p>
            <p className="mt-2 text-sm text-slate-700">
              Status:{' '}
              <strong className={metrics.vendasPausadas ? 'text-rose-600' : 'text-emerald-600'}>
                {metrics.vendasPausadas ? 'PAUSADAS' : 'ATIVAS'}
              </strong>
            </p>
            <button
              onClick={handleToggleVendas}
              disabled={isToggling}
              className={`mt-3 w-full rounded-lg px-4 py-2 text-sm font-semibold text-white ${
                metrics.vendasPausadas ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-rose-600 hover:bg-rose-700'
              } disabled:opacity-60`}
            >
              {isToggling ? 'Processando...' : metrics.vendasPausadas ? 'Retomar Vendas' : 'Pausar Vendas'}
            </button>
          </article>
        </section>

        <section className={card}>
          <h2 className="text-lg font-semibold text-slate-900 mb-3">Origem das vendas (hoje)</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="rounded-lg border border-blue-200 bg-blue-50 p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-blue-700">Online</p>
              <p className="mt-1 text-2xl font-extrabold text-blue-700">R$ {metrics.vendasOnline.total.toFixed(2)}</p>
              <p className="text-sm text-blue-700">{metrics.vendasOnline.quantidade} vendas</p>
            </div>
            <div className="rounded-lg border border-violet-200 bg-violet-50 p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-violet-700">Fisica</p>
              <p className="mt-1 text-2xl font-extrabold text-violet-700">R$ {metrics.vendasFisica.total.toFixed(2)}</p>
              <p className="text-sm text-violet-700">{metrics.vendasFisica.quantidade} vendas</p>
            </div>
          </div>
        </section>

        <section className={card}>
          <h2 className="text-lg font-semibold text-slate-900 mb-3">KPIs por categoria (hoje)</h2>
          {metrics.vendasPorCategoria?.length ? (
            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="min-w-full text-sm">
                <thead className="bg-slate-100">
                  <tr>
                    <th className="px-3 py-2 text-left">Categoria</th>
                    <th className="px-3 py-2 text-right">Total</th>
                    <th className="px-3 py-2 text-right">Vendas</th>
                    <th className="px-3 py-2 text-right">Ingressos</th>
                    <th className="px-3 py-2 text-right">Participacao</th>
                  </tr>
                </thead>
                <tbody>
                  {metrics.vendasPorCategoria.map((row) => (
                    <tr key={row.categoria} className="border-t border-slate-200">
                      <td className="px-3 py-2 font-semibold text-slate-800">{row.categoria}</td>
                      <td className="px-3 py-2 text-right text-emerald-700 font-bold">R$ {row.total.toFixed(2)}</td>
                      <td className="px-3 py-2 text-right">{row.quantidade}</td>
                      <td className="px-3 py-2 text-right">{row.ingressos}</td>
                      <td className="px-3 py-2 text-right">{row.participacaoPct.toFixed(2)}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600">
              Sem vendas por categoria no dia.
            </div>
          )}
        </section>

        <section className={card}>
          <h2 className="text-lg font-semibold text-slate-900 mb-3">Participacao por categoria (hoje)</h2>
          <ResponsiveContainer width="100%" height={320}>
            <BarChart data={metrics.vendasPorCategoria || []}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="categoria" />
              <YAxis />
              <Tooltip />
              <Legend />
              <Bar dataKey="participacaoPct" fill="#0ea5e9" name="Participacao (%)" />
              <Bar dataKey="total" fill="#2563eb" name="Total (R$)" />
            </BarChart>
          </ResponsiveContainer>
        </section>

        <section className={card}>
          <h2 className="text-lg font-semibold text-slate-900 mb-3">Meta x realizado por categoria</h2>
          {metrics.vendasPorCategoria?.length ? (
            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="min-w-full text-sm">
                <thead className="bg-slate-100">
                  <tr>
                    <th className="px-3 py-2 text-left">Categoria</th>
                    <th className="px-3 py-2 text-right">Meta diaria</th>
                    <th className="px-3 py-2 text-right">Realizado</th>
                    <th className="px-3 py-2 text-right">Atingimento</th>
                    <th className="px-3 py-2 text-right">Desvio</th>
                  </tr>
                </thead>
                <tbody>
                  {metrics.vendasPorCategoria.map((row) => {
                    const meta = Number(metasCategoria[row.categoria] || 0);
                    const realizado = Number(row.total || 0);
                    const atingimento = meta > 0 ? (realizado / meta) * 100 : 0;
                    const desvio = realizado - meta;
                    return (
                      <tr key={`meta-${row.categoria}`} className="border-t border-slate-200">
                        <td className="px-3 py-2 font-semibold text-slate-800">{row.categoria}</td>
                        <td className="px-3 py-2 text-right">
                          <input
                            type="number"
                            min={0}
                            step="0.01"
                            className="w-32 rounded border border-slate-300 px-2 py-1 text-right"
                            value={meta || ''}
                            onChange={(e) =>
                              setMetasCategoria((prev) => ({
                                ...prev,
                                [row.categoria]: Number(e.target.value || 0),
                              }))
                            }
                            placeholder="0.00"
                          />
                        </td>
                        <td className="px-3 py-2 text-right font-semibold">R$ {realizado.toFixed(2)}</td>
                        <td className={`px-3 py-2 text-right font-semibold ${atingimento >= 100 ? 'text-emerald-700' : 'text-amber-700'}`}>
                          {meta > 0 ? `${atingimento.toFixed(2)}%` : '-'}
                        </td>
                        <td className={`px-3 py-2 text-right font-semibold ${desvio >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                          R$ {desvio.toFixed(2)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600">
              Sem categorias com vendas hoje.
            </div>
          )}
        </section>

        <section className={card}>
          <h2 className="text-lg font-semibold text-slate-900 mb-3">Alertas automáticos</h2>
          <div className="space-y-3">
            {(metrics.alertasExecutivos?.mixCategoria || []).length > 0 ? (
              (metrics.alertasExecutivos?.mixCategoria || []).map((alerta) => (
                <div key={`mix-${alerta.categoria}`} className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm">
                  <p className="font-semibold text-amber-900">Queda de mix: {alerta.categoria}</p>
                  <p className="text-amber-800">
                    Media 7d: {alerta.media7dPct.toFixed(2)}% | Hoje: {alerta.hojePct.toFixed(2)}% | Queda: {alerta.quedaPct.toFixed(2)}%
                  </p>
                </div>
              ))
            ) : (
              <div className="rounded-lg border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-800">
                Sem alerta de queda de mix por categoria.
              </div>
            )}

            {(metrics.alertasExecutivos?.rupturaEstoqueCategoria || []).length > 0 ? (
              (metrics.alertasExecutivos?.rupturaEstoqueCategoria || []).map((alerta) => (
                <div key={`ruptura-${alerta.categoria}`} className="rounded-lg border border-rose-300 bg-rose-50 p-3 text-sm">
                  <p className="font-semibold text-rose-900">Ruptura de estoque: {alerta.categoria}</p>
                  <p className="text-rose-800">
                    {alerta.ingressosAtivosSemEstoque} ingresso(s) ativo(s) sem estoque.
                  </p>
                </div>
              ))
            ) : (
              <div className="rounded-lg border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-800">
                Sem alerta de ruptura de estoque por categoria.
              </div>
            )}
          </div>
        </section>

        <section className={card}>
          <h2 className="text-lg font-semibold text-slate-900 mb-3">Vendas por hora</h2>
          <ResponsiveContainer width="100%" height={300}>
            <BarChart data={vendasPorHoraChart}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="hora" />
              <YAxis />
              <Tooltip />
              <Legend />
              <Bar dataKey="total" fill="#2563eb" name="Valor Total (R$)" />
            </BarChart>
          </ResponsiveContainer>
        </section>

        <section className={card}>
          <h2 className="text-lg font-semibold text-slate-900 mb-3">Status Fiscal - SEFAZ</h2>

          <div className="grid grid-cols-2 md:grid-cols-5 gap-3 mb-4">
            <div className="rounded-lg bg-blue-50 border border-blue-200 p-3 text-center">
              <p className="text-xs text-blue-700">Total</p>
              <p className="text-2xl font-bold text-blue-700">{fiscalStatus.summary.total}</p>
            </div>
            <div className="rounded-lg bg-emerald-50 border border-emerald-200 p-3 text-center">
              <p className="text-xs text-emerald-700">Enviado</p>
              <p className="text-2xl font-bold text-emerald-700">{fiscalStatus.summary.enviado}</p>
            </div>
            <div className="rounded-lg bg-amber-50 border border-amber-200 p-3 text-center">
              <p className="text-xs text-amber-700">Processando</p>
              <p className="text-2xl font-bold text-amber-700">{fiscalStatus.summary.processando}</p>
            </div>
            <div className="rounded-lg bg-orange-50 border border-orange-200 p-3 text-center">
              <p className="text-xs text-orange-700">Contingencia</p>
              <p className="text-2xl font-bold text-orange-700">{fiscalStatus.summary.contingencia}</p>
            </div>
            <div className="rounded-lg bg-rose-50 border border-rose-200 p-3 text-center">
              <p className="text-xs text-rose-700">Falha</p>
              <p className="text-2xl font-bold text-rose-700">{fiscalStatus.summary.falha}</p>
            </div>
          </div>

          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="min-w-full text-sm">
              <thead className="bg-slate-100">
                <tr>
                  <th className="px-3 py-2 text-left">Data</th>
                  <th className="px-3 py-2 text-left">Pedido</th>
                  <th className="px-3 py-2 text-left">Status</th>
                  <th className="px-3 py-2 text-left">Valor</th>
                  <th className="px-3 py-2 text-left">Erro</th>
                </tr>
              </thead>
              <tbody>
                {fiscalStatus.movimentacoes.map((mov) => (
                  <tr key={mov.id} className={`border-t border-slate-200 ${mov.contingencia ? 'bg-orange-50' : mov.status === 'FALHA' ? 'bg-rose-50' : 'bg-white'}`}>
                    <td className="px-3 py-2">{new Date(mov.createdAt).toLocaleString('pt-BR')}</td>
                    <td className="px-3 py-2 font-mono text-xs">{mov.orderId.slice(0, 8)}...</td>
                    <td className="px-3 py-2">
                      <span className={`px-2 py-1 rounded text-xs font-semibold ${
                        mov.status === 'ENVIADO'
                          ? 'bg-emerald-100 text-emerald-800'
                          : mov.status === 'PROCESSANDO'
                            ? 'bg-amber-100 text-amber-800'
                            : mov.status === 'FALHA'
                              ? 'bg-rose-100 text-rose-800'
                              : 'bg-slate-100 text-slate-800'
                      }`}>
                        {mov.status}
                      </span>
                      {mov.contingencia && (
                        <span className="ml-2 px-2 py-1 rounded text-xs font-semibold bg-orange-100 text-orange-800">CONTINGENCIA</span>
                      )}
                    </td>
                    <td className="px-3 py-2">R$ {mov.order.total.toFixed(2)}</td>
                    <td className="px-3 py-2 text-xs text-rose-700 max-w-xs truncate">{mov.errorLog || '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </main>
    </div>
  );
}
