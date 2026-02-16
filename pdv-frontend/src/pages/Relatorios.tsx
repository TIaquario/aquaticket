import { useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import '../styles/Relatorios.css';

type TipoRelatorio = 'vendas' | 'visitantes' | 'tributario' | 'operadores';
type AgrupamentoVendas = 'dia' | 'semana' | 'mes';

export function Relatorios() {
  const { token } = useAuth();
  const [tipoRelatorio, setTipoRelatorio] = useState<TipoRelatorio>('vendas');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [agrupamento, setAgrupamento] = useState<AgrupamentoVendas>('dia');
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<any>(null);

  const handleGerarRelatorio = async () => {
    if (!startDate || !endDate) {
      alert('Por favor, selecione as datas de início e fim');
      return;
    }

    try {
      setLoading(true);
      let url = '';

      switch (tipoRelatorio) {
        case 'vendas':
          url = `http://localhost:3000/relatorios/vendas?startDate=${startDate}&endDate=${endDate}&agruparPor=${agrupamento}`;
          break;
        case 'visitantes':
          url = `http://localhost:3000/relatorios/visitantes-hora?startDate=${startDate}&endDate=${endDate}`;
          break;
        case 'tributario':
          url = `http://localhost:3000/relatorios/tributario?startDate=${startDate}&endDate=${endDate}`;
          break;
        case 'operadores':
          url = `http://localhost:3000/relatorios/vendas-operador?startDate=${startDate}&endDate=${endDate}`;
          break;
      }

      const response = await fetch(url, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      if (!response.ok) {
        throw new Error('Erro ao gerar relatório');
      }

      const result = await response.json();
      console.log('Dados recebidos:', result);
      setData(result);
    } catch (error) {
      console.error('Erro:', error);
      alert('Erro ao gerar relatório');
    } finally {
      setLoading(false);
    }
  };

  const handleExportarCSV = async () => {
    if (!startDate || !endDate) {
      alert('Por favor, selecione as datas e gere o relatório primeiro');
      return;
    }

    try {
      let url = '';

      switch (tipoRelatorio) {
        case 'vendas':
          url = `http://localhost:3000/relatorios/vendas?startDate=${startDate}&endDate=${endDate}&agruparPor=${agrupamento}&format=csv`;
          break;
        case 'visitantes':
          url = `http://localhost:3000/relatorios/visitantes-hora?startDate=${startDate}&endDate=${endDate}&format=csv`;
          break;
        case 'tributario':
          url = `http://localhost:3000/relatorios/tributario?startDate=${startDate}&endDate=${endDate}&format=csv`;
          break;
        case 'operadores':
          url = `http://localhost:3000/relatorios/vendas-operador?startDate=${startDate}&endDate=${endDate}&format=csv`;
          break;
      }

      const response = await fetch(url, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      if (!response.ok) {
        throw new Error('Erro ao exportar relatório');
      }

      const blob = await response.blob();
      const downloadUrl = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = downloadUrl;
      a.download = `relatorio_${tipoRelatorio}_${startDate}_${endDate}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(downloadUrl);
    } catch (error) {
      console.error('Erro:', error);
      alert('Erro ao exportar relatório');
    }
  };

  const handleExportarPDF = async () => {
    if (!startDate || !endDate) {
      alert('Por favor, selecione as datas e gere o relatório primeiro');
      return;
    }

    try {
      let url = '';

      switch (tipoRelatorio) {
        case 'vendas':
          url = `http://localhost:3000/reports/advanced/sales?startDate=${startDate}&endDate=${endDate}&format=pdf`;
          break;
        case 'visitantes':
          url = `http://localhost:3000/reports/advanced/visitors-curve?date=${startDate}&format=pdf`;
          break;
        case 'tributario':
          const [year, month] = startDate.split('-');
          url = `http://localhost:3000/reports/advanced/tax-summary?year=${year}&month=${month}&format=pdf`;
          break;
        case 'operadores':
          alert('Exportação PDF para relatório de operadores ainda não disponível');
          return;
      }

      const response = await fetch(url, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      if (!response.ok) {
        throw new Error('Erro ao exportar relatório em PDF');
      }

      const blob = await response.blob();
      const downloadUrl = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = downloadUrl;
      a.download = `relatorio_${tipoRelatorio}_${startDate}_${endDate}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(downloadUrl);
    } catch (error) {
      console.error('Erro:', error);
      alert('Erro ao exportar relatório em PDF');
    }
  };

  const renderVendasTable = () => {
    if (!data || !Array.isArray(data)) return null;

    return (
      <div className="table-container">
        <table className="relatorio-table">
          <thead>
            <tr>
              <th>Período</th>
              <th>Total Vendido</th>
              <th>Qtd Vendas</th>
              <th>Qtd Ingressos</th>
              <th>Ticket Médio</th>
              <th>Dinheiro</th>
              <th>PIX</th>
              <th>Débito</th>
              <th>Crédito</th>
              <th>Cancelado</th>
            </tr>
          </thead>
          <tbody>
            {data.map((item: any, index: number) => (
              <tr key={index}>
                <td>{new Date(item.periodo).toLocaleDateString('pt-BR')}</td>
                <td className="valor">R$ {item.totalVendido.toFixed(2)}</td>
                <td>{item.quantidadeVendas}</td>
                <td>{item.quantidadeIngressos}</td>
                <td className="valor">R$ {item.ticketMedio.toFixed(2)}</td>
                <td className="valor">R$ {item.porFormaPagamento.dinheiro.toFixed(2)}</td>
                <td className="valor">R$ {item.porFormaPagamento.pix.toFixed(2)}</td>
                <td className="valor">R$ {item.porFormaPagamento.debito.toFixed(2)}</td>
                <td className="valor">R$ {item.porFormaPagamento.credito.toFixed(2)}</td>
                <td className="valor cancelado">R$ {item.totalCancelado.toFixed(2)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="total-row">
              <td>TOTAL</td>
              <td className="valor">R$ {data.reduce((sum: number, item: any) => sum + item.totalVendido, 0).toFixed(2)}</td>
              <td>{data.reduce((sum: number, item: any) => sum + item.quantidadeVendas, 0)}</td>
              <td>{data.reduce((sum: number, item: any) => sum + item.quantidadeIngressos, 0)}</td>
              <td className="valor">-</td>
              <td className="valor">R$ {data.reduce((sum: number, item: any) => sum + item.porFormaPagamento.dinheiro, 0).toFixed(2)}</td>
              <td className="valor">R$ {data.reduce((sum: number, item: any) => sum + item.porFormaPagamento.pix, 0).toFixed(2)}</td>
              <td className="valor">R$ {data.reduce((sum: number, item: any) => sum + item.porFormaPagamento.debito, 0).toFixed(2)}</td>
              <td className="valor">R$ {data.reduce((sum: number, item: any) => sum + item.porFormaPagamento.credito, 0).toFixed(2)}</td>
              <td className="valor cancelado">R$ {data.reduce((sum: number, item: any) => sum + item.totalCancelado, 0).toFixed(2)}</td>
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
              <th>Gráfico</th>
            </tr>
          </thead>
          <tbody>
            {data.map((item: any) => (
              <tr key={item.hora}>
                <td>{String(item.hora).padStart(2, '0')}:00</td>
                <td>{item.quantidade}</td>
                <td>{item.percentual.toFixed(2)}%</td>
                <td>
                  <div className="bar-graph">
                    <div className="bar" style={{ width: `${item.percentual}%` }}></div>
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
              <strong className="valor-positivo">R$ {data.totalBruto.toFixed(2)}</strong>
            </div>
            <div className="tributario-item">
              <span>Total Cancelamentos:</span>
              <strong className="valor-negativo">R$ {data.totalCancelamentos.toFixed(2)}</strong>
            </div>
            <div className="tributario-item">
              <span>Total Líquido:</span>
              <strong className="valor-destaque">R$ {data.totalLiquido.toFixed(2)}</strong>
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
              <span>Base Cálculo ICMS:</span>
              <strong>R$ {data.baseCalculoICMS.toFixed(2)}</strong>
            </div>
          </div>

          <div className="tributario-card">
            <h3>Cortesias</h3>
            <div className="tributario-item">
              <span>Quantidade:</span>
              <strong>{data.quantidadeCortesias}</strong>
            </div>
            <div className="tributario-item">
              <span>Valor (referência):</span>
              <strong>R$ {data.valorCortesias.toFixed(2)}</strong>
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
                  <td className="valor">R$ {item.valor.toFixed(2)}</td>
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
              <th>Ticket Médio</th>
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
                <td>{item.quantidadeVendas}</td>
                <td className="valor">R$ {item.totalVendido.toFixed(2)}</td>
                <td>{item.quantidadeIngressos}</td>
                <td className="valor">
                  R$ {item.quantidadeVendas > 0 ? (item.totalVendido / item.quantidadeVendas).toFixed(2) : '0.00'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-gray-100">
      {/* Header */}
      <div className="bg-white shadow-md p-6 mb-6">
        <div className="flex items-center gap-3">
          <span className="text-3xl">📊</span>
          <div>
            <h1 className="text-2xl font-bold text-gray-800">Relatórios Avançados</h1>
            <p className="text-gray-600">Análises e exportação de dados</p>
          </div>
        </div>
      </div>

      <main className="p-6">
        {/* Filtros */}
        <div className="bg-white rounded-lg shadow-lg p-6 mb-6">
          <h2 className="text-xl font-bold text-gray-800 mb-4">Filtros</h2>
          
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-2">
                Tipo de Relatório
              </label>
              <select
                value={tipoRelatorio}
                onChange={(e) => setTipoRelatorio(e.target.value as TipoRelatorio)}
                className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
              >
                <option value="vendas">Vendas por Período</option>
                <option value="visitantes">Visitantes por Hora</option>
                <option value="tributario">Relatório Tributário</option>
                <option value="operadores">Vendas por Operador</option>
              </select>
            </div>

            {tipoRelatorio === 'vendas' && (
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-2">
                  Agrupar Por
                </label>
                <select
                  value={agrupamento}
                  onChange={(e) => setAgrupamento(e.target.value as AgrupamentoVendas)}
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                >
                  <option value="dia">Dia</option>
                  <option value="semana">Semana</option>
                  <option value="mes">Mês</option>
                </select>
              </div>
            )}

            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-2">
                Data Início
              </label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-2">
                Data Fim
              </label>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
              />
            </div>
          </div>

          <div className="flex gap-4 mt-6">
            <button
              onClick={handleGerarRelatorio}
              disabled={loading}
              className="bg-blue-600 text-white px-6 py-3 rounded-lg hover:bg-blue-700 font-semibold shadow-md hover:shadow-lg transition-all disabled:opacity-50"
            >
              {loading ? 'Gerando...' : '📈 Gerar Relatório'}
            </button>

            {data && (
              <>
                <button
                  onClick={handleExportarCSV}
                  className="bg-green-600 text-white px-6 py-3 rounded-lg hover:bg-green-700 font-semibold shadow-md hover:shadow-lg transition-all"
                >
                  📥 Exportar CSV
                </button>
                <button
                  onClick={handleExportarPDF}
                  className="bg-red-600 text-white px-6 py-3 rounded-lg hover:bg-red-700 font-semibold shadow-md hover:shadow-lg transition-all"
                >
                  📑 Exportar PDF
                </button>
              </>
            )}
          </div>
        </div>

        {/* Resultados */}
        {data && (
          <div className="bg-white rounded-lg shadow-lg p-6">
            <h2 className="text-xl font-bold text-gray-800 mb-4">Resultados</h2>
            
            {tipoRelatorio === 'vendas' && renderVendasTable()}
            {tipoRelatorio === 'visitantes' && renderVisitantesTable()}
            {tipoRelatorio === 'tributario' && renderTributarioData()}
            {tipoRelatorio === 'operadores' && renderOperadoresTable()}
          </div>
        )}
      </main>
    </div>
  );
}
