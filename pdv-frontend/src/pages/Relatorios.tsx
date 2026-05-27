import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { apiUrl } from '../lib/apiBase';
import { exportCustomPdf } from '../lib/reportExport';
import '../styles/Relatorios.css';
import { CenteredNotice } from '../components/CenteredNotice';
/* eslint-disable @typescript-eslint/no-explicit-any */

type TipoRelatorio =
  | 'vendas'
  | 'visitantes'
  | 'tributario'
  | 'operadores'
  | 'categorias'
  | 'operadorTurno'
  | 'receitaCupomDesconto'
  | 'padraoCarrinho'
  | 'predicaoVisitacao'
  | 'horarioVendas'
  | 'previsaoPublico'
  | 'rankingVendedores'
  | 'rankingParceiros'
  | 'ingressosEmitidosGrupoCategoria'
  | 'origemVisitante'
  | 'vendasPontoUsuario'
  | 'faturamentoMeioVenda'
  | 'vendasCupomDesconto'
  | 'vendasCodigoPromocional'
  | 'resumoVendas'
  | 'detalhamentoReceitaReconhecida'
  | 'detalhamentoVendas';
type AgrupamentoVendas = 'dia' | 'semana' | 'mes';
type ReportTab = 'executivo' | TipoRelatorio;
type Notice = { type: 'success' | 'error'; text: string } | null;

const reportTabs: Array<{ id: ReportTab; label: string }> = [
  { id: 'executivo', label: 'Resumo geral' },
  { id: 'receitaCupomDesconto', label: 'Receita por cupom' },
  { id: 'padraoCarrinho', label: 'Padrão de carrinho' },
  { id: 'predicaoVisitacao', label: 'Predição de visitação' },
  { id: 'horarioVendas', label: 'Horário de vendas' },
  { id: 'previsaoPublico', label: 'Previsão de público' },
  { id: 'rankingVendedores', label: 'Ranking de vendedores' },
  { id: 'rankingParceiros', label: 'Ranking de parceiros' },
  { id: 'ingressosEmitidosGrupoCategoria', label: 'Ingressos por grupo/categoria' },
  { id: 'origemVisitante', label: 'Origem do visitante' },
  { id: 'vendasPontoUsuario', label: 'Vendas por ponto e usuário' },
  { id: 'faturamentoMeioVenda', label: 'Faturamento por meio de venda' },
  { id: 'vendasCupomDesconto', label: 'Vendas por cupom de desconto' },
  { id: 'vendasCodigoPromocional', label: 'Vendas por código promocional' },
  { id: 'resumoVendas', label: 'Resumo de vendas' },
  { id: 'detalhamentoReceitaReconhecida', label: 'Detalhamento de receita reconhecida' },
  { id: 'detalhamentoVendas', label: 'Detalhamento de vendas' },
  { id: 'vendas', label: 'Vendas (legado atual)' },
  { id: 'categorias', label: 'Categorias' },
  { id: 'visitantes', label: 'Visitantes' },
  { id: 'tributario', label: 'Tributário' },
  { id: 'operadores', label: 'Operadores' },
  { id: 'operadorTurno', label: 'Operador/turno' },
];

const reportMeta: Record<ReportTab, { title: string; subtitle: string }> = {
  executivo: {
    title: 'Resumo geral',
    subtitle: 'Visão consolidada das vendas e do desempenho operacional.',
  },
  receitaCupomDesconto: {
    title: 'Receita de compra por cupom',
    subtitle: 'Receita, descontos e volume por cupom aplicado.',
  },
  padraoCarrinho: {
    title: 'Padrão de carrinho',
    subtitle: 'Comportamento de compra por quantidade de itens por pedido.',
  },
  predicaoVisitacao: {
    title: 'Predição de visitação',
    subtitle: 'Histórico e previsão dos próximos dias com base na curva recente.',
  },
  horarioVendas: {
    title: 'Horário de vendas',
    subtitle: 'Distribuição de pedidos, ingressos e valor por hora.',
  },
  previsaoPublico: {
    title: 'Previsão de público',
    subtitle: 'Estimativa de visitantes por dia da semana.',
  },
  rankingVendedores: {
    title: 'Ranking de vendedores',
    subtitle: 'Classificação de desempenho por operador.',
  },
  rankingParceiros: {
    title: 'Ranking de parceiros',
    subtitle: 'Volume e receita por parceiro/código associado.',
  },
  ingressosEmitidosGrupoCategoria: {
    title: 'Ingressos emitidos por grupo e categoria',
    subtitle: 'Emitidos e utilizados por tipo de ingresso.',
  },
  origemVisitante: {
    title: 'Origem do visitante',
    subtitle: 'Canal de venda e origem dos pedidos.',
  },
  vendasPontoUsuario: {
    title: 'Vendas por ponto de venda e usuário',
    subtitle: 'Desempenho por canal e responsável da venda.',
  },
  faturamentoMeioVenda: {
    title: 'Faturamento por meio de venda',
    subtitle: 'Distribuição financeira por método de pagamento.',
  },
  vendasCupomDesconto: {
    title: 'Vendas por cupom de desconto',
    subtitle: 'Análise detalhada por cupom aplicado.',
  },
  vendasCodigoPromocional: {
    title: 'Vendas por código promocional',
    subtitle: 'Conversão e receita por código promocional.',
  },
  resumoVendas: {
    title: 'Resumo de vendas',
    subtitle: 'KPIs principais de faturamento, volume e ticket médio.',
  },
  detalhamentoReceitaReconhecida: {
    title: 'Detalhamento de receita reconhecida',
    subtitle: 'Receita líquida por pedido com desconto e subtotal.',
  },
  detalhamentoVendas: {
    title: 'Detalhamento de vendas',
    subtitle: 'Linha a linha dos itens vendidos no período.',
  },
  vendas: {
    title: 'Vendas por período',
    subtitle: 'Série temporal com valor, volume e meios de pagamento.',
  },
  categorias: {
    title: 'Vendas por categoria',
    subtitle: 'Desempenho comercial por categoria de ingresso.',
  },
  visitantes: {
    title: 'Visitantes por hora',
    subtitle: 'Curva horária de visitação no período.',
  },
  tributario: {
    title: 'Relatório tributário',
    subtitle: 'Consolidado fiscal para apoio contábil.',
  },
  operadores: {
    title: 'Vendas por operador',
    subtitle: 'Resultados por usuário de venda.',
  },
  operadorTurno: {
    title: 'Operador por turno',
    subtitle: 'Volume e valor por faixa de turno.',
  },
};

