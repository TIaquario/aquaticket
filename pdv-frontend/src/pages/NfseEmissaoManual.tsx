import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { apiUrl } from '../lib/apiBase';
import { CenteredNotice } from '../components/CenteredNotice';
import { exportCustomPdf, exportCustomXlsx } from '../lib/reportExport';

type Notice = { type: 'success' | 'error' | 'info'; text: string } | null;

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
  prestadorUf: string;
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

const card = 'bg-white border border-slate-200 rounded-xl shadow-sm';
const input =
  'w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500';

const formatDateTime = (value?: string | null) => {
  if (!value) return '-';
  const dt = new Date(value);
  if (Number.isNaN(dt.getTime())) return value;
  return dt.toLocaleString('pt-BR');
};

const formatMoney = (value?: number | null) => `R$ ${Number(value || 0).toFixed(2)}`;
const moneyToCents = (value?: number | null) => Math.round(Number(value || 0) * 100);

const hasPlaceholderToken = (value: unknown): boolean => String(value ?? '').toUpperCase().includes('PREENCHER_');

const validateNfsePayloadForSubmit = (payload: unknown): string[] => {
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
    { label: 'dps.prestador.inscricaoMunicipal', value: prestador?.inscricaoMunicipal },
    { label: 'dps.prestador.codigoMunicipio', value: prestador?.codigoMunicipio },
    { label: 'dps.tomador.cpfCnpj', value: tomador?.cpfCnpj },
    { label: 'dps.tomador.razaoNome', value: tomador?.razaoNome },
    { label: 'dps.servico.codigoServicoMunicipio', value: servico?.codigoServicoMunicipio },
    { label: 'dps.servico.itemListaServico', value: servico?.itemListaServico },
    { label: 'dps.servico.codigoTributacaoMunicipio', value: servico?.codigoTributacaoMunicipio },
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

export function NfseEmissaoManual() {
  const { token, logout } = useAuth();
  const [notice, setNotice] = useState<Notice>(null);
  const [loadingList, setLoadingList] = useState(false);
  const [query, setQuery] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [activePreset, setActivePreset] = useState<'custom' | 'today' | '7d' | '30d'>('custom');
  const [rows, setRows] = useState<PendenteRow[]>([]);
  const [selectedMovId, setSelectedMovId] = useState('');
  const [selectedMovIds, setSelectedMovIds] = useState<string[]>([]);
  const [details, setDetails] = useState<DadosResponse | null>(null);
  const [batchPreviewLoading, setBatchPreviewLoading] = useState(false);
  const [batchPreviewError, setBatchPreviewError] = useState<string>('');
  const [batchPreviewItems, setBatchPreviewItems] = useState<ConsolidatedItem[]>([]);
  const [exportingXlsx, setExportingXlsx] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [adnPayload, setAdnPayload] = useState('');
  const [adnContentType, setAdnContentType] = useState<'application/json' | 'application/xml'>('application/json');
  const [adnSubmitting, setAdnSubmitting] = useState(false);
  const [adnResponse, setAdnResponse] = useState('');
  const [consultaChave, setConsultaChave] = useState('');
  const [consultaDpsId, setConsultaDpsId] = useState('');
  const [adnConsultando, setAdnConsultando] = useState(false);
  const [payloadValidationErrors, setPayloadValidationErrors] = useState<string[]>([]);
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
    prestadorUf: 'SP',
  });

  const notify = (type: 'success' | 'error' | 'info', text: string) => {
    setNotice({ type, text });
    window.setTimeout(() => setNotice(null), 6000);
  };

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

  const handleSelect = (movId: string) => {
    setSelectedMovId(movId);
    void loadDetails(movId);
  };

  const isSelected = (movId: string) => selectedMovIds.includes(movId);

  const toggleSelection = (movId: string) => {
    setSelectedMovIds((current) => (current.includes(movId) ? current.filter((id) => id !== movId) : [...current, movId]));
  };

  const toggleSelectAllFiltered = () => {
    const filteredIds = filteredRows.map((row) => row.id);
    const allSelected = filteredIds.length > 0 && filteredIds.every((id) => selectedMovIds.includes(id));
    if (allSelected) {
      setSelectedMovIds((current) => current.filter((id) => !filteredIds.includes(id)));
      return;
    }
    setSelectedMovIds((current) => Array.from(new Set([...current, ...filteredIds])));
  };

  const selectedRows = useMemo(() => {
    const set = new Set(selectedMovIds);
    return rows.filter((row) => set.has(row.id));
  }, [rows, selectedMovIds]);

  const selectedTotal = useMemo(
    () => selectedRows.reduce((sum, row) => sum + Number(row.order?.total || 0), 0),
    [selectedRows],
  );

  useEffect(() => {
    void loadList();
  }, [loadList]);

  useEffect(() => {
    const loadAutofillConfig = async () => {
      if (!token) return;
      try {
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
        const prestadorInscricaoMunicipal = String(company.cityRegistration || '').trim();
        const prestadorUf = String(company.state || 'SP').trim().toUpperCase() || 'SP';

        setNfseAutofillConfig({
          ambiente,
          prestadorCnpj,
          prestadorInscricaoMunicipal,
          prestadorUf,
        });
      } catch {
        // Sem bloquear o fluxo: se falhar, o usuário ainda pode preencher manualmente.
      }
    };

    void loadAutofillConfig();
  }, [logout, token]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(NFSE_DEFAULTS_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Partial<NfseMunicipalDefaults>;
      setMunicipalDefaults((prev) => ({
        ...prev,
        ...parsed,
      }));
    } catch {
      // no-op
    }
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

  const handleEmitirAdn = async () => {
    if (!token) return;
    const payloadText = adnPayload.trim();
    if (!payloadText) {
      notify('error', 'Informe o payload da emissao NFS-e.');
      return;
    }
    const idsToSend = selectedMovIds.length > 0 ? selectedMovIds : selectedMovId ? [selectedMovId] : [];

    let payload: unknown = payloadText;
    if (adnContentType === 'application/json') {
      try {
        payload = JSON.parse(payloadText);
      } catch {
        notify('error', 'Payload JSON invalido.');
        return;
      }

      const errors = validateNfsePayloadForSubmit(payload);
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
          contentType: adnContentType,
          movimentacaoIds: idsToSend,
        }),
      });
      if (response.status === 401) {
        logout();
        return;
      }
      const data = (await response.json()) as { success?: boolean; status?: number; error?: string; data?: unknown };
      if (!response.ok) throw new Error(data.error || 'Falha na emissao pelo Sistema Nacional NFS-e.');
      setAdnResponse(JSON.stringify(data, null, 2));
      notify(data.success ? 'success' : 'info', `Retorno ADN HTTP ${data.status ?? response.status}.`);
    } catch (error) {
      setAdnResponse(String((error as Error).message || error));
      notify('error', (error as Error).message);
    } finally {
      setAdnSubmitting(false);
    }
  };

  const buildPayloadBase = (ids: string[]) => {
    const clienteNome = details?.emissaoManualNfse?.cliente?.nome?.trim() || 'CONSUMIDOR FINAL';
    const clienteCpf = (details?.emissaoManualNfse?.cliente?.documento || '').replace(/\D/g, '');
    const clienteEmail = details?.emissaoManualNfse?.cliente?.email?.trim() || '';
    const clienteTelefone = (details?.emissaoManualNfse?.cliente?.telefone || '').replace(/\D/g, '');
    const totalCents = moneyToCents(selectedTotal);
    const now = new Date();
    const isoDate = now.toISOString();
    const competencia = isoDate.slice(0, 10);
    const idBase = `AQT-${competencia.replace(/-/g, '')}-${ids[0].slice(0, 8)}-${ids.length}`;
    const numeroBase = String(Date.now()).slice(-15).padStart(15, '0');

    const aliquotaPercent = Number(String(municipalDefaults.aliquotaPercentual || '').replace(',', '.'));
    const aliquotaDecimal = Number.isFinite(aliquotaPercent) ? aliquotaPercent / 100 : 0;

    return {
      ambiente: nfseAutofillConfig.ambiente,
      dps: {
        id: idBase,
        versao: '1.00',
        serie: '00001',
        numero: numeroBase,
        dataEmissao: isoDate,
        competencia,
        naturezaOperacao: 1,
        regimeEspecialTributacao: 0,
        optanteSimplesNacional: true,
        incentivadorCultural: false,
        status: 1,
        prestador: {
          cpfCnpj: nfseAutofillConfig.prestadorCnpj || 'PREENCHER_CNPJ_PRESTADOR',
          inscricaoMunicipal: nfseAutofillConfig.prestadorInscricaoMunicipal || 'PREENCHER_IM_PRESTADOR',
          codigoMunicipio: municipalDefaults.codigoMunicipio || 'PREENCHER_COD_IBGE_MUNICIPIO',
        },
        tomador: {
          tipoPessoa: clienteCpf.length === 14 ? 2 : 1,
          cpfCnpj: clienteCpf || 'PREENCHER_CPF_CNPJ_TOMADOR',
          razaoNome: clienteNome,
          email: clienteEmail || 'PREENCHER_EMAIL_TOMADOR',
          telefone: clienteTelefone || 'PREENCHER_TELEFONE_TOMADOR',
          endereco: {
            logradouro: 'PREENCHER_LOGRADOURO',
            numero: 'S/N',
            bairro: 'PREENCHER_BAIRRO',
            codigoMunicipio: municipalDefaults.codigoMunicipio || 'PREENCHER_COD_IBGE_MUNICIPIO',
            uf: nfseAutofillConfig.prestadorUf || 'SP',
            cep: 'PREENCHER_CEP',
          },
        },
        servico: {
          codigoServicoMunicipio: municipalDefaults.codigoServicoMunicipio || 'PREENCHER_COD_SERVICO_MUNICIPAL',
          itemListaServico: municipalDefaults.itemListaServico || 'PREENCHER_ITEM_LISTA_SERVICO',
          cnae: municipalDefaults.cnae || 'PREENCHER_CNAE',
          codigoTributacaoMunicipio: municipalDefaults.codigoTributacaoMunicipio || 'PREENCHER_COD_TRIBUTACAO_MUNICIPIO',
          discriminacao: `Venda de ingressos AquaTicket - lote manual: ${ids.join(', ')}`,
          codigoMunicipioPrestacao:
            municipalDefaults.codigoMunicipioPrestacao || municipalDefaults.codigoMunicipio || 'PREENCHER_COD_IBGE_MUNICIPIO_PRESTACAO',
          valorServicos: totalCents,
          valorDeducoes: 0,
          valorPis: 0,
          valorCofins: 0,
          valorInss: 0,
          valorIr: 0,
          valorCsll: 0,
          issRetido: 2,
          valorIss: 0,
          outrasRetencoes: 0,
          baseCalculo: totalCents,
          aliquota: Number(aliquotaDecimal.toFixed(6)),
          valorLiquidoNfse: totalCents,
        },
        intermediario: null,
        construcaoCivil: null,
        informacoesAdicionais: `Gerado automaticamente no AquaTicket para ${ids.length} venda(s).`,
      },
    };
  };

  const handleGerarPayloadBase = () => {
    const ids = selectedMovIds.length > 0 ? selectedMovIds : selectedMovId ? [selectedMovId] : [];
    if (ids.length === 0) {
      notify('error', 'Selecione ao menos uma venda para gerar o payload.');
      return;
    }
    const payloadBase = buildPayloadBase(ids);

    setAdnContentType('application/json');
    setAdnPayload(JSON.stringify(payloadBase, null, 2));
    setPayloadValidationErrors([]);
    notify('success', 'Payload base gerado. Revise campos PREENCHER_* antes de transmitir.');
  };

  const handleSalvarMunicipalDefaults = () => {
    try {
      localStorage.setItem(NFSE_DEFAULTS_STORAGE_KEY, JSON.stringify(municipalDefaults));
      notify('success', 'Parâmetros municipais salvos no painel.');
    } catch {
      notify('error', 'Não foi possível salvar os parâmetros municipais.');
    }
  };

  useEffect(() => {
    const ids = selectedMovIds.length > 0 ? selectedMovIds : selectedMovId ? [selectedMovId] : [];
    if (ids.length === 0) return;
    if (adnContentType !== 'application/json') return;
    const payloadBase = buildPayloadBase(ids);
    setAdnPayload(JSON.stringify(payloadBase, null, 2));
    setPayloadValidationErrors([]);
  }, [selectedMovIds, selectedMovId, selectedTotal, details, municipalDefaults, nfseAutofillConfig, adnContentType]);

  const handleConsultarNfse = async () => {
    if (!token) return;
    const chave = consultaChave.trim();
    if (!chave) {
      notify('error', 'Informe a chave de acesso da NFS-e.');
      return;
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
      notify('success', 'Consulta de NFS-e realizada.');
    } catch (error) {
      notify('error', (error as Error).message);
    } finally {
      setAdnConsultando(false);
    }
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

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-slate-200 bg-gradient-to-r from-slate-50 via-white to-cyan-50 p-4 shadow-sm sm:p-5">
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_auto] xl:items-center">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-cyan-700">Fiscal • NFS-e</p>
          <h1 className="mt-1 text-2xl font-bold text-slate-900">Emissão manual de NFS-e</h1>
          <p className="mt-2 max-w-3xl text-sm text-slate-600">
            Selecione as vendas pendentes e transmita a NFS-e pelo sistema nacional com payload consolidado.
          </p>
        </div>
        <div className="grid w-full gap-2 sm:grid-cols-3 xl:w-auto xl:min-w-[34rem]">
          <button
            type="button"
            onClick={handleExportXlsx}
            disabled={exportingXlsx}
            className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
          >
            {exportingXlsx ? 'Exportando XLSX...' : 'Exportar XLSX'}
          </button>
          <button
            type="button"
            onClick={handleExportPdf}
            disabled={exportingPdf}
            className="rounded-lg bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
          >
            {exportingPdf ? 'Exportando PDF...' : 'Exportar PDF'}
          </button>
          <button
            type="button"
            onClick={() => void loadList()}
            disabled={loadingList}
            className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
          >
            {loadingList ? 'Atualizando...' : 'Atualizar pendências'}
          </button>
        </div>
        </div>
      </div>

      <CenteredNotice notice={notice} />

      <section className={`${card} p-4`}>
        <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_auto]">
          <input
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
            filteredRows.map((row) => (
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
                <div className="mb-2">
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
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-bold text-slate-900">Mov. fiscal #{row.id}</p>
                  <p className="text-xs text-slate-500">Criado em {formatDateTime(row.createdAt)}</p>
                </div>
                <p className="mt-1 text-xs text-slate-700">
                  Pedido #{row.orderId} • {formatMoney(row.order.total)} • {row.order.items.length} item(ns)
                </p>
              </button>
            ))
          )}
        </div>
      </section>

      <section className={`${card} p-4`}>
        <h2 className="text-lg font-semibold text-slate-900">Sistema Nacional NFS-e (emissao dentro do AquaTicket)</h2>
        <p className="mt-1 text-sm text-slate-600">
          Envie o payload oficial para <code>/nfse</code> via mTLS e consulte retorno por chave de acesso ou id da DPS.
        </p>
        <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-amber-800">Parâmetros municipais fixos</p>
          <div className="mt-2 grid gap-2 md:grid-cols-4">
            <input className={input} placeholder="Código município (IBGE)" value={municipalDefaults.codigoMunicipio} onChange={(e) => setMunicipalDefaults((p) => ({ ...p, codigoMunicipio: e.target.value }))} />
            <input className={input} placeholder="Município prestação (IBGE)" value={municipalDefaults.codigoMunicipioPrestacao} onChange={(e) => setMunicipalDefaults((p) => ({ ...p, codigoMunicipioPrestacao: e.target.value }))} />
            <input className={input} placeholder="Código serviço municipal" value={municipalDefaults.codigoServicoMunicipio} onChange={(e) => setMunicipalDefaults((p) => ({ ...p, codigoServicoMunicipio: e.target.value }))} />
            <input className={input} placeholder="Item lista serviço" value={municipalDefaults.itemListaServico} onChange={(e) => setMunicipalDefaults((p) => ({ ...p, itemListaServico: e.target.value }))} />
            <input className={input} placeholder="Código tributação município" value={municipalDefaults.codigoTributacaoMunicipio} onChange={(e) => setMunicipalDefaults((p) => ({ ...p, codigoTributacaoMunicipio: e.target.value }))} />
            <input className={input} placeholder="CNAE" value={municipalDefaults.cnae} onChange={(e) => setMunicipalDefaults((p) => ({ ...p, cnae: e.target.value }))} />
            <input className={input} placeholder="Alíquota ISS (%) ex: 2.00" value={municipalDefaults.aliquotaPercentual} onChange={(e) => setMunicipalDefaults((p) => ({ ...p, aliquotaPercentual: e.target.value }))} />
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
        </div>
        <div className="mt-3 grid gap-3 md:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">Formato do payload</label>
            <select
              className={input}
              value={adnContentType}
              onChange={(event) => setAdnContentType(event.target.value as 'application/json' | 'application/xml')}
            >
              <option value="application/json">JSON</option>
              <option value="application/xml">XML</option>
            </select>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
            Lote selecionado para vinculo fiscal: <strong>{selectedMovIds.length > 0 ? selectedMovIds.length : selectedMovId ? 1 : 0}</strong>
          </div>
        </div>
        <div className="mt-3">
          <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">Payload de emissao NFS-e</label>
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
        <div className="mt-3 flex flex-wrap gap-2">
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
            <button
              type="button"
              onClick={handleConsultarNfse}
              disabled={adnConsultando}
              className="mt-2 rounded-lg bg-slate-800 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-900 disabled:opacity-60"
            >
              Consultar NFS-e
            </button>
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

        <div className="mt-4">
          <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">Retorno da API nacional</label>
          <pre className="max-h-72 overflow-auto rounded-lg border border-slate-200 bg-slate-900 p-3 text-xs text-slate-100">
            {adnResponse || 'Sem retorno ainda.'}
          </pre>
        </div>
      </section>
    </div>
  );
}
