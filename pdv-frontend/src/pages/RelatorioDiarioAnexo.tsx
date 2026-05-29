import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useAuth } from '../contexts/AuthContext';
import { apiUrl } from '../lib/apiBase';
import { exportCustomPdf, exportCustomXlsx } from '../lib/reportExport';

type ActiveTab = 'bilheteria' | 'horario';
type ReportWindow = 'today' | '7d' | '30d';
type CategoryTypeFilter = 'all' | 'combo' | 'individual';
type SortMode = 'value_desc' | 'value_asc' | 'visitors_desc' | 'visitors_asc' | 'name_asc';

type PaymentRow = { forma: string; valor: number };
type CategoryRow = { categoria: string; total: number; ingressos: number; quantidade: number };
type HourRow = { hora: number; total: number; quantidade: number };
type TicketMetricRow = {
  ticketId: string;
  ticketNome: string;
  itensVendidos: number;
  entradasTotais: number;
  entradasConsumidas: number;
  entradasPendentes: number;
  taxaConsumoPct: number;
};
type DashboardMetrics = {
  visitantesAtuais: number;
  vendasHoje: { total: number; quantidade: number };
  vendasPorHora: HourRow[];
  vendasPorCategoria: CategoryRow[];
  combosTempoReal?: { totalEntradasCombo?: number };
};
type TicketsMetrics = {
  totalItensVendidos: number;
  totalEntradas: number;
  totalEntradasConsumidas: number;
  totalEntradasPendentes: number;
  taxaConsumoPct: number;
  porProduto: TicketMetricRow[];
};

const WINDOW_LABEL: Record<ReportWindow, string> = {
  today: 'Hoje',
  '7d': 'Últimos 7 dias',
  '30d': 'Últimos 30 dias',
};
type RecentOrderItem = {
  quantity?: number;
  price?: number;
  Ticket?: { name?: string | null; category?: string | null } | null;
  TicketInstance?: Array<unknown>;
};
type RecentOrder = {
  id: string;
  saleSource?: 'ONLINE' | 'PHYSICAL' | string;
  OrderItem?: RecentOrderItem[];
};

const money = (value: number) =>
  value.toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  });

const moneyTooltip = (value: number | string | undefined) => money(Number(value || 0));

const toDateOnly = (date: Date): string => {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

const periodToDates = (period: ReportWindow) => {
  const end = new Date();
  const start = new Date(end);
  if (period === '7d') start.setDate(end.getDate() - 6);
  if (period === '30d') start.setDate(end.getDate() - 29);
  return { startDate: toDateOnly(start), endDate: toDateOnly(end) };
};

const parseSalesRows = (payload: unknown): Array<{ totalVendido?: number; quantidadeVendas?: number }> => {
  if (Array.isArray(payload)) return payload as Array<{ totalVendido?: number; quantidadeVendas?: number }>;
  if (payload && typeof payload === 'object' && Array.isArray((payload as { data?: unknown[] }).data)) {
    return (payload as { data: Array<{ totalVendido?: number; quantidadeVendas?: number }> }).data;
  }
  return [];
};

function KpiCard({ title, value, subtitle }: { title: string; value: string; subtitle?: string }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{title}</p>
      <p className="mt-1 text-2xl font-bold text-slate-900">{value}</p>
      {subtitle ? <p className="mt-1 text-xs text-slate-500">{subtitle}</p> : null}
    </div>
  );
}

