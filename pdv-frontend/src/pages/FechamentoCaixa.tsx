import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { hasPdvPermission, pdvPermissionDeniedMessage } from '../security/pdvPermissions';
import { getBrandPrintProfile } from '../constants/brandPrint';
import { API_BASE_URL } from '../lib/apiBase';
import { printThermalReceipt } from '../utils/thermalReceiptPrint';
import '../styles/FechamentoCaixaPrint.css';
import { CenteredNotice } from '../components/CenteredNotice';

type MovimentacaoTipo = 'SUPRIMENTO' | 'SANGRIA' | 'AJUSTE_POSITIVO' | 'AJUSTE_NEGATIVO';

interface MovimentacaoCaixa {
  id: string;
  fechamentoId: string;
  userId: string;
  tipo: MovimentacaoTipo;
  valor: number;
  descricao: string | null;
  createdAt: string;
}

interface ResumoTurno {
  totalDinheiro: number;
  totalPix: number;
  totalDebito: number;
  totalCredito: number;
  totalCortesias: number;
  totalVendido: number;
  totalCancelado: number;
  quantidadeVendas: number;
  quantidadeCancela: number;
  totalSuprimentos: number;
  totalSangrias: number;
  totalAjustesPositivos: number;
  totalAjustesNegativos: number;
  saldoDinheiroEsperado: number;
  movimentacoes: MovimentacaoCaixa[];
}

interface MovimentacoesResponse {
  caixaId: string;
  total: number;
  rows: MovimentacaoCaixa[];
}

interface OpenCashier {
  caixaId: string;
  userId: string;
  operatorName: string;
  operatorEmail: string;
  openedAt: string;
}

interface OpenCashSummary {
  openCount: number;
  currentUserHasOpen: boolean;
  openCashiers: OpenCashier[];
}

const card = 'bg-white rounded-xl shadow-md border border-gray-100 p-6';
const input =
  'w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 outline-none';
const label = 'block text-sm font-medium text-gray-700 mb-1';

const tipoLabel: Record<MovimentacaoTipo, string> = {
  SUPRIMENTO: 'Suprimento',
  SANGRIA: 'Sangria',
  AJUSTE_POSITIVO: 'Ajuste Positivo',
  AJUSTE_NEGATIVO: 'Ajuste Negativo',
};

const toNumber = (value: unknown) => {
  const num = Number(value);
  return Number.isFinite(num) ? num : 0;
};

const normalizeResumo = (raw: Partial<ResumoTurno>): ResumoTurno => ({
  totalDinheiro: toNumber(raw.totalDinheiro),
  totalPix: toNumber(raw.totalPix),
  totalDebito: toNumber(raw.totalDebito),
  totalCredito: toNumber(raw.totalCredito),
  totalCortesias: toNumber(raw.totalCortesias),
  totalVendido: toNumber(raw.totalVendido),
  totalCancelado: toNumber(raw.totalCancelado),
  quantidadeVendas: Math.trunc(toNumber(raw.quantidadeVendas)),
  quantidadeCancela: Math.trunc(toNumber(raw.quantidadeCancela)),
  totalSuprimentos: toNumber(raw.totalSuprimentos),
  totalSangrias: toNumber(raw.totalSangrias),
  totalAjustesPositivos: toNumber(raw.totalAjustesPositivos),
  totalAjustesNegativos: toNumber(raw.totalAjustesNegativos),
  saldoDinheiroEsperado: toNumber(raw.saldoDinheiroEsperado),
  movimentacoes: Array.isArray(raw.movimentacoes) ? raw.movimentacoes : [],
});

const money = (value: number) => `R$ ${toNumber(value).toFixed(2)}`;

