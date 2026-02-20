import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { hasPdvPermission, pdvPermissionDeniedMessage, requiresManagerPassword } from '../security/pdvPermissions';
import '../styles/PaymentModal.css';

interface PaymentTefModalProps {
  orderId: string;
  amount: number;
  method: 'CREDITO' | 'DEBITO';
  onSuccess: (transactionId: string, receipt?: string) => void;
  onCancel: () => void;
}

interface InitiateResponse {
  transactionId: string;
  status: 'PENDING' | 'PROCESSING' | 'APPROVED' | 'DECLINED' | 'CANCELED' | 'TIMEOUT' | 'ERROR';
  message?: string;
}

interface StatusResponse {
  transactionId: string;
  status: 'PENDING' | 'PROCESSING' | 'APPROVED' | 'DECLINED' | 'CANCELED' | 'TIMEOUT' | 'ERROR';
  authorizationCode?: string;
  receipt?: string;
  message?: string;
}

export function PaymentTefModal({ orderId, amount, method, onSuccess, onCancel }: PaymentTefModalProps) {
  const { token, user } = useAuth();
  const [transactionId, setTransactionId] = useState('');
  const [status, setStatus] = useState<StatusResponse['status']>('PROCESSING');
  const [message, setMessage] = useState('Iniciando transacao TEF...');
  const [authorizationCode, setAuthorizationCode] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<string>('');
  const [executado, setExecutado] = useState(false);
  const [isCanceling, setIsCanceling] = useState(false);
  const pollingRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const completedRef = useRef(false);
  const cancelingRef = useRef(false);

  const methodLabel = method === 'CREDITO' ? 'CREDITO' : 'DEBITO';

  const stopPolling = () => {
    if (pollingRef.current) {
      clearInterval(pollingRef.current);
      pollingRef.current = null;
    }
  };

  const closeWithResult = (txId: string, receiptText?: string) => {
    if (completedRef.current) return;
    completedRef.current = true;
    stopPolling();
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
    timeoutRef.current = setTimeout(() => onSuccess(txId, receiptText), 1200);
  };

  const checkStatus = async (txId: string) => {
    try {
      const response = await fetch(`http://localhost:3000/payment/status/${txId}`, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      if (!response.ok) return;
      const data = (await response.json()) as StatusResponse;
      setStatus(data.status);
      setMessage(data.message || `Status: ${data.status}`);
      setAuthorizationCode(data.authorizationCode || null);
      setReceipt(data.receipt || '');

      if (data.status === 'APPROVED') {
        closeWithResult(txId, data.receipt);
      } else if (data.status === 'DECLINED' || data.status === 'CANCELED' || data.status === 'TIMEOUT' || data.status === 'ERROR') {
        stopPolling();
      }
    } catch (error) {
      console.error('[PaymentTEF] Erro ao consultar status:', error);
    }
  };

  const iniciarTransacao = async () => {
    try {
      setStatus('PROCESSING');
      setMessage(`Processando TEF ${methodLabel}. Confira instrucoes no PinPad.`);

      const response = await fetch('http://localhost:3000/payment/initiate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          orderId,
          amount,
          method,
          description: `Pedido ${orderId} - ${methodLabel}`,
        }),
      });

      if (!response.ok) {
        const text = await response.text().catch(() => '');
        throw new Error(text || 'Falha ao iniciar TEF');
      }

      const data = (await response.json()) as InitiateResponse;
      setTransactionId(data.transactionId);
      setStatus(data.status);
      setMessage(data.message || 'Transacao iniciada');

      if (data.status === 'APPROVED') {
        await checkStatus(data.transactionId);
        return;
      }

      pollingRef.current = setInterval(() => {
        checkStatus(data.transactionId).catch(() => undefined);
      }, 1500);
    } catch (error) {
      console.error('[PaymentTEF] Erro:', error);
      setStatus('ERROR');
      setMessage((error as Error).message || 'Erro na transacao TEF');
      stopPolling();
    }
  };

  useEffect(() => {
    if (!executado) {
      setExecutado(true);
      iniciarTransacao().catch(() => undefined);
    }

    return () => {
      stopPolling();
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
    };
  }, [executado]);

  const handleCancelar = async () => {
    if (cancelingRef.current || isCanceling) return;

    if (!hasPdvPermission(user?.role ?? null, 'pdv.cancel.payment')) {
      alert(pdvPermissionDeniedMessage('pdv.cancel.payment'));
      return;
    }

    cancelingRef.current = true;
    setIsCanceling(true);

    try {
      if (transactionId && (status === 'PENDING' || status === 'PROCESSING')) {
        let adminPassword = '';
        if (requiresManagerPassword('pdv.cancel.payment')) {
          adminPassword = window.prompt('Senha gerencial para cancelar pagamento TEF:') || '';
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
          alert(data.error || 'Falha ao cancelar pagamento TEF');
          cancelingRef.current = false;
          setIsCanceling(false);
          return;
        }
      }
    } catch (error) {
      console.error('[PaymentTEF] Falha ao cancelar:', error);
    } finally {
      stopPolling();
      onCancel();
    }
  };

  const handleFechar = () => {
    if (status === 'APPROVED' && transactionId) {
      closeWithResult(transactionId, receipt || undefined);
    } else {
      onCancel();
    }
  };

  return (
    <div className="modal-overlay">
      <div className="payment-modal">
        <div className="modal-header">
          <h2>Pagamento TEF - {methodLabel}</h2>
        </div>

        <div className="modal-content">
          <div className={`status-box status-${status.toLowerCase()}`}>
            <p className="status-text">{message}</p>
            {(status === 'PROCESSING' || status === 'PENDING') && <div className="loading-spinner"></div>}
          </div>

          <div className="payment-info">
            <div className="info-row">
              <span className="label">Valor:</span>
              <span className="value">R$ {amount.toFixed(2)}</span>
            </div>
            <div className="info-row">
              <span className="label">Metodo:</span>
              <span className="value">{methodLabel}</span>
            </div>
            <div className="info-row">
              <span className="label">Pedido:</span>
              <span className="value">{orderId}</span>
            </div>
            {authorizationCode && (
              <div className="info-row">
                <span className="label">Autorizacao:</span>
                <span className="value">{authorizationCode}</span>
              </div>
            )}
          </div>

          {receipt && (
            <div className="receipt-section">
              <h3>Comprovante TEF</h3>
              <pre className="receipt-content whitespace-pre-wrap">{receipt}</pre>
            </div>
          )}

          <div className="instructions">
            <h4>Instrucoes:</h4>
            <ul>
              <li>Siga as instrucoes no display do PinPad</li>
              <li>Insira ou aproxime o cartao quando solicitado</li>
              <li>Digite a senha no PinPad</li>
            </ul>
          </div>
        </div>

        <div className="modal-actions">
          {(status === 'PENDING' || status === 'PROCESSING') && (
            <button onClick={handleCancelar} className="btn-cancel" disabled={isCanceling}>
              {isCanceling ? 'Cancelando...' : 'Cancelar'}
            </button>
          )}
          {status !== 'PENDING' && status !== 'PROCESSING' && (
            <button onClick={handleFechar} className="btn-primary">
              {status === 'APPROVED' ? 'Concluir' : 'Voltar'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
