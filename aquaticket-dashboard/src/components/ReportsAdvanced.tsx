import { useState } from 'react';

export function ReportsAdvanced() {
  const [loading, setLoading] = useState(false);

  // Estados para filtros
  const [salesStartDate, setSalesStartDate] = useState('');
  const [salesEndDate, setSalesEndDate] = useState('');
  const [visitorsCurveDate, setVisitorsCurveDate] = useState('');
  const [taxYear, setTaxYear] = useState(new Date().getFullYear().toString());
  const [taxMonth, setTaxMonth] = useState((new Date().getMonth() + 1).toString());

  const API_URL = 'http://localhost:3000';
  const token = localStorage.getItem('auth_token');

  // Função genérica para download
  const downloadReport = async (endpoint: string, filename: string) => {
    setLoading(true);
    try {
      const response = await fetch(`${API_URL}${endpoint}`, {
        headers: {
          'Authorization': `Bearer ${token}`,
        },
      });

      if (!response.ok) {
        throw new Error('Erro ao gerar relatório');
      }

      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);

      alert('✅ Relatório baixado com sucesso!');
    } catch (error) {
      console.error('Erro ao baixar relatório:', error);
      alert('❌ Erro ao baixar relatório');
    } finally {
      setLoading(false);
    }
  };

  // Relatório 1: Vendas
  const handleSalesReport = (format: 'csv' | 'pdf') => {
    if (!salesStartDate || !salesEndDate) {
      alert('⚠️ Selecione as datas de início e fim');
      return;
    }

    const filename = `vendas_${salesStartDate}_${salesEndDate}.${format}`;
    const endpoint = `/reports/advanced/sales?startDate=${salesStartDate}&endDate=${salesEndDate}&format=${format}`;
    downloadReport(endpoint, filename);
  };

  // Relatório 2: Curva de Visitantes
  const handleVisitorsCurve = (format: 'csv' | 'pdf') => {
    if (!visitorsCurveDate) {
      alert('⚠️ Selecione a data');
      return;
    }

    const filename = `curva_visitantes_${visitorsCurveDate}.${format}`;
    const endpoint = `/reports/advanced/visitors-curve?date=${visitorsCurveDate}&format=${format}`;
    downloadReport(endpoint, filename);
  };

  // Relatório 3: Resumo Tributário
  const handleTaxSummary = (format: 'csv' | 'pdf') => {
    if (!taxYear || !taxMonth) {
      alert('⚠️ Selecione ano e mês');
      return;
    }

    const filename = `resumo_tributario_${taxYear}_${taxMonth}.${format}`;
    const endpoint = `/reports/advanced/tax-summary?year=${taxYear}&month=${taxMonth}&format=${format}`;
    downloadReport(endpoint, filename);
  };

  return (
    <div className="p-6 max-w-7xl mx-auto">
      <div className="mb-8">
        <h1 className="text-3xl font-bold text-gray-900 mb-2">📊 Relatórios Avançados</h1>
        <p className="text-gray-600">Relatórios para gestão, contabilidade e planejamento</p>
      </div>

      {loading && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
          <div className="bg-white p-8 rounded-lg text-center">
            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto mb-4"></div>
            <p className="text-gray-700">Gerando relatório...</p>
          </div>
        </div>
      )}

      {/* RELATÓRIO 1: VENDAS POR PERÍODO */}
      <div className="bg-white rounded-lg shadow-md p-6 mb-6">
        <h2 className="text-2xl font-semibold text-gray-800 mb-2">📈 Relatório de Vendas por Período</h2>
        <p className="text-gray-600 mb-4">Analise vendas, ticket médio e formas de pagamento</p>

        <div className="grid grid-cols-2 gap-4 mb-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">Data Início:</label>
            <input
              type="date"
              value={salesStartDate}
              onChange={(e) => setSalesStartDate(e.target.value)}
              className="w-full px-4 py-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">Data Fim:</label>
            <input
              type="date"
              value={salesEndDate}
              onChange={(e) => setSalesEndDate(e.target.value)}
              className="w-full px-4 py-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500"
            />
          </div>
        </div>

        <div className="flex gap-3">
          <button
            onClick={() => handleSalesReport('csv')}
            disabled={loading}
            className="px-6 py-2 bg-green-600 text-white rounded-md hover:bg-green-700 disabled:bg-gray-400"
          >
            📄 Exportar CSV (Excel)
          </button>
          <button
            onClick={() => handleSalesReport('pdf')}
            disabled={loading}
            className="px-6 py-2 bg-red-600 text-white rounded-md hover:bg-red-700 disabled:bg-gray-400"
          >
            📑 Exportar PDF
          </button>
        </div>
      </div>

      {/* RELATÓRIO 2: CURVA DE VISITANTES */}
      <div className="bg-white rounded-lg shadow-md p-6 mb-6">
        <h2 className="text-2xl font-semibold text-gray-800 mb-2">👥 Curva de Visitantes por Hora</h2>
        <p className="text-gray-600 mb-4">Identifique horários de pico para ajustar escala de funcionários</p>

        <div className="mb-4">
          <label className="block text-sm font-medium text-gray-700 mb-2">Data:</label>
          <input
            type="date"
            value={visitorsCurveDate}
            onChange={(e) => setVisitorsCurveDate(e.target.value)}
            className="w-full max-w-md px-4 py-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500"
          />
        </div>

        <div className="flex gap-3">
          <button
            onClick={() => handleVisitorsCurve('csv')}
            disabled={loading}
            className="px-6 py-2 bg-green-600 text-white rounded-md hover:bg-green-700 disabled:bg-gray-400"
          >
            📄 Exportar CSV (Excel)
          </button>
          <button
            onClick={() => handleVisitorsCurve('pdf')}
            disabled={loading}
            className="px-6 py-2 bg-red-600 text-white rounded-md hover:bg-red-700 disabled:bg-gray-400"
          >
            📑 Exportar PDF
          </button>
        </div>
      </div>

      {/* RELATÓRIO 3: RESUMO TRIBUTÁRIO */}
      <div className="bg-white rounded-lg shadow-md p-6 mb-6">
        <h2 className="text-2xl font-semibold text-gray-800 mb-2">💰 Resumo Tributário Mensal</h2>
        <p className="text-gray-600 mb-4">Relatório completo para o contador</p>

        <div className="grid grid-cols-2 gap-4 mb-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">Ano:</label>
            <select
              value={taxYear}
              onChange={(e) => setTaxYear(e.target.value)}
              className="w-full px-4 py-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500"
            >
              {[2024, 2025, 2026].map(year => (
                <option key={year} value={year}>{year}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">Mês:</label>
            <select
              value={taxMonth}
              onChange={(e) => setTaxMonth(e.target.value)}
              className="w-full px-4 py-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500"
            >
              {Array.from({ length: 12 }, (_, i) => i + 1).map(month => (
                <option key={month} value={month}>
                  {new Date(2000, month - 1).toLocaleString('pt-BR', { month: 'long' })}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex gap-3">
          <button
            onClick={() => handleTaxSummary('csv')}
            disabled={loading}
            className="px-6 py-2 bg-green-600 text-white rounded-md hover:bg-green-700 disabled:bg-gray-400"
          >
            📄 Exportar CSV (Excel)
          </button>
          <button
            onClick={() => handleTaxSummary('pdf')}
            disabled={loading}
            className="px-6 py-2 bg-red-600 text-white rounded-md hover:bg-red-700 disabled:bg-gray-400"
          >
            📑 Exportar PDF
          </button>
        </div>
      </div>

      {/* INFORMAÇÕES */}
      <div className="bg-blue-50 border-l-4 border-blue-500 p-6 rounded">
        <h3 className="text-lg font-semibold text-blue-900 mb-3">ℹ️ Informações Importantes</h3>
        <ul className="space-y-2 text-blue-800">
          <li><strong>CSV:</strong> Arquivo compatível com Excel para análise de dados</li>
          <li><strong>PDF:</strong> Documento formatado pronto para impressão</li>
          <li><strong>Relatório de Vendas:</strong> Útil para análise de desempenho comercial</li>
          <li><strong>Curva de Visitantes:</strong> Otimize a escala de funcionários</li>
          <li><strong>Resumo Tributário:</strong> Envie ao contador para apuração de impostos</li>
        </ul>
      </div>
    </div>
  );
}
