import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { hasPdvPermission, pdvPermissionDeniedMessage, requiresManagerPassword } from '../security/pdvPermissions';
import { promptPassword } from '../utils/passwordPrompt';
import { API_BASE_URL } from '../lib/apiBase';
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

interface CliSitefInteractionSnapshot {
  requestId: string;
  command: number;
  fieldType: number;
  kind: 'DISPLAY' | 'WAIT' | 'INPUT' | 'MENU' | 'CONFIRM' | 'PRINT' | 'QRCODE' | 'UNKNOWN';
  message: string;
  minLength: number;
  maxLength: number;
  createdAt: string;
}

interface CliSitefSessionSnapshot {
  sessionId: string;
  active: boolean;
  startedAt: string;
  updatedAt: string;
  status: 'RUNNING' | 'WAITING_OPERATOR' | 'COMPLETED' | 'FAILED' | 'CANCELED';
  currentStage: string;
  currentMessage: string;
  currentRequest: CliSitefInteractionSnapshot | null;
  history: CliSitefInteractionSnapshot[];
}

interface AquaTicketNativeBridge {
  setAuth: (payload: string) => void;
  startPayment: (payload: string) => void;
  postDeviceResult: (payload: string) => void;
}

export function PaymentTefModal({ orderId, amount, method, onSuccess, onCancel }: PaymentTefModalProps) {
  const { token, user } = useAuth();
  const [transactionId, setTransactionId] = useState('');
  const [status, setStatus] = useState<StatusResponse['status']>('PROCESSING');
  const [message, setMessage] = useState('Iniciando a transação TEF...');
  const [authorizationCode, setAuthorizationCode] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<string>('');
  const [session, setSession] = useState<CliSitefSessionSnapshot | null>(null);
  const [interactionValue, setInteractionValue] = useState('');
  const [isResponding, setIsResponding] = useState(false);
  const [isCanceling, setIsCanceling] = useState(false);
  /** Quando false, não consulta /payment/clisitef/* (ex.: TEF_PROVIDER=plugpag_android no servidor). */
  const [showClisitefSessionUi, setShowClisitefSessionUi] = useState(true);
  const clisitefSessionEnabledRef = useRef(true);
  const smartNativeStartedRef = useRef(false);
  const pollingRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const sessionPollingRef = useRef<ReturnType<typeof setInterval> | null>(null);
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

  const stopSessionPolling = () => {
    if (sessionPollingRef.current) {
      clearInterval(sessionPollingRef.current);
      sessionPollingRef.current = null;
    }
  };

  const closeWithResult = (txId: string, receiptText?: string) => {
    if (completedRef.current) {
      onSuccess(txId, receiptText);
      return;
    }
    completedRef.current = true;
    stopPolling();
    stopSessionPolling();
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
    onSuccess(txId, receiptText);
  };

  const fetchCliSitefSession = async () => {
    try {
      const response = await fetch(`${API_BASE_URL}/payment/clisitef/session`, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });
      if (!response.ok) return;
      const data = (await response.json()) as { session?: CliSitefSessionSnapshot | null };
      const nextSession = data.session || null;
      setSession(nextSession);
      if (nextSession?.currentMessage) {
        setMessage(nextSession.currentMessage);
      }
      if (nextSession?.currentRequest?.requestId) {
        setInteractionValue('');
      }
    } catch (error) {
      console.error('[PaymentTEF] Erro ao consultar sessão CliSiTef:', error);
    }
  };

  const callNative = (methodName: 'setAuth' | 'startPayment' | 'postDeviceResult', payload: unknown) => {
    try {
      const native = (window as Window & { AquaTicketNative?: AquaTicketNativeBridge }).AquaTicketNative;
      if (!native || typeof native[methodName] !== 'function') return false;
      native[methodName](JSON.stringify(payload ?? {}));
      return true;
    } catch (error) {
      console.warn('[PaymentTEF] Falha ao chamar bridge nativa:', error);
      return false;
    }
  };

  const checkStatus = async (txId: string) => {
    try {
      const response = await fetch(`${API_BASE_URL}/payment/status/${txId}`, {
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
        stopSessionPolling();
      }
    } catch (error) {
      console.error('[PaymentTEF] Erro ao consultar status:', error);
    }
  };

  const iniciarTransacao = async () => {
    try {
      setStatus('PROCESSING');
      setMessage(
        clisitefSessionEnabledRef.current
          ? `Processando TEF ${methodLabel}. Confira instruções no PinPad.`
          : `Processando TEF ${methodLabel}. Conclua o pagamento no terminal Smart POS.`
      );

      if (!clisitefSessionEnabledRef.current) {
        // Bridge opcional: o app Android pode usar esse token para chamar /payment/tef/device-result
        callNative('setAuth', { token });
      }

      const response = await fetch(`${API_BASE_URL}/payment/initiate`, {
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
        let nextMessage = text || 'Falha ao iniciar TEF';
        try {
          const parsed = JSON.parse(text) as { error?: string };
          if (parsed?.error) {
            nextMessage = parsed.error;
          }
        } catch {
          // manter texto bruto
        }
        if (/intel 386\+/i.test(nextMessage) || /amd x64/i.test(nextMessage)) {
          nextMessage =
            'TEF indisponível por incompatibilidade de arquitetura da DLL CliSiTef (32-bit x 64-bit). ' +
            'Use PIX/DINHEIRO ou ajuste a instalação do TEF.';
        }
        throw new Error(nextMessage);
      }

      const data = (await response.json()) as InitiateResponse;
      setTransactionId(data.transactionId);
      setStatus(data.status);
      setMessage(data.message || 'Transação iniciada');

      // Quando rodando na Smart POS (plugpag_android), dispare o pagamento no hardware via bridge nativa.
      if (!clisitefSessionEnabledRef.current && !smartNativeStartedRef.current) {
        smartNativeStartedRef.current = true;
        callNative('startPayment', {
          transactionId: data.transactionId,
          orderId,
          amount,
          method,
        });
      }

      if (data.status === 'APPROVED') {
        await checkStatus(data.transactionId);
        return;
      }

      pollingRef.current = setInterval(() => {
        checkStatus(data.transactionId).catch(() => undefined);
      }, 1500);
      if (clisitefSessionEnabledRef.current) {
        sessionPollingRef.current = setInterval(() => {
          fetchCliSitefSession().catch(() => undefined);
        }, 700);
        await fetchCliSitefSession();
      }
    } catch (error) {
      console.error('[PaymentTEF] Erro:', error);
      setStatus('ERROR');
      setMessage((error as Error).message || 'Erro na transação TEF');
      stopPolling();
      stopSessionPolling();
    }
  };

  useEffect(() => {
    let cancelled = false;

    const bootstrap = async () => {
      try {
        const res = await fetch(`${API_BASE_URL}/pdv/status`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!cancelled && res.ok) {
          const data = (await res.json()) as { tefDisableClisitefSessionUi?: boolean };
          if (data.tefDisableClisitefSessionUi === true) {
            clisitefSessionEnabledRef.current = false;
            setShowClisitefSessionUi(false);
          } else {
            clisitefSessionEnabledRef.current = true;
            setShowClisitefSessionUi(true);
          }
        }
      } catch {
        clisitefSessionEnabledRef.current = true;
        setShowClisitefSessionUi(true);
      }

      if (!cancelled) {
        await iniciarTransacao();
      }
    };

    void bootstrap();

    return () => {
      cancelled = true;
      stopPolling();
      stopSessionPolling();
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  const handleCancelar = async () => {
    if (cancelingRef.current || isCanceling) return;

    if (!hasPdvPermission(user?.role ?? null, 'pdv.cancel.payment')) {
      alert(pdvPermissionDeniedMessage('pdv.cancel.payment'));
      return;
    }

    cancelingRef.current = true;
    setIsCanceling(true);

    try {
      if (clisitefSessionEnabledRef.current && session?.currentRequest) {
        await fetch(`${API_BASE_URL}/payment/clisitef/session/cancel`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ reason: 'Operação cancelada pelo operador no PDV' }),
        }).catch(() => undefined);
      }

      if (transactionId && (status === 'PENDING' || status === 'PROCESSING')) {
        let adminPassword = '';
        if (requiresManagerPassword('pdv.cancel.payment')) {
          adminPassword = (await promptPassword('Senha gerencial para cancelar pagamento TEF')) || '';
          if (!adminPassword.trim()) {
            alert('Cancelamento abortado: senha gerencial obrigatória.');
            cancelingRef.current = false;
            setIsCanceling(false);
            return;
          }
        }

        const response = await fetch(`${API_BASE_URL}/payment/cancel`, {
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
      stopSessionPolling();
      onCancel();
    }
  };

  const handleFechar = () => {
    if (status === 'APPROVED') {
      const safeTxId = transactionId || `manual_${Date.now()}`;
      closeWithResult(safeTxId, receipt || undefined);
      return;
    }
    onCancel();
  };

  const handleInteractionSubmit = async (payload: {
    value?: string;
    menuOption?: string;
    confirmed?: boolean;
  }) => {
    if (!session?.currentRequest || isResponding) return;
    setIsResponding(true);
    try {
      const response = await fetch(`${API_BASE_URL}/payment/clisitef/session/respond`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          requestId: session.currentRequest.requestId,
          ...payload,
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data.error || 'Falha ao responder interação do CliSiTef');
      }
      setInteractionValue('');
      setSession(data.session || null);
      await fetchCliSitefSession();
    } catch (error) {
      console.error('[PaymentTEF] Erro ao responder interação:', error);
      setMessage((error as Error).message || 'Falha ao responder interação do SiTef');
    } finally {
      setIsResponding(false);
    }
  };

  const renderInteractionPanel = () => {
    if (!showClisitefSessionUi) return null;
    const request = session?.currentRequest;
    if (!request) return null;

    return (
      <div className="tef-interaction-card">
        <div className="payment-guidance-head">
          <span className="payment-guidance-pill">SiTef</span>
          <strong>Interação necessária</strong>
        </div>
        <p className="tef-interaction-message">{request.message || 'O SiTef está aguardando sua resposta.'}</p>
        {(request.kind === 'INPUT' || request.kind === 'MENU') && (
          <div className="tef-interaction-form">
            <input
              className="tef-interaction-input"
              value={interactionValue}
              onChange={(e) => setInteractionValue(e.target.value)}
              placeholder={
                request.kind === 'MENU'
                  ? 'Informe a opção desejada'
                  : `Resposta (${request.minLength || 0}-${request.maxLength || 0})`
              }
            />
            <button
              onClick={() =>
                handleInteractionSubmit(
                  request.kind === 'MENU'
                    ? { menuOption: interactionValue.trim() }
                    : { value: interactionValue }
                )
              }
              className="btn-primary"
              disabled={isResponding || !interactionValue.trim()}
            >
              {isResponding ? 'Enviando...' : 'Responder'}
            </button>
          </div>
        )}
        {request.kind === 'CONFIRM' && (
          <div className="tef-confirm-actions">
            <button
              onClick={() => handleInteractionSubmit({ confirmed: true })}
              className="btn-primary"
              disabled={isResponding}
            >
              {isResponding ? 'Enviando...' : 'Confirmar'}
            </button>
            <button
              onClick={() => handleInteractionSubmit({ confirmed: false })}
              className="btn-cancel"
              disabled={isResponding}
            >
              Negar
            </button>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="modal-overlay">
      <div className="payment-modal payment-modal--tef">
        <div className="modal-header">
          <div className="payment-modal-title-group">
            <span className="payment-modal-kicker">Pagamento assistido</span>
            <h2>Pagamento TEF - {methodLabel}</h2>
            <p className="payment-modal-subtitle">
              {showClisitefSessionUi
                ? 'Acompanhe a leitura no PinPad e confirme o retorno da operadora.'
                : 'Conclua o pagamento no terminal Smart POS. Esta tela atualiza quando o servidor receber o resultado.'}
            </p>
          </div>
        </div>

        <div className="modal-content">
          <div className={`status-box status-${status.toLowerCase()}`}>
            <p className="status-text">{message}</p>
            {(status === 'PROCESSING' || status === 'PENDING') && <div className="loading-spinner"></div>}
          </div>

          {renderInteractionPanel()}

          <div className="payment-summary-card">
            <div className="payment-summary-eyebrow">Resumo da operação</div>
            <div className="payment-info">
              <div className="info-row">
                <span className="label">Valor:</span>
                <span className="value">R$ {amount.toFixed(2)}</span>
              </div>
              <div className="info-row">
                  <span className="label">Pagamento:</span>
                <span className="value">{methodLabel}</span>
              </div>
              <div className="info-row">
                <span className="label">Pedido:</span>
                <span className="value">{orderId}</span>
              </div>
              {authorizationCode && (
                <div className="info-row">
                  <span className="label">Autorização:</span>
                  <span className="value">{authorizationCode}</span>
                </div>
              )}
            </div>
          </div>

          {receipt && (
            <div className="receipt-section">
              <h3>Comprovante TEF</h3>
              <pre className="receipt-content whitespace-pre-wrap">{receipt}</pre>
            </div>
          )}

          <div className="payment-guidance-card">
            <div className="payment-guidance-head">
              <span className="payment-guidance-pill">PinPad</span>
              <strong>Passos esperados</strong>
            </div>
            <div className="instructions">
              <h4>Instruções</h4>
              <ul>
                <li>Siga as instruções exibidas no PinPad.</li>
                <li>Insira ou aproxime o cartão quando solicitado</li>
                <li>Digite a senha diretamente no PinPad.</li>
              </ul>
            </div>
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
