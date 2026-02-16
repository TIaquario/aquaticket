import { useState, useEffect } from 'react';
import { useAuth } from '../contexts/AuthContext';
import '../styles/FechamentoCaixa.css';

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
}

export default function FechamentoCaixa() {
  const { token, user } = useAuth();
  const [resumo, setResumo] = useState<ResumoTurno | null>(null);
  const [loading, setLoading] = useState(true);
  const [fechando, setFechando] = useState(false);
  const [observacoes, setObservacoes] = useState('');
  const [showSuccess, setShowSuccess] = useState(false);

  useEffect(() => {
    carregarResumo();
  }, []);

  const carregarResumo = async () => {
    try {
      setLoading(true);
      const response = await fetch('http://localhost:3000/caixa/resumo', {
        headers: {
          'Authorization': `Bearer ${token}`,
        },
      });

      if (!response.ok) {
        throw new Error('Erro ao carregar resumo');
      }

      const data = await response.json();
      setResumo(data);
    } catch (error) {
      console.error('Erro ao carregar resumo:', error);
      alert('Erro ao carregar resumo do turno');
    } finally {
      setLoading(false);
    }
  };

  const handleFecharCaixa = async () => {
    if (!window.confirm('Deseja realmente fechar o caixa? Esta ação não pode ser desfeita.')) {
      return;
    }

    try {
      setFechando(true);
      const response = await fetch('http://localhost:3000/caixa/fechar', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
        },
        body: JSON.stringify({ observacoes }),
      });

      if (!response.ok) {
        throw new Error('Erro ao fechar caixa');
      }

      setShowSuccess(true);
      
      // Aguardar 2 segundos e voltar para o PDV
      setTimeout(() => {
        window.location.href = '/';
      }, 2000);
    } catch (error) {
      console.error('Erro ao fechar caixa:', error);
      alert('Erro ao fechar caixa');
    } finally {
      setFechando(false);
    }
  };

  const handleImprimir = () => {
    window.print();
  };

  if (loading) {
    return (
      <div className="fechamento-container">
        <div className="loading-container">
          <div className="spinner"></div>
          <p>Carregando resumo...</p>
        </div>
      </div>
    );
  }

  if (!resumo) {
    return (
      <div className="fechamento-container">
        <div className="error-container">
          <p>Erro ao carregar resumo do turno</p>
          <button onClick={carregarResumo}>Tentar novamente</button>
        </div>
      </div>
    );
  }

  if (showSuccess) {
    return (
      <div className="fechamento-container">
        <div className="success-container">
          <div className="success-icon">✓</div>
          <h2>Caixa fechado com sucesso!</h2>
          <p>Redirecionando...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="fechamento-container">
      
      <div className="fechamento-content">
        <h1>Fechamento de Caixa</h1>
        <p className="fechamento-subtitle">Operador: {user?.name}</p>

        <div className="resumo-card">
          <h2>Resumo do Turno</h2>
          
          <div className="totais-grid">
            <div className="total-item total-vendido">
              <span className="label">Total Vendido</span>
              <span className="value">R$ {resumo.totalVendido.toFixed(2)}</span>
            </div>

            <div className="total-item">
              <span className="label">Quantidade de Vendas</span>
              <span className="value">{resumo.quantidadeVendas}</span>
            </div>
          </div>

          <h3>Formas de Pagamento</h3>
          <div className="pagamentos-grid">
            <div className="pagamento-item">
              <span className="label">💵 Dinheiro</span>
              <span className="value">R$ {resumo.totalDinheiro.toFixed(2)}</span>
            </div>

            <div className="pagamento-item">
              <span className="label">📱 PIX</span>
              <span className="value">R$ {resumo.totalPix.toFixed(2)}</span>
            </div>

            <div className="pagamento-item">
              <span className="label">💳 Débito</span>
              <span className="value">R$ {resumo.totalDebito.toFixed(2)}</span>
            </div>

            <div className="pagamento-item">
              <span className="label">💳 Crédito</span>
              <span className="value">R$ {resumo.totalCredito.toFixed(2)}</span>
            </div>
          </div>

          {resumo.totalCortesias > 0 && (
            <div className="cortesias-section">
              <h3>Cortesias</h3>
              <div className="pagamento-item">
                <span className="label">🎫 Ingressos Cortesia</span>
                <span className="value">R$ {resumo.totalCortesias.toFixed(2)}</span>
              </div>
            </div>
          )}

          {resumo.quantidadeCancela > 0 && (
            <div className="cancelamentos-section">
              <h3>Cancelamentos</h3>
              <div className="totais-grid">
                <div className="total-item total-cancelado">
                  <span className="label">Total Cancelado</span>
                  <span className="value">R$ {resumo.totalCancelado.toFixed(2)}</span>
                </div>

                <div className="total-item">
                  <span className="label">Quantidade de Cancelamentos</span>
                  <span className="value">{resumo.quantidadeCancela}</span>
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="observacoes-section">
          <label>Observações</label>
          <textarea
            value={observacoes}
            onChange={(e) => setObservacoes(e.target.value)}
            placeholder="Observações sobre o turno (opcional)"
            rows={4}
          />
        </div>

        <div className="acoes-container no-print">
          <button 
            className="btn-imprimir"
            onClick={handleImprimir}
          >
            🖨️ Imprimir Fechamento
          </button>

          <button 
            className="btn-fechar"
            onClick={handleFecharCaixa}
            disabled={fechando}
          >
            {fechando ? 'Fechando...' : '✓ Fechar Caixa'}
          </button>
        </div>
      </div>
    </div>
  );
}
