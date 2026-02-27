import net from 'net';

export interface CatracaReleaseContext {
  ticketInstanceId: string;
  qrCodeToken: string;
  ticketName?: string | null;
  orderId?: string | null;
  remainingUses?: number;
}

export interface CatracaActionResult {
  enabled: boolean;
  mode: 'disabled' | 'mock' | 'real';
  success: boolean;
  message: string;
  sentPayload?: string;
  response?: string | null;
  latencyMs?: number;
  error?: string;
}

type CatracaMode = 'disabled' | 'mock' | 'real';

const parseBooleanEnv = (value: string | undefined, fallback: boolean): boolean => {
  if (!value) return fallback;
  const normalized = value.trim().toLowerCase();
  if (['1', 'true', 'yes', 'on'].includes(normalized)) return true;
  if (['0', 'false', 'no', 'off'].includes(normalized)) return false;
  return fallback;
};

const parseNumberEnv = (value: string | undefined, fallback: number): number => {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
};

const replaceTemplate = (template: string, ctx: Record<string, string>): string => {
  let result = template;
  for (const [key, value] of Object.entries(ctx)) {
    result = result.replace(new RegExp(`\\{\\{\\s*${key}\\s*\\}\\}`, 'g'), value);
  }
  return result;
};

export class CatracaService {
  private readonly enabled: boolean;
  private readonly mode: CatracaMode;
  private readonly host: string;
  private readonly port: number;
  private readonly timeoutMs: number;
  private readonly connectTimeoutMs: number;
  private readonly appendNewline: boolean;
  private readonly expectedResponseContains: string;
  private readonly releasePayloadTemplate: string;
  private readonly pingPayload: string;

  constructor() {
    this.enabled = parseBooleanEnv(process.env.CATRACA_ENABLED, false);
    const rawMode = (process.env.CATRACA_MODE || (this.enabled ? 'mock' : 'disabled')).trim().toLowerCase();
    this.mode = rawMode === 'real' ? 'real' : rawMode === 'mock' ? 'mock' : 'disabled';
    this.host = (process.env.CATRACA_IP || '').trim();
    this.port = parseNumberEnv(process.env.CATRACA_PORT, 9600);
    this.timeoutMs = parseNumberEnv(process.env.CATRACA_TIMEOUT_MS, 1500);
    this.connectTimeoutMs = parseNumberEnv(process.env.CATRACA_CONNECT_TIMEOUT_MS, 1200);
    this.appendNewline = parseBooleanEnv(process.env.CATRACA_APPEND_NEWLINE, true);
    this.expectedResponseContains = (process.env.CATRACA_EXPECT_RESPONSE_CONTAINS || '').trim();
    this.releasePayloadTemplate = (
      process.env.CATRACA_RELEASE_PAYLOAD_TEMPLATE || 'LIBERAR|{{ticketInstanceId}}|{{qrCodeToken}}'
    ).trim();
    this.pingPayload = (process.env.CATRACA_PING_PAYLOAD || '').trim();
  }

  getStatus() {
    return {
      enabled: this.enabled,
      mode: this.mode,
      host: this.host,
      port: this.port,
      timeoutMs: this.timeoutMs,
      connectTimeoutMs: this.connectTimeoutMs,
      appendNewline: this.appendNewline,
      expectedResponseContains: this.expectedResponseContains || null,
    };
  }

  shouldBlockOnFailure(): boolean {
    return parseBooleanEnv(process.env.CATRACA_BLOCK_ON_FAIL, false);
  }

  async testConnection(): Promise<CatracaActionResult> {
    if (!this.enabled || this.mode === 'disabled') {
      return {
        enabled: this.enabled,
        mode: this.mode,
        success: true,
        message: 'Catraca desabilitada (modo teste sem integracao ativa).',
      };
    }
    if (this.mode === 'mock') {
      return {
        enabled: true,
        mode: 'mock',
        success: true,
        message: 'Catraca mock conectada.',
      };
    }
    if (!this.host) {
      return {
        enabled: true,
        mode: 'real',
        success: false,
        message: 'CATRACA_IP nao configurado.',
      };
    }
    return this.performTcpAction(this.pingPayload);
  }

