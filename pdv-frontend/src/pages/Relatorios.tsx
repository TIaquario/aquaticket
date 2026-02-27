import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useCallback, useRef } from 'react';
import { apiUrl } from '../lib/apiBase';
import '../styles/Relatorios.css';

type TipoRelatorio =
  | 'vendas'
  | 'visitantes'
  | 'tributario'
  | 'operadores'
  | 'categorias'
  | 'operadorTurno';
type AgrupamentoVendas = 'dia' | 'semana' | 'mes';
type ReportTab = 'executivo' | TipoRelatorio;
type Notice = { type: 'success' | 'error'; text: string } | null;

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
const paymentShape = (item: any) => {
  const porFormaPagamento = item?.porFormaPagamento || {};
  return {
    dinheiro: toNumber(porFormaPagamento.dinheiro),
    pix: toNumber(porFormaPagamento.pix),
    debito: toNumber(porFormaPagamento.debito),
    credito: toNumber(porFormaPagamento.credito),
  };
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

  const activeReportType: TipoRelatorio = activeTab === 'executivo' ? 'vendas' : activeTab;

  useEffect(() => {
    if (activeTab !== 'executivo') setData(null);
  }, [activeTab]);

  const handleGerarRelatorio = async () => {
    if (!startDate || !endDate) {
      notify('error', 'Selecione as datas de inicio e fim.');
      return;
    }

    try {
      setLoading(true);
      let url = '';

      switch (activeReportType) {
        case 'vendas':
          url = apiUrl(`/relatorios/vendas?startDate=${startDate}&endDate=${endDate}&agruparPor=${agrupamento}`);
          break;
        case 'visitantes':
          url = apiUrl(`/relatorios/visitantes-hora?startDate=${startDate}&endDate=${endDate}`);
          break;
        case 'tributario':
          url = apiUrl(`/relatorios/tributario?startDate=${startDate}&endDate=${endDate}`);
          break;
        case 'operadores':
          url = apiUrl(`/relatorios/vendas-operador?startDate=${startDate}&endDate=${endDate}`);
          break;
        case 'categorias':
          url = apiUrl(`/relatorios/vendas-categoria?startDate=${startDate}&endDate=${endDate}`);
          break;
        case 'operadorTurno':
          url = apiUrl(`/relatorios/operador-turno?startDate=${startDate}&endDate=${endDate}`);
          break;
      }

      const response = await fetch(url, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      if (!response.ok) {
        triggerCriticalNotice('relatorio_geracao_falhou', 'Falha critica ao gerar relatorio no servidor.');
        throw new Error('Erro ao gerar relatorio');
      }

      const result = await response.json();
      setData(result);
      setLastGeneratedTab(activeReportType);
      notify('success', 'Relatorio gerado com sucesso.');
    } catch (error) {
      console.error('Erro:', error);
      triggerCriticalNotice('relatorio_geracao_erro', 'Modulo de relatorios com erro de execucao.');
      notify('error', 'Erro ao gerar relatorio.');
    } finally {
      setLoading(false);
    }
  };

  const handleExportarCSV = async () => {
    if (!startDate || !endDate) {
      notify('error', 'Selecione as datas e gere o relatorio primeiro.');
      return;
    }

    try {
      let url = '';

      switch (activeReportType) {
        case 'vendas':
          url = apiUrl(`/relatorios/vendas?startDate=${startDate}&endDate=${endDate}&agruparPor=${agrupamento}&format=csv`);
          break;
        case 'visitantes':
          url = apiUrl(`/relatorios/visitantes-hora?startDate=${startDate}&endDate=${endDate}&format=csv`);
          break;
        case 'tributario':
          url = apiUrl(`/relatorios/tributario?startDate=${startDate}&endDate=${endDate}&format=csv`);
          break;
        case 'operadores':
          url = apiUrl(`/relatorios/vendas-operador?startDate=${startDate}&endDate=${endDate}&format=csv`);
          break;
        case 'categorias':
          url = apiUrl(`/relatorios/vendas-categoria?startDate=${startDate}&endDate=${endDate}&format=csv`);
          break;
        case 'operadorTurno':
          url = apiUrl(`/relatorios/operador-turno?startDate=${startDate}&endDate=${endDate}&format=csv`);
          break;
      }

      const response = await fetch(url, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      if (!response.ok) {
        triggerCriticalNotice('relatorio_export_csv_falhou', 'Falha critica ao exportar CSV de relatorios.');
        throw new Error('Erro ao exportar relatorio');
      }

      const blob = await response.blob();
      const downloadUrl = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = downloadUrl;
      a.download = `relatorio_${activeReportType}_${startDate}_${endDate}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(downloadUrl);
      notify('success', 'CSV exportado com sucesso.');
    } catch (error) {
      console.error('Erro:', error);
      triggerCriticalNotice('relatorio_export_csv_erro', 'Modulo de relatorios com erro de exportacao CSV.');
      notify('error', 'Erro ao exportar relatorio.');
    }
  };

  const handleExportarPDF = async () => {
    if (!startDate || !endDate) {
      notify('error', 'Selecione as datas e gere o relatorio primeiro.');
      return;
    }

    try {
      let url = '';

      switch (activeReportType) {
        case 'vendas':
          url = apiUrl(`/reports/advanced/sales?startDate=${startDate}&endDate=${endDate}&format=pdf`);
          break;
        case 'visitantes':
          url = apiUrl(`/reports/advanced/visitors-curve?date=${startDate}&format=pdf`);
          break;
        case 'tributario': {
          const [year, month] = startDate.split('-');
          url = apiUrl(`/reports/advanced/tax-summary?year=${year}&month=${month}&format=pdf`);
          break;
        }
        case 'operadores':
          notify('error', 'Exportacao PDF para operadores ainda nao disponivel.');
          return;
        case 'categorias':
          notify('error', 'Exportacao PDF para categorias ainda nao disponivel.');
          return;
        case 'operadorTurno':
          notify('error', 'Exportacao PDF para operador/turno ainda nao disponivel.');
          return;
      }

      const response = await fetch(url, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      if (!response.ok) {
        triggerCriticalNotice('relatorio_export_pdf_falhou', 'Falha critica ao exportar PDF de relatorios.');
        throw new Error('Erro ao exportar relatorio em PDF');
      }

      const blob = await response.blob();
      const downloadUrl = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = downloadUrl;
      a.download = `relatorio_${activeReportType}_${startDate}_${endDate}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(downloadUrl);
      notify('success', 'PDF exportado com sucesso.');
    } catch (error) {
      console.error('Erro:', error);
      triggerCriticalNotice('relatorio_export_pdf_erro', 'Modulo de relatorios com erro de exportacao PDF.');
      notify('error', 'Erro ao exportar relatorio em PDF.');
    }
  };

  const renderVendasTable = () => {
    if (!data || !Array.isArray(data)) return null;

    return (
      <div className="table-container">
        <table className="relatorio-table">
          <thead>
            <tr>
              <th>Periodo</th>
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
            {data.map((item: any, index: number) => (
              <tr key={index}>
                <td>{new Date(item.periodo).toLocaleDateString('pt-BR')}</td>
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
              <td className="valor">R$ {toMoney(data.reduce((sum: number, item: any) => sum + toNumber(item.totalVendido), 0))}</td>
              <td>{data.reduce((sum: number, item: any) => sum + toNumber(item.quantidadeVendas), 0)}</td>
              <td>{data.reduce((sum: number, item: any) => sum + toNumber(item.quantidadeIngressos), 0)}</td>
              <td className="valor">-</td>
              <td className="valor">R$ {toMoney(data.reduce((sum: number, item: any) => sum + paymentShape(item).dinheiro, 0))}</td>
              <td className="valor">R$ {toMoney(data.reduce((sum: number, item: any) => sum + paymentShape(item).pix, 0))}</td>
              <td className="valor">R$ {toMoney(data.reduce((sum: number, item: any) => sum + paymentShape(item).debito, 0))}</td>
              <td className="valor">R$ {toMoney(data.reduce((sum: number, item: any) => sum + paymentShape(item).credito, 0))}</td>
              <td className="valor cancelado">R$ {toMoney(data.reduce((sum: number, item: any) => sum + toNumber(item.totalCancelado), 0))}</td>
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
            {data.map((item: any) => (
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
              <span>Periodo:</span>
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
            {data.map((item: any, index: number) => (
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
            {data.map((item: any, index: number) => (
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
              <td>{data.reduce((sum: number, item: any) => sum + toNumber(item.quantidadeVendas), 0)}</td>
              <td>{data.reduce((sum: number, item: any) => sum + toNumber(item.quantidadeIngressos), 0)}</td>
              <td className="valor">R$ {toMoney(data.reduce((sum: number, item: any) => sum + toNumber(item.totalVendido), 0))}</td>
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
            {data.map((item: any, index: number) => (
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

  const noResults =
    (Array.isArray(data) && data.length === 0) ||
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
        { label: 'Vendas no periodo', value: `${vendas}` },
        { label: 'Cancelamentos no periodo', value: `${cancelamentos}` },
      ];
    }

    return null;
  }, [data, lastGeneratedTab]);

  return (
    <div className="min-h-screen bg-slate-50 p-4 md:p-6 space-y-4">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Relatorios ERP</h1>
        <p className="text-sm text-slate-600 mt-1">Painel modular de analises e exportacoes.</p>
      </div>

      {notice && (
        <div
          className={`rounded-lg px-4 py-3 text-sm font-medium ${
            notice.type === 'success'
              ? 'bg-green-50 text-green-800 border border-green-200'
              : 'bg-red-50 text-red-800 border border-red-200'
          }`}
        >
          {notice.text}
        </div>
      )}

      {criticalNotice && (
        <div
          className={`rounded-lg px-4 py-3 text-sm font-semibold border transition-all ${
            criticalHot
              ? 'border-red-400 bg-red-50 text-red-900 animate-pulse'
              : 'border-red-300 bg-red-50 text-red-800'
          }`}
        >
          {`Alerta critico Relatorios: ${criticalNotice}`}
        </div>
      )}

      <section className={card}>
        <div className="flex flex-wrap gap-2">
          {[
            { id: 'executivo', label: 'Executivo' },
            { id: 'vendas', label: 'Vendas' },
            { id: 'categorias', label: 'Categorias' },
            { id: 'visitantes', label: 'Visitantes' },
            { id: 'tributario', label: 'Tributario' },
            { id: 'operadores', label: 'Operadores' },
            { id: 'operadorTurno', label: 'Operador/Turno' },
          ].map((tab) => (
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

      <section className={card}>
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
                <option value="mes">Mes</option>
              </select>
            </div>
          )}
          <div>
            <label htmlFor="start-date" className={label}>Data inicio</label>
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
              {loading ? 'Gerando...' : 'Gerar relatorio'}
            </button>
          </div>
        </div>

        {data && (
          <div className="flex flex-wrap gap-2 pt-1">
            <button onClick={handleExportarCSV} className="bg-emerald-600 text-white px-4 py-2 rounded-lg hover:bg-emerald-700 text-sm font-semibold">
              Exportar CSV
            </button>
            <button onClick={handleExportarPDF} className="bg-rose-600 text-white px-4 py-2 rounded-lg hover:bg-rose-700 text-sm font-semibold">
              Exportar PDF
            </button>
          </div>
        )}
      </section>

      {activeTab === 'executivo' && (
        <section className={card}>
          <h2 className="text-lg font-semibold text-slate-900">Resumo Executivo</h2>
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
            <p className="text-sm text-slate-500">Gere um relatorio para visualizar o resumo executivo.</p>
          )}
        </section>
      )}

      {data && activeTab !== 'executivo' && (
        <section className={card}>
          <h2 className="text-lg font-semibold text-slate-900">Resultado</h2>

          {noResults && (
            <div className="rounded-md border border-yellow-300 bg-yellow-50 p-4 text-yellow-800">
              Nenhum dado encontrado para o periodo selecionado.
            </div>
          )}

          {activeTab === 'vendas' && renderVendasTable()}
          {activeTab === 'categorias' && renderCategoriasTable()}
          {activeTab === 'visitantes' && renderVisitantesTable()}
          {activeTab === 'tributario' && renderTributarioData()}
          {activeTab === 'operadores' && renderOperadoresTable()}
          {activeTab === 'operadorTurno' && renderOperadorTurnoTable()}
        </section>
      )}
    </div>
  );
}
