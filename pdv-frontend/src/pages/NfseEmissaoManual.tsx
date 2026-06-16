import { useCallback, useEffect, useMemo, useState, useRef } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { apiUrl } from '../lib/apiBase';
import { CenteredNotice } from '../components/CenteredNotice';
import { exportCustomPdf, exportCustomXlsx } from '../lib/reportExport';
import { Link, useBeforeUnload } from 'react-router-dom';

type Notice = { type: 'success' | 'error' | 'info'; text: string } | null;
type NfseHistoryFilter = 'todas' | 'emitidas' | 'canceladas' | 'com_erro' | 'em_andamento' | 'teste_producao';
type NfsePreviewTab = 'nfse' | 'pessoas' | 'servico' | 'tributos';

type PendenteRow = {
  id: string;
  orderId: string;
  createdAt: string;
  order: {
    id: string;
    total: number;
    createdAt: string;
    items: Array<{
      ticketName: string;
      quantity: number;
      price: number;
    }>;
  };
};

type PendentesResponse = {
  total: number;
  vendas: PendenteRow[];
};

type NfseHistoryRow = {
  id: string;
  orderId: string;
  status: string;
  contingencia: boolean;
  errorLog?: string | null;
  createdAt: string;
  updatedAt: string;
  chaveAcesso?: string | null;
  numeroNfse?: string | null;
  numeroDfse?: string | null;
  dpsId?: string | null;
  serie?: string | null;
  numero?: string | null;
  ambiente?: string | null;
  hasXml: boolean;
  order?: {
    id: string;
    total: number;
    createdAt: string;
  } | null;
};

type NfseHistoryResponse = {
  success: boolean;
  total: number;
  notas: NfseHistoryRow[];
  error?: string;
};

type DadosResponse = {
  movimentacaoFiscal: {
    id: string;
    status: string;
    createdAt: string;
    updatedAt: string;
    errorLog?: string | null;
  };
  emissaoManualNfse: {
    pedidoId: string;
    dataVenda: string;
    statusPedido: string;
    valorTotal: number;
    cliente: {
      nome: string;
      email: string;
      documento: string;
      telefone: string;
    };
    itens: Array<{
      descricao: string;
      quantidade: number;
      valorUnitario: number;
      valorTotal: number;
      usosDisponiveis: number;
    }>;
    pagamentos: Array<{
      id: string;
      metodo: string;
      valor: number;
      status: string;
      transactionId: string;
      nsu: string;
      autorizacao: string;
    }>;
    observacoesSugeridas: string[];
  };
};

type ConsolidatedItem = {
  descricao: string;
  quantidade: number;
  valorTotal: number;
};

type NfseAutofillConfig = {
  ambiente: 'homologacao' | 'producao';
  prestadorCnpj: string;
  prestadorInscricaoMunicipal: string;
  prestadorInscricaoMunicipalCadastro: string;
  usarInscricaoMunicipalDoCadastro: boolean;
  prestadorUf: string;
  serie: string;
  proximoNumero: number;
};

type NfseMunicipalDefaults = {
  codigoMunicipio: string;
  codigoMunicipioPrestacao: string;
  codigoServicoMunicipio: string;
  itemListaServico: string;
  codigoTributacaoMunicipio: string;
  cnae: string;
  aliquotaPercentual: string;
};

const NFSE_DEFAULTS_STORAGE_KEY = 'nfse_municipal_defaults_v1';
const NFSE_ADN_PAYLOAD_STORAGE_KEY = 'nfse_adn_payload_v1';
const NFSE_AUTOFILL_STORAGE_KEY = 'nfse_autofill_config_v1';
const NFSE_ALLOW_ANON_TOMADOR_STORAGE_KEY = 'nfse_allow_anonymous_tomador_v1';
const NFSE_USE_COMPANY_IM_STORAGE_KEY = 'nfse_use_company_im_v1';

const card = 'bg-white border border-[#d6d6d6] rounded-sm';
const input =
  'w-full rounded-sm border border-[#cfcfcf] bg-white px-2.5 py-2 text-[13px] text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-[#7fbf7f] focus:ring-0';
const portalReadonlyField =
  'w-full rounded-sm border border-[#cfcfcf] bg-white px-2.5 py-2 text-[13px] text-slate-800';
const previewLabelMap: Record<string, string> = {
  versaoDps: 'Versão da DPS',
  serie: 'Série',
  numero: 'Número',
  dataEmissao: 'Data de emissão',
  competencia: 'Competência',
  ambiente: 'Ambiente gerador',
  municipioEmissor: 'Município emissor',
  cnpj: 'CNPJ',
  inscricaoMunicipal: 'Inscrição municipal',
  simplesNacional: 'Situação perante o Simples Nacional',
  regimeEspecial: 'Regime especial de tributação',
  telefone: 'Telefone',
  email: 'Email',
  documento: 'Documento',
  cnae: 'CNAE',
  codigoServicoMunicipio: 'Código de tributação municipal',
  itemListaServico: 'Item da lista de serviço',
  codigoTributacaoMunicipio: 'Código de tributação municipal',
  codigoMunicipioPrestacao: 'Município de incidência',
  valorServicos: 'Valor do serviço',
  baseCalculo: 'Base de cálculo',
  aliquota: 'Alíquota',
  aliquotaAplicada: 'Alíquota aplicada',
  valorIss: 'Valor do ISSQN',
  valorIssqn: 'Valor do ISSQN',
  valorLiquidoNfse: 'Valor líquido',
  valorLiquido: 'Valor líquido',
  codigoMunicipio: 'Município',
  descricao: 'Descrição',
  dtIni: 'Data de início',
  dtFim: 'Data de fim',
  end: 'Endereço',
  pAliq: 'Alíquota',
  vServ: 'Valor do serviço',
  valorServico: 'Valor do serviço',
  pTotTribFed: 'Tributos federais',
  pTotTribEst: 'Tributos estaduais',
  pTotTribMun: 'Tributos municipais',
  valorTotalTributos: 'Total aproximado dos tributos',
};

const formatPreviewKey = (key: string) => previewLabelMap[key] || key.replace(/([a-z])([A-Z])/g, '$1 $2');

function PortalReadonlyBlock({
  label,
  value,
  className = '',
  labelClassName = '',
  valueClassName = '',
}: {
  label: string;
  value?: string | number | null;
  className?: string;
  labelClassName?: string;
  valueClassName?: string;
}) {
  return (
    <div className={className}>
      <label className={`mb-1 block text-[12px] font-medium text-slate-700 ${labelClassName}`}>{label}</label>
      <div className={`${portalReadonlyField} ${valueClassName}`}>{value === null || value === undefined || value === '' ? '-' : String(value)}</div>
    </div>
  );
}

const formatDateTime = (value?: string | null) => {
  if (!value) return '-';
  const dt = new Date(value);
  if (Number.isNaN(dt.getTime())) return value;
  return dt.toLocaleString('pt-BR');
};

const formatMoney = (value?: number | null) => `R$ ${Number(value || 0).toFixed(2)}`;
const formatPlainAmount = (value?: number | null) => (value === null || value === undefined ? '-' : Number(value).toFixed(2));
const formatPlainPercent = (value?: number | null) => (value === null || value === undefined ? '-' : Number(value).toFixed(2));

const parsePreviewAmount = (value?: string | null): number | null => {
  if (!value || value === '-') return null;
  const text = String(value).trim().replace(/^R\$\s*/i, '');
  if (!text) return null;
  const normalized = text.includes(',') ? text.replace(/\./g, '').replace(',', '.') : text;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
};

const hasPlaceholderToken = (value: unknown): boolean => String(value ?? '').toUpperCase().includes('PREENCHER_');

const validateNfsePayloadForSubmit = (payload: unknown, options?: { allowAnonymousTomador?: boolean }): string[] => {
  const errors: string[] = [];
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return ['Payload inválido: estrutura principal deve ser um objeto JSON.'];
  }

  const root = payload as Record<string, unknown>;
  const dps = root.dps as Record<string, unknown> | undefined;
  if (!dps || typeof dps !== 'object' || Array.isArray(dps)) {
    return ['Payload inválido: nó "dps" é obrigatório.'];
  }

  const prestador = dps.prestador as Record<string, unknown> | undefined;
  const tomador = dps.tomador as Record<string, unknown> | undefined;
  const servico = dps.servico as Record<string, unknown> | undefined;

  const requiredChecks: Array<{ label: string; value: unknown }> = [
    { label: 'dps.id', value: dps.id },
    { label: 'dps.serie', value: dps.serie },
    { label: 'dps.numero', value: dps.numero },
    { label: 'dps.dataEmissao', value: dps.dataEmissao },
    { label: 'dps.competencia', value: dps.competencia },
    { label: 'dps.prestador.cpfCnpj', value: prestador?.cpfCnpj },
    { label: 'dps.prestador.codigoMunicipio', value: prestador?.codigoMunicipio },
    ...(options?.allowAnonymousTomador ? [] : [{ label: 'dps.tomador.cpfCnpj', value: tomador?.cpfCnpj }]),
    { label: 'dps.tomador.razaoNome', value: tomador?.razaoNome },
    { label: 'dps.servico.codigoServicoMunicipio', value: servico?.codigoServicoMunicipio },
    { label: 'dps.servico.itemListaServico', value: servico?.itemListaServico },
    { label: 'dps.servico.cnae', value: servico?.cnae },
    { label: 'dps.servico.codigoMunicipioPrestacao', value: servico?.codigoMunicipioPrestacao },
    { label: 'dps.servico.valorServicos', value: servico?.valorServicos },
  ];

  for (const check of requiredChecks) {
    const text = String(check.value ?? '').trim();
    if (!text || hasPlaceholderToken(text)) errors.push(`Campo obrigatório pendente: ${check.label}`);
  }

  const numericFields: Array<{ label: string; value: unknown }> = [
    { label: 'dps.servico.valorServicos', value: servico?.valorServicos },
    { label: 'dps.servico.baseCalculo', value: servico?.baseCalculo },
    { label: 'dps.servico.valorLiquidoNfse', value: servico?.valorLiquidoNfse },
  ];
  for (const field of numericFields) {
    const n = Number(field.value);
    if (!Number.isFinite(n) || n < 0) errors.push(`Campo numérico inválido: ${field.label}`);
  }

  return errors;
};

