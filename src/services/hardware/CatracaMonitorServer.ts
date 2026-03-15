import net, { Socket } from 'net';

interface MonitorInboundEvent {
  raw: string;
  token: string | null;
  remoteAddress: string | undefined;
  remotePort: number | undefined;
}

interface ParsedFrameMeta {
  sourceId?: number;
  command?: string;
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

const toByte = (value: string | undefined, fallback: number): number => {
  const parsed = Number(String(value || '').trim());
  if (!Number.isFinite(parsed)) return fallback;
  const bounded = Math.max(0, Math.min(255, Math.floor(parsed)));
  return bounded;
};

const toProtocol = (value: string | undefined): 'line' | '4access' => {
  const normalized = String(value || '').trim().toLowerCase();
  if (normalized === '4access' || normalized === 'frame' || normalized === 'framed') return '4access';
  return 'line';
};

const toMonitorMode = (value: string | undefined): 'passive' | 'active' | 'hybrid' => {
  const normalized = String(value || '').trim().toLowerCase();
  if (normalized === 'active') return 'active';
  if (normalized === 'hybrid') return 'hybrid';
  return 'passive';
};

const toReplyChannel = (value: string | undefined): 'passive' | 'active' | 'auto' => {
  const normalized = String(value || '').trim().toLowerCase();
  if (normalized === 'passive') return 'passive';
  if (normalized === 'active') return 'active';
  return 'auto';
};

const toOpenSubDestMode = (value: string | undefined): 'all' | 'round_robin' => {
  const normalized = String(value || '').trim().toLowerCase();
  if (normalized === 'round_robin' || normalized === 'round-robin' || normalized === 'rr') return 'round_robin';
  return 'all';
};

const toOpenFrameMode = (value: string | undefined): 'le_sum' | 'be_xor' | 'both' => {
  const normalized = String(value || '').trim().toLowerCase();
  if (normalized === 'be_xor' || normalized === 'be-xor' || normalized === 'bexor') return 'be_xor';
  if (normalized === 'both') return 'both';
  return 'le_sum';
};

const normalizeHex = (value: string | undefined): string => String(value || '').replace(/[^0-9a-fA-F]/g, '');

const parseHexBuffer = (value: string | undefined): Buffer | null => {
  const clean = normalizeHex(value);
  if (!clean || clean.length % 2 !== 0) return null;
  try {
    return Buffer.from(clean, 'hex');
  } catch {
    return null;
  }
};

const parseHexBufferList = (value: string | undefined): Buffer[] => {
  if (!value) return [];
  return value
    .split(/[,\r\n;]+/)
    .map((item) => item.trim())
    .filter(Boolean)
    .map((item) => parseHexBuffer(item))
    .filter((buf): buf is Buffer => Boolean(buf));
};

type MonitorProfileDefaults = {
  openCommands?: string;
  openSourceId?: number;
  openSubDest?: number;
  openSubDests?: string;
  openSubDestMode?: 'all' | 'round_robin';
  openFrameMode?: 'le_sum' | 'be_xor' | 'both';
  openPayloadEnabled?: boolean;
  openPayloadAll?: boolean;
  openPayloadMode?: number;
  openPayloadTime?: number;
  ignoredCommands?: string;
};

const normalizeMonitorProfile = (value: string | undefined): '' | 'alianza_pne' => {
  const normalized = String(value || '').trim().toLowerCase();
  if (!normalized) return '';
  if (['alianza_pne', 'alianza', 'model_08', 'modelo_08', '08'].includes(normalized)) return 'alianza_pne';
  return '';
};

const resolveMonitorProfileDefaults = (profile: '' | 'alianza_pne'): MonitorProfileDefaults => {
  if (profile === 'alianza_pne') {
    return {
      openCommands: '1301',
      openSourceId: 0,
      openSubDest: 0,
      openSubDests: '0',
      openSubDestMode: 'all',
      openFrameMode: 'le_sum',
      openPayloadEnabled: false,
      openPayloadAll: false,
      openPayloadMode: 0,
      openPayloadTime: 5,
      ignoredCommands: '0F01,0105,0101,0002,0003,1301,1401,0801,0803,0104',
    };
  }
  return {};
};

export class CatracaMonitorServer {
  private readonly monitorProfile = normalizeMonitorProfile(process.env.CATRACA_MONITOR_PROFILE);
  private readonly monitorProfileDefaults = resolveMonitorProfileDefaults(this.monitorProfile);
  private readonly enabled = toBool(process.env.CATRACA_MONITOR_ENABLED, false);
  private readonly host = (process.env.CATRACA_MONITOR_HOST || '0.0.0.0').trim();
  private readonly port = toNum(process.env.CATRACA_MONITOR_PORT, 21041);
  private readonly fallbackPort = toNum(process.env.CATRACA_MONITOR_FALLBACK_PORT, 0);
  private readonly protocol = toProtocol(process.env.CATRACA_MONITOR_PROTOCOL);
  private readonly responseOk = (process.env.CATRACA_MONITOR_RESPONSE_OK || 'OK').trim();
  private readonly responseErr = (process.env.CATRACA_MONITOR_RESPONSE_ERR || 'ERR').trim();
  private readonly appendNewline = toBool(process.env.CATRACA_MONITOR_APPEND_NEWLINE, true);
  private readonly debug = toBool(process.env.CATRACA_MONITOR_DEBUG, true);
  private readonly debugRawFrames = toBool(process.env.CATRACA_MONITOR_DEBUG_RAW_FRAMES, true);
  private readonly captureTxFrames = toBool(process.env.CATRACA_MONITOR_CAPTURE_TX, true);
  private readonly acceptHexToken = toBool(process.env.CATRACA_MONITOR_ACCEPT_HEX_TOKEN, false);
  private readonly sendReonOnConnect = toBool(process.env.CATRACA_MONITOR_SEND_REON, true);
  private readonly terminalId = (process.env.CATRACA_MONITOR_TERMINAL_ID || '01').trim();
  private readonly releaseDirection = (process.env.CATRACA_MONITOR_RELEASE_DIRECTION || '1').trim();
  private readonly binaryAck = toBool(process.env.CATRACA_MONITOR_BINARY_ACK, true);
  private readonly sendRemsOnDenyWithBinaryAck = toBool(process.env.CATRACA_MONITOR_SEND_REMS_ON_DENY, true);
  private readonly sendOpenOnSuccess = toBool(process.env.CATRACA_MONITOR_SEND_OPEN_ON_SUCCESS, true);
  private readonly openPayloadEnabled = toBool(
    process.env.CATRACA_MONITOR_OPEN_PAYLOAD_ENABLED,
    this.monitorProfileDefaults.openPayloadEnabled ?? false
  );
  private readonly openPayloadAll = toBool(
    process.env.CATRACA_MONITOR_OPEN_PAYLOAD_ALL,
    this.monitorProfileDefaults.openPayloadAll ?? false
  );
  private readonly openCommands = String(
    process.env.CATRACA_MONITOR_OPEN_COMMANDS ||
      process.env.CATRACA_MONITOR_OPEN_COMMAND ||
      this.monitorProfileDefaults.openCommands ||
      '1301'
  )
    .split(',')
    .map((item) => item.trim().toUpperCase())
    .filter((item) => /^[0-9A-F]{4}$/.test(item));
  private readonly openCommandSourceId = toNum(
    process.env.CATRACA_MONITOR_OPEN_SOURCE_ID,
    this.monitorProfileDefaults.openSourceId ?? 0
  );
  private readonly openCommandSubDest = toNum(
    process.env.CATRACA_MONITOR_OPEN_SUB_DEST,
    this.monitorProfileDefaults.openSubDest ?? 8
  );
  private readonly openPayloadMode = toByte(
    process.env.CATRACA_MONITOR_OPEN_PAYLOAD_MODE,
    this.monitorProfileDefaults.openPayloadMode ?? 0
  );
  private readonly openPayloadTime = toByte(
    process.env.CATRACA_MONITOR_OPEN_PAYLOAD_TIME,
    this.monitorProfileDefaults.openPayloadTime ?? 5
  );
  private readonly openCommandSubDests = Array.from(
    new Set(
      String(
        process.env.CATRACA_MONITOR_OPEN_SUB_DESTS ||
          this.monitorProfileDefaults.openSubDests ||
          this.openCommandSubDest
      )
        .split(',')
        .map((item) => Number(String(item || '').trim()))
        .filter((item) => Number.isFinite(item) && item >= 0 && item <= 255)
    )
  );
  private readonly openSubDestMode = toOpenSubDestMode(
    process.env.CATRACA_MONITOR_OPEN_SUB_DEST_MODE || this.monitorProfileDefaults.openSubDestMode
  );
  private readonly openFrameMode = toOpenFrameMode(
    process.env.CATRACA_MONITOR_OPEN_FRAME_MODE || this.monitorProfileDefaults.openFrameMode
  );
  private readonly rawReleaseFrames = parseHexBufferList(process.env.CATRACA_MONITOR_RAW_RELEASE_HEX);
  private readonly rawReleaseOnly = toBool(process.env.CATRACA_MONITOR_RAW_RELEASE_ONLY, true);
  private readonly mode = toMonitorMode(process.env.CATRACA_MONITOR_MODE);
  private readonly replyChannel = toReplyChannel(process.env.CATRACA_MONITOR_REPLY_CHANNEL);
  private readonly ignoredCommands = new Set(
    String(
      process.env.CATRACA_MONITOR_IGNORED_COMMANDS ||
        this.monitorProfileDefaults.ignoredCommands ||
        '0F01'
    )
      .split(',')
      .map((item) => item.trim().toUpperCase())
      .filter(Boolean)
  );
  private readonly activeHost = (process.env.CATRACA_MONITOR_ACTIVE_HOST || process.env.CATRACA_IP || '').trim();
  private readonly activePort = toNum(process.env.CATRACA_MONITOR_ACTIVE_PORT || process.env.CATRACA_PORT, 9760);
  private readonly activeReconnectMs = toNum(process.env.CATRACA_MONITOR_ACTIVE_RECONNECT_MS, 1500);
  private readonly activeConnectTimeoutMs = toNum(process.env.CATRACA_MONITOR_ACTIVE_CONNECT_TIMEOUT_MS, 1200);

