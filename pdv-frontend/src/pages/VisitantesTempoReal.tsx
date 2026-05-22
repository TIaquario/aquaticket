import { useCallback, useEffect, useMemo, useState } from 'react';
import { apiUrl } from '../lib/apiBase';
import { useAuth } from '../contexts/AuthContext';
import { exportCustomPdf, exportCustomXlsx } from '../lib/reportExport';

interface DashboardMetrics {
  visitantesAtuais: number;
  capacidadeMaxima: number;
  percentualOcupacao: number;
  caixasAbertos: number;
  vendasPausadas: boolean;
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
  vendasPorHora: Array<{
    hora: number;
    total: number;
    quantidade: number;
  }>;
  vendasPorCategoria: Array<{
    categoria: string;
    total: number;
    ingressos: number;
    quantidade: number;
    participacaoPct?: number;
  }>;
  alertasExecutivos?: {
    mixCategoria?: Array<{
      categoria: string;
      media7dPct: number;
      hojePct: number;
      quedaPct: number;
    }>;
    rupturaEstoqueCategoria?: Array<{
      categoria: string;
      ingressosAtivosSemEstoque: number;
    }>;
  };
  combosTempoReal?: {
    totalItensVendidos: number;
    totalEntradas: number;
    totalEntradasConsumidas: number;
    totalEntradasPendentes: number;
    taxaConsumoPct: number;
    porProduto: Array<{
      ticketId: string;
      ticketNome: string;
      itensVendidos: number;
      entradasTotais: number;
      entradasConsumidas: number;
      entradasPendentes: number;
      taxaConsumoPct: number;
    }>;
  };
}

interface VisitanteHoraRow {
  hora: number;
  quantidade: number;
  percentual: number;
}

interface PrevisaoPublicoPayload {
  historico: Array<{
    dia: string;
    diaSemana: number;
    visitantes: number;
  }>;
  previsao: Array<{
    data: string;
    diaSemana: number;
    visitantesPrevistos: number;
  }>;
}

type ComboWindow = 'today' | '7d' | '30d';

type ComboTempoRealMetrics = {
  totalItensVendidos: number;
  totalEntradas: number;
  totalEntradasConsumidas: number;
  totalEntradasPendentes: number;
  taxaConsumoPct: number;
  porProduto: Array<{
    ticketId: string;
    ticketNome: string;
    itensVendidos: number;
    entradasTotais: number;
    entradasConsumidas: number;
    entradasPendentes: number;
    taxaConsumoPct: number;
  }>;
};

const card = 'rounded-xl border border-slate-200 bg-white p-4 shadow-sm';

