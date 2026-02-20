import { useState, useEffect, useRef } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { hasPdvPermission, pdvPermissionDeniedMessage, requiresManagerPassword } from '../security/pdvPermissions';
import '../styles/PaymentModal.css';

interface PaymentPixModalProps {
  orderId: string;
  amount: number;
  onSuccess: (transactionId: string) => void;
  onCancel: () => void;
}

export function PaymentPixModal({ orderId, amount, onSuccess, onCancel }: PaymentPixModalProps) {
  const { token, user } = useAuth();
  const [transactionId, setTransactionId] = useState<string>('');
  const [qrCodeBase64, setQrCodeBase64] = useState<string>('');
  const [qrCodeText, setQrCodeText] = useState<string>('');
  const [status, setStatus] = useState<string>('PENDING');
  const [message, setMessage] = useState<string>('Gerando QR Code...');
  const [timeRemaining, setTimeRemaining] = useState<number>(900);
  const [isCanceling, setIsCanceling] = useState(false);
  const pollingIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const timerIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const completedRef = useRef(false);
  const cancelingRef = useRef(false);

  const stopIntervals = () => {
    if (pollingIntervalRef.current) {
      clearInterval(pollingIntervalRef.current);
      pollingIntervalRef.current = null;
    }
    if (timerIntervalRef.current) {
      clearInterval(timerIntervalRef.current);
      timerIntervalRef.current = null;
    }
  };

  useEffect(() => {
    const initiatePayment = async () => {
      try {
        const response = await fetch('http://localhost:3000/payment/initiate', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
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
        setMessage('QR Code gerado. Escaneie para pagar.');

        if (data.expiresAt) {
          const expires = new Date(data.expiresAt).getTime();
          const now = Date.now();
          setTimeRemaining(Math.max(0, Math.floor((expires - now) / 1000)));
        }
      } catch (error) {
        console.error('Erro ao iniciar pagamento PIX:', error);
        setMessage('Erro ao gerar QR Code PIX');
        setStatus('ERROR');
      }
    };

    initiatePayment();

    return () => {
      stopIntervals();
    };
  }, [orderId, amount, token]);

  useEffect(() => {
    if (!transactionId || status !== 'PENDING') return;

    const checkStatus = async () => {
      try {
        const response = await fetch(`http://localhost:3000/payment/status/${transactionId}`, {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        });

        if (!response.ok) return;

        const data = await response.json();
        setStatus(data.status);

        if (data.status === 'APPROVED') {
          if (completedRef.current) return;
          completedRef.current = true;
          stopIntervals();
          setMessage('Pagamento confirmado');
          setTimeout(() => {
            onSuccess(transactionId);
          }, 1200);
          return;
        }

        if (data.status === 'TIMEOUT' || data.status === 'CANCELED') {
          stopIntervals();
          setMessage(data.message || 'Pagamento expirado');
        }
      } catch (error) {
        console.error('Erro ao verificar status:', error);
      }
    };

    pollingIntervalRef.current = setInterval(checkStatus, 2000);

    return () => {
      stopIntervals();
    };
  }, [transactionId, status, token, onSuccess]);

  useEffect(() => {
    if (timeRemaining <= 0 || status !== 'PENDING') return;

    timerIntervalRef.current = setInterval(() => {
      setTimeRemaining((prev) => {
        if (prev <= 1) {
          stopIntervals();
          setStatus('TIMEOUT');
          setMessage('Tempo expirado. Gere um novo QR Code.');
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => {
      stopIntervals();
    };
  }, [timeRemaining, status]);

  const handleCopyCode = () => {
    navigator.clipboard.writeText(qrCodeText);
    alert('Codigo PIX copiado');
  };

  const handleCancel = async () => {
    if (cancelingRef.current || isCanceling) return;

    if (!hasPdvPermission(user?.role ?? null, 'pdv.cancel.payment')) {
      alert(pdvPermissionDeniedMessage('pdv.cancel.payment'));
      return;
    }

    cancelingRef.current = true;
    setIsCanceling(true);

    if (transactionId && status === 'PENDING') {
      try {
        let adminPassword = '';
        if (requiresManagerPassword('pdv.cancel.payment')) {
          adminPassword = window.prompt('Senha gerencial para cancelar pagamento PIX:') || '';
          if (!adminPassword.trim()) {
            alert('Cancelamento abortado: senha gerencial obrigatoria.');
            cancelingRef.current = false;
            setIsCanceling(false);
            return;
          }
        }

        const response = await fetch('http://localhost:3000/payment/cancel', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            transactionId,
            orderId,
            reason: 'Cancelado pelo operador',
            adminPassword: adminPassword.trim(),
          }),
        });

        if (!response.ok) {
          const data = await response.json().catch(() => ({}));
          alert(data.error || 'Falha ao cancelar pagamento PIX');
          cancelingRef.current = false;
          setIsCanceling(false);
          return;
        }
      } catch (error) {
        console.error('Erro ao cancelar pagamento:', error);
      }
    }

    stopIntervals();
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
          <h2>Pagamento PIX</h2>
          <button onClick={handleCancel} className="close-button" disabled={isCanceling}>x</button>
        </div>

        <div className="payment-modal-body">
          <div className="payment-amount">
            <span>Valor a pagar:</span>
            <strong>R$ {amount.toFixed(2)}</strong>
          </div>

          {qrCodeBase64 && status === 'PENDING' && (
            <div className="qr-code-container">
              <img src={qrCodeBase64} alt="QR Code PIX" className="qr-code-image" />
              <p className="qr-code-instruction">Escaneie o QR Code com seu banco</p>
            </div>
          )}

          {qrCodeText && status === 'PENDING' && (
            <div className="pix-code-container">
              <label>Ou use o codigo PIX:</label>
              <div className="pix-code-box">
                <input
                  type="text"
                  value={qrCodeText}
                  readOnly
                  className="pix-code-input"
                />
                <button onClick={handleCopyCode} className="copy-button">
                  Copiar
                </button>
              </div>
            </div>
          )}

          {status === 'PENDING' && timeRemaining > 0 && (
            <div className="payment-timer">
              <span>Tempo restante: </span>
              <strong className={timeRemaining < 60 ? 'timer-warning' : ''}>
                {formatTime(timeRemaining)}
              </strong>
            </div>
          )}

          <div className={`payment-status status-${status.toLowerCase()}`}>
            {message}
          </div>

          {status === 'PENDING' && (
            <div className="payment-loading">
              <div className="spinner"></div>
              <p>Aguardando confirmacao do pagamento...</p>
            </div>
          )}

          {status === 'APPROVED' && (
            <div className="payment-success">
              <div className="success-icon">OK</div>
              <p>Pagamento confirmado com sucesso!</p>
            </div>
          )}
        </div>

        <div className="payment-modal-footer">
          {status === 'PENDING' && (
            <button onClick={handleCancel} className="btn-cancel" disabled={isCanceling}>
              {isCanceling ? 'Cancelando...' : 'Cancelar Pagamento'}
            </button>
          )}
          {(status === 'TIMEOUT' || status === 'ERROR' || status === 'CANCELED') && (
            <button onClick={handleCancel} className="btn-close" disabled={isCanceling}>
              Fechar
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
