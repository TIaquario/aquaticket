/**
 * PinpadService - Servico local para comunicacao serial com Gertec PPC930
 * Protocolo ABECS para leitura real de cartao magnetico/chip/contactless
 */

import { SerialPort } from 'serialport';
import { ReadlineParser } from 'serialport';

export interface CardData {
  track1?: string;
  track2?: string;
  chipData?: string;
  cardType: 'MAGNETIC' | 'CHIP' | 'CONTACTLESS';
  pan?: string;
  holderName?: string;
  expiryDate?: string;
}

export interface PinpadStatus {
  isConnected: boolean;
  isReading: boolean;
  lastError?: string;
  mode?: 'real' | 'mock';
  lastCommand?: string;
}

export interface PixDisplayResult {
  success: boolean;
  mode: 'QRCODE' | 'COPY_PASTE';
  message: string;
  commandUsed?: string;
}

export class PinpadService {
  private port: SerialPort | null = null;
  private parser: ReadlineParser | null = null;
  private isConnected = false;
  private isReading = false;
  private currentOperation: {
    resolve: (data: CardData) => void;
    reject: (error: Error) => void;
  } | null = null;

  private comPort: string;
  private baudRate: number;
  private responseBuffer = '';
  private operationTimeout: NodeJS.Timeout | null = null;
  private responseSeq = 0;
  private lastResponseText = '';
  private lastResponseAt = 0;
  private mode: 'real' | 'mock';
  private lastErrorMessage: string | null = null;
  private lastCommandSent: string | null = null;

  constructor(comPort?: string, baudRate = 115200) {
    this.comPort = comPort || process.env.TEF_COM_PORT || 'COM4';
    this.baudRate = baudRate;
    this.mode = String(process.env.PINPAD_MODE || 'real').trim().toLowerCase() === 'mock' ? 'mock' : 'real';
  }

  /**
   * Conectar a porta serial
   */
  async connect(): Promise<void> {
    if (this.mode === 'mock') {
      this.isConnected = true;
      this.lastErrorMessage = null;
      console.log('[PinpadService] Modo MOCK ativo: conexao simulada');
      return;
    }

    if (this.isConnected) {
      console.log(`[PinpadService] Ja conectado na porta ${this.comPort}`);
      return;
    }

    return new Promise((resolve, reject) => {
      console.log(`[PinpadService] Conectando ao PinPad na porta ${this.comPort}...`);

      this.port = new SerialPort({
        path: this.comPort,
        baudRate: this.baudRate,
        dataBits: 8,
        parity: 'none',
        stopBits: 1,
      });

      this.parser = this.port.pipe(new ReadlineParser({ delimiter: '\r\n' }));

      this.port.on('open', () => {
        this.isConnected = true;
        this.lastErrorMessage = null;
        console.log(`[PinpadService] Conectado ao PinPad ${this.comPort} @ ${this.baudRate} baud`);
        this.setupListeners();
        resolve();
      });

      this.port.on('error', (err) => {
        console.error('[PinpadService] Erro na porta serial:', err.message);
        this.isConnected = false;
        this.lastErrorMessage = err.message;
        reject(err);
      });
    });
  }

  /**
   * Configurar listeners de dados
   */
  private setupListeners(): void {
    if (!this.parser) return;

    this.parser.on('data', (line: string) => {
      const data = line.trim();
      console.log(`[PinpadService] <<< ${data}`);
      this.processResponse(data);
    });

    if (this.port) {
      this.port.on('close', () => {
        console.log(`[PinpadService] Porta ${this.comPort} desconectada`);
        this.isConnected = false;
        this.cleanup();
      });
    }
  }

  /**
   * Desconectar da porta serial
   */
  async disconnect(): Promise<void> {
    if (this.mode === 'mock') {
      this.cleanup();
      return;
    }

    if (!this.port || !this.isConnected) return;

    return new Promise((resolve) => {
      this.port!.close((err) => {
        if (err) {
          console.error('[PinpadService] Erro ao fechar porta:', err.message);
        } else {
          console.log('[PinpadService] Desconectado do PinPad');
        }
        this.cleanup();
        resolve();
      });
    });
  }

  /**
   * Enviar comando para o PinPad
   */
  private async sendCommand(command: string): Promise<void> {
    this.lastCommandSent = command;

    if (this.mode === 'mock') {
      console.log(`[PinpadService] [MOCK] >>> ${command}`);
      await this.sleep(50);
      return;
    }

    if (!this.port || !this.isConnected) {
      throw new Error('PinPad nao conectado');
    }

    const commandWithCr = command + '\r\n';
    console.log(`[PinpadService] >>> ${command}`);
    this.port.write(commandWithCr);
    await this.sleep(100);
  }