const toDateOnly = (date: Date): string => {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

type NfsePreviewData = {
  identificacao: {
    versaoDps: string;
    serie: string;
    numero: string;
    dataEmissao: string;
    competencia: string;
    ambiente: string;
    municipioEmissor: string;
  };
  emitente: Record<string, string>;
  tomador: Record<string, string>;
  servico: Record<string, string>;
  atividadeEvento: Record<string, string>;
  tributos: Record<string, string>;
};

const getPreviewLabelForMunicipio = (codigo: string): string => {
  return codigo || '-';
};

const parsePreviewXml = (xml: string): NfsePreviewData | null => {
  if (!xml.trim() || typeof DOMParser === 'undefined') return null;
  try {
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    const q = (tag: string) => doc.getElementsByTagName(tag)[0]?.textContent?.trim() || '';
    const attr = (tag: string, name: string) => doc.getElementsByTagName(tag)[0]?.getAttribute(name)?.trim() || '';
    const ambiente = q('tpAmb') === '1' ? 'Produção' : q('tpAmb') === '2' ? 'Homologação' : '-';
    const municipioEmissor = q('cLocEmi');
    const pAliq = q('pAliq');
    const vServ = q('vServ');

    return {
      identificacao: {
        versaoDps: attr('DPS', 'versao') || '-',
        serie: q('serie') || '-',
        numero: q('nDPS') || '-',
        dataEmissao: q('dhEmi') || '-',
        competencia: q('dCompet') || '-',
        ambiente,
        municipioEmissor: getPreviewLabelForMunicipio(municipioEmissor),
      },
      emitente: {
        cnpj: q('CNPJ') || '-',
        inscricaoMunicipal: q('IM') || '-',
        simplesNacional: q('opSimpNac') === '3' ? 'Simples Nacional' : 'Não Optante',
        regimeEspecial: q('regEspTrib') || '0',
        telefone: q('fone') || '-',
        email: q('email') || '-',
      },
      tomador: {
        documento: q('CPF') || q('CNPJ') || '-',
        nome: q('xNome') || '-',
        telefone: doc.getElementsByTagName('toma')[0]?.getElementsByTagName('fone')[0]?.textContent?.trim() || '-',
        email: doc.getElementsByTagName('toma')[0]?.getElementsByTagName('email')[0]?.textContent?.trim() || '-',
        municipio: getPreviewLabelForMunicipio(doc.getElementsByTagName('toma')[0]?.getElementsByTagName('cMun')[0]?.textContent?.trim() || ''),
        cep: doc.getElementsByTagName('toma')[0]?.getElementsByTagName('CEP')[0]?.textContent?.trim() || '-',
      },
      servico: {
        codigoTributacaoNacional: q('cTribNac') || '-',
        codigoTributacaoMunicipal: q('cTribMun') || '-',
        codigoNbs: q('cNBS') || '-',
        descricao: q('xDescServ') || '-',
        municipioIncidencia: getPreviewLabelForMunicipio(doc.getElementsByTagName('locPrest')[0]?.getElementsByTagName('cLocPrestacao')[0]?.textContent?.trim() || ''),
        infoComplementar: q('xInfComp') || '-',
      },
      atividadeEvento: {
        nome: q('xNome') || '-',
        dataInicio: q('dtIni') || '-',
        dataFim: q('dtFim') || '-',
        endereco: [q('xLgr'), q('nro'), q('xBairro'), q('CEP')].filter(Boolean).join(', ') || '-',
      },
      tributos: {
        tributacaoIssqn: q('tribISSQN') || '-',
        retencaoIssqn: q('tpRetISSQN') || '-',
        aliquotaIssqn: pAliq || '-',
        valorServico: vServ || '-',
        baseCalculo: q('vBC') || '-',
        aliquotaAplicada: q('pAliqAplic') || pAliq || '-',
        valorIssqn: q('vISSQN') || '-',
        valorLiquido: q('vLiq') || '-',
        valorTotalTributos: q('vTotTrib') || '-',
        pisBase: q('vBCPisCofins') || '-',
        pisAliquota: q('pAliqPis') || '-',
        cofinsAliquota: q('pAliqCofins') || '-',
        valorPis: q('vPis') || '-',
        valorCofins: q('vCofins') || '-',
        totalFederal: q('pTotTribFed') || '-',
        totalEstadual: q('pTotTribEst') || '-',
        totalMunicipal: q('pTotTribMun') || '-',
      },
    };
  } catch {
    return null;
  }
};

type NfsePageMode = 'operacao' | 'diagnostico' | 'emitidas' | 'cancelamento';

function NfseEmissaoBase({ mode = 'operacao' }: { mode?: NfsePageMode }) {
  const isDiagnosticMode = mode === 'diagnostico';
  const isHistoryMode = mode === 'emitidas';
  const isCancelMode = mode === 'cancelamento';
  const { token, logout } = useAuth();
  const [notice, setNotice] = useState<Notice>(null);
  const [loadingList, setLoadingList] = useState(false);
  const [query, setQuery] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [activePreset, setActivePreset] = useState<'custom' | 'today' | '7d' | '30d'>('custom');
  const [rows, setRows] = useState<PendenteRow[]>([]);
  const [historyRows, setHistoryRows] = useState<NfseHistoryRow[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [historyFilter, setHistoryFilter] = useState<NfseHistoryFilter>('todas');
  const [historyQuery, setHistoryQuery] = useState('');
  const [previewTab, setPreviewTab] = useState<NfsePreviewTab>('nfse');
  const [previewXml, setPreviewXml] = useState('');
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [selectedMovId, setSelectedMovId] = useState('');
  const [selectedMovIds, setSelectedMovIds] = useState<string[]>([]);
  const [details, setDetails] = useState<DadosResponse | null>(null);
  const [batchPreviewLoading, setBatchPreviewLoading] = useState(false);
  const [batchPreviewError, setBatchPreviewError] = useState<string>('');
  const [batchPreviewItems, setBatchPreviewItems] = useState<ConsolidatedItem[]>([]);
  const [exportingXlsx, setExportingXlsx] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [adnPayload, setAdnPayload] = useState('');
  const [adnContentType, setAdnContentType] = useState<'application/json'>('application/json');
  const [adnSubmitting, setAdnSubmitting] = useState(false);
  const [adnResponse, setAdnResponse] = useState('');
  const [dpsXmlRaw, setDpsXmlRaw] = useState('');
  const [encodingDpsXml, setEncodingDpsXml] = useState(false);
  const [consultaChave, setConsultaChave] = useState('');
  const [consultaDpsId, setConsultaDpsId] = useState('');
  const [adnConsultando, setAdnConsultando] = useState(false);
  const [cancelChaveAcesso, setCancelChaveAcesso] = useState('');
  const [cancelEventoPayload, setCancelEventoPayload] = useState('');
  const [cancelMotivo, setCancelMotivo] = useState('');
  const [cancelandoNfse, setCancelandoNfse] = useState(false);
  const [payloadValidationErrors, setPayloadValidationErrors] = useState<string[]>([]);
  const [exportingAdnJson, setExportingAdnJson] = useState(false);
  const [exportingAdnXml, setExportingAdnXml] = useState(false);
  const [allowAnonymousTomador, setAllowAnonymousTomador] = useState(false);
  const [nfseDraftDirty, setNfseDraftDirty] = useState(false);
  const [operationalReviewSignature, setOperationalReviewSignature] = useState<string | null>(null);
  const [selectionSectionOpen, setSelectionSectionOpen] = useState(false);
  const [operationalStage, setOperationalStage] = useState<'idle' | 'selection' | 'preview'>('idle');
  const buildPayloadBaseRef = useRef<((ids: string[]) => unknown) | null>(null);
  const [municipalDefaults, setMunicipalDefaults] = useState<NfseMunicipalDefaults>({
    codigoMunicipio: '',
    codigoMunicipioPrestacao: '',
    codigoServicoMunicipio: '',
    itemListaServico: '',
    codigoTributacaoMunicipio: '',
    cnae: '',
    aliquotaPercentual: '',
  });
  const [nfseAutofillConfig, setNfseAutofillConfig] = useState<NfseAutofillConfig>({
    ambiente: 'homologacao',
    prestadorCnpj: '',
    prestadorInscricaoMunicipal: '',
    prestadorInscricaoMunicipalCadastro: '',
    usarInscricaoMunicipalDoCadastro: true,
    prestadorUf: '',
    serie: '900',
    proximoNumero: 1,
  });

  const notify = (type: 'success' | 'error' | 'info', text: string) => {
    setNotice({ type, text });
    window.setTimeout(() => setNotice(null), 6000);
  };

  const persistNextNumero = useCallback(async (nextNumero: number) => {
    if (!token) return;
    try {
      await fetch(apiUrl('/api/settings/operational'), {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(
          nfseAutofillConfig.ambiente === 'producao'
            ? { nfseProximoNumeroProd: nextNumero }
            : { nfseProximoNumeroHomolog: nextNumero }
        ),
      });
    } catch {
      // Não bloqueia o fluxo se falhar apenas a persistência do próximo número.
    }
  }, [nfseAutofillConfig.ambiente, token]);

  const advanceNextNumero = useCallback(async () => {
    const nextNumero = Math.max(1, (nfseAutofillConfig.proximoNumero || 1) + 1);
    setNfseAutofillConfig((prev) => ({ ...prev, proximoNumero: nextNumero }));
    await persistNextNumero(nextNumero);
    return nextNumero;
  }, [nfseAutofillConfig.proximoNumero, persistNextNumero]);

  const hasUnsavedNfseDraft = !isDiagnosticMode && !isHistoryMode && !isCancelMode && nfseDraftDirty;

  useBeforeUnload(
    useCallback(
      (event) => {
        if (!hasUnsavedNfseDraft) return;
        event.preventDefault();
        event.returnValue = '';
      },
      [hasUnsavedNfseDraft],
    ),
  );

  useEffect(() => {
    if (!hasUnsavedNfseDraft) return;

    const handleDocumentClick = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      const anchor = target?.closest('a[href]') as HTMLAnchorElement | null;
      if (!anchor) return;

      const href = anchor.getAttribute('href') || '';
      if (!href || href.startsWith('#') || href.startsWith('javascript:')) return;

      const url = new URL(anchor.href, window.location.href);
      if (url.origin !== window.location.origin) return;
      if (url.pathname === window.location.pathname && url.search === window.location.search && url.hash === window.location.hash) {
        return;
      }

      const shouldLeave = window.confirm(
        'Você está com uma NFS-e em preenchimento. Se sair agora, as informações não salvas serão perdidas. Deseja continuar?',
      );
      if (!shouldLeave) {
        event.preventDefault();
        event.stopPropagation();
      }
    };

    document.addEventListener('click', handleDocumentClick, true);
    return () => document.removeEventListener('click', handleDocumentClick, true);
  }, [hasUnsavedNfseDraft]);

  const applyPresetRange = (preset: 'today' | '7d' | '30d') => {
    const end = new Date();
    const start = new Date(end);
    if (preset === '7d') start.setDate(end.getDate() - 6);
    if (preset === '30d') start.setDate(end.getDate() - 29);
    setStartDate(toDateOnly(start));
    setEndDate(toDateOnly(end));
    setActivePreset(preset);
  };

  const loadList = useCallback(async () => {
    if (!token) return;
    setLoadingList(true);
    try {
      const response = await fetch(apiUrl('/fiscal/pendentes-nfse'), {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (response.status === 401) {
        logout();
        return;
      }
      const data = (await response.json()) as PendentesResponse & { error?: string };
      if (!response.ok) throw new Error(data.error || 'Falha ao carregar pendências de NFS-e.');
      setRows(Array.isArray(data.vendas) ? data.vendas : []);
    } catch (error) {
      notify('error', (error as Error).message);
    } finally {
      setLoadingList(false);
    }
  }, [logout, token]);

  const loadHistory = useCallback(async () => {
    if (!token) return;
    setLoadingHistory(true);
    try {
      const response = await fetch(apiUrl('/fiscal/nfse/historico'), {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (response.status === 401) {
        logout();
        return;
      }
      const data = (await response.json()) as NfseHistoryResponse;
      if (!response.ok || !data.success) {
        throw new Error(data.error || 'Falha ao carregar o histórico da NFS-e.');
      }
      setHistoryRows(Array.isArray(data.notas) ? data.notas : []);
    } catch (error) {
      notify('error', (error as Error).message);
    } finally {
      setLoadingHistory(false);
    }
  }, [logout, token]);

  const loadPayloadPreview = useCallback(async (payloadToPreview: unknown) => {
    if (!token) return;
    setLoadingPreview(true);
    try {
      const response = await fetch(apiUrl('/fiscal/nfse/adn/preview'), {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          payload: payloadToPreview,
          contentType: 'application/json',
        }),
      });
      if (response.status === 401) {
        logout();
        return;
      }
      const data = (await response.json()) as { success?: boolean; error?: string; xml?: string };
      if (!response.ok || !data.success || !data.xml) {
        throw new Error(data.error || 'Falha ao gerar a pré-visualização da NFS-e.');
      }
      setPreviewXml(data.xml);
    } catch (error) {
      notify('error', (error as Error).message);
    } finally {
      setLoadingPreview(false);
    }
  }, [logout, token]);

  const loadDetails = useCallback(
    async (movimentacaoId: string) => {
      if (!token || !movimentacaoId) return;
      try {
        const response = await fetch(apiUrl(`/fiscal/pendentes-nfse/${movimentacaoId}/dados`), {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (response.status === 401) {
          logout();
          return;
        }
        const data = (await response.json()) as DadosResponse & { error?: string };
        if (!response.ok) throw new Error(data.error || 'Falha ao carregar detalhes da emissão.');
        setDetails(data);
      } catch (error) {
        setDetails(null);
        notify('error', (error as Error).message);
      }
    },
    [logout, token],
  );

  const filteredRows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter((row) => {
      if (startDate || endDate) {
        const rowDate = new Date(row.createdAt);
        const rowKey = Number.isNaN(rowDate.getTime()) ? '' : rowDate.toISOString().slice(0, 10);
        if (startDate && rowKey < startDate) return false;
        if (endDate && rowKey > endDate) return false;
      }
      if (!q) return true;
      const fields = [
        row.id,
        row.orderId,
        row.order?.id,
        ...row.order.items.map((item) => item.ticketName),
      ]
        .join(' ')
        .toLowerCase();
      return fields.includes(q);
    });
  }, [query, rows, startDate, endDate]);

  const historySummary = useMemo(() => {
    let emitidas = 0;
    let canceladas = 0;
    let comErro = 0;
    let emAndamento = 0;
    let testeProducao = 0;
    for (const row of historyRows) {
      const status = String(row.status || '').toUpperCase();
      const isCanceled = status.includes('CANCEL');
      const isIssued = Boolean(row.chaveAcesso || status === 'ENVIADO');
      const isProductionTest = String(row.ambiente || '').toUpperCase().includes('PRODUCAO') && String(row.serie || '').trim() === '900';
      if (isProductionTest) testeProducao += 1;
      if (isCanceled) canceladas += 1;
      else if (isIssued) emitidas += 1;
      else if (row.errorLog) comErro += 1;
      else emAndamento += 1;
    }
    return { emitidas, canceladas, comErro, emAndamento, testeProducao };
  }, [historyRows]);

  const filteredHistoryRows = useMemo(() => {
    const query = historyQuery.trim().toLowerCase();
    return historyRows.filter((row) => {
      const status = String(row.status || '').toUpperCase();
      const isCanceled = status.includes('CANCEL');
      const isIssued = Boolean(row.chaveAcesso || status === 'ENVIADO');
      const hasError = Boolean(row.errorLog);
      const isProductionTest = String(row.ambiente || '').toUpperCase().includes('PRODUCAO') && String(row.serie || '').trim() === '900';

      if (query) {
        const haystack = [
          row.id,
          row.orderId,
          row.chaveAcesso,
          row.numeroNfse,
          row.numeroDfse,
          row.dpsId,
          row.serie,
          row.numero,
          row.ambiente,
          row.errorLog,
          row.order?.id,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(query)) return false;
      }

      if (historyFilter === 'emitidas') return isIssued && !isCanceled;
      if (historyFilter === 'canceladas') return isCanceled;
      if (historyFilter === 'com_erro') return hasError && !isCanceled;
      if (historyFilter === 'em_andamento') return !isIssued && !hasError && !isCanceled;
      if (historyFilter === 'teste_producao') return isProductionTest;
      return true;
    });
  }, [historyFilter, historyQuery, historyRows]);

  const historyByMovId = useMemo(() => {
    const map = new Map<string, NfseHistoryRow>();
    for (const row of historyRows) {
      map.set(row.id, row);
    }
    return map;
  }, [historyRows]);

  const parsedPreview = useMemo(() => parsePreviewXml(previewXml), [previewXml]);

  const getHistoryBadgeClasses = (row: NfseHistoryRow) => {
    const status = String(row.status || '').toUpperCase();
    if (status.includes('CANCEL')) {
      return 'border-slate-300 bg-slate-100 text-slate-700';
    }
    if (row.chaveAcesso || row.status === 'ENVIADO') {
      return 'border-emerald-200 bg-emerald-50 text-emerald-700';
    }
    if (row.errorLog) {
      return 'border-rose-200 bg-rose-50 text-rose-700';
    }
    return 'border-amber-200 bg-amber-50 text-amber-700';
  };

  const getHistoryLabel = (row: NfseHistoryRow) => {
    const status = String(row.status || '').toUpperCase();
    if (status.includes('CANCEL')) return 'Cancelada';
    if (row.chaveAcesso || row.status === 'ENVIADO') return 'Emitida';
    if (row.errorLog) return 'Com erro';
    return row.status || 'Em processamento';
  };

  const isProductionTestNote = (row: NfseHistoryRow) =>
    String(row.ambiente || '').toUpperCase().includes('PRODUCAO') && String(row.serie || '').trim() === '900';

  const getPendingFiscalBadge = (movId: string) => {
    const row = historyByMovId.get(movId);
    if (!row) return null;
    const status = String(row.status || '').toUpperCase();
    if (status.includes('CANCEL')) {
      return { label: 'Cancelada', className: 'border-slate-300 bg-slate-100 text-slate-700' };
    }
    if (isProductionTestNote(row)) {
      return { label: 'Teste em produção', className: 'border-fuchsia-200 bg-fuchsia-50 text-fuchsia-700' };
    }
    if (row.chaveAcesso || status === 'ENVIADO') {
      return { label: 'Emitida', className: 'border-emerald-200 bg-emerald-50 text-emerald-700' };
    }
    if (row.errorLog) {
      return { label: 'Com erro', className: 'border-rose-200 bg-rose-50 text-rose-700' };
    }
    return { label: 'Em andamento', className: 'border-amber-200 bg-amber-50 text-amber-700' };
  };

  const handleSelect = (movId: string) => {
    setSelectedMovId(movId);
    void loadDetails(movId);
  };

  const isSelected = (movId: string) => selectedMovIds.includes(movId);

  const toggleSelection = (movId: string) => {
    setSelectedMovIds((current) => {
      return current.includes(movId) ? current.filter((id) => id !== movId) : [...current, movId];
    });
  };

  const toggleSelectAllFiltered = () => {
    const filteredIds = filteredRows.map((row) => row.id);
    const allSelected = filteredIds.length > 0 && filteredIds.every((id) => selectedMovIds.includes(id));
    if (allSelected) {
      setSelectedMovIds((current) => {
        return current.filter((id) => !filteredIds.includes(id));
      });
      return;
    }
    setSelectedMovIds((current) => {
      return Array.from(new Set([...current, ...filteredIds]));
    });
  };

  const selectedRows = useMemo(() => {
    const ids = selectedMovIds.length > 0 ? selectedMovIds : selectedMovId ? [selectedMovId] : [];
    const set = new Set(ids);
    return rows.filter((row) => set.has(row.id));
  }, [rows, selectedMovId, selectedMovIds]);

  const selectedTotal = useMemo(
    () => selectedRows.reduce((sum, row) => sum + Number(row.order?.total || 0), 0),
    [selectedRows],
  );
  const prestadorInscricaoMunicipalExibida = nfseAutofillConfig.usarInscricaoMunicipalDoCadastro
    ? nfseAutofillConfig.prestadorInscricaoMunicipalCadastro
    : nfseAutofillConfig.prestadorInscricaoMunicipal;
  const ignorePrestadorImRequirement =
    !nfseAutofillConfig.usarInscricaoMunicipalDoCadastro && !prestadorInscricaoMunicipalExibida;
  const payloadValidationErrorsEffective = useMemo(
    () =>
      payloadValidationErrors.filter(
        (err) => !(ignorePrestadorImRequirement && err.includes('dps.prestador.inscricaoMunicipal')),
      ),
    [ignorePrestadorImRequirement, payloadValidationErrors],
  );
  const previewValorServicoNumber = parsePreviewAmount(parsedPreview?.servico.valorServico) ?? selectedTotal;
  const previewBaseCalculoNumber = parsePreviewAmount(parsedPreview?.tributos.baseCalculo) ?? previewValorServicoNumber;
  const previewAliquotaAplicadaNumber =
    parsePreviewAmount(parsedPreview?.tributos.aliquotaAplicada) ??
    parsePreviewAmount(parsedPreview?.tributos.aliquotaIssqn) ??
    parsePreviewAmount(municipalDefaults.aliquotaPercentual) ??
    0;
  const previewValorIssqnNumber =
    parsePreviewAmount(parsedPreview?.tributos.valorIssqn) ??
    Number(((previewBaseCalculoNumber * previewAliquotaAplicadaNumber) / 100).toFixed(2));
  const previewValorLiquidoNumber = parsePreviewAmount(parsedPreview?.tributos.valorLiquido) ?? previewValorServicoNumber;
  const previewTotalTributosNumber =
    parsePreviewAmount(parsedPreview?.tributos.valorTotalTributos) ??
    Number(
      (((previewBaseCalculoNumber || 0) * (
        (parsePreviewAmount(parsedPreview?.tributos.totalFederal) ?? 0) +
        (parsePreviewAmount(parsedPreview?.tributos.totalEstadual) ?? 0) +
        (parsePreviewAmount(parsedPreview?.tributos.totalMunicipal) ?? 0)
      )) / 100).toFixed(2),
    );

  const previewValorServico = formatMoney(previewValorServicoNumber);
  const previewValorServicoFallback = Boolean(parsedPreview && parsedPreview.servico.valorServico === '-');
  const previewBaseCalculo = formatMoney(previewBaseCalculoNumber);
  const previewBaseCalculoPlain = formatPlainAmount(previewBaseCalculoNumber);
  const previewAliquotaAplicadaPlain = formatPlainPercent(previewAliquotaAplicadaNumber);
  const previewValorIssqn = formatMoney(previewValorIssqnNumber);
  const previewValorIssqnPlain = formatPlainAmount(previewValorIssqnNumber);
  const previewValorLiquido = formatMoney(previewValorLiquidoNumber);
  const previewValorLiquidoPlain = formatPlainAmount(previewValorLiquidoNumber);
  const previewTotalTributos = formatMoney(previewTotalTributosNumber);
  const previewTotalTributosPlain = formatPlainAmount(previewTotalTributosNumber);
  const previewTributosDisplay = useMemo(() => {
    if (!parsedPreview) return null;
    return {
      ...parsedPreview.tributos,
      aliquotaIssqn:
        parsedPreview.tributos.aliquotaIssqn === '-' ? previewAliquotaAplicadaPlain : parsedPreview.tributos.aliquotaIssqn,
      valorServico:
        parsedPreview.tributos.valorServico === '-' ? formatPlainAmount(previewValorServicoNumber) : parsedPreview.tributos.valorServico,
      baseCalculo: parsedPreview.tributos.baseCalculo === '-' ? previewBaseCalculoPlain : parsedPreview.tributos.baseCalculo,
      aliquotaAplicada:
        parsedPreview.tributos.aliquotaAplicada === '-' ? previewAliquotaAplicadaPlain : parsedPreview.tributos.aliquotaAplicada,
      valorIssqn: parsedPreview.tributos.valorIssqn === '-' ? previewValorIssqnPlain : parsedPreview.tributos.valorIssqn,
      valorLiquido: parsedPreview.tributos.valorLiquido === '-' ? previewValorLiquidoPlain : parsedPreview.tributos.valorLiquido,
      valorTotalTributos:
        parsedPreview.tributos.valorTotalTributos === '-' ? previewTotalTributosPlain : parsedPreview.tributos.valorTotalTributos,
    };
  }, [
    parsedPreview,
    previewAliquotaAplicadaPlain,
    previewBaseCalculoPlain,
    previewTotalTributosPlain,
    previewValorIssqnPlain,
    previewValorLiquidoPlain,
    previewValorServicoNumber,
  ]);

  const operationalDraftSignature = useMemo(() => {
    const selectedIds = selectedRows.map((row) => row.id).join('|');
    return [
      selectedIds,
      selectedTotal.toFixed(2),
      nfseAutofillConfig.ambiente,
      nfseAutofillConfig.serie || '-',
      String(nfseAutofillConfig.proximoNumero || 1),
      adnContentType.trim(),
      adnPayload.trim(),
    ].join('::');
  }, [
    adnContentType,
    adnPayload,
    nfseAutofillConfig.ambiente,
    nfseAutofillConfig.proximoNumero,
    nfseAutofillConfig.serie,
    selectedRows,
    selectedTotal,
  ]);

  const operationalPayloadReview = useMemo(() => {
    const reviewed = operationalReviewSignature === operationalDraftSignature;
    const baseReview = {
      selectedCount: selectedRows.length,
      total: selectedTotal,
      ambiente: nfseAutofillConfig.ambiente,
      serie: nfseAutofillConfig.serie || '-',
      proximoNumero: nfseAutofillConfig.proximoNumero || 1,
      ready: false,
      reviewed,
      issues: [] as string[],
    };

    if (selectedRows.length === 0) {
      return {
        ...baseReview,
        issues: ['Selecione ao menos uma venda para liberar a revisão e o envio.'],
      };
    }

    if (payloadValidationErrorsEffective.length > 0) {
      return {
        ...baseReview,
        issues: payloadValidationErrorsEffective,
      };
    }

    const payloadText = adnPayload.trim();
    if (!payloadText) {
      return {
        ...baseReview,
        issues: ['Gere o espelho antes de transmitir.'],
      };
    }

    try {
      const payload = JSON.parse(payloadText);
      const issues = validateNfsePayloadForSubmit(payload, { allowAnonymousTomador }).filter(
        (err) => !(ignorePrestadorImRequirement && err.includes('dps.prestador.inscricaoMunicipal')),
      );
      if (!reviewed) {
        issues.push('Confirmação manual pendente: clique em "Marcar como revisado" antes de transmitir.');
      }
      return {
        ...baseReview,
        issues,
        reviewed,
        ready: issues.length === 0 && reviewed && selectedRows.length > 0,
      };
    } catch {
      return {
        ...baseReview,
        issues: ['O payload atual não está em formato JSON válido.'],
      };
    }
  }, [
    adnPayload,
    allowAnonymousTomador,
    operationalDraftSignature,
    nfseAutofillConfig.ambiente,
    nfseAutofillConfig.proximoNumero,
    nfseAutofillConfig.serie,
    payloadValidationErrorsEffective,
    selectedRows.length,
    selectedTotal,
    operationalReviewSignature,
    ignorePrestadorImRequirement,
  ]);

  const operationalChecklist = useMemo(
    () => [
      {
        step: '1',
        title: 'Seleção de lote e pendências',
        detail: `Lote atual com ${operationalPayloadReview.selectedCount} venda(s) e total de ${formatMoney(operationalPayloadReview.total)}.`,
        done: operationalPayloadReview.selectedCount > 0,
      },
      {
        step: '2',
        title: 'Atualizar espelho',
        detail: parsedPreview
          ? 'Espelho gerado com identificação, pessoas, serviço e tributos prontos para revisão.'
          : 'Gere ou atualize o espelho para revisar os campos antes do envio.',
        done: Boolean(parsedPreview) && operationalPayloadReview.issues.length === 0 && operationalPayloadReview.reviewed,
      },
      {
        step: '3',
        title: 'Emitir NFS-e',
        detail: operationalPayloadReview.ready
          ? 'Tudo conferido e revisão confirmada. O envio está liberado para transmissão.'
          : 'Somente envie após revisar a prévia e confirmar a etapa 2.',
        done: operationalPayloadReview.ready,
      },
    ],
    [operationalPayloadReview, parsedPreview],
  );

  const operationalProgress = useMemo(() => {
    const doneCount = operationalChecklist.filter((item) => item.done).length;
    return {
      doneCount,
      totalCount: operationalChecklist.length,
      percent: Math.round((doneCount / Math.max(operationalChecklist.length, 1)) * 100),
    };
  }, [operationalChecklist]);

  const openSelectionSection = useCallback(() => {
    setNfseDraftDirty(true);
    setOperationalStage('selection');
    setSelectionSectionOpen(true);
    window.setTimeout(() => {
      const details = document.getElementById('nfse-selection-details') as HTMLDetailsElement | null;
      details?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 0);
    window.setTimeout(() => {
      const target = document.getElementById('nfse-selection-search') as HTMLInputElement | null;
      target?.focus();
    }, 120);
  }, []);

  const openPreviewSection = useCallback(() => {
    const ids = selectedMovIds.length > 0 ? selectedMovIds : selectedMovId ? [selectedMovId] : [];
    if (ids.length === 0) {
      notify('error', 'Selecione ao menos uma venda para gerar a prévia da NFS-e.');
      return;
    }
    const buildPayloadBaseCurrent = buildPayloadBaseRef.current;
    if (!buildPayloadBaseCurrent) {
      notify('error', 'Não foi possível montar a prévia agora. Tente novamente.');
      return;
    }
    setNfseDraftDirty(true);
    setOperationalStage('preview');
    const payloadBase = buildPayloadBaseCurrent(ids);
    setAdnContentType('application/json');
    setAdnPayload(JSON.stringify(payloadBase, null, 2));
    setPayloadValidationErrors([]);
    void loadPayloadPreview(payloadBase);
    setPreviewTab('nfse');
    window.setTimeout(() => {
      const target = document.getElementById('nfse-preview-section');
      target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 100);
  }, [loadPayloadPreview, notify, selectedMovId, selectedMovIds]);

  const continueToPreviewSection = useCallback(() => {
    const ids = selectedMovIds.length > 0 ? selectedMovIds : selectedMovId ? [selectedMovId] : [];
    if (ids.length === 0) {
      notify('error', 'Selecione ao menos uma venda antes de continuar para a prévia.');
      return;
    }
    const buildPayloadBaseCurrent = buildPayloadBaseRef.current;
    if (!buildPayloadBaseCurrent) {
      notify('error', 'Não foi possível montar a prévia agora. Tente novamente.');
      return;
    }
    setNfseDraftDirty(true);
    setOperationalStage('preview');
    setSelectionSectionOpen(false);
    const payloadBase = buildPayloadBaseCurrent(ids);
    setAdnContentType('application/json');
    setAdnPayload(JSON.stringify(payloadBase, null, 2));
    setPayloadValidationErrors([]);
    void loadPayloadPreview(payloadBase);
    setPreviewTab('nfse');
    window.setTimeout(() => {
      const target = document.getElementById('nfse-preview-section');
      target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 100);
  }, [loadPayloadPreview, notify, selectedMovId, selectedMovIds]);

  const diagnosticChecklist = useMemo(
    () => [
      {
        step: '1',
        title: 'Escolher o formato',
        detail: 'JSON para emissão automática ou XML assinado para conversão técnica.',
        done: Boolean(adnContentType),
      },
      {
        step: '2',
        title: 'Colar o payload correto',
        detail: adnPayload.trim()
          ? 'Payload carregado. Revise a estrutura antes de transmitir.'
          : 'Cole o JSON ou o XML da DPS para permitir a análise.',
        done: Boolean(adnPayload.trim()),
      },
      {
        step: '3',
        title: 'Transmitir ou consultar',
        detail: payloadValidationErrors.length === 0
          ? 'Sem pendências imediatas. Use os botões para enviar, consultar ou exportar.'
          : 'Corrija as pendências exibidas antes de transmitir.',
        done: payloadValidationErrors.length === 0 && Boolean(adnPayload.trim()),
      },
    ],
    [adnContentType, adnPayload, payloadValidationErrors],
  );

  const diagnosticProgress = useMemo(() => {
    const doneCount = diagnosticChecklist.filter((item) => item.done).length;
    return {
      doneCount,
      totalCount: diagnosticChecklist.length,
      percent: Math.round((doneCount / Math.max(diagnosticChecklist.length, 1)) * 100),
    };
  }, [diagnosticChecklist]);

  const jumpToDiagnosticStep = useCallback((step: 1 | 2 | 3) => {
    const targets: Record<1 | 2 | 3, string> = {
      1: 'nfse-diagnostic-format',
      2: 'nfse-diagnostic-payload',
      3: 'nfse-diagnostic-actions',
    };
    const target = document.getElementById(targets[step]);
    target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    if (step === 2) {
      const payload = document.getElementById('nfse-diagnostic-payload-textarea') as HTMLTextAreaElement | null;
      window.setTimeout(() => payload?.focus(), 150);
    }
  }, []);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(NFSE_AUTOFILL_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Partial<NfseAutofillConfig>;
      setNfseAutofillConfig((prev) => ({
        ...prev,
        ...parsed,
      }));
    } catch {
      // no-op
    }
  }, []);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(NFSE_ALLOW_ANON_TOMADOR_STORAGE_KEY);
      if (!raw) return;
      setAllowAnonymousTomador(raw === 'true');
    } catch {
      // no-op
    }
  }, []);

  useEffect(() => {
    const loadAutofillConfig = async () => {
      if (!token) return;
      try {
        const useCompanyIm = (() => {
          try {
            const raw = localStorage.getItem(NFSE_USE_COMPANY_IM_STORAGE_KEY);
            if (raw === 'false') return false;
            if (raw === 'true') return true;
          } catch {
            // no-op
          }
          return true;
        })();
        const [companyRes, operationalRes] = await Promise.all([
          fetch(apiUrl('/api/settings/company'), {
            headers: { Authorization: `Bearer ${token}` },
          }),
          fetch(apiUrl('/api/settings/operational'), {
            headers: { Authorization: `Bearer ${token}` },
          }),
        ]);

        if (companyRes.status === 401 || operationalRes.status === 401) {
          logout();
          return;
        }

        const company = (await companyRes.json().catch(() => ({}))) as Record<string, unknown>;
        const operational = (await operationalRes.json().catch(() => ({}))) as Record<string, unknown>;

        const envRaw = String(operational.nfseEnvironment || 'HOMOLOGACAO').toUpperCase();
        const ambiente = envRaw === 'PRODUCAO' ? 'producao' : 'homologacao';
        const prestadorCnpj = String(company.document || '').replace(/\D/g, '');
        const prestadorInscricaoMunicipalCadastro = String(company.cityRegistration || '').trim();
        const prestadorInscricaoMunicipal = useCompanyIm ? prestadorInscricaoMunicipalCadastro : '';
        const prestadorUf = String(company.state || '').trim().toUpperCase();
        const cnaeFromCompany = String(company.cnaeCode || '').replace(/\D/g, '').trim();
        const codigoMunicipio = String(operational.nfseCodigoMunicipio || '').trim();
        const codigoMunicipioPrestacao = String(operational.nfseCodigoMunicipioPrestacao || '').trim();
        const codigoServicoMunicipio = String(operational.nfseCodigoServicoMunicipio || '').trim();
        const itemListaServico = String(operational.nfseItemListaServico || '').trim();
        const codigoTributacaoMunicipio = String(operational.nfseCodigoTributacaoMunicipio || '').trim();
        const cnaeNfse = String(operational.nfseCnae || '').replace(/\D/g, '').trim();
        const aliquotaPercentual = String(operational.nfseAliquotaPercentual || '').trim();
        const serie = String(operational.nfseSerie || '900').trim() || '900';
        const proximoNumeroHomolog = Math.max(1, Number(operational.nfseProximoNumeroHomolog || 1));
        const proximoNumeroProd = Math.max(1, Number(operational.nfseProximoNumeroProd || 1));
        const proximoNumero =
          ambiente === 'producao' ? proximoNumeroProd : proximoNumeroHomolog;

        setNfseAutofillConfig({
          ambiente,
          prestadorCnpj,
          prestadorInscricaoMunicipal,
          prestadorInscricaoMunicipalCadastro,
          usarInscricaoMunicipalDoCadastro: useCompanyIm,
          prestadorUf,
          serie,
          proximoNumero,
        });
        setMunicipalDefaults({
          codigoMunicipio,
          codigoMunicipioPrestacao,
          codigoServicoMunicipio,
          itemListaServico,
          codigoTributacaoMunicipio,
          cnae: cnaeNfse || cnaeFromCompany,
          aliquotaPercentual,
        });
        setAllowAnonymousTomador(Boolean(operational.nfseAllowAnonymousTomador));
      } catch {
        // Sem bloquear o fluxo: se falhar, o usuário ainda pode preencher manualmente.
      }
    };

    void loadAutofillConfig();
  }, [logout, token]);

  useEffect(() => {
  }, []);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(NFSE_ADN_PAYLOAD_STORAGE_KEY);
      if (!raw) return;
      setAdnPayload(raw);
    } catch {
      // no-op
    }
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(NFSE_ADN_PAYLOAD_STORAGE_KEY, adnPayload);
    } catch {
      // no-op
    }
  }, [adnPayload]);

  useEffect(() => {
    try {
      localStorage.setItem(NFSE_AUTOFILL_STORAGE_KEY, JSON.stringify(nfseAutofillConfig));
    } catch {
      // no-op
    }
  }, [nfseAutofillConfig]);

  useEffect(() => {
    try {
      localStorage.setItem(
        NFSE_USE_COMPANY_IM_STORAGE_KEY,
        nfseAutofillConfig.usarInscricaoMunicipalDoCadastro ? 'true' : 'false',
      );
    } catch {
      // no-op
    }
  }, [nfseAutofillConfig.usarInscricaoMunicipalDoCadastro]);

  useEffect(() => {
    try {
      localStorage.setItem(NFSE_ALLOW_ANON_TOMADOR_STORAGE_KEY, allowAnonymousTomador ? 'true' : 'false');
    } catch {
      // no-op
    }
  }, [allowAnonymousTomador]);

  useEffect(() => {
    const runPreview = async () => {
      if (!token) return;
      if (selectedMovIds.length === 0) {
        setBatchPreviewItems([]);
        setBatchPreviewError('');
        setBatchPreviewLoading(false);
        return;
      }

      setBatchPreviewLoading(true);
      setBatchPreviewError('');
      try {
        const responses = await Promise.all(
          selectedMovIds.map(async (movId) => {
            const response = await fetch(apiUrl(`/fiscal/pendentes-nfse/${movId}/dados`), {
              headers: { Authorization: `Bearer ${token}` },
            });
            if (response.status === 401) {
              logout();
              throw new Error('Sessao expirada.');
            }
            const data = (await response.json()) as DadosResponse & { error?: string };
            if (!response.ok) throw new Error(data.error || 'Falha ao carregar dados do lote.');
            return data;
          }),
        );

        const map = new Map<string, ConsolidatedItem>();
        for (const data of responses) {
          for (const item of data.emissaoManualNfse.itens) {
            const key = item.descricao || 'Item sem descricao';
            const current = map.get(key) || { descricao: key, quantidade: 0, valorTotal: 0 };
            current.quantidade += Number(item.quantidade || 0);
            current.valorTotal += Number(item.valorTotal || 0);
            map.set(key, current);
          }
        }
        setBatchPreviewItems(Array.from(map.values()).sort((a, b) => b.valorTotal - a.valorTotal));
      } catch (error) {
        setBatchPreviewItems([]);
        setBatchPreviewError((error as Error).message || 'Falha ao montar pré-visualização do lote.');
      } finally {
        setBatchPreviewLoading(false);
      }
    };

    void runPreview();
  }, [logout, selectedMovIds, token]);

  const buildExportRows = () =>
    filteredRows.map((row) => ({
      movimentacaoFiscalId: row.id,
      pedidoId: row.orderId,
      criadoEm: formatDateTime(row.createdAt),
      dataVenda: formatDateTime(row.order.createdAt),
      valorTotal: Number(row.order.total || 0),
      itens: row.order.items.map((item) => `${item.ticketName} x${item.quantity}`).join(' | '),
    }));

  const handleExportXlsx = async () => {
    if (!token) return;
    const rows = buildExportRows();
    if (rows.length === 0) {
      notify('info', 'Não há pendências para exportar.');
      return;
    }
    setExportingXlsx(true);
    try {
      const sheets: Array<{ sheetName: string; data: unknown[] }> = [
        { sheetName: 'Pendencias NFS-e', data: rows },
      ];

      if (details) {
        sheets.push(
          {
            sheetName: 'Itens Pedido',
            data: details.emissaoManualNfse.itens.map((item) => ({
              pedidoId: details.emissaoManualNfse.pedidoId,
              descricao: item.descricao,
              quantidade: item.quantidade,
              valorUnitario: item.valorUnitario,
              valorTotal: item.valorTotal,
              usosDisponiveis: item.usosDisponiveis,
            })),
          },
          {
            sheetName: 'Pagamentos',
            data: details.emissaoManualNfse.pagamentos.map((pagamento) => ({
              pedidoId: details.emissaoManualNfse.pedidoId,
              metodo: pagamento.metodo,
              valor: pagamento.valor,
              status: pagamento.status,
              transactionId: pagamento.transactionId,
              nsu: pagamento.nsu,
              autorizacao: pagamento.autorizacao,
            })),
          },
        );
      }

      await exportCustomXlsx(
        token,
        {
          reportTitle: 'Pendências NFS-e (emissão manual)',
          data: {
            periodoInicial: startDate || 'sem filtro',
            periodoFinal: endDate || 'sem filtro',
          },
          sheets,
        },
        `nfse-pendencias-${new Date().toISOString().slice(0, 10)}.xlsx`,
      );
      notify('success', 'XLSX exportado com sucesso.');
    } catch (error) {
      notify('error', `Erro ao exportar XLSX: ${(error as Error).message}`);
    } finally {
      setExportingXlsx(false);
    }
  };

  const handleExportPdf = async () => {
    if (!token) return;
    const rows = buildExportRows();
    if (rows.length === 0) {
      notify('info', 'Não há pendências para exportar.');
      return;
    }
    setExportingPdf(true);
    try {
      await exportCustomPdf(
        token,
        {
          reportTitle: 'Pendências NFS-e (emissão manual)',
          startDate: startDate || undefined,
          endDate: endDate || undefined,
          data: {
            periodoInicial: startDate || 'sem filtro',
            periodoFinal: endDate || 'sem filtro',
            pendencias: rows,
            pedidoSelecionado: details
              ? {
                  pedidoId: details.emissaoManualNfse.pedidoId,
                  dataVenda: formatDateTime(details.emissaoManualNfse.dataVenda),
                  statusPedido: details.emissaoManualNfse.statusPedido,
                  valorTotal: details.emissaoManualNfse.valorTotal,
                  cliente: details.emissaoManualNfse.cliente,
                  itens: details.emissaoManualNfse.itens,
                  pagamentos: details.emissaoManualNfse.pagamentos,
                }
              : null,
          },
        },
        `nfse-pendencias-${new Date().toISOString().slice(0, 10)}.pdf`,
      );
      notify('success', 'PDF exportado com sucesso.');
    } catch (error) {
      notify('error', `Erro ao exportar PDF: ${(error as Error).message}`);
    } finally {
      setExportingPdf(false);
    }
  };

  const handleEmitirAdn = async (payloadOverride?: unknown) => {
    if (!token) return;
    const payloadText = payloadOverride !== undefined ? JSON.stringify(payloadOverride) : adnPayload.trim();
    // payload pode vir do estado (edicao manual) ou de geracao automatica por lote.
    const idsToSend = selectedMovIds.length > 0 ? selectedMovIds : selectedMovId ? [selectedMovId] : [];

    let payload: unknown = payloadOverride ?? payloadText;
    const isXmlLike = payloadText.startsWith('<');
    if (!isXmlLike) {
      try {
        payload = JSON.parse(payloadText);
      } catch {
        notify('error', 'Envie XML da DPS assinado ou JSON válido.');
        return;
      }

      const errors = validateNfsePayloadForSubmit(payload, { allowAnonymousTomador }).filter(
        (err) => !(ignorePrestadorImRequirement && err.includes('dps.prestador.inscricaoMunicipal')),
      );
      setPayloadValidationErrors(errors);
      if (errors.length > 0) {
        notify('error', 'Corrija os campos obrigatórios do payload antes de transmitir.');
        return;
      }
    } else {
      setPayloadValidationErrors([]);
    }

    setAdnSubmitting(true);
    setAdnResponse('');
    try {
      const response = await fetch(apiUrl('/fiscal/nfse/adn/emitir'), {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          payload,
          contentType: 'application/json',
          movimentacaoIds: idsToSend,
        }),
      });
      if (response.status === 401) {
        logout();
        return;
      }
      const data = (await response.json()) as {
        success?: boolean;
        status?: number;
        error?: string;
        data?: unknown;
        upstreamStatus?: number;
        upstreamData?: unknown;
        testedUrl?: string;
        tried?: Array<{ url: string; status: number }>;
        technicalError?: string;
      };
      if (!response.ok) {
        const details: string[] = [];
        if (data.upstreamStatus) details.push(`upstreamStatus=${data.upstreamStatus}`);
        if (data.testedUrl) details.push(`testedUrl=${data.testedUrl}`);
        if (Array.isArray(data.tried) && data.tried.length > 0) {
          details.push(`tried=${JSON.stringify(data.tried).slice(0, 1500)}`);
        }
        if (data.upstreamData !== undefined) {
          const raw = typeof data.upstreamData === 'string' ? data.upstreamData : JSON.stringify(data.upstreamData);
          details.push(`upstreamData=${raw.slice(0, 1200)}`);
        }
        if (data.technicalError) details.push(`technical=${data.technicalError}`);
        const suffix = details.length ? ` | ${details.join(' | ')}` : '';
        throw new Error((data.error || 'Falha na emissão pelo Sistema Nacional NFS-e.') + suffix);
      }
      setAdnResponse(JSON.stringify(data, null, 2));
      if (data && typeof data === 'object') {
        const envelope = data as { data?: { chaveAcesso?: string; idDps?: string; idDPS?: string } };
        const chaveEmitida = String(envelope.data?.chaveAcesso || '').trim();
        const idDpsEmitida = String(envelope.data?.idDps || envelope.data?.idDPS || '').trim();
        if (chaveEmitida) {
          setConsultaChave(chaveEmitida);
          setCancelChaveAcesso(chaveEmitida);
        }
        if (idDpsEmitida) {
          setConsultaDpsId(idDpsEmitida);
        }
      }
      if (data.success) {
        await advanceNextNumero();
        await loadHistory();
        setNfseDraftDirty(false);
      }
      notify(data.success ? 'success' : 'info', `Retorno ADN HTTP ${data.status ?? response.status}.`);
    } catch (error) {
      const message = String((error as Error).message || error);
      setAdnResponse(message);
      if (message.includes('Codigo":"E0014"') || message.includes('Código":"E0014"') || message.includes('E0014')) {
        const nextNumero = await advanceNextNumero();
        notify('info', `DPS duplicada detectada. Próximo número ajustado automaticamente para ${nextNumero}.`);
      } else {
        notify('error', message);
      }
    } finally {
      setAdnSubmitting(false);
    }
  };

  const handleGerarPayloadFromXml = async () => {
    if (!token) return;
    const xml = dpsXmlRaw.trim();
    if (!xml) {
      notify('error', 'Cole o XML da DPS assinado para converter.');
      return;
    }
    setEncodingDpsXml(true);
    try {
      const response = await fetch(apiUrl('/fiscal/nfse/adn/encode-dps'), {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ xml }),
      });
      if (response.status === 401) {
        logout();
        return;
      }
      const data = (await response.json()) as { success?: boolean; error?: string; payload?: unknown };
      if (!response.ok || !data.success || !data.payload) {
        throw new Error(data.error || 'Falha ao converter XML da DPS.');
      }
      setAdnPayload(JSON.stringify(data.payload, null, 2));
      notify('success', 'Payload gerado com sucesso a partir do XML da DPS.');
    } catch (error) {
      notify('error', (error as Error).message);
    } finally {
      setEncodingDpsXml(false);
    }
  };

  const buildPayloadBase = (ids: string[]) => {
    const clienteNome = details?.emissaoManualNfse?.cliente?.nome?.trim() || 'CONSUMIDOR FINAL';
    const clienteCpf = (details?.emissaoManualNfse?.cliente?.documento || '').replace(/\D/g, '');
    const clienteEmail = details?.emissaoManualNfse?.cliente?.email?.trim() || '';
    const clienteTelefone = (details?.emissaoManualNfse?.cliente?.telefone || '').replace(/\D/g, '');
    const totalReais = Number(Number(selectedTotal || 0).toFixed(2));
    const now = new Date();
    const isoDate = now.toISOString();
    const competencia = isoDate.slice(0, 10);
    const idBase = `AQT-${competencia.replace(/-/g, '')}-${ids[0].slice(0, 8)}-${ids.length}`;
    const numeroBase = String(nfseAutofillConfig.proximoNumero || 1);

    const aliquotaPercent = Number(String(municipalDefaults.aliquotaPercentual || '').replace(',', '.'));
    const aliquotaDecimal = Number.isFinite(aliquotaPercent) ? aliquotaPercent / 100 : 0;

    const tomadorSemIdentificacao = allowAnonymousTomador;

    return {
      ambiente: nfseAutofillConfig.ambiente,
      dps: {
        id: idBase,
        versao: '1.00',
        serie: nfseAutofillConfig.serie || '900',
        numero: numeroBase,
        dataEmissao: isoDate,
        competencia,
        naturezaOperacao: 1,
        regimeEspecialTributacao: 0,
        optanteSimplesNacional: false,
        incentivadorCultural: false,
        status: 1,
        prestador: {
          cpfCnpj: nfseAutofillConfig.prestadorCnpj || 'PREENCHER_CNPJ_PRESTADOR',
          ...(prestadorInscricaoMunicipalExibida
            ? { inscricaoMunicipal: prestadorInscricaoMunicipalExibida }
            : {}),
          codigoMunicipio: municipalDefaults.codigoMunicipio || 'PREENCHER_COD_IBGE_MUNICIPIO',
        },
        tomador: {
          tipoPessoa: tomadorSemIdentificacao ? 1 : clienteCpf.length === 14 ? 2 : 1,
          ...(tomadorSemIdentificacao ? {} : { cpfCnpj: clienteCpf || 'PREENCHER_CPF_CNPJ_TOMADOR' }),
          razaoNome: tomadorSemIdentificacao ? 'CONSUMIDOR NAO IDENTIFICADO' : clienteNome,
          email: clienteEmail || 'PREENCHER_EMAIL_TOMADOR',
          telefone: clienteTelefone || 'PREENCHER_TELEFONE_TOMADOR',
          endereco: {
            logradouro: 'PREENCHER_LOGRADOURO',
            numero: 'S/N',
            bairro: 'PREENCHER_BAIRRO',
            codigoMunicipio: municipalDefaults.codigoMunicipio || 'PREENCHER_COD_IBGE_MUNICIPIO',
            uf: nfseAutofillConfig.prestadorUf || 'PREENCHER_UF_PRESTADOR',
            cep: 'PREENCHER_CEP',
          },
        },
        servico: {
          codigoServicoMunicipio: municipalDefaults.codigoServicoMunicipio || 'PREENCHER_COD_SERVICO_MUNICIPAL',
          itemListaServico: municipalDefaults.itemListaServico || 'PREENCHER_ITEM_LISTA_SERVICO',
          cnae: municipalDefaults.cnae || 'PREENCHER_CNAE',
          ...(municipalDefaults.codigoTributacaoMunicipio
            ? { codigoTributacaoMunicipio: municipalDefaults.codigoTributacaoMunicipio }
            : {}),
          discriminacao: `Venda de ingressos AquaTicket - lote manual: ${ids.join(', ')}`,
          codigoMunicipioPrestacao:
            municipalDefaults.codigoMunicipioPrestacao || municipalDefaults.codigoMunicipio || 'PREENCHER_COD_IBGE_MUNICIPIO_PRESTACAO',
          valorServicos: totalReais,
          valorDeducoes: 0,
          valorPis: 0,
          valorCofins: 0,
          valorInss: 0,
          valorIr: 0,
          valorCsll: 0,
          issRetido: 2,
          valorIss: 0,
          outrasRetencoes: 0,
          baseCalculo: totalReais,
          aliquota: Number(aliquotaDecimal.toFixed(6)),
          valorLiquidoNfse: totalReais,
        },
        intermediario: null,
        construcaoCivil: null,
        informacoesAdicionais: `Gerado automaticamente no AquaTicket para ${ids.length} venda(s).`,
      },
    };
  };

  useEffect(() => {
    buildPayloadBaseRef.current = buildPayloadBase;
  }, [buildPayloadBase]);

  const handleGerarPayloadBase = () => {
    const ids = selectedMovIds.length > 0 ? selectedMovIds : selectedMovId ? [selectedMovId] : [];
    if (ids.length === 0) {
      notify('error', 'Selecione ao menos uma venda para gerar o payload.');
      return;
    }
    if (!isDiagnosticMode) setNfseDraftDirty(true);
    const payloadBase = buildPayloadBase(ids);

    setAdnContentType('application/json');
    setAdnPayload(JSON.stringify(payloadBase, null, 2));
    setPayloadValidationErrors([]);
    void loadPayloadPreview(payloadBase);
    notify('success', 'Payload base gerado. Revise campos PREENCHER_* antes de transmitir.');
  };

  const handleTransmitirAutomatico = async () => {
    const ids = selectedMovIds.length > 0 ? selectedMovIds : selectedMovId ? [selectedMovId] : [];
    if (ids.length === 0) {
      notify('error', 'Selecione ao menos uma venda para transmitir a NFS-e.');
      return;
    }
    if (!operationalPayloadReview.ready) {
      setPayloadValidationErrors(operationalPayloadReview.issues);
      notify('error', 'Revise a conferência antes de transmitir a NFS-e.');
      return;
    }
    const payloadBase = buildPayloadBase(ids);
    setAdnContentType('application/json');
    setAdnPayload(JSON.stringify(payloadBase, null, 2));
    setPayloadValidationErrors([]);
    await loadPayloadPreview(payloadBase);
    await handleEmitirAdn(payloadBase);
  };

  const handleSalvarMunicipalDefaults = () => {
    try {
      localStorage.setItem(NFSE_DEFAULTS_STORAGE_KEY, JSON.stringify(municipalDefaults));
      notify('success', 'Parâmetros municipais salvos no painel.');
    } catch {
      notify('error', 'Não foi possível salvar os parâmetros municipais.');
    }
  };

  const handleLimparInscricaoMunicipalPrestador = () => {
    setNfseAutofillConfig((prev) => ({
      ...prev,
      usarInscricaoMunicipalDoCadastro: false,
      prestadorInscricaoMunicipal: '',
    }));
  };

  useEffect(() => {
    const ids = selectedMovIds.length > 0 ? selectedMovIds : selectedMovId ? [selectedMovId] : [];
    if (ids.length === 0) return;
    if (adnContentType !== 'application/json') return;
    const payloadBase = buildPayloadBase(ids);
    setAdnPayload(JSON.stringify(payloadBase, null, 2));
    setPayloadValidationErrors([]);
  }, [selectedMovIds, selectedMovId, selectedTotal, details, municipalDefaults, nfseAutofillConfig, adnContentType, allowAnonymousTomador]);

  const fetchConsultarNfse = async (chaveOverride?: string) => {
    if (!token) return null;
    const chave = String(chaveOverride || consultaChave).trim();
    if (!chave) {
      notify('error', 'Informe a chave de acesso da NFS-e.');
      return null;
    }
    setAdnConsultando(true);
    try {
      const response = await fetch(apiUrl(`/fiscal/nfse/adn/nfse/${encodeURIComponent(chave)}`), {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (response.status === 401) {
        logout();
        return;
      }
      const data = await response.json();
      if (!response.ok) throw new Error((data as { error?: string }).error || 'Falha na consulta de NFS-e.');
      setAdnResponse(JSON.stringify(data, null, 2));
      return data;
    } catch (error) {
      notify('error', (error as Error).message);
      return null;
    } finally {
      setAdnConsultando(false);
    }
  };

  const handleConsultarNfse = async () => {
    const data = await fetchConsultarNfse();
    if (data) notify('success', 'Consulta de NFS-e realizada.');
  };

  const handleConsultarNfseByKey = async (chave: string) => {
    const data = await fetchConsultarNfse(chave);
    if (!data) return;
    setConsultaChave(chave);
    notify('success', 'Consulta de NFS-e realizada.');
  };

  const handleConsultarDps = async () => {
    if (!token) return;
    const id = consultaDpsId.trim();
    if (!id) {
      notify('error', 'Informe o identificador da DPS.');
      return;
    }
    setAdnConsultando(true);
    try {
      const response = await fetch(apiUrl(`/fiscal/nfse/adn/dps/${encodeURIComponent(id)}`), {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (response.status === 401) {
        logout();
        return;
      }
      const data = await response.json();
      if (!response.ok) throw new Error((data as { error?: string }).error || 'Falha na consulta da DPS.');
      setAdnResponse(JSON.stringify(data, null, 2));
      notify('success', 'Consulta de DPS realizada.');
    } catch (error) {
      notify('error', (error as Error).message);
    } finally {
      setAdnConsultando(false);
    }
  };

  const handleCancelarNfse = async () => {
    if (!token) return;
    const chave = cancelChaveAcesso.trim();
    const payloadText = cancelEventoPayload.trim();
    if (!chave) {
      notify('error', 'Informe a chave de acesso da NFS-e para cancelar.');
      return;
    }
    if (!payloadText && !cancelMotivo.trim()) {
      notify('error', 'Informe o motivo ou um payload técnico para cancelar.');
      return;
    }
    let payload: unknown = payloadText || JSON.stringify({ motivo: cancelMotivo.trim() || 'Cancelamento operacional' });
    if (!payloadText) {
      payload = { motivo: cancelMotivo.trim() || 'Cancelamento operacional' };
    } else if (!payloadText.startsWith('<')) {
      try {
        payload = JSON.parse(payloadText);
      } catch {
        notify('error', 'Payload de cancelamento inválido (use JSON válido ou XML).');
        return;
      }
    }

    setCancelandoNfse(true);
    try {
      const response = await fetch(apiUrl('/fiscal/nfse/adn/cancelar'), {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          chaveAcesso: chave,
          payload,
          motivo: cancelMotivo.trim(),
          contentType: payloadText.startsWith('<') ? 'application/xml' : 'application/json',
        }),
      });
      if (response.status === 401) {
        logout();
        return;
      }
      const data = await response.json();
      if (!response.ok) throw new Error((data as { error?: string }).error || 'Falha ao cancelar NFS-e.');
      setAdnResponse(JSON.stringify(data, null, 2));
      await loadHistory();
      notify('success', 'Evento de cancelamento transmitido com sucesso.');
    } catch (error) {
      notify('error', (error as Error).message);
    } finally {
      setCancelandoNfse(false);
    }
  };

  const handleGerarCancelamentoAutomatico = () => {
    const chave = cancelChaveAcesso.trim();
    const motivo = cancelMotivo.trim();
    if (!chave) {
      notify('error', 'Informe a chave de acesso para gerar o cancelamento.');
      return;
    }
    const payloadModelo = { cMotivo: '1', motivo: motivo || 'Cancelamento operacional' };
    setCancelEventoPayload(JSON.stringify(payloadModelo, null, 2));
    notify('success', 'Cancelamento automático preparado. Pode transmitir sem colar XML.');
  };

  const handlePrintNfseResumo = () => {
    const raw = adnResponse.trim();
    if (!raw) {
      notify('error', 'Sem retorno para imprimir.');
      return;
    }
    let parsed: unknown = null;
    try {
      parsed = JSON.parse(raw);
    } catch {
      parsed = null;
    }

    const jsonPretty = parsed ? JSON.stringify(parsed, null, 2) : raw;
    const html = `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <title>NFS-e - Retorno da transmissão</title>
  <style>
    body { font-family: Arial, sans-serif; margin: 20px; color: #0f172a; }
    h1 { font-size: 18px; margin: 0 0 8px; }
    .meta { font-size: 12px; color: #475569; margin-bottom: 12px; }
    pre { white-space: pre-wrap; word-break: break-word; border: 1px solid #cbd5e1; border-radius: 8px; padding: 12px; font-size: 12px; }
  </style>
</head>
<body>
  <h1>Retorno NFS-e (Sistema Nacional)</h1>
  <div class="meta">Gerado em: ${new Date().toLocaleString('pt-BR')}</div>
  <pre>${jsonPretty.replace(/</g, '&lt;').replace(/>/g, '&gt;')}</pre>
</body>
</html>`;
    const popup = window.open('', '_blank', 'width=900,height=700');
    if (!popup) {
      notify('error', 'Não foi possível abrir a janela de impressão.');
      return;
    }
    popup.document.open();
    popup.document.write(html);
    popup.document.close();
    popup.focus();
    popup.print();
  };

  const handleExportAdnResponseJson = () => {
    if (!adnResponse.trim()) {
      notify('info', 'Nenhum retorno da API para exportar.');
      return;
    }
    try {
      setExportingAdnJson(true);
      const blob = new Blob([adnResponse], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `nfse-adn-retorno-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      notify('success', 'Retorno da NFS-e exportado em JSON.');
    } catch (error) {
      notify('error', `Erro ao exportar retorno: ${(error as Error).message}`);
    } finally {
      setExportingAdnJson(false);
    }
  };

  const extractNfseReturnData = () => {
    const raw = adnResponse.trim();
    if (!raw) {
      return {
        success: false,
        status: 0,
        chaveAcesso: '',
        idDps: '',
        nfseXml: '',
        dataHoraProcessamento: '',
        testedUrl: '',
      };
    }
    try {
      const parsed = JSON.parse(raw) as {
        success?: boolean;
        status?: number;
        data?: { chaveAcesso?: string; idDps?: string; idDPS?: string };
        artifacts?: { nfseXml?: string | null };
        testedUrl?: string;
        dataHoraProcessamento?: string;
      };
      return {
        success: Boolean(parsed?.success),
        status: Number(parsed?.status || 0),
        chaveAcesso: String(parsed?.data?.chaveAcesso || '').trim(),
        idDps: String(parsed?.data?.idDps || parsed?.data?.idDPS || '').trim(),
        nfseXml: String(parsed?.artifacts?.nfseXml || '').trim(),
        dataHoraProcessamento: String(
          (parsed?.data as { dataHoraProcessamento?: string } | undefined)?.dataHoraProcessamento
          || parsed?.dataHoraProcessamento
          || '',
        ).trim(),
        testedUrl: String(parsed?.testedUrl || '').trim(),
      };
    } catch {
      return {
        success: false,
        status: 0,
        chaveAcesso: '',
        idDps: '',
        nfseXml: '',
        dataHoraProcessamento: '',
        testedUrl: '',
      };
    }
  };

  const copyToClipboard = async (text: string, successMessage: string) => {
    const value = String(text || '').trim();
    if (!value) {
      notify('info', 'Nada para copiar.');
      return;
    }
    try {
      await navigator.clipboard.writeText(value);
      notify('success', successMessage);
    } catch (error) {
      notify('error', `Erro ao copiar: ${(error as Error).message}`);
    }
  };

  const handleOpenConsultaPublica = () => {
    const { chaveAcesso } = extractNfseReturnData();
    const chave = String(chaveAcesso || consultaChave || '').trim();
    if (!chave) {
      notify('info', 'Informe ou gere uma chave de acesso para abrir o DANFSe oficial.');
      return;
    }
    const url = `https://www.nfse.gov.br/ConsultaPublica/NFSe/Impressao?chave=${encodeURIComponent(chave)}`;
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const openConsultaPublicaByKey = (chave: string) => {
    const normalized = String(chave || '').trim();
    if (!normalized) {
      notify('info', 'Essa nota ainda não possui chave de acesso.');
      return;
    }
    setConsultaChave(normalized);
    const url = `https://www.nfse.gov.br/ConsultaPublica/NFSe/Impressao?chave=${encodeURIComponent(normalized)}`;
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const handleExportAdnXml = () => {
    const { chaveAcesso, nfseXml } = extractNfseReturnData();
    if (!nfseXml) {
      notify('info', 'Nenhum XML oficial da NFS-e foi encontrado no retorno atual.');
      return;
    }
    try {
      setExportingAdnXml(true);
      const blob = new Blob([nfseXml], { type: 'application/xml;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const safeId = chaveAcesso || `nfse-${new Date().toISOString().replace(/[:.]/g, '-')}`;
      a.href = url;
      a.download = `${safeId}.xml`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      notify('success', 'XML oficial da NFS-e exportado com sucesso.');
    } catch (error) {
      notify('error', `Erro ao exportar XML: ${(error as Error).message}`);
    } finally {
      setExportingAdnXml(false);
    }
  };

  const handleConsultarEExportarXml = async (chaveOverride?: string) => {
    const data = await fetchConsultarNfse(chaveOverride);
    if (!data) return;
    const parsed = data as {
      data?: { chaveAcesso?: string; idDps?: string; idDPS?: string };
      artifacts?: { nfseXml?: string | null };
    };
    const nfseXml = String(parsed?.artifacts?.nfseXml || '').trim();
    if (!nfseXml) {
      notify('info', 'A consulta foi concluída, mas não retornou XML oficial para download.');
      return;
    }
    const chaveAcesso = String(parsed?.data?.chaveAcesso || '').trim();
    try {
      setExportingAdnXml(true);
      const blob = new Blob([nfseXml], { type: 'application/xml;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${chaveAcesso || `nfse-${new Date().toISOString().replace(/[:.]/g, '-')}`}.xml`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      notify('success', 'Consulta realizada e XML oficial exportado com sucesso.');
    } catch (error) {
      notify('error', `Erro ao exportar XML: ${(error as Error).message}`);
    } finally {
      setExportingAdnXml(false);
    }
  };

  const prepareHistoryNote = (row: NfseHistoryRow) => {
    if (row.chaveAcesso) setConsultaChave(row.chaveAcesso);
    if (row.chaveAcesso) setCancelChaveAcesso(row.chaveAcesso);
    if (row.dpsId) setConsultaDpsId(row.dpsId);
    if (row.errorLog) setAdnResponse(row.errorLog);
    notify('info', 'Dados da nota carregados na tela para consulta ou cancelamento.');
  };

  const prepareProductionTestCancellation = (row: NfseHistoryRow) => {
    if (!row.chaveAcesso) {
      notify('info', 'Essa nota ainda não possui chave de acesso para cancelamento.');
      return;
    }
    setConsultaChave(row.chaveAcesso);
    setCancelChaveAcesso(row.chaveAcesso);
    setCancelMotivo('Cancelamento de emissão de teste em produção.');
    setCancelEventoPayload(JSON.stringify({
      cMotivo: '1',
      motivo: 'Cancelamento de emissão de teste em produção.',
    }, null, 2));
    notify('success', 'Cancelamento de teste preparado. Revise e clique em "Cancelar NFS-e".');
  };

  const copyHistoryKey = async (row: NfseHistoryRow) => {
    await copyToClipboard(String(row.chaveAcesso || ''), 'Chave de acesso copiada.');
  };

  const copyHistoryXml = async (row: NfseHistoryRow) => {
    const chave = String(row.chaveAcesso || '').trim();
    if (!chave) {
      notify('info', 'Essa nota ainda não possui chave de acesso para consultar o XML.');
      return;
    }
    const data = await fetchConsultarNfse(chave);
    if (!data) return;
    const parsed = data as { artifacts?: { nfseXml?: string | null } };
    const xml = String(parsed?.artifacts?.nfseXml || '').trim();
    if (!xml) {
      notify('info', 'A consulta foi concluída, mas não retornou XML oficial para cópia.');
      return;
    }
    await copyToClipboard(xml, 'XML oficial copiado.');
  };

  const handlePrintAdnResponse = () => {
    return handlePrintNfseResumo();
    if (!adnResponse.trim()) {
      notify('info', 'Nenhum retorno da API para imprimir.');
      return;
    }
    try {
      let parsed: unknown = null;
      try {
        parsed = JSON.parse(adnResponse);
      } catch {
        parsed = null;
      }

      const pretty = parsed ? JSON.stringify(parsed, null, 2) : adnResponse;
      const title = `Comprovante NFS-e - ${new Date().toLocaleString('pt-BR')}`;
      const html = `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <title>${title}</title>
  <style>
    body { font-family: Arial, sans-serif; margin: 24px; color: #0f172a; }
    h1 { font-size: 18px; margin-bottom: 8px; }
    .meta { font-size: 12px; color: #334155; margin-bottom: 16px; }
    pre { white-space: pre-wrap; word-break: break-word; border: 1px solid #cbd5e1; border-radius: 8px; padding: 12px; font-size: 12px; }
  </style>
</head>
<body>
  <h1>Comprovante de Retorno NFS-e</h1>
  <div class="meta">Gerado pelo AquaTicket em ${new Date().toLocaleString('pt-BR')}</div>
  <pre>${pretty.replace(/</g, '&lt;').replace(/>/g, '&gt;')}</pre>
</body>
</html>`;
      const w = window.open('', '_blank', 'noopener,noreferrer,width=900,height=700');
      if (!w) {
        notify('error', 'Não foi possível abrir a janela de impressão.');
        return;
      }
      w!.document.open();
      w!.document.write(html);
      w!.document.close();
      w!.focus();
      w!.print();
      notify('success', 'Comprovante de retorno pronto para impressão.');
    } catch (error) {
      notify('error', `Erro ao preparar impressão: ${(error as Error).message}`);
    }
  };

  const handleExportAdnPdf = () => {
    if (!adnResponse.trim()) {
      notify('info', 'Nenhum retorno da API para exportar em PDF.');
      return;
    }
    notify('info', 'Na janela de impressão, escolha "Salvar como PDF" para exportar o arquivo.');
    handlePrintNfseResumo();
  };

  const handleExportDanfsePdf = () => {
    const { chaveAcesso } = extractNfseReturnData();
    const chave = String(chaveAcesso || consultaChave || '').trim();
    if (!chave) {
      notify('info', 'Informe ou gere uma chave de acesso para exportar o DANFSe em PDF.');
      return;
    }
    const url = `https://www.nfse.gov.br/ConsultaPublica/NFSe/Impressao?chave=${encodeURIComponent(chave)}`;
    window.open(url, '_blank', 'noopener,noreferrer');
    notify('info', 'O DANFSe oficial foi aberto. Use a impressão do navegador e escolha "Salvar como PDF".');
  };
  void handleExportAdnPdf;

  const nfseReturnData = extractNfseReturnData();
  const historySection = (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">Controle das notas</p>
          <h3 className="mt-1 text-lg font-bold text-slate-900">Notas emitidas, tentativas com erro e numeração usada</h3>
          <p className="mt-1 text-sm text-slate-600">
            Cada linha mostra o que aconteceu com a emissão e deixa as ações da nota ao lado.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadHistory()}
          disabled={loadingHistory}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
        >
          {loadingHistory ? 'Atualizando...' : 'Atualizar histórico'}
        </button>
      </div>
      <div className="mt-3 grid gap-3 md:grid-cols-3">
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
          Emitidas: <strong>{historySummary.emitidas}</strong>
        </div>
        <div className="rounded-lg border border-slate-300 bg-slate-100 px-3 py-2 text-sm text-slate-800">
          Canceladas: <strong>{historySummary.canceladas}</strong>
        </div>
        <div className="rounded-lg border border-fuchsia-200 bg-fuchsia-50 px-3 py-2 text-sm text-fuchsia-800">
          Teste em produção: <strong>{historySummary.testeProducao}</strong>
        </div>
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800">
          Com erro: <strong>{historySummary.comErro}</strong>
        </div>
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
          Em andamento: <strong>{historySummary.emAndamento}</strong>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {[
          { id: 'todas', label: 'Todas' },
          { id: 'emitidas', label: 'Emitidas' },
          { id: 'canceladas', label: 'Canceladas' },
          { id: 'teste_producao', label: 'Teste em produção' },
          { id: 'com_erro', label: 'Com erro' },
          { id: 'em_andamento', label: 'Em andamento' },
        ].map((filter) => (
          <button
            key={filter.id}
            type="button"
            onClick={() => setHistoryFilter(filter.id as NfseHistoryFilter)}
            className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
              historyFilter === filter.id
                ? 'border-slate-800 bg-slate-800 text-white'
                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            {filter.label}
          </button>
        ))}
      </div>
      <div className="mt-3">
        <input
          className={input}
          value={historyQuery}
          onChange={(event) => setHistoryQuery(event.target.value)}
          placeholder="Buscar no histórico por chave, número, pedido, DPS ou movimentação"
        />
      </div>
      <div className="mt-4 space-y-3">
        {filteredHistoryRows.length === 0 ? (
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-slate-500">
            Nenhuma nota encontrada para este filtro.
          </div>
        ) : (
          filteredHistoryRows.map((row) => (
            <div
              key={row.id}
              className={`rounded-xl border p-4 ${
                isProductionTestNote(row)
                  ? 'border-fuchsia-200 bg-gradient-to-r from-fuchsia-50 via-white to-rose-50'
                  : 'border-slate-200 bg-slate-50'
              }`}
            >
              {(() => {
                const isCanceled = String(row.status || '').toUpperCase().includes('CANCEL');
                return (
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide ${getHistoryBadgeClasses(row)}`}>
                          {getHistoryLabel(row)}
                        </span>
                        {isProductionTestNote(row) && (
                          <span className="rounded-full border border-fuchsia-200 bg-fuchsia-50 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide text-fuchsia-700">
                            Teste em produção
                          </span>
                        )}
                        <span className="text-xs text-slate-500">
                          Atualizada em {formatDateTime(row.updatedAt)}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-700">
                        <span>Série: <strong>{row.serie || '-'}</strong></span>
                        <span>Número DPS: <strong>{row.numero || '-'}</strong></span>
                        <span>NFS-e: <strong>{row.numeroNfse || '-'}</strong></span>
                        <span>Ambiente: <strong>{row.ambiente || '-'}</strong></span>
                      </div>
                      <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-700">
                        <span>Movimentação: <strong>{row.id}</strong></span>
                        <span>Pedido: <strong>{row.orderId || '-'}</strong></span>
                        <span>Valor: <strong>{row.order ? formatMoney(row.order.total) : '-'}</strong></span>
                      </div>
                      {row.chaveAcesso && (
                        <p className="break-all font-mono text-xs text-slate-700">
                          Chave: {row.chaveAcesso}
                        </p>
                      )}
                      {row.dpsId && (
                        <p className="break-all font-mono text-xs text-slate-500">
                          DPS: {row.dpsId}
                        </p>
                      )}
                      {row.errorLog && (
                        <p className="rounded-lg border border-rose-200 bg-white px-3 py-2 text-xs text-rose-700">
                          {row.errorLog}
                        </p>
                      )}
                      {isProductionTestNote(row) && (
                        <p className="rounded-lg border border-fuchsia-200 bg-white px-3 py-2 text-xs text-fuchsia-800">
                          Essa nota usa série <strong>900</strong> em <strong>produção</strong> e deve ser tratada como emissão de teste para revisão/cancelamento.
                        </p>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => prepareHistoryNote(row)}
                        className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        Usar na tela
                      </button>
                      <button
                        type="button"
                        onClick={() => void copyHistoryKey(row)}
                        disabled={!row.chaveAcesso}
                        className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                      >
                        Copiar chave
                      </button>
                      <button
                        type="button"
                        onClick={() => row.chaveAcesso && void handleConsultarNfseByKey(row.chaveAcesso)}
                        disabled={!row.chaveAcesso || adnConsultando}
                        className="rounded-lg bg-slate-800 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-900 disabled:opacity-50"
                      >
                        Consultar
                      </button>
                      {!isCanceled && (
                        <>
                          <button
                            type="button"
                            onClick={() => row.chaveAcesso && openConsultaPublicaByKey(row.chaveAcesso)}
                            disabled={!row.chaveAcesso}
                            className="rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                          >
                            DANFSe
                          </button>
                          <button
                            type="button"
                            onClick={() => row.chaveAcesso && void handleConsultarEExportarXml(row.chaveAcesso)}
                            disabled={!row.chaveAcesso || adnConsultando || exportingAdnXml}
                            className="rounded-lg bg-cyan-700 px-3 py-2 text-xs font-semibold text-white hover:bg-cyan-800 disabled:opacity-50"
                          >
                            XML
                          </button>
                          <button
                            type="button"
                            onClick={() => row.chaveAcesso && void copyHistoryXml(row)}
                            disabled={!row.chaveAcesso || adnConsultando}
                            className="rounded-lg border border-cyan-300 bg-white px-3 py-2 text-xs font-semibold text-cyan-700 hover:bg-cyan-50 disabled:opacity-50"
                          >
                            Copiar XML
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (!row.chaveAcesso) return;
                              setCancelChaveAcesso(row.chaveAcesso);
                              setCancelMotivo('Cancelamento de emissão de teste em produção.');
                              notify('info', 'Chave preparada no bloco de cancelamento.');
                            }}
                            disabled={!row.chaveAcesso}
                            className="rounded-lg bg-rose-600 px-3 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
                          >
                            Cancelar
                          </button>
                          {isProductionTestNote(row) && (
                            <button
                              type="button"
                              onClick={() => prepareProductionTestCancellation(row)}
                              disabled={!row.chaveAcesso}
                              className="rounded-lg bg-fuchsia-600 px-3 py-2 text-xs font-semibold text-white hover:bg-fuchsia-700 disabled:opacity-50"
                            >
                              Preparar cancelamento de teste
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                );
              })()}
            </div>
          ))
        )}
      </div>
    </div>
  );

  if (isHistoryMode) {
    return (
      <div className="space-y-4">
        <div className="rounded-2xl border border-slate-200 bg-gradient-to-r from-slate-50 via-white to-cyan-50 p-4 shadow-sm sm:p-5">
          <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_auto] xl:items-center">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-cyan-700">Fiscal • NFS-e</p>
              <h1 className="mt-1 text-2xl font-bold text-slate-900">Notas emitidas NFS-e</h1>
              <p className="mt-2 max-w-3xl text-sm text-slate-600">
                Esta tela reúne notas emitidas, tentativas com erro, cancelamentos e ações rápidas para consulta, XML, DANFSe e revisão.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link
                to="/operacao/nfse-manual"
                className="inline-flex items-center justify-center rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
              >
                Nova NFS-e
              </Link>
              <Link
                to="/operacao/nfse-diagnostico"
                className="inline-flex items-center justify-center rounded-lg bg-slate-800 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-900"
              >
                Abrir diagnóstico
              </Link>
            </div>
          </div>
        </div>

        <CenteredNotice notice={notice} />
        {historySection}
      </div>
    );
  }

  if (isCancelMode) {
    return (
      <div className="space-y-4">
        <div className="rounded-2xl border border-slate-200 bg-gradient-to-r from-slate-50 via-white to-rose-50 p-4 shadow-sm sm:p-5">
          <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_auto] xl:items-center">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-rose-700">Fiscal • NFS-e</p>
              <h1 className="mt-1 text-2xl font-bold text-slate-900">Cancelamento de NFS-e</h1>
              <p className="mt-2 max-w-3xl text-sm text-slate-600">
                Separe o cancelamento da emissão: informe a chave da NFS-e, gere o evento oficial e transmita à SEFIN.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link
                to="/operacao/nfse-manual"
                className="inline-flex items-center justify-center rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
              >
                Nova NFS-e
              </Link>
              <Link
                to="/operacao/nfse-emitidas"
                className="inline-flex items-center justify-center rounded-lg bg-slate-800 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-900"
              >
                Ver notas emitidas
              </Link>
            </div>
          </div>
        </div>

        <CenteredNotice notice={notice} />

        <div className="border border-[#cfcfcf] bg-white px-4 py-3 text-sm text-slate-700">
          <p className="text-xs font-semibold uppercase tracking-wide text-rose-700">Cancelamento</p>
          <p className="mt-2 text-xs">
            Informe a chave da NFS-e e o motivo. O AquaTicket prepara o cancelamento automaticamente.
          </p>
          <div className="mt-3 grid gap-2 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto_auto] md:items-center">
            <input
              className={input}
              value={cancelChaveAcesso}
              onChange={(e) => setCancelChaveAcesso(e.target.value)}
              placeholder="Chave de acesso da NFS-e"
            />
            <input
              className={input}
              value={cancelMotivo}
              onChange={(e) => setCancelMotivo(e.target.value)}
              placeholder="Motivo do cancelamento"
            />
            <button
              type="button"
              onClick={handleGerarCancelamentoAutomatico}
              className="rounded-lg border border-rose-300 bg-white px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100"
            >
              Preparar cancelamento
            </button>
            <button
              type="button"
              onClick={handleCancelarNfse}
              disabled={cancelandoNfse}
              className="rounded-lg bg-rose-600 px-3 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
            >
              {cancelandoNfse ? 'Cancelando...' : 'Cancelar NFS-e'}
            </button>
          </div>
        </div>

        {historySection}
      </div>
    );
  }

  if (isDiagnosticMode) {
    return (
      <div className="space-y-4">
        <div className="rounded-2xl border border-slate-200 bg-gradient-to-r from-slate-50 via-white to-cyan-50 p-4 shadow-sm sm:p-5">
          <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_auto] xl:items-center">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-cyan-700">Fiscal • NFS-e</p>
              <h1 className="mt-1 text-2xl font-bold text-slate-900">Modo técnico e diagnóstico NFS-e</h1>
              <p className="mt-2 max-w-3xl text-sm text-slate-600">
                Esta tela é só para payload, conversões, consulta por chave, cancelamento oficial e resposta bruta da SEFIN.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link
                to="/operacao/nfse-manual"
                className="inline-flex items-center justify-center rounded-lg bg-slate-800 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-900"
              >
                Voltar para emissão
              </Link>
              <button
                type="button"
                onClick={handleGerarPayloadBase}
                disabled={loadingPreview}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
              >
                {loadingPreview ? 'Atualizando...' : 'Gerar base'}
              </button>
            </div>
          </div>
        </div>

        <CenteredNotice notice={notice} />

        <section className={`${card} p-4`}>
          <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_22rem]">
            <div className="space-y-4">
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">Conversão e payload</p>
                <div className="mt-3 grid gap-3">
                  <div>
                    <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">XML DPS assinado</label>
                    <textarea
                      className={`${input} min-h-36 font-mono text-xs`}
                      value={dpsXmlRaw}
                      onChange={(event) => setDpsXmlRaw(event.target.value)}
                      placeholder="<DPS>...</DPS>"
                    />
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={handleGerarPayloadFromXml}
                        disabled={encodingDpsXml || !dpsXmlRaw.trim()}
                        className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        {encodingDpsXml ? 'Convertendo XML...' : 'Converter XML para dpsXmlGZipB64'}
                      </button>
                      <span className="text-xs text-slate-500">Utilize esta área apenas quando tiver o XML assinado da DPS.</span>
                    </div>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">Payload de emissão NFS-e</label>
                    <textarea
                      className={`${input} min-h-56 font-mono text-xs`}
                      value={adnPayload}
                      onChange={(event) => setAdnPayload(event.target.value)}
                      placeholder={adnContentType === 'application/json' ? '{ ...payload oficial /nfse... }' : '<DPS>...</DPS>'}
                    />
                  </div>
                  {payloadValidationErrors.length > 0 && (
                    <div className="rounded-lg border border-rose-200 bg-rose-50 p-3">
                      <p className="text-xs font-semibold uppercase tracking-wide text-rose-700">Validação de payload</p>
                      <ul className="mt-1 list-disc pl-5 text-xs text-rose-700">
                        {payloadValidationErrors.map((err) => (
                          <li key={err}>{err}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">Resposta bruta da API</p>
                    <h3 className="mt-1 text-lg font-bold text-slate-900">Retorno técnico da SEFIN</h3>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={handleExportAdnResponseJson}
                      disabled={exportingAdnJson}
                      className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                    >
                      {exportingAdnJson ? 'Exportando...' : 'Exportar JSON'}
                    </button>
                    <button
                      type="button"
                      onClick={handlePrintAdnResponse}
                      className="rounded-lg bg-slate-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
                    >
                      Imprimir retorno técnico
                    </button>
                  </div>
                </div>
                <pre className="mt-3 max-h-[28rem] overflow-auto rounded-xl border border-slate-200 bg-slate-900 p-4 text-xs text-slate-100">
                  {adnResponse || 'Sem retorno ainda.'}
                </pre>
              </div>
            </div>

            <div className="space-y-4">
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">Consulta e cancelamento</p>
                <div className="mt-3 space-y-3">
                  <div>
                    <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">Chave de acesso</label>
                    <input className={input} value={consultaChave} onChange={(e) => setConsultaChave(e.target.value)} placeholder="Chave de acesso" />
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={handleConsultarNfse}
                      disabled={adnConsultando}
                      className="rounded-lg bg-slate-800 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-900 disabled:opacity-60"
                    >
                      Consultar NFS-e
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleConsultarEExportarXml()}
                      disabled={adnConsultando || exportingAdnXml}
                      className="rounded-lg bg-cyan-700 px-3 py-2 text-xs font-semibold text-white hover:bg-cyan-800 disabled:opacity-60"
                    >
                      {adnConsultando || exportingAdnXml ? 'Consultando...' : 'Consultar e baixar XML'}
                    </button>
                    <button
                      type="button"
                      onClick={handleOpenConsultaPublica}
                      className="rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                    >
                      Abrir DANFSe oficial
                    </button>
                    <button
                      type="button"
                      onClick={handleExportDanfsePdf}
                      className="rounded-lg bg-slate-700 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800"
                    >
                      Baixar DANFSe
                    </button>
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-rose-700">Cancelar NFS-e (evento oficial)</p>
                <p className="mt-1 text-xs text-rose-800">
                  Informe a chave e o motivo. A tela monta o evento oficial e envia à SEFIN.
                </p>
                <div className="mt-3 grid gap-2">
                  <input
                    className={input}
                    value={cancelChaveAcesso}
                    onChange={(e) => setCancelChaveAcesso(e.target.value)}
                    placeholder="Chave de acesso da NFS-e"
                  />
                  <input
                    className={input}
                    value={cancelMotivo}
                    onChange={(e) => setCancelMotivo(e.target.value)}
                    placeholder="Motivo do cancelamento"
                  />
                  <textarea
                    className={`${input} min-h-28 font-mono text-xs`}
                    value={cancelEventoPayload}
                    onChange={(e) => setCancelEventoPayload(e.target.value)}
                    placeholder='{"pedidoRegistroEventoXmlGZipB64":"..."}'
                  />
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={handleGerarCancelamentoAutomatico}
                      className="rounded-lg border border-rose-300 bg-white px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                    >
                      Gerar cancelamento automático
                    </button>
                    <button
                      type="button"
                      onClick={handleCancelarNfse}
                      disabled={cancelandoNfse}
                      className="rounded-lg bg-rose-600 px-3 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
                    >
                      {cancelandoNfse ? 'Cancelando...' : 'Transmitir cancelamento'}
                    </button>
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-4">
                <div className="grid gap-2 md:grid-cols-2">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">Consultar DPS por id</p>
                    <input className={`${input} mt-2`} value={consultaDpsId} onChange={(e) => setConsultaDpsId(e.target.value)} placeholder="Id da DPS" />
                  </div>
                  <div className="flex items-end">
                    <button
                      type="button"
                      onClick={handleConsultarDps}
                      disabled={adnConsultando}
                      className="rounded-lg bg-slate-800 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-900 disabled:opacity-60"
                    >
                      Consultar DPS
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-slate-200 bg-gradient-to-r from-slate-50 via-white to-cyan-50 p-4 shadow-sm sm:p-5">
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_auto] xl:items-center">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-cyan-700">Fiscal • NFS-e</p>
            <h1 className="mt-1 text-2xl font-bold text-slate-900">
              {isDiagnosticMode ? 'Modo técnico e diagnóstico NFS-e' : 'Emissão manual de NFS-e'}
            </h1>
          <p className="mt-2 max-w-3xl text-sm text-slate-600">
            {isDiagnosticMode
              ? 'Use esta tela para payload, retorno técnico, consultas detalhadas e suporte avançado da SEFIN.'
              : 'Selecione as vendas pendentes, emita a nota e depois use os botões de DANFSe, XML e cancelamento.'}
          </p>
        </div>
        <div className="grid w-full gap-2 sm:grid-cols-2 xl:w-auto xl:min-w-[34rem]">
          {isDiagnosticMode ? (
            <Link
              to="/operacao/nfse-manual"
              className="inline-flex items-center justify-center rounded-lg bg-slate-800 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-900"
            >
              Voltar para emissão
            </Link>
          ) : (
            <>
              <button
                type="button"
                onClick={() => void loadList()}
                disabled={loadingList}
                className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
              >
                {loadingList ? 'Atualizando...' : 'Atualizar pendências'}
              </button>
              <Link
                to="/operacao/nfse-diagnostico"
                className="inline-flex items-center justify-center rounded-lg bg-slate-800 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-900"
              >
                Abrir modo técnico
              </Link>
            </>
          )}
        </div>
        </div>
      </div>

      <CenteredNotice notice={notice} />

      {!isDiagnosticMode && (
        <details className={`${card} overflow-hidden`}>
          <summary className="flex cursor-pointer list-none items-center justify-between gap-3 border-b border-slate-200 px-4 py-3 text-sm font-semibold text-slate-800">
            <span>Exportação e relatório</span>
            <span className="text-slate-400">?</span>
          </summary>
          <div className="grid gap-3 p-4 sm:grid-cols-2">
            <button
              type="button"
              onClick={handleExportXlsx}
              disabled={exportingXlsx}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
            >
              {exportingXlsx ? 'Exportando XLSX...' : 'Exportar XLSX'}
            </button>
            <button
              type="button"
              onClick={handleExportPdf}
              disabled={exportingPdf}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
            >
              {exportingPdf ? 'Exportando PDF...' : 'Exportar PDF'}
            </button>
          </div>
        </details>
      )}

      {!isDiagnosticMode && operationalStage === 'idle' && (
        <section className="rounded-2xl border border-slate-200 bg-gradient-to-r from-white via-slate-50 to-cyan-50 p-5 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-cyan-700">Fluxo de emissão</p>
              <h2 className="mt-1 text-xl font-bold text-slate-900">Selecione ao menos uma venda para iniciar a conferência</h2>
              <p className="mt-2 max-w-3xl text-sm text-slate-600">
                Depois de escolher o lote, a tela mostrará a revisão passo a passo, o espelho da NFS-e e a confirmação obrigatória antes do envio.
              </p>
            </div>
            <button
              type="button"
              onClick={openSelectionSection}
              className="inline-flex items-center justify-center rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 px-5 py-3 text-sm font-bold text-white shadow-md transition hover:from-blue-700 hover:to-indigo-700 hover:shadow-lg"
            >
              Nova NFS-e
            </button>
          </div>

          <div className="mt-5 grid gap-3 md:grid-cols-3">
            {[
              {
                step: 'Passo 1',
                title: 'Escolha o lote de vendas',
                description: 'Abra a seleção das vendas pendentes para montar o lote de emissão.',
                action: 'Abrir lote de vendas',
                onClick: openSelectionSection,
                accent: 'border-cyan-200 bg-cyan-50',
                button: 'from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700',
              },
              {
                step: 'Passo 2',
                title: 'Revise os dados no espelho',
                description: 'Abra a prévia da NFS-e para conferir valores, ambiente, série e tomador.',
                action: 'Abrir prévia da NFS-e',
                onClick: openPreviewSection,
                accent: 'border-fuchsia-200 bg-fuchsia-50',
                button: 'from-fuchsia-600 to-rose-600 hover:from-fuchsia-700 hover:to-rose-700',
              },
              {
                step: 'Passo 3',
                title: 'Confirme a revisão e transmita',
                description: 'Somente envie depois que a revisão do passo 2 estiver confirmada.',
                action: 'Ir para o envio',
                onClick: openPreviewSection,
                accent: 'border-emerald-200 bg-emerald-50',
                button: 'from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700',
              },
            ].map((item) => (
              <button
                key={item.step}
                type="button"
                onClick={() => item.onClick()}
                className={`rounded-2xl border p-4 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md ${item.accent}`}
              >
                <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-slate-500">{item.step}</p>
                <p className="mt-1 text-base font-bold text-slate-900">{item.title}</p>
                <p className="mt-1 text-sm text-slate-600">{item.description}</p>
                <div className="mt-4">
                  <span
                    className={`inline-flex items-center justify-center rounded-full bg-gradient-to-r px-4 py-2 text-xs font-bold text-white shadow-sm ${item.button}`}
                  >
                    {item.action}
                  </span>
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      {!isDiagnosticMode && operationalStage === 'selection' && (
        <details
          id="nfse-selection-details"
          open={selectionSectionOpen}
          onToggle={(event) => setSelectionSectionOpen(event.currentTarget.open)}
          className={`${card} overflow-hidden`}
        >
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 border-b border-slate-200 px-4 py-3 text-sm font-semibold text-slate-800">
          <span>Seleção de lote e pendências</span>
          <span className="text-slate-400">?</span>
        </summary>
        <div className="p-4">
        <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_auto]">
          <input
            id="nfse-selection-search"
            className={input}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Buscar por pedido, movimentação ou nome do ingresso"
          />
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700">
            Total pendente: <strong>{filteredRows.length}</strong>
          </div>
        </div>
        <div className="mt-3 grid gap-3 md:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">Data inicial</label>
            <input
              className={input}
              type="date"
              value={startDate}
              onChange={(event) => {
                setStartDate(event.target.value);
                setActivePreset('custom');
              }}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">Data final</label>
            <input
              className={input}
              type="date"
              value={endDate}
              onChange={(event) => {
                setEndDate(event.target.value);
                setActivePreset('custom');
              }}
            />
          </div>
          <div className="flex items-end">
            <button
              type="button"
              onClick={() => {
                setStartDate('');
                setEndDate('');
                setQuery('');
                setActivePreset('custom');
              }}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Limpar filtros
            </button>
          </div>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => applyPresetRange('today')}
            className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
              activePreset === 'today'
                ? 'border-blue-500 bg-blue-600 text-white'
                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            Hoje
          </button>
          <button
            type="button"
            onClick={() => applyPresetRange('7d')}
            className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
              activePreset === '7d'
                ? 'border-blue-500 bg-blue-600 text-white'
                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            Últimos 7 dias
          </button>
          <button
            type="button"
            onClick={() => applyPresetRange('30d')}
            className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
              activePreset === '30d'
                ? 'border-blue-500 bg-blue-600 text-white'
                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            Últimos 30 dias
          </button>
        </div>

        <div className="mt-3 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-900">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={toggleSelectAllFiltered}
              className="rounded border border-blue-300 bg-white px-2 py-1 font-semibold hover:bg-blue-100"
            >
              Selecionar/limpar filtradas
            </button>
            <span>
              Selecionadas: <strong>{selectedRows.length}</strong>
            </span>
            <span>
              Total do lote: <strong>{formatMoney(selectedTotal)}</strong>
            </span>
          </div>
        </div>

        {selectedMovIds.length > 0 && (
          <div className="mt-3 rounded-lg border border-violet-200 bg-violet-50 px-3 py-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-violet-700">Pré-visualização consolidada do lote</p>
            {batchPreviewLoading && <p className="mt-2 text-xs text-violet-800">Consolidando itens do lote...</p>}
            {!batchPreviewLoading && batchPreviewError && <p className="mt-2 text-xs text-rose-700">{batchPreviewError}</p>}
            {!batchPreviewLoading && !batchPreviewError && batchPreviewItems.length === 0 && (
              <p className="mt-2 text-xs text-violet-800">Nenhum item encontrado no lote selecionado.</p>
            )}
            {!batchPreviewLoading && !batchPreviewError && batchPreviewItems.length > 0 && (
              <div className="mt-2 overflow-x-auto rounded border border-violet-200 bg-white">
                <table className="min-w-full text-xs">
                  <thead className="bg-violet-100 text-violet-800">
                    <tr>
                      <th className="px-2 py-1 text-left">Item</th>
                      <th className="px-2 py-1 text-center">Quantidade</th>
                      <th className="px-2 py-1 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {batchPreviewItems.map((item) => (
                      <tr key={item.descricao} className="border-t border-violet-100">
                        <td className="px-2 py-1 text-slate-800">{item.descricao}</td>
                        <td className="px-2 py-1 text-center text-slate-700">{item.quantidade}</td>
                        <td className="px-2 py-1 text-right text-slate-900">{formatMoney(item.valorTotal)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        <div className="mt-4 max-h-[28rem] space-y-2 overflow-auto pr-1">
          {filteredRows.length === 0 ? (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-slate-500">
              Nenhuma pendência encontrada.
            </div>
          ) : (
            filteredRows.map((row) => {
              const fiscalBadge = getPendingFiscalBadge(row.id);
              return (
                <button
                  key={row.id}
                  type="button"
                  onClick={() => handleSelect(row.id)}
                  className={`w-full rounded-lg border p-3 text-left transition ${
                    selectedMovId === row.id
                      ? 'border-blue-500 bg-blue-50'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <label
                      className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-700"
                      onClick={(event) => event.stopPropagation()}
                    >
                      <input
                        type="checkbox"
                        checked={isSelected(row.id)}
                        onChange={() => toggleSelection(row.id)}
                        className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                      />
                      Incluir no lote
                    </label>
                    {fiscalBadge && (
                      <span className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide ${fiscalBadge.className}`}>
                        {fiscalBadge.label}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-bold text-slate-900">Mov. fiscal #{row.id}</p>
                    <p className="text-xs text-slate-500">Criado em {formatDateTime(row.createdAt)}</p>
                  </div>
                  <p className="mt-1 text-xs text-slate-700">
                    Pedido #{row.orderId} • {formatMoney(row.order.total)} • {row.order.items.length} item(ns)
                  </p>
                  {fiscalBadge && (
                    <p className="mt-1 text-[11px] text-slate-500">
                      Esse item já possui acompanhamento fiscal no histórico da NFS-e.
                    </p>
                  )}
                </button>
              );
            })
          )}
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
          <p className="text-xs text-slate-600">
            Depois de escolher o lote, continue para a prévia da NFS-e e conclua o preenchimento no estilo do portal nacional.
          </p>
          <button
            type="button"
            onClick={continueToPreviewSection}
            disabled={selectedRows.length === 0}
            className="inline-flex items-center gap-2 rounded-full border border-fuchsia-500 bg-gradient-to-r from-fuchsia-600 to-rose-600 px-5 py-2.5 text-sm font-bold text-white shadow-md transition hover:from-fuchsia-700 hover:to-rose-700 hover:shadow-lg disabled:cursor-not-allowed disabled:opacity-50"
          >
            Continuar para a prévia da NFS-e
          </button>
        </div>
        </div>
        </details>
      )}

      {!isDiagnosticMode && operationalStage === 'preview' && (
      <section className={`${card} p-4`}>
        <h2 className="text-lg font-semibold text-slate-900">Sistema Nacional NFS-e (emissão dentro do AquaTicket)</h2>
        <p className="mt-1 text-sm text-slate-600">
          Emita a nota, baixe o DANFSe e o XML oficial e, se precisar, faça o cancelamento pela chave da NFS-e.
        </p>
        {(!isDiagnosticMode && operationalStage === 'preview') && <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-amber-800">Parâmetros municipais fixos</p>
          <div className="mt-3 grid gap-3 lg:grid-cols-2">
            <div className="rounded-lg border border-amber-200 bg-white p-3">
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-amber-700">Prestador e ambiente</p>
              <label className="mb-3 flex items-center gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800">
                <input
                  type="checkbox"
                  checked={nfseAutofillConfig.usarInscricaoMunicipalDoCadastro}
                  onChange={(e) =>
                    setNfseAutofillConfig((p) => ({
                      ...p,
                      usarInscricaoMunicipalDoCadastro: e.target.checked,
                      prestadorInscricaoMunicipal: e.target.checked ? p.prestadorInscricaoMunicipal : '',
                    }))
                  }
                />
                Usar inscrição municipal do cadastro da empresa
              </label>
              <div className="grid gap-2 md:grid-cols-2">
                <label className="text-xs font-semibold text-slate-700">
                  CNPJ do prestador
                  <input
                    className={`${input} mt-1`}
                    placeholder="Somente números"
                    value={nfseAutofillConfig.prestadorCnpj}
                    onChange={(e) =>
                      setNfseAutofillConfig((p) => ({
                        ...p,
                        prestadorCnpj: e.target.value.replace(/\D/g, ''),
                      }))
                    }
                  />
                </label>
                <label className="text-xs font-semibold text-slate-700">
                  Inscrição municipal do prestador
                  <input
                    className={`${input} mt-1`}
                    placeholder="Ex.: 02.13867-0"
                    value={prestadorInscricaoMunicipalExibida}
                    disabled={nfseAutofillConfig.usarInscricaoMunicipalDoCadastro}
                    onChange={(e) =>
                      setNfseAutofillConfig((p) => ({
                        ...p,
                        prestadorInscricaoMunicipal: e.target.value,
                        usarInscricaoMunicipalDoCadastro: false,
                      }))
                    }
                  />
                </label>
                <div className="flex items-end">
                  <button
                    type="button"
                    className="mt-1 inline-flex items-center justify-center rounded-full border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800 transition hover:bg-amber-100 disabled:cursor-not-allowed disabled:opacity-60"
                    onClick={handleLimparInscricaoMunicipalPrestador}
                    disabled={!nfseAutofillConfig.usarInscricaoMunicipalDoCadastro && !nfseAutofillConfig.prestadorInscricaoMunicipal}
                  >
                    Limpar IM do cadastro
                  </button>
                </div>
                <label className="text-xs font-semibold text-slate-700">
                  UF do prestador
                  <input
                    className={`${input} mt-1`}
                    maxLength={2}
                    placeholder="SP"
                    value={nfseAutofillConfig.prestadorUf}
                    onChange={(e) =>
                      setNfseAutofillConfig((p) => ({
                        ...p,
                        prestadorUf: e.target.value.toUpperCase().slice(0, 2),
                      }))
                    }
                  />
                </label>
                <label className="text-xs font-semibold text-slate-700">
                  Ambiente
                  <select
                    className={`${input} mt-1`}
                    value={nfseAutofillConfig.ambiente}
                    onChange={(e) =>
                      setNfseAutofillConfig((p) => ({
                        ...p,
                        ambiente: e.target.value === 'producao' ? 'producao' : 'homologacao',
                      }))
                    }
                  >
                    <option value="homologacao">Homologação</option>
                    <option value="producao">Produção</option>
                  </select>
                </label>
                <p className="text-[11px] text-slate-500 md:col-span-2">
                  Desmarque para deixar a inscrição municipal em branco na emissão. Se marcado, o valor do cadastro da empresa é usado na prévia.
                </p>
              </div>
            </div>
            <div className="rounded-lg border border-amber-200 bg-white p-3">
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-amber-700">Numeração e série</p>
              <div className="grid gap-2 md:grid-cols-2">
                <label className="text-xs font-semibold text-slate-700">
                  Série NFS-e
                  <input
                    className={`${input} mt-1`}
                    placeholder="Ex.: 900"
                    value={nfseAutofillConfig.serie}
                    onChange={(e) =>
                      setNfseAutofillConfig((p) => ({
                        ...p,
                        serie: e.target.value.toUpperCase().slice(0, 20),
                      }))
                    }
                  />
                </label>
                <label className="text-xs font-semibold text-slate-700">
                  Próximo número
                  <input
                    className={`${input} mt-1`}
                    type="number"
                    min={1}
                    step={1}
                    placeholder="Ex.: 1"
                    value={nfseAutofillConfig.proximoNumero}
                    onChange={(e) =>
                      setNfseAutofillConfig((p) => ({
                        ...p,
                        proximoNumero: Math.max(1, Number(e.target.value || 1)),
                      }))
                    }
                  />
                </label>
              </div>
            </div>
          </div>
          <div className="mt-3 rounded-lg border border-amber-200 bg-white p-3">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-amber-700">Serviço e tributação municipal</p>
            <div className="grid gap-2 md:grid-cols-3">
              <label className="text-xs font-semibold text-slate-700">
                Município emissor (IBGE)
                <input className={`${input} mt-1`} placeholder="Ex.: 3555406" value={municipalDefaults.codigoMunicipio} onChange={(e) => setMunicipalDefaults((p) => ({ ...p, codigoMunicipio: e.target.value }))} />
              </label>
              <label className="text-xs font-semibold text-slate-700">
                Município da prestação (IBGE)
                <input className={`${input} mt-1`} placeholder="Ex.: 3555406" value={municipalDefaults.codigoMunicipioPrestacao} onChange={(e) => setMunicipalDefaults((p) => ({ ...p, codigoMunicipioPrestacao: e.target.value }))} />
              </label>
              <label className="text-xs font-semibold text-slate-700">
                Código do serviço municipal
                <input className={`${input} mt-1`} placeholder="Ex.: 12.08.01" value={municipalDefaults.codigoServicoMunicipio} onChange={(e) => setMunicipalDefaults((p) => ({ ...p, codigoServicoMunicipio: e.target.value }))} />
              </label>
              <label className="text-xs font-semibold text-slate-700">
                Item da lista de serviço
                <input className={`${input} mt-1`} placeholder="Ex.: 12" value={municipalDefaults.itemListaServico} onChange={(e) => setMunicipalDefaults((p) => ({ ...p, itemListaServico: e.target.value }))} />
              </label>
              <label className="text-xs font-semibold text-slate-700">
                Código de tributação municipal
                <input className={`${input} mt-1`} placeholder="Ex.: 150" value={municipalDefaults.codigoTributacaoMunicipio} onChange={(e) => setMunicipalDefaults((p) => ({ ...p, codigoTributacaoMunicipio: e.target.value }))} />
              </label>
              <label className="text-xs font-semibold text-slate-700">
                CNAE
                <input className={`${input} mt-1`} placeholder="Ex.: 4789099" value={municipalDefaults.cnae} onChange={(e) => setMunicipalDefaults((p) => ({ ...p, cnae: e.target.value }))} />
              </label>
              <label className="text-xs font-semibold text-slate-700">
                Alíquota ISS (%)
                <input className={`${input} mt-1`} placeholder="Ex.: 2.00" value={municipalDefaults.aliquotaPercentual} onChange={(e) => setMunicipalDefaults((p) => ({ ...p, aliquotaPercentual: e.target.value }))} />
              </label>
            </div>
          </div>
          <div className="mt-2">
            <button
              type="button"
              onClick={handleSalvarMunicipalDefaults}
              className="rounded-lg bg-amber-600 px-3 py-2 text-xs font-semibold text-white hover:bg-amber-700"
            >
              Salvar parâmetros municipais
            </button>
          </div>
          <p className="mt-2 text-[11px] text-amber-900">
            Dica: estes campos alimentam automaticamente o payload (prestador e serviço) e evitam falhas de validação na transmissão.
          </p>
          <label className="mt-2 inline-flex items-center gap-2 text-xs font-semibold text-amber-900">
            <input
              type="checkbox"
              checked={allowAnonymousTomador}
              onChange={(e) => setAllowAnonymousTomador(e.target.checked)}
              className="h-4 w-4 rounded border-amber-300 text-amber-600 focus:ring-amber-500"
            />
            Permitir tomador não identificado (sem CPF/CNPJ quando permitido pelo município)
          </label>
        </div>}
        {!isDiagnosticMode && (
          <details className="mt-3 rounded-xl border border-amber-200 bg-amber-50">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-xs font-semibold uppercase tracking-wide text-amber-800">
              <span>Parâmetros fiscais centralizados</span>
              <span className="text-amber-500">▸</span>
            </summary>
            <div className="border-t border-amber-200 p-4">
              <p className="text-xs text-amber-900">
                Prestador, série, município, serviço, alíquota e regra de tomador ficam apenas em{' '}
                <a href="/configuracoes/nfse" className="font-semibold underline hover:text-amber-700">
                  Configuração NFS-e
                </a>
                .
              </p>
              <p className="mt-2 text-xs text-amber-900">
                Ambiente ativo: <strong>{nfseAutofillConfig.ambiente === 'producao' ? 'Produção' : 'Homologação'}</strong> | Série:{' '}
                <strong>{nfseAutofillConfig.serie || '-'}</strong> | Próximo número: <strong>{nfseAutofillConfig.proximoNumero || 1}</strong>
              </p>
            </div>
          </details>
        )}
        {!isDiagnosticMode && operationalStage === 'preview' && (
            <div
              className={`mt-4 rounded-2xl border-2 p-4 shadow-sm ${
                operationalPayloadReview.ready ? 'border-emerald-300 bg-emerald-50' : 'border-rose-300 bg-rose-50'
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p
                    className={`text-xs font-semibold uppercase tracking-[0.18em] ${
                      operationalPayloadReview.ready ? 'text-emerald-700' : 'text-rose-700'
                    }`}
                  >
                    Conferência obrigatória antes do envio
                  </p>
                  <h3 className={`mt-1 text-lg font-bold ${operationalPayloadReview.ready ? 'text-emerald-950' : 'text-rose-950'}`}>
                    {operationalPayloadReview.ready ? 'Dados revisados e prontos para transmissão' : 'Atenção: revise os campos antes de enviar'}
                  </h3>
                  <p className={`mt-1 text-sm ${operationalPayloadReview.ready ? 'text-emerald-900' : 'text-rose-900'}`}>
                    Lote selecionado: <strong>{operationalPayloadReview.selectedCount}</strong> | Total:{' '}
                    <strong>{formatMoney(operationalPayloadReview.total)}</strong> | Ambiente:{' '}
                    <strong>{operationalPayloadReview.ambiente === 'producao' ? 'Produção' : 'Homologação'}</strong> | Série:{' '}
                    <strong>{operationalPayloadReview.serie}</strong> | Próximo número: <strong>{operationalPayloadReview.proximoNumero}</strong>
                  </p>
                  <p className={`mt-2 text-xs font-semibold ${operationalPayloadReview.ready ? 'text-emerald-800' : 'text-rose-800'}`}>
                    Progresso da conferência: {operationalProgress.doneCount} de {operationalProgress.totalCount} passos concluídos ({operationalProgress.percent}%)
                  </p>
                  <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-white/70">
                    <div
                      className={`h-full rounded-full transition-all ${
                        operationalPayloadReview.ready ? 'bg-emerald-500' : 'bg-rose-500'
                      }`}
                      style={{ width: `${operationalProgress.percent}%` }}
                    />
                  </div>
                  <p className={`mt-3 text-[11px] leading-5 ${operationalPayloadReview.ready ? 'text-emerald-800' : 'text-rose-800'}`}>
                    Dica: o Passo 2 é a revisão crítica. Antes de transmitir, confirme valores, ambiente, série, tomador e se nenhum campo está com
                    conteúdo de teste ou pendente.
                  </p>
                </div>
                <div
                  className={`rounded-full px-3 py-1 text-xs font-semibold uppercase tracking-wide ${
                    operationalPayloadReview.ready ? 'bg-emerald-600 text-white' : 'bg-rose-600 text-white'
                  }`}
                >
                  {operationalPayloadReview.ready ? 'Pronto para enviar' : 'Envio bloqueado'}
                </div>
              </div>
        <div className="mt-4 grid gap-3 md:grid-cols-3">
              {operationalChecklist.map((item, index) => (
                <div
                  key={item.step}
                  className={`rounded-2xl border p-4 shadow-sm transition focus:outline-none focus:ring-2 focus:ring-slate-400 ${
                    item.done
                      ? index === 2
                        ? 'border-emerald-300 bg-gradient-to-br from-emerald-50 to-white ring-1 ring-emerald-200'
                        : 'border-emerald-200 bg-white'
                      : index === 1
                        ? 'border-rose-300 bg-gradient-to-br from-rose-50 to-white ring-1 ring-rose-200'
                        : 'border-slate-200 bg-white/80'
                  }`}
                >
                    <div className="flex items-start gap-3">
                      <div
                        className={`mt-0.5 flex h-9 w-9 items-center justify-center rounded-full text-xs font-bold ${
                          item.done
                            ? index === 2
                              ? 'bg-emerald-700 text-white'
                              : 'bg-emerald-600 text-white'
                            : index === 1
                              ? 'bg-rose-600 text-white'
                              : 'bg-slate-200 text-slate-700'
                        }`}
                      >
                        {item.done ? 'OK' : String(index + 1).padStart(2, '0')}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-slate-500">Etapa {item.step}</p>
                          {index === 2 && item.done && (
                            <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-emerald-700">
                              liberado
                            </span>
                          )}
                          {index === 1 && !item.done && (
                            <span className="rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-rose-700">
                              revisão crítica
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-sm font-bold text-slate-900">{item.title}</p>
                        <p className="mt-1 text-xs leading-5 text-slate-600">{item.detail}</p>
                        {index === 1 && !operationalPayloadReview.reviewed ? (
                          <div className="mt-3 inline-flex items-center rounded-full border border-rose-200 bg-rose-50 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-rose-700">
                            Revisão obrigatória
                          </div>
                        ) : null}
                        {index === 1 && !operationalPayloadReview.reviewed ? (
                          <button
                            type="button"
                            onClick={(event) => {
                              event.stopPropagation();
                              if (selectedRows.length === 0) {
                                notify('error', 'Selecione ao menos uma venda antes de confirmar a revisão.');
                                return;
                              }
                              setOperationalReviewSignature(operationalDraftSignature);
                            }}
                            disabled={selectedRows.length === 0}
                            className="mt-3 inline-flex items-center gap-2 rounded-full border border-rose-300 bg-gradient-to-r from-rose-600 to-fuchsia-600 px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:from-rose-700 hover:to-fuchsia-700 hover:shadow-md disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            <span className="text-sm leading-none">?</span>
                            Marcar revisão do Passo 2
                          </button>
                        ) : null}
                        {index === 1 && operationalPayloadReview.reviewed ? (
                          <div className="mt-3 inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700">
                            <span className="text-sm leading-none">?</span>
                            Revisão confirmada
                          </div>
                        ) : null}
                        <div className="mt-4 flex justify-end">
                          <button
                            type="button"
                            onClick={(event) => {
                              event.stopPropagation();
                              if (index === 0) openSelectionSection();
                              else if (index === 1) openPreviewSection();
                              else {
                                const target = document.getElementById('nfse-operational-actions');
                                target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                              }
                            }}
                            className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-bold shadow-sm transition ${
                              index === 0
                                ? 'border border-indigo-500 bg-gradient-to-r from-indigo-600 to-blue-600 text-white shadow-md hover:from-indigo-700 hover:to-blue-700 hover:shadow-lg'
                                : index === 1
                                  ? 'border border-fuchsia-500 bg-gradient-to-r from-fuchsia-600 to-rose-600 text-white shadow-md hover:from-fuchsia-700 hover:to-rose-700 hover:shadow-lg'
                                  : 'border border-emerald-500 bg-gradient-to-r from-emerald-600 to-teal-600 text-white shadow-md hover:from-emerald-700 hover:to-teal-700 hover:shadow-lg'
                            }`}
                          >
                            {index === 0
                              ? 'Abrir lote de vendas'
                              : index === 1
                                ? 'Abrir prévia da NFS-e'
                                : 'Ir para o envio'}
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
              {operationalPayloadReview.issues.length > 0 ? (
                <div className="mt-4 rounded-xl border border-rose-200 bg-white/80 p-3">
                  <p className="text-xs font-semibold uppercase tracking-wide text-rose-700">Pendências detectadas</p>
                  <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-rose-900">
                    {operationalPayloadReview.issues.map((issue) => (
                      <li key={issue}>{issue}</li>
                    ))}
                  </ul>
                  <p className="mt-3 text-xs text-rose-700">Revise o espelho da NFS-e acima e confirme os campos antes de transmitir.</p>
                </div>
              ) : (
                <div className="mt-4 rounded-xl border border-emerald-200 bg-white/80 p-3 text-sm text-emerald-900">
                  Nenhum campo obrigatório pendente foi detectado. Ainda assim, confira o espelho da NFS-e antes de transmitir.
                </div>
              )}
              {selectedRows.length > 0 && !municipalDefaults.codigoTributacaoMunicipio.trim() ? (
                <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                  O código de tributação municipal está em branco. A DPS será enviada sem `cTribMun` para este teste.
                </div>
              ) : null}
            </div>
        )}
        <div id="nfse-preview-section" className="mt-4 border border-[#cfcfcf] bg-[#f7f7f3] p-3">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#cfcfcf] pb-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-emerald-700">Prévia da emissão</p>
              <h3 className="mt-1 text-lg font-bold text-slate-900">Espelho da NFS-e antes da transmissão</h3>
              <p className="mt-1 text-sm text-slate-600">
                A tela abaixo mostra os campos da DPS com aparência parecida com o portal nacional para conferência visual.
              </p>
            </div>
            <button
              type="button"
              onClick={handleGerarPayloadBase}
              disabled={loadingPreview}
              className="rounded-sm border border-[#cfcfcf] bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
            >
              {loadingPreview ? 'Atualizando prévia...' : 'Atualizar espelho'}
            </button>
          </div>
          {parsedPreview ? (
            <>
              <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
                <PortalReadonlyBlock label="Número da DPS" value={parsedPreview.identificacao.numero} />
                <PortalReadonlyBlock label="Série" value={parsedPreview.identificacao.serie} />
                <PortalReadonlyBlock label="Data de emissão" value={parsedPreview.identificacao.dataEmissao} />
                <PortalReadonlyBlock label="Ambiente" value={parsedPreview.identificacao.ambiente} />
              </div>
              <div className="mt-4 rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-[0.18em] text-emerald-700">Resumo de valores</p>
                    <h4 className="mt-1 text-sm font-bold text-emerald-950">Conferência rápida antes da transmissão</h4>
                  </div>
                  <span className="rounded-full bg-emerald-600 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-white">
                    Valor do serviço destacado
                  </span>
                </div>
                <div className="mt-3 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
                  <PortalReadonlyBlock
                    label="Valor do serviço"
                    value={previewValorServico}
                    labelClassName="text-[11px] uppercase tracking-[0.16em] text-emerald-800"
                    valueClassName={`text-base font-bold text-emerald-950 ${previewValorServicoFallback ? 'rounded-md bg-emerald-100 px-2 py-1 ring-1 ring-emerald-200' : ''}`}
                  />
                  <PortalReadonlyBlock
                    label="Base de cálculo"
                    value={previewBaseCalculo}
                    labelClassName="text-[11px] uppercase tracking-[0.16em] text-emerald-800"
                    valueClassName="text-base font-bold text-emerald-950"
                  />
                  <PortalReadonlyBlock
                    label="Valor do ISSQN"
                    value={previewValorIssqn}
                    labelClassName="text-[11px] uppercase tracking-[0.16em] text-emerald-800"
                    valueClassName={`text-base font-bold text-emerald-950 ${parsedPreview?.tributos.valorIssqn === '-' ? 'rounded-md bg-emerald-100 px-2 py-1 ring-1 ring-emerald-200' : ''}`}
                  />
                  <PortalReadonlyBlock
                    label="Valor líquido"
                    value={previewValorLiquido}
                    labelClassName="text-[11px] uppercase tracking-[0.16em] text-emerald-800"
                    valueClassName="text-base font-bold text-emerald-950"
                  />
                  <PortalReadonlyBlock
                    label="Total aproximado dos tributos"
                    value={previewTotalTributos}
                    labelClassName="text-[11px] uppercase tracking-[0.16em] text-emerald-800"
                    valueClassName={`text-base font-bold text-emerald-950 ${parsedPreview?.tributos.valorTotalTributos === '-' ? 'rounded-md bg-emerald-100 px-2 py-1 ring-1 ring-emerald-200' : ''}`}
                  />
                </div>
              </div>
              <div className="mt-4 border border-[#cfcfcf] bg-white">
                <div className="flex flex-wrap gap-0 border-b border-[#cfcfcf] bg-[#f4f4f1]">
                  {[
                    { id: 'nfse', label: 'NFS-e' },
                    { id: 'pessoas', label: 'Pessoas' },
                    { id: 'servico', label: 'Serviço' },
                    { id: 'tributos', label: 'Outros Tributos' },
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setPreviewTab(tab.id as NfsePreviewTab)}
                      className={`border-r border-[#cfcfcf] px-4 py-2 text-sm font-semibold transition ${
                        previewTab === tab.id
                          ? 'bg-emerald-700 text-white'
                          : 'bg-transparent text-slate-700 hover:bg-white'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
                <div className="p-4">
                  {previewTab === 'nfse' && (
                    <div className="grid gap-4 xl:grid-cols-2">
                      <div className="space-y-3">
                        <p className="text-sm font-semibold text-slate-900">Emitente</p>
                        <div className="grid gap-3 md:grid-cols-2">
                          {Object.entries(parsedPreview.emitente).map(([key, value]) => (
                            <PortalReadonlyBlock key={key} label={formatPreviewKey(key)} value={value} />
                          ))}
                        </div>
                      </div>
                      <div className="space-y-3">
                        <p className="text-sm font-semibold text-slate-900">Identificação da DPS</p>
                        <div className="grid gap-3 md:grid-cols-2">
                          {Object.entries(parsedPreview.identificacao).map(([key, value]) => (
                            <PortalReadonlyBlock key={key} label={formatPreviewKey(key)} value={value} />
                          ))}
                        </div>
                      </div>
                    </div>
                  )}
                  {previewTab === 'pessoas' && (
                    <div className="grid gap-4 xl:grid-cols-2">
                      <div className="space-y-3">
                        <p className="text-sm font-semibold text-slate-900">Emitente</p>
                        <div className="grid gap-3 md:grid-cols-2">
                          {Object.entries(parsedPreview.emitente).map(([key, value]) => (
                            <PortalReadonlyBlock key={key} label={formatPreviewKey(key)} value={value} />
                          ))}
                        </div>
                      </div>
                      <div className="space-y-3">
                        <p className="text-sm font-semibold text-slate-900">Tomador</p>
                        <div className="grid gap-3 md:grid-cols-2">
                          {Object.entries(parsedPreview.tomador).map(([key, value]) => (
                            <PortalReadonlyBlock key={key} label={formatPreviewKey(key)} value={value} />
                          ))}
                        </div>
                      </div>
                    </div>
                  )}
                  {previewTab === 'servico' && (
                    <div className="grid gap-4 xl:grid-cols-2">
                      <div className="space-y-3">
                        <p className="text-sm font-semibold text-slate-900">Serviço prestado</p>
                        <div className="grid gap-3 md:grid-cols-2">
                          {Object.entries(parsedPreview.servico).map(([key, value]) => (
                            <PortalReadonlyBlock key={key} label={formatPreviewKey(key)} value={value} />
                          ))}
                        </div>
                      </div>
                      <div className="space-y-3">
                        <p className="text-sm font-semibold text-slate-900">Atividade / Evento</p>
                        <div className="grid gap-3 md:grid-cols-2">
                          {Object.entries(parsedPreview.atividadeEvento).map(([key, value]) => (
                            <PortalReadonlyBlock key={key} label={formatPreviewKey(key)} value={value} />
                          ))}
                        </div>
                      </div>
                    </div>
                  )}
                  {previewTab === 'tributos' && (
                    <div className="space-y-4">
                      <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-emerald-700">Resumo de valores</p>
                            <h4 className="mt-1 text-sm font-bold text-emerald-950">Conferência rápida dos tributos e valores</h4>
                          </div>
                          <span className="rounded-full bg-emerald-600 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-white">
                            Visão espelhada
                          </span>
                        </div>
                        <div className="mt-3 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
                          <PortalReadonlyBlock
                            label="Valor do serviço"
                            value={previewValorServico}
                            labelClassName="text-[11px] uppercase tracking-[0.16em] text-emerald-800"
                            valueClassName={`text-base font-bold text-emerald-950 ${previewValorServicoFallback ? 'rounded-md bg-emerald-100 px-2 py-1 ring-1 ring-emerald-200' : ''}`}
                          />
                          <PortalReadonlyBlock
                            label="Base de cálculo"
                            value={previewBaseCalculo}
                            labelClassName="text-[11px] uppercase tracking-[0.16em] text-emerald-800"
                            valueClassName="text-base font-bold text-emerald-950"
                          />
                          <PortalReadonlyBlock
                            label="Valor do ISSQN"
                            value={previewValorIssqn}
                            labelClassName="text-[11px] uppercase tracking-[0.16em] text-emerald-800"
                            valueClassName={`text-base font-bold text-emerald-950 ${parsedPreview?.tributos.valorIssqn === '-' ? 'rounded-md bg-emerald-100 px-2 py-1 ring-1 ring-emerald-200' : ''}`}
                          />
                          <PortalReadonlyBlock
                            label="Valor líquido"
                            value={previewValorLiquido}
                            labelClassName="text-[11px] uppercase tracking-[0.16em] text-emerald-800"
                            valueClassName="text-base font-bold text-emerald-950"
                          />
                          <PortalReadonlyBlock
                            label="Total aproximado dos tributos"
                            value={previewTotalTributos}
                            labelClassName="text-[11px] uppercase tracking-[0.16em] text-emerald-800"
                            valueClassName={`text-base font-bold text-emerald-950 ${parsedPreview?.tributos.valorTotalTributos === '-' ? 'rounded-md bg-emerald-100 px-2 py-1 ring-1 ring-emerald-200' : ''}`}
                          />
                        </div>
                      </div>
                      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                        {Object.entries(previewTributosDisplay || parsedPreview.tributos).map(([key, value]) => (
                          <PortalReadonlyBlock key={key} label={formatPreviewKey(key)} value={value} />
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </>
          ) : (
            <div className="mt-4 rounded-lg border border-slate-200 bg-white p-4 text-sm text-slate-500">
              Gere ou atualize o payload para visualizar a nota no formato de conferência antes da emissão.
            </div>
          )}
        </div>
        <div className="mt-4 grid gap-3 lg:grid-cols-2">
          <div className="border border-[#cfcfcf] bg-white px-4 py-3 text-sm text-slate-700">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">Operação da nota</p>
            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1">
              <span>Lote selecionado: <strong>{selectedMovIds.length > 0 ? selectedMovIds.length : selectedMovId ? 1 : 0}</strong></span>
              <span>Ambiente: <strong>{nfseAutofillConfig.ambiente === 'producao' ? 'Produção' : 'Homologação'}</strong></span>
              <span>Série: <strong>{nfseAutofillConfig.serie || '-'}</strong></span>
              <span>Próximo número: <strong>{nfseAutofillConfig.proximoNumero || 1}</strong></span>
            </div>
            <div id="nfse-operational-actions" className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleGerarPayloadBase}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                Atualizar dados
              </button>
              <button
                type="button"
                onClick={handleTransmitirAutomatico}
                disabled={adnSubmitting || !operationalPayloadReview.ready}
                className={`rounded-lg px-4 py-2 text-sm font-semibold text-white transition ${
                  operationalPayloadReview.ready
                    ? 'bg-gradient-to-r from-emerald-600 to-emerald-700 hover:from-emerald-700 hover:to-emerald-800'
                    : 'bg-emerald-600 hover:bg-emerald-700'
                } disabled:opacity-60`}
              >
                {adnSubmitting ? 'Transmitindo...' : operationalPayloadReview.ready ? 'Passo 3: Emitir NFS-e' : 'Emitir NFS-e bloqueado'}
              </button>
            </div>
          </div>
          <div className="border border-[#cfcfcf] bg-white px-4 py-3 text-sm text-slate-700">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">Impressão, XML e PDF</p>
            <p className="mt-2 text-xs text-slate-500">
              Use a chave da nota para consultar, imprimir a via oficial ou recuperar o XML depois.
            </p>
            <input className={`${input} mt-3`} value={consultaChave} onChange={(e) => setConsultaChave(e.target.value)} placeholder="Chave de acesso" />
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleConsultarNfse}
                disabled={adnConsultando}
                className="rounded-lg bg-slate-800 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-900 disabled:opacity-60"
              >
                Consultar NFS-e
              </button>
              <button
                type="button"
                onClick={handleOpenConsultaPublica}
                className="rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-700"
              >
                Abrir DANFSe oficial
              </button>
              <button
                type="button"
                onClick={() => void handleConsultarEExportarXml()}
                disabled={adnConsultando || exportingAdnXml}
                className="rounded-lg bg-cyan-700 px-3 py-2 text-xs font-semibold text-white hover:bg-cyan-800 disabled:opacity-60"
              >
                {adnConsultando || exportingAdnXml ? 'Consultando...' : 'Baixar XML'}
              </button>
              <button
                type="button"
                onClick={handleExportDanfsePdf}
                className="rounded-lg bg-slate-700 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800"
              >
                Baixar DANFSe
              </button>
            </div>
          </div>
        </div>
        <details className="mt-4 rounded-xl border border-slate-200 bg-white">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-sm font-semibold text-slate-800">
            <span>Controle das notas</span>
            <span className="text-slate-400">?</span>
          </summary>
          <div className="border-t border-slate-200 p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">Controle das notas</p>
              <h3 className="mt-1 text-lg font-bold text-slate-900">Notas emitidas, tentativas com erro e numeração usada</h3>
              <p className="mt-1 text-sm text-slate-600">
                Cada linha mostra o que aconteceu com a emissão e deixa as ações da nota ao lado.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void loadHistory()}
              disabled={loadingHistory}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
            >
              {loadingHistory ? 'Atualizando...' : 'Atualizar histórico'}
            </button>
          </div>
          <div className="mt-3 grid gap-3 md:grid-cols-3">
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
              Emitidas: <strong>{historySummary.emitidas}</strong>
            </div>
            <div className="rounded-lg border border-slate-300 bg-slate-100 px-3 py-2 text-sm text-slate-800">
              Canceladas: <strong>{historySummary.canceladas}</strong>
            </div>
            <div className="rounded-lg border border-fuchsia-200 bg-fuchsia-50 px-3 py-2 text-sm text-fuchsia-800">
              Teste em produção: <strong>{historySummary.testeProducao}</strong>
            </div>
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800">
              Com erro: <strong>{historySummary.comErro}</strong>
            </div>
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
              Em andamento: <strong>{historySummary.emAndamento}</strong>
            </div>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {[
              { id: 'todas', label: 'Todas' },
              { id: 'emitidas', label: 'Emitidas' },
              { id: 'canceladas', label: 'Canceladas' },
              { id: 'teste_producao', label: 'Teste em produção' },
              { id: 'com_erro', label: 'Com erro' },
              { id: 'em_andamento', label: 'Em andamento' },
            ].map((filter) => (
              <button
                key={filter.id}
                type="button"
                onClick={() => setHistoryFilter(filter.id as NfseHistoryFilter)}
                className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                  historyFilter === filter.id
                    ? 'border-slate-800 bg-slate-800 text-white'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                {filter.label}
              </button>
            ))}
          </div>
          <div className="mt-3">
            <input
              className={input}
              value={historyQuery}
              onChange={(event) => setHistoryQuery(event.target.value)}
              placeholder="Buscar no histórico por chave, número, pedido, DPS ou movimentação"
            />
          </div>
          <div className="mt-4 space-y-3">
            {filteredHistoryRows.length === 0 ? (
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-slate-500">
                Nenhuma nota encontrada para este filtro.
              </div>
            ) : (
              filteredHistoryRows.map((row) => (
                <div
                  key={row.id}
                  className={`rounded-xl border p-4 ${
                    isProductionTestNote(row)
                      ? 'border-fuchsia-200 bg-gradient-to-r from-fuchsia-50 via-white to-rose-50'
                      : 'border-slate-200 bg-slate-50'
                  }`}
                >
                  {(() => {
                    const isCanceled = String(row.status || '').toUpperCase().includes('CANCEL');
                    return (
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide ${getHistoryBadgeClasses(row)}`}>
                          {getHistoryLabel(row)}
                        </span>
                        {isProductionTestNote(row) && (
                          <span className="rounded-full border border-fuchsia-200 bg-fuchsia-50 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide text-fuchsia-700">
                            Teste em produção
                          </span>
                        )}
                        <span className="text-xs text-slate-500">
                          Atualizada em {formatDateTime(row.updatedAt)}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-700">
                        <span>Série: <strong>{row.serie || '-'}</strong></span>
                        <span>Número DPS: <strong>{row.numero || '-'}</strong></span>
                        <span>NFS-e: <strong>{row.numeroNfse || '-'}</strong></span>
                        <span>Ambiente: <strong>{row.ambiente || '-'}</strong></span>
                      </div>
                      <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-700">
                        <span>Movimentação: <strong>{row.id}</strong></span>
                        <span>Pedido: <strong>{row.orderId || '-'}</strong></span>
                        <span>Valor: <strong>{row.order ? formatMoney(row.order.total) : '-'}</strong></span>
                      </div>
                      {row.chaveAcesso && (
                        <p className="break-all font-mono text-xs text-slate-700">
                          Chave: {row.chaveAcesso}
                        </p>
                      )}
                      {row.dpsId && (
                        <p className="break-all font-mono text-xs text-slate-500">
                          DPS: {row.dpsId}
                        </p>
                      )}
                      {row.errorLog && (
                        <p className="rounded-lg border border-rose-200 bg-white px-3 py-2 text-xs text-rose-700">
                          {row.errorLog}
                        </p>
                      )}
                      {isProductionTestNote(row) && (
                        <p className="rounded-lg border border-fuchsia-200 bg-white px-3 py-2 text-xs text-fuchsia-800">
                          Essa nota usa série <strong>900</strong> em <strong>produção</strong> e deve ser tratada como emissão de teste para revisão/cancelamento.
                        </p>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => prepareHistoryNote(row)}
                        className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        Usar na tela
                      </button>
                      <button
                        type="button"
                        onClick={() => void copyHistoryKey(row)}
                        disabled={!row.chaveAcesso}
                        className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                      >
                        Copiar chave
                      </button>
                      <button
                        type="button"
                        onClick={() => row.chaveAcesso && void handleConsultarNfseByKey(row.chaveAcesso)}
                        disabled={!row.chaveAcesso || adnConsultando}
                        className="rounded-lg bg-slate-800 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-900 disabled:opacity-50"
                      >
                        Consultar
                      </button>
                      {!isCanceled && (
                        <>
                          <button
                            type="button"
                            onClick={() => row.chaveAcesso && openConsultaPublicaByKey(row.chaveAcesso)}
                            disabled={!row.chaveAcesso}
                            className="rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                          >
                            DANFSe
                          </button>
                          <button
                            type="button"
                            onClick={() => row.chaveAcesso && void handleConsultarEExportarXml(row.chaveAcesso)}
                            disabled={!row.chaveAcesso || adnConsultando || exportingAdnXml}
                            className="rounded-lg bg-cyan-700 px-3 py-2 text-xs font-semibold text-white hover:bg-cyan-800 disabled:opacity-50"
                          >
                            XML
                          </button>
                          <button
                            type="button"
                            onClick={() => void copyHistoryXml(row)}
                            disabled={!row.chaveAcesso || adnConsultando}
                            className="rounded-lg border border-cyan-300 bg-white px-3 py-2 text-xs font-semibold text-cyan-700 hover:bg-cyan-50 disabled:opacity-50"
                          >
                            Copiar XML
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (!row.chaveAcesso) return;
                              setCancelChaveAcesso(row.chaveAcesso);
                              setCancelMotivo('Cancelamento de emissão de teste em produção.');
                              notify('info', 'Chave preparada no bloco de cancelamento.');
                            }}
                            disabled={!row.chaveAcesso}
                            className="rounded-lg bg-rose-600 px-3 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
                          >
                            Cancelar
                          </button>
                          {isProductionTestNote(row) && (
                            <button
                              type="button"
                              onClick={() => prepareProductionTestCancellation(row)}
                              disabled={!row.chaveAcesso}
                              className="rounded-lg bg-fuchsia-600 px-3 py-2 text-xs font-semibold text-white hover:bg-fuchsia-700 disabled:opacity-50"
                            >
                              Preparar cancelamento de teste
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                    );
                  })()}
                </div>
              ))
            )}
          </div>
          </div>
        </details>
      </section>
      )}
      {isDiagnosticMode && (
        <details open className="mt-4 rounded-xl border border-slate-200 bg-slate-50">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-sm font-semibold text-slate-700 marker:hidden">
            <span>Modo técnico e diagnóstico</span>
            <span className="text-slate-400">?</span>
          </summary>
          <div className="border-t border-slate-200 px-4 py-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">Fluxo guiado do diagnóstico</p>
              <h3 className="mt-1 text-lg font-bold text-slate-900">Acompanhe o envio técnico passo a passo</h3>
              <p className="mt-1 text-sm text-slate-600">
                Use esta área para colar o XML ou JSON, revisar a estrutura e só então transmitir ou consultar.
              </p>
            </div>
            <div className="rounded-full bg-slate-900 px-3 py-1 text-xs font-semibold uppercase tracking-wide text-white">
              {diagnosticProgress.doneCount} de {diagnosticProgress.totalCount} passos
            </div>
          </div>
          <p className="mt-2 text-xs font-semibold text-slate-700">
            Progresso do diagnóstico: {diagnosticProgress.percent}%
          </p>
          <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-100">
            <div className="h-full rounded-full bg-slate-800 transition-all" style={{ width: `${diagnosticProgress.percent}%` }} />
          </div>
          <div className="mt-4 grid gap-3 md:grid-cols-3">
            {diagnosticChecklist.map((item, index) => (
              <div
                key={item.step}
                role="button"
                tabIndex={0}
                onClick={() => jumpToDiagnosticStep((index + 1) as 1 | 2 | 3)}
                onKeyDown={(event) => {
                  if (event.key !== 'Enter' && event.key !== ' ') return;
                  event.preventDefault();
                  jumpToDiagnosticStep((index + 1) as 1 | 2 | 3);
                }}
                className={`rounded-2xl border p-4 shadow-sm transition focus:outline-none focus:ring-2 focus:ring-slate-400 ${
                  item.done
                    ? 'border-slate-200 bg-slate-50'
                    : index === 1 && payloadValidationErrors.length > 0
                      ? 'border-rose-400 bg-gradient-to-br from-rose-50 to-white ring-2 ring-rose-300 shadow-md'
                      : index === 1
                        ? 'border-amber-300 bg-gradient-to-br from-amber-50 to-white ring-1 ring-amber-200'
                        : 'border-slate-200 bg-white'
                } cursor-pointer`}
              >
                <div className="flex items-start gap-3">
                  <div
                    className={`mt-0.5 flex h-9 w-9 items-center justify-center rounded-full text-xs font-bold ${
                      item.done
                        ? 'bg-slate-900 text-white'
                        : index === 1 && payloadValidationErrors.length > 0
                          ? 'bg-rose-700 text-white'
                          : index === 1
                            ? 'bg-amber-600 text-white'
                            : 'bg-slate-200 text-slate-700'
                    }`}
                  >
                    {item.done ? 'OK' : String(index + 1).padStart(2, '0')}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-slate-500">Etapa {item.step}</p>
                    {index === 1 && payloadValidationErrors.length > 0 && (
                      <div className="mt-1 inline-flex items-center rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-rose-700">
                        payload com erro
                      </div>
                    )}
                    <p className="mt-1 text-sm font-bold text-slate-900">{item.title}</p>
                    <p className="mt-1 text-xs leading-5 text-slate-600">{item.detail}</p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
        <div className="mt-3 grid gap-3 md:grid-cols-2">
          <div id="nfse-diagnostic-format">
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">Formato do payload</label>
            <select
              className={input}
              value={adnContentType}
              onChange={() => setAdnContentType('application/json')}
            >
              <option value="application/json">JSON</option>
            </select>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
            Lote selecionado para vínculo fiscal: <strong>{selectedMovIds.length > 0 ? selectedMovIds.length : selectedMovId ? 1 : 0}</strong>
          </div>
        </div>
        <div id="nfse-diagnostic-payload" className="mt-3">
          <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">XML DPS assinado (opcional para conversão automática)</label>
          <textarea
            id="nfse-diagnostic-payload-textarea"
            className={`${input} min-h-32 font-mono text-xs`}
            value={dpsXmlRaw}
            onChange={(event) => setDpsXmlRaw(event.target.value)}
            placeholder="<DPS>...</DPS>"
          />
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleGerarPayloadFromXml}
              disabled={encodingDpsXml || !dpsXmlRaw.trim()}
              className="rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {encodingDpsXml ? 'Convertendo XML...' : 'Gerar dpsXmlGZipB64 a partir do XML'}
            </button>
            <span className="text-xs text-slate-500">
              O sistema converte XML assinado para o formato aceito no endpoint nacional.
            </span>
          </div>
        </div>
        <div className="mt-3">
          <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">Payload de emissão NFS-e</label>
          <textarea
            className={`${input} min-h-52 font-mono text-xs`}
            value={adnPayload}
            onChange={(event) => setAdnPayload(event.target.value)}
            placeholder={adnContentType === 'application/json' ? '{ ...payload oficial /nfse... }' : '<DPS>...</DPS>'}
          />
        </div>
        {payloadValidationErrors.length > 0 && (
          <div className="mt-2 rounded-lg border border-rose-200 bg-rose-50 p-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-rose-700">Validação de payload</p>
            <ul className="mt-1 list-disc pl-5 text-xs text-rose-700">
              {payloadValidationErrors.map((err) => (
                <li key={err}>{err}</li>
              ))}
            </ul>
          </div>
        )}
        <div id="nfse-diagnostic-actions" className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleTransmitirAutomatico}
            disabled={adnSubmitting}
            className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
          >
            {adnSubmitting ? 'Transmitindo...' : 'Transmitir NFS-e (automático)'}
          </button>
          <button
            type="button"
            onClick={handleGerarPayloadBase}
            className="rounded-lg bg-sky-600 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-700"
          >
            Gerar payload base automático
          </button>
          <button
            type="button"
            onClick={handleEmitirAdn}
            disabled={adnSubmitting}
            className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
          >
            {adnSubmitting ? 'Transmitindo...' : 'Gerar e transmitir NFS-e'}
          </button>
          <button
            type="button"
            onClick={() => setAdnPayload('')}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            Limpar payload
          </button>
        </div>

        <div className="mt-4 grid gap-3 md:grid-cols-2">
          <div className="rounded-lg border border-slate-200 p-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">Consultar NFS-e por chave</p>
            <input className={`${input} mt-2`} value={consultaChave} onChange={(e) => setConsultaChave(e.target.value)} placeholder="Chave de acesso" />
            <div className="mt-2 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleConsultarNfse}
                disabled={adnConsultando}
                className="rounded-lg bg-slate-800 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-900 disabled:opacity-60"
              >
                Consultar NFS-e
              </button>
              <button
                type="button"
                onClick={() => void handleConsultarEExportarXml()}
                disabled={adnConsultando || exportingAdnXml}
                className="rounded-lg bg-cyan-700 px-3 py-2 text-xs font-semibold text-white hover:bg-cyan-800 disabled:opacity-60"
              >
                {adnConsultando || exportingAdnXml ? 'Consultando...' : 'Consultar e baixar XML'}
              </button>
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 p-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">Consultar DPS por id</p>
            <input className={`${input} mt-2`} value={consultaDpsId} onChange={(e) => setConsultaDpsId(e.target.value)} placeholder="Id da DPS" />
            <button
              type="button"
              onClick={handleConsultarDps}
              disabled={adnConsultando}
              className="mt-2 rounded-lg bg-slate-800 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-900 disabled:opacity-60"
            >
              Consultar DPS
            </button>
          </div>
        </div>

        <div className="mt-4 rounded-lg border border-rose-200 bg-rose-50 p-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-rose-700">Cancelar NFS-e (evento oficial)</p>
          <p className="mt-1 text-xs text-rose-800">
            Para cancelar, informe a chave da NFS-e e o payload do evento (JSON com <code>pedidoRegistroEventoXmlGZipB64</code> ou XML).
          </p>
          <div className="mt-2 grid gap-2">
            <input
              className={input}
              value={cancelChaveAcesso}
              onChange={(e) => setCancelChaveAcesso(e.target.value)}
              placeholder="Chave de acesso da NFS-e"
            />
            <input
              className={input}
              value={cancelMotivo}
              onChange={(e) => setCancelMotivo(e.target.value)}
              placeholder="Motivo do cancelamento"
            />
            <textarea
              className={`${input} min-h-28 font-mono text-xs`}
              value={cancelEventoPayload}
              onChange={(e) => setCancelEventoPayload(e.target.value)}
              placeholder='{"pedidoRegistroEventoXmlGZipB64":"..."}'
            />
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleGerarCancelamentoAutomatico}
                className="rounded-lg border border-rose-300 bg-white px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100"
              >
                Gerar cancelamento automático
              </button>
              <button
                type="button"
                onClick={handleCancelarNfse}
                disabled={cancelandoNfse}
                className="rounded-lg bg-rose-600 px-3 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
              >
                {cancelandoNfse ? 'Cancelando...' : 'Transmitir cancelamento'}
              </button>
            </div>
          </div>
        </div>
        <div className="mt-4">
          <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
            <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">Retorno técnico da API</label>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={handleExportAdnResponseJson}
                disabled={exportingAdnJson}
                className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
              >
                {exportingAdnJson ? 'Exportando...' : 'Exportar JSON'}
              </button>
              <button
                type="button"
                onClick={handlePrintAdnResponse}
                className="rounded-lg bg-slate-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
              >
                Imprimir retorno técnico
              </button>
            </div>
          </div>
          <pre className="max-h-72 overflow-auto rounded-lg border border-slate-200 bg-slate-900 p-3 text-xs text-slate-100">
            {adnResponse || 'Sem retorno ainda.'}
          </pre>
        </div>
          </div>
        </details>
        )}

        <div className="mt-4">
          {nfseReturnData.success && (nfseReturnData.chaveAcesso || nfseReturnData.idDps) && (
            <div className="mb-3 rounded-xl border border-emerald-200 bg-gradient-to-r from-emerald-50 via-white to-cyan-50 p-4 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-emerald-700">NFS-e emitida com sucesso</p>
                  <h3 className="mt-1 text-lg font-bold text-slate-900">Produção pronta para operação</h3>
                  <p className="mt-1 text-sm text-slate-600">
                    A transmissão foi aceita pela SEFIN e a nota já pode ser consultada, impressa e exportada.
                  </p>
                </div>
                <div className="rounded-full bg-emerald-600 px-3 py-1 text-xs font-semibold text-white">
                  HTTP {nfseReturnData.status || 201}
                </div>
              </div>
              <div className="mt-4 grid gap-3 lg:grid-cols-2">
                <div className="rounded-lg border border-emerald-100 bg-white p-3">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Chave de acesso</p>
                  <p className="mt-1 break-all font-mono text-sm text-slate-900">{nfseReturnData.chaveAcesso || '-'}</p>
                  <button
                    type="button"
                    onClick={() => copyToClipboard(nfseReturnData.chaveAcesso, 'Chave de acesso copiada.')}
                    className="mt-2 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Copiar chave
                  </button>
                </div>
                <div className="rounded-lg border border-cyan-100 bg-white p-3">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">ID da DPS / retorno</p>
                  <p className="mt-1 break-all font-mono text-sm text-slate-900">{nfseReturnData.idDps || '-'}</p>
                  <button
                    type="button"
                    onClick={() => copyToClipboard(nfseReturnData.idDps, 'ID da DPS copiado.')}
                    className="mt-2 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Copiar ID
                  </button>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap gap-4 text-xs text-slate-600">
                <span>Processamento: {nfseReturnData.dataHoraProcessamento ? formatDateTime(nfseReturnData.dataHoraProcessamento) : '-'}</span>
                <span>Endpoint: {nfseReturnData.testedUrl || '-'}</span>
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleOpenConsultaPublica}
                  className="rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                >
                  Abrir DANFSe oficial
                </button>
                <button
                  type="button"
                  onClick={handleExportAdnXml}
                  disabled={exportingAdnXml}
                  className="rounded-lg bg-cyan-600 px-3 py-2 text-xs font-semibold text-white hover:bg-cyan-700 disabled:opacity-60"
                >
                  {exportingAdnXml ? 'Exportando XML...' : 'Baixar XML oficial'}
                </button>
                <button
                  type="button"
                  onClick={handleExportDanfsePdf}
                  className="rounded-lg bg-slate-700 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800"
                >
                  Baixar DANFSe
                </button>
              </div>
            </div>
          )}
        </div>
    </div>
  );
}

export function NfseEmissaoManual() {
  return <NfseEmissaoBase mode="operacao" />;
}

export function NfseCancelamento() {
  return <NfseEmissaoBase mode="cancelamento" />;
}

export function NfseDiagnostico() {
  return <NfseEmissaoBase mode="diagnostico" />;
}

export function NfseEmitidas() {
  return <NfseEmissaoBase mode="emitidas" />;
}






