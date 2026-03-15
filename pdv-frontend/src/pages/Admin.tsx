import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts';
import { useAuth } from '../contexts/AuthContext';
import { QueuesMonitor } from '../components/QueuesMonitor';
import { apiUrl } from '../lib/apiBase';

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
  combosTempoReal?: {
    totalCombosVendidos: number;
    totalEntradasCombo: number;
    totalEntradasConsumidas: number;
    totalEntradasPendentes: number;
    taxaConsumoPct: number;
    porProduto: Array<{
      ticketId: string;
      ticketNome: string;
      combosVendidos: number;
      entradasTotais: number;
      entradasConsumidas: number;
      entradasPendentes: number;
      taxaConsumoPct: number;
    }>;
  };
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

interface OperadorRankingRow {
  nome: string;
  email: string;
  role: string;
  quantidadeVendas: number;
  totalVendido: number;
  quantidadeIngressos: number;
}

type RankingWindow = 'today' | '7d' | '30d';
type ComboWindow = 'today' | '7d' | '30d';

type ComboTempoRealMetrics = {
  totalCombosVendidos: number;
  totalEntradasCombo: number;
  totalEntradasConsumidas: number;
  totalEntradasPendentes: number;
  taxaConsumoPct: number;
  porProduto: Array<{
    ticketId: string;
    ticketNome: string;
    combosVendidos: number;
    entradasTotais: number;
    entradasConsumidas: number;
    entradasPendentes: number;
    taxaConsumoPct: number;
  }>;
};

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

const toDateOnly = (date: Date) => date.toISOString().slice(0, 10);

const addDays = (date: Date, diffDays: number) => {
  const next = new Date(date);
  next.setDate(next.getDate() + diffDays);
  return next;
};

