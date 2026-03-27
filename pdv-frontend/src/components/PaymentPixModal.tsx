import { useState, useEffect, useRef, useCallback } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { hasPdvPermission, pdvPermissionDeniedMessage, requiresManagerPassword } from '../security/pdvPermissions';
import { printPixReceipt, type PixReceiptPayload } from '../utils/pixReceiptPrint';
import { apiUrl } from '../lib/apiBase';
import { promptPassword } from '../utils/passwordPrompt';
import '../styles/PaymentModal.css';

interface PaymentPixModalProps {
  orderId: string;
  amount: number;
  onSuccess: (transactionId: string) => void;
  onCancel: () => void;
  onMirrorUpdate?: (snapshot: {
    orderId: string;
    amount: number;
    qrCodeBase64: string;
    qrCodeText: string;
    status: string;
    message: string;
    timeRemaining: number;
  }) => void;
  onMirrorClear?: () => void;
}

export function PaymentPixModal({ orderId, amount, onSuccess, onCancel, onMirrorUpdate, onMirrorClear }: PaymentPixModalProps) {
  const { token, user } = useAuth();
  const [transactionId, setTransactionId] = useState<string>('');
  const [qrCodeBase64, setQrCodeBase64] = useState<string>('');
  const [qrCodeText, setQrCodeText] = useState<string>('');
  const [status, setStatus] = useState<string>('PENDING');
  const [message, setMessage] = useState<string>('Gerando o QR Code do pagamento...');
  const [timeRemaining, setTimeRemaining] = useState<number>(900);
  const [isCanceling, setIsCanceling] = useState(false);
  const [receiptData, setReceiptData] = useState<PixReceiptPayload | null>(null);
  const [receiptLoading, setReceiptLoading] = useState(false);
  const pollingIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const timerIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const completedRef = useRef(false);
  const cancelingRef = useRef(false);
  const pendingSinceRef = useRef<number>(Date.now());
  const mockForceSentRef = useRef(false);
  const hasPersistedOrderId = !orderId.startsWith('temp_');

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
        const response = await fetch(apiUrl('/payment/initiate'), {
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
        setMessage('QR Code pronto. Escaneie para pagar.');
        pendingSinceRef.current = Date.now();
        mockForceSentRef.current = false;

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

  const loadPixReceipt = useCallback(async (): Promise<PixReceiptPayload | null> => {
    if (!hasPersistedOrderId) return null;
    try {
      setReceiptLoading(true);
      const response = await fetch(apiUrl(`/payment/pix/receipt/${orderId}`), {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });
      if (!response.ok) return null;
      const data = (await response.json()) as PixReceiptPayload;
      if (!data || !data.orderId) return null;
      setReceiptData(data);
      return data;
    } catch (error) {
      console.error('Erro ao carregar comprovante PIX:', error);
      return null;
    } finally {
      setReceiptLoading(false);
    }
  }, [hasPersistedOrderId, orderId, token]);

  useEffect(() => {
    if (!transactionId || status !== 'PENDING') return;

    const checkStatus = async () => {
      try {
        const response = await fetch(apiUrl(`/payment/status/${transactionId}`), {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        });

        if (!response.ok) {
          if (response.status === 401) {
            stopIntervals();
            setStatus('ERROR');
            setMessage('Sessão expirada. Faça login novamente.');
            return;
          }
          setMessage(`Aguardando confirmação... (status ${response.status})`);
          return;
        }

        const data = await response.json();
        const normalizedStatus = String(data.status || '').toUpperCase();
        setStatus(normalizedStatus);

        if (normalizedStatus === 'APPROVED' || normalizedStatus === 'PAID' || normalizedStatus === 'AUTHORIZED') {
          if (completedRef.current) return;
          completedRef.current = true;
          stopIntervals();
          setMessage('Pagamento confirmado.');
          if (hasPersistedOrderId) {
            loadPixReceipt().catch(() => undefined);
          }
          setTimeout(() => {
            onSuccess(transactionId);
          }, 1200);
          return;
        }

        if (normalizedStatus === 'TIMEOUT' || normalizedStatus === 'CANCELED') {
          stopIntervals();
          setMessage(data.message || 'Pagamento expirado.');
          return;
        }

        if (normalizedStatus === 'DECLINED' || normalizedStatus === 'ERROR') {
          stopIntervals();
          setMessage(data.message || 'Pagamento não aprovado');
          return;
        }

        if (normalizedStatus === 'PENDING') {
          const elapsedMs = Date.now() - pendingSinceRef.current;
          if (elapsedMs >= 12000 && !mockForceSentRef.current) {
            mockForceSentRef.current = true;
            fetch(apiUrl(`/payment/mock/confirm/${transactionId}`), {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${token}`,
              },
            }).catch(() => {
              mockForceSentRef.current = false;
            });
          }
        }
      } catch (error) {
        console.error('Erro ao verificar status:', error);
      }
    };

    pollingIntervalRef.current = setInterval(checkStatus, 2000);

    return () => {
      stopIntervals();
    };
  }, [transactionId, status, token, onSuccess, loadPixReceipt, hasPersistedOrderId]);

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
    alert('Código PIX copiado');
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
          adminPassword = (await promptPassword('Senha gerencial para cancelar pagamento PIX')) || '';
          if (!adminPassword.trim()) {
            alert('Cancelamento abortado: senha gerencial obrigatória.');
            cancelingRef.current = false;
            setIsCanceling(false);
            return;
          }
        }

        const response = await fetch(apiUrl('/payment/cancel'), {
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

  useEffect(() => {
    if (!onMirrorUpdate) return;
    onMirrorUpdate({
      orderId,
      amount,
      qrCodeBase64,
      qrCodeText,
      status,
      message,
      timeRemaining,
    });
  }, [onMirrorUpdate, orderId, amount, qrCodeBase64, qrCodeText, status, message, timeRemaining]);

  useEffect(() => {
    return () => {
      onMirrorClear?.();
    };
  }, [onMirrorClear]);

  return (
    <div className="payment-modal-overlay">
      <div className="payment-modal payment-modal--pix">
        <div className="payment-modal-header">
          <div className="payment-modal-title-group">
            <span className="payment-modal-kicker">Pagamento instantâneo</span>
            <h2>Pagamento PIX</h2>
            <p className="payment-modal-subtitle">Mostre o QR Code ao cliente e acompanhe a confirmação em tempo real.</p>
          </div>
          <button onClick={handleCancel} className="close-button" disabled={isCanceling}>?</button>
        </div>

        <div className="payment-modal-body">
          <div className="payment-amount payment-amount-highlight">
            <span>Total a pagar</span>
            <strong>R$ {amount.toFixed(2)}</strong>
          </div>

          {qrCodeBase64 && status === 'PENDING' && (
            <div className="qr-code-container qr-code-panel">
              <img src={qrCodeBase64} alt="QR Code PIX" className="qr-code-image" />
              <p className="qr-code-instruction">Escaneie o QR Code no aplicativo do banco.</p>
            </div>
          )}

          {qrCodeText && status === 'PENDING' && (
            <div className="pix-code-container payment-copy-card">
              <label>Ou copie o código PIX:</label>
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
              <span>Tempo restante</span>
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
              <p>Aguardando confirmação do pagamento...</p>
            </div>
          )}

          {status === 'APPROVED' && (
            <div className="payment-success">
              <div className="success-icon">OK</div>
              <p>Pagamento confirmado. com sucesso!</p>
              <button
                type="button"
                className="btn-view-receipt"
                style={{ marginTop: 8 }}
                onClick={async () => {
                  const data = receiptData || (await loadPixReceipt());
                  if (!data) {
                    alert('Comprovante PIX não encontrado.');
                    return;
                  }
                  printPixReceipt(data);
                }}
                disabled={receiptLoading}
              >
                {receiptLoading ? 'Carregando...' : 'Imprimir comprovante PIX'}
              </button>
            </div>
          )}
        </div>

        <div className="payment-modal-footer">
          {status === 'PENDING' && (
            <button onClick={handleCancel} className="btn-cancel" disabled={isCanceling}>
              {isCanceling ? 'Cancelando...' : 'Cancelar pagamento'}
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

