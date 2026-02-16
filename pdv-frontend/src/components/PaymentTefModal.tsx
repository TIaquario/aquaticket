import { useState, useEffect } from 'react';
import { useAuth } from '../contexts/AuthContext';
import '../styles/PaymentModal.css';

interface PaymentTefModalProps {
  orderId: string;
  amount: number;
  method: 'CREDITO' | 'DEBITO';
  onSuccess: (transactionId: string, receipt?: string) => void;
  onCancel: () => void;
}

interface TransacaoResult {
  sucesso: boolean;
  codigo: number;
  mensagem: string;
  dados?: {
    nsu?: string;
    autorizacao?: string;
    rede?: string;
    comprovanteLoja?: string[];
    comprovanteCliente?: string[];
  };
}

export function PaymentTefModal({ orderId, amount, method, onSuccess, onCancel }: PaymentTefModalProps) {
  const { token } = useAuth();
  const [status, setStatus] = useState<string>('AGUARDANDO');
  const [message, setMessage] = useState<string>('Iniciando...');
  const [resultado, setResultado] = useState<TransacaoResult | null>(null);
  const [showReceipt, setShowReceipt] = useState<boolean>(false);
  const [executado, setExecutado] = useState<boolean>(false);

  const methodLabel = method === 'CREDITO' ? 'Crédito' : 'Débito';

  // Iniciar transação automaticamente (apenas uma vez)
  useEffect(() => {
    if (!executado) {
      setExecutado(true);
      realizarTransacao();
    }
  }, [executado]);

  const realizarTransacao = async () => {
    try {
      console.log(`[PaymentTEF CliSiTef] Iniciando transação ${method} - R$ ${amount}`);
      setStatus('PROCESSANDO');
      setMessage(`💳 Processando pagamento via ${methodLabel}...`);
      setMessage('📌 Instruções aparecerão no PinPad. Siga as orientações no display.');

      const response = await fetch('http://localhost:3000/payment/clisitef/transacao', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
        },
        body: JSON.stringify({
          tipo: method,
          valor: amount,
          cupomFiscal: orderId,
          operador: '001',
        }),
      });

      if (!response.ok) {
        const errorText = await response.text();
        console.error('[PaymentTEF] Erro do servidor:', errorText);
        throw new Error('Erro ao comunicar com servidor SiTef');
      }

      const data: TransacaoResult = await response.json();
      console.log('[PaymentTEF] Resposta da transação:', data);

      setResultado(data);

      if (data.sucesso) {
        setStatus('APROVADA');
        setMessage(`✅ Transação aprovada!`);

        // Exibir comprovante se disponível
        if (data.dados?.comprovanteLoja && data.dados.comprovanteLoja.length > 0) {
          setShowReceipt(true);
        }

        // Callback de sucesso
        const transactionId = data.dados?.nsu || `tef_${Date.now()}`;
        const receiptText = data.dados?.comprovanteLoja?.join('\n') || '';
        
        setTimeout(() => {
          onSuccess(transactionId, receiptText);
        }, 2000);
      } else {
        setStatus('NEGADA');
        setMessage(`❌ ${data.mensagem}`);
      }
    } catch (error) {
      console.error('[PaymentTEF] Erro:', error);
      setStatus('ERRO');
      setMessage(`❌ Erro: ${(error as Error).message}`);
    }
  };

  const handleCancelar = () => {
    console.log('[PaymentTEF] Cancelando transação...');
    onCancel();
  };

  const handleFechar = () => {
    if (resultado?.sucesso) {
      const transactionId = resultado.dados?.nsu || `tef_${Date.now()}`;
      const receiptText = resultado.dados?.comprovanteLoja?.join('\n') || '';
      onSuccess(transactionId, receiptText);
    } else {
      onCancel();
    }
  };

  return (
    <div className="modal-overlay">
      <div className="payment-modal">
        <div className="modal-header">
          <h2>💳 Pagamento - {methodLabel}</h2>
        </div>

        <div className="modal-content">
          {/* Status da transação */}
          <div className={`status-box status-${status.toLowerCase()}`}>
            <p className="status-text">{message}</p>
            
            {status === 'PROCESSANDO' && (
              <div className="loading-spinner"></div>
            )}
          </div>

          {/* Informações do pagamento */}
          <div className="payment-info">
            <div className="info-row">
              <span className="label">Valor:</span>
              <span className="value">R$ {amount.toFixed(2)}</span>
            </div>
            <div className="info-row">
              <span className="label">Método:</span>
              <span className="value">{methodLabel}</span>
            </div>
            <div className="info-row">
              <span className="label">Pedido:</span>
              <span className="value">{orderId}</span>
            </div>
          </div>

          {/* Dados da transação aprovada */}
          {resultado?.sucesso && resultado.dados && (
            <div className="transaction-data">
              <h3>📋 Dados da Transação</h3>
              
              {resultado.dados.nsu && (
                <div className="info-row">
                  <span className="label">NSU:</span>
                  <span className="value">{resultado.dados.nsu}</span>
                </div>
              )}
              
              {resultado.dados.autorizacao && (
                <div className="info-row">
                  <span className="label">Autorização:</span>
                  <span className="value">{resultado.dados.autorizacao}</span>
                </div>
              )}
              
              {resultado.dados.rede && (
                <div className="info-row">
                  <span className="label">Rede:</span>
                  <span className="value">{resultado.dados.rede}</span>
                </div>
              )}
            </div>
          )}

          {/* Comprovante */}
          {showReceipt && resultado?.dados?.comprovanteLoja && (
            <div className="receipt-section">
              <h3>🧾 Comprovante - Estabelecimento</h3>
              <div className="receipt-content">
                {resultado.dados.comprovanteLoja.map((linha, idx) => (
                  <div key={idx} className="receipt-line">{linha}</div>
                ))}
              </div>
            </div>
          )}

          {/* Instruções importantes */}
          <div className="instructions">
            <h4>📌 Instruções:</h4>
            <ul>
              <li>✅ Siga as instruções exibidas no <strong>display do PinPad</strong></li>
              <li>💳 Insira, passe ou aproxime o cartão quando solicitado</li>
              <li>🔢 Digite a senha no PinPad (não no computador)</li>
              <li>⏳ Aguarde a confirmação da transação</li>
            </ul>
          </div>

          {/* Observações técnicas */}
          <div className="technical-notes">
            <p><strong>ℹ️ Sistema CliSiTef</strong></p>
            <p>A transação é processada diretamente pelo servidor SiTef.</p>
            <p>Todos os dados sensíveis são criptografados automaticamente.</p>
          </div>
        </div>

        <div className="modal-actions">
          {(status === 'AGUARDANDO' || status === 'PROCESSANDO') && (
            <button 
              onClick={handleCancelar}
              className="btn-cancel"
            >
              ❌ Cancelar
            </button>
          )}

          {(status === 'APROVADA' || status === 'NEGADA' || status === 'ERRO') && (
            <button 
              onClick={handleFechar}
              className="btn-primary"
            >
              {resultado?.sucesso ? '✅ Concluir' : '🔙 Voltar'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