  /**
   * Processar resposta do PinPad
   */
  private processResponse(response: string): void {
    const trimmed = response.trim();
    this.responseSeq += 1;
    this.lastResponseText = trimmed;
    this.lastResponseAt = Date.now();

    if (trimmed.startsWith('GCR') || trimmed.includes('|')) {
      this.parseCardResponse(trimmed);
      return;
    }

    if (trimmed === 'ACK') {
      console.log('[PinpadService] Comando aceito pelo PinPad');
      return;
    }

    if (trimmed === 'NAK') {
      console.error('[PinpadService] Comando rejeitado pelo PinPad');
      this.rejectCurrentOperation(new Error('Comando rejeitado pelo PinPad'));
      return;
    }

    if (trimmed.includes('TIMEOUT') || trimmed.includes('CANCEL')) {
      console.log('[PinpadService] Operacao cancelada ou timeout');
      this.rejectCurrentOperation(new Error('Operacao cancelada pelo usuario ou timeout'));
      return;
    }

    if (trimmed.includes('ERR') || trimmed.includes('ERROR')) {
      console.error(`[PinpadService] Erro do PinPad: ${trimmed}`);
      this.rejectCurrentOperation(new Error(`Erro do PinPad: ${trimmed}`));
      return;
    }
  }

  /**
   * Parsear resposta de leitura de cartao
   */
  private parseCardResponse(response: string): void {
    try {
      console.log('[PinpadService] Parseando resposta do cartao...');

      const parts = response.split('|');

      const cardData: CardData = {
        cardType: 'MAGNETIC',
      };

      if (parts.length > 1 && parts[1] && parts[1].length > 0) {
        cardData.track1 = parts[1];
        cardData.cardType = 'MAGNETIC';
        this.parseTrack1(parts[1], cardData);
      }

      if (parts.length > 2 && parts[2] && parts[2].length > 0) {
        cardData.track2 = parts[2];
        this.parseTrack2(parts[2], cardData);
      }

      if (parts.length > 3 && parts[3] && parts[3].length > 0) {
        cardData.chipData = parts[3];
        cardData.cardType = 'CHIP';
      }

      if (response.includes('CONTACTLESS') || response.includes('NFC') || response.includes('CTLS')) {
        cardData.cardType = 'CONTACTLESS';
      }

      console.log('[PinpadService] Cartao lido:', {
        type: cardData.cardType,
        pan: cardData.pan,
        holder: cardData.holderName,
      });

      this.resolveCurrentOperation(cardData);
    } catch (error) {
      console.error('[PinpadService] Erro ao parsear cartao:', error);
      this.rejectCurrentOperation(error as Error);
    }
  }

