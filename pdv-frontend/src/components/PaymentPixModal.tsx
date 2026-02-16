import { useState, useEffect, useRef } from 'react';
import { useAuth } from '../contexts/AuthContext';
import '../styles/PaymentModal.css';

interface PaymentPixModalProps {
  orderId: string;
  amount: number;
  onSuccess: (transactionId: string) => void;
  onCancel: () => void;
}

export function PaymentPixModal({ orderId, amount, onSuccess, onCancel }: PaymentPixModalProps) {
  const { token } = useAuth();
  const [transactionId, setTransactionId] = useState<string>('');
  const [qrCodeBase64, setQrCodeBase64] = useState<string>('');
  const [qrCodeText, setQrCodeText] = useState<string>('');
  const [status, setStatus] = useState<string>('PENDING');
  const [message, setMessage] = useState<string>('Gerando QR Code...');
  const [timeRemaining, setTimeRemaining] = useState<number>(900); // 15 minutos
  const pollingIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const timerIntervalRef = useRef<NodeJS.Timeout | null>(null);

  // Iniciar pagamento PIX
  useEffect(() => {
    const initiatePayment = async () => {
      try {
        const response = await fetch('http://localhost:3000/payment/initiate', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`,
          },
          body: JSON.stringify({
            orderId,
            amount,
            method: 'PIX',
            description: `Pedido ${orderId}`,
          }),
        });

        if (!response.ok) {
          throw new Error('Erro ao iniciar pagamento PIX');
        }

        const data = await response.json();
        setTransactionId(data.transactionId);
        setQrCodeBase64(data.qrCodeBase64);
        setQrCodeText(data.qrCode);
        setStatus(data.status);
        setMessage('QR Code gerado! Escaneie para pagar.');

        // Calcular tempo restante
        if (data.expiresAt) {
          const expires = new Date(data.expiresAt).getTime();
          const now = Date.now();
          setTimeRemaining(Math.floor((expires - now) / 1000));
        }
      } catch (error) {
        console.error('Erro ao iniciar pagamento PIX:', error);
        setMessage('❌ Erro ao gerar QR Code PIX');
        setStatus('ERROR');
      }
    };

    initiatePayment();
  }, [orderId, amount, token]);

  // Polling de status
  useEffect(() => {
    if (!transactionId || status !== 'PENDING') return;

    const checkStatus = async () => {
      try {
        const response = await fetch(`http://localhost:3000/payment/status/${transactionId}`, {
          headers: {
            'Authorization': `Bearer ${token}`,
          },
        });

        if (!response.ok) return;

        const data = await response.json();
        setStatus(data.status);

        if (data.status === 'APPROVED') {
          setMessage('✅ Pagamento confirmado!');
          setTimeout(() => {
            onSuccess(transactionId);
          }, 1500);
        } else if (data.status === 'TIMEOUT' || data.status === 'CANCELED') {
          setMessage(`❌ ${data.message || 'Pagamento expirado'}`);
        }
      } catch (error) {
        console.error('Erro ao verificar status:', error);
      }
    };

    // Polling a cada 2 segundos
    pollingIntervalRef.current = setInterval(checkStatus, 2000);

    return () => {
      if (pollingIntervalRef.current) {
        clearInterval(pollingIntervalRef.current);
      }
    };
  }, [transactionId, status, token, onSuccess]);

  // Timer countdown
  useEffect(() => {
    if (timeRemaining <= 0 || status !== 'PENDING') return;

    timerIntervalRef.current = setInterval(() => {
      setTimeRemaining((prev) => {
        if (prev <= 1) {
          setStatus('TIMEOUT');
          setMessage('⏰ Tempo expirado. Gere um novo QR Code.');
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => {
      if (timerIntervalRef.current) {
        clearInterval(timerIntervalRef.current);
      }
    };
  }, [timeRemaining, status]);

  // Copiar código PIX
  const handleCopyCode = () => {
    navigator.clipboard.writeText(qrCodeText);
    alert('✅ Código PIX copiado!');
  };

  // Cancelar pagamento
  const handleCancel = async () => {
    if (transactionId && status === 'PENDING') {
      try {
        await fetch('http://localhost:3000/payment/cancel', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`,
          },
          body: JSON.stringify({
            transactionId,
            orderId,
            reason: 'Cancelado pelo operador',
          }),
        });
      } catch (error) {
        console.error('Erro ao cancelar pagamento:', error);
      }
    }
    onCancel();
  };

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  };

  return (
    <div className="payment-modal-overlay">
      <div className="payment-modal">
        <div className="payment-modal-header">
          <h2>💳 Pagamento PIX</h2>
          <button onClick={handleCancel} className="close-button">✕</button>
        </div>

        <div className="payment-modal-body">
          {/* Valor */}
          <div className="payment-amount">
            <span>Valor a pagar:</span>
            <strong>R$ {amount.toFixed(2)}</strong>
          </div>

          {/* QR Code */}
          {qrCodeBase64 && status === 'PENDING' && (
            <div className="qr-code-container">
              <img src={qrCodeBase64} alt="QR Code PIX" className="qr-code-image" />
              <p className="qr-code-instruction">Escaneie o QR Code com seu banco</p>
            </div>
          )}

          {/* Código PIX Copia e Cola */}
          {qrCodeText && status === 'PENDING' && (
            <div className="pix-code-container">
              <label>Ou use o código PIX:</label>
              <div className="pix-code-box">
                <input
                  type="text"
                  value={qrCodeText}
                  readOnly
                  className="pix-code-input"
                />
                <button onClick={handleCopyCode} className="copy-button">
                  📋 Copiar
                </button>
              </div>
            </div>
          )}

          {/* Timer */}
          {status === 'PENDING' && timeRemaining > 0 && (
            <div className="payment-timer">
              <span>⏱️ Tempo restante: </span>
              <strong className={timeRemaining < 60 ? 'timer-warning' : ''}>
                {formatTime(timeRemaining)}
              </strong>
            </div>
          )}

          {/* Status Message */}
          <div className={`payment-status status-${status.toLowerCase()}`}>
            {message}
          </div>

          {/* Loading spinner quando pendente */}
          {status === 'PENDING' && (
            <div className="payment-loading">
              <div className="spinner"></div>
              <p>Aguardando confirmação do pagamento...</p>
            </div>
          )}

          {/* Sucesso */}
          {status === 'APPROVED' && (
            <div className="payment-success">
              <div className="success-icon">✅</div>
              <p>Pagamento confirmado com sucesso!</p>
            </div>
          )}
        </div>

        <div className="payment-modal-footer">
          {status === 'PENDING' && (
            <button onClick={handleCancel} className="btn-cancel">
              Cancelar Pagamento
            </button>
          )}
          {(status === 'TIMEOUT' || status === 'ERROR' || status === 'CANCELED') && (
            <button onClick={handleCancel} className="btn-close">
              Fechar
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
