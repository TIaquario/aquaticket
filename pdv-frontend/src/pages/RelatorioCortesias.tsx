import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { API_BASE_URL } from '../lib/apiBase';
import { exportCustomPdf, exportCustomXlsx } from '../lib/reportExport';
import { CenteredNotice } from '../components/CenteredNotice';

interface CortesiaItem {
  tipo: string;
  quantidade: number;
  ticketsGerados: number;
  usado: number;
}

interface Cortesia {
  id: string;
  data: string;
  items: CortesiaItem[];
  observacao: string;
  status: string;
}

interface RelatorioCortesiasData {
  total: number;
  totalIngressos: number;
  totalUsados: number;
  totalPendentes: number;
  cortesias: Cortesia[];
}

type Filtro = 'todos' | 'usados' | 'pendentes';
type CortesiaTab = 'resumo' | 'listagem' | 'exportacao';
type Notice = { type: 'success' | 'error'; text: string } | null;

const card = 'bg-white rounded-xl border border-gray-200 shadow-sm p-5 space-y-5';

export function RelatorioCortesias() {
  const { token } = useAuth();
  const [relatorio, setRelatorio] = useState<RelatorioCortesiasData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [filtro, setFiltro] = useState<Filtro>('todos');
  const [search, setSearch] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [activeTab, setActiveTab] = useState<CortesiaTab>('resumo');
  const [notice, setNotice] = useState<Notice>(null);

  const notify = (type: 'success' | 'error', text: string) => {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 4000);
  };

  useEffect(() => {
    if (token) {
      fetchRelatorio();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  const fetchRelatorio = async () => {
    if (!token) return;
    try {
      setIsLoading(true);
      const response = await fetch(`${API_BASE_URL}/relatorio/cortesias`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok) {
        throw new Error('Falha ao buscar relatório de cortesias');
      }
      const data = await response.json();
      setRelatorio(data);
      notify('success', 'Relatório de cortesias atualizado.');
    } catch (error) {
      console.error('Erro ao buscar relatório:', error);
      notify('error', 'Erro ao carregar relatório de cortesias.');
    } finally {
      setIsLoading(false);
    }
  };

  const applyDatePreset = (mode: 'today' | 'last7' | 'last30' | 'month') => {
    const now = new Date();
    const toInput = (d: Date) => d.toISOString().slice(0, 10);
    if (mode === 'today') {
      const day = toInput(now);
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

  const cortesiasFiltradas = useMemo(
    () =>
      relatorio?.cortesias.filter((c) => {
        const totalUsados = c.items.reduce((sum, i) => sum + i.usado, 0);
        const totalIngressos = c.items.reduce((sum, i) => sum + i.ticketsGerados, 0);
        const text = `${c.id} ${c.observacao || ''} ${c.items.map((i) => i.tipo).join(' ')}`.toLowerCase();
        const matchesSearch = !search.trim() || text.includes(search.trim().toLowerCase());

        const dataISO = new Date(c.data).toISOString().slice(0, 10);
        const matchesStart = !startDate || dataISO >= startDate;
        const matchesEnd = !endDate || dataISO <= endDate;

        if (filtro === 'usados') return totalUsados === totalIngressos && matchesSearch && matchesStart && matchesEnd;
        if (filtro === 'pendentes') return totalUsados < totalIngressos && matchesSearch && matchesStart && matchesEnd;
        return matchesSearch && matchesStart && matchesEnd;
      }) || [],
    [relatorio, filtro, search, startDate, endDate]
  );

  const resumo = useMemo(() => {
    const total = relatorio?.total || 0;
    const ingressos = relatorio?.totalIngressos || 0;
    const usados = relatorio?.totalUsados || 0;
    const pendentes = relatorio?.totalPendentes || 0;
    const taxaUso = ingressos > 0 ? (usados / ingressos) * 100 : 0;
    return { total, ingressos, usados, pendentes, taxaUso };
  }, [relatorio]);

  const activeFilterChips = useMemo(() => {
    const chips: string[] = [];
    if (search.trim()) chips.push(`Busca: "${search.trim()}"`);
    if (startDate || endDate) chips.push(`Período: ${startDate || '...'} até ${endDate || '...'}`);
    if (filtro === 'pendentes') chips.push('Status: Pendentes');
    if (filtro === 'usados') chips.push('Status: Usados');
    if (filtro === 'todos') chips.push('Status: Todos');
    return chips;
  }, [search, startDate, endDate, filtro]);

  const buildExportRows = () =>
    cortesiasFiltradas.map((cortesia) => {
      const totalUsados = cortesia.items.reduce((sum, i) => sum + i.usado, 0);
      const totalIngressos = cortesia.items.reduce((sum, i) => sum + i.ticketsGerados, 0);
      const pendentes = totalIngressos - totalUsados;
      const status = totalUsados === totalIngressos ? 'USADO' : totalUsados > 0 ? 'PARCIAL' : 'PENDENTE';
      const tipos = cortesia.items.map((item) => item.tipo).join(' | ');

      return {
        data: new Date(cortesia.data).toLocaleString('pt-BR'),
        pedido: cortesia.id,
        tipos,
        quantidadeTotal: totalIngressos,
        usadosTotal: totalUsados,
        pendentesTotal: pendentes,
        status,
        observacao: (cortesia.observacao || '').replace(/[\r\n]+/g, ' '),
      };
    });

  const exportXlsx = async () => {
    if (!cortesiasFiltradas.length) {
      notify('error', 'Não há dados para exportar XLSX.');
      return;
    }
    if (!token) return;

    try {
      const rows = buildExportRows();
      await exportCustomXlsx(
        token,
        {
          reportTitle: 'Relatório de Cortesias',
          data: rows,
        },
        `relatorio_cortesias_${new Date().toISOString().slice(0, 10)}.xlsx`
      );

      notify('success', 'XLSX de cortesias exportado.');
    } catch (error) {
      console.error('Erro ao exportar XLSX de cortesias:', error);
      notify('error', 'Falha ao exportar XLSX de cortesias.');
    }
  };

  const exportPdf = async () => {
    if (!cortesiasFiltradas.length) {
      notify('error', 'Não há dados para exportar PDF.');
      return;
    }
    if (!token) return;

    try {
      const rows = buildExportRows();
      await exportCustomPdf(
        token,
        {
          reportTitle: 'Relatório de Cortesias',
          startDate: startDate || undefined,
          endDate: endDate || undefined,
          data: rows,
        },
        `relatorio_cortesias_${new Date().toISOString().slice(0, 10)}.pdf`
      );
      notify('success', 'PDF de cortesias exportado.');
    } catch (error) {
      console.error('Erro ao exportar PDF de cortesias:', error);
      notify('error', 'Falha ao exportar PDF de cortesias.');
    }
  };

  if (isLoading) return <div className="p-6 text-slate-600">Carregando relatório de cortesias...</div>;

  return (
    <div className="min-h-screen bg-slate-50 p-4 md:p-6 space-y-4">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Relatório de Cortesias</h1>
        <p className="text-sm text-slate-600 mt-1">Painel modular de monitoramento de ingressos gratuitos.</p>
      </div>

      <CenteredNotice notice={notice} />

      <section className={card}>
        <div className="flex flex-wrap gap-2">
          {[
            { id: 'resumo', label: 'Resumo' },
            { id: 'listagem', label: `Listagem (${cortesiasFiltradas.length})` },
            { id: 'exportacao', label: 'Exportação' },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as CortesiaTab)}
              className={`px-4 py-2 rounded-lg text-sm font-semibold border ${
                activeTab === tab.id
                  ? 'bg-slate-800 text-white border-slate-800'
                  : 'bg-white text-slate-700 border-gray-300 hover:bg-gray-50'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </section>

      <section className={card}>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-5">
          <div className="xl:col-span-2">
            <label className="block text-sm font-medium text-gray-700 mb-1">Busca</label>
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 outline-none"
              placeholder="Pedido, observação ou tipo de cortesia"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Data início</label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 outline-none"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Data fim</label>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 outline-none"
            />
          </div>
          <div className="flex items-end">
            <button
              onClick={fetchRelatorio}
              className="w-full bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700 text-sm font-semibold"
            >
              Atualizar dados
            </button>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2 md:flex md:flex-wrap md:items-center">
          <button
            onClick={() => applyDatePreset('today')}
            className="w-full px-3 py-1 rounded-md border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 md:w-auto"
          >
            Hoje
          </button>
          <button
            onClick={() => applyDatePreset('last7')}
            className="w-full px-3 py-1 rounded-md border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 md:w-auto"
          >
            Últimos 7 dias
          </button>
          <button
            onClick={() => applyDatePreset('last30')}
            className="w-full px-3 py-1 rounded-md border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 md:w-auto"
          >
            Últimos 30 dias
          </button>
          <button
            onClick={() => applyDatePreset('month')}
            className="w-full px-3 py-1 rounded-md border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 md:w-auto"
          >
            Mês atual
          </button>
          <button
            onClick={() => setFiltro('todos')}
            className={`w-full px-4 py-2 rounded-lg text-sm font-semibold md:w-auto ${
              filtro === 'todos' ? 'bg-slate-700 text-white' : 'bg-slate-200 text-slate-700'
            }`}
          >
            Todos
          </button>
          <button
            onClick={() => setFiltro('pendentes')}
            className={`w-full px-4 py-2 rounded-lg text-sm font-semibold md:w-auto ${
              filtro === 'pendentes' ? 'bg-orange-600 text-white' : 'bg-slate-200 text-slate-700'
            }`}
          >
            Pendentes
          </button>
          <button
            onClick={() => setFiltro('usados')}
            className={`w-full px-4 py-2 rounded-lg text-sm font-semibold md:w-auto ${
              filtro === 'usados' ? 'bg-emerald-600 text-white' : 'bg-slate-200 text-slate-700'
            }`}
          >
            Usados
          </button>
          <button
            onClick={() => {
              setSearch('');
              setStartDate('');
              setEndDate('');
              setFiltro('todos');
            }}
            className="w-full px-3 py-1 rounded-md border border-rose-300 text-xs font-semibold text-rose-700 hover:bg-rose-50 md:w-auto"
          >
            Limpar filtros
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Filtros ativos:</span>
          {activeFilterChips.map((chip) => (
            <span key={chip} className="inline-flex rounded-full border border-cyan-200 bg-cyan-50 px-3 py-1 text-xs font-semibold text-cyan-800">
              {chip}
            </span>
          ))}
        </div>
      </section>

      {activeTab === 'resumo' && (
        <section className={card}>
          <h2 className="text-lg font-semibold text-slate-900">Resumo Executivo</h2>
          <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
            <div className="rounded-lg border border-purple-200 bg-purple-50 p-3">
              <p className="text-purple-700 text-sm">Total de lotes</p>
              <p className="font-bold text-purple-800 text-2xl">{resumo.total}</p>
            </div>
            <div className="rounded-lg border border-blue-200 bg-blue-50 p-3">
              <p className="text-blue-700 text-sm">Total de ingressos</p>
              <p className="font-bold text-blue-800 text-2xl">{resumo.ingressos}</p>
            </div>
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3">
              <p className="text-emerald-700 text-sm">Já usados</p>
              <p className="font-bold text-emerald-800 text-2xl">{resumo.usados}</p>
            </div>
            <div className="rounded-lg border border-orange-200 bg-orange-50 p-3">
              <p className="text-orange-700 text-sm">Pendentes</p>
              <p className="font-bold text-orange-800 text-2xl">{resumo.pendentes}</p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <p className="text-slate-700 text-sm">Taxa de uso</p>
              <p className="font-bold text-slate-800 text-2xl">{resumo.taxaUso.toFixed(2)}%</p>
            </div>
          </div>
        </section>
      )}

      {activeTab === 'listagem' && (
        <section className={card}>
          <h2 className="text-lg font-semibold text-slate-900">Histórico de Cortesias</h2>

          {cortesiasFiltradas.length === 0 ? (
            <div className="text-center py-10 text-slate-500">Nenhuma cortesia encontrada para este filtro.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full text-sm border border-slate-200 rounded-lg overflow-hidden">
                <thead className="bg-slate-100">
                  <tr>
                    <th className="px-4 py-3 text-left font-semibold">Data</th>
                    <th className="px-4 py-3 text-left font-semibold">Pedido</th>
                    <th className="px-4 py-3 text-left font-semibold">Tipo</th>
                    <th className="px-4 py-3 text-center font-semibold">Quantidade</th>
                    <th className="px-4 py-3 text-center font-semibold">Usados</th>
                    <th className="px-4 py-3 text-left font-semibold">Observação</th>
                    <th className="px-4 py-3 text-center font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {cortesiasFiltradas.map((cortesia) => {
                    const totalUsados = cortesia.items.reduce((sum, i) => sum + i.usado, 0);
                    const totalIngressos = cortesia.items.reduce((sum, i) => sum + i.ticketsGerados, 0);
                    const statusCor = totalUsados === totalIngressos ? 'text-green-600' : 'text-orange-600';

                    return (
                      <tr key={cortesia.id} className="hover:bg-slate-50">
                        <td className="px-4 py-3">
                          {new Date(cortesia.data).toLocaleDateString('pt-BR')}
                          <div className="text-xs text-slate-500">{new Date(cortesia.data).toLocaleTimeString('pt-BR')}</div>
                        </td>
                        <td className="px-4 py-3 font-mono text-xs">{cortesia.id.slice(0, 8)}...</td>
                        <td className="px-4 py-3">
                          {cortesia.items.map((item, idx) => (
                            <div key={idx} className="text-sm">{item.tipo}</div>
                          ))}
                        </td>
                        <td className="px-4 py-3 text-center font-semibold">{totalIngressos}</td>
                        <td className="px-4 py-3 text-center">
                          <span className={`font-semibold ${statusCor}`}>{totalUsados}/{totalIngressos}</span>
                        </td>
                        <td className="px-4 py-3 text-slate-600 max-w-xs truncate">{cortesia.observacao}</td>
                        <td className="px-4 py-3 text-center">
                          {totalUsados === totalIngressos ? (
                            <span className="bg-green-100 text-green-800 px-2 py-1 rounded text-xs font-semibold">Usado</span>
                          ) : totalUsados > 0 ? (
                            <span className="bg-yellow-100 text-yellow-800 px-2 py-1 rounded text-xs font-semibold">Parcial</span>
                          ) : (
                            <span className="bg-orange-100 text-orange-800 px-2 py-1 rounded text-xs font-semibold">Pendente</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {activeTab === 'exportacao' && (
        <section className={card}>
          <h2 className="text-lg font-semibold text-slate-900">Exportação</h2>
          <p className="text-sm text-slate-600">
            Exporte a listagem atual de cortesias com o filtro aplicado para auditoria operacional.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={exportXlsx}
              className="bg-emerald-600 text-white px-4 py-2 rounded-lg hover:bg-emerald-700 text-sm font-semibold"
            >
              Exportar XLSX
            </button>
            <button
              onClick={exportPdf}
              className="bg-rose-600 text-white px-4 py-2 rounded-lg hover:bg-rose-700 text-sm font-semibold"
            >
              Exportar PDF
            </button>
          </div>
        </section>
      )}
    </div>
  );
}