  /**
   * Parsear Track 1 (ISO 7813)
   * Formato: %B[PAN]^[Nome]^[Validade][Service Code][Dados adicionais]
   */
  private parseTrack1(track1: string, cardData: CardData): void {
    const match = track1.match(/^%?B(\d{13,19})\^([^^]+)\^(\d{4})/);

    if (match) {
      const pan = match[1];
      cardData.pan = this.maskPan(pan);
      cardData.holderName = match[2].trim().replace(/\//g, ' ');
      cardData.expiryDate = match[3];
    }
  }

  /**
   * Parsear Track 2 (ISO 7813)
   * Formato: ;[PAN]=[Validade][Service Code][Dados adicionais]
   */
  private parseTrack2(track2: string, cardData: CardData): void {
    const match = track2.match(/^;?(\d{13,19})=(\d{4})/);

    if (match) {
      const pan = match[1];
      cardData.pan = this.maskPan(pan);
      cardData.expiryDate = match[2];
    }
  }

  /**
   * Mascarar PAN (PCI-DSS compliance)
   * Mostra apenas primeiros 6 e ultimos 4 digitos
   */
  private maskPan(pan: string): string {
    if (pan.length < 13) return pan;
    const first6 = pan.substring(0, 6);
    const last4 = pan.substring(pan.length - 4);
    const middle = '*'.repeat(pan.length - 10);
    return `${first6}${middle}${last4}`;
  }

  /**
   * Iniciar leitura de cartao via comando GCR
   */
  async iniciarLeituraCartao(
    amount: number,
    transactionType: 'CREDITO' | 'DEBITO',
    timeout = 60000
  ): Promise<CardData> {
    if (this.isReading) {
      throw new Error('Ja existe uma leitura em andamento');
    }

    if (!this.isConnected) {
      await this.connect();
    }

    if (this.mode === 'mock') {
      this.isReading = true;
      this.responseBuffer = '';
      this.lastErrorMessage = null;

      return new Promise((resolve, reject) => {
        this.currentOperation = { resolve, reject };

        const delayMsRaw = Number(process.env.PINPAD_MOCK_READ_DELAY_MS || 1400);
        const delayMs = Number.isFinite(delayMsRaw) && delayMsRaw > 0 ? delayMsRaw : 1400;
        const boundedDelay = Math.min(delayMs, Math.max(300, timeout - 200));

        const configuredPan = String(process.env.PINPAD_MOCK_PAN || '4111111111111111').replace(/\D/g, '');
        const pan = configuredPan.length >= 13 ? configuredPan : '4111111111111111';
        const mockCardTypeEnv = String(process.env.PINPAD_MOCK_CARD_TYPE || '').trim().toUpperCase();
        const cardType: CardData['cardType'] =
          mockCardTypeEnv === 'CHIP' || mockCardTypeEnv === 'CONTACTLESS' || mockCardTypeEnv === 'MAGNETIC'
            ? (mockCardTypeEnv as CardData['cardType'])
            : 'CHIP';

        this.operationTimeout = setTimeout(() => {
          if (!this.currentOperation) return;
          const mockData: CardData = {
            cardType,
            pan: this.maskPan(pan),
            holderName: process.env.PINPAD_MOCK_HOLDER_NAME || 'CLIENTE TESTE',
            expiryDate: process.env.PINPAD_MOCK_EXPIRY || '3012',
            track2: `${pan}=3012123456789`,
          };
          console.log(
            `[PinpadService] [MOCK] Cartao simulado lido | tipo=${transactionType} valor=R$ ${amount.toFixed(2)}`
          );
          this.resolveCurrentOperation(mockData);
        }, boundedDelay);
      });
    }

    this.isReading = true;
    this.responseBuffer = '';

    return new Promise(async (resolve, reject) => {
      this.currentOperation = { resolve, reject };

      this.operationTimeout = setTimeout(() => {
        console.log(`[PinpadService] Timeout atingido (${timeout}ms)`);
        this.rejectCurrentOperation(new Error('Timeout: Cartao nao foi inserido'));
      }, timeout);

      try {
        console.log('[PinpadService] Iniciando leitura de cartao no PinPad...');

        await this.sendCommand('CLX');
        await this.sleep(200);

        await this.sendCommand(`DSP|R$ ${amount.toFixed(2)}`);
        await this.sleep(200);

        await this.sendCommand(`DSP|${transactionType}`);
        await this.sleep(200);

        await this.sendCommand('DSP|INSIRA OU APROXIME');
        await this.sleep(200);

        const amountCents = Math.round(amount * 100);
        const typeCode = transactionType === 'CREDITO' ? '01' : '02';
        const timeoutSec = Math.floor(timeout / 1000);

        await this.sendCommand(`GCR,${timeoutSec},${amountCents},${typeCode}`);

        console.log('[PinpadService] Comando GCR enviado. Aguardando cartao...');
        console.log(`[PinpadService] Timeout: ${timeoutSec}s | Valor: R$ ${amount} | Tipo: ${transactionType}`);
      } catch (error) {
        console.error('[PinpadService] Erro ao enviar comandos:', error);
        this.rejectCurrentOperation(error as Error);
      }
    });
  }

  /**
   * Cancelar operacao atual
   */
  async cancelarOperacao(): Promise<void> {
    console.log('[PinpadService] Cancelando operacao...');

    if (!this.isReading) {
      console.log('[PinpadService] Nenhuma operacao em andamento');
      return;
    }

    if (this.mode === 'mock') {
      this.rejectCurrentOperation(new Error('Operacao cancelada pelo operador (mock)'));
      return;
    }

    try {
      await this.sendCommand('CAN');
      await this.sleep(500);

      await this.sendCommand('CLX');
      await this.sendCommand('DSP|OPERACAO CANCELADA');
      await this.sleep(1000);
      await this.sendCommand('CLX');

      this.rejectCurrentOperation(new Error('Operacao cancelada pelo operador'));
    } catch (error) {
      console.error('[PinpadService] Erro ao cancelar:', error);
    }
  }

  /**
   * Exibir mensagem no display
   */
  async exibirMensagem(linha1: string, linha2?: string): Promise<void> {
    if (!this.isConnected) {
      await this.connect();
    }

    await this.sendCommand('CLX');
    await this.sleep(200);
    await this.sendCommand(`DSP|${linha1}`);

    if (linha2) {
      await this.sleep(200);
      await this.sendCommand(`DSP|${linha2}`);
    }
  }

  /**
   * Exibir dados de PIX no pinpad.
   * Tenta enviar comando nativo de QR Code (quando configurado) e
   * sempre deixa um fallback visual no display.
   */
  async exibirPixQrCode(pixPayload: string, amount: number): Promise<PixDisplayResult> {
    if (!pixPayload || !pixPayload.trim()) {
      throw new Error('Payload PIX vazio para exibicao no pinpad');
    }

    if (!this.isConnected) {
      await this.connect();
    }

    if (this.mode === 'mock') {
      await this.sendCommand('CLX');
      await this.sendCommand(`DSP|PIX MOCK R$ ${amount.toFixed(2)}`);
      await this.sendCommand('DSP|QR SIMULADO');
      return {
        success: true,
        mode: 'QRCODE',
        message: 'Pinpad em modo mock: exibicao de PIX simulada.',
        commandUsed: 'MOCK_QRCODE',
      };
    }

    const payload = pixPayload.trim();
    const qrCommandsRaw =
      (process.env.PINPAD_PIX_QR_COMMANDS || '').trim() ||
      (process.env.PINPAD_PIX_QR_COMMAND || '').trim() ||
      'QRC|{payload}';
    const qrCandidates = qrCommandsRaw
      .split(/[;\n]+/)
      .map((entry) => entry.trim())
      .filter(Boolean)
      .map((entry) => {
        if (entry.includes('{payload}')) return entry.replace(/\{payload\}/g, payload);
        if (entry.includes('%PAYLOAD%')) return entry.replace(/%PAYLOAD%/g, payload);
        return entry.includes('|') ? entry : `${entry}|${payload}`;
      });

    await this.sendCommand('CLX');
    await this.sleep(120);
    await this.sendCommand('DSP|PAGAMENTO PIX');
    await this.sleep(120);
    await this.sendCommand(`DSP|R$ ${amount.toFixed(2)}`);
    await this.sleep(120);

    for (const qrCommand of qrCandidates) {
      const seqBefore = this.responseSeq;
      await this.sendCommand(qrCommand);
      await this.sleep(220);

      const hasNewResponse = this.responseSeq > seqBefore;
      const rejected =
        hasNewResponse &&
        (this.lastResponseText === 'NAK' ||
          this.lastResponseText.includes('ERR') ||
          this.lastResponseText.includes('ERROR'));

      if (rejected) {
        console.warn(`[PinpadService] Comando QR rejeitado: ${qrCommand} | resposta: ${this.lastResponseText}`);
        continue;
      }

      await this.sendCommand('DSP|ESCANEIE NO PINPAD');
      return {
        success: true,
        mode: 'QRCODE',
        message: 'QR enviado para exibicao no pinpad',
        commandUsed: qrCommand,
      };
    }

    const compactPayload = payload.replace(/\s+/g, '');
    const preview = compactPayload.slice(0, 24);
    await this.sendCommand('DSP|PIX COPIA E COLA');
    await this.sleep(120);
    await this.sendCommand(`DSP|${preview}`);
    await this.sleep(120);
    await this.sendCommand('DSP|LEIA O QR NA TELA');

    return {
      success: true,
      mode: 'COPY_PASTE',
      message: 'Pinpad sem comando de QR configurado. Fallback de texto exibido.',
    };
  }

  /**
   * Limpar display
   */
  async limparDisplay(): Promise<void> {
    if (!this.isConnected) return;
    await this.sendCommand('CLX');
  }

  /**
   * Obter status do PinPad
   */
  getStatus(): PinpadStatus {
    return {
      isConnected: this.isConnected,
      isReading: this.isReading,
      lastError: this.lastErrorMessage || undefined,
      mode: this.mode,
      lastCommand: this.lastCommandSent || undefined,
    };
  }

  /**
   * Resolver operacao atual com sucesso
   */
  private resolveCurrentOperation(data: CardData): void {
    if (this.operationTimeout) {
      clearTimeout(this.operationTimeout);
      this.operationTimeout = null;
    }

    if (this.currentOperation) {
      this.currentOperation.resolve(data);
      this.currentOperation = null;
    }

    this.lastErrorMessage = null;
    this.isReading = false;
  }

  /**
   * Rejeitar operacao atual com erro
   */
  private rejectCurrentOperation(error: Error): void {
    this.lastErrorMessage = error?.message || 'Erro desconhecido';

    if (this.operationTimeout) {
      clearTimeout(this.operationTimeout);
      this.operationTimeout = null;
    }

    if (this.currentOperation) {
      this.currentOperation.reject(error);
      this.currentOperation = null;
    }

    this.isReading = false;
  }

  /**
   * Limpar recursos
   */
  private cleanup(): void {
    this.isConnected = false;
    this.isReading = false;
    this.port = null;
    this.parser = null;
    this.responseBuffer = '';

    if (this.operationTimeout) {
      clearTimeout(this.operationTimeout);
      this.operationTimeout = null;
    }

    if (this.currentOperation) {
      this.currentOperation.reject(new Error('Conexao perdida'));
      this.currentOperation = null;
    }
  }

  /**
   * Helper: Sleep
   */
  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}

// Singleton instance
export const pinpadService = new PinpadService();
