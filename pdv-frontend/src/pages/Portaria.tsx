import { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { io, Socket } from 'socket.io-client';
import jsQR from 'jsqr';
import { useSearchParams } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { API_BASE_URL } from '../lib/apiBase';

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
type ScanResultType = 'ACEITO' | 'ERRO';

interface ScanResultEvent {
  id: string;
  at: string;
  type: ScanResultType;
  message: string;
}

interface CatracaMonitorEvent {
  id: string;
  receivedAt: string;
  raw: string;
  token: string | null;
  remoteAddress: string | null;
  remotePort: number | null;
  success: boolean;
  message: string;
}

type BrowserWindowWithDetectors = Window & {
  AudioContext?: typeof AudioContext;
  webkitAudioContext?: typeof AudioContext;
  BarcodeDetector?: new (options?: { formats?: string[] }) => {
    detect: (source: ImageBitmapSource) => Promise<Array<{ rawValue?: string }>>;
  };
};

const card = 'bg-white rounded-xl border border-gray-200 shadow-sm p-5';
const inputBase = 'w-full border border-gray-300 rounded-lg px-3 py-3 text-sm focus:ring-2 focus:ring-blue-500 outline-none';

export function Portaria() {
  const { token } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const [qrCode, setQrCode] = useState('');
  const [status, setStatus] = useState<'idle' | 'success' | 'error'>('idle');
  const [message, setMessage] = useState('');
  const [lastCheckIn, setLastCheckIn] = useState<CheckInResponse | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [activeTab, setActiveTab] = useState<PortariaTab>(() => {
    const tab = (searchParams.get('tab') || 'operacao').toLowerCase();
    if (tab === 'checkin' || tab === 'monitoramento' || tab === 'operacao') return tab;
    return 'operacao';
  });
  const [criticalNotice, setCriticalNotice] = useState<string | null>(null);
  const [criticalHot, setCriticalHot] = useState(false);
  const [gateAlerted, setGateAlerted] = useState<Record<string, boolean>>({});
  const gateAlertedRef = useRef<Record<string, boolean>>({});
  const inputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const scanRafRef = useRef<number | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const socketRef = useRef<Socket | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameraBusy, setCameraBusy] = useState(false);
  const [approvedCount, setApprovedCount] = useState(0);
  const [errorCount, setErrorCount] = useState(0);
  const [lastResult, setLastResult] = useState<ScanResultEvent | null>(null);
  const [scanHistory, setScanHistory] = useState<ScanResultEvent[]>([]);
  const [catracaEvents, setCatracaEvents] = useState<CatracaMonitorEvent[]>([]);
  const [catracaMonitorState, setCatracaMonitorState] = useState<{
    enabled: boolean;
    started: boolean;
    host: string;
    port: number;
  } | null>(null);
  const [catracaMonitorError, setCatracaMonitorError] = useState<string | null>(null);
  const gateAlertStorageKey = useMemo(() => {
    const today = new Date().toISOString().slice(0, 10);
    return `portaria_critical_alerted_${today}`;
  }, []);
  const scanSessionStorageKey = useMemo(() => {
    const today = new Date().toISOString().slice(0, 10);
    return `portaria_scan_session_${today}`;
  }, []);

  const tabs: Array<{ id: PortariaTab; label: string }> = [
    { id: 'operacao', label: 'Operação' },
    { id: 'checkin', label: 'Último Check-in' },
    { id: 'monitoramento', label: 'Monitoramento' },
  ];

  useEffect(() => {
    const tab = (searchParams.get('tab') || '').toLowerCase();
    if ((tab === 'checkin' || tab === 'monitoramento' || tab === 'operacao') && tab !== activeTab) {
      setActiveTab(tab);
    }
  }, [searchParams, activeTab]);

  const handleTabChange = useCallback((tab: PortariaTab) => {
    setActiveTab(tab);
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set('tab', tab);
      return next;
    }, { replace: true });
  }, [setSearchParams]);

  const pushScanResult = useCallback((type: ScanResultType, rawMessage: string) => {
    const event: ScanResultEvent = {
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      at: new Date().toISOString(),
      type,
      message: rawMessage.trim() || (type === 'ACEITO' ? 'Leitura aceita.' : 'Leitura com erro.'),
    };
    setLastResult(event);
    setScanHistory((prev) => [event, ...prev].slice(0, 8));
    if (type === 'ACEITO') {
      setApprovedCount((prev) => prev + 1);
    } else {
      setErrorCount((prev) => prev + 1);
    }
  }, []);

  const playSoftCriticalAlert = useCallback(() => {
    try {
      const browserWindow = window as BrowserWindowWithDetectors;
      const AudioCtor = browserWindow.AudioContext || browserWindow.webkitAudioContext;
      if (!AudioCtor) return;
      const audioCtx = new AudioCtor();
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
    try {
      const raw = localStorage.getItem(scanSessionStorageKey);
      if (!raw) return;
      const parsed = JSON.parse(raw) as {
        approvedCount?: number;
        errorCount?: number;
        lastResult?: ScanResultEvent | null;
        scanHistory?: ScanResultEvent[];
        lastCheckIn?: CheckInResponse | null;
      };
      if (typeof parsed.approvedCount === 'number') setApprovedCount(parsed.approvedCount);
      if (typeof parsed.errorCount === 'number') setErrorCount(parsed.errorCount);
      if (parsed.lastResult) setLastResult(parsed.lastResult);
      if (Array.isArray(parsed.scanHistory)) setScanHistory(parsed.scanHistory.slice(0, 8));
      if (parsed.lastCheckIn) setLastCheckIn(parsed.lastCheckIn);
    } catch {
      // ignore storage parse issues
    }
  }, [scanSessionStorageKey]);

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
    try {
      localStorage.setItem(
        scanSessionStorageKey,
        JSON.stringify({
          approvedCount,
          errorCount,
          lastResult,
          scanHistory,
          lastCheckIn,
        })
      );
    } catch {
      // ignore
    }
  }, [approvedCount, errorCount, lastResult, scanHistory, lastCheckIn, scanSessionStorageKey]);

  useEffect(() => {
    const browserWindow = window as BrowserWindowWithDetectors;
    const AudioCtor = browserWindow.AudioContext || browserWindow.webkitAudioContext;
    audioContextRef.current = AudioCtor ? new AudioCtor() : null;
    const socketBaseUrl = API_BASE_URL.startsWith('/api') ? window.location.origin : API_BASE_URL;
    const useProxyMode = API_BASE_URL.startsWith('/api');

    socketRef.current = io(socketBaseUrl, {
      transports: useProxyMode ? ['polling'] : ['websocket', 'polling'],
      upgrade: !useProxyMode,
    });

    socketRef.current.on('disconnect', () => {
      triggerCriticalNotice('ws_disconnected', 'Portaria sem conexão em tempo real (WebSocket).');
    });

    socketRef.current.on('connect_error', () => {
      triggerCriticalNotice('ws_connect_error', 'Falha ao conectar WebSocket da Portaria.');
    });

    socketRef.current.on('check-in', (data: CheckInResponse) => {
      // Sincroniza status em tempo real entre terminais sem duplicar contadores locais.
      setLastCheckIn(data);
    });

    if (activeTab === 'operacao') {
      inputRef.current?.focus();
    }

    return () => {
      if (scanRafRef.current) {
        cancelAnimationFrame(scanRafRef.current);
        scanRafRef.current = null;
      }
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((t) => t.stop());
        mediaStreamRef.current = null;
      }
      audioContextRef.current?.close();
      socketRef.current?.disconnect();
    };
  }, [activeTab, triggerCriticalNotice]);

  useEffect(() => {
    if (status !== 'idle') {
      const timer = setTimeout(() => {
        setStatus('idle');
        setMessage('');
        if (activeTab === 'operacao') {
          inputRef.current?.focus();
        }
      }, 3000);
      return () => clearTimeout(timer);
    }
  }, [status, activeTab]);

  useEffect(() => {
    if (!token) return;

    let active = true;
    let timer: number | null = null;

    const loadMonitor = async () => {
      try {
        const response = await fetch(`${API_BASE_URL}/catraca/monitor/events?limit=25`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!response.ok) {
          throw new Error(`HTTP_${response.status}`);
        }

        const data = await response.json() as {
          monitor?: { enabled?: boolean; started?: boolean; host?: string; port?: number };
          events?: CatracaMonitorEvent[];
        };

        if (!active) return;
        setCatracaMonitorState({
          enabled: Boolean(data?.monitor?.enabled),
          started: Boolean(data?.monitor?.started),
          host: String(data?.monitor?.host || '-'),
          port: Number(data?.monitor?.port || 0),
        });
        setCatracaEvents(Array.isArray(data?.events) ? data.events : []);
        setCatracaMonitorError(null);
      } catch (error) {
        if (!active) return;
        setCatracaMonitorError('Falha ao carregar eventos da catraca.');
        console.error('[Portaria] Falha monitor catraca', error);
      } finally {
        if (active) {
          timer = window.setTimeout(loadMonitor, 2000);
        }
      }
    };

    loadMonitor();
    return () => {
      active = false;
      if (timer) window.clearTimeout(timer);
    };
  }, [token]);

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

  const toOperatorFriendlyError = (rawMessage?: string) => {
    const message = (rawMessage || '').trim();
    if (!message) return 'Erro ao processar check-in.';

    if (/valido apenas na data da compra/i.test(message)) {
      return 'Ingresso vencido: válido apenas no dia da compra.';
    }

    if (/qr code invalido|token_invalido|invalido ou expirado/i.test(message)) {
      return 'QR Code inválido ou expirado.';
    }

    return message;
  };

  const handleCheckIn = useCallback(async (qrToken: string) => {
    if (isProcessing || !qrToken.trim() || !token) return;

    setIsProcessing(true);
    setStatus('idle');

    try {
      const response = await fetch(`${API_BASE_URL}/check-in`, {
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
        setMessage(`ACEITO: ${data.message} | deu baixa no ingresso e somou visitante atual.`);
        setLastCheckIn(data);
        pushScanResult('ACEITO', data.message || 'Ingresso validado.');
        playBeep('success');
      } else {
        const friendlyMessage = toOperatorFriendlyError(data.message);
        setStatus('error');
        setMessage(friendlyMessage);
        pushScanResult('ERRO', friendlyMessage);
        playBeep('error');
      }
    } catch (error) {
      setStatus('error');
      setMessage('Erro de conexão. Verifique a rede.');
      pushScanResult('ERRO', 'Erro de conexão. Verifique a rede.');
      playBeep('error');
      triggerCriticalNotice('checkin_http_error', 'Falha de conexão no endpoint de check-in.');
      console.error('Erro no check-in:', error);
    } finally {
      setIsProcessing(false);
      setQrCode('');
    }
  }, [isProcessing, token, pushScanResult, triggerCriticalNotice]);

  const stopCameraScan = useCallback(() => {
    if (scanRafRef.current) {
      cancelAnimationFrame(scanRafRef.current);
      scanRafRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraBusy(false);
    setCameraOpen(false);
  }, []);

  const startCameraScan = useCallback(async () => {
    setCameraError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('Câmera não suportada neste navegador/dispositivo.');
      return;
    }

    const browserWindow = window as BrowserWindowWithDetectors;
    const BarcodeDetectorCtor = browserWindow.BarcodeDetector;

    try {
      setCameraBusy(true);
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
        },
        audio: false,
      });

      mediaStreamRef.current = stream;
      setCameraOpen(true);
      setCameraBusy(false);

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }

      const detector = BarcodeDetectorCtor ? new BarcodeDetectorCtor({ formats: ['qr_code'] }) : null;
      const canvas = document.createElement('canvas');
      const context = canvas.getContext('2d', { willReadFrequently: true });
      if (!context) {
        setCameraError('Falha ao inicializar leitura da camera.');
        stopCameraScan();
        return;
      }

      const scanFrame = async () => {
        if (!videoRef.current || !mediaStreamRef.current) return;
        try {
          let raw = '';
          if (detector) {
            const barcodes = await detector.detect(videoRef.current);
            if (Array.isArray(barcodes) && barcodes.length > 0) {
              raw = String(barcodes[0]?.rawValue || '').trim();
            }
          }

          if (!raw && videoRef.current.videoWidth > 0 && videoRef.current.videoHeight > 0) {
            canvas.width = videoRef.current.videoWidth;
            canvas.height = videoRef.current.videoHeight;
            context.drawImage(videoRef.current, 0, 0, canvas.width, canvas.height);
            const imageData = context.getImageData(0, 0, canvas.width, canvas.height);
            const qr = jsQR(imageData.data, imageData.width, imageData.height, { inversionAttempts: 'attemptBoth' });
            raw = String(qr?.data || '').trim();
          }

          if (raw) {
            stopCameraScan();
            setQrCode(raw);
            handleCheckIn(raw);
            return;
          }
        } catch {
          // ignore frame errors
        }
        scanRafRef.current = requestAnimationFrame(scanFrame);
      };

      scanRafRef.current = requestAnimationFrame(scanFrame);
    } catch (error) {
      setCameraBusy(false);
      setCameraError('Não foi possível abrir a câmera. Verifique permissão no navegador.');
      console.error('Erro ao iniciar camera:', error);
      stopCameraScan();
    }
  }, [handleCheckIn, stopCameraScan]);

  const handlePhotoScan = useCallback(async (file: File | null) => {
    if (!file) return;
    setCameraError(null);

    const browserWindow = window as BrowserWindowWithDetectors;
    const BarcodeDetectorCtor = browserWindow.BarcodeDetector;

    try {
      const imageBitmap = await createImageBitmap(file);
      let raw = '';
      if (BarcodeDetectorCtor) {
        const detector = new BarcodeDetectorCtor({ formats: ['qr_code'] });
        const barcodes = await detector.detect(imageBitmap);
        raw = String(barcodes?.[0]?.rawValue || '').trim();
      }

      if (!raw) {
        const canvas = document.createElement('canvas');
        const context = canvas.getContext('2d', { willReadFrequently: true });
        if (!context) {
          setCameraError('Falha ao processar imagem para leitura de QR.');
          return;
        }
        canvas.width = imageBitmap.width;
        canvas.height = imageBitmap.height;
        context.drawImage(imageBitmap, 0, 0);
        const imageData = context.getImageData(0, 0, canvas.width, canvas.height);
        const qr = jsQR(imageData.data, imageData.width, imageData.height, { inversionAttempts: 'attemptBoth' });
        raw = String(qr?.data || '').trim();
      }

      if (!raw) {
        setCameraError('QR Code não identificado na imagem. Tente outra foto mais nítida.');
        return;
      }

      setQrCode(raw);
      handleCheckIn(raw);
    } catch (error) {
      console.error('Erro ao ler QR por foto:', error);
      setCameraError('Falha ao processar imagem do QR Code.');
    }
  }, [handleCheckIn]);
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
    ? 'Sessão inválida. Faça login novamente para validar ingressos.'
    : isProcessing
      ? 'Leitura em processamento. Aguarde concluir.'
      : null;

  return (
    <div className="min-h-screen bg-slate-50 p-4 md:p-6 space-y-4">
      <header className={`${card} space-y-3`}>
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Portaria</h1>
          <p className="text-sm text-slate-600">Validação de ingressos em tempo real com leitura de QR Code.</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600">
          Use esta tela para validar a entrada, acompanhar o último check-in e monitorar a saúde do terminal.
        </div>
      </header>

      {criticalNotice && (
        <div
          className={`rounded-lg border px-4 py-2 text-sm font-semibold transition-all ${
            criticalHot ? 'border-rose-400 bg-rose-50 text-rose-900 animate-pulse' : 'border-rose-300 bg-rose-50 text-rose-800'
          }`}
        >
          {`Alerta crítico Portaria: ${criticalNotice}`}
        </div>
      )}

      <main className="max-w-6xl mx-auto space-y-4">
        <section className={`${card} space-y-3`}>
          <p className="text-sm text-slate-600">
            Use <strong>Operação</strong> para leitura contínua, <strong>Último Check-in</strong> para conferência imediata e <strong>Monitoramento</strong> para saúde do terminal.
          </p>
          <div className="grid grid-cols-1 gap-2 sm:flex sm:flex-wrap">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => handleTabChange(tab.id)}
                className={`w-full sm:w-auto px-4 py-2 rounded-lg text-sm font-semibold border transition-all ${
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

            <section className={`${card} space-y-3`}>
              <div>
                <h3 className="text-sm font-semibold text-slate-900">Resultado da leitura</h3>
                <p className="text-sm text-slate-500 mt-1">Acompanhe o ritmo da operação, os erros de leitura e o último retorno recebido.</p>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3">
                  <p className="text-xs uppercase text-emerald-700 font-semibold">Visitantes validados (sessão)</p>
                  <p className="text-2xl font-extrabold text-emerald-800">{approvedCount}</p>
                </div>
                <div className="rounded-lg border border-rose-200 bg-rose-50 p-3">
                  <p className="text-xs uppercase text-rose-700 font-semibold">Erros de leitura (sessão)</p>
                  <p className="text-2xl font-extrabold text-rose-800">{errorCount}</p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                  <p className="text-xs uppercase text-slate-600 font-semibold">Última leitura</p>
                  <p className="text-sm font-bold text-slate-900">
                    {lastResult ? `${lastResult.type} - ${new Date(lastResult.at).toLocaleTimeString('pt-BR')}` : 'Sem leitura'}
                  </p>
                  <p className="text-xs text-slate-600 mt-1 line-clamp-2">{lastResult?.message || '-'}</p>
                </div>
              </div>
              <div className="mt-3 rounded-lg border border-slate-200 bg-white p-2">
                {scanHistory.length === 0 && <p className="text-xs text-slate-500">Nenhuma leitura nesta sessão.</p>}
                {scanHistory.length > 0 && (
                  <ul className="space-y-1">
                    {scanHistory.map((item) => (
                      <li key={item.id} className="flex items-center justify-between gap-3 text-xs">
                        <span className={`font-semibold ${item.type === 'ACEITO' ? 'text-emerald-700' : 'text-rose-700'}`}>
                          {item.type}
                        </span>
                        <span className="text-slate-600 flex-1 truncate">{item.message}</span>
                        <span className="text-slate-500">{new Date(item.at).toLocaleTimeString('pt-BR')}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </section>

            <section className={`${card} space-y-3`}>
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <label className="block text-sm font-semibold text-slate-700">Leitor QR</label>
                  <p className="text-sm text-slate-500 mt-1">Use câmera, foto ou leitor com foco automático no campo.</p>
                </div>
                <div className="grid w-full grid-cols-1 gap-2 sm:flex sm:w-auto sm:flex-wrap sm:items-center">
                  {!cameraOpen ? (
                    <button
                      type="button"
                      onClick={startCameraScan}
                      disabled={cameraBusy}
                      className="w-full rounded-lg border border-blue-300 bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-700 hover:bg-blue-100 disabled:opacity-60 sm:w-auto"
                    >
                      {cameraBusy ? 'Abrindo câmera...' : 'Usar câmera'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={stopCameraScan}
                      className="w-full rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100 sm:w-auto"
                    >
                      Fechar câmera
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => photoInputRef.current?.click()}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 sm:w-auto"
                  >
                    Ler QR por foto
                  </button>
                  <input
                    ref={photoInputRef}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    className="hidden"
                    onChange={(e) => {
                      void handlePhotoScan(e.target.files?.[0] ?? null);
                      e.currentTarget.value = '';
                    }}
                  />
                </div>
              </div>

              {!window.isSecureContext && (
                <div className="mb-3 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800">
                  Em HTTP, a câmera ao vivo pode ser bloqueada. Use HTTPS ou o botão "Ler QR por foto".
                </div>
              )}

              {cameraError && (
                <div className="mb-3 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800">
                  {cameraError}
                </div>
              )}

              {cameraOpen && (
                <div className="mb-3 rounded-lg border border-slate-200 bg-slate-900 p-2">
                  <video ref={videoRef} className="h-56 w-full rounded object-cover sm:h-64" playsInline muted />
                  <p className="mt-2 text-xs text-slate-200">Aponte a câmera para o QR Code do ingresso.</p>
                </div>
              )}

              <div className="relative group">
                <input
                  ref={inputRef}
                  type="text"
                  value={qrCode}
                  onChange={handleInputChange}
                  className={`${inputBase} text-center text-base`}
                  placeholder="Foco automático para leitor"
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
                <p>O campo mantém foco automático para leitura contínua.</p>
                <p className="mt-1">Áudio e sincronização em tempo real ajudam a perceber leituras e falhas rapidamente.</p>
                {isProcessing && <p className="mt-2 text-amber-700 font-semibold">Processando leitura...</p>}
              </div>
            </section>
          </>
        )}

        {activeTab === 'checkin' && (
          <section className={`${card} border-emerald-200 bg-emerald-50 space-y-4`}>
            <div>
              <h2 className="text-lg font-semibold text-slate-900">Último check-in validado</h2>
              <p className="text-sm text-slate-600 mt-1">Veja o tipo de ingresso, usos restantes e o horário da última entrada liberada.</p>
            </div>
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
                <p className="text-slate-500">Horário</p>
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
              <p className="text-sm text-slate-600">Nenhum check-in validado ainda nesta sessão.</p>
            )}
          </section>
        )}

        {activeTab === 'monitoramento' && (
          <section className={`${card} space-y-4`}>
            <div>
              <h2 className="text-lg font-semibold text-slate-900">Saúde da operação</h2>
              <p className="text-sm text-slate-600 mt-1">Monitore sessão, comunicação da catraca e estabilidade do terminal em tempo real.</p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-sm">
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                <p className="text-slate-500">Sessão</p>
                <p className="font-bold text-slate-900">{token ? 'Autenticada' : 'Sem autenticação'}</p>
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
            <div className="mt-3 grid grid-cols-1 md:grid-cols-3 gap-3 text-sm">
              <div className="rounded-lg border border-cyan-200 bg-cyan-50 p-3">
                <p className="text-slate-500">Monitor Catraca</p>
                <p className="font-bold text-slate-900">
                  {catracaMonitorState?.enabled ? (catracaMonitorState.started ? 'Ativo' : 'Parado') : 'Desativado'}
                </p>
              </div>
              <div className="rounded-lg border border-cyan-200 bg-cyan-50 p-3">
                <p className="text-slate-500">Escuta TCP</p>
                <p className="font-bold text-slate-900">
                  {catracaMonitorState ? `${catracaMonitorState.host}:${catracaMonitorState.port}` : '-'}
                </p>
              </div>
              <div className="rounded-lg border border-cyan-200 bg-cyan-50 p-3">
                <p className="text-slate-500">Eventos recentes</p>
                <p className="font-bold text-slate-900">{catracaEvents.length}</p>
              </div>
            </div>
            {catracaMonitorError && (
              <div className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800">
                {catracaMonitorError}
              </div>
            )}
            <div className="mt-3 rounded-lg border border-slate-200 bg-white p-3">
              <div className="mb-2">
                <h3 className="text-sm font-semibold text-slate-800">Comunicação da catraca (tempo real)</h3>
                <p className="text-sm text-slate-500 mt-1">Consulte o retorno bruto do monitor para auditoria rápida de leitura e conectividade.</p>
              </div>
              {catracaEvents.length === 0 ? (
                <p className="text-sm text-slate-500">Sem eventos recebidos pelo monitor.</p>
              ) : (
                <div className="space-y-2 max-h-72 overflow-auto">
                  {catracaEvents.map((ev) => (
                    <div
                      key={ev.id}
                      className={`rounded border px-2 py-1 text-xs ${
                        ev.success ? 'border-emerald-200 bg-emerald-50' : 'border-rose-200 bg-rose-50'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className={`font-semibold ${ev.success ? 'text-emerald-700' : 'text-rose-700'}`}>
                          {ev.success ? 'OK' : 'ERRO'}
                        </span>
                        <span className="text-slate-500">{new Date(ev.receivedAt).toLocaleTimeString('pt-BR')}</span>
                      </div>
                      <p className="text-slate-800 mt-0.5 break-all">Token: {ev.token || '-'}</p>
                      <p className="text-slate-600 break-all">Raw: {ev.raw}</p>
                      <p className="text-slate-600">Origem: {ev.remoteAddress || '-'}:{ev.remotePort || '-'}</p>
                      <p className="text-slate-700">Resultado: {ev.message}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm text-blue-900">
              <p className="font-semibold">Boas práticas operacionais</p>
              <p className="mt-1">Mantenha o foco no campo de leitura e a rede estável para evitar filas na entrada.</p>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}







