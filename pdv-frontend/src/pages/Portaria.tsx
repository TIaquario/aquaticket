import { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { io, Socket } from 'socket.io-client';
import { useAuth } from '../contexts/AuthContext';

interface CheckInResponse {
  success: boolean;
  message: string;
  ticketName?: string;
  remainingUses?: number;
  totalUses?: number;
  usedCount?: number;
  checkInTime?: string;
  fallbackMode?: boolean;
  timestamp?: string;
}
type PortariaTab = 'operacao' | 'checkin' | 'monitoramento';

const card = 'bg-white rounded-xl border border-gray-200 shadow-sm p-5';
const inputBase = 'w-full border border-gray-300 rounded-lg px-3 py-3 text-sm focus:ring-2 focus:ring-blue-500 outline-none';

export function Portaria() {
  const { token } = useAuth();
  const [qrCode, setQrCode] = useState('');
  const [status, setStatus] = useState<'idle' | 'success' | 'error'>('idle');
  const [message, setMessage] = useState('');
  const [lastCheckIn, setLastCheckIn] = useState<CheckInResponse | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [activeTab, setActiveTab] = useState<PortariaTab>('operacao');
  const [criticalNotice, setCriticalNotice] = useState<string | null>(null);
  const [criticalHot, setCriticalHot] = useState(false);
  const [gateAlerted, setGateAlerted] = useState<Record<string, boolean>>({});
  const gateAlertedRef = useRef<Record<string, boolean>>({});
  const inputRef = useRef<HTMLInputElement>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const socketRef = useRef<Socket | null>(null);
  const gateAlertStorageKey = useMemo(() => {
    const today = new Date().toISOString().slice(0, 10);
    return `portaria_critical_alerted_${today}`;
  }, []);

  const playSoftCriticalAlert = useCallback(() => {
    try {
      const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
      const oscillator = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      oscillator.type = 'sine';
      oscillator.frequency.value = 740;
      gain.gain.value = 0.02;
      oscillator.connect(gain);
      gain.connect(audioCtx.destination);
      oscillator.start();
      oscillator.stop(audioCtx.currentTime + 0.12);
    } catch {
      // ignore autoplay restrictions
    }
  }, []);

  const triggerCriticalNotice = useCallback(
    (code: string, text: string) => {
      if (gateAlertedRef.current[code]) return;
      const next = { ...gateAlertedRef.current, [code]: true };
      gateAlertedRef.current = next;
      setGateAlerted(next);
      setCriticalNotice(text);
      setCriticalHot(true);
      playSoftCriticalAlert();
      window.setTimeout(() => setCriticalHot(false), 8000);
    },
    [playSoftCriticalAlert]
  );

  useEffect(() => {
    try {
      const raw = localStorage.getItem(gateAlertStorageKey);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Record<string, boolean>;
      gateAlertedRef.current = parsed;
      setGateAlerted(parsed);
    } catch {
      // ignore
    }
  }, [gateAlertStorageKey]);

  useEffect(() => {
    gateAlertedRef.current = gateAlerted;
  }, [gateAlerted]);

  useEffect(() => {
    try {
      localStorage.setItem(gateAlertStorageKey, JSON.stringify(gateAlerted));
    } catch {
      // ignore
    }
  }, [gateAlerted, gateAlertStorageKey]);

  useEffect(() => {
    audioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)();

    socketRef.current = io('http://localhost:3000', {
      transports: ['websocket', 'polling'],
    });

    socketRef.current.on('disconnect', () => {
      triggerCriticalNotice('ws_disconnected', 'Portaria sem conexao em tempo real (WebSocket).');
    });

    socketRef.current.on('connect_error', () => {
      triggerCriticalNotice('ws_connect_error', 'Falha ao conectar WebSocket da Portaria.');
    });

    socketRef.current.on('check-in', (data: CheckInResponse) => {
      if (data.success) {
        setStatus('success');
        setMessage(
          data.ticketName
            ? `${data.ticketName} - acesso liberado${data.remainingUses && data.remainingUses > 0 ? ` | restam ${data.remainingUses}` : ''}`
            : 'Check-in realizado com sucesso'
        );
        setLastCheckIn(data);
        playBeep('success');
      } else {
        setStatus('error');
        setMessage(data.message || 'Acesso negado');
        playBeep('error');
      }

      setTimeout(() => {
        setStatus('idle');
        setMessage('');
      }, 3000);
    });

    inputRef.current?.focus();

    return () => {
      audioContextRef.current?.close();
      socketRef.current?.disconnect();
    };
  }, []);

  useEffect(() => {
    if (status !== 'idle') {
      const timer = setTimeout(() => {
        setStatus('idle');
        setMessage('');
        inputRef.current?.focus();
      }, 3000);
      return () => clearTimeout(timer);
    }
  }, [status]);

  const playBeep = (type: 'success' | 'error') => {
    const ctx = audioContextRef.current;
    if (!ctx) return;

    const oscillator = ctx.createOscillator();
    const gainNode = ctx.createGain();
    oscillator.connect(gainNode);
    gainNode.connect(ctx.destination);

    if (type === 'success') {
      oscillator.frequency.value = 800;
      oscillator.type = 'sine';
      gainNode.gain.setValueAtTime(0.3, ctx.currentTime);
      gainNode.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.2);
      oscillator.start(ctx.currentTime);
      oscillator.stop(ctx.currentTime + 0.2);
      return;
    }

    oscillator.frequency.value = 200;
    oscillator.type = 'square';
    gainNode.gain.setValueAtTime(0.3, ctx.currentTime);
    gainNode.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.5);
    oscillator.start(ctx.currentTime);
    oscillator.stop(ctx.currentTime + 0.5);
  };

  const handleCheckIn = async (qrToken: string) => {
    if (isProcessing || !qrToken.trim() || !token) return;

    setIsProcessing(true);
    setStatus('idle');

    try {
      const response = await fetch('http://localhost:3000/check-in', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ qrCodeToken: qrToken }),
      });

      const data: CheckInResponse = await response.json();

      if (response.ok && data.success) {
        setStatus('success');
        setMessage(data.message);
        setLastCheckIn(data);
        playBeep('success');
      } else {
        setStatus('error');
        setMessage(data.message || 'Erro ao processar check-in');
        playBeep('error');
      }
    } catch (error) {
      setStatus('error');
      setMessage('Erro de conexao. Verifique a rede.');
      playBeep('error');
      triggerCriticalNotice('checkin_http_error', 'Falha de conexao no endpoint de check-in.');
      console.error('Erro no check-in:', error);
    } finally {
      setIsProcessing(false);
      setQrCode('');
    }
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    setQrCode(value);

    if (value.includes('\n') || value.includes('\r')) {
      const cleanToken = value.replace(/[\n\r]/g, '').trim();
      if (cleanToken) handleCheckIn(cleanToken);
      e.target.value = '';
    }
  };

  const statusStyles =
    status === 'success'
      ? 'bg-emerald-600 text-white border-emerald-700'
      : status === 'error'
        ? 'bg-rose-600 text-white border-rose-700'
        : 'bg-slate-200 text-slate-800 border-slate-300';
  const scannerDisabled = isProcessing || !token;
  const scannerDisabledReason = !token
    ? 'Sessao invalida. Faca login novamente para validar ingressos.'
    : isProcessing
      ? 'Leitura em processamento. Aguarde concluir.'
      : null;

  return (
    <div className="min-h-screen bg-slate-50 p-4 md:p-6 space-y-4">
      <header className={card}>
        <h1 className="text-2xl font-bold text-slate-900">Portaria</h1>
        <p className="text-sm text-slate-600">Validacao de ingressos em tempo real com leitura de QR Code.</p>
      </header>

      {criticalNotice && (
        <div
          className={`rounded-lg border px-4 py-2 text-sm font-semibold transition-all ${
            criticalHot ? 'border-rose-400 bg-rose-50 text-rose-900 animate-pulse' : 'border-rose-300 bg-rose-50 text-rose-800'
          }`}
        >
          {`Alerta critico Portaria: ${criticalNotice}`}
        </div>
      )}

      <main className="max-w-6xl mx-auto space-y-4">
        <section className={card}>
          <div className="flex flex-wrap gap-2">
            {[
              { id: 'operacao', label: 'Operacao' },
              { id: 'checkin', label: 'Ultimo Check-in' },
              { id: 'monitoramento', label: 'Monitoramento' },
            ].map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id as PortariaTab)}
                className={`px-4 py-2 rounded-lg text-sm font-semibold border transition-all ${
                  activeTab === tab.id
                    ? 'bg-slate-800 text-white border-slate-800'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </section>

        {activeTab === 'operacao' && (
          <>
            <section className={`${card} border-2 ${statusStyles}`}>
              <div className="min-h-[220px] flex flex-col items-center justify-center text-center">
                <h2 className="text-3xl font-extrabold">
                  {status === 'idle' && 'Aguardando QR Code'}
                  {status === 'success' && 'LIBERADO'}
                  {status === 'error' && 'ACESSO NEGADO'}
                </h2>
                <p className="mt-2 text-base font-semibold">
                  {message || 'Aponte o leitor para o QR Code do ingresso'}
                </p>
              </div>
            </section>

            <section className={card}>
              <label className="block text-sm font-semibold text-slate-700 mb-2">Leitor QR</label>
              <div className="relative group">
                <input
                  ref={inputRef}
                  type="text"
                  value={qrCode}
                  onChange={handleInputChange}
                  onBlur={() => inputRef.current?.focus()}
                  className={`${inputBase} text-center text-base`}
                  placeholder="Foco automatico para leitor"
                  autoFocus
                  disabled={scannerDisabled}
                />
                {scannerDisabled && scannerDisabledReason && (
                  <span className="pointer-events-none absolute -top-8 left-0 z-10 whitespace-nowrap rounded-md bg-slate-900 px-2 py-1 text-[11px] font-semibold text-white opacity-0 transition-opacity group-hover:opacity-100">
                    {scannerDisabledReason}
                  </span>
                )}
              </div>
              <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-600">
                <p>O campo mantem foco automatico para leitura continua.</p>
                <p className="mt-1">Status de audio e sincronizacao em tempo real ativo.</p>
                {isProcessing && <p className="mt-2 text-amber-700 font-semibold">Processando leitura...</p>}
              </div>
            </section>
          </>
        )}

        {activeTab === 'checkin' && (
          <section className={`${card} border-emerald-200 bg-emerald-50`}>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
              <div>
                <p className="text-slate-500">Tipo de ingresso</p>
                <p className="font-bold text-emerald-700">{lastCheckIn?.ticketName || '-'}</p>
              </div>
              <div>
                <p className="text-slate-500">Usos restantes</p>
                <p className="font-bold text-emerald-700">
                  {(lastCheckIn?.remainingUses ?? 0)} de {(lastCheckIn?.totalUses ?? 0)}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Horario</p>
                <p className="font-semibold">{lastCheckIn?.checkInTime ? new Date(lastCheckIn.checkInTime).toLocaleString('pt-BR') : '-'}</p>
              </div>
              <div>
                <p className="text-slate-500">Modo</p>
                <p className="font-semibold">
                  {lastCheckIn ? (lastCheckIn.fallbackMode ? 'Offline (PostgreSQL)' : 'Online (Redis)') : '-'}
                </p>
              </div>
            </div>
            {!lastCheckIn && (
              <p className="text-sm text-slate-600">Nenhum check-in validado ainda nesta sessao.</p>
            )}
          </section>
        )}

        {activeTab === 'monitoramento' && (
          <section className={card}>
            <h2 className="text-lg font-semibold text-slate-900">Saude da Operacao</h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-sm">
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                <p className="text-slate-500">Sessao</p>
                <p className="font-bold text-slate-900">{token ? 'Autenticada' : 'Sem autenticacao'}</p>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                <p className="text-slate-500">WebSocket</p>
                <p className="font-bold text-slate-900">{socketRef.current?.connected ? 'Conectado' : 'Desconectado'}</p>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                <p className="text-slate-500">Leitor</p>
                <p className="font-bold text-slate-900">{isProcessing ? 'Processando leitura' : 'Pronto'}</p>
              </div>
            </div>
            <div className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm text-blue-900">
              <p className="font-semibold">Boas praticas operacionais</p>
              <p className="mt-1">Mantenha o foco no campo de leitura e rede estavel para evitar fila na entrada.</p>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
