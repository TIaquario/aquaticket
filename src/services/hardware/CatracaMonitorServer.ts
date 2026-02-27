import net, { Socket } from 'net';

interface MonitorInboundEvent {
  raw: string;
  token: string | null;
  remoteAddress: string | undefined;
  remotePort: number | undefined;
}

type MonitorHandler = (event: MonitorInboundEvent) => Promise<{ ok: boolean; message?: string }>;

export interface CatracaMonitorEvent {
  id: string;
  receivedAt: string;
  raw: string;
  token: string | null;
  remoteAddress: string | null;
  remotePort: number | null;
  success: boolean;
  message: string;
}

const toBool = (value: string | undefined, fallback: boolean): boolean => {
  if (!value) return fallback;
  return ['1', 'true', 'yes', 'on'].includes(value.trim().toLowerCase());
};

const toNum = (value: string | undefined, fallback: number): number => {
  const parsed = Number(String(value || '').trim());
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
};

export class CatracaMonitorServer {
  private readonly enabled = toBool(process.env.CATRACA_MONITOR_ENABLED, false);
  private readonly host = (process.env.CATRACA_MONITOR_HOST || '0.0.0.0').trim();
  private readonly port = toNum(process.env.CATRACA_MONITOR_PORT, 21041);
  private readonly responseOk = (process.env.CATRACA_MONITOR_RESPONSE_OK || 'OK').trim();
  private readonly responseErr = (process.env.CATRACA_MONITOR_RESPONSE_ERR || 'ERR').trim();
  private readonly appendNewline = toBool(process.env.CATRACA_MONITOR_APPEND_NEWLINE, true);
  private readonly debug = toBool(process.env.CATRACA_MONITOR_DEBUG, true);

  private server: net.Server | null = null;
  private started = false;
  private readonly maxEvents = toNum(process.env.CATRACA_MONITOR_MAX_EVENTS, 300);
  private readonly events: CatracaMonitorEvent[] = [];

  getStatus() {
    return {
      enabled: this.enabled,
      host: this.host,
      port: this.port,
      started: this.started,
    };
  }

  getRecentEvents(limit = 100): CatracaMonitorEvent[] {
    const safeLimit = Math.max(1, Math.min(limit, this.maxEvents));
    return this.events.slice(-safeLimit).reverse();
  }

  private pushEvent(event: CatracaMonitorEvent) {
    this.events.push(event);
    while (this.events.length > this.maxEvents) this.events.shift();
  }

  private normalizeToken(raw: string): string | null {
    const input = String(raw || '').trim();
    if (!input) return null;

    const quoteMatches = input.match(/'([^']+)'/g) || [];
    for (const m of quoteMatches) {
      const clean = m.replace(/^'|'$/g, '').trim();
      if (clean) return clean;
    }

    const jwtMatch = input.match(/([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)/);
    if (jwtMatch?.[1]) return jwtMatch[1];

    const numeric = input.match(/\d{6,20}/)?.[0];
    if (numeric) return numeric;

    const compact = input.replace(/\s+/g, '');
    return compact || null;
  }

  private writeResponse(socket: Socket, ok: boolean, message?: string) {
    const payload = ok
      ? `${this.responseOk}${message ? `|${message}` : ''}`
      : `${this.responseErr}${message ? `|${message}` : ''}`;
    socket.write(this.appendNewline ? `${payload}\n` : payload);
  }

  async start(handler: MonitorHandler, logger: { info: Function; warn: Function; error: Function }) {
    if (!this.enabled || this.started) return;

    this.server = net.createServer((socket) => {
      let buffer = '';

      socket.on('data', async (chunk) => {
        buffer += chunk.toString('utf8');
        const frames = buffer.split(/\r?\n/);
        buffer = frames.pop() || '';

        for (const frame of frames) {
          const raw = frame.trim();
          if (!raw) continue;

          const token = this.normalizeToken(raw);
          if (this.debug) {
            logger.info(
              { raw, token, remoteAddress: socket.remoteAddress, remotePort: socket.remotePort },
              '[CatracaMonitor] Evento recebido'
            );
          }

          if (!token) {
            const message = 'TOKEN_INVALIDO';
            this.pushEvent({
              id: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
              receivedAt: new Date().toISOString(),
              raw,
              token: null,
              remoteAddress: socket.remoteAddress || null,
              remotePort: socket.remotePort || null,
              success: false,
              message,
            });
            this.writeResponse(socket, false, message);
            continue;
          }

          try {
            const result = await handler({
              raw,
              token,
              remoteAddress: socket.remoteAddress,
              remotePort: socket.remotePort,
            });
            this.pushEvent({
              id: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
              receivedAt: new Date().toISOString(),
              raw,
              token,
              remoteAddress: socket.remoteAddress || null,
              remotePort: socket.remotePort || null,
              success: result.ok,
              message: result.message || (result.ok ? 'OK' : 'ERRO'),
            });
            this.writeResponse(socket, result.ok, result.message);
          } catch (error) {
            logger.error({ err: error }, '[CatracaMonitor] Falha ao tratar evento');
            const message = 'FALHA_PROCESSAMENTO';
            this.pushEvent({
              id: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
              receivedAt: new Date().toISOString(),
              raw,
              token,
              remoteAddress: socket.remoteAddress || null,
              remotePort: socket.remotePort || null,
              success: false,
              message,
            });
            this.writeResponse(socket, false, message);
          }
        }
      });

      socket.on('error', (error) => {
        logger.warn({ err: error }, '[CatracaMonitor] Erro no socket cliente');
      });
    });

    await new Promise<void>((resolve, reject) => {
      this.server!.once('error', reject);
      this.server!.listen(this.port, this.host, () => resolve());
    });

    this.started = true;
    logger.info({ host: this.host, port: this.port }, '[CatracaMonitor] Servidor TCP iniciado');
  }
}

export const catracaMonitorServer = new CatracaMonitorServer();