  async releaseAccess(context: CatracaReleaseContext): Promise<CatracaActionResult> {
    if (!this.enabled || this.mode === 'disabled') {
      return {
        enabled: this.enabled,
        mode: this.mode,
        success: true,
        message: 'Catraca desabilitada: liberacao ignorada.',
      };
    }

    if (this.mode === 'mock') {
      return {
        enabled: true,
        mode: 'mock',
        success: true,
        message: `Catraca mock liberada para ticket ${context.ticketInstanceId}.`,
      };
    }

    if (!this.host) {
      return {
        enabled: true,
        mode: 'real',
        success: false,
        message: 'CATRACA_IP nao configurado.',
      };
    }

    const payload = replaceTemplate(this.releasePayloadTemplate, {
      ticketInstanceId: context.ticketInstanceId,
      qrCodeToken: context.qrCodeToken,
      ticketName: context.ticketName || '',
      orderId: context.orderId || '',
      remainingUses: String(context.remainingUses ?? ''),
    });

    return this.performTcpAction(payload);
  }

  private async performTcpAction(payload: string): Promise<CatracaActionResult> {
    const started = Date.now();
    return new Promise<CatracaActionResult>((resolve) => {
      const socket = new net.Socket();
      const chunks: string[] = [];
      let settled = false;
      const connectTimer = setTimeout(() => {
        finalize({
          enabled: true,
          mode: 'real',
          success: false,
          message: `Timeout de conexao com catraca (${this.connectTimeoutMs}ms).`,
          sentPayload: payload || undefined,
          latencyMs: Date.now() - started,
        });
      }, this.connectTimeoutMs);

      const finalize = (result: CatracaActionResult) => {
        if (settled) return;
        settled = true;
        clearTimeout(connectTimer);
        try {
          socket.destroy();
        } catch {}
        resolve(result);
      };

      socket.setTimeout(this.timeoutMs);

      socket.on('connect', () => {
        if (!payload) {
          finalize({
            enabled: true,
            mode: 'real',
            success: true,
            message: 'Conexao TCP com catraca estabelecida.',
            latencyMs: Date.now() - started,
          });
          return;
        }
        const dataToSend = this.appendNewline ? `${payload}\n` : payload;
        socket.write(dataToSend, 'utf8');
      });

      socket.on('data', (chunk) => {
        chunks.push(Buffer.isBuffer(chunk) ? chunk.toString('utf8') : String(chunk));
      });

      socket.on('timeout', () => {
        const responseText = chunks.join('').trim();
        if (this.expectedResponseContains) {
          const ok = responseText.toLowerCase().includes(this.expectedResponseContains.toLowerCase());
          finalize({
            enabled: true,
            mode: 'real',
            success: ok,
            message: ok
              ? 'Comando enviado e resposta esperada recebida.'
              : 'Timeout sem resposta esperada da catraca.',
            sentPayload: payload || undefined,
            response: responseText || null,
            latencyMs: Date.now() - started,
          });
          return;
        }
        finalize({
          enabled: true,
          mode: 'real',
          success: true,
          message: payload ? 'Comando enviado para catraca (timeout de leitura).' : 'Conexao testada.',
          sentPayload: payload || undefined,
          response: responseText || null,
          latencyMs: Date.now() - started,
        });
      });

      socket.on('error', (error) => {
        finalize({
          enabled: true,
          mode: 'real',
          success: false,
          message: `Falha de comunicacao com catraca: ${error.message}`,
          sentPayload: payload || undefined,
          latencyMs: Date.now() - started,
          error: error.message,
        });
      });

      socket.on('close', () => {
        if (!settled) {
          const responseText = chunks.join('').trim();
          finalize({
            enabled: true,
            mode: 'real',
            success: true,
            message: payload ? 'Comando enviado para catraca.' : 'Conexao encerrada.',
            sentPayload: payload || undefined,
            response: responseText || null,
            latencyMs: Date.now() - started,
          });
        }
      });

      socket.connect({ host: this.host, port: this.port });
    });
  }
}

export const catracaService = new CatracaService();