export function Admin() {
  const { token } = useAuth();
  const [metrics, setMetrics] = useState<DashboardMetrics | null>(null);
  const [fiscalStatus, setFiscalStatus] = useState<FiscalStatus | null>(null);
  const [pdvAuditSummary, setPdvAuditSummary] = useState<PdvAuditSummary | null>(null);
  const [pdvAuditWarning, setPdvAuditWarning] = useState('');
  const [lastUpdatedAt, setLastUpdatedAt] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isToggling, setIsToggling] = useState(false);
  const [capacidadeInput, setCapacidadeInput] = useState('');
  const [metasCategoria, setMetasCategoria] = useState<Record<string, number>>({});
  const [operatorWindow, setOperatorWindow] = useState<RankingWindow>('today');
  const [operatorRanking, setOperatorRanking] = useState<OperadorRankingRow[]>([]);
  const [operatorRankingPrev, setOperatorRankingPrev] = useState<OperadorRankingRow[]>([]);
  const [comboWindow, setComboWindow] = useState<ComboWindow>('today');
  const [comboMetrics, setComboMetrics] = useState<ComboTempoRealMetrics>({
    totalCombosVendidos: 0,
    totalEntradasCombo: 0,
    totalEntradasConsumidas: 0,
    totalEntradasPendentes: 0,
    taxaConsumoPct: 0,
    porProduto: [],
  });

  const fetchData = useCallback(async () => {
    if (!token) return;
    try {
      const now = new Date();
      const today = toDateOnly(now);
      const getRangeByWindow = (windowMode: RankingWindow): {
        currentStart: string;
        currentEnd: string;
        previousStart: string;
        previousEnd: string;
      } => {
        if (windowMode === 'today') {
          return {
            currentStart: today,
            currentEnd: today,
            previousStart: toDateOnly(addDays(now, -1)),
            previousEnd: toDateOnly(addDays(now, -1)),
          };
        }
        if (windowMode === '7d') {
          return {
            currentStart: toDateOnly(addDays(now, -6)),
            currentEnd: today,
            previousStart: toDateOnly(addDays(now, -13)),
            previousEnd: toDateOnly(addDays(now, -7)),
          };
        }
        return {
          currentStart: toDateOnly(addDays(now, -29)),
          currentEnd: today,
          previousStart: toDateOnly(addDays(now, -59)),
          previousEnd: toDateOnly(addDays(now, -30)),
        };
      };

      const range = getRangeByWindow(operatorWindow);

      const [metricsRes, fiscalRes, operatorRes, operatorPrevRes, comboRes] = await Promise.all([
        fetch('http://localhost:3000/dashboard/metrics', {
          headers: { Authorization: `Bearer ${token}` },
        }),
        fetch('http://localhost:3000/fiscal/status', {
          headers: { Authorization: `Bearer ${token}` },
        }),
        fetch(`http://localhost:3000/relatorios/vendas-operador?startDate=${range.currentStart}&endDate=${range.currentEnd}`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
        fetch(`http://localhost:3000/relatorios/vendas-operador?startDate=${range.previousStart}&endDate=${range.previousEnd}`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
        fetch(apiUrl(`/dashboard/combos-metrics?period=${comboWindow}`), {
          headers: { Authorization: `Bearer ${token}` },
        }),
      ]);

      if (!metricsRes.ok) throw new Error(`Erro ao buscar metricas: ${metricsRes.status}`);
      if (!fiscalRes.ok) throw new Error(`Erro ao buscar status fiscal: ${fiscalRes.status}`);

      const metricsData = await metricsRes.json();
      const fiscalData = await fiscalRes.json();
      const operatorData = operatorRes.ok ? await operatorRes.json() : [];
      const operatorPrevData = operatorPrevRes.ok ? await operatorPrevRes.json() : [];
      const comboData = comboRes.ok ? await comboRes.json() : null;

      setMetrics(metricsData);
      setFiscalStatus(fiscalData);
      setOperatorRanking(Array.isArray(operatorData) ? operatorData : []);
      setOperatorRankingPrev(Array.isArray(operatorPrevData) ? operatorPrevData : []);
      if (comboData) {
        setComboMetrics({
          totalCombosVendidos: Number(comboData.totalCombosVendidos || 0),
          totalEntradasCombo: Number(comboData.totalEntradasCombo || 0),
          totalEntradasConsumidas: Number(comboData.totalEntradasConsumidas || 0),
          totalEntradasPendentes: Number(comboData.totalEntradasPendentes || 0),
          taxaConsumoPct: Number(comboData.taxaConsumoPct || 0),
          porProduto: Array.isArray(comboData.porProduto) ? comboData.porProduto : [],
        });
      }
      setLastUpdatedAt(new Date().toISOString());
      setPdvAuditWarning('');
      if (metricsData?.capacidadeMaxima) {
        setCapacidadeInput(metricsData.capacidadeMaxima.toString());
      }

      try {
        const pdvSummaryRes = await fetch(apiUrl('/pdv/auditoria/resumo'), {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (pdvSummaryRes.ok) {
          const summary = await pdvSummaryRes.json();
          setPdvAuditSummary(summary);
        } else {
          throw new Error(`status ${pdvSummaryRes.status}`);
        }
      } catch {
        setPdvAuditWarning('Resumo PDV indisponivel; usando fallback de eventos do sistema.');
        const startDate = new Date();
        startDate.setHours(0, 0, 0, 0);
        const endDate = new Date();
        endDate.setHours(23, 59, 59, 999);
        const fallbackRes = await fetch(
          apiUrl(`/system/audit/logs?startDate=${encodeURIComponent(startDate.toISOString())}&endDate=${encodeURIComponent(endDate.toISOString())}&limit=300`),
          {
            headers: { Authorization: `Bearer ${token}` },
          }
        );
        if (fallbackRes.ok) {
          const fallbackData = await fallbackRes.json();
          const logs = (fallbackData?.logs || []) as AuditLogFallback[];
          setPdvAuditSummary(buildPdvSummaryFallback(logs));
        } else {
          setPdvAuditSummary({
            totals: { total: 0, success: 0, failure: 0 },
            byAction: [],
          });
        }
      }
    } catch (error) {
      console.error('Erro ao buscar dados do dashboard:', error);
    } finally {
      setIsLoading(false);
    }
  }, [token, operatorWindow, comboWindow]);

  useEffect(() => {
    if (!token) return;
    fetchData();
    const interval = setInterval(fetchData, 10000);
    return () => clearInterval(interval);
  }, [token, fetchData]);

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
      alert('Capacidade inválida');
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
  const ticketMedio = metrics.vendasHoje.quantidade > 0 ? metrics.vendasHoje.total / metrics.vendasHoje.quantidade : 0;
  const taxaOnline = metrics.vendasHoje.total > 0 ? (metrics.vendasOnline.total / metrics.vendasHoje.total) * 100 : 0;
  const picoVendasHora = (() => {
    const rows = metrics.vendasPorHora || [];
    if (!rows.length) return null;
    return [...rows].sort((a, b) => b.quantidade - a.quantidade)[0] || null;
  })();
  const combosTempoReal = comboMetrics;
  const comboWindowLabel =
    comboWindow === 'today' ? 'Hoje' : comboWindow === '7d' ? 'Últimos 7 dias' : 'Últimos 30 dias';
  const getAtingimentoTone = (atingimento: number) => {
    if (atingimento >= 100) return 'text-emerald-700';
    if (atingimento >= 80) return 'text-amber-700';
    return 'text-rose-700';
  };

  const getAtingimentoBadge = (atingimento: number) => {
    if (atingimento >= 100) return { label: 'VERDE', cls: 'bg-emerald-100 text-emerald-700' };
    if (atingimento >= 80) return { label: 'AMARELO', cls: 'bg-amber-100 text-amber-700' };
    return { label: 'VERMELHO', cls: 'bg-rose-100 text-rose-700' };
  };

  const metasResumo = (() => {
    const rows = metrics.vendasPorCategoria || [];
    let verde = 0;
    let amarelo = 0;
    let vermelho = 0;
    for (const row of rows) {
      const meta = Number(metasCategoria[row.categoria] || 0);
      if (meta <= 0) continue;
      const atingimento = (Number(row.total || 0) / meta) * 100;
      if (atingimento >= 100) verde += 1;
      else if (atingimento >= 80) amarelo += 1;
      else vermelho += 1;
    }
    return { verde, amarelo, vermelho };
  })();

  const operatorWindowLabel =
    operatorWindow === 'today' ? 'Hoje' : operatorWindow === '7d' ? 'Últimos 7 dias' : 'Últimos 30 dias';
  const operatorWindowShortLabel =
    operatorWindow === 'today' ? 'ontem' : operatorWindow === '7d' ? '7 dias anteriores' : '30 dias anteriores';
  const operatorPreviousByEmail = new Map(operatorRankingPrev.map((row) => [row.email, row]));
  const renderDelta = (value: number, money = false) => {
    if (value === 0) return <span className="text-slate-500">{money ? 'R$ 0.00' : '0'}</span>;
    const positive = value > 0;
    const cls = positive ? 'text-emerald-700' : 'text-rose-700';
    const prefix = positive ? '+' : '';
    return <span className={`font-semibold ${cls}`}>{prefix}{money ? `R$ ${value.toFixed(2)}` : value}</span>;
  };

  const exportOperatorRankingXlsx = async () => {
    if (!token) return;
    if (!operatorRanking.length) {
      alert('Não há dados de operadores para exportar neste período.');
      return;
    }

    const rows = operatorRanking.map((row, index) => {
      const previous = operatorPreviousByEmail.get(row.email);
      const deltaVendas = row.quantidadeVendas - (previous?.quantidadeVendas || 0);
      const deltaTotal = row.totalVendido - (previous?.totalVendido || 0);
      return {
        posicao: index + 1,
        periodo: operatorWindowLabel,
        operador: row.nome,
        email: row.email,
        perfil: row.role,
        vendas_periodo: row.quantidadeVendas,
        ingressos_periodo: row.quantidadeIngressos,
        total_periodo: Number(row.totalVendido.toFixed(2)),
        vendas_periodo_anterior: previous?.quantidadeVendas || 0,
        total_periodo_anterior: Number((previous?.totalVendido || 0).toFixed(2)),
        delta_vendas: deltaVendas,
        delta_total: Number(deltaTotal.toFixed(2)),
      };
    });

    const totalVendas = operatorRanking.reduce((acc, row) => acc + row.quantidadeVendas, 0);
    const totalIngressos = operatorRanking.reduce((acc, row) => acc + row.quantidadeIngressos, 0);
    const totalFaturamento = operatorRanking.reduce((acc, row) => acc + row.totalVendido, 0);
    const totalFaturamentoPrev = operatorRanking.reduce((acc, row) => {
      const previous = operatorPreviousByEmail.get(row.email);
      return acc + (previous?.totalVendido || 0);
    }, 0);
    const ticketMedioOperador = totalVendas > 0 ? totalFaturamento / totalVendas : 0;
    const maiorAlta = rows.reduce((best, row) => (row.delta_total > best.delta_total ? row : best), rows[0]);
    const maiorQueda = rows.reduce((best, row) => (row.delta_total < best.delta_total ? row : best), rows[0]);
    const top3Rows = rows
      .slice()
      .sort((a, b) => b.total_periodo - a.total_periodo)
      .slice(0, 3);
    const top3ByVendasRows = rows
      .slice()
      .sort((a, b) => b.vendas_periodo - a.vendas_periodo)
      .slice(0, 3);

    const resumoRows: Array<Record<string, string | number>> = [];
    let ordem = 1;
    const addResumoRow = (row: Record<string, string | number>) => {
      resumoRows.push({ ordem, ...row });
      ordem += 1;
    };
    const addBlankLine = () => addResumoRow({ secao: '', indicador: '', valor: '' });

    addResumoRow({ secao: 'Periodo', indicador: 'Selecionado', valor: operatorWindowLabel });
    addResumoRow({ secao: 'Periodo', indicador: 'Comparacao', valor: operatorWindowShortLabel });
    addBlankLine();

    addResumoRow({ secao: 'Totais', indicador: 'Operadores no ranking', valor: operatorRanking.length });
    addResumoRow({ secao: 'Totais', indicador: 'Vendas', valor: totalVendas });
    addResumoRow({ secao: 'Totais', indicador: 'Ingressos', valor: totalIngressos });
    addResumoRow({ secao: 'Totais', indicador: 'Faturamento periodo', valor: Number(totalFaturamento.toFixed(2)) });
    addResumoRow({ secao: 'Totais', indicador: 'Faturamento periodo anterior', valor: Number(totalFaturamentoPrev.toFixed(2)) });
    addResumoRow({ secao: 'Totais', indicador: 'Delta faturamento', valor: Number((totalFaturamento - totalFaturamentoPrev).toFixed(2)) });
    addResumoRow({ secao: 'Totais', indicador: 'Ticket medio por venda', valor: Number(ticketMedioOperador.toFixed(2)) });
    addBlankLine();

    addResumoRow({ secao: 'Destaques', indicador: 'Maior alta', valor: `${maiorAlta.operador} (${Number(maiorAlta.delta_total).toFixed(2)})` });
    addResumoRow({ secao: 'Destaques', indicador: 'Maior queda', valor: `${maiorQueda.operador} (${Number(maiorQueda.delta_total).toFixed(2)})` });
    addBlankLine();

    top3Rows.forEach((row, index) => {
      addResumoRow({
        secao: 'Top 3 Operadores',
        indicador: `#${index + 1} ${row.operador}`,
        valor: Number(row.total_periodo.toFixed(2)),
        vendas: row.vendas_periodo,
        delta_total: Number(row.delta_total.toFixed(2)),
      });
    });
    addBlankLine();

    top3ByVendasRows.forEach((row, index) => {
      addResumoRow({
        secao: 'Top 3 por Vendas',
        indicador: `#${index + 1} ${row.operador}`,
        valor: row.vendas_periodo,
        faturamento: Number(row.total_periodo.toFixed(2)),
        delta_total: Number(row.delta_total.toFixed(2)),
      });
    });

    const resumoExportRows = resumoRows
      .slice()
      .sort((a, b) => Number(a.ordem || 0) - Number(b.ordem || 0))
      .map((row) => {
        const cleanRow = { ...row };
        delete cleanRow.ordem;
        return cleanRow;
      });

    const payload = {
      filename: `ranking_operadores_${operatorWindow}_${new Date().toISOString().slice(0, 10)}.xlsx`,
      sheets: [
        { sheetName: 'RankingOperadores', data: rows },
        { sheetName: 'ResumoExecutivo', data: resumoExportRows },
      ],
    };

    try {
      const response = await fetch('http://localhost:3000/relatorios/catalogo/xlsx-custom', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });
      if (!response.ok) {
        throw new Error('Falha ao exportar XLSX do ranking de operadores.');
      }
      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = payload.filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch (error) {
      console.error('Erro ao exportar XLSX de ranking de operadores:', error);
      alert('Falha ao exportar XLSX do ranking de operadores.');
    }
  };

  const exportCombosTempoRealXlsx = async () => {
    if (!token) return;
    if (!combosTempoReal.porProduto.length) {
      alert('Não há combos vendidos no período selecionado para exportar.');
      return;
    }

    const rows = combosTempoReal.porProduto.map((row) => ({
      combo: row.ticketNome,
      combos_vendidos: row.combosVendidos,
      entradas_totais: row.entradasTotais,
      entradas_consumidas: row.entradasConsumidas,
      entradas_pendentes: row.entradasPendentes,
      taxa_consumo_pct: Number(row.taxaConsumoPct.toFixed(2)),
    }));

    const resumoRows = [
      { indicador: 'Data', valor: new Date().toLocaleDateString('pt-BR') },
      { indicador: 'Combos vendidos', valor: combosTempoReal.totalCombosVendidos },
      { indicador: 'Entradas de combo', valor: combosTempoReal.totalEntradasCombo },
      { indicador: 'Entradas consumidas', valor: combosTempoReal.totalEntradasConsumidas },
      { indicador: 'Entradas pendentes', valor: combosTempoReal.totalEntradasPendentes },
      { indicador: 'Taxa de consumo (%)', valor: Number(combosTempoReal.taxaConsumoPct.toFixed(2)) },
    ];

    const payload = {
      filename: `combos_tempo_real_${comboWindow}_${new Date().toISOString().slice(0, 10)}.xlsx`,
      sheets: [
        { sheetName: 'CombosTempoReal', data: rows },
        { sheetName: 'Resumo', data: resumoRows },
      ],
    };

    try {
      const response = await fetch('http://localhost:3000/relatorios/catalogo/xlsx-custom', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });
      if (!response.ok) {
        throw new Error('Falha ao exportar XLSX de combos.');
      }
      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = payload.filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch (error) {
      console.error('Erro ao exportar XLSX de combos:', error);
      alert('Falha ao exportar XLSX de combos.');
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 p-4 md:p-6 space-y-4">
      <header className={card}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Dashboard Executivo</h1>
            <p className="text-sm text-slate-600">Visão consolidada do sistema com controles operacionais e fiscais.</p>
            <p className="mt-1 text-xs text-slate-500">
              Atualizado: {lastUpdatedAt ? new Date(lastUpdatedAt).toLocaleString('pt-BR') : 'aguardando'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void fetchData()}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Atualizar agora
          </button>
        </div>
      </header>

      <main className="space-y-4">
        <section className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-5">
          <article className={card}>
            <p className="text-xs uppercase text-slate-500">Receita hoje</p>
            <p className="mt-1 text-2xl font-extrabold text-emerald-700">R$ {metrics.vendasHoje.total.toFixed(2)}</p>
            <p className="mt-1 text-xs text-slate-500">{metrics.vendasHoje.quantidade} pedidos pagos</p>
          </article>
          <article className={card}>
            <p className="text-xs uppercase text-slate-500">Ticket medio</p>
            <p className="mt-1 text-2xl font-extrabold text-slate-900">R$ {ticketMedio.toFixed(2)}</p>
            <p className="mt-1 text-xs text-slate-500">Baseado nas vendas de hoje</p>
          </article>
          <article className={card}>
            <p className="text-xs uppercase text-slate-500">Canal online</p>
            <p className="mt-1 text-2xl font-extrabold text-blue-700">{taxaOnline.toFixed(1)}%</p>
            <p className="mt-1 text-xs text-slate-500">R$ {metrics.vendasOnline.total.toFixed(2)}</p>
          </article>
          <article className={card}>
            <p className="text-xs uppercase text-slate-500">Canal fisico</p>
            <p className="mt-1 text-2xl font-extrabold text-violet-700">{(100 - taxaOnline).toFixed(1)}%</p>
            <p className="mt-1 text-xs text-slate-500">R$ {metrics.vendasFisica.total.toFixed(2)}</p>
          </article>
          <article className={card}>
            <p className="text-xs uppercase text-slate-500">Pico de vendas/hora</p>
            <p className="mt-1 text-2xl font-extrabold text-slate-900">
              {picoVendasHora ? `${String(picoVendasHora.hora).padStart(2, '0')}h` : '--'}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {picoVendasHora ? `${picoVendasHora.quantidade} pedidos` : 'Sem dados hoje'}
            </p>
          </article>
        </section>

        <section className={card}>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-semibold text-slate-900">Combos em tempo real ({comboWindowLabel.toLowerCase()})</h2>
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
              <button
                type="button"
                onClick={exportCombosTempoRealXlsx}
                className="rounded bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
              >
                Exportar XLSX
              </button>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
            <div className="rounded-lg border border-indigo-200 bg-indigo-50 p-3">
              <p className="text-xs text-indigo-700">Combos vendidos</p>
              <p className="text-2xl font-bold text-indigo-700">{combosTempoReal.totalCombosVendidos}</p>
            </div>
            <div className="rounded-lg border border-cyan-200 bg-cyan-50 p-3">
              <p className="text-xs text-cyan-700">Entradas de combo</p>
              <p className="text-2xl font-bold text-cyan-700">{combosTempoReal.totalEntradasCombo}</p>
            </div>
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3">
              <p className="text-xs text-emerald-700">Entradas consumidas</p>
              <p className="text-2xl font-bold text-emerald-700">{combosTempoReal.totalEntradasConsumidas}</p>
            </div>
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3">
              <p className="text-xs text-amber-700">Entradas pendentes</p>
              <p className="text-2xl font-bold text-amber-700">{combosTempoReal.totalEntradasPendentes}</p>
            </div>
          </div>

          <div className="mt-4 overflow-auto rounded-lg border border-slate-200">
            <table className="min-w-full text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-3 py-2 text-left">Combo</th>
                  <th className="px-3 py-2 text-right">Vendidos</th>
                  <th className="px-3 py-2 text-right">Entradas</th>
                  <th className="px-3 py-2 text-right">Consumidas</th>
                  <th className="px-3 py-2 text-right">Pendentes</th>
                  <th className="px-3 py-2 text-right">Consumo</th>
                </tr>
              </thead>
              <tbody>
                {combosTempoReal.porProduto.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-3 py-5 text-center text-slate-500">
                      Nenhum combo vendido hoje.
                    </td>
                  </tr>
                ) : (
                  combosTempoReal.porProduto.map((row) => (
                    <tr key={row.ticketId} className="border-t border-slate-100">
                      <td className="px-3 py-2 font-medium text-slate-800">{row.ticketNome}</td>
                      <td className="px-3 py-2 text-right text-slate-700">{row.combosVendidos}</td>
                      <td className="px-3 py-2 text-right text-slate-700">{row.entradasTotais}</td>
                      <td className="px-3 py-2 text-right text-emerald-700">{row.entradasConsumidas}</td>
                      <td className="px-3 py-2 text-right text-amber-700">{row.entradasPendentes}</td>
                      <td className="px-3 py-2 text-right font-semibold text-slate-800">{row.taxaConsumoPct.toFixed(1)}%</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>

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
                Foram detectadas falhas operacionais críticas. Priorize caixa e cancelamentos.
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
                Sem falhas operacionais críticas registradas hoje no PDV.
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
              <p className="text-xs text-violet-700">Falhas de reimpressão</p>
              <p className="text-2xl font-bold text-violet-700">{falhasReimpressao}</p>
            </div>
          </div>
        </section>

        <QueuesMonitor />

        <section className={card}>
          <h2 className="text-lg font-semibold text-slate-900 mb-3">Acessos rápidos</h2>
          <div className="flex flex-wrap gap-2">
            <Link to="/users" className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700">
              Usuários
            </Link>
            <Link to="/cortesia" className="rounded-lg bg-violet-600 px-4 py-2 text-sm font-semibold text-white hover:bg-violet-700">
              Cortesias
            </Link>
            <Link to="/relatorio/cortesias" className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700">
              Relatório Cortesias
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
            <p className="text-sm font-semibold">Ocupação do Aquário</p>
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
              <p className="text-xs font-semibold uppercase tracking-wide text-violet-700">Física</p>
              <p className="mt-1 text-2xl font-extrabold text-violet-700">R$ {metrics.vendasFisica.total.toFixed(2)}</p>
              <p className="text-sm text-violet-700">{metrics.vendasFisica.quantidade} vendas</p>
            </div>
          </div>
        </section>
        <section className={card}>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-semibold text-slate-900">Ranking de operadores ({operatorWindowLabel.toLowerCase()})</h2>
            <div className="flex items-center gap-2">
              <div className="inline-flex overflow-hidden rounded-lg border border-slate-300 bg-white text-sm">
                <button
                  type="button"
                  onClick={() => setOperatorWindow('today')}
                  className={`px-3 py-1.5 font-semibold ${operatorWindow === 'today' ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-slate-100'}`}
                >
                  Hoje
                </button>
                <button
                  type="button"
                  onClick={() => setOperatorWindow('7d')}
                  className={`border-l border-slate-300 px-3 py-1.5 font-semibold ${operatorWindow === '7d' ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-slate-100'}`}
                >
                  7 dias
                </button>
                <button
                  type="button"
                  onClick={() => setOperatorWindow('30d')}
                  className={`border-l border-slate-300 px-3 py-1.5 font-semibold ${operatorWindow === '30d' ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-slate-100'}`}
                >
                  30 dias
                </button>
              </div>
              <button
                type="button"
                onClick={() => void exportOperatorRankingXlsx()}
                disabled={!operatorRanking.length}
                className="rounded-lg bg-emerald-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60"
              >
                Exportar XLSX
              </button>
            </div>
          </div>
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="min-w-full text-sm">
              <thead className="bg-slate-100">
                <tr>
                  <th className="px-3 py-2 text-left">Operador</th>
                  <th className="px-3 py-2 text-left">Perfil</th>
                  <th className="px-3 py-2 text-right">Vendas</th>
                  <th className="px-3 py-2 text-right">Delta vendas</th>
                  <th className="px-3 py-2 text-right">Ingressos</th>
                  <th className="px-3 py-2 text-right">Total vendido</th>
                  <th className="px-3 py-2 text-right">Delta total</th>
                </tr>
              </thead>
              <tbody>
                {operatorRanking.length === 0 ? (
                  <tr className="border-t border-slate-200">
                    <td className="px-3 py-3 text-slate-500" colSpan={7}>Sem movimentação de operadores no período selecionado.</td>
                  </tr>
                ) : (
                  operatorRanking.slice(0, 10).map((row, index) => {
                    const previous = operatorPreviousByEmail.get(row.email);
                    const deltaVendas = row.quantidadeVendas - (previous?.quantidadeVendas || 0);
                    const deltaTotal = row.totalVendido - (previous?.totalVendido || 0);
                    return (
                      <tr key={`${row.email}_${index}`} className="border-t border-slate-200">
                        <td className="px-3 py-2 font-semibold text-slate-800">
                          #{index + 1} {row.nome}
                          <span className="ml-2 text-xs font-normal text-slate-500">({row.email})</span>
                        </td>
                        <td className="px-3 py-2 text-slate-700">{row.role}</td>
                        <td className="px-3 py-2 text-right font-semibold">{row.quantidadeVendas}</td>
                        <td className="px-3 py-2 text-right">{renderDelta(deltaVendas)}</td>
                        <td className="px-3 py-2 text-right">{row.quantidadeIngressos}</td>
                        <td className="px-3 py-2 text-right font-bold text-emerald-700">R$ {row.totalVendido.toFixed(2)}</td>
                        <td className="px-3 py-2 text-right">{renderDelta(deltaTotal, true)}</td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-xs text-slate-500">
            Comparativo de desempenho versus {operatorWindowShortLabel}.
          </p>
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
                    <th className="px-3 py-2 text-right">Participação</th>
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
          <h2 className="text-lg font-semibold text-slate-900 mb-3">Participação por categoria (hoje)</h2>
          <ResponsiveContainer width="100%" height={320}>
            <BarChart data={metrics.vendasPorCategoria || []}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="categoria" />
              <YAxis />
              <Tooltip />
              <Legend />
              <Bar dataKey="participacaoPct" fill="#0ea5e9" name="Participação (%)" />
              <Bar dataKey="total" fill="#2563eb" name="Total (R$)" />
            </BarChart>
          </ResponsiveContainer>
        </section>

        <section className={card}>
          <h2 className="text-lg font-semibold text-slate-900 mb-3">Meta x realizado por categoria</h2>
          <div className="mb-3 flex flex-wrap gap-2 text-xs font-semibold">
            <span className="rounded bg-emerald-100 px-2 py-1 text-emerald-700">Verde: {metasResumo.verde}</span>
            <span className="rounded bg-amber-100 px-2 py-1 text-amber-700">Amarelo: {metasResumo.amarelo}</span>
            <span className="rounded bg-rose-100 px-2 py-1 text-rose-700">Vermelho: {metasResumo.vermelho}</span>
          </div>
          {metrics.vendasPorCategoria?.length ? (
            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="min-w-full text-sm">
                <thead className="bg-slate-100">
                  <tr>
                    <th className="px-3 py-2 text-left">Categoria</th>
                    <th className="px-3 py-2 text-right">Meta diária</th>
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
                    const badge = getAtingimentoBadge(atingimento);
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
                        <td className={`px-3 py-2 text-right font-semibold ${meta > 0 ? getAtingimentoTone(atingimento) : 'text-slate-500'}`}>
                          {meta > 0 ? `${atingimento.toFixed(2)}%` : '-'} {meta > 0 ? <span className={`ml-2 rounded px-1.5 py-0.5 text-[10px] font-bold ${badge.cls}`}>{badge.label}</span> : null}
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
                    Média 7d: {alerta.media7dPct.toFixed(2)}% | Hoje: {alerta.hojePct.toFixed(2)}% | Queda: {alerta.quedaPct.toFixed(2)}%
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



