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

interface TcpTargetOverride {
  host?: string;
  port?: number;
}

interface TcpActionOptions {
  resolveOnWrite?: boolean;
  forceResolveOnWrite?: boolean;
  successMessage?: string;
}

type CatracaMode = 'disabled' | 'mock' | 'real';
type CatracaProtocol = 'text' | 'binary4access';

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

const normalizeHex = (value: string | undefined): string => String(value || '').replace(/[^0-9a-fA-F]/g, '');

const parseHexBuffer = (value: string | undefined): Buffer | null => {
  const clean = normalizeHex(value);
  if (!clean) return null;
  if (clean.length % 2 !== 0) return null;
  try {
    return Buffer.from(clean, 'hex');
  } catch {
    return null;
  }
};

const parseProtocolEnv = (value: string | undefined): CatracaProtocol => {
  const normalized = String(value || '').trim().toLowerCase();
  if (normalized === 'binary4access' || normalized === 'binary' || normalized === '4access-binary') {
    return 'binary4access';
  }
  return 'text';
};

export class CatracaService {
  private readonly enabled: boolean;
  private readonly mode: CatracaMode;
  private readonly protocol: CatracaProtocol;
  private readonly host: string;
  private readonly port: number;
  private readonly timeoutMs: number;
  private readonly connectTimeoutMs: number;
  private readonly appendNewline: boolean;
  private readonly expectedResponseContains: string;
  private readonly releasePayloadTemplate: string;
  private readonly pingPayload: string;
  private readonly binaryReleaseFrame: Buffer | null;
  private readonly binaryPingFrame: Buffer | null;

  constructor() {
    this.enabled = parseBooleanEnv(process.env.CATRACA_ENABLED, false);
    const rawMode = (process.env.CATRACA_MODE || (this.enabled ? 'mock' : 'disabled')).trim().toLowerCase();
    this.mode = rawMode === 'real' ? 'real' : rawMode === 'mock' ? 'mock' : 'disabled';
    this.protocol = parseProtocolEnv(process.env.CATRACA_PROTOCOL);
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
    this.binaryReleaseFrame = parseHexBuffer(process.env.CATRACA_BINARY_RELEASE_HEX || '020000010000090004030003');
    this.binaryPingFrame = parseHexBuffer(process.env.CATRACA_BINARY_PING_HEX);
  }

