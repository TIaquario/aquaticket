/**
 * PinpadService - Serviço local para comunicação serial com Gertec PPC930
 * Protocolo ABECS para leitura real de cartão magnético/chip/contactless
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
}

export interface PixDisplayResult {
  success: boolean;
  mode: 'QRCODE' | 'COPY_PASTE';
  message: string;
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

  constructor(comPort?: string, baudRate = 115200) {
    this.comPort = comPort || process.env.TEF_COM_PORT || 'COM4';
    this.baudRate = baudRate;
  }

  /**
   * Conectar à porta serial
   */
  async connect(): Promise<void> {
    if (this.isConnected) {
      console.log(`[PinpadService] Já conectado na porta ${this.comPort}`);
      return;
    }

    return new Promise((resolve, reject) => {
      console.log(`[PinpadService] 🔌 Conectando ao PinPad na porta ${this.comPort}...`);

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
        console.log(`[PinpadService] ✅ Conectado ao PinPad ${this.comPort} @ ${this.baudRate} baud`);
        this.setupListeners();
        resolve();
      });

      this.port.on('error', (err) => {
        console.error(`[PinpadService] ❌ Erro na porta serial:`, err.message);
        this.isConnected = false;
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
      console.log(`[PinpadService] 📥 <<< ${data}`);
      this.processResponse(data);
    });

    if (this.port) {
      this.port.on('close', () => {
        console.log(`[PinpadService] 🔌 Porta ${this.comPort} desconectada`);
        this.isConnected = false;
        this.cleanup();
      });
    }
  }

  /**
   * Desconectar da porta serial
   */
  async disconnect(): Promise<void> {
    if (!this.port || !this.isConnected) return;

    return new Promise((resolve) => {
      this.port!.close((err) => {
        if (err) {
          console.error(`[PinpadService] Erro ao fechar porta:`, err.message);
        } else {
          console.log(`[PinpadService] ✅ Desconectado do PinPad`);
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
    if (!this.port || !this.isConnected) {
      throw new Error('PinPad não conectado');
    }

    const commandWithCr = command + '\r\n';
    console.log(`[PinpadService] 📤 >>> ${command}`);

    // Fire and forget - não aguarda callback
    this.port.write(commandWithCr);
    await this.sleep(100);
  }

  /**
   * Processar resposta do PinPad
   */
  private processResponse(response: string): void {
    const trimmed = response.trim();

    // Resposta de comando GCR (Get Card Read)
    if (trimmed.startsWith('GCR') || trimmed.includes('|')) {
      this.parseCardResponse(trimmed);
      return;
    }

    // Resposta ACK (comando aceito)
    if (trimmed === 'ACK') {
      console.log(`[PinpadService] ✅ Comando aceito pelo PinPad`);
      return;
    }

    // Resposta NAK (comando rejeitado)
    if (trimmed === 'NAK') {
      console.error(`[PinpadService] ❌ Comando rejeitado pelo PinPad`);
      this.rejectCurrentOperation(new Error('Comando rejeitado pelo PinPad'));
      return;
    }

    // Timeout ou cancelamento
    if (trimmed.includes('TIMEOUT') || trimmed.includes('CANCEL')) {
      console.log(`[PinpadService] ⏰ Operação cancelada ou timeout`);
      this.rejectCurrentOperation(new Error('Operação cancelada pelo usuário ou timeout'));
      return;
    }

    // Erro
    if (trimmed.includes('ERR') || trimmed.includes('ERROR')) {
      console.error(`[PinpadService] ❌ Erro do PinPad: ${trimmed}`);
      this.rejectCurrentOperation(new Error(`Erro do PinPad: ${trimmed}`));
      return;
    }
  }

  /**
   * Parsear resposta de leitura de cartão
   */
  private parseCardResponse(response: string): void {
    try {
      console.log(`[PinpadService] 🔍 Parseando resposta do cartão...`);
      
      // Formato esperado: GCR|track1|track2|chipData
      // Ou variações dependendo do modo de leitura
      const parts = response.split('|');
      
      const cardData: CardData = {
        cardType: 'MAGNETIC',
      };

      // Track 1
      if (parts.length > 1 && parts[1] && parts[1].length > 0) {
        cardData.track1 = parts[1];
        cardData.cardType = 'MAGNETIC';
        this.parseTrack1(parts[1], cardData);
      }

      // Track 2
      if (parts.length > 2 && parts[2] && parts[2].length > 0) {
        cardData.track2 = parts[2];
        this.parseTrack2(parts[2], cardData);
      }

      // Chip Data (EMV)
      if (parts.length > 3 && parts[3] && parts[3].length > 0) {
        cardData.chipData = parts[3];
        cardData.cardType = 'CHIP';
      }

      // Verificar se é contactless
      if (response.includes('CONTACTLESS') || response.includes('NFC') || response.includes('CTLS')) {
        cardData.cardType = 'CONTACTLESS';
      }

      console.log(`[PinpadService] ✅ Cartão lido:`, {
        type: cardData.cardType,
        pan: cardData.pan,
        holder: cardData.holderName,
      });

      this.resolveCurrentOperation(cardData);
    } catch (error) {
      console.error(`[PinpadService] ❌ Erro ao parsear cartão:`, error);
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
      cardData.expiryDate = match[3]; // YYMM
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
      cardData.expiryDate = match[2]; // YYMM
    }
  }

  /**
   * Mascarar PAN (PCI-DSS compliance)
   * Mostra apenas primeiros 6 e últimos 4 dígitos
   */
  private maskPan(pan: string): string {
    if (pan.length < 13) return pan;
    const first6 = pan.substring(0, 6);
    const last4 = pan.substring(pan.length - 4);
    const middle = '*'.repeat(pan.length - 10);
    return `${first6}${middle}${last4}`;
  }

  /**
   * Iniciar leitura de cartão via comando GCR
   */
  async iniciarLeituraCartao(
    amount: number,
    transactionType: 'CREDITO' | 'DEBITO',
    timeout = 60000
  ): Promise<CardData> {
    if (this.isReading) {
      throw new Error('Já existe uma leitura em andamento');
    }

    if (!this.isConnected) {
      await this.connect();
    }

    this.isReading = true;
    this.responseBuffer = '';

    return new Promise(async (resolve, reject) => {
      this.currentOperation = { resolve, reject };

      // Timeout da operação
      this.operationTimeout = setTimeout(() => {
        console.log(`[PinpadService] ⏰ Timeout atingido (${timeout}ms)`);
        this.rejectCurrentOperation(new Error('Timeout: Cartão não foi inserido'));
      }, timeout);

      try {
        console.log(`[PinpadService] 💳 Iniciando leitura de cartão no PinPad...`);
        
        // 1. Limpar display
        await this.sendCommand('CLX');
        await this.sleep(200);

        // 2. Exibir valor
        await this.sendCommand(`DSP|R$ ${amount.toFixed(2)}`);
        await this.sleep(200);

        // 3. Exibir tipo de transação
        await this.sendCommand(`DSP|${transactionType}`);
        await this.sleep(200);

        // 4. Exibir instrução
        await this.sendCommand('DSP|INSIRA OU APROXIME');
        await this.sleep(200);

        // 5. Enviar comando GCR (Get Card Read)
        // Formato: GCR,timeout(seg),valorCentavos,tipoTransacao
        const amountCents = Math.round(amount * 100);
        const typeCode = transactionType === 'CREDITO' ? '01' : '02';
        const timeoutSec = Math.floor(timeout / 1000);
        
        await this.sendCommand(`GCR,${timeoutSec},${amountCents},${typeCode}`);
        
        console.log(`[PinpadService] 🔄 Comando GCR enviado. Aguardando cartão...`);
        console.log(`[PinpadService] ⏱️  Timeout: ${timeoutSec}s | Valor: R$ ${amount} | Tipo: ${transactionType}`);
        
      } catch (error) {
        console.error(`[PinpadService] ❌ Erro ao enviar comandos:`, error);
        this.rejectCurrentOperation(error as Error);
      }
    });
  }

  /**
   * Cancelar operação atual
   */
  async cancelarOperacao(): Promise<void> {
    console.log(`[PinpadService] ❌ Cancelando operação...`);
    
    if (!this.isReading) {
      console.log(`[PinpadService] ⚠️  Nenhuma operação em andamento`);
      return;
    }

    try {
      // Enviar comando de cancelamento (CAN ou CTRL+C)
      await this.sendCommand('CAN');
      await this.sleep(500);
      
      // Limpar display
      await this.sendCommand('CLX');
      await this.sendCommand('DSP|OPERACAO CANCELADA');
      await this.sleep(1000);
      await this.sendCommand('CLX');
      
      this.rejectCurrentOperation(new Error('Operação cancelada pelo operador'));
    } catch (error) {
      console.error(`[PinpadService] ❌ Erro ao cancelar:`, error);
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

    const payload = pixPayload.trim();
    const qrCommand = (process.env.PINPAD_PIX_QR_COMMAND || 'QRC').trim();

    await this.sendCommand('CLX');
    await this.sleep(120);
    await this.sendCommand('DSP|PAGAMENTO PIX');
    await this.sleep(120);
    await this.sendCommand(`DSP|R$ ${amount.toFixed(2)}`);
    await this.sleep(120);

    if (qrCommand) {
      await this.sendCommand(`${qrCommand}|${payload}`);
      await this.sleep(120);
      await this.sendCommand('DSP|ESCANEIE NO PINPAD');
      return {
        success: true,
        mode: 'QRCODE',
        message: `Comando ${qrCommand} enviado para exibicao de QR no pinpad`,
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
    };
  }

  /**
   * Resolver operação atual com sucesso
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

    this.isReading = false;
  }

  /**
   * Rejeitar operação atual com erro
   */
  private rejectCurrentOperation(error: Error): void {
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
      this.currentOperation.reject(new Error('Conexão perdida'));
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
