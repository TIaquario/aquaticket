import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { API_BASE_URL } from '../lib/apiBase';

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

interface MonitorPayload {
  events?: CatracaMonitorEvent[];
}

const MESSAGE_PATTERNS = [
  /check-in realizado/i,
  /token_invalido/i,
  /qr code invalido/i,
  /frame_sem_token/i,
  /acesso negado/i,
];

function isReadEvent(event: CatracaMonitorEvent): boolean {
  if (event.token && event.token.trim() !== '') return true;
  return MESSAGE_PATTERNS.some((pattern) => pattern.test(event.message));
}

function statusTone(message: string): 'ok' | 'warn' | 'error' {
  if (/check-in realizado/i.test(message)) return 'ok';
  if (/invalido|negado|falha|erro/i.test(message)) return 'error';
  return 'warn';
}

export function CatracaLeituras() {
  const { token } = useAuth();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [events, setEvents] = useState<CatracaMonitorEvent[]>([]);

  const loadEvents = useCallback(async () => {
    if (!token) return;
    try {
      const response = await fetch(`${API_BASE_URL}/catraca/monitor/events?limit=300`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok) throw new Error(`Falha ao carregar eventos (${response.status})`);
      const payload = (await response.json()) as MonitorPayload;
      const filtered = (payload.events ?? []).filter(isReadEvent);
      setEvents(filtered);
      setError(null);
    } catch (e) {
      setError((e as Error).message || 'Falha ao carregar leituras da catraca.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    if (!token) return;
    let alive = true;
    let timer: number | null = null;
    const tick = async () => {
      if (!alive) return;
      await loadEvents();
      if (alive) timer = window.setTimeout(tick, 1500);
    };
    void tick();
    return () => {
      alive = false;
      if (timer) window.clearTimeout(timer);
    };
  }, [token, loadEvents]);

  const metrics = useMemo(() => {
    let ok = 0;
    let errorCount = 0;
    for (const event of events) {
      const tone = statusTone(event.message);
      if (tone === 'ok') ok += 1;
      if (tone === 'error') errorCount += 1;
    }
    return {
      total: events.length,
      ok,
      error: errorCount,
    };
  }, [events]);

  return (
    <div className="space-y-4">
      <header className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h1 className="text-2xl font-bold text-slate-900">Leituras da Catraca</h1>
        <p className="mt-1 text-sm text-slate-600">
          Tela limpa com apenas leituras de token e resultado de check-in.
        </p>
      </header>

      <section className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs uppercase text-slate-500">Leituras recentes</p>
          <p className="mt-1 text-lg font-bold text-slate-900">{metrics.total}</p>
        </div>
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 shadow-sm">
          <p className="text-xs uppercase text-emerald-700">Check-ins OK</p>
          <p className="mt-1 text-lg font-bold text-emerald-800">{metrics.ok}</p>
        </div>
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 shadow-sm">
          <p className="text-xs uppercase text-rose-700">Erros/negados</p>
          <p className="mt-1 text-lg font-bold text-rose-800">{metrics.error}</p>
        </div>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <h2 className="text-base font-semibold text-slate-900">Eventos de Leitura</h2>
        {loading && <p className="mt-2 text-sm text-slate-500">Carregando...</p>}
        {error && <p className="mt-2 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
        {!loading && !error && events.length === 0 && (
          <p className="mt-2 text-sm text-slate-500">Nenhuma leitura encontrada no momento.</p>
        )}
        {!loading && !error && events.length > 0 && (
          <div className="mt-3 max-h-[560px] space-y-2 overflow-auto pr-1">
            {events.map((event) => {
              const tone = statusTone(event.message);
              const classes =
                tone === 'ok'
                  ? 'border-emerald-200 bg-emerald-50'
                  : tone === 'error'
                    ? 'border-rose-200 bg-rose-50'
                    : 'border-amber-200 bg-amber-50';
              return (
                <div key={event.id} className={`rounded-lg border px-3 py-2 text-sm ${classes}`}>
                  <div className="flex items-center justify-between gap-2">
                    <strong className="text-slate-900">{event.message}</strong>
                    <span className="text-xs text-slate-600">
                      {new Date(event.receivedAt).toLocaleString('pt-BR')}
                    </span>
                  </div>
                  <p className="mt-1 break-all text-xs text-slate-700">
                    <strong>Token:</strong> {event.token || event.raw}
                  </p>
                  <p className="text-xs text-slate-700">
                    <strong>Origem:</strong> {event.remoteAddress || '-'}:{event.remotePort || '-'}
                  </p>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