const reportQueryKeyMap: Record<TipoRelatorio, string> = {
  vendas: 'vendas',
  visitantes: 'visitantes-hora',
  tributario: 'tributario',
  operadores: 'vendas-operador',
  categorias: 'vendas-categoria',
  operadorTurno: 'operador-turno',
  receitaCupomDesconto: 'receita-cupom-desconto',
  padraoCarrinho: 'padrao-de-carrinho',
  predicaoVisitacao: 'predicao-de-visitacao',
  horarioVendas: 'horario-de-vendas',
  previsaoPublico: 'previsao-de-publico',
  rankingVendedores: 'ranking-de-vendedores',
  rankingParceiros: 'ranking-de-parceiros',
  ingressosEmitidosGrupoCategoria: 'ingressos-emitidos-por-grupo-categoria',
  origemVisitante: 'origem-do-visitante',
  vendasPontoUsuario: 'vendas-por-ponto-venda-usuario',
  faturamentoMeioVenda: 'faturamento-por-meio-venda',
  vendasCupomDesconto: 'vendas-por-cupom-desconto',
  vendasCodigoPromocional: 'vendas-por-codigo-promocional',
  resumoVendas: 'resumo-vendas',
  detalhamentoReceitaReconhecida: 'detalhamento-de-receita-reconhecida',
  detalhamentoVendas: 'detalhamento-de-vendas',
};

const card = 'bg-white rounded-xl border border-gray-200 shadow-sm p-5 space-y-5';
const input =
  'w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 outline-none';
const label = 'block text-sm font-medium text-gray-700 mb-1';
const toNumber = (value: unknown): number => {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
};
const toMoney = (value: unknown): string => toNumber(value).toFixed(2);
const toPercent = (value: unknown): string => toNumber(value).toFixed(2);
const formatCellValue = (value: unknown, key = ''): string => {
  if (value === null || value === undefined) return '-';
  if (value instanceof Date) return value.toLocaleString('pt-BR');
  const text = String(value);
  if (/\d{4}-\d{2}-\d{2}T/.test(text)) {
    const parsed = new Date(text);
    if (!Number.isNaN(parsed.getTime())) return parsed.toLocaleString('pt-BR');
  }
  if (/\d{4}-\d{2}-\d{2}$/.test(text)) {
    const parsed = new Date(`${text}T00:00:00`);
    if (!Number.isNaN(parsed.getTime())) return parsed.toLocaleDateString('pt-BR');
  }
  if (typeof value === 'number') {
    const lower = key.toLowerCase();
    if (lower.includes('percent') || lower.includes('pct')) return `${toPercent(value)}%`;
    if (
      lower.includes('valor') ||
      lower.includes('total') ||
      lower.includes('receita') ||
      lower.includes('ticket') ||
      lower.includes('amount') ||
      lower.includes('desconto')
    ) {
      return `R$ ${toMoney(value)}`;
    }
    return value.toLocaleString('pt-BR');
  }
  if (typeof value === 'object') return JSON.stringify(value);
  return text;
};
const prettifyKey = (key: string): string =>
  key
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
const paymentShape = (item: any) => {
  const porFormaPagamento = item?.porFormaPagamento || {};
  return {
    dinheiro: toNumber(porFormaPagamento.dinheiro),
    pix: toNumber(porFormaPagamento.pix),
    debito: toNumber(porFormaPagamento.debito),
    credito: toNumber(porFormaPagamento.credito),
  };
};
const formatDateSafe = (value: unknown): string => {
  if (!value) return '-';
  if (value instanceof Date) return value.toLocaleDateString('pt-BR');
  const text = String(value);
  const onlyDate = text.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (onlyDate) return `${onlyDate[3]}/${onlyDate[2]}/${onlyDate[1]}`;
  const parsed = new Date(text);
  if (!Number.isNaN(parsed.getTime())) return parsed.toLocaleDateString('pt-BR');
  return text;
};