  getStatus() {
    return {
      enabled: this.enabled,
      mode: this.mode,
      protocol: this.protocol,
      host: this.host,
      port: this.port,
      timeoutMs: this.timeoutMs,
      connectTimeoutMs: this.connectTimeoutMs,
      appendNewline: this.appendNewline,
      expectedResponseContains: this.expectedResponseContains || null,
      binaryReleaseHex: this.binaryReleaseFrame ? this.binaryReleaseFrame.toString('hex') : null,
      binaryPingHex: this.binaryPingFrame ? this.binaryPingFrame.toString('hex') : null,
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
    if (this.protocol === 'binary4access' && this.binaryPingFrame) {
      return this.performTcpAction(this.binaryPingFrame, this.binaryPingFrame.toString('hex'));
    }
    return this.performTcpAction(this.pingPayload, this.pingPayload);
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

    if (this.protocol === 'binary4access' && this.binaryReleaseFrame) {
      return this.performTcpAction(this.binaryReleaseFrame, this.binaryReleaseFrame.toString('hex'), undefined, {
        resolveOnWrite: true,
        forceResolveOnWrite: true,
        successMessage: 'Comando de liberacao enviado para catraca.',
      });
    }
    return this.performTcpAction(payload, payload, undefined, {
      resolveOnWrite: true,
      forceResolveOnWrite: true,
      successMessage: 'Comando de liberacao enviado para catraca.',
    });
  }

  async sendRawHex(hexPayload: string, target?: TcpTargetOverride): Promise<CatracaActionResult> {
    const clean = normalizeHex(hexPayload);
    if (!clean || clean.length % 2 !== 0) {
      return {
        enabled: this.enabled,
        mode: this.mode,
        success: false,
        message: 'HEX invalido. Informe um payload hexadecimal com numero par de caracteres.',
      };
    }
    const payload = Buffer.from(clean, 'hex');
    return this.performTcpAction(payload, clean, target);
  }

  private async performTcpAction(
    payload: string | Buffer,
    payloadLabel: string,
    target?: TcpTargetOverride,
    options?: TcpActionOptions
  ): Promise<CatracaActionResult> {
    const started = Date.now();
    const targetHost = (target?.host || this.host || '').trim();
    const targetPort = Number.isFinite(Number(target?.port)) && Number(target?.port) > 0 ? Number(target?.port) : this.port;

    return new Promise<CatracaActionResult>((resolve) => {
      const socket = new net.Socket();
      const chunks: Buffer[] = [];
      let settled = false;
      const payloadBuffer = Buffer.isBuffer(payload) ? payload : Buffer.from(payload, 'utf8');
      const hasPayload = payloadBuffer.length > 0;
      const connectTimer = setTimeout(() => {
        finalize({
          enabled: true,
          mode: 'real',
          success: false,
          message: `Timeout de conexao com catraca (${this.connectTimeoutMs}ms).`,
          sentPayload: hasPayload ? payloadLabel : undefined,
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
        clearTimeout(connectTimer);
        if (!hasPayload) {
          finalize({
            enabled: true,
            mode: 'real',
            success: true,
            message: 'Conexao TCP com catraca estabelecida.',
            latencyMs: Date.now() - started,
          });
          return;
        }
        const resolveOnWrite = Boolean(options?.resolveOnWrite) && (Boolean(options?.forceResolveOnWrite) || !this.expectedResponseContains);
        const onWriteDone = () => {
          if (!resolveOnWrite) return;
          const responseBuffer = Buffer.concat(chunks);
          const responseHex = responseBuffer.length ? responseBuffer.toString('hex') : '';
          const responseText = responseBuffer.length ? responseBuffer.toString('utf8').trim() : '';
          const response = responseHex || responseText || null;
          finalize({
            enabled: true,
            mode: 'real',
            success: true,
            message: options?.successMessage || 'Comando enviado para catraca.',
            sentPayload: payloadLabel,
            response,
            latencyMs: Date.now() - started,
          });
        };
        let writeDone = false;
        const markWriteDone = () => {
          if (writeDone) return;
          writeDone = true;
          onWriteDone();
        };
        if (Buffer.isBuffer(payload)) {
          socket.write(payloadBuffer, markWriteDone);
          if (resolveOnWrite) setImmediate(markWriteDone);
          return;
        }
        const dataToSend = this.appendNewline ? `${payload}\n` : payload;
        socket.write(dataToSend, 'utf8', markWriteDone);
        if (resolveOnWrite) setImmediate(markWriteDone);
      });

      socket.on('data', (chunk) => {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
      });

      socket.on('timeout', () => {
        const responseBuffer = Buffer.concat(chunks);
        const responseHex = responseBuffer.length ? responseBuffer.toString('hex') : '';
        const responseText = responseBuffer.length ? responseBuffer.toString('utf8').trim() : '';
        const response = responseHex || responseText || null;
        if (this.expectedResponseContains) {
          const ok = responseText.toLowerCase().includes(this.expectedResponseContains.toLowerCase());
          finalize({
            enabled: true,
            mode: 'real',
            success: ok,
            message: ok
              ? 'Comando enviado e resposta esperada recebida.'
              : 'Timeout sem resposta esperada da catraca.',
            sentPayload: hasPayload ? payloadLabel : undefined,
            response,
            latencyMs: Date.now() - started,
          });
          return;
        }
        finalize({
          enabled: true,
          mode: 'real',
          success: true,
          message: hasPayload ? 'Comando enviado para catraca (timeout de leitura).' : 'Conexao testada.',
          sentPayload: hasPayload ? payloadLabel : undefined,
          response,
          latencyMs: Date.now() - started,
        });
      });

      socket.on('error', (error) => {
        finalize({
          enabled: true,
          mode: 'real',
          success: false,
          message: `Falha de comunicacao com catraca: ${error.message}`,
          sentPayload: hasPayload ? payloadLabel : undefined,
          latencyMs: Date.now() - started,
          error: error.message,
        });
      });

      socket.on('close', () => {
        if (!settled) {
          const responseBuffer = Buffer.concat(chunks);
          const responseHex = responseBuffer.length ? responseBuffer.toString('hex') : '';
          const responseText = responseBuffer.length ? responseBuffer.toString('utf8').trim() : '';
          const response = responseHex || responseText || null;
          finalize({
            enabled: true,
            mode: 'real',
            success: true,
            message: hasPayload ? 'Comando enviado para catraca.' : 'Conexao encerrada.',
            sentPayload: hasPayload ? payloadLabel : undefined,
            response,
            latencyMs: Date.now() - started,
          });
        }
      });

      socket.connect({ host: targetHost, port: targetPort });
    });
  }
}

export const catracaService = new CatracaService();
