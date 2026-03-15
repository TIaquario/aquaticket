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
  monitor?: {
    enabled?: boolean;
    started?: boolean;
    host?: string;
    port?: number;
  };
  events?: CatracaMonitorEvent[];
  fetchedAt?: string;
}

interface CatracaStatusPayload {
  enabled: boolean;
  mode: string;
  host: string;
  port: number;
  monitor?: {
    enabled?: boolean;
    started?: boolean;
    host?: string;
    port?: number;
  };
  blockOnFailure?: boolean;
  checkedAt?: string;
}

export function CatracaComunicacao() {
  const { token, user } = useAuth();
  const isAdmin = user?.role === 'ADMIN';

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [events, setEvents] = useState<CatracaMonitorEvent[]>([]);
  const [monitorState, setMonitorState] = useState<{
    enabled: boolean;
    started: boolean;
    host: string;
    port: number;
  } | null>(null);
  const [catracaStatus, setCatracaStatus] = useState<CatracaStatusPayload | null>(null);

  const [testConnResult, setTestConnResult] = useState<string>('');
  const [testConnDebug, setTestConnDebug] = useState<string>('');
  const [testReleaseToken, setTestReleaseToken] = useState('');
  const [testReleaseMode, setTestReleaseMode] = useState<'technical' | 'real'>('technical');
  const [testReleaseResult, setTestReleaseResult] = useState<string>('');
  const [testReleaseDebug, setTestReleaseDebug] = useState<string>('');
  const [busyAction, setBusyAction] = useState<'connect' | 'release' | null>(null);

  const authHeaders = useMemo(
    () => ({
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    }),
    [token]
  );

  const parseApiPayload = async (response: Response): Promise<Record<string, unknown>> => {
    const contentType = response.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      return (await response.json().catch(() => ({}))) as Record<string, unknown>;
    }
    const text = await response.text().catch(() => '');
    return text ? { message: text } : {};
  };

  const buildErrorMessage = (
    response: Response,
    payload: Record<string, unknown>,
    extraHint?: string
  ): string => {
    const base =
      payload?.error ||
      payload?.message ||
      payload?.details ||
      `HTTP_${response.status}`;
    const hint = extraHint ? ` | Dica: ${extraHint}` : '';
    return `ERRO ${response.status}: ${base}${hint}`;
  };

  const loadMonitor = useCallback(async () => {
    if (!token) return;
    try {
      const response = await fetch(`${API_BASE_URL}/catraca/monitor/events?limit=60`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok) throw new Error(`Falha monitor (${response.status})`);
      const payload = (await response.json()) as MonitorPayload;
      setMonitorState({
        enabled: Boolean(payload.monitor?.enabled),
        started: Boolean(payload.monitor?.started),
        host: String(payload.monitor?.host || '-'),
        port: Number(payload.monitor?.port || 0),
      });
      setEvents(Array.isArray(payload.events) ? payload.events : []);
      setError(null);
    } catch (e) {
      setError((e as Error).message || 'Falha ao carregar monitor da catraca.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  const loadCatracaStatus = useCallback(async () => {
    if (!token || !isAdmin) return;
    try {
      const response = await fetch(`${API_BASE_URL}/catraca/status`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok) throw new Error(`Falha status (${response.status})`);
      const payload = (await response.json()) as CatracaStatusPayload;
      setCatracaStatus(payload);
    } catch {
      // sem ruído para perfil não-admin ou backend antigo
    }
  }, [token, isAdmin]);

  useEffect(() => {
    if (!token) return;
    let alive = true;
    let timer: number | null = null;
    const tick = async () => {
      if (!alive) return;
      await loadMonitor();
      await loadCatracaStatus();
      if (alive) timer = window.setTimeout(tick, 2000);
    };
    void tick();
    return () => {
      alive = false;
      if (timer) window.clearTimeout(timer);
    };
  }, [token, loadMonitor, loadCatracaStatus]);

  const runTestConnect = async () => {
    if (!token || !isAdmin) return;
    setBusyAction('connect');
    setTestConnResult('');
    setTestConnDebug('');
    const url = `${API_BASE_URL}/catraca/test-connect`;
    try {
      const startedAt = performance.now();
      const startedOn = new Date().toISOString();
      const response = await fetch(url, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({}),
      });
      const elapsedMs = Math.round((performance.now() - startedAt) * 100) / 100;
      const payload = await parseApiPayload(response);
      setTestConnDebug(
        JSON.stringify(
          {
            timestamp: startedOn,
            latencyMs: elapsedMs,
            method: 'POST',
            url,
            status: response.status,
            ok: response.ok,
            payload,
          },
          null,
          2
        )
      );
      if (response.ok) {
        setTestConnResult(`OK em ${elapsedMs} ms: ${payload?.message || 'Conexao estabelecida'}`);
      } else {
        const cfg =
          catracaStatus?.host && catracaStatus?.port
            ? `${catracaStatus.host}:${catracaStatus.port}`
            : 'host/porta da catraca';
        setTestConnResult(
          `${buildErrorMessage(
            response,
            payload,
            `verifique se a catraca responde em ${cfg} e se nao ha outro app ocupando a porta`
          )} | tempo: ${elapsedMs} ms`
        );
      }
    } catch (e) {
      setTestConnResult(`ERRO: ${(e as Error).message}`);
    } finally {
      setBusyAction(null);
    }
  };

  const runTestRelease = async () => {
    if (!token || !isAdmin) return;
    setBusyAction('release');
    setTestReleaseResult('');
    setTestReleaseDebug('');
    const url = `${API_BASE_URL}/catraca/test-release`;
    try {
      const startedAt = performance.now();
      const startedOn = new Date().toISOString();
      const response = await fetch(url, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          mode: testReleaseMode,
          qrCodeToken: testReleaseToken.trim() || `teste_${Date.now()}`,
        }),
      });
      const elapsedMs = Math.round((performance.now() - startedAt) * 100) / 100;
      const payload = await parseApiPayload(response);
      setTestReleaseDebug(
        JSON.stringify(
          {
            timestamp: startedOn,
            latencyMs: elapsedMs,
            method: 'POST',
            url,
            status: response.status,
            ok: response.ok,
            payload,
          },
          null,
          2
        )
      );
      if (response.ok) {
        setTestReleaseResult(`OK em ${elapsedMs} ms: ${payload?.message || 'Liberacao enviada'}`);
      } else {
        setTestReleaseResult(
          `${buildErrorMessage(
            response,
            payload,
            'confirme o token de teste e a conexao entre servidor e catraca'
          )} | tempo: ${elapsedMs} ms`
        );
      }
    } catch (e) {
      setTestReleaseResult(`ERRO: ${(e as Error).message}`);
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div className="space-y-4">
      <header className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h1 className="text-2xl font-bold text-slate-900">Comunicação Catraca</h1>
        <p className="mt-1 text-sm text-slate-600">Painel técnico de integração com a 4Access (monitor TCP, eventos e testes).</p>
      </header>

      <section className="grid grid-cols-1 gap-3 md:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs uppercase text-slate-500">Monitor TCP</p>
          <p className="mt-1 text-lg font-bold text-slate-900">
            {monitorState?.enabled ? (monitorState.started ? 'Ativo' : 'Parado') : 'Desativado'}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs uppercase text-slate-500">Escuta</p>
          <p className="mt-1 text-lg font-bold text-slate-900">
            {monitorState ? `${monitorState.host}:${monitorState.port}` : '-'}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs uppercase text-slate-500">Eventos (últimos)</p>
          <p className="mt-1 text-lg font-bold text-slate-900">{events.length}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs uppercase text-slate-500">Última atualização</p>
          <p className="mt-1 text-lg font-bold text-slate-900">{new Date().toLocaleTimeString('pt-BR')}</p>
        </div>
      </section>

      {isAdmin && (
        <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <h2 className="text-base font-semibold text-slate-900">Testes de Comunicação</h2>
          <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
            <div className="rounded-lg border border-slate-200 p-3">
              <p className="text-sm font-semibold text-slate-800">Teste de conexão da catraca</p>
              <button
                type="button"
                onClick={runTestConnect}
                disabled={busyAction !== null}
                className="mt-2 rounded-lg bg-slate-800 px-3 py-2 text-sm font-semibold text-white disabled:opacity-60"
              >
                {busyAction === 'connect' ? 'Testando...' : 'Testar conexão'}
              </button>
              {testConnResult && <p className="mt-2 text-sm text-slate-700">{testConnResult}</p>}
              {testConnDebug && (
                <details className="mt-2 rounded-lg border border-slate-200 bg-slate-50 p-2">
                  <summary className="cursor-pointer text-xs font-semibold text-slate-700">
                    Detalhes tecnicos
                  </summary>
                  <pre className="mt-2 overflow-auto text-xs text-slate-700">{testConnDebug}</pre>
                </details>
              )}
            </div>
            <div className="rounded-lg border border-slate-200 p-3">
              <p className="text-sm font-semibold text-slate-800">Teste de liberação</p>
              <div className="mt-2 flex flex-wrap gap-3 text-xs text-slate-700">
                <label className="inline-flex items-center gap-2">
                  <input
                    type="radio"
                    name="test-release-mode"
                    checked={testReleaseMode === 'technical'}
                    onChange={() => setTestReleaseMode('technical')}
                  />
                  T?cnico (sem validar QR)
                </label>
                <label className="inline-flex items-center gap-2">
                  <input
                    type="radio"
                    name="test-release-mode"
                    checked={testReleaseMode === 'real'}
                    onChange={() => setTestReleaseMode('real')}
                  />
                  Real (validar QR)
                </label>
              </div>
              <input
                value={testReleaseToken}
                onChange={(e) => setTestReleaseToken(e.target.value)}
                className="mt-2 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                placeholder={
                  testReleaseMode === 'real'
                    ? 'QR token real do ingresso'
                    : 'Opcional no modo tecnico'
                }
                disabled={testReleaseMode === 'technical'}
              />
              <button
                type="button"
                onClick={runTestRelease}
                disabled={busyAction !== null}
                className="mt-2 rounded-lg bg-emerald-600 px-3 py-2 text-sm font-semibold text-white disabled:opacity-60"
              >
                {busyAction === 'release' ? 'Enviando...' : 'Testar liberação'}
              </button>
              {testReleaseResult && <p className="mt-2 text-sm text-slate-700">{testReleaseResult}</p>}
              {testReleaseDebug && (
                <details className="mt-2 rounded-lg border border-slate-200 bg-slate-50 p-2">
                  <summary className="cursor-pointer text-xs font-semibold text-slate-700">
                    Detalhes tecnicos
                  </summary>
                  <pre className="mt-2 overflow-auto text-xs text-slate-700">{testReleaseDebug}</pre>
                </details>
              )}
            </div>
          </div>
          {catracaStatus && (
            <div className="mt-3 rounded-lg border border-cyan-200 bg-cyan-50 p-3 text-xs text-cyan-900">
              <p><strong>Configuração ativa:</strong> modo `{catracaStatus.mode}` | host `{catracaStatus.host}` | porta `{catracaStatus.port}`</p>
              <p><strong>Bloquear em falha:</strong> {catracaStatus.blockOnFailure ? 'Sim' : 'Não'}</p>
            </div>
          )}
        </section>
      )}

      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <h2 className="text-base font-semibold text-slate-900">Eventos Recentes</h2>
        {loading && <p className="mt-2 text-sm text-slate-500">Carregando...</p>}
        {error && <p className="mt-2 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
        {!loading && !error && events.length === 0 && (
          <p className="mt-2 text-sm text-slate-500">Sem eventos recebidos no monitor.</p>
        )}
        {!loading && !error && events.length > 0 && (
          <div className="mt-3 max-h-[460px] space-y-2 overflow-auto pr-1">
            {events.map((event) => (
              <div
                key={event.id}
                className={`rounded-lg border px-3 py-2 text-xs ${
                  event.success ? 'border-emerald-200 bg-emerald-50' : 'border-rose-200 bg-rose-50'
                }`}
              >
                <div className="flex items-center justify-between">
                  <strong className={event.success ? 'text-emerald-700' : 'text-rose-700'}>
                    {event.success ? 'OK' : 'ERRO'}
                  </strong>
                  <span className="text-slate-500">{new Date(event.receivedAt).toLocaleString('pt-BR')}</span>
                </div>
                <p className="mt-1 break-all"><strong>Token:</strong> {event.token || '-'}</p>
                <p className="break-all"><strong>Raw:</strong> {event.raw}</p>
                <p><strong>Origem:</strong> {event.remoteAddress || '-'}:{event.remotePort || '-'}</p>
                <p><strong>Resultado:</strong> {event.message}</p>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
        <p className="font-semibold">Operação recomendada</p>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <li>No Sirius Config, mantenha conectado e com “Receber dados da 4Access” desmarcado.</li>
          <li>Garanta que a placa esteja apontando para o servidor AquaTicket na porta correta (ex.: 20041).</li>
          <li>Use este painel para validar chegada de evento e resposta de liberação em tempo real.</li>
        </ul>
      </section>
    </div>
  );
}