const formatDate = (value: string) => {
  const parsed = new Date(`${value}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    weekday: 'short',
  });
};

const toDateOnly = (date: Date): string => {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

export function VisitantesTempoReal() {
  const { token } = useAuth();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<string | null>(null);
  const [startDate, setStartDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() - 30);
    return toDateOnly(d);
  });
  const [endDate, setEndDate] = useState(() => toDateOnly(new Date()));
  const [metrics, setMetrics] = useState<DashboardMetrics | null>(null);
  const [visitorsByHour, setVisitorsByHour] = useState<VisitanteHoraRow[]>([]);
  const [forecast, setForecast] = useState<PrevisaoPublicoPayload | null>(null);
  const [comboWindow, setComboWindow] = useState<ComboWindow>('today');
  const [comboMetrics, setComboMetrics] = useState<ComboTempoRealMetrics>({
    totalItensVendidos: 0,
    totalEntradas: 0,
    totalEntradasConsumidas: 0,
    totalEntradasPendentes: 0,
    taxaConsumoPct: 0,
    porProduto: [],
  });

  const fetchData = useCallback(async () => {
    if (!token) return;
    try {
      const [metricsRes, hourRes, forecastRes, comboRes] = await Promise.all([
        fetch(apiUrl('/dashboard/metrics'), {
          headers: { Authorization: `Bearer ${token}` },
        }),
        fetch(apiUrl(`/relatorios/visitantes-hora?startDate=${startDate}&endDate=${endDate}`), {
          headers: { Authorization: `Bearer ${token}` },
        }),
        fetch(
          apiUrl(`/relatorios/catalogo?report=previsao-de-publico&startDate=${startDate}&endDate=${endDate}`),
          {
            headers: { Authorization: `Bearer ${token}` },
          }
        ),
        fetch(apiUrl(`/dashboard/tickets-metrics?period=${comboWindow}`), {
          headers: { Authorization: `Bearer ${token}` },
        }),
      ]);

      if (!metricsRes.ok) throw new Error(`Falha em métricas (${metricsRes.status})`);
      if (!hourRes.ok) throw new Error(`Falha em visitantes por hora (${hourRes.status})`);
      if (!forecastRes.ok) throw new Error(`Falha em previsão (${forecastRes.status})`);

      const [metricsData, hourData, forecastData] = await Promise.all([
        metricsRes.json(),
        hourRes.json(),
        forecastRes.json(),
      ]);
      const comboData = comboRes.ok ? await comboRes.json() : null;

      setMetrics(metricsData as DashboardMetrics);
      setVisitorsByHour(Array.isArray(hourData) ? (hourData as VisitanteHoraRow[]) : []);
      setForecast(forecastData as PrevisaoPublicoPayload);
      if (comboData) {
        setComboMetrics({
          totalItensVendidos: Number(comboData.totalItensVendidos || 0),
          totalEntradas: Number(comboData.totalEntradas || 0),
          totalEntradasConsumidas: Number(comboData.totalEntradasConsumidas || 0),
          totalEntradasPendentes: Number(comboData.totalEntradasPendentes || 0),
          taxaConsumoPct: Number(comboData.taxaConsumoPct || 0),
          porProduto: Array.isArray(comboData.porProduto) ? comboData.porProduto : [],
        });
      }
      setLastUpdatedAt(new Date().toISOString());
      setError(null);
    } catch (e) {
      setError((e as Error).message || 'Falha ao carregar dashboard de visitantes.');
    } finally {
      setLoading(false);
    }
  }, [token, comboWindow, startDate, endDate]);

  const applyDatePreset = (mode: 'today' | 'yesterday' | 'last7' | 'last30' | 'month') => {
    const now = new Date();
    const toInput = (d: Date) => toDateOnly(d);
    if (mode === 'today') {
      const day = toInput(now);
      setStartDate(day);
      setEndDate(day);
      return;
    }
    if (mode === 'yesterday') {
      const dayDate = new Date(now);
      dayDate.setDate(now.getDate() - 1);
      const day = toInput(dayDate);
      setStartDate(day);
      setEndDate(day);
      return;
    }
    if (mode === 'last7') {
      const start = new Date(now);
      start.setDate(now.getDate() - 6);
      setStartDate(toInput(start));
      setEndDate(toInput(now));
      return;
    }
    if (mode === 'last30') {
      const start = new Date(now);
      start.setDate(now.getDate() - 29);
      setStartDate(toInput(start));
      setEndDate(toInput(now));
      return;
    }
    const start = new Date(now.getFullYear(), now.getMonth(), 1);
    setStartDate(toInput(start));
    setEndDate(toInput(now));
  };

  useEffect(() => {
    if (!token) return;
    let alive = true;
    let timer: number | null = null;
    const tick = async () => {
      if (!alive) return;
      await fetchData();
      if (alive) timer = window.setTimeout(tick, 15000);
    };
    void tick();
    return () => {
      alive = false;
      if (timer) window.clearTimeout(timer);
    };
  }, [token, fetchData]);

  const previsaoTotal = useMemo(() => {
    return (forecast?.previsao ?? []).reduce((acc, item) => acc + (item.visitantesPrevistos || 0), 0);
  }, [forecast]);

  const visitantesHoje = useMemo(
    () => visitorsByHour.reduce((acc, row) => acc + (row.quantidade || 0), 0),
    [visitorsByHour]
  );

  const topCategorias = useMemo(() => {
    const categorias = metrics?.vendasPorCategoria ?? [];
    return [...categorias].sort((a, b) => b.ingressos - a.ingressos).slice(0, 8);
  }, [metrics]);

  const groupedBilhetes = useMemo(() => {
    const categorias = metrics?.vendasPorCategoria ?? [];
    const agg = new Map<string, { grupo: string; ingressos: number; total: number }>();
    for (const item of categorias) {
      const grupo = /pacote|combo|familia/i.test(item.categoria) ? 'Ingressos Combos' : 'Ingressos Individuais';
      const current = agg.get(grupo) || { grupo, ingressos: 0, total: 0 };
      current.ingressos += item.ingressos;
      current.total += item.total;
      agg.set(grupo, current);
    }
    return Array.from(agg.values());
  }, [metrics]);

  const horarioComMovimento = useMemo(() => visitorsByHour.filter((row) => row.quantidade > 0), [visitorsByHour]);

  const ticketMedio = useMemo(() => {
    if (!metrics?.vendasHoje?.quantidade) return 0;
    return Number(metrics.vendasHoje.total || 0) / Number(metrics.vendasHoje.quantidade || 1);
  }, [metrics]);

  const taxaOnline = useMemo(() => {
    if (!metrics?.vendasHoje?.total) return 0;
    return (Number(metrics.vendasOnline?.total || 0) / Number(metrics.vendasHoje.total || 1)) * 100;
  }, [metrics]);

  const picoVendasHora = useMemo(() => {
    const rows = metrics?.vendasPorHora || [];
    if (!rows.length) return null;
    return [...rows].sort((a, b) => b.quantidade - a.quantidade)[0] || null;
  }, [metrics]);

  const alertasMix = useMemo(() => metrics?.alertasExecutivos?.mixCategoria || [], [metrics]);
  const alertasRuptura = useMemo(
    () => metrics?.alertasExecutivos?.rupturaEstoqueCategoria || [],
    [metrics]
  );
  const combosTempoReal = comboMetrics;
  const comboWindowLabel =
    comboWindow === 'today' ? 'Hoje' : comboWindow === '7d' ? 'Últimos 7 dias' : 'Últimos 30 dias';

  const onManualRefresh = useCallback(async () => {
    setLoading(true);
    await fetchData();
  }, [fetchData]);

  const exportCombosTempoRealXlsx = useCallback(async () => {
    if (!token) return;
    if (!combosTempoReal.porProduto.length) {
      alert('Não há ingressos vendidos no período selecionado para exportar.');
      return;
    }

    const rows = combosTempoReal.porProduto.map((row) => ({
      ingresso: row.ticketNome,
      itens_vendidos: row.itensVendidos,
      entradas_totais: row.entradasTotais,
      entradas_consumidas: row.entradasConsumidas,
      entradas_pendentes: row.entradasPendentes,
      taxa_consumo_pct: Number(row.taxaConsumoPct.toFixed(2)),
    }));

    const resumoRows = [
      { indicador: 'Data', valor: new Date().toLocaleDateString('pt-BR') },
      { indicador: 'Itens vendidos', valor: combosTempoReal.totalItensVendidos },
      { indicador: 'Entradas totais', valor: combosTempoReal.totalEntradas },
      { indicador: 'Entradas consumidas', valor: combosTempoReal.totalEntradasConsumidas },
      { indicador: 'Entradas pendentes', valor: combosTempoReal.totalEntradasPendentes },
      { indicador: 'Taxa de consumo (%)', valor: Number(combosTempoReal.taxaConsumoPct.toFixed(2)) },
    ];

    const payload = {
      reportTitle: `Ingressos em tempo real (${comboWindowLabel})`,
      filename: `ingressos_tempo_real_${comboWindow}_${new Date().toISOString().slice(0, 10)}.xlsx`,
      sheets: [
        { sheetName: 'IngressosTempoReal', data: rows },
        { sheetName: 'Resumo', data: resumoRows },
      ],
    };

    try {
      await exportCustomXlsx(token, payload, payload.filename);
    } catch (error) {
      console.error('Erro ao exportar XLSX de ingressos:', error);
      alert('Falha ao exportar XLSX de ingressos.');
    }
  }, [token, combosTempoReal, comboWindow]);

  const exportTempoRealPdf = useCallback(async () => {
    if (!token) return;

    const rows = [
      ...combosTempoReal.porProduto.map((row) => ({
        tipo: 'Ingresso',
        nome: row.ticketNome,
        itensVendidos: row.itensVendidos,
        entradasTotais: row.entradasTotais,
        entradasConsumidas: row.entradasConsumidas,
        entradasPendentes: row.entradasPendentes,
        taxaConsumoPct: Number(row.taxaConsumoPct.toFixed(2)),
      })),
      {
        tipo: 'Resumo',
        nome: 'Totais do período',
        itensVendidos: combosTempoReal.totalItensVendidos,
        entradasTotais: combosTempoReal.totalEntradas,
        entradasConsumidas: combosTempoReal.totalEntradasConsumidas,
        entradasPendentes: combosTempoReal.totalEntradasPendentes,
        taxaConsumoPct: Number(combosTempoReal.taxaConsumoPct.toFixed(2)),
      },
    ];

    try {
      await exportCustomPdf(
        token,
        {
          reportTitle: `Visitantes em Tempo Real (${comboWindowLabel})`,
          startDate,
          endDate,
          data: rows,
        },
        `visitantes_tempo_real_${comboWindow}_${new Date().toISOString().slice(0, 10)}.pdf`
      );
    } catch (error) {
      console.error('Erro ao exportar PDF de ingressos:', error);
      alert('Falha ao exportar PDF de ingressos.');
    }
  }, [token, combosTempoReal, comboWindowLabel, startDate, endDate, comboWindow]);

  return (
    <div className="space-y-4">
      <header className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Visitantes em Tempo Real</h1>
            <p className="mt-1 text-sm text-slate-600">
              Visão executiva de ocupação, receita, canais e tendência de visitação.
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Atualizado: {lastUpdatedAt ? new Date(lastUpdatedAt).toLocaleString('pt-BR') : 'aguardando primeira leitura'}
            </p>
          </div>
          <button
            type="button"
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            onClick={() => void onManualRefresh()}
          >
            Atualizar agora
          </button>
          <button
            type="button"
            className="rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
            onClick={() => void exportCombosTempoRealXlsx()}
          >
            Exportar ingressos XLSX
          </button>
          <button
            type="button"
            className="rounded-lg bg-rose-600 px-3 py-2 text-xs font-semibold text-white hover:bg-rose-700"
            onClick={() => void exportTempoRealPdf()}
          >
            Exportar PDF
          </button>
        </div>
        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-5">
          <div>
            <label className="block text-xs font-semibold uppercase text-slate-500">Data início</label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold uppercase text-slate-500">Data fim</label>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="xl:col-span-3 flex flex-wrap items-end gap-2">
            <button onClick={() => applyDatePreset('today')} className="rounded-md border border-slate-300 px-3 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100">Hoje</button>
            <button onClick={() => applyDatePreset('yesterday')} className="rounded-md border border-slate-300 px-3 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100">Ontem</button>
            <button onClick={() => applyDatePreset('last7')} className="rounded-md border border-slate-300 px-3 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100">Últimos 7 dias</button>
            <button onClick={() => applyDatePreset('last30')} className="rounded-md border border-slate-300 px-3 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100">Últimos 30 dias</button>
            <button onClick={() => applyDatePreset('month')} className="rounded-md border border-slate-300 px-3 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100">Mês atual</button>
          </div>
        </div>
      </header>

      {loading && <p className="text-sm text-slate-600">Carregando dados...</p>}
      {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}

      {!loading && !error && metrics && (
        <>
          <section className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
            <article className={card}>
              <p className="text-xs uppercase text-slate-500">Presentes no momento</p>
              <p className="mt-1 text-3xl font-extrabold text-slate-900">{metrics.visitantesAtuais}</p>
              <p className="mt-1 text-xs text-slate-500">Visitantes ativos agora</p>
            </article>
            <article className={card}>
              <p className="text-xs uppercase text-slate-500">Capacidade máxima</p>
              <p className="mt-1 text-3xl font-extrabold text-slate-900">{metrics.capacidadeMaxima}</p>
              <p className="mt-1 text-xs text-slate-500">Limite operacional</p>
            </article>
            <article className={card}>
              <p className="text-xs uppercase text-slate-500">Ocupação</p>
              <p className="mt-1 text-3xl font-extrabold text-slate-900">{metrics.percentualOcupacao.toFixed(1)}%</p>
              <p className="mt-1 text-xs text-slate-500">Com base em visitantes atuais</p>
            </article>
            <article className={card}>
              <p className="text-xs uppercase text-slate-500">Previsão (7 dias)</p>
              <p className="mt-1 text-3xl font-extrabold text-slate-900">{previsaoTotal}</p>
              <p className="mt-1 text-xs text-slate-500">Soma prevista dos próximos dias</p>
            </article>
          </section>

          <section className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-5">
            <article className={card}>
              <p className="text-xs uppercase text-slate-500">Receita hoje</p>
              <p className="mt-1 text-2xl font-extrabold text-emerald-700">R$ {metrics.vendasHoje.total.toFixed(2)}</p>
              <p className="mt-1 text-xs text-slate-500">{metrics.vendasHoje.quantidade} pedidos pagos</p>
            </article>
            <article className={card}>
              <p className="text-xs uppercase text-slate-500">Ticket médio</p>
              <p className="mt-1 text-2xl font-extrabold text-slate-900">R$ {ticketMedio.toFixed(2)}</p>
              <p className="mt-1 text-xs text-slate-500">Baseado em pedidos de hoje</p>
            </article>
            <article className={card}>
              <p className="text-xs uppercase text-slate-500">Canal online</p>
              <p className="mt-1 text-2xl font-extrabold text-blue-700">{taxaOnline.toFixed(1)}%</p>
              <p className="mt-1 text-xs text-slate-500">
                R$ {Number(metrics.vendasOnline?.total || 0).toFixed(2)} | {Number(metrics.vendasOnline?.quantidade || 0)} vendas
              </p>
            </article>
            <article className={card}>
              <p className="text-xs uppercase text-slate-500">Canal físico</p>
              <p className="mt-1 text-2xl font-extrabold text-violet-700">
                {(100 - taxaOnline).toFixed(1)}%
              </p>
              <p className="mt-1 text-xs text-slate-500">
                R$ {Number(metrics.vendasFisica?.total || 0).toFixed(2)} | {Number(metrics.vendasFisica?.quantidade || 0)} vendas
              </p>
            </article>
            <article className={card}>
              <p className="text-xs uppercase text-slate-500">Operação</p>
              <p className="mt-1 text-2xl font-extrabold text-slate-900">{metrics.caixasAbertos || 0}</p>
              <p className="mt-1 text-xs text-slate-500">
                caixas abertos | vendas {metrics.vendasPausadas ? 'pausadas' : 'ativas'}
              </p>
            </article>
          </section>

          <section className={card}>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-semibold text-slate-900">Ingressos em tempo real ({comboWindowLabel.toLowerCase()})</h2>
            <div className="flex items-center gap-2">
              <div className="overflow-hidden rounded-lg border border-slate-300 text-xs">
                <button
                  type="button"
                  onClick={() => setComboWindow('today')}
                  className={`px-3 py-1.5 font-semibold ${comboWindow === 'today' ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-slate-100'}`}
                >
                  Hoje
                </button>
                <button
                  type="button"
                  onClick={() => setComboWindow('7d')}
                  className={`border-l border-slate-300 px-3 py-1.5 font-semibold ${comboWindow === '7d' ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-slate-100'}`}
                >
                  7 dias
                </button>
                <button
                  type="button"
                  onClick={() => setComboWindow('30d')}
                  className={`border-l border-slate-300 px-3 py-1.5 font-semibold ${comboWindow === '30d' ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-slate-100'}`}
                >
                  30 dias
                </button>
              </div>
              <span className="rounded bg-slate-100 px-2 py-1 text-xs font-semibold text-slate-700">
                Consumo {combosTempoReal.taxaConsumoPct.toFixed(1)}%
              </span>
            </div>
          </div>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-3 xl:grid-cols-4">
              <div className="rounded-lg border border-indigo-200 bg-indigo-50 p-3">
                <p className="text-xs text-indigo-700">Itens vendidos</p>
                <p className="text-2xl font-bold text-indigo-700">{combosTempoReal.totalItensVendidos}</p>
              </div>
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3">
                <p className="text-xs text-emerald-700">Entradas consumidas</p>
                <p className="text-2xl font-bold text-emerald-700">{combosTempoReal.totalEntradasConsumidas}</p>
              </div>
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-3">
                <p className="text-xs text-amber-700">Entradas pendentes</p>
                <p className="text-2xl font-bold text-amber-700">{combosTempoReal.totalEntradasPendentes}</p>
              </div>
              <div className="rounded-lg border border-cyan-200 bg-cyan-50 p-3">
                <p className="text-xs text-cyan-700">Entradas totais</p>
                <p className="text-2xl font-bold text-cyan-700">{combosTempoReal.totalEntradas}</p>
              </div>
            </div>
          </section>

          <section className="grid grid-cols-1 gap-4 xl:grid-cols-3">
            <article className={`${card} xl:col-span-2`}>
              <h2 className="text-lg font-semibold text-slate-900">Visitantes previstos para os próximos dias</h2>
              <div className="mt-3 overflow-x-auto rounded-lg border border-slate-200">
                <table className="min-w-full text-sm">
                  <thead className="bg-slate-100">
                    <tr>
                      <th className="px-3 py-2 text-left">Data</th>
                      <th className="px-3 py-2 text-left">Dia da semana</th>
                      <th className="px-3 py-2 text-right">Quantidade prevista</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(forecast?.previsao ?? []).map((row) => (
                      <tr key={row.data} className="border-t border-slate-200">
                        <td className="px-3 py-2 font-medium text-slate-800">{formatDate(row.data)}</td>
                        <td className="px-3 py-2 text-slate-700">
                          {new Date(`${row.data}T00:00:00`).toLocaleDateString('pt-BR', { weekday: 'long' })}
                        </td>
                        <td className="px-3 py-2 text-right font-semibold text-slate-900">{row.visitantesPrevistos}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </article>

            <article className={card}>
              <h2 className="text-lg font-semibold text-slate-900">Visitantes por horário (período)</h2>
              <div className="mt-3 space-y-2">
                {(horarioComMovimento.length ? horarioComMovimento : visitorsByHour.slice(0, 8)).map((row) => (
                  <div key={row.hora} className="grid grid-cols-[56px_1fr_36px] items-center gap-2 text-xs">
                    <span className="font-semibold text-slate-700">{String(row.hora).padStart(2, '0')}:00</span>
                    <div className="h-2 rounded bg-slate-200">
                      <div
                        className="h-2 rounded bg-blue-500"
                        style={{ width: `${Math.min(100, row.quantidade * 12)}%` }}
                      />
                    </div>
                    <span className="text-right font-semibold text-slate-700">{row.quantidade}</span>
                  </div>
                ))}
              </div>
              <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-3">
                <p className="text-xs uppercase text-slate-500">Total de visitantes no período</p>
                <p className="mt-1 text-2xl font-bold text-slate-900">{visitantesHoje}</p>
              </div>
            </article>
          </section>

          <section className="grid grid-cols-1 gap-4 xl:grid-cols-3">
            <article className={card}>
              <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-600">Bilhetes (hoje)</h3>
              <div className="mt-3 overflow-x-auto rounded-lg border border-slate-200">
                <table className="min-w-full text-sm">
                  <thead className="bg-slate-100">
                    <tr>
                      <th className="px-3 py-2 text-left">Bilhete</th>
                      <th className="px-3 py-2 text-right">Quantidade</th>
                      <th className="px-3 py-2 text-right">Receita</th>
                    </tr>
                  </thead>
                  <tbody>
                    {topCategorias.map((row) => (
                      <tr key={row.categoria} className="border-t border-slate-200">
                        <td className="px-3 py-2 text-slate-800">{row.categoria}</td>
                        <td className="px-3 py-2 text-right font-semibold">{row.ingressos}</td>
                        <td className="px-3 py-2 text-right">R$ {row.total.toFixed(2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </article>

            <article className={card}>
              <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-600">Grupo de bilhetes (hoje)</h3>
              <div className="mt-3 overflow-x-auto rounded-lg border border-slate-200">
                <table className="min-w-full text-sm">
                  <thead className="bg-slate-100">
                    <tr>
                      <th className="px-3 py-2 text-left">Grupo</th>
                      <th className="px-3 py-2 text-right">Quantidade</th>
                      <th className="px-3 py-2 text-right">Receita</th>
                    </tr>
                  </thead>
                  <tbody>
                    {groupedBilhetes.map((row) => (
                      <tr key={row.grupo} className="border-t border-slate-200">
                        <td className="px-3 py-2 text-slate-800">{row.grupo}</td>
                        <td className="px-3 py-2 text-right font-semibold">{row.ingressos}</td>
                        <td className="px-3 py-2 text-right">R$ {row.total.toFixed(2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </article>

            <article className={card}>
              <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-600">Receita (hoje)</h3>
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4">
                <p className="text-xs uppercase text-emerald-700">Total vendido</p>
                <p className="mt-1 text-3xl font-extrabold text-emerald-700">R$ {metrics.vendasHoje.total.toFixed(2)}</p>
                <p className="mt-1 text-sm text-emerald-700">{metrics.vendasHoje.quantidade} pedidos pagos</p>
              </div>
              <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700">
                Pico de vendas por hora:{' '}
                <strong>
                  {picoVendasHora ? `${String(picoVendasHora.hora).padStart(2, '0')}:00 (${picoVendasHora.quantidade} pedidos)` : 'sem dados'}
                </strong>
              </div>
            </article>
          </section>

          <section className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            <article className={card}>
              <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-600">Alertas de mix de categoria</h3>
              <div className="mt-3 overflow-x-auto rounded-lg border border-slate-200">
                <table className="min-w-full text-sm">
                  <thead className="bg-slate-100">
                    <tr>
                      <th className="px-3 py-2 text-left">Categoria</th>
                      <th className="px-3 py-2 text-right">Média 7d</th>
                      <th className="px-3 py-2 text-right">Hoje</th>
                      <th className="px-3 py-2 text-right">Queda</th>
                    </tr>
                  </thead>
                  <tbody>
                    {alertasMix.length === 0 ? (
                      <tr className="border-t border-slate-200">
                        <td className="px-3 py-3 text-slate-500" colSpan={4}>Sem alertas no momento.</td>
                      </tr>
                    ) : (
                      alertasMix.map((row) => (
                        <tr key={row.categoria} className="border-t border-slate-200">
                          <td className="px-3 py-2 text-slate-800">{row.categoria}</td>
                          <td className="px-3 py-2 text-right">{row.media7dPct.toFixed(2)}%</td>
                          <td className="px-3 py-2 text-right">{row.hojePct.toFixed(2)}%</td>
                          <td className="px-3 py-2 text-right font-semibold text-rose-700">{row.quedaPct.toFixed(2)}%</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </article>

            <article className={card}>
              <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-600">Ruptura de estoque por categoria</h3>
              <div className="mt-3 overflow-x-auto rounded-lg border border-slate-200">
                <table className="min-w-full text-sm">
                  <thead className="bg-slate-100">
                    <tr>
                      <th className="px-3 py-2 text-left">Categoria</th>
                      <th className="px-3 py-2 text-right">Ingressos sem estoque</th>
                    </tr>
                  </thead>
                  <tbody>
                    {alertasRuptura.length === 0 ? (
                      <tr className="border-t border-slate-200">
                        <td className="px-3 py-3 text-slate-500" colSpan={2}>Sem rupturas detectadas.</td>
                      </tr>
                    ) : (
                      alertasRuptura.map((row) => (
                        <tr key={row.categoria} className="border-t border-slate-200">
                          <td className="px-3 py-2 text-slate-800">{row.categoria}</td>
                          <td className="px-3 py-2 text-right font-semibold text-amber-700">{row.ingressosAtivosSemEstoque}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </article>
          </section>
        </>
      )}
    </div>
  );
}