  private readonly passivePorts = Array.from(
    new Set([this.port, ...(this.fallbackPort > 0 ? [this.fallbackPort] : [])])
  );
  private server: net.Server | null = null;
  private servers: net.Server[] = [];
  private started = false;
  private activeSocket: Socket | null = null;
  private activeReconnectTimer: NodeJS.Timeout | null = null;
  private activeConnecting = false;
  private activeConnected = false;
  private readonly maxEvents = toNum(process.env.CATRACA_MONITOR_MAX_EVENTS, 300);
  private readonly events: CatracaMonitorEvent[] = [];
  private openRoundRobinIdx = 0;

  getStatus() {
    return {
      enabled: this.enabled,
      mode: this.mode,
      host: this.host,
      port: this.port,
      passivePorts: this.passivePorts,
      protocol: this.protocol,
      started: this.started,
      active: {
        host: this.activeHost || null,
        port: this.activePort,
        connected: this.activeConnected,
        connecting: this.activeConnecting,
      },
      open: {
        profile: this.monitorProfile || 'custom',
        commands: this.openCommands,
        subDests: this.openCommandSubDests,
        sourceId: this.openCommandSourceId,
        frameMode: this.openFrameMode,
        subDestMode: this.openSubDestMode,
        rawRelease: {
          enabled: this.rawReleaseFrames.length > 0,
          only: this.rawReleaseOnly,
          frames: this.rawReleaseFrames.map((frame) => frame.toString('hex').toUpperCase()),
        },
      },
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

  private pushRawFrameEvent(rawHex: string, socket: Socket, label: string) {
    if (!this.debugRawFrames) return;
    this.pushEvent({
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      receivedAt: new Date().toISOString(),
      raw: `HEX:${rawHex}`,
      token: null,
      remoteAddress: socket.remoteAddress || null,
      remotePort: socket.remotePort || null,
      success: true,
      message: label,
    });
  }

  private pushConnectionEvent(socket: Socket | null, message: string, raw = 'SYS') {
    this.pushEvent({
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      receivedAt: new Date().toISOString(),
      raw,
      token: null,
      remoteAddress: socket?.remoteAddress || null,
      remotePort: socket?.remotePort || null,
      success: true,
      message,
    });
  }

  private pushTxFrameEvent(socket: Socket, raw: string, message: string) {
    if (!this.captureTxFrames) return;
    this.pushEvent({
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      receivedAt: new Date().toISOString(),
      raw,
      token: null,
      remoteAddress: socket.remoteAddress || null,
      remotePort: socket.remotePort || null,
      success: true,
      message,
    });
  }

  private selectReplySocket(inboundSocket: Socket): Socket {
    const active = this.activeSocket;
    if (this.replyChannel === 'passive') return inboundSocket;
    if (this.replyChannel === 'active') {
      if (active && this.activeConnected && !active.destroyed && active.writable) return active;
      return inboundSocket;
    }
    if (this.mode === 'hybrid' || this.mode === 'active') {
      if (active && this.activeConnected && !active.destroyed && active.writable) return active;
    }
    return inboundSocket;
  }

  private normalizeToken(raw: string): string | null {
    const input = String(raw || '').trim();
    if (!input) return null;

    if (/^HEX:/i.test(input)) {
      if (!this.acceptHexToken) return null;
      const hexPayload = input.replace(/^HEX:/i, '').trim();
      return hexPayload || null;
    }

    if (input.includes('+')) {
      const parts = input
        .split('+')
        .map((part) => part.trim())
        .filter(Boolean)
        .reverse();
      for (const part of parts) {
        const maybeJwt = part.match(/([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)/)?.[1];
        if (maybeJwt) return maybeJwt;
        if (/^[A-Za-z0-9_-]{6,}$/.test(part)) return part;
      }
    }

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
    // Evita tratar ruído de frame (ex.: "Q") como token de check-in.
    if (!compact) return null;
    if (/^\d{6,20}$/.test(compact)) return compact;
    if (/^[A-Za-z0-9_-]{6,}$/.test(compact)) return compact;
    return null;
  }

  private build4AccessPayload(command: string, data?: string): string {
    const safeData = (data || '').trim();
    return safeData
      ? `${this.terminalId}+${command}+00+${safeData}`
      : `${this.terminalId}+${command}+00`;
  }

  private frame4Access(payload: string): Buffer {
    return Buffer.concat([Buffer.from([0x02]), Buffer.from(payload, 'ascii'), Buffer.from([0x03])]);
  }

  private sanitizeDisplayMessage(message?: string): string {
    const source = String(message || 'ACESSO NEGADO');
    const normalized = source
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^\x20-\x7E]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    return (normalized || 'ACESSO NEGADO').slice(0, 48);
  }

  private mapDeniedDisplayMessage(message?: string): string {
    const normalized = String(message || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toUpperCase();

    if (/UTILIZADO|JA TOTALMENTE UTILIZADO|USED/.test(normalized)) {
      return 'INGRESSO JA UTILIZADO';
    }
    if (/TOKEN_INVALIDO|QR CODE INVALIDO|QRCODE INVALIDO|NAO ENCONTRADO|INVALIDO/.test(normalized)) {
      return 'QRCODE INVALIDO';
    }
    if (/EXPIRADO|EXPIRED/.test(normalized)) {
      return 'INGRESSO EXPIRADO';
    }

    return this.sanitizeDisplayMessage(message);
  }

  private build4AccessAckFrame(commandHex: string, destinationId: number): Buffer {
    const frame = Buffer.alloc(12);
    frame[0] = 0x02; // STX
    frame.writeUInt16LE(0, 1); // tamanho = 0 (sem dados)
    frame.writeUInt16LE(destinationId & 0xffff, 3); // id_destino
    frame[5] = 0x00; // id_sub_destino
    frame.writeUInt16LE(0, 6); // id_fonte (servidor)
    frame.writeUInt16LE(parseInt(commandHex, 16) & 0xffff, 8); // comando
    let checksum = 0;
    for (let i = 0; i <= 9; i++) checksum = (checksum + frame[i]) & 0xff;
    frame[10] = checksum; // checksum header
    frame[11] = 0x03; // ETX
    return frame;
  }

  private build4AccessCommandFrame(
    commandHex: string,
    destinationId: number,
    sourceId: number,
    subDestination = 0,
    payload?: Buffer
  ): Buffer {
    const data = payload && payload.length ? payload : Buffer.alloc(0);
    const frame = Buffer.alloc(12 + data.length + (data.length > 0 ? 1 : 0));
    frame[0] = 0x02; // STX
    frame.writeUInt16LE(data.length, 1); // tamanho do payload
    frame.writeUInt16LE(destinationId & 0xffff, 3); // id_destino
    frame[5] = subDestination & 0xff; // id_sub_destino
    frame.writeUInt16LE(sourceId & 0xffff, 6); // id_fonte
    frame.writeUInt16LE(parseInt(commandHex, 16) & 0xffff, 8); // comando

    let checksum = 0;
    for (let i = 0; i <= 9; i++) checksum = (checksum + frame[i]) & 0xff;
    frame[10] = checksum; // checksum header
    frame[11] = 0x03; // ETX no header (formato Sirius)
    if (data.length > 0) {
      data.copy(frame, 12);
      let payloadChecksum = 0;
      for (let i = 0; i < data.length; i++) payloadChecksum = (payloadChecksum + data[i]) & 0xff;
      frame[12 + data.length] = payloadChecksum;
    }
    return frame;
  }

  // Compat mode used by some 4Access/Sirius firmwares: BE fields + XOR checksum + ETX at frame end.
  private build4AccessCommandFrameBeXor(
    commandHex: string,
    destinationId: number,
    sourceId: number,
    subDestination = 0,
    payload?: Buffer
  ): Buffer {
    const data = payload && payload.length ? payload : Buffer.alloc(0);
    const body = Buffer.alloc(2 + 2 + 2 + 2 + data.length);
    body.writeUInt16BE(destinationId & 0xffff, 0);
    body.writeUInt16BE(sourceId & 0xffff, 2);
    const command = parseInt(commandHex, 16) & 0xffff;
    body.writeUInt16BE(command, 4);
    body.writeUInt16BE(data.length, 6);
    if (data.length > 0) {
      data.copy(body, 8);
      body[8] = subDestination & 0xff;
    }
    let checksum = 0;
    for (let i = 0; i < body.length; i++) checksum ^= body[i];
    return Buffer.concat([Buffer.from([0x02]), body, Buffer.from([checksum & 0xff, 0x03])]);
  }

  private sendOpenFrame(
    replySocket: Socket,
    command: string,
    destinationId: number,
    subDest: number,
    payload?: Buffer
  ) {
    const sendLe = this.openFrameMode === 'le_sum' || this.openFrameMode === 'both';
    const sendBe = this.openFrameMode === 'be_xor' || this.openFrameMode === 'both';

    if (sendLe) {
      const frameLe = this.build4AccessCommandFrame(
        command,
        destinationId,
        this.openCommandSourceId,
        subDest,
        payload
      );
      replySocket.write(frameLe);
      this.pushTxFrameEvent(
        replySocket,
        `TX_HEX:${frameLe.toString('hex').toUpperCase()}`,
        `TX_OPEN_${command}_SD${subDest}${payload ? '_P' : ''}_LE`
      );
    }

    if (sendBe) {
      const frameBe = this.build4AccessCommandFrameBeXor(
        command,
        destinationId,
        this.openCommandSourceId,
        subDest,
        payload
      );
      replySocket.write(frameBe);
      this.pushTxFrameEvent(
        replySocket,
        `TX_HEX:${frameBe.toString('hex').toUpperCase()}`,
        `TX_OPEN_${command}_SD${subDest}${payload ? '_P' : ''}_BE`
      );
    }
  }

  private writeResponse(socket: Socket, ok: boolean, message?: string, frameMeta?: ParsedFrameMeta) {
    const replySocket = this.selectReplySocket(socket);
    if (this.protocol === '4access') {
      if (this.binaryAck && frameMeta?.sourceId && frameMeta.sourceId > 0) {
        if (!ok && this.sendRemsOnDenyWithBinaryAck) {
          const denyPayload = this.build4AccessPayload('REMS', this.mapDeniedDisplayMessage(message));
          const denyFrame = this.frame4Access(denyPayload);
          replySocket.write(denyFrame);
          this.pushTxFrameEvent(
            replySocket,
            `TX_HEX:${denyFrame.toString('hex').toUpperCase()}`,
            'TX_REMS_DENY'
          );
        }
        const ackCommand = ok ? '0101' : '0102';
        const ackFrame = this.build4AccessAckFrame(ackCommand, frameMeta.sourceId);
        replySocket.write(ackFrame);
        this.pushTxFrameEvent(
          replySocket,
          `TX_HEX:${ackFrame.toString('hex').toUpperCase()}`,
          `TX_ACK_${ackCommand}`
        );
        if (ok && this.sendOpenOnSuccess) {
          if (this.rawReleaseFrames.length > 0) {
            this.rawReleaseFrames.forEach((frame, idx) => {
              replySocket.write(frame);
              this.pushTxFrameEvent(
                replySocket,
                `TX_HEX:${frame.toString('hex').toUpperCase()}`,
                `TX_OPEN_RAW_${idx + 1}`
              );
            });
            if (this.rawReleaseOnly) return;
          }

          const destinationId = frameMeta.sourceId;
          const targetSubDests =
            this.openSubDestMode === 'round_robin' && this.openCommandSubDests.length > 0
              ? [this.openCommandSubDests[this.openRoundRobinIdx++ % this.openCommandSubDests.length]]
              : this.openCommandSubDests;
          for (const command of this.openCommands) {
            for (const subDest of targetSubDests) {
              const payload =
                (this.openPayloadEnabled && (this.openPayloadAll || command === '1301'))
                  ? Buffer.from([subDest & 0xff, this.openPayloadMode & 0xff, this.openPayloadTime & 0xff])
                  : undefined;
              this.sendOpenFrame(replySocket, command, destinationId, subDest, payload);
            }
          }
        }
        return;
      }
      const payload = ok
        ? this.build4AccessPayload('RELI', this.releaseDirection || '1')
        : this.build4AccessPayload('REMS', this.mapDeniedDisplayMessage(message));
      const frame = this.frame4Access(payload);
      replySocket.write(frame);
      this.pushTxFrameEvent(
        replySocket,
        `TX_HEX:${frame.toString('hex').toUpperCase()}`,
        ok ? 'TX_RELI' : 'TX_REMS'
      );
      return;
    }

    const payload = ok
      ? `${this.responseOk}${message ? `|${message}` : ''}`
      : `${this.responseErr}${message ? `|${message}` : ''}`;
    replySocket.write(this.appendNewline ? `${payload}\n` : payload);
  }

  private async processInboundFrame(
    rawFrame: string,
    socket: Socket,
    handler: MonitorHandler,
    logger: { info: Function; warn: Function; error: Function },
    frameMeta?: ParsedFrameMeta
  ) {
    const raw = rawFrame.trim();
    if (!raw) return;

    const cmdMatch = raw.match(/^CMD:([0-9A-F]{4})\|HEX:/i);
    if (cmdMatch && /^CMD:[0-9A-F]{4}\|HEX:\s*$/i.test(raw)) {
      const command = cmdMatch[1].toUpperCase();
      if (this.ignoredCommands.has(command)) {
        this.pushEvent({
          id: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
          receivedAt: new Date().toISOString(),
          raw,
          token: null,
          remoteAddress: socket.remoteAddress || null,
          remotePort: socket.remotePort || null,
          success: true,
          message: 'FRAME_CONTROLE_IGNORADO',
        });
      } else {
        this.pushEvent({
          id: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
          receivedAt: new Date().toISOString(),
          raw,
          token: null,
          remoteAddress: socket.remoteAddress || null,
          remotePort: socket.remotePort || null,
          success: true,
          message: `FRAME_SEM_TOKEN_CMD_${command}`,
        });
      }
      return;
    }
    if (cmdMatch?.[1] && this.ignoredCommands.has(cmdMatch[1].toUpperCase())) {
      this.pushEvent({
        id: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        receivedAt: new Date().toISOString(),
        raw,
        token: null,
        remoteAddress: socket.remoteAddress || null,
        remotePort: socket.remotePort || null,
        success: true,
        message: 'FRAME_CONTROLE_IGNORADO',
      });
      return;
    }

    const token = this.normalizeToken(raw);
    if (this.debug) {
      logger.info(
        { raw, token, remoteAddress: socket.remoteAddress, remotePort: socket.remotePort },
        '[CatracaMonitor] Evento recebido'
      );
    }

    if (!token) {
      // Ruido comum de alguns firmwares/bridges (ex.: "Q") nao deve gerar erro nem ACK negativo.
      if (raw.length <= 3 && /^[\x20-\x7E]+$/.test(raw)) {
        this.pushEvent({
          id: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
          receivedAt: new Date().toISOString(),
          raw,
          token: null,
          remoteAddress: socket.remoteAddress || null,
          remotePort: socket.remotePort || null,
          success: true,
          message: 'FRAME_CONTROLE_IGNORADO',
        });
        return;
      }
      if (/^HEX:/i.test(raw)) {
        this.pushEvent({
          id: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
          receivedAt: new Date().toISOString(),
          raw,
          token: null,
          remoteAddress: socket.remoteAddress || null,
          remotePort: socket.remotePort || null,
          success: true,
          message: 'FRAME_CONTROLE_IGNORADO',
        });
        return;
      }
      if (/^CMD:[0-9A-F]{4}\|HEX:/i.test(raw)) {
        this.pushEvent({
          id: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
          receivedAt: new Date().toISOString(),
          raw,
          token: null,
          remoteAddress: socket.remoteAddress || null,
          remotePort: socket.remotePort || null,
          success: true,
          message: 'FRAME_CONTROLE_IGNORADO',
        });
        return;
      }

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
      this.writeResponse(socket, false, message, frameMeta);
      return;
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
      this.writeResponse(socket, result.ok, result.message, frameMeta);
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
      this.writeResponse(socket, false, message, frameMeta);
    }
  }

  private async process4AccessChunk(
    state: { rawBuffer: Buffer },
    chunkBuffer: Buffer,
    socket: Socket,
    handler: MonitorHandler,
    logger: { info: Function; warn: Function; error: Function }
  ) {
    if (this.debugRawFrames && chunkBuffer.length) {
      this.pushRawFrameEvent(chunkBuffer.toString('hex'), socket, 'RAW_CHUNK');
    }
    state.rawBuffer = Buffer.concat([state.rawBuffer, chunkBuffer]);
    while (state.rawBuffer.length > 0) {
      const stx = state.rawBuffer.indexOf(0x02);
      if (stx < 0) {
        if (this.debugRawFrames && state.rawBuffer.length) {
          this.pushRawFrameEvent(state.rawBuffer.toString('hex'), socket, 'RAW_BUFFER_NO_STX');
        }
        state.rawBuffer = Buffer.alloc(0);
        return;
      }
      if (stx > 0) state.rawBuffer = state.rawBuffer.subarray(stx);

      if (state.rawBuffer.length < 12) return;
      const header = state.rawBuffer.subarray(0, 12);
      const size = header.readUInt16LE(1);
      const totalSize = 12 + size + (size > 0 ? 1 : 0);
      if (state.rawBuffer.length < totalSize) return;

      const sourceId = header.readUInt16LE(6);
      const commandLe = header.subarray(8, 10).toString('hex').toUpperCase();
      const command = `${commandLe.slice(2, 4)}${commandLe.slice(0, 2)}`;
      const packet = state.rawBuffer.subarray(0, totalSize);
      state.rawBuffer = state.rawBuffer.subarray(totalSize);
      this.pushRawFrameEvent(packet.toString('hex'), socket, 'RAW_FRAME');

      const data = size > 0 ? packet.subarray(12, 12 + size) : Buffer.alloc(0);
      const dataHex = data.toString('hex').toUpperCase();
      const asciiRaw = data.toString('latin1');
      const printable = asciiRaw.replace(/[^\x20-\x7E]+/g, '').trim();
      const raw = printable || `CMD:${command}|HEX:${dataHex}`;
      await this.processInboundFrame(raw, socket, handler, logger, { sourceId, command });
    }
  }

  private scheduleActiveReconnect(handler: MonitorHandler, logger: { info: Function; warn: Function; error: Function }) {
    if (this.activeReconnectTimer || !this.enabled || this.mode === 'passive') return;
    this.activeReconnectTimer = setTimeout(() => {
      this.activeReconnectTimer = null;
      void this.connectActiveClient(handler, logger);
    }, this.activeReconnectMs);
  }

  private async connectActiveClient(handler: MonitorHandler, logger: { info: Function; warn: Function; error: Function }) {
    if (this.activeConnecting || this.activeSocket || !this.activeHost) return;

    this.activeConnecting = true;
    const socket = new net.Socket();
    const state = { rawBuffer: Buffer.alloc(0), lineBuffer: '' };
    const connectTimer = setTimeout(() => {
      try {
        socket.destroy(new Error('connect_timeout'));
      } catch {}
    }, this.activeConnectTimeoutMs);

    socket.on('connect', () => {
      clearTimeout(connectTimer);
      this.activeConnecting = false;
      this.activeConnected = true;
      this.activeSocket = socket;
      this.pushConnectionEvent(socket, 'ACTIVE_CONNECTED');
      logger.info(
        { host: this.activeHost, port: this.activePort, protocol: this.protocol },
        '[CatracaMonitor] Cliente ativo conectado na catraca'
      );

      if (this.protocol === '4access' && this.sendReonOnConnect) {
        try {
          const reon = this.build4AccessPayload('REON');
          socket.write(this.frame4Access(reon));
          if (this.debug) {
            logger.info({ payload: reon }, '[CatracaMonitor] REON enviado (cliente ativo)');
          }
        } catch (error) {
          logger.warn({ err: error }, '[CatracaMonitor] Falha ao enviar REON (cliente ativo)');
        }
      }
    });

    socket.on('data', async (chunk) => {
      const chunkBuffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      if (this.protocol === '4access') {
        await this.process4AccessChunk(state, chunkBuffer, socket, handler, logger);
        return;
      }

      state.lineBuffer += chunkBuffer.toString('utf8');
      const frames = state.lineBuffer.split(/\r?\n/);
      state.lineBuffer = frames.pop() || '';
      for (const frame of frames) {
        await this.processInboundFrame(frame, socket, handler, logger);
      }
    });

    socket.on('end', async () => {
      if (this.protocol === '4access' && state.rawBuffer.length > 0) {
        const asciiRaw = state.rawBuffer.toString('latin1');
        const printable = asciiRaw.replace(/[^\x20-\x7E]+/g, '').trim();
        if (printable) await this.processInboundFrame(printable, socket, handler, logger);
      } else {
        const pending = state.lineBuffer.trim();
        if (pending) await this.processInboundFrame(pending, socket, handler, logger);
      }
    });

    socket.on('error', (error) => {
      clearTimeout(connectTimer);
      this.activeConnecting = false;
      this.activeConnected = false;
      this.activeSocket = null;
      this.pushConnectionEvent(socket, 'ACTIVE_ERROR', `SYS_ERROR:${(error as Error)?.message || 'unknown'}`);
      logger.warn({ err: error }, '[CatracaMonitor] Erro no cliente ativo');
    });

    socket.on('close', () => {
      clearTimeout(connectTimer);
      this.activeConnecting = false;
      this.activeConnected = false;
      this.activeSocket = null;
      this.pushConnectionEvent(socket, 'ACTIVE_DISCONNECTED');
      logger.warn({ host: this.activeHost, port: this.activePort }, '[CatracaMonitor] Cliente ativo desconectado');
      this.scheduleActiveReconnect(handler, logger);
    });

    socket.connect({ host: this.activeHost, port: this.activePort });
  }

  private async startActiveClient(handler: MonitorHandler, logger: { info: Function; warn: Function; error: Function }) {
    if (!this.activeHost) {
      logger.warn('[CatracaMonitor] CATRACA_MONITOR_ACTIVE_HOST/ CATRACA_IP nao configurado para modo ativo');
      return;
    }
    await this.connectActiveClient(handler, logger);
  }

  async start(handler: MonitorHandler, logger: { info: Function; warn: Function; error: Function }) {
    if (!this.enabled || this.started) return;

    const wantsPassive = this.mode === 'passive' || this.mode === 'hybrid';
    const wantsActive = this.mode === 'active' || this.mode === 'hybrid';

    if (wantsPassive) {
      for (const listenPort of this.passivePorts) {
        const passiveServer = net.createServer((socket) => {
        let buffer = '';
        let rawBuffer = Buffer.alloc(0);
        let flushTimer: NodeJS.Timeout | null = null;

        logger.info(
          { remoteAddress: socket.remoteAddress, remotePort: socket.remotePort, protocol: this.protocol },
          '[CatracaMonitor] Cliente TCP conectado'
        );
        this.pushConnectionEvent(socket, 'PASSIVE_CONNECTED');

        const clearFlushTimer = () => {
          if (flushTimer) {
            clearTimeout(flushTimer);
            flushTimer = null;
          }
        };

        const processFrame = async (frame: string) => {
          await this.processInboundFrame(frame, socket, handler, logger);
        };

      const scheduleFlush = () => {
        clearFlushTimer();
        flushTimer = setTimeout(() => {
          const pending = buffer.trim();
          if (!pending) return;
          buffer = '';
          void processFrame(pending);
        }, 180);
      };

        const process4AccessBuffer = async () => {
          while (rawBuffer.length > 0) {
            const stx = rawBuffer.indexOf(0x02);
            if (stx < 0) {
              rawBuffer = Buffer.alloc(0);
              return;
            }
            if (stx > 0) rawBuffer = rawBuffer.subarray(stx);

            if (rawBuffer.length < 12) return;
            const header = rawBuffer.subarray(0, 12);
            const size = header.readUInt16LE(1);
            const totalSize = 12 + size + (size > 0 ? 1 : 0);
            if (rawBuffer.length < totalSize) return;

            const sourceId = header.readUInt16LE(6);
            const commandLe = header.subarray(8, 10).toString('hex').toUpperCase();
            const command = `${commandLe.slice(2, 4)}${commandLe.slice(0, 2)}`;
            const packet = rawBuffer.subarray(0, totalSize);
            rawBuffer = rawBuffer.subarray(totalSize);

            const data = size > 0 ? packet.subarray(12, 12 + size) : Buffer.alloc(0);
            const dataHex = data.toString('hex').toUpperCase();
            const asciiRaw = data.toString('latin1');
            const printable = asciiRaw.replace(/[^\x20-\x7E]+/g, '').trim();
            const raw = printable || `CMD:${command}|HEX:${dataHex}`;
            await this.processInboundFrame(raw, socket, handler, logger, { sourceId, command });
          }
        };

      if (this.protocol === '4access' && this.sendReonOnConnect) {
        try {
          const reon = this.build4AccessPayload('REON');
          socket.write(this.frame4Access(reon));
          if (this.debug) {
            logger.info(
              { remoteAddress: socket.remoteAddress, remotePort: socket.remotePort, payload: reon },
              '[CatracaMonitor] REON enviado na conexao'
            );
          }
        } catch (error) {
          logger.warn({ err: error }, '[CatracaMonitor] Falha ao enviar REON');
        }
      }

        socket.on('data', async (chunk) => {
          const chunkBuffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
          if (this.protocol === '4access') {
            rawBuffer = Buffer.concat([rawBuffer, chunkBuffer]);
            await process4AccessBuffer();
            return;
          }

          buffer += chunkBuffer.toString('utf8');
          const frames = buffer.split(/\r?\n/);
          buffer = frames.pop() || '';

          for (const frame of frames) {
            await processFrame(frame);
          }

          if (buffer.trim()) scheduleFlush();
        });

        socket.on('error', (error) => {
          logger.warn({ err: error }, '[CatracaMonitor] Erro no socket cliente');
        });

        socket.on('end', () => {
          clearFlushTimer();
          if (this.protocol === '4access' && rawBuffer.length > 0) {
            const asciiRaw = rawBuffer.toString('latin1');
            const printable = asciiRaw.replace(/[^\x20-\x7E]+/g, '').trim();
            if (printable) void processFrame(printable);
            rawBuffer = Buffer.alloc(0);
            return;
          }
          const pending = buffer.trim();
          if (!pending) return;
          buffer = '';
          void processFrame(pending);
        });

        socket.on('close', () => {
          clearFlushTimer();
          this.pushConnectionEvent(socket, 'PASSIVE_DISCONNECTED');
          logger.info(
            { remoteAddress: socket.remoteAddress, remotePort: socket.remotePort },
            '[CatracaMonitor] Cliente TCP desconectado'
          );
        });
        });

        await new Promise<void>((resolve, reject) => {
          passiveServer.once('error', reject);
          passiveServer.listen(listenPort, this.host, () => resolve());
        });
        this.servers.push(passiveServer);
        logger.info({ host: this.host, port: listenPort }, '[CatracaMonitor] Servidor TCP iniciado');
      }
      this.server = this.servers[0] || null;
    }

    if (wantsActive) {
      await this.startActiveClient(handler, logger);
    }

    this.started = true;
    logger.info({ mode: this.mode, passive: wantsPassive, active: wantsActive }, '[CatracaMonitor] Inicializado');
  }
}

export const catracaMonitorServer = new CatracaMonitorServer();