export default function FechamentoCaixa() {
  const { token, user, logout } = useAuth();
  const brand = getBrandPrintProfile();
  const isAdmin = user?.role === 'ADMIN';
  const isCashOperator = user?.role === 'ADMIN' || user?.role === 'CASHIER';
  const canOpenCash = hasPdvPermission(user?.role ?? null, 'cash.open');
  const canCloseCash = hasPdvPermission(user?.role ?? null, 'cash.close');
  const canMoveCash = isCashOperator || hasPdvPermission(user?.role ?? null, 'cash.movement');
  const [resumo, setResumo] = useState<ResumoTurno | null>(null);
  const [movimentacoes, setMovimentacoes] = useState<MovimentacaoCaixa[]>([]);
  const [openCashiers, setOpenCashiers] = useState<OpenCashier[]>([]);
  const [caixaAberto, setCaixaAberto] = useState(false);
  const [loading, setLoading] = useState(true);
  const [abrindo, setAbrindo] = useState(false);
  const [fechando, setFechando] = useState(false);
  const [movimentando, setMovimentando] = useState(false);
  const [sessionExpired, setSessionExpired] = useState(false);
  const [observacoes, setObservacoes] = useState('');
  const [suprimentoAbertura, setSuprimentoAbertura] = useState('');
  const [climaAbertura, setClimaAbertura] = useState<'SOL' | 'CHUVA' | 'NUBLADO'>('SOL');
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [showSuccess, setShowSuccess] = useState(false);
  const [showCloseConfirmModal, setShowCloseConfirmModal] = useState(false);
  const [showPrintChoiceModal, setShowPrintChoiceModal] = useState(false);
  const [movimentacaoFeatureAvailable, setMovimentacaoFeatureAvailable] = useState(true);
  const [printMode] = useState<'FECHAMENTO' | 'ABERTURA' | 'MOVIMENTACAO'>('FECHAMENTO');
  const [aberturaRecibo, setAberturaRecibo] = useState<{
    dataHora: string;
    operador: string;
    suprimentoAbertura: number;
    observacoes: string;
  } | null>(null);
  const [movimentacaoRecibo, setMovimentacaoRecibo] = useState<{
    tipo: MovimentacaoTipo;
    dataHora: string;
    operador: string;
    valor: number;
    descricao: string;
    movimentacaoId: string;
    saldoDinheiroEsperado?: number;
  } | null>(null);

  const [novaMovimentacao, setNovaMovimentacao] = useState({
    tipo: 'SUPRIMENTO' as MovimentacaoTipo,
    valor: '',
    descricao: '',
  });

  const [dinheiroContado, setDinheiroContado] = useState('');
  const [pixContado, setPixContado] = useState('');
  const [debitoContado, setDebitoContado] = useState('');
  const [creditoContado, setCreditoContado] = useState('');

  const notify = (type: 'success' | 'error', text: string) => {
    setNotice({ type, text });
    window.setTimeout(() => setNotice(null), 4000);
  };

  const finalizeCloseFlow = () => {
    setShowSuccess(true);
    window.setTimeout(() => {
      window.location.href = '/';
    }, 2200);
  };

  const printReceiptTextDirect = (
    title: string,
    lines: Array<string | null | undefined>
  ) => {
    const text = lines
      .map((line) => (line == null ? null : String(line)))
      .filter((line): line is string => line !== null)
      .join('\n');

    if (!text) return;

    printThermalReceipt({
      title,
      text,
      copyLabel: 'VIA OPERADOR',
      copies: 1,
      mode: 'IFRAME',
      fontSize: 15,
      lineHeight: 1.3,
      labelFontSize: 14,
    });
  };

const employeeSignatureBlock = () => [
    '--------------------------------',
    'ASSINATURA DO FUNCIONARIO',
    '',
    '',
    '________________________________',
  ];

  const printAberturaReceiptDirect = (recibo: {
    dataHora: string;
    operador: string;
    suprimentoAbertura: number;
    observacoes: string;
  }) => {
    printReceiptTextDirect('Abertura de Caixa', [
      `${(brand.displayName || 'AQUATICKET').toUpperCase()} - ABERTURA DE CAIXA`,
      'DADOS DA OPERACAO',
      `Operador: ${recibo.operador}`,
      `Data/Hora: ${recibo.dataHora}`,
      '--------------------------------',
      'VALOR PRINCIPAL',
      `Suprimento inicial: ${money(recibo.suprimentoAbertura)}`,
      recibo.observacoes ? '--------------------------------' : '',
      recibo.observacoes ? 'OBSERVACOES' : '',
      recibo.observacoes || '',
      '--------------------------------',
      brand.addressLine,
      brand.cityLine,
      `CNPJ: ${brand.cnpj}`,
      '--------------------------------',
      'CAIXA ABERTO',
      ...employeeSignatureBlock(),
    ]);
  };

  const printFechamentoReceiptDirect = () => {
    if (!resumo) return;
    const emittedAt = new Date().toLocaleString('pt-BR');
    const movimentoLines =
      movimentacoes.length === 0
        ? ['Sem movimentacoes.']
        : movimentacoes.slice(0, 120).map((mov) =>
            `${new Date(mov.createdAt).toLocaleString('pt-BR')} | ${tipoLabel[mov.tipo]} | ${money(mov.valor)}${mov.descricao ? ` | ${mov.descricao}` : ''}`
          );

    printReceiptTextDirect('Fechamento de Caixa', [
      `${(brand.displayName || 'AQUATICKET').toUpperCase()} - FECHAMENTO DE CAIXA`,
      'DADOS DA OPERACAO',
      `Operador: ${user?.name || '-'}`,
      `Emitido em: ${emittedAt}`,
      brand.addressLine,
      brand.cityLine,
      `CNPJ: ${brand.cnpj}`,
      '--------------------------------',
      'RESUMO PRINCIPAL',
      `Total vendido: ${money(resumo.totalVendido)}`,
      `Qtd vendas: ${String(resumo.quantidadeVendas)}`,
      `Cancelado: ${money(resumo.totalCancelado)}`,
      `Qtd cancel.: ${String(resumo.quantidadeCancela)}`,
      '--------------------------------',
      'CONFERENCIA DO CAIXA',
      `Dinheiro esperado: ${money(resumo.saldoDinheiroEsperado)}`,
      `Dinheiro contado: ${money(Number(dinheiroContado) || 0)}`,
      `PIX contado: ${money(Number(pixContado) || 0)}`,
      `Debito contado: ${money(Number(debitoContado) || 0)}`,
      `Credito contado: ${money(Number(creditoContado) || 0)}`,
      `Div. Dinheiro: ${money(divergenciaDinheiro || 0)}`,
      `Div. PIX: ${money(divergenciaPix || 0)}`,
      `Div. Debito: ${money(divergenciaDebito || 0)}`,
      `Div. Credito: ${money(divergenciaCredito || 0)}`,
      '--------------------------------',
      'MOVIMENTACOES',
      ...movimentoLines,
      observacoes.trim() ? '--------------------------------' : '',
      observacoes.trim() ? 'OBSERVACOES' : '',
      observacoes.trim() || '',
      '--------------------------------',
      'FIM DO FECHAMENTO',
      ...employeeSignatureBlock(),
    ]);
  };

  const imprimirMovimentacao = (movimentacao: Partial<MovimentacaoCaixa>, saldoDinheiroEsperado?: number) => {
    const tipo = movimentacao.tipo || 'SUPRIMENTO';
    const recibo = {
      tipo,
      dataHora: movimentacao.createdAt
        ? new Date(movimentacao.createdAt).toLocaleString('pt-BR')
        : new Date().toLocaleString('pt-BR'),
      operador: user?.name || '-',
      valor: toNumber(movimentacao.valor),
      descricao: String(movimentacao.descricao || '').trim() || '-',
      movimentacaoId: String(movimentacao.id || '-'),
      saldoDinheiroEsperado,
    };
    setMovimentacaoRecibo(recibo);
    printReceiptTextDirect(`Comprovante de ${tipoLabel[recibo.tipo]}`, [
      `${(brand.displayName || 'AQUATICKET').toUpperCase()} - COMPROVANTE DE ${tipoLabel[recibo.tipo].toUpperCase()}`,
      'DADOS DA OPERACAO',
      `Operador: ${recibo.operador}`,
      `Data/Hora: ${recibo.dataHora}`,
      `Movimentacao: ${recibo.movimentacaoId}`,
      '--------------------------------',
      'VALOR PRINCIPAL',
      `${recibo.tipo === 'SANGRIA' ? 'Valor retirado' : 'Valor adicionado'}: ${money(recibo.valor)}`,
      typeof recibo.saldoDinheiroEsperado === 'number'
        ? `Saldo esperado apos movimentacao: ${money(recibo.saldoDinheiroEsperado)}`
        : '',
      '--------------------------------',
      'DESCRICAO',
      recibo.descricao,
      '--------------------------------',
      brand.addressLine,
      brand.cityLine,
      `CNPJ: ${brand.cnpj}`,
      ...employeeSignatureBlock(),
    ]);
  };

  const authHeaders = useMemo(
    () =>
      token
        ? {
            Authorization: `Bearer ${token}`,
          }
        : null,
    [token]
  );

  const loadResumo = async () => {
    if (!authHeaders) return;
    const response = await fetch(`${API_BASE_URL}/caixa/resumo`, {
      headers: authHeaders,
    });

    if (response.status === 401) {
      setSessionExpired(true);
      logout();
      return;
    }

    if (response.status === 409) {
      setCaixaAberto(false);
      setResumo(null);
      setMovimentacoes([]);
      return;
    }

    if (!response.ok) throw new Error('Erro ao carregar resumo do caixa');

    const data = (await response.json()) as Partial<ResumoTurno>;
    setResumo(normalizeResumo(data));
    setCaixaAberto(true);
  };

  const loadStatus = async (): Promise<boolean> => {
    if (!authHeaders) return false;
    const response = await fetch(`${API_BASE_URL}/caixa/status`, {
      headers: authHeaders,
    });

    if (response.status === 401) {
      setSessionExpired(true);
      logout();
      return false;
    }

    if (!response.ok) throw new Error('Erro ao carregar status do caixa');

    const data = (await response.json()) as { isOpen?: boolean };
    const isOpen = Boolean(data?.isOpen);
    setCaixaAberto(isOpen);
    return isOpen;
  };

  const loadOpenCashSummary = async () => {
    if (!authHeaders) return;
    const response = await fetch(`${API_BASE_URL}/caixa/abertos/resumo`, {
      headers: authHeaders,
    });

    if (response.status === 401) {
      setSessionExpired(true);
      logout();
      return;
    }

    if (!response.ok) throw new Error('Erro ao carregar caixas abertos');

    const data = (await response.json()) as OpenCashSummary;
    setOpenCashiers(Array.isArray(data.openCashiers) ? data.openCashiers : []);
  };

  const loadMovimentacoes = async () => {
    if (!authHeaders) return;
    const response = await fetch(`${API_BASE_URL}/caixa/movimentacoes?limit=200`, {
      headers: authHeaders,
    });

    if (response.status === 401) {
      setSessionExpired(true);
      logout();
      return;
    }

    if (response.status === 409) {
      setMovimentacoes([]);
      return;
    }

    if (response.status === 404) {
      setMovimentacoes([]);
      setMovimentacaoFeatureAvailable(false);
      return;
    }

    if (!response.ok) throw new Error('Erro ao carregar movimentacoes do caixa');

    const data = (await response.json()) as MovimentacoesResponse;
    setMovimentacaoFeatureAvailable(true);
    setMovimentacoes(data.rows || []);
  };

  const loadAll = async () => {
    if (!authHeaders) {
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      const isOpen = await loadStatus();
      if (!isOpen) {
        setResumo(null);
        setMovimentacoes([]);
        await loadOpenCashSummary();
        return;
      }
      setOpenCashiers([]);
      await loadResumo();
      await loadMovimentacoes();
    } catch (error) {
      console.error(error);
      notify('error', 'Falha ao carregar dados do caixa.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll().catch(() => undefined);
  }, [token]);

  useEffect(() => {
    document.body.classList.add('print-fechamento-caixa');
    return () => {
      document.body.classList.remove('print-fechamento-caixa');
    };
  }, []);

  const handleAbrirCaixa = async () => {
    if (!canOpenCash) {
      notify('error', pdvPermissionDeniedMessage('cash.open'));
      return;
    }

    if (!authHeaders) {
      notify('error', 'Sessão expirada. Faça login novamente.');
      return;
    }

    const valorSuprimento = Number(suprimentoAbertura || 0);
    if (!Number.isFinite(valorSuprimento) || valorSuprimento < 0) {
      notify('error', 'Informe um suprimento inicial válido (igual ou maior que zero).');
      return;
    }
    if (!['SOL', 'CHUVA', 'NUBLADO'].includes(climaAbertura)) {
      notify('error', 'Selecione o clima na abertura do caixa.');
      return;
    }

    try {
      setAbrindo(true);
      const response = await fetch(`${API_BASE_URL}/caixa/abrir`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders,
        },
        body: JSON.stringify({
          observacoes,
          suprimentoAbertura: valorSuprimento,
          climaAbertura,
        }),
      });

      const data = await response.json().catch(() => null);

      if (response.status === 401) {
        setSessionExpired(true);
        logout();
        return;
      }

      if (!response.ok) {
        throw new Error(data?.error || 'Erro ao abrir caixa');
      }

      notify('success', 'Caixa aberto com sucesso.');
      setAberturaRecibo({
        dataHora: new Date(data?.caixa?.dataAbertura || new Date().toISOString()).toLocaleString('pt-BR'),
        operador: user?.name || '-',
        suprimentoAbertura: Number((data?.suprimentoAbertura ?? valorSuprimento).toFixed(2)),
        observacoes: [`Clima: ${climaAbertura}`, observacoes.trim()].filter(Boolean).join(' | '),
      });
      setObservacoes('');
      setSuprimentoAbertura('');
      setClimaAbertura('SOL');
      await loadAll();
      printAberturaReceiptDirect({
        dataHora: new Date(data?.caixa?.dataAbertura || new Date().toISOString()).toLocaleString('pt-BR'),
        operador: user?.name || '-',
        suprimentoAbertura: Number((data?.suprimentoAbertura ?? valorSuprimento).toFixed(2)),
        observacoes: [`Clima: ${climaAbertura}`, observacoes.trim()].filter(Boolean).join(' | '),
      });
    } catch (error) {
      const message = (error as Error).message || 'Erro ao abrir caixa.';
      if (message.toLowerCase().includes('já existe um caixa aberto no sistema')) {
        await loadOpenCashSummary().catch(() => undefined);
        notify(
          'error',
          `${message} Veja os detalhes abaixo e peça para o operador responsável fechar o caixa.`
        );
      } else {
        notify('error', message);
      }
    } finally {
      setAbrindo(false);
    }
  };

  const handleRegistrarMovimentacao = async () => {
    if (!canMoveCash) {
      notify('error', pdvPermissionDeniedMessage('cash.movement'));
      return;
    }

    if (!authHeaders) {
      notify('error', 'Sessão expirada. Faça login novamente.');
      return;
    }

    if (!movimentacaoFeatureAvailable) {
      notify('error', 'Movimentações de caixa ainda não estão disponíveis no backend ativo.');
      return;
    }

    const valor = Number(novaMovimentacao.valor);
    if (!Number.isFinite(valor) || valor <= 0) {
      notify('error', 'Informe um valor válido maior que zero.');
      return;
    }

    try {
      setMovimentando(true);
      const response = await fetch(`${API_BASE_URL}/caixa/movimentacoes`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders,
        },
        body: JSON.stringify({
          tipo: novaMovimentacao.tipo,
          valor,
          descricao: novaMovimentacao.descricao,
        }),
      });

      const data = await response.json().catch(() => null);

      if (response.status === 401) {
        setSessionExpired(true);
        logout();
        return;
      }

      if (response.status === 404) {
        setMovimentacaoFeatureAvailable(false);
        throw new Error('Endpoint de movimentações não encontrado. Reinicie/atualize o servidor.');
      }

      if (!response.ok) {
        throw new Error(data?.error || 'Erro ao registrar movimentação');
      }

      notify('success', 'Movimentação registrada com sucesso.');
      if (novaMovimentacao.tipo === 'SANGRIA' || novaMovimentacao.tipo === 'SUPRIMENTO') {
        const movimentacao = (data?.movimentacao || {
          tipo: novaMovimentacao.tipo,
          valor,
          descricao: novaMovimentacao.descricao,
          createdAt: new Date().toISOString(),
        }) as Partial<MovimentacaoCaixa>;
        const saldoApos = Number(data?.resumo?.saldoDinheiroEsperado);
        imprimirMovimentacao(
          movimentacao,
          isAdmin && Number.isFinite(saldoApos) ? saldoApos : undefined
        );
      }
      setNovaMovimentacao({ tipo: 'SUPRIMENTO', valor: '', descricao: '' });
      await loadAll();
    } catch (error) {
      notify('error', (error as Error).message || 'Erro ao registrar movimentação.');
    } finally {
      setMovimentando(false);
    }
  };

  const handleFecharCaixa = async () => {
    if (!canCloseCash) {
      notify('error', pdvPermissionDeniedMessage('cash.close'));
      return;
    }

    if (!authHeaders) {
      notify('error', 'Sessão expirada. Faça login novamente.');
      return;
    }

    const dinheiro = Number(dinheiroContado);
    const pix = Number(pixContado);
    const debito = Number(debitoContado);
    const credito = Number(creditoContado);
    const hasInvalid =
      !Number.isFinite(dinheiro) || dinheiro < 0 ||
      !Number.isFinite(pix) || pix < 0 ||
      !Number.isFinite(debito) || debito < 0 ||
      !Number.isFinite(credito) || credito < 0;
    if (hasInvalid) {
      notify('error', 'Informe os valores de fechamento (dinheiro, PIX, débito e crédito).');
      return;
    }

    try {
      setFechando(true);
      const response = await fetch(`${API_BASE_URL}/caixa/fechar`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders,
        },
        body: JSON.stringify({
          observacoes,
          conferencia: {
            dinheiroContado: dinheiro,
            pixContado: pix,
            debitoContado: debito,
            creditoContado: credito,
          },
        }),
      });

      const data = await response.json().catch(() => null);

      if (response.status === 401) {
        setSessionExpired(true);
        logout();
        return;
      }

      if (!response.ok) {
        throw new Error(data?.error || 'Erro ao fechar caixa');
      }

      setShowPrintChoiceModal(true);
    } catch (error) {
      notify('error', (error as Error).message || 'Erro ao fechar caixa.');
    } finally {
      setFechando(false);
    }
  };

  const handlePrintAfterClose = async () => {
    setShowPrintChoiceModal(false);
    printFechamentoReceiptDirect();
    finalizeCloseFlow();
  };

  const handleSkipPrintAfterClose = () => {
    setShowPrintChoiceModal(false);
    finalizeCloseFlow();
  };

  const divergenciaDinheiro = useMemo(() => {
    if (!resumo) return null;
    const contado = Number(dinheiroContado);
    if (!Number.isFinite(contado)) return null;
    return contado - resumo.saldoDinheiroEsperado;
  }, [dinheiroContado, resumo]);
  const divergenciaPix = useMemo(() => {
    if (!resumo) return null;
    const contado = Number(pixContado);
    if (!Number.isFinite(contado)) return null;
    return contado - resumo.totalPix;
  }, [pixContado, resumo]);
  const divergenciaDebito = useMemo(() => {
    if (!resumo) return null;
    const contado = Number(debitoContado);
    if (!Number.isFinite(contado)) return null;
    return contado - resumo.totalDebito;
  }, [debitoContado, resumo]);
  const divergenciaCredito = useMemo(() => {
    if (!resumo) return null;
    const contado = Number(creditoContado);
    if (!Number.isFinite(contado)) return null;
    return contado - resumo.totalCredito;
  }, [creditoContado, resumo]);
  const printedAt = useMemo(() => new Date().toLocaleString('pt-BR'), []);

  if (loading) {
    return (
      <div className="p-6">
        <div className={card}>Carregando caixa...</div>
      </div>
    );
  }

  if (sessionExpired) {
    return (
      <div className="p-6">
        <div className={card}>
          <p className="text-red-700 font-semibold">Sessão expirada. Faça login novamente.</p>
          <button
            onClick={() => (window.location.href = '/login')}
            className="mt-3 px-3 py-2 rounded border border-red-300 bg-red-50 text-red-800"
          >
            Ir para login
          </button>
        </div>
      </div>
    );
  }

  if (showSuccess) {
    return (
      <div className="p-6">
        <div className={`${card} border-green-300 bg-green-50`}>
          <p className="text-green-800 font-bold">Caixa fechado com sucesso.</p>
          <p className="text-green-700 text-sm">Redirecionando para a bilheteria...</p>
        </div>
      </div>
    );
  }

  if (!caixaAberto) {
    return (
      <div className="p-6 space-y-6">
        <CenteredNotice notice={notice} />
        <section className={card}>
          <h1 className="text-2xl font-bold text-gray-800">Abertura de Caixa</h1>
          <p className="text-sm text-gray-500 mt-1">Operador responsável: {user?.name}</p>
          <div className="mt-4 rounded-lg border border-amber-300 bg-amber-50 p-3 text-amber-800 text-sm">
            {openCashiers.length > 0
              ? 'Existe caixa aberto no sistema por outro operador. Esse caixa precisa ser fechado antes de abrir um novo.'
              : 'Não existe caixa aberto para este operador. Abra o caixa para iniciar as vendas.'}
          </div>
          {openCashiers.length > 0 && (
            <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-rose-900">Caixa aberto no sistema</h2>
                  <p className="text-sm text-rose-800">
                    Entre com o operador responsável para conferir e fechar o caixa nesta tela.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => loadOpenCashSummary().catch(() => notify('error', 'Falha ao atualizar caixas abertos.'))}
                  className="rounded-lg border border-rose-300 bg-white px-3 py-2 text-sm font-semibold text-rose-800 hover:bg-rose-100"
                >
                  Atualizar
                </button>
              </div>

              <div className="mt-3 space-y-2">
                {openCashiers.map((cashier) => (
                  <div key={cashier.caixaId} className="rounded-lg border border-rose-200 bg-white p-3 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="font-bold text-slate-900">{cashier.operatorName}</p>
                        <p className="text-slate-600">{cashier.operatorEmail}</p>
                      </div>
                      <div className="text-left sm:text-right">
                        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Aberto em</p>
                        <p className="font-semibold text-slate-800">
                          {new Date(cashier.openedAt).toLocaleString('pt-BR')}
                        </p>
                      </div>
                    </div>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          logout();
                          window.location.href = '/login';
                        }}
                        className="rounded-lg bg-slate-800 px-3 py-2 text-sm font-semibold text-white hover:bg-slate-700"
                      >
                        Entrar com este operador
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(cashier.operatorEmail).catch(() => undefined);
                          notify('success', 'E-mail do operador copiado.');
                        }}
                        className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        Copiar e-mail
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
          <div className="mt-4">
            <label className={label}>Suprimento inicial (abertura)</label>
            <input
              className={input}
              type="number"
              step="0.01"
              min="0"
              value={suprimentoAbertura}
              onChange={(e) => setSuprimentoAbertura(e.target.value)}
              placeholder="Ex.: 200.00"
            />
          </div>
          <div className="mt-4">
            <label className={label}>Clima na abertura</label>
            <select
              className={input}
              value={climaAbertura}
              onChange={(e) => setClimaAbertura(e.target.value as 'SOL' | 'CHUVA' | 'NUBLADO')}
            >
              <option value="SOL">Sol</option>
              <option value="CHUVA">Chuva</option>
              <option value="NUBLADO">Nublado</option>
            </select>
          </div>
          <div className="mt-4">
            <label className={label}>Observações de abertura</label>
            <textarea
              className={input}
              value={observacoes}
              onChange={(e) => setObservacoes(e.target.value)}
              rows={3}
              placeholder="Ex.: início do turno da manhã"
            />
          </div>
          <button
            onClick={handleAbrirCaixa}
            disabled={abrindo || !canOpenCash}
            className="mt-4 px-4 py-2 rounded-lg bg-emerald-600 text-white font-semibold hover:bg-emerald-700 disabled:opacity-60"
          >
            {abrindo ? 'Abrindo...' : 'Abrir caixa'}
          </button>
        </section>
      </div>
    );
  }

  if (!resumo) {
    return (
      <div className="p-6">
        <div className={card}>
          <p className="text-red-700 font-semibold">Erro ao carregar resumo do turno.</p>
          <button
            onClick={() => loadAll().catch(() => undefined)}
            className="mt-3 px-3 py-2 rounded border border-gray-300 bg-white"
          >
            Tentar novamente
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 space-y-6">
      <div className="fechamento-screen space-y-6">
      <section className={`${card} space-y-4`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-gray-800">Caixa operacional</h1>
            <p className="text-sm text-gray-500 mt-1">Acompanhe abertura, movimentações, conferência e fechamento do turno.</p>
          </div>
          <div className="text-xs px-2 py-1 rounded border border-emerald-300 bg-emerald-100 text-emerald-800 font-semibold">
            Caixa aberto
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600">
          Use os blocos abaixo para registrar movimentações ao longo do turno e finalizar o caixa.
        </div>
      </section>

      <CenteredNotice notice={notice} />

      {isAdmin && (
        <section className="grid grid-cols-1 md:grid-cols-3 xl:grid-cols-6 gap-3">
          <div className="rounded-lg border border-gray-200 bg-white p-3">
            <p className="text-xs text-gray-500">Total vendido</p>
            <p className="font-bold text-gray-800">R$ {resumo.totalVendido.toFixed(2)}</p>
          </div>
          <div className="rounded-lg border border-gray-200 bg-white p-3">
            <p className="text-xs text-gray-500">Vendas</p>
            <p className="font-bold text-gray-800">{resumo.quantidadeVendas}</p>
          </div>
          <div className="rounded-lg border border-cyan-200 bg-cyan-50 p-3">
            <p className="text-xs text-cyan-700">Suprimentos</p>
            <p className="font-bold text-cyan-800">R$ {resumo.totalSuprimentos.toFixed(2)}</p>
          </div>
          <div className="rounded-lg border border-rose-200 bg-rose-50 p-3">
            <p className="text-xs text-rose-700">Sangrias</p>
            <p className="font-bold text-rose-800">R$ {resumo.totalSangrias.toFixed(2)}</p>
          </div>
          <div className="rounded-lg border border-blue-200 bg-blue-50 p-3">
            <p className="text-xs text-blue-700">Dinheiro em vendas</p>
            <p className="font-bold text-blue-800">R$ {resumo.totalDinheiro.toFixed(2)}</p>
          </div>
          <div className="rounded-lg border border-amber-200 bg-amber-50 p-3">
            <p className="text-xs text-amber-700">Saldo esperado em dinheiro</p>
            <p className="font-bold text-amber-800">R$ {resumo.saldoDinheiroEsperado.toFixed(2)}</p>
          </div>
        </section>
      )}

      <section className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className={`${card} xl:col-span-2 space-y-4`}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-gray-800">Movimentações de caixa</h2>
              <p className="text-sm text-gray-500 mt-1">Registre suprimentos, sangrias e ajustes para manter o turno auditável.</p>
            </div>
            <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Histórico operacional
            </div>
          </div>
          {!movimentacaoFeatureAvailable && (
            <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-amber-800 text-sm">
              Movimentações (suprimento, sangria e ajuste) indisponíveis neste backend ativo.
              Reinicie o servidor para carregar as novas rotas.
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className={label}>Tipo</label>
              <select
                className={input}
                value={novaMovimentacao.tipo}
                onChange={(e) => setNovaMovimentacao({ ...novaMovimentacao, tipo: e.target.value as MovimentacaoTipo })}
              >
                <option value="SUPRIMENTO">Suprimento</option>
                <option value="SANGRIA">Sangria</option>
                <option value="AJUSTE_POSITIVO">Ajuste Positivo</option>
                <option value="AJUSTE_NEGATIVO">Ajuste Negativo</option>
              </select>
            </div>

            <div>
              <label className={label}>Valor</label>
              <input
                className={input}
                type="number"
                step="0.01"
                min="0"
                value={novaMovimentacao.valor}
                onChange={(e) => setNovaMovimentacao({ ...novaMovimentacao, valor: e.target.value })}
                placeholder="0,00"
              />
            </div>

            <div>
              <label className={label}>Descrição</label>
              <input
                className={input}
                value={novaMovimentacao.descricao}
                onChange={(e) => setNovaMovimentacao({ ...novaMovimentacao, descricao: e.target.value })}
                placeholder="Opcional"
              />
            </div>
          </div>

          <button
            onClick={handleRegistrarMovimentacao}
            disabled={movimentando || !movimentacaoFeatureAvailable || !canMoveCash}
            className="px-4 py-2 rounded-lg bg-slate-800 text-white font-semibold hover:bg-slate-700 disabled:opacity-60"
          >
            {movimentando ? 'Registrando...' : 'Registrar movimentação'}
          </button>

          <div className="rounded-lg border border-gray-200 overflow-hidden">
            <div className="px-3 py-2 bg-gray-50 border-b border-gray-200 text-sm font-semibold text-gray-700">
              Histórico de movimentações
            </div>
            <div className="max-h-[320px] overflow-auto">
              <table className="w-full text-sm">
                <thead className="bg-white border-b border-gray-200 sticky top-0">
                  <tr className="text-left text-gray-600">
                    <th className="px-3 py-2">Data/Hora</th>
                    <th className="px-3 py-2">Tipo</th>
                    <th className="px-3 py-2">Descrição</th>
                    <th className="px-3 py-2 text-right">Valor</th>
                    <th className="px-3 py-2 text-right">Comprovante</th>
                  </tr>
                </thead>
                <tbody>
                  {movimentacoes.length === 0 && (
                    <tr>
                      <td className="px-3 py-3 text-gray-500" colSpan={5}>
                        Nenhuma movimentação registrada.
                      </td>
                    </tr>
                  )}
                  {movimentacoes.map((mov) => (
                    <tr key={mov.id} className="border-b border-gray-100">
                      <td className="px-3 py-2 text-gray-600">
                        {new Date(mov.createdAt).toLocaleString('pt-BR')}
                      </td>
                      <td className="px-3 py-2 font-semibold text-gray-800">{tipoLabel[mov.tipo]}</td>
                      <td className="px-3 py-2 text-gray-600">{mov.descricao || '-'}</td>
                      <td
                        className={`px-3 py-2 text-right font-semibold ${
                          mov.tipo === 'SANGRIA' || mov.tipo === 'AJUSTE_NEGATIVO' ? 'text-rose-700' : 'text-emerald-700'
                        }`}
                      >
                        R$ {mov.valor.toFixed(2)}
                      </td>
                      <td className="px-3 py-2 text-right">
                        {mov.tipo === 'SANGRIA' || mov.tipo === 'SUPRIMENTO' ? (
                          <button
                            type="button"
                            onClick={() => imprimirMovimentacao(mov)}
                            className="rounded border border-slate-300 bg-slate-50 px-2 py-1 text-xs font-semibold text-slate-800 hover:bg-slate-100"
                          >
                            Imprimir
                          </button>
                        ) : (
                          <span className="text-gray-400">-</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        <aside className={`${card} space-y-4`}>
          <div>
            <h2 className="text-lg font-semibold text-gray-800">Conferência do fechamento</h2>
            <p className="text-sm text-gray-500 mt-1">Confira valores por meio de pagamento antes de concluir o turno.</p>
          </div>

          {isAdmin ? (
            <div className="space-y-2 text-sm">
              <div className="flex justify-between"><span>PIX</span><strong>R$ {resumo.totalPix.toFixed(2)}</strong></div>
              <div className="flex justify-between"><span>Débito</span><strong>R$ {resumo.totalDebito.toFixed(2)}</strong></div>
              <div className="flex justify-between"><span>Crédito</span><strong>R$ {resumo.totalCredito.toFixed(2)}</strong></div>
              <div className="flex justify-between border-t pt-2"><span>Dinheiro esperado</span><strong>R$ {resumo.saldoDinheiroEsperado.toFixed(2)}</strong></div>
            </div>
          ) : (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-600">
              Informe os valores contados no caixa. Os totais esperados por pagamento ficam disponíveis apenas para administradores.
            </div>
          )}

          <div>
            <label className={label}>Dinheiro contado no caixa</label>
            <input
              className={input}
              type="number"
              step="0.01"
              min="0"
              value={dinheiroContado}
              onChange={(e) => setDinheiroContado(e.target.value)}
              placeholder="Informe valor contado"
            />
          </div>
          <div>
            <label className={label}>PIX contado</label>
            <input
              className={input}
              type="number"
              step="0.01"
              min="0"
              value={pixContado}
              onChange={(e) => setPixContado(e.target.value)}
              placeholder="Informe valor de PIX"
            />
          </div>
          <div>
            <label className={label}>Débito contado</label>
            <input
              className={input}
              type="number"
              step="0.01"
              min="0"
              value={debitoContado}
              onChange={(e) => setDebitoContado(e.target.value)}
              placeholder="Informe valor de debito"
            />
          </div>
          <div>
            <label className={label}>Crédito contado</label>
            <input
              className={input}
              type="number"
              step="0.01"
              min="0"
              value={creditoContado}
              onChange={(e) => setCreditoContado(e.target.value)}
              placeholder="Informe valor de credito"
            />
          </div>

          {divergenciaDinheiro !== null && (
            <div
              className={`rounded-lg border p-3 text-sm ${
                Math.abs(divergenciaDinheiro) < 0.01
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                  : divergenciaDinheiro > 0
                  ? 'border-blue-300 bg-blue-50 text-blue-800'
                  : 'border-rose-300 bg-rose-50 text-rose-800'
              }`}
            >
              Divergência de dinheiro: R$ {divergenciaDinheiro.toFixed(2)}
            </div>
          )}
          {isAdmin && divergenciaPix !== null && (
            <div className="rounded-lg border border-gray-200 bg-gray-50 p-2 text-sm">
              Divergência PIX: R$ {divergenciaPix.toFixed(2)}
            </div>
          )}
          {isAdmin && divergenciaDebito !== null && (
            <div className="rounded-lg border border-gray-200 bg-gray-50 p-2 text-sm">
              Divergência Débito: R$ {divergenciaDebito.toFixed(2)}
            </div>
          )}
          {isAdmin && divergenciaCredito !== null && (
            <div className="rounded-lg border border-gray-200 bg-gray-50 p-2 text-sm">
              Divergência Crédito: R$ {divergenciaCredito.toFixed(2)}
            </div>
          )}

          <div>
            <label className={label}>Observações de fechamento</label>
            <textarea
              className={input}
              value={observacoes}
              onChange={(e) => setObservacoes(e.target.value)}
              rows={4}
              placeholder="Observações do turno"
            />
          </div>

          {isAdmin && (
            <button
              onClick={() => {
                printFechamentoReceiptDirect();
              }}
              className="w-full px-4 py-2 rounded-lg border border-gray-300 bg-white hover:bg-gray-50 font-semibold"
            >
              Imprimir fechamento
            </button>
          )}

          <button
            onClick={() => setShowCloseConfirmModal(true)}
            disabled={fechando || !canCloseCash}
            className="w-full px-4 py-3 rounded-lg bg-rose-600 text-white hover:bg-rose-700 disabled:opacity-60 font-semibold"
          >
            {fechando ? 'Fechando...' : 'Fechar caixa'}
          </button>
        </aside>
      </section>
      </div>

      <section className="cashier-print-receipt">
        {printMode === 'ABERTURA' && aberturaRecibo ? (
          <>
            <div className="receipt-logo-wrap">
              <img className="receipt-logo" src={brand.logoUrl || '/branding/logo-aquaticket.png'} alt={`Logo ${brand.displayName}`} />
            </div>
            <div className="receipt-title">{`${(brand.displayName || 'AQUATICKET').toUpperCase()} - ABERTURA DE CAIXA`}</div>
            <div className="receipt-sub">{`Operador: ${aberturaRecibo.operador}`}</div>
            <div className="receipt-sub">{`Data/Hora: ${aberturaRecibo.dataHora}`}</div>
            <div className="receipt-sep" />
            <div className="receipt-row total">
              <span>Suprimento inicial</span>
              <strong>{money(aberturaRecibo.suprimentoAbertura)}</strong>
            </div>
            {aberturaRecibo.observacoes && (
              <>
                <div className="receipt-sep" />
                <div className="receipt-title-sm">OBSERVACOES</div>
                <div className="receipt-line">{aberturaRecibo.observacoes}</div>
              </>
            )}
            <div className="receipt-sep" />
            <div className="receipt-sub">{brand.addressLine}</div>
            <div className="receipt-sub">{brand.cityLine}</div>
            <div className="receipt-sub">{`CNPJ: ${brand.cnpj}`}</div>
            <div className="receipt-sep" />
            <div className="receipt-center">CAIXA ABERTO</div>
          </>
        ) : printMode === 'MOVIMENTACAO' && movimentacaoRecibo ? (
          <>
            <div className="receipt-logo-wrap">
              <img className="receipt-logo" src={brand.logoUrl || '/branding/logo-aquaticket.png'} alt={`Logo ${brand.displayName}`} />
            </div>
            <div className="receipt-title">{`${(brand.displayName || 'AQUATICKET').toUpperCase()} - COMPROVANTE DE ${tipoLabel[movimentacaoRecibo.tipo].toUpperCase()}`}</div>
            <div className="receipt-sub">{`Operador: ${movimentacaoRecibo.operador}`}</div>
            <div className="receipt-sub">{`Data/Hora: ${movimentacaoRecibo.dataHora}`}</div>
            <div className="receipt-sub">{`Movimentação: ${movimentacaoRecibo.movimentacaoId}`}</div>
            <div className="receipt-sep" />
            <div className="receipt-row total">
              <span>{movimentacaoRecibo.tipo === 'SANGRIA' ? 'Valor retirado' : 'Valor adicionado'}</span>
              <strong>{money(movimentacaoRecibo.valor)}</strong>
            </div>
            {typeof movimentacaoRecibo.saldoDinheiroEsperado === 'number' && (
              <div className="receipt-row">
                <span>Saldo esperado após movimentação</span>
                <strong>{money(movimentacaoRecibo.saldoDinheiroEsperado)}</strong>
              </div>
            )}
            <div className="receipt-sep" />
            <div className="receipt-title-sm">DESCRIÇÃO</div>
            <div className="receipt-line">{movimentacaoRecibo.descricao}</div>
            <div className="receipt-sep" />
            <div className="receipt-sub">{brand.addressLine}</div>
            <div className="receipt-sub">{brand.cityLine}</div>
            <div className="receipt-sub">{`CNPJ: ${brand.cnpj}`}</div>
            <div className="receipt-sep" />
            <div className="receipt-signature-block">
              <div className="receipt-center">ASSINATURA DO RESPONSÁVEL</div>
              <div className="receipt-signature-space" />
              <div className="receipt-line receipt-signature-line">________________________________</div>
            </div>
          </>
        ) : (
          <>
            <div className="receipt-logo-wrap">
              <img className="receipt-logo" src={brand.logoUrl || '/branding/logo-aquaticket.png'} alt={`Logo ${brand.displayName}`} />
            </div>
            <div className="receipt-title">{`${(brand.displayName || 'AQUATICKET').toUpperCase()} - FECHAMENTO DE CAIXA`}</div>
            <div className="receipt-sub">{`Operador: ${user?.name || '-'}`}</div>
            <div className="receipt-sub">{`Emitido em: ${printedAt}`}</div>
            <div className="receipt-sub">{brand.addressLine}</div>
            <div className="receipt-sub">{brand.cityLine}</div>
            <div className="receipt-sub">{`CNPJ: ${brand.cnpj}`}</div>
            <div className="receipt-sep" />

            <div className="receipt-row">
              <span>Total vendido</span>
              <strong>{money(resumo.totalVendido)}</strong>
            </div>
            <div className="receipt-row">
              <span>Qtd vendas</span>
              <strong>{resumo.quantidadeVendas}</strong>
            </div>
            <div className="receipt-row">
              <span>Total cancelado</span>
              <strong>{money(resumo.totalCancelado)}</strong>
            </div>
            <div className="receipt-row">
              <span>Qtd cancelamentos</span>
              <strong>{resumo.quantidadeCancela}</strong>
            </div>
            <div className="receipt-sep" />

        <div className="receipt-row">
          <span>Dinheiro</span>
          <strong>{money(resumo.totalDinheiro)}</strong>
        </div>
        <div className="receipt-row">
          <span>PIX</span>
          <strong>{money(resumo.totalPix)}</strong>
        </div>
        <div className="receipt-row">
          <span>Débito</span>
          <strong>{money(resumo.totalDebito)}</strong>
        </div>
        <div className="receipt-row">
          <span>Crédito</span>
          <strong>{money(resumo.totalCredito)}</strong>
        </div>
        <div className="receipt-row">
          <span>Cortesias</span>
          <strong>{money(resumo.totalCortesias)}</strong>
        </div>
        <div className="receipt-sep" />

        <div className="receipt-row">
          <span>Suprimentos</span>
          <strong>{money(resumo.totalSuprimentos)}</strong>
        </div>
        <div className="receipt-row">
          <span>Sangrias</span>
          <strong>{money(resumo.totalSangrias)}</strong>
        </div>
        <div className="receipt-row">
          <span>Ajuste +</span>
          <strong>{money(resumo.totalAjustesPositivos)}</strong>
        </div>
        <div className="receipt-row">
          <span>Ajuste -</span>
          <strong>{money(resumo.totalAjustesNegativos)}</strong>
        </div>
        <div className="receipt-row total">
          <span>Dinheiro esperado</span>
          <strong>{money(resumo.saldoDinheiroEsperado)}</strong>
        </div>
        <div className="receipt-row">
          <span>Dinheiro contado</span>
          <strong>{money(Number(dinheiroContado) || 0)}</strong>
        </div>
        <div className="receipt-row">
          <span>PIX contado</span>
          <strong>{money(Number(pixContado) || 0)}</strong>
        </div>
        <div className="receipt-row">
          <span>Débito contado</span>
          <strong>{money(Number(debitoContado) || 0)}</strong>
        </div>
        <div className="receipt-row">
          <span>Crédito contado</span>
          <strong>{money(Number(creditoContado) || 0)}</strong>
        </div>
        <div className="receipt-row">
          <span>Div. Dinheiro</span>
          <strong>{money(divergenciaDinheiro || 0)}</strong>
        </div>
        <div className="receipt-row">
          <span>Div. PIX</span>
          <strong>{money(divergenciaPix || 0)}</strong>
        </div>
        <div className="receipt-row">
          <span>Div. Débito</span>
          <strong>{money(divergenciaDebito || 0)}</strong>
        </div>
        <div className="receipt-row">
          <span>Div. Crédito</span>
          <strong>{money(divergenciaCredito || 0)}</strong>
        </div>
        <div className="receipt-sep" />

        <div className="receipt-title-sm">MOVIMENTACOES</div>
        {movimentacoes.length === 0 && <div className="receipt-line">Sem movimentacoes.</div>}
        {movimentacoes.slice(0, 120).map((mov) => (
          <div key={mov.id} className="receipt-line">
            {`${new Date(mov.createdAt).toLocaleString('pt-BR')} | ${tipoLabel[mov.tipo]} | ${money(mov.valor)}`}
            {mov.descricao ? ` | ${mov.descricao}` : ''}
          </div>
        ))}

        {observacoes.trim() && (
          <>
            <div className="receipt-sep" />
            <div className="receipt-title-sm">OBSERVACOES</div>
            <div className="receipt-line">{observacoes}</div>
          </>
        )}

            <div className="receipt-sep" />
            <div className="receipt-center">FIM DO FECHAMENTO</div>
          </>
        )}
      </section>

      {showCloseConfirmModal && (
        <div className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-5 shadow-2xl">
            <h3 className="text-lg font-bold text-slate-900">Confirmar fechamento</h3>
            <p className="mt-2 text-sm text-slate-600">
              Deseja realmente fechar o caixa? Esta ação não pode ser desfeita.
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                onClick={() => setShowCloseConfirmModal(false)}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100"
              >
                Cancelar
              </button>
              <button
                onClick={async () => {
                  setShowCloseConfirmModal(false);
                  await handleFecharCaixa();
                }}
                className="rounded-lg bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700"
              >
                Confirmar fechamento
              </button>
            </div>
          </div>
        </div>
      )}

      {showPrintChoiceModal && (
        <div className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-5 shadow-2xl">
            <h3 className="text-lg font-bold text-slate-900">Fechamento concluído</h3>
            <p className="mt-2 text-sm text-slate-600">
              Deseja imprimir o comprovante de fechamento agora?
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                onClick={handleSkipPrintAfterClose}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100"
              >
                Continuar sem imprimir
              </button>
              <button
                onClick={() => {
                  handlePrintAfterClose().catch(() => finalizeCloseFlow());
                }}
                className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
              >
                Imprimir agora
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

