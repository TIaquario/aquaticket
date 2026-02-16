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
    <div style={{ padding: '20px', maxWidth: '1200px', margin: '0 auto' }}>
      <div style={{ marginBottom: '30px' }}>
        <h1 style={{ fontSize: '28px', fontWeight: 'bold', color: '#1a202c', marginBottom: '10px' }}>
          📊 Relatórios Avançados
        </h1>
        <p style={{ color: '#718096' }}>Relatórios para gestão, contabilidade e planejamento</p>
      </div>

      {loading && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          backgroundColor: 'rgba(0, 0, 0, 0.5)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 9999
        }}>
          <div style={{
            backgroundColor: 'white',
            padding: '30px',
            borderRadius: '8px',
            textAlign: 'center'
          }}>
            <div style={{
              width: '48px',
              height: '48px',
              border: '4px solid #e2e8f0',
              borderTopColor: '#3182ce',
              borderRadius: '50%',
              animation: 'spin 1s linear infinite',
              margin: '0 auto 15px'
            }}></div>
            <p style={{ color: '#4a5568' }}>Gerando relatório...</p>
          </div>
        </div>
      )}

      {/* RELATÓRIO 1 */}
      <div style={{
        backgroundColor: 'white',
        borderRadius: '8px',
        boxShadow: '0 1px 3px rgba(0,0,0,0.1)',
        padding: '20px',
        marginBottom: '20px'
      }}>
        <h2 style={{ fontSize: '20px', fontWeight: '600', color: '#2d3748', marginBottom: '10px' }}>
          📈 Relatório de Vendas por Período
        </h2>
        <p style={{ color: '#718096', marginBottom: '15px' }}>
          Analise vendas, ticket médio e formas de pagamento
        </p>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '15px', marginBottom: '15px' }}>
          <div>
            <label style={{ display: 'block', fontSize: '14px', fontWeight: '500', color: '#4a5568', marginBottom: '5px' }}>
              Data Início:
            </label>
            <input
              type="date"
              value={salesStartDate}
              onChange={(e) => setSalesStartDate(e.target.value)}
              style={{
                width: '100%',
                padding: '8px 12px',
                border: '1px solid #cbd5e0',
                borderRadius: '4px',
                fontSize: '14px'
              }}
            />
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '14px', fontWeight: '500', color: '#4a5568', marginBottom: '5px' }}>
              Data Fim:
            </label>
            <input
              type="date"
              value={salesEndDate}
              onChange={(e) => setSalesEndDate(e.target.value)}
              style={{
                width: '100%',
                padding: '8px 12px',
                border: '1px solid #cbd5e0',
                borderRadius: '4px',
                fontSize: '14px'
              }}
            />
          </div>
        </div>

        <div style={{ display: 'flex', gap: '10px' }}>
          <button
            onClick={() => handleSalesReport('csv')}
            disabled={loading}
            style={{
              padding: '10px 20px',
              backgroundColor: '#48bb78',
              color: 'white',
              border: 'none',
              borderRadius: '4px',
              cursor: loading ? 'not-allowed' : 'pointer',
              fontSize: '14px',
              fontWeight: '500',
              opacity: loading ? 0.6 : 1
            }}
          >
            📄 Exportar CSV (Excel)
          </button>
          <button
            onClick={() => handleSalesReport('pdf')}
            disabled={loading}
            style={{
              padding: '10px 20px',
              backgroundColor: '#e53e3e',
              color: 'white',
              border: 'none',
              borderRadius: '4px',
              cursor: loading ? 'not-allowed' : 'pointer',
              fontSize: '14px',
              fontWeight: '500',
              opacity: loading ? 0.6 : 1
            }}
          >
            📑 Exportar PDF
          </button>
        </div>
      </div>

      {/* RELATÓRIO 2 */}
      <div style={{
        backgroundColor: 'white',
        borderRadius: '8px',
        boxShadow: '0 1px 3px rgba(0,0,0,0.1)',
        padding: '20px',
        marginBottom: '20px'
      }}>
        <h2 style={{ fontSize: '20px', fontWeight: '600', color: '#2d3748', marginBottom: '10px' }}>
          👥 Curva de Visitantes por Hora
        </h2>
        <p style={{ color: '#718096', marginBottom: '15px' }}>
          Identifique horários de pico para ajustar escala de funcionários
        </p>

        <div style={{ marginBottom: '15px' }}>
          <label style={{ display: 'block', fontSize: '14px', fontWeight: '500', color: '#4a5568', marginBottom: '5px' }}>
            Data:
          </label>
          <input
            type="date"
            value={visitorsCurveDate}
            onChange={(e) => setVisitorsCurveDate(e.target.value)}
            style={{
              width: '100%',
              maxWidth: '400px',
              padding: '8px 12px',
              border: '1px solid #cbd5e0',
              borderRadius: '4px',
              fontSize: '14px'
            }}
          />
        </div>

        <div style={{ display: 'flex', gap: '10px' }}>
          <button
            onClick={() => handleVisitorsCurve('csv')}
            disabled={loading}
            style={{
              padding: '10px 20px',
              backgroundColor: '#48bb78',
              color: 'white',
              border: 'none',
              borderRadius: '4px',
              cursor: loading ? 'not-allowed' : 'pointer',
              fontSize: '14px',
              fontWeight: '500',
              opacity: loading ? 0.6 : 1
            }}
          >
            📄 Exportar CSV (Excel)
          </button>
          <button
            onClick={() => handleVisitorsCurve('pdf')}
            disabled={loading}
            style={{
              padding: '10px 20px',
              backgroundColor: '#e53e3e',
              color: 'white',
              border: 'none',
              borderRadius: '4px',
              cursor: loading ? 'not-allowed' : 'pointer',
              fontSize: '14px',
              fontWeight: '500',
              opacity: loading ? 0.6 : 1
            }}
          >
            📑 Exportar PDF
          </button>
        </div>
      </div>

      {/* RELATÓRIO 3 */}
      <div style={{
        backgroundColor: 'white',
        borderRadius: '8px',
        boxShadow: '0 1px 3px rgba(0,0,0,0.1)',
        padding: '20px',
        marginBottom: '20px'
      }}>
        <h2 style={{ fontSize: '20px', fontWeight: '600', color: '#2d3748', marginBottom: '10px' }}>
          💰 Resumo Tributário Mensal
        </h2>
        <p style={{ color: '#718096', marginBottom: '15px' }}>
          Relatório completo para o contador
        </p>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '15px', marginBottom: '15px' }}>
          <div>
            <label style={{ display: 'block', fontSize: '14px', fontWeight: '500', color: '#4a5568', marginBottom: '5px' }}>
              Ano:
            </label>
            <select
              value={taxYear}
              onChange={(e) => setTaxYear(e.target.value)}
              style={{
                width: '100%',
                padding: '8px 12px',
                border: '1px solid #cbd5e0',
                borderRadius: '4px',
                fontSize: '14px'
              }}
            >
              {[2024, 2025, 2026].map(year => (
                <option key={year} value={year}>{year}</option>
              ))}
            </select>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '14px', fontWeight: '500', color: '#4a5568', marginBottom: '5px' }}>
              Mês:
            </label>
            <select
              value={taxMonth}
              onChange={(e) => setTaxMonth(e.target.value)}
              style={{
                width: '100%',
                padding: '8px 12px',
                border: '1px solid #cbd5e0',
                borderRadius: '4px',
                fontSize: '14px'
              }}
            >
              {Array.from({ length: 12 }, (_, i) => i + 1).map(month => (
                <option key={month} value={month}>
                  {new Date(2000, month - 1).toLocaleString('pt-BR', { month: 'long' })}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div style={{ display: 'flex', gap: '10px' }}>
          <button
            onClick={() => handleTaxSummary('csv')}
            disabled={loading}
            style={{
              padding: '10px 20px',
              backgroundColor: '#48bb78',
              color: 'white',
              border: 'none',
              borderRadius: '4px',
              cursor: loading ? 'not-allowed' : 'pointer',
              fontSize: '14px',
              fontWeight: '500',
              opacity: loading ? 0.6 : 1
            }}
          >
            📄 Exportar CSV (Excel)
          </button>
          <button
            onClick={() => handleTaxSummary('pdf')}
            disabled={loading}
            style={{
              padding: '10px 20px',
              backgroundColor: '#e53e3e',
              color: 'white',
              border: 'none',
              borderRadius: '4px',
              cursor: loading ? 'not-allowed' : 'pointer',
              fontSize: '14px',
              fontWeight: '500',
              opacity: loading ? 0.6 : 1
            }}
          >
            📑 Exportar PDF
          </button>
        </div>
      </div>

      {/* INFO */}
      <div style={{
        backgroundColor: '#ebf8ff',
        border: '1px solid #90cdf4',
        borderRadius: '8px',
        padding: '20px'
      }}>
        <h3 style={{ fontSize: '18px', fontWeight: '600', color: '#2c5282', marginBottom: '10px' }}>
          ℹ️ Informações Importantes
        </h3>
        <ul style={{ color: '#2c5282', lineHeight: '1.8', paddingLeft: '20px' }}>
          <li><strong>CSV:</strong> Arquivo compatível com Excel para análise de dados</li>
          <li><strong>PDF:</strong> Documento formatado pronto para impressão</li>
          <li><strong>Relatório de Vendas:</strong> Útil para análise de desempenho comercial</li>
          <li><strong>Curva de Visitantes:</strong> Otimize a escala de funcionários</li>
          <li><strong>Resumo Tributário:</strong> Envie ao contador para apuração de impostos</li>
        </ul>
      </div>

      <style>{`
        @keyframes spin {
          to { transform: rotate(360deg); }
        }
      `}</style>
    </div>
  );
}
