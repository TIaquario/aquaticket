import { useState, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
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

export function Portaria() {
  const { token } = useAuth();
  const [qrCode, setQrCode] = useState('');
  const [status, setStatus] = useState<'idle' | 'success' | 'error'>('idle');
  const [message, setMessage] = useState('');
  const [lastCheckIn, setLastCheckIn] = useState<CheckInResponse | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const socketRef = useRef<Socket | null>(null);

  useEffect(() => {
    audioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)();
    
    // Conectar WebSocket para sincronização em tempo real
    socketRef.current = io('http://localhost:3000', {
      transports: ['websocket', 'polling']
    });

    socketRef.current.on('connect', () => {
      console.log('✅ WebSocket conectado para sincronização em tempo real');
    });

    socketRef.current.on('check-in', (data: CheckInResponse) => {
      console.log('📡 Check-in detectado via WebSocket:', data);
      
      if (data.success) {
        setStatus('success');
        setMessage(data.ticketName 
          ? `${data.ticketName} - Bem-vindo(a)! ${data.remainingUses! > 0 ? `Restam ${data.remainingUses} entrada(s).` : ''}`
          : 'Check-in realizado com sucesso!'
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

    if (inputRef.current) {
      inputRef.current.focus();
    }

    return () => {
      if (audioContextRef.current) {
        audioContextRef.current.close();
      }
      if (socketRef.current) {
        socketRef.current.disconnect();
      }
    };
  }, []);

  useEffect(() => {
    if (status !== 'idle') {
      const timer = setTimeout(() => {
        setStatus('idle');
        setMessage('');
        if (inputRef.current) {
          inputRef.current.focus();
        }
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
    } else {
      oscillator.frequency.value = 200;
      oscillator.type = 'square';
      gainNode.gain.setValueAtTime(0.3, ctx.currentTime);
      gainNode.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.5);
      oscillator.start(ctx.currentTime);
      oscillator.stop(ctx.currentTime + 0.5);
    }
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
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ qrCodeToken: qrToken })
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
      setMessage('Erro de conexão. Verifique a internet.');
      playBeep('error');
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
      if (cleanToken) {
        handleCheckIn(cleanToken);
      }
      e.target.value = '';
    }
  };

  const getStatusColor = () => {
    switch (status) {
      case 'success': return 'bg-green-500';
      case 'error': return 'bg-red-500';
      default: return 'bg-gray-300';
    }
  };

  const getStatusIcon = () => {
    switch (status) {
      case 'success': return '✓';
      case 'error': return '✗';
      default: return '◉';
    }
  };

  return (
    <div className="min-h-screen bg-gray-900 text-white flex flex-col">
      <div className="bg-white shadow-md p-6 mb-6">
        <div className="flex items-center gap-3">
          <span className="text-3xl">🚪</span>
          <div>
            <h1 className="text-2xl font-bold text-gray-800">Portaria - Check-in</h1>
            <p className="text-gray-600">Sistema de validação de ingressos</p>
          </div>
        </div>
      </div>

      <main className="flex-grow flex flex-col items-center justify-center p-8">
        <div className="w-full max-w-4xl space-y-8">
          <div 
            className={`${getStatusColor()} transition-all duration-300 rounded-3xl shadow-2xl p-16 flex flex-col items-center justify-center`}
            style={{ minHeight: '400px' }}
          >
            <div className="text-9xl mb-8 animate-pulse">
              {getStatusIcon()}
            </div>
            <h2 className="text-5xl font-bold text-center mb-4">
              {status === 'idle' && 'Aguardando QR Code...'}
              {status === 'success' && 'LIBERADO!'}
              {status === 'error' && 'ACESSO NEGADO'}
            </h2>
            <p className="text-2xl text-center opacity-90">
              {message || 'Aponte o leitor para o QR Code do ingresso'}
            </p>
          </div>

          {lastCheckIn && status === 'success' && (
            <div className="bg-gray-800 rounded-lg p-6 shadow-lg border-2 border-green-500">
              <div className="grid grid-cols-2 gap-4 text-lg">
                <div>
                  <p className="text-gray-400">Tipo de Ingresso:</p>
                  <p className="font-bold text-green-400">{lastCheckIn.ticketName}</p>
                </div>
                <div>
                  <p className="text-gray-400">Usos Restantes:</p>
                  <p className="font-bold text-green-400">
                    {lastCheckIn.remainingUses} de {lastCheckIn.totalUses}
                  </p>
                </div>
                <div>
                  <p className="text-gray-400">Horário:</p>
                  <p className="font-bold">{new Date(lastCheckIn.checkInTime!).toLocaleString('pt-BR')}</p>
                </div>
                <div>
                  <p className="text-gray-400">Modo:</p>
                  <p className="font-bold">
                    {lastCheckIn.fallbackMode ? '🔴 Offline (PostgreSQL)' : '🟢 Online (Redis)'}
                  </p>
                </div>
              </div>
            </div>
          )}

          <input
            ref={inputRef}
            type="text"
            value={qrCode}
            onChange={handleInputChange}
            onBlur={() => inputRef.current?.focus()}
            className="w-full bg-gray-800 text-white text-xl p-6 rounded-lg border-4 border-blue-500 focus:outline-none focus:border-blue-300 text-center"
            placeholder="Foco automático para leitor de QR Code"
            autoFocus
            disabled={isProcessing}
          />

          <div className="bg-gray-800 rounded-lg p-4 text-center text-gray-400 text-sm">
            <p>💡 <strong>Dica:</strong> O campo mantém foco automaticamente. Basta apontar o leitor!</p>
            <p className="mt-2">🔊 <strong>Som ativado:</strong> Beep de sucesso ou erro</p>
            <p className="mt-2">📡 <strong>WebSocket:</strong> Sincronização em tempo real com a catraca</p>
            {isProcessing && <p className="mt-2 text-yellow-400 animate-pulse">⏳ Processando...</p>}
          </div>
        </div>
      </main>

      <footer className="bg-gray-950 p-4 text-center text-gray-500 text-sm">
        <p>Sistema AquaTicket © 2026 - Aquário de Ubatuba</p>
      </footer>
    </div>
  );
}