export function Relatorios() {
  const { token } = useAuth();
  const [activeTab, setActiveTab] = useState<ReportTab>('executivo');
  const [lastGeneratedTab, setLastGeneratedTab] = useState<TipoRelatorio | null>(null);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [agrupamento, setAgrupamento] = useState<AgrupamentoVendas>('dia');
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<any>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const [criticalNotice, setCriticalNotice] = useState<string | null>(null);
  const [criticalHot, setCriticalHot] = useState(false);
  const [reportAlerted, setReportAlerted] = useState<Record<string, boolean>>({});
  const [lastGeneratedAt, setLastGeneratedAt] = useState<string | null>(null);
  const [tableSearch, setTableSearch] = useState('');
  const [sortColumn, setSortColumn] = useState('');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc');
  const [pageSize, setPageSize] = useState(15);
  const [page, setPage] = useState(1);
  const [useFilteredDataForExport, setUseFilteredDataForExport] = useState(true);
  const [selectedExportColumns, setSelectedExportColumns] = useState<string[]>([]);
  const [pdfTemplate, setPdfTemplate] = useState<'operational' | 'director'>(() => {
    try {
      const stored = String(window.localStorage.getItem('report_pdf_default_template') || '')
        .trim()
        .toLowerCase();
      return stored === 'operational' ? 'operational' : 'director';
    } catch {
      return 'director';
    }
  });
  const reportAlertedRef = useRef<Record<string, boolean>>({});
  const reportAlertStorageKey = useMemo(() => {
    const today = new Date().toISOString().slice(0, 10);
    return `relatorios_critical_alerted_${today}`;
  }, []);

  const notify = (type: 'success' | 'error', text: string) => {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 4000);
  };

  const playSoftCriticalAlert = useCallback(() => {
    try {
      const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
      const oscillator = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      oscillator.type = 'sine';
      oscillator.frequency.value = 760;
      gain.gain.value = 0.02;
      oscillator.connect(gain);
      gain.connect(audioCtx.destination);
      oscillator.start();
      oscillator.stop(audioCtx.currentTime + 0.12);
    } catch {
      // ignore autoplay restrictions
    }
  }, []);

  const triggerCriticalNotice = useCallback(
    (code: string, text: string) => {
      if (reportAlertedRef.current[code]) return;
      const next = { ...reportAlertedRef.current, [code]: true };
      reportAlertedRef.current = next;
      setReportAlerted(next);
      setCriticalNotice(text);
      setCriticalHot(true);
      playSoftCriticalAlert();
      window.setTimeout(() => setCriticalHot(false), 8000);
    },
    [playSoftCriticalAlert]
  );

  useEffect(() => {
    try {
      const raw = localStorage.getItem(reportAlertStorageKey);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Record<string, boolean>;
      reportAlertedRef.current = parsed;
      setReportAlerted(parsed);
    } catch {
      // ignore
    }
  }, [reportAlertStorageKey]);

  useEffect(() => {
    reportAlertedRef.current = reportAlerted;
  }, [reportAlerted]);

  useEffect(() => {
    try {
      localStorage.setItem(reportAlertStorageKey, JSON.stringify(reportAlerted));
    } catch {
      // ignore
    }
  }, [reportAlerted, reportAlertStorageKey]);

  useEffect(() => {
    try {
      window.localStorage.setItem('report_pdf_default_template', pdfTemplate);
    } catch {
      // ignore
    }
  }, [pdfTemplate]);

  const activeReportType: TipoRelatorio = activeTab === 'executivo' ? 'resumoVendas' : activeTab;
  const activeMeta = reportMeta[activeTab];
  const activeFilterChips = useMemo(() => {
    const chips: string[] = [];
    chips.push(`Módulo: ${activeMeta.title}`);
    if (startDate || endDate) chips.push(`Período: ${startDate || '...'} até ${endDate || '...'}`);
    if (activeReportType === 'vendas' || activeTab === 'executivo') chips.push(`Agrupar: ${agrupamento}`);
    if (tableSearch.trim()) chips.push(`Busca na tabela: "${tableSearch.trim()}"`);
    return chips;
  }, [activeMeta.title, startDate, endDate, activeReportType, activeTab, agrupamento, tableSearch]);

  const applyDatePreset = (mode: 'today' | 'yesterday' | 'last7' | 'last30' | 'month') => {
    const now = new Date();
    const toInput = (d: Date) => d.toISOString().slice(0, 10);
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

  const buildReportUrl = (reportType: TipoRelatorio, format?: 'xlsx'): string => {
    switch (reportType) {
      case 'vendas':
        return apiUrl(`/relatorios/vendas?startDate=${startDate}&endDate=${endDate}&agruparPor=${agrupamento}${format ? `&format=${format}` : ''}`);
      case 'visitantes':
        return apiUrl(`/relatorios/visitantes-hora?startDate=${startDate}&endDate=${endDate}${format ? `&format=${format}` : ''}`);
      case 'tributario':
        return apiUrl(`/relatorios/tributario?startDate=${startDate}&endDate=${endDate}${format ? `&format=${format}` : ''}`);
      case 'operadores':
      case 'rankingVendedores':
        return apiUrl(`/relatorios/vendas-operador?startDate=${startDate}&endDate=${endDate}${format ? `&format=${format}` : ''}`);
      case 'categorias':
        return apiUrl(`/relatorios/vendas-categoria?startDate=${startDate}&endDate=${endDate}${format ? `&format=${format}` : ''}`);
      case 'operadorTurno':
        return apiUrl(`/relatorios/operador-turno?startDate=${startDate}&endDate=${endDate}${format ? `&format=${format}` : ''}`);
      default: {
        const reportKey = reportQueryKeyMap[reportType];
      const formatQuery = format ? `&format=${format}` : '';
      return apiUrl(`/relatorios/catalogo?report=${reportKey}&startDate=${startDate}&endDate=${endDate}${formatQuery}`);
    }
    }
  };

  const getArrayRows = useMemo<any[]>(() => (Array.isArray(data) ? data : []), [data]);
  const tableColumns = useMemo<string[]>(
    () => Array.from(new Set(getArrayRows.flatMap((row: Record<string, unknown>) => Object.keys(row || {})))),
    [getArrayRows]
  );
  const defaultSortColumn = useMemo(() => tableColumns[0] || '', [tableColumns]);

  const filteredSortedRows = useMemo<any[]>(() => {
    if (!getArrayRows.length) return [];
    const search = tableSearch.trim().toLowerCase();
    let rows = getArrayRows.filter((row) => {
      if (!search) return true;
      return Object.values(row || {}).some((value) => String(value ?? '').toLowerCase().includes(search));
    });

    const sortKey = sortColumn || defaultSortColumn;
    if (sortKey) {
      rows = [...rows].sort((a, b) => {
        const av = a?.[sortKey];
        const bv = b?.[sortKey];
        const an = Number(av);
        const bn = Number(bv);
        const isNum = Number.isFinite(an) && Number.isFinite(bn);
        const order = sortDirection === 'asc' ? 1 : -1;
        if (isNum) return (an - bn) * order;
        return String(av ?? '').localeCompare(String(bv ?? ''), 'pt-BR', { sensitivity: 'base' }) * order;
      });
    }

    return rows;
  }, [getArrayRows, tableSearch, sortColumn, defaultSortColumn, sortDirection]);

  const exportAvailableColumns = useMemo<string[]>(() => {
    if (!data) return [];
    if (activeReportType === 'resumoVendas' && data?.serie && Array.isArray(data.serie)) {
      return Array.from(new Set((data.serie as Array<Record<string, unknown>>).flatMap((row) => Object.keys(row || {}))));
    }
    if (Array.isArray(data)) return tableColumns;
    if (typeof data === 'object') return Object.keys(data as Record<string, unknown>);
    return [];
  }, [data, activeReportType, tableColumns]);

  useEffect(() => {
    setSelectedExportColumns(exportAvailableColumns);
  }, [exportAvailableColumns]);

  useEffect(() => {
    setPage(1);
  }, [activeTab, tableSearch, sortColumn, sortDirection, pageSize, data]);

  useEffect(() => {
    if (!sortColumn && defaultSortColumn) setSortColumn(defaultSortColumn);
  }, [sortColumn, defaultSortColumn]);

  const processedRows = useMemo(() => {
    if (!filteredSortedRows.length) {
      return {
        rows: [] as any[],
        totalRows: 0,
        totalPages: 1,
        safePage: 1,
      };
    }

    const safePageSize = Number.isFinite(pageSize) && pageSize > 0 ? pageSize : 15;
    const totalRows = filteredSortedRows.length;
    const totalPages = Math.max(1, Math.ceil(totalRows / safePageSize));
    const safePage = Math.min(Math.max(1, page), totalPages);
    const start = (safePage - 1) * safePageSize;
    const paginated = filteredSortedRows.slice(start, start + safePageSize);

    return {
      rows: paginated,
      totalRows,
      totalPages,
      safePage,
    };
  }, [filteredSortedRows, pageSize, page]);

  useEffect(() => {
    if (activeTab !== 'executivo') setData(null);
  }, [activeTab]);

  const handleGerarRelatorio = async () => {
    if (!startDate || !endDate) {
      notify('error', 'Selecione as datas de início e fim.');
      return;
    }

    try {
      setLoading(true);
      const url = buildReportUrl(activeReportType);

      const response = await fetch(url, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      if (!response.ok) {
        triggerCriticalNotice('relatorio_geracao_falhou', 'Falha crítica ao gerar relatório no servidor.');
        throw new Error('Erro ao gerar relatório');
      }

      const result = await response.json();
      setData(result);
      setLastGeneratedTab(activeReportType);
      setLastGeneratedAt(new Date().toISOString());
      notify('success', 'Relatório gerado com sucesso.');
    } catch (error) {
      console.error('Erro:', error);
      triggerCriticalNotice('relatorio_geracao_erro', 'Módulo de relatórios com erro de execução.');
      notify('error', 'Erro ao gerar relatório.');
    } finally {
      setLoading(false);
    }
  };

  const handleExportarXLSX = async () => {
    if (!startDate || !endDate || !data) {
      notify('error', 'Selecione as datas, gere o relatório e tente novamente.');
      return;
    }

    try {
      let payloadData: any = data;
      if (activeReportType === 'resumoVendas' && data?.serie && Array.isArray(data.serie)) {
        const normalize = (value: string) =>
          String(value || '')
            .toLowerCase()
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .trim();
        const selectedSet = new Set(selectedExportColumns.map((c) => normalize(c)));
        const hasSelection = selectedSet.size > 0;
        const isSelected = (...aliases: string[]) =>
          !hasSelection || aliases.some((alias) => selectedSet.has(normalize(alias)));
        const toMoney = (value: unknown) =>
          `R$ ${toNumber(value).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
        const formatPeriodo = (value: unknown) => {
          const text = String(value || '');
          const m = text.match(/^(\d{4})-(\d{2})-(\d{2})/);
          return m ? `${m[3]}/${m[2]}/${m[1]}` : text;
        };
        const formatFormaPagamento = (value: unknown) => {
          const row = (value && typeof value === 'object') ? (value as Record<string, unknown>) : {};
          return [
            `Din ${toMoney(row.dinheiro)}`,
            `PIX ${toMoney(row.pix)}`,
            `Deb ${toMoney(row.debito)}`,
            `Cred ${toMoney(row.credito)}`,
          ].join(' | ');
        };

        const baseRows = useFilteredDataForExport ? [...data.serie] : data.serie;
        const serieRows = baseRows.map((row: Record<string, unknown>) => {
          const mapped: Record<string, unknown> = {};
          if (isSelected('periodo', 'Período', 'Periodo')) mapped.periodo = formatPeriodo(row.periodo);
          if (isSelected('quantidadeVendas', 'Vendas', 'Quantidade Vendas')) mapped.vendas = toNumber(row.quantidadeVendas);
          if (isSelected('quantidadeIngressos', 'Ingressos', 'Quantidade Ingressos')) mapped.ingressos = toNumber(row.quantidadeIngressos);
          if (isSelected('totalVendido', 'Total Vendido')) mapped.totalVendido = toNumber(row.totalVendido);
          if (isSelected('totalCancelado', 'Cancelado', 'Total Cancelado')) mapped.cancelado = toNumber(row.totalCancelado);
          if (isSelected('ticketMedio', 'Ticket Médio', 'Ticket Medio')) mapped.ticketMedio = toNumber(row.ticketMedio);
          if (isSelected('quantidadeCancelamentos', 'Quantidade Cancelamentos')) {
            mapped.quantidadeCancelamentos = toNumber(row.quantidadeCancelamentos);
          }
          if (isSelected('porFormaPagamento', 'Por Forma Pagamento')) {
            mapped.porFormaPagamento = formatFormaPagamento(row.porFormaPagamento);
          }
          return Object.keys(mapped).length > 0 ? mapped : row;
        });

        const kpisSource = (data.kpis || {}) as Record<string, unknown>;
        const kpis: Record<string, unknown> = {};
        if (isSelected('totalVendido', 'Total Vendido')) kpis.totalVendido = kpisSource.totalVendido;
        if (isSelected('totalCancelado', 'Cancelado', 'Total Cancelado')) kpis.totalCancelado = kpisSource.totalCancelado;
        if (isSelected('totalLiquido', 'Total Líquido', 'Total Liquido')) kpis.totalLiquido = kpisSource.totalLiquido;
        if (isSelected('quantidadeVendas', 'Vendas', 'Quantidade Vendas')) kpis.quantidadeVendas = kpisSource.quantidadeVendas;
        if (isSelected('quantidadeIngressos', 'Ingressos', 'Quantidade Ingressos')) kpis.quantidadeIngressos = kpisSource.quantidadeIngressos;
        if (isSelected('ticketMedio', 'Ticket Médio', 'Ticket Medio')) kpis.ticketMedio = kpisSource.ticketMedio;
        if (isSelected('quantidadeCancelamentos', 'Quantidade Cancelamentos')) {
          kpis.quantidadeCancelamentos = serieRows.reduce((sum: number, row: Record<string, unknown>) => sum + toNumber(row.quantidadeCancelamentos), 0);
        }

        payloadData = { ...data, kpis, serie: serieRows };
      } else if (Array.isArray(data)) {
        const rows = useFilteredDataForExport ? filteredSortedRows : data;
        const selectedSet = new Set(selectedExportColumns.map((c) => c.toLowerCase().trim()));
        const shouldSelect = selectedSet.size > 0;
        payloadData = shouldSelect
          ? rows.map((row: Record<string, unknown>) => {
              const reduced: Record<string, unknown> = {};
              Object.keys(row || {}).forEach((key) => {
                if (selectedSet.has(key.toLowerCase().trim())) reduced[key] = row[key];
              });
              return Object.keys(reduced).length > 0 ? reduced : row;
            })
          : rows;
      }

      const response = await fetch(apiUrl('/relatorios/catalogo/xlsx-custom'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          reportTitle: activeMeta.title,
          data: payloadData,
        }),
      });

      if (!response.ok) {
        triggerCriticalNotice('relatorio_export_xlsx_falhou', 'Falha crítica ao exportar XLSX de relatórios.');
        throw new Error('Erro ao exportar relatório');
      }

      const blob = await response.blob();
      const downloadUrl = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = downloadUrl;
      a.download = `relatorio_${activeReportType}_${startDate}_${endDate}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(downloadUrl);
      notify('success', 'XLSX exportado com sucesso.');
    } catch (error) {
      console.error('Erro:', error);
      triggerCriticalNotice('relatorio_export_xlsx_erro', 'Módulo de relatórios com erro de exportação XLSX.');
      notify('error', 'Erro ao exportar relatório.');
    }
  };

  const handleExportarPDF = async () => {
    if (!token || !startDate || !endDate || !data) {
      notify('error', 'Selecione as datas, gere o relatório e tente novamente.');
      return;
    }

    try {
      let payloadData: any = data;
      if (Array.isArray(data) && useFilteredDataForExport) {
        payloadData = filteredSortedRows;
      }

      await exportCustomPdf(
        token,
        {
          reportTitle: activeMeta.title,
          startDate,
          endDate,
          data: payloadData,
          selectedColumns: selectedExportColumns,
          template: pdfTemplate,
        },
        `relatorio_${activeReportType}_${startDate}_${endDate}.pdf`
      );

      notify('success', 'PDF exportado com sucesso.');
    } catch (error) {
      console.error('Erro:', error);
      triggerCriticalNotice('relatorio_export_pdf_erro', 'Módulo de relatórios com erro de exportação PDF.');
      notify('error', 'Erro ao exportar PDF.');
    }
  };

  const renderVendasTable = () => {
    if (!data || !Array.isArray(data)) return null;
    const totalsSource = filteredSortedRows.length ? filteredSortedRows : data;

    return (
      <div className="table-container">
        <table className="relatorio-table">
          <thead>
            <tr>
              <th>Período</th>
              <th>Total Vendido</th>
              <th>Qtd Vendas</th>
              <th>Qtd Ingressos</th>
              <th>Ticket Medio</th>
              <th>Dinheiro</th>
              <th>PIX</th>
              <th>DEBITO</th>
              <th>CREDITO</th>
              <th>Cancelado</th>
            </tr>
          </thead>
          <tbody>
            {processedRows.rows.map((item: any, index: number) => (
              <tr key={index}>
                <td>{formatDateSafe(item.periodo)}</td>
                <td className="valor">R$ {toMoney(item.totalVendido)}</td>
                <td>{toNumber(item.quantidadeVendas)}</td>
                <td>{toNumber(item.quantidadeIngressos)}</td>
                <td className="valor">R$ {toMoney(item.ticketMedio)}</td>
                <td className="valor">R$ {toMoney(paymentShape(item).dinheiro)}</td>
                <td className="valor">R$ {toMoney(paymentShape(item).pix)}</td>
                <td className="valor">R$ {toMoney(paymentShape(item).debito)}</td>
                <td className="valor">R$ {toMoney(paymentShape(item).credito)}</td>
                <td className="valor cancelado">R$ {toMoney(item.totalCancelado)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="total-row">
              <td>TOTAL</td>
              <td className="valor">R$ {toMoney(totalsSource.reduce((sum: number, item: any) => sum + toNumber(item.totalVendido), 0))}</td>
              <td>{totalsSource.reduce((sum: number, item: any) => sum + toNumber(item.quantidadeVendas), 0)}</td>
              <td>{totalsSource.reduce((sum: number, item: any) => sum + toNumber(item.quantidadeIngressos), 0)}</td>
              <td className="valor">-</td>
              <td className="valor">R$ {toMoney(totalsSource.reduce((sum: number, item: any) => sum + paymentShape(item).dinheiro, 0))}</td>
              <td className="valor">R$ {toMoney(totalsSource.reduce((sum: number, item: any) => sum + paymentShape(item).pix, 0))}</td>
              <td className="valor">R$ {toMoney(totalsSource.reduce((sum: number, item: any) => sum + paymentShape(item).debito, 0))}</td>
              <td className="valor">R$ {toMoney(totalsSource.reduce((sum: number, item: any) => sum + paymentShape(item).credito, 0))}</td>
              <td className="valor cancelado">R$ {toMoney(totalsSource.reduce((sum: number, item: any) => sum + toNumber(item.totalCancelado), 0))}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    );
  };

  const renderVisitantesTable = () => {
    if (!data || !Array.isArray(data)) return null;

    return (
      <div className="table-container">
        <table className="relatorio-table">
          <thead>
            <tr>
              <th>Hora</th>
              <th>Quantidade de Visitantes</th>
              <th>Percentual</th>
              <th>Grafico</th>
            </tr>
          </thead>
          <tbody>
            {processedRows.rows.map((item: any) => (
              <tr key={item.hora}>
                <td>{String(item.hora).padStart(2, '0')}:00</td>
                <td>{toNumber(item.quantidade)}</td>
                <td>{toPercent(item.percentual)}%</td>
                <td>
                  <div className="bar-graph">
                    <div className="bar" style={{ width: `${Math.max(0, Math.min(100, toNumber(item.percentual)))}%` }}></div>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  };

  const renderTributarioData = () => {
    if (!data) return null;

    return (
      <div className="tributario-container">
        <div className="tributario-grid">
          <div className="tributario-card">
            <h3>Valores Gerais</h3>
            <div className="tributario-item">
              <span>Período:</span>
              <strong>{data.periodo}</strong>
            </div>
            <div className="tributario-item">
              <span>Total Bruto:</span>
              <strong className="valor-positivo">R$ {toMoney(data.totalBruto)}</strong>
            </div>
            <div className="tributario-item">
              <span>Total Cancelamentos:</span>
              <strong className="valor-negativo">R$ {toMoney(data.totalCancelamentos)}</strong>
            </div>
            <div className="tributario-item">
              <span>Total Liquido:</span>
              <strong className="valor-destaque">R$ {toMoney(data.totalLiquido)}</strong>
            </div>
          </div>

          <div className="tributario-card">
            <h3>Notas Fiscais</h3>
            <div className="tributario-item">
              <span>NF Emitidas:</span>
              <strong>{data.quantidadeNFEmitidas}</strong>
            </div>
            <div className="tributario-item">
              <span>NF Canceladas:</span>
              <strong>{data.quantidadeNFCanceladas}</strong>
            </div>
            <div className="tributario-item">
              <span>Base Calculo ICMS:</span>
              <strong>R$ {toMoney(data.baseCalculoICMS)}</strong>
            </div>
          </div>

          <div className="tributario-card">
            <h3>Cortesias</h3>
            <div className="tributario-item">
              <span>Quantidade:</span>
              <strong>{data.quantidadeCortesias}</strong>
            </div>
            <div className="tributario-item">
              <span>Valor (referencia):</span>
              <strong>R$ {toMoney(data.valorCortesias)}</strong>
            </div>
          </div>
        </div>

        <div className="tributario-card mt-4">
          <h3>Por Tipo de Ingresso</h3>
          <table className="relatorio-table">
            <thead>
              <tr>
                <th>Tipo</th>
                <th>Quantidade</th>
                <th>Valor</th>
              </tr>
            </thead>
            <tbody>
              {data.porTipoIngresso.map((item: any, index: number) => (
                <tr key={index}>
                  <td>{item.tipo}</td>
                  <td>{item.quantidade}</td>
                  <td className="valor">R$ {toMoney(item.valor)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  };

  const renderOperadoresTable = () => {
    if (!data || !Array.isArray(data)) return null;

    return (
      <div className="table-container">
        <table className="relatorio-table">
          <thead>
            <tr>
              <th>Nome</th>
              <th>Email</th>
              <th>Perfil</th>
              <th>Qtd Vendas</th>
              <th>Total Vendido</th>
              <th>Qtd Ingressos</th>
              <th>Ticket Medio</th>
            </tr>
          </thead>
          <tbody>
            {processedRows.rows.map((item: any, index: number) => (
              <tr key={index}>
                <td>{item.nome}</td>
                <td>{item.email}</td>
                <td>
                  <span className={`badge badge-${item.role.toLowerCase()}`}>
                    {item.role}
                  </span>
                </td>
                <td>{toNumber(item.quantidadeVendas)}</td>
                <td className="valor">R$ {toMoney(item.totalVendido)}</td>
                <td>{toNumber(item.quantidadeIngressos)}</td>
                <td className="valor">
                  R$ {toNumber(item.quantidadeVendas) > 0 ? toMoney(toNumber(item.totalVendido) / toNumber(item.quantidadeVendas)) : '0.00'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  };

  const renderCategoriasTable = () => {
    if (!data || !Array.isArray(data)) return null;
    const totalsSource = filteredSortedRows.length ? filteredSortedRows : data;

    return (
      <div className="table-container">
        <table className="relatorio-table">
          <thead>
            <tr>
              <th>Categoria</th>
              <th>Qtd Vendas</th>
              <th>Qtd Ingressos</th>
              <th>Total Vendido</th>
              <th>Ticket Medio</th>
            </tr>
          </thead>
          <tbody>
            {processedRows.rows.map((item: any, index: number) => (
              <tr key={index}>
                <td>{item.categoria}</td>
                <td>{toNumber(item.quantidadeVendas)}</td>
                <td>{toNumber(item.quantidadeIngressos)}</td>
                <td className="valor">R$ {toMoney(item.totalVendido)}</td>
                <td className="valor">R$ {toMoney(item.ticketMedio)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="total-row">
              <td>TOTAL</td>
              <td>{totalsSource.reduce((sum: number, item: any) => sum + toNumber(item.quantidadeVendas), 0)}</td>
              <td>{totalsSource.reduce((sum: number, item: any) => sum + toNumber(item.quantidadeIngressos), 0)}</td>
              <td className="valor">R$ {toMoney(totalsSource.reduce((sum: number, item: any) => sum + toNumber(item.totalVendido), 0))}</td>
              <td className="valor">-</td>
            </tr>
          </tfoot>
        </table>
      </div>
    );
  };

  const renderOperadorTurnoTable = () => {
    if (!data || !Array.isArray(data)) return null;

    return (
      <div className="table-container">
        <table className="relatorio-table">
          <thead>
            <tr>
              <th>Data</th>
              <th>Turno</th>
              <th>Operador</th>
              <th>Email</th>
              <th>Perfil</th>
              <th>Qtd Vendas</th>
              <th>Qtd Cancel.</th>
              <th>Ingressos</th>
              <th>Total Vendido</th>
              <th>Total Cancelado</th>
              <th>Total Liquido</th>
            </tr>
          </thead>
          <tbody>
            {processedRows.rows.map((item: any, index: number) => (
              <tr key={`${item.operadorId}_${item.data}_${item.turno}_${index}`}>
                <td>{new Date(`${item.data}T00:00:00`).toLocaleDateString('pt-BR')}</td>
                <td>{item.turno}</td>
                <td>{item.operadorNome}</td>
                <td>{item.operadorEmail}</td>
                <td>{item.role}</td>
                <td>{toNumber(item.quantidadeVendas)}</td>
                <td>{toNumber(item.quantidadeCancelamentos)}</td>
                <td>{toNumber(item.quantidadeIngressos)}</td>
                <td className="valor">R$ {toMoney(item.totalVendido)}</td>
                <td className="valor cancelado">R$ {toMoney(item.totalCancelado)}</td>
                <td className="valor">R$ {toMoney(item.totalLiquido)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  };

  const toggleExportColumn = (column: string) => {
    setSelectedExportColumns((prev) =>
      prev.includes(column) ? prev.filter((c) => c !== column) : [...prev, column]
    );
  };

  const renderGenericData = () => {
    if (!data) return null;

    const renderTable = (rows: Record<string, unknown>[]) => {
      const columns = Array.from(new Set(rows.flatMap((row) => Object.keys(row))));
      if (!columns.length) return <p className="text-sm text-slate-500">Sem colunas para exibir.</p>;

      return (
        <div className="table-container">
          <table className="relatorio-table">
            <thead>
              <tr>
                {columns.map((column) => (
                  <th key={column}>{column}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, rowIndex) => (
                <tr key={rowIndex}>
                  {columns.map((column) => {
                    const value = row[column];
                    const text = formatCellValue(value, column);
                    return <td key={`${rowIndex}_${column}`}>{text}</td>;
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    };

    if (Array.isArray(data)) {
      const rows = processedRows.rows.map((item) => (item && typeof item === 'object' ? item : { valor: item }));
      return renderTable(rows as Record<string, unknown>[]);
    }

    if (typeof data === 'object') {
      const entries = Object.entries(data as Record<string, unknown>);
      const simpleEntries = entries.filter(([, value]) => typeof value !== 'object' || value === null);
      const complexEntries = entries.filter(([, value]) => typeof value === 'object' && value !== null);

      return (
        <div className="space-y-4">
          {simpleEntries.length > 0 && (
            <div className="table-container">
              <table className="relatorio-table">
                <thead>
                  <tr>
                    <th>Campo</th>
                    <th>Valor</th>
                  </tr>
                </thead>
                <tbody>
                  {simpleEntries.map(([key, value]) => (
                    <tr key={key}>
                      <td>{prettifyKey(key)}</td>
                      <td>{formatCellValue(value, key)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {complexEntries.map(([key, value]) => (
            <div key={key} className="space-y-2">
              <h3 className="text-sm font-semibold text-slate-700">{prettifyKey(key)}</h3>
              {Array.isArray(value)
                ? renderTable(
                    value.map((item) =>
                      item && typeof item === 'object' ? (item as Record<string, unknown>) : { valor: item }
                    )
                  )
                : renderTable([value as Record<string, unknown>])}
            </div>
          ))}
        </div>
      );
    }

    return <p className="text-sm text-slate-500">{String(data)}</p>;
  };

  const noResults =
    (Array.isArray(data) && processedRows.totalRows === 0) ||
    (data && typeof data === 'object' && !Array.isArray(data) && Object.keys(data).length === 0);

  const executivoResumo = useMemo(() => {
    if (!data || !lastGeneratedTab) return null;

    if (lastGeneratedTab === 'vendas' && Array.isArray(data)) {
      const totalVendido = data.reduce((sum: number, item: any) => sum + item.totalVendido, 0);
      const totalIngressos = data.reduce((sum: number, item: any) => sum + item.quantidadeIngressos, 0);
      const totalVendas = data.reduce((sum: number, item: any) => sum + item.quantidadeVendas, 0);
      return [
        { label: 'Total vendido', value: `R$ ${totalVendido.toFixed(2)}` },
        { label: 'Quantidade vendas', value: `${totalVendas}` },
        { label: 'Ingressos vendidos', value: `${totalIngressos}` },
      ];
    }

    if (lastGeneratedTab === 'visitantes' && Array.isArray(data)) {
      const total = data.reduce((sum: number, item: any) => sum + (item.quantidade || 0), 0);
      const pico = data.reduce((max: any, item: any) => (item.quantidade > (max?.quantidade || 0) ? item : max), null);
      return [
        { label: 'Total visitantes', value: `${total}` },
        { label: 'Hora de pico', value: pico ? `${String(pico.hora).padStart(2, '0')}:00` : '-' },
        { label: 'Pico de visitantes', value: pico ? `${pico.quantidade}` : '0' },
      ];
    }

    if (lastGeneratedTab === 'tributario' && !Array.isArray(data)) {
      return [
        { label: 'Total bruto', value: `R$ ${(data.totalBruto || 0).toFixed(2)}` },
        { label: 'Total liquido', value: `R$ ${(data.totalLiquido || 0).toFixed(2)}` },
        { label: 'NF emitidas', value: `${data.quantidadeNFEmitidas || 0}` },
      ];
    }

    if (lastGeneratedTab === 'operadores' && Array.isArray(data)) {
      const total = data.reduce((sum: number, item: any) => sum + (item.totalVendido || 0), 0);
      return [
        { label: 'Operadores com vendas', value: `${data.length}` },
        { label: 'Total vendido', value: `R$ ${total.toFixed(2)}` },
        { label: 'Media por operador', value: `R$ ${(data.length ? total / data.length : 0).toFixed(2)}` },
      ];
    }

    if (lastGeneratedTab === 'categorias' && Array.isArray(data)) {
      const total = data.reduce((sum: number, item: any) => sum + (item.totalVendido || 0), 0);
      const ingressos = data.reduce((sum: number, item: any) => sum + (item.quantidadeIngressos || 0), 0);
      return [
        { label: 'Categorias com vendas', value: `${data.length}` },
        { label: 'Total vendido', value: `R$ ${total.toFixed(2)}` },
        { label: 'Ingressos vendidos', value: `${ingressos}` },
      ];
    }

    if (lastGeneratedTab === 'operadorTurno' && Array.isArray(data)) {
      const liquido = data.reduce((sum: number, item: any) => sum + (item.totalLiquido || 0), 0);
      const vendas = data.reduce((sum: number, item: any) => sum + (item.quantidadeVendas || 0), 0);
      const cancelamentos = data.reduce((sum: number, item: any) => sum + (item.quantidadeCancelamentos || 0), 0);
      return [
        { label: 'Total liquido', value: `R$ ${liquido.toFixed(2)}` },
        { label: 'Vendas no período', value: `${vendas}` },
        { label: 'Cancelamentos no período', value: `${cancelamentos}` },
      ];
    }

    if (lastGeneratedTab === 'resumoVendas' && data?.kpis) {
      return [
        { label: 'Total vendido', value: `R$ ${toMoney(data.kpis.totalVendido)}` },
        { label: 'Total liquido', value: `R$ ${toMoney(data.kpis.totalLiquido)}` },
        { label: 'Ingressos vendidos', value: `${toNumber(data.kpis.quantidadeIngressos)}` },
      ];
    }

    return null;
  }, [data, lastGeneratedTab]);

  return (
    <div className="min-h-screen bg-slate-50 p-4 md:p-6 space-y-4">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Relatórios do Sistema</h1>
        <p className="text-sm text-slate-600 mt-1">
          Padrão unificado de análises operacionais, comerciais e fiscais.
        </p>
      </div>

      <CenteredNotice notice={notice} />

      {criticalNotice && (
        <div
          className={`rounded-lg px-4 py-3 text-sm font-semibold border transition-all ${
            criticalHot
              ? 'border-red-400 bg-red-50 text-red-900 animate-pulse'
              : 'border-red-300 bg-red-50 text-red-800'
          }`}
        >
          {`Alerta crítico Relatórios: ${criticalNotice}`}
        </div>
      )}

      <section className={`${card} space-y-4`}>
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Módulos de relatório</h2>
          <p className="text-sm text-slate-600">Escolha o módulo e gere os dados para análise e exportação.</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600">
          Gere o relatório, revise o resultado na tela e exporte em XLSX com os campos que fizerem sentido para a análise.
        </div>
        <div className="flex flex-wrap gap-2">
          {reportTabs.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as ReportTab)}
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

      <section className={`${card} space-y-4`}>
        <div>
          <h2 className="text-lg font-semibold text-slate-900">{activeMeta.title}</h2>
          <p className="text-sm text-slate-600">{activeMeta.subtitle}</p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          {(activeReportType === 'vendas' || activeTab === 'executivo') && (
            <div>
              <label className={label}>Agrupar por</label>
              <select
                value={agrupamento}
                onChange={(e) => setAgrupamento(e.target.value as AgrupamentoVendas)}
                className={input}
              >
                <option value="dia">Dia</option>
                <option value="semana">Semana</option>
                <option value="mes">Mês</option>
              </select>
            </div>
          )}
          <div>
            <label htmlFor="start-date" className={label}>Data início</label>
            <input id="start-date" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className={input} />
          </div>
          <div>
            <label htmlFor="end-date" className={label}>Data fim</label>
            <input id="end-date" type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className={input} />
          </div>
          <div className="flex items-end">
            <button
              onClick={handleGerarRelatorio}
              disabled={loading}
              className="w-full bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700 disabled:opacity-60 text-sm font-semibold"
            >
              {loading ? 'Gerando...' : 'Gerar relatório'}
            </button>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2 pt-2 md:flex md:flex-wrap md:items-center">
          <span className="text-xs font-semibold text-slate-500">Período rápido:</span>
          <button onClick={() => applyDatePreset('today')} className="w-full rounded-md border border-slate-300 px-3 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100 md:w-auto">Hoje</button>
          <button onClick={() => applyDatePreset('yesterday')} className="w-full rounded-md border border-slate-300 px-3 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100 md:w-auto">Ontem</button>
          <button onClick={() => applyDatePreset('last7')} className="w-full rounded-md border border-slate-300 px-3 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100 md:w-auto">Últimos 7 dias</button>
          <button onClick={() => applyDatePreset('last30')} className="w-full rounded-md border border-slate-300 px-3 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100 md:w-auto">Últimos 30 dias</button>
          <button onClick={() => applyDatePreset('month')} className="w-full rounded-md border border-slate-300 px-3 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100 md:w-auto">Mês atual</button>
          <button
            onClick={() => {
              setStartDate('');
              setEndDate('');
              setData(null);
              setLastGeneratedTab(null);
              setLastGeneratedAt(null);
            }}
            className="w-full rounded-md border border-rose-200 px-3 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-50 md:w-auto"
          >
            Limpar
          </button>
          {lastGeneratedAt && (
            <span className="ml-auto text-xs text-slate-500">
              Última geração: {new Date(lastGeneratedAt).toLocaleString('pt-BR')}
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Filtros ativos:</span>
          {activeFilterChips.map((chip) => (
            <span key={chip} className="inline-flex rounded-full border border-cyan-200 bg-cyan-50 px-3 py-1 text-xs font-semibold text-cyan-800">
              {chip}
            </span>
          ))}
        </div>

        {data && (
          <div className="space-y-3 pt-1">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <label className="inline-flex items-center gap-2 text-sm font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={useFilteredDataForExport}
                  onChange={(e) => setUseFilteredDataForExport(e.target.checked)}
                />
                Usar os dados filtrados da tela na exportação XLSX
              </label>
              {exportAvailableColumns.length > 0 && (
                <div className="mt-2">
                  <p className="text-xs font-semibold text-slate-600 mb-2">Campos que vão aparecer no XLSX</p>
                  <div className="flex flex-wrap gap-2">
                    {exportAvailableColumns.map((column) => (
                      <label
                        key={column}
                        className="inline-flex items-center gap-2 rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-700"
                      >
                        <input
                          type="checkbox"
                          checked={selectedExportColumns.includes(column)}
                          onChange={() => toggleExportColumn(column)}
                        />
                        {prettifyKey(column)}
                      </label>
                    ))}
                  </div>
                  <div className="mt-2 flex gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedExportColumns(exportAvailableColumns)}
                      className="rounded-md border border-slate-300 px-2 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                    >
                      Marcar todos
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedExportColumns([])}
                      className="rounded-md border border-slate-300 px-2 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                    >
                      Limpar seleção
                    </button>
                  </div>
                </div>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              <button onClick={handleExportarXLSX} className="bg-emerald-600 text-white px-4 py-2 rounded-lg hover:bg-emerald-700 text-sm font-semibold shadow-sm">
                Exportar XLSX
              </button>
              <div className="rounded-lg border border-slate-300 bg-white px-3 py-2">
                <label className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  Template PDF
                </label>
                <select
                  value={pdfTemplate}
                  onChange={(e) => setPdfTemplate(e.target.value as 'operational' | 'director')}
                  className="w-full bg-transparent text-sm font-semibold text-slate-700 outline-none"
                  title="Layout do PDF"
                >
                  <option value="director">Diretoria (capa + executivo)</option>
                  <option value="operational">Operacional (enxuto)</option>
                </select>
              </div>
              <button onClick={handleExportarPDF} className="bg-rose-600 text-white px-4 py-2 rounded-lg hover:bg-rose-700 text-sm font-semibold shadow-sm">
                Exportar PDF
              </button>
            </div>
          </div>
        )}
      </section>

      {activeTab === 'executivo' && (
        <section className={`${card} space-y-3`}>
          <div>
            <h2 className="text-lg font-semibold text-slate-900">Resumo executivo</h2>
            <p className="text-sm text-slate-500">Visão rápida dos principais indicadores gerados a partir do último relatório.</p>
          </div>
          {executivoResumo ? (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {executivoResumo.map((cardItem) => (
                <div key={cardItem.label} className="rounded-lg border border-gray-200 bg-slate-50 p-3">
                  <p className="text-slate-500 text-sm">{cardItem.label}</p>
                  <p className="font-bold text-slate-900">{cardItem.value}</p>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-slate-500">Gere um relatório para visualizar o resumo executivo.</p>
          )}
        </section>
      )}

      {data && activeTab !== 'executivo' && (
        <section className={`${card} space-y-4`}>
          <div>
            <h2 className="text-lg font-semibold text-slate-900">Resultado do relatório</h2>
            <p className="text-sm text-slate-500">Pesquise, ordene e refine os registros antes de exportar os dados.</p>
          </div>

          {Array.isArray(data) && (
            <>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm">
              <div>
                <p className="text-slate-500">Registros filtrados</p>
                <p className="font-bold text-slate-900">{processedRows.totalRows}</p>
              </div>
              <div>
                <p className="text-slate-500">Página atual</p>
                <p className="font-bold text-slate-900">{processedRows.safePage} de {processedRows.totalPages}</p>
              </div>
              <div>
                <p className="text-slate-500">Itens na página</p>
                <p className="font-bold text-slate-900">{processedRows.rows.length}</p>
              </div>
              <div>
                <p className="text-slate-500">Ordenação</p>
                <p className="font-bold text-slate-900">{prettifyKey(sortColumn || defaultSortColumn)} · {sortDirection === 'asc' ? 'Crescente' : 'Decrescente'}</p>
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-5 gap-3 items-end">
              <div className="md:col-span-2">
                <label className={label}>Pesquisar na tabela</label>
                <input
                  value={tableSearch}
                  onChange={(e) => setTableSearch(e.target.value)}
                  className={input}
                  placeholder="Pedido, operador, categoria, valor..."
                />
              </div>
              <div>
                <label className={label}>Ordenar por</label>
                <select value={sortColumn} onChange={(e) => setSortColumn(e.target.value)} className={input}>
                  {tableColumns.map((column) => (
                    <option key={column} value={column}>
                      {prettifyKey(column)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={label}>Direção</label>
                <select value={sortDirection} onChange={(e) => setSortDirection(e.target.value as 'asc' | 'desc')} className={input}>
                  <option value="asc">Crescente</option>
                  <option value="desc">Decrescente</option>
                </select>
              </div>
              <div>
                <label className={label}>Itens por página</label>
                <select value={pageSize} onChange={(e) => setPageSize(Number(e.target.value) || 15)} className={input}>
                  <option value={10}>10</option>
                  <option value={15}>15</option>
                  <option value={25}>25</option>
                  <option value={50}>50</option>
                </select>
              </div>
            </div>
            </>
          )}

          {noResults && (
            <div className="rounded-md border border-yellow-300 bg-yellow-50 p-4 text-yellow-800">
              Nenhum dado encontrado para o período selecionado.
            </div>
          )}

          {activeTab === 'vendas' && renderVendasTable()}
          {activeTab === 'categorias' && renderCategoriasTable()}
          {activeTab === 'visitantes' && renderVisitantesTable()}
          {activeTab === 'tributario' && renderTributarioData()}
          {activeTab === 'operadores' && renderOperadoresTable()}
          {activeTab === 'operadorTurno' && renderOperadorTurnoTable()}
          {!['vendas', 'categorias', 'visitantes', 'tributario', 'operadores', 'operadorTurno'].includes(activeTab) &&
            renderGenericData()}

          {Array.isArray(data) && (
            <div className="mt-3 flex flex-wrap items-center gap-2 text-sm text-slate-600">
              <span>
                Mostrando {processedRows.rows.length} de {processedRows.totalRows} registros
              </span>
              <div className="ml-auto flex items-center gap-2">
                <button
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  disabled={processedRows.safePage <= 1}
                  className="rounded-md border border-slate-300 px-3 py-1 disabled:opacity-50"
                >
                  Anterior
                </button>
                <span>
                  Página {processedRows.safePage || 1} de {processedRows.totalPages || 1}
                </span>
                <button
                  onClick={() => setPage((p) => Math.min(processedRows.totalPages || 1, p + 1))}
                  disabled={(processedRows.safePage || 1) >= (processedRows.totalPages || 1)}
                  className="rounded-md border border-slate-300 px-3 py-1 disabled:opacity-50"
                >
                  Próxima
                </button>
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}