export function RelatorioDiarioAnexo() {
  const { token } = useAuth();
  const [activeTab, setActiveTab] = useState<ActiveTab>('bilheteria');
  const [windowPeriod, setWindowPeriod] = useState<ReportWindow>('today');
  const [startDate, setStartDate] = useState(() => periodToDates('today').startDate);
  const [endDate, setEndDate] = useState(() => periodToDates('today').endDate);
  const [search, setSearch] = useState('');
  const [minValue, setMinValue] = useState('');
  const [categoryType, setCategoryType] = useState<CategoryTypeFilter>('all');
  const [sortMode, setSortMode] = useState<SortMode>('value_desc');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [metrics, setMetrics] = useState<DashboardMetrics | null>(null);
  const [ticketMetrics, setTicketMetrics] = useState<TicketsMetrics | null>(null);
  const [recentOrders, setRecentOrders] = useState<RecentOrder[]>([]);
  const [salesTotal, setSalesTotal] = useState(0);
  const [paidOrders, setPaidOrders] = useState(0);

  const fetchLiveData = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const [metricsRes, ticketsRes, salesRes, categoryRes, recentOrdersRes] = await Promise.all([
        fetch(apiUrl('/dashboard/metrics'), {
          headers: { Authorization: `Bearer ${token}` },
        }),
        fetch(apiUrl(`/dashboard/tickets-metrics?period=${windowPeriod}`), {
          headers: { Authorization: `Bearer ${token}` },
        }),
        fetch(apiUrl(`/relatorios/vendas?startDate=${startDate}&endDate=${endDate}&agruparPor=dia`), {
          headers: { Authorization: `Bearer ${token}` },
        }),
        fetch(apiUrl(`/relatorios/vendas-categoria?startDate=${startDate}&endDate=${endDate}`), {
          headers: { Authorization: `Bearer ${token}` },
        }),
        fetch(
          apiUrl(
            `/orders/recent?all=true&includeOnline=true&startDate=${startDate}&endDate=${endDate}&limit=5000`
          ),
          {
            headers: { Authorization: `Bearer ${token}` },
          }
        ),
      ]);

      if (!metricsRes.ok) throw new Error(`Falha ao carregar métricas (${metricsRes.status})`);
      if (!ticketsRes.ok) throw new Error(`Falha ao carregar métricas de ingressos (${ticketsRes.status})`);
      if (!salesRes.ok) throw new Error(`Falha ao carregar vendas do período (${salesRes.status})`);
      if (!categoryRes.ok) throw new Error(`Falha ao carregar categorias (${categoryRes.status})`);

      const metricsData = (await metricsRes.json()) as DashboardMetrics;
      const ticketsData = (await ticketsRes.json()) as TicketsMetrics;
      const salesDataRaw = await salesRes.json();
      const categoriesDataRaw = (await categoryRes.json()) as Array<{
        categoria: string;
        quantidadeVendas: number;
        quantidadeIngressos: number;
        totalVendido: number;
      }>;
      const salesRows = parseSalesRows(salesDataRaw);

      const totalVendidoPeriodo = salesRows.reduce((sum, row) => sum + Number(row.totalVendido || 0), 0);
      const totalPagantesPeriodo = salesRows.reduce((sum, row) => sum + Number(row.quantidadeVendas || 0), 0);

      const mergedMetrics: DashboardMetrics = {
        ...metricsData,
        vendasPorCategoria: Array.isArray(categoriesDataRaw)
          ? categoriesDataRaw.map((row) => ({
              categoria: row.categoria,
              total: Number(row.totalVendido || 0),
              ingressos: Number(row.quantidadeIngressos || 0),
              quantidade: Number(row.quantidadeVendas || 0),
            }))
          : metricsData.vendasPorCategoria,
      };
      setMetrics(mergedMetrics);
      setTicketMetrics(ticketsData);
      setSalesTotal(totalVendidoPeriodo);
      setPaidOrders(totalPagantesPeriodo);
      setRecentOrders(recentOrdersRes.ok ? ((await recentOrdersRes.json()) as RecentOrder[]) : []);
    } catch (e) {
      setError((e as Error).message || 'Falha ao carregar relatório.');
    } finally {
      setLoading(false);
    }
  }, [token, windowPeriod, startDate, endDate]);

  const ticketChannelRows = useMemo(() => {
    const acc = new Map<
      string,
      {
        ticketName: string;
        physicalValue: number;
        onlineValue: number;
        physicalPayers: number;
        onlinePayers: number;
        physicalVisitors: number;
        onlineVisitors: number;
      }
    >();

    for (const order of recentOrders) {
      const source = String(order.saleSource || '').toUpperCase() === 'ONLINE' ? 'ONLINE' : 'PHYSICAL';
      for (const item of order.OrderItem || []) {
        const ticketName = String(item?.Ticket?.name || item?.Ticket?.category || 'Sem classificação');
        const quantity = Number(item?.quantity || 0);
        const itemValue = Number(item?.price || 0) * quantity;
        const visitors = Array.isArray(item?.TicketInstance)
          ? item.TicketInstance.length
          : Math.max(0, quantity);

        const row = acc.get(ticketName) || {
          ticketName,
          physicalValue: 0,
          onlineValue: 0,
          physicalPayers: 0,
          onlinePayers: 0,
          physicalVisitors: 0,
          onlineVisitors: 0,
        };

        if (source === 'ONLINE') {
          row.onlineValue += itemValue;
          row.onlinePayers += quantity;
          row.onlineVisitors += visitors;
        } else {
          row.physicalValue += itemValue;
          row.physicalPayers += quantity;
          row.physicalVisitors += visitors;
        }

        acc.set(ticketName, row);
      }
    }

    return Array.from(acc.values())
      .map((row) => ({
        ...row,
        totalValue: row.physicalValue + row.onlineValue,
        totalVisitors: row.physicalVisitors + row.onlineVisitors,
      }))
      .sort((a, b) => b.totalValue - a.totalValue || b.totalVisitors - a.totalVisitors);
  }, [recentOrders]);

  useEffect(() => {
    void fetchLiveData();
  }, [fetchLiveData]);

  const applyPreset = (period: ReportWindow) => {
    setWindowPeriod(period);
    const dates = periodToDates(period);
    setStartDate(dates.startDate);
    setEndDate(dates.endDate);
  };

  const applyCurrentMonth = () => {
    const now = new Date();
    const start = new Date(now.getFullYear(), now.getMonth(), 1);
    setStartDate(toDateOnly(start));
    setEndDate(toDateOnly(now));
  };

  const searchNormalized = search.trim().toLowerCase();
  const minValueNumber = Number(minValue.replace(',', '.'));
  const hasMinValue = Number.isFinite(minValueNumber) && minValue.length > 0;

  const bilheteriaRows = useMemo(() => {
    const rows = metrics?.vendasPorCategoria ?? [];
    return rows
      .filter((row) => {
        const isCombo = /combo|pacote|familia/i.test(row.categoria);
        if (categoryType === 'combo' && !isCombo) return false;
        if (categoryType === 'individual' && isCombo) return false;
        return true;
      })
      .filter((row) => {
      const matchesText = row.categoria.toLowerCase().includes(searchNormalized);
      const matchesValue = !hasMinValue || Number(row.total) >= minValueNumber;
      return matchesText && matchesValue;
      })
      .sort((a, b) => {
        if (sortMode === 'value_desc') return Number(b.total) - Number(a.total);
        if (sortMode === 'value_asc') return Number(a.total) - Number(b.total);
        if (sortMode === 'visitors_desc') return Number(b.ingressos) - Number(a.ingressos);
        if (sortMode === 'visitors_asc') return Number(a.ingressos) - Number(b.ingressos);
        return String(a.categoria).localeCompare(String(b.categoria));
      });
  }, [metrics, searchNormalized, hasMinValue, minValueNumber, categoryType, sortMode]);

  const hourlyChart = useMemo(() => {
    const source = windowPeriod === 'today' ? metrics?.vendasPorHora ?? [] : [];
    return source.map((row) => ({
      hora: `${String(row.hora).padStart(2, '0')}h`,
      total: Number(row.total || 0),
    }));
  }, [metrics, windowPeriod]);

  const paymentSplit: PaymentRow[] = useMemo(() => {
    const totalOnline = Number(metrics?.vendasHoje?.total || 0);
    const totalPeriod = Number(salesTotal || 0);
    const totalFisico = Math.max(0, totalPeriod - totalOnline);
    return [
      { forma: 'Físico', valor: totalFisico },
      { forma: 'Online', valor: totalOnline },
    ];
  }, [metrics, salesTotal]);

  const totalVisitors = Number(ticketMetrics?.totalEntradas || 0);
  const totalItems = Number(ticketMetrics?.totalItensVendidos || 0);
  const totalCombosPeople = Number(metrics?.combosTempoReal?.totalEntradasCombo || 0);
  const totalPaidPeople = (metrics?.vendasPorCategoria ?? []).reduce((sum, row) => {
    const categoryName = String(row.categoria || '').toLowerCase();
    const isCourtesy = /cortesia/.test(categoryName) || Number(row.total || 0) <= 0;
    if (isCourtesy) return sum;
    return sum + Number(row.ingressos || 0);
  }, 0);
  const ticketMedio = paidOrders > 0 ? salesTotal / paidOrders : 0;

  const tabClass = (tab: ActiveTab) =>
    `rounded-lg px-3 py-2 text-sm font-semibold transition ${
      activeTab === tab ? 'bg-slate-900 text-white' : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
    }`;

  const buildExportRows = () => {
    if (activeTab === 'bilheteria') {
      return bilheteriaRows.map((row) => ({
        categoria: row.categoria,
        pagantes: Number(row.quantidade || 0),
        visitantes: Number(row.ingressos || 0),
        pessoasPorPagante:
          Number(row.quantidade || 0) > 0
            ? Number((Number(row.ingressos || 0) / Number(row.quantidade || 0)).toFixed(2))
            : 0,
        totalVendido: Number(row.total || 0),
      }));
    }
    if (activeTab === 'horario') {
      return hourlyChart.map((row) => ({
        horario: row.hora,
        totalVendido: Number(row.total || 0),
      }));
    }
    return [];
  };

  const exportCurrentXlsx = async () => {
    if (!token) return;
    const rows = buildExportRows();
    if (!rows.length) return;
    const summaryRows = [
      { indicador: 'Pedidos pagos', valor: Number(paidOrders || 0) },
      { indicador: 'Pessoas pagantes', valor: Number(totalPaidPeople || 0) },
      { indicador: 'Visitantes totais', valor: Number(totalVisitors || 0) },
      { indicador: 'Total vendido', valor: Number(salesTotal || 0) },
      { indicador: 'Ticket médio', valor: Number(ticketMedio || 0) },
    ];
    await exportCustomXlsx(
      token,
      {
        reportTitle: `Relatório diário - ${activeTab}`,
        sheets: [
          { sheetName: 'Resumo executivo', data: summaryRows },
          { sheetName: 'Detalhamento', data: rows },
          ...(activeTab === 'bilheteria'
            ? [
                {
                  sheetName: 'Fisico x Online por bilhete',
                  data: ticketChannelRows.map((row) => ({
                    bilhete: row.ticketName,
                    fisico_valor: Number(row.physicalValue.toFixed(2)),
                    online_valor: Number(row.onlineValue.toFixed(2)),
                    pagantes_fisico: row.physicalPayers,
                    pagantes_online: row.onlinePayers,
                    visitantes_fisico: row.physicalVisitors,
                    visitantes_online: row.onlineVisitors,
                    total_valor: Number(row.totalValue.toFixed(2)),
                  })),
                },
              ]
            : []),
        ],
      },
      `relatorio_diario_${activeTab}_${startDate}_${endDate}.xlsx`
    );
  };

  const exportCurrentPdf = async () => {
    if (!token) return;
    const rows = buildExportRows();
    if (!rows.length) return;
    const pdfRows =
      activeTab === 'bilheteria'
        ? [
            ...rows.map((row) => ({ secao: 'Vendas por categoria', ...row })),
            ...ticketChannelRows.map((row) => ({
              secao: 'Físico x Online por bilhete',
              bilhete: row.ticketName,
              fisico_valor: Number(row.physicalValue.toFixed(2)),
              online_valor: Number(row.onlineValue.toFixed(2)),
              pagantes_fisico: row.physicalPayers,
              pagantes_online: row.onlinePayers,
              visitantes_fisico: row.physicalVisitors,
              visitantes_online: row.onlineVisitors,
              total_valor: Number(row.totalValue.toFixed(2)),
            })),
          ]
        : rows;
    await exportCustomPdf(
      token,
      {
        reportTitle: `Relatório diário - ${activeTab} | Pedidos pagos: ${paidOrders} | Pessoas pagantes: ${totalPaidPeople}`,
        startDate,
        endDate,
        data: pdfRows,
      },
      `relatorio_diario_${activeTab}_${startDate}_${endDate}.pdf`
    );
  };

  return (
    <div className="min-h-screen bg-slate-50">
      <div className="mx-auto w-full max-w-7xl space-y-5 p-4 md:p-6">
        <div className="rounded-2xl border border-slate-200 bg-gradient-to-r from-slate-50 via-white to-cyan-50 p-4 shadow-sm sm:p-5">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-cyan-700">Inteligência • Relatórios</p>
              <h1 className="mt-1 text-xl font-bold text-slate-900">Painel executivo premium</h1>
              <p className="mt-2 text-sm text-slate-600">
                Vendas, pagantes e visitantes com cálculo de combos por entradas totais.
              </p>
            </div>
            <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap">
              {(['today', '7d', '30d'] as ReportWindow[]).map((period) => (
                <button
                  key={period}
                  onClick={() => applyPreset(period)}
                  className={`w-full rounded-lg px-3 py-2 text-sm font-semibold sm:w-auto ${
                    windowPeriod === period ? 'bg-slate-900 text-white' : 'border border-slate-300 bg-white text-slate-700'
                  }`}
                >
                  {WINDOW_LABEL[period]}
                </button>
              ))}
              <button
                onClick={applyCurrentMonth}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 sm:w-auto"
              >
                Mês atual
              </button>
              <button
                onClick={() => void fetchLiveData()}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 sm:w-auto"
              >
                Atualizar
              </button>
              <button
                onClick={() => void exportCurrentXlsx()}
                className="w-full rounded-lg bg-emerald-600 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-700 sm:w-auto"
              >
                XLSX
              </button>
              <button
                onClick={() => void exportCurrentPdf()}
                className="w-full rounded-lg bg-rose-600 px-3 py-2 text-sm font-semibold text-white hover:bg-rose-700 sm:w-auto"
              >
                PDF
              </button>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-7">
          <KpiCard title="Total vendido" value={money(salesTotal)} subtitle={WINDOW_LABEL[windowPeriod]} />
          <KpiCard title="Pedidos pagos" value={String(paidOrders)} subtitle="Quantidade de pedidos com pagamento" />
          <KpiCard title="Pessoas pagantes" value={String(totalPaidPeople)} subtitle="Entradas pagas (sem cortesia)" />
          <KpiCard title="Visitantes" value={String(totalVisitors)} subtitle="Entradas totais (combos incluídos)" />
          <KpiCard title="Itens vendidos" value={String(totalItems)} subtitle="Unidades de ingresso" />
          <KpiCard title="Pessoas via combos" value={String(totalCombosPeople)} subtitle="Entradas geradas por combos" />
          <KpiCard title="Ticket médio" value={money(ticketMedio)} />
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-6">
            <div>
              <label className="text-xs font-semibold uppercase text-slate-500">Data inicial</label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="text-xs font-semibold uppercase text-slate-500">Data final</label>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="text-xs font-semibold uppercase text-slate-500">Busca textual</label>
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                placeholder="Categoria / ingresso / produto / vendedor"
              />
            </div>
            <div>
              <label className="text-xs font-semibold uppercase text-slate-500">Valor mínimo</label>
              <input
                value={minValue}
                onChange={(e) => setMinValue(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                placeholder="Ex.: 100"
              />
            </div>
            <div>
              <label className="text-xs font-semibold uppercase text-slate-500">Tipo de categoria</label>
              <select
                value={categoryType}
                onChange={(e) => setCategoryType(e.target.value as CategoryTypeFilter)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="all">Todas</option>
                <option value="combo">Somente combos/pacotes</option>
                <option value="individual">Somente individuais</option>
              </select>
            </div>
            <div>
              <label className="text-xs font-semibold uppercase text-slate-500">Ordenação</label>
              <select
                value={sortMode}
                onChange={(e) => setSortMode(e.target.value as SortMode)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="value_desc">Maior valor</option>
                <option value="value_asc">Menor valor</option>
                <option value="visitors_desc">Mais visitantes</option>
                <option value="visitors_asc">Menos visitantes</option>
                <option value="name_asc">Categoria A-Z</option>
              </select>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <button className={tabClass('bilheteria')} onClick={() => setActiveTab('bilheteria')}>
            Bilheteria
          </button>
          <button className={tabClass('horario')} onClick={() => setActiveTab('horario')}>
            Vendas por horário
          </button>
        </div>

        {loading ? <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600">Carregando dados...</div> : null}
        {error ? <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</div> : null}

        {!loading && !error && activeTab === 'bilheteria' ? (
          <div className="space-y-5">
            <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
            <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <h2 className="mb-3 text-lg font-bold text-slate-900">Vendas por categoria</h2>
              <div className="max-h-[430px] overflow-auto rounded-xl border border-slate-200">
                <table className="w-full text-sm">
                  <thead className="sticky top-0 bg-slate-50 text-slate-700">
                    <tr>
                      <th className="px-3 py-2 text-left">Categoria</th>
                      <th className="px-3 py-2 text-right">Pagantes</th>
                      <th className="px-3 py-2 text-right">Visitantes</th>
                      <th className="px-3 py-2 text-right">Pessoas / pagante</th>
                      <th className="px-3 py-2 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {bilheteriaRows.map((row) => (
                      <tr key={row.categoria} className="border-t border-slate-100">
                        <td className="px-3 py-2 text-slate-700">{row.categoria}</td>
                        <td className="px-3 py-2 text-right font-semibold text-slate-800">{row.quantidade}</td>
                        <td className="px-3 py-2 text-right font-semibold text-slate-800">{row.ingressos}</td>
                        <td className="px-3 py-2 text-right font-semibold text-indigo-700">
                          {Number(row.quantidade || 0) > 0 ? `${(Number(row.ingressos || 0) / Number(row.quantidade || 0)).toFixed(2)}x` : '-'}
                        </td>
                        <td className="px-3 py-2 text-right font-semibold text-slate-900">{money(Number(row.total || 0))}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <h2 className="mb-3 text-lg font-bold text-slate-900">Composição físico x online</h2>
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={paymentSplit} dataKey="valor" nameKey="forma" cx="50%" cy="50%" outerRadius={95}>
                      {paymentSplit.map((_, idx) => (
                        <Cell key={idx} fill={['#0ea5e9', '#22c55e'][idx % 2]} />
                      ))}
                    </Pie>
                    <Tooltip formatter={moneyTooltip} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </section>
            </div>

            <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <h2 className="mb-3 text-lg font-bold text-slate-900">Físico x Online por bilhete</h2>
              <div className="max-h-[420px] overflow-auto rounded-xl border border-slate-200">
                <table className="w-full text-sm">
                  <thead className="sticky top-0 bg-slate-50 text-slate-700">
                    <tr>
                      <th className="px-3 py-2 text-left">Bilhete</th>
                      <th className="px-3 py-2 text-right">Físico (R$)</th>
                      <th className="px-3 py-2 text-right">Online (R$)</th>
                      <th className="px-3 py-2 text-right">Pag. Físico</th>
                      <th className="px-3 py-2 text-right">Pag. Online</th>
                      <th className="px-3 py-2 text-right">Visit. Físico</th>
                      <th className="px-3 py-2 text-right">Visit. Online</th>
                      <th className="px-3 py-2 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ticketChannelRows.map((row) => (
                      <tr key={row.ticketName} className="border-t border-slate-100">
                        <td className="px-3 py-2 text-slate-700">{row.ticketName}</td>
                        <td className="px-3 py-2 text-right font-semibold text-slate-900">{money(row.physicalValue)}</td>
                        <td className="px-3 py-2 text-right font-semibold text-slate-900">{money(row.onlineValue)}</td>
                        <td className="px-3 py-2 text-right font-semibold text-slate-800">{row.physicalPayers}</td>
                        <td className="px-3 py-2 text-right font-semibold text-slate-800">{row.onlinePayers}</td>
                        <td className="px-3 py-2 text-right font-semibold text-slate-800">{row.physicalVisitors}</td>
                        <td className="px-3 py-2 text-right font-semibold text-slate-800">{row.onlineVisitors}</td>
                        <td className="px-3 py-2 text-right font-semibold text-indigo-700">{money(row.totalValue)}</td>
                      </tr>
                    ))}
                    {ticketChannelRows.length === 0 && (
                      <tr>
                        <td colSpan={8} className="px-3 py-4 text-center text-slate-500">
                          Nenhum dado disponível para o período selecionado.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        ) : null}

        {!loading && !error && activeTab === 'horario' ? (
          <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <h2 className="mb-4 text-lg font-bold text-slate-900">Curva de vendas por horário</h2>
            {windowPeriod !== 'today' ? (
              <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-700">
                Esta visão detalhada por hora usa os dados de hoje. Para ver a curva horária, selecione o filtro `Hoje`.
              </p>
            ) : (
              <div className="h-80">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={hourlyChart}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="hora" />
                    <YAxis />
                    <Tooltip formatter={moneyTooltip} />
                    <Bar dataKey="total" fill="#0f766e" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </section>
        ) : null}

      </div>
    </div>
  );
}
