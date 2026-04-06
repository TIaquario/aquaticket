import { EventEmitter } from 'events';

export interface TransacaoTefResult {
  sucesso: boolean;
  codigo: number;
  mensagem: string;
  dados?: {
    nsu?: string;
    nsuSitef?: string;
    nsuHost?: string;
    autorizacao?: string;
    rede?: string;
    comprovanteLoja?: string[];
    comprovanteCliente?: string[];
    dataHoraTransacao?: string;
    [key: string]: any;
  };
}

export class CliSitefMockService extends EventEmitter {
  private configurado = false;
  private transacaoEmAndamento = false;

  async configurar(): Promise<void> {
    console.log('[CliSiTef MOCK] Modo SIMULADO ativado - sem servidor SiTef real');
    console.log('[CliSiTef MOCK] Configurando conexao simulada...');

    await this.sleep(500);

    this.configurado = true;
    console.log('[CliSiTef MOCK] Configuracao simulada OK');
  }

  async realizarPagamento(
    tipo: 'CREDITO' | 'DEBITO',
    valor: number,
    cupomFiscal?: string,
    operador?: string
  ): Promise<TransacaoTefResult> {
    if (!this.configurado) {
      await this.configurar();
    }

    if (this.transacaoEmAndamento) {
      console.warn('[CliSiTef MOCK] Transacao em andamento, aguardando finalizacao...');
      await this.sleep(100);
      if (this.transacaoEmAndamento) {
        throw new Error('Ja existe uma transacao em andamento');
      }
    }

    this.transacaoEmAndamento = true;

    console.log(`[CliSiTef MOCK] Simulando transacao ${tipo} - R$ ${valor.toFixed(2)}`);

    try {
      this.emit('mensagem', 'Aguarde...');
      await this.sleep(1000);

      this.emit('mensagem', `R$ ${valor.toFixed(2)}`);
      await this.sleep(500);

      this.emit('mensagem', tipo);
      await this.sleep(500);

      this.emit('aguarde', 'INSIRA OU APROXIME');
      await this.sleep(2000);

      this.emit('aguarde', 'PROCESSANDO...');
      await this.sleep(2000);

      this.emit('aguarde', 'COMUNICANDO...');
      await this.sleep(1500);

      this.emit('remove-aguarde');

      const nsuSitef = this.gerarNSU();
      const nsuHost = this.gerarNSU();
      const autorizacao = this.gerarAutorizacao();
      const rede = '001';
      const dataHoraTransacao = new Date().toISOString();

      const comprovanteLoja = this.gerarComprovante(tipo, valor, nsuSitef, nsuHost, autorizacao, 'LOJA');
      const comprovanteCliente = this.gerarComprovante(tipo, valor, nsuSitef, nsuHost, autorizacao, 'CLIENTE');

      console.log('[CliSiTef MOCK] Transacao simulada aprovada');
      console.log(`[CliSiTef MOCK] NSU SiTef: ${nsuSitef} | NSU Host: ${nsuHost} | Autorizacao: ${autorizacao}`);

      return {
        sucesso: true,
        codigo: 0,
        mensagem: 'Transacao autorizada (simulada)',
        dados: {
          nsu: nsuSitef,
          nsuSitef,
          nsuHost,
          autorizacao,
          rede,
          comprovanteLoja,
          comprovanteCliente,
          dataHoraTransacao,
        },
      };
    } catch (error) {
      console.error('[CliSiTef MOCK] Erro na simulacao:', error);
      throw error;
    } finally {
      this.transacaoEmAndamento = false;
    }
  }

  async confirmarTransacao(confirma: boolean, cupomFiscal?: string): Promise<void> {
    console.log(`[CliSiTef MOCK] ${confirma ? 'Confirmando' : 'Desfazendo'} transacao simulada...`);
    await this.sleep(500);
    console.log('[CliSiTef MOCK] Finalizacao OK (simulada)');
  }

  private gerarNSU(): string {
    const timestamp = Date.now().toString();
    return timestamp.slice(-9);
  }

  private gerarAutorizacao(): string {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
    let codigo = '';
    for (let i = 0; i < 6; i++) {
      codigo += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return codigo;
  }

  private gerarComprovante(
    tipo: 'CREDITO' | 'DEBITO',
    valor: number,
    nsuSitef: string,
    nsuHost: string,
    autorizacao: string,
    via: 'LOJA' | 'CLIENTE'
  ): string[] {
    const data = new Date();
    const dataStr = data.toLocaleDateString('pt-BR');
    const horaStr = data.toLocaleTimeString('pt-BR');

    return [
      '========================================',
      '          COMPROVANTE SIMULADO          ',
      '========================================',
      '',
      `VIA: ${via}`,
      '',
      'ESTABELECIMENTO: AQUATICKET PARK',
      'CNPJ: 00.000.000/0001-00',
      'TERMINAL: SW000001',
      '',
      '----------------------------------------',
      '',
      `TRANSACAO: ${tipo}`,
      `VALOR: R$ ${valor.toFixed(2)}`,
      '',
      `DATA: ${dataStr}`,
      `HORA: ${horaStr}`,
      '',
      `NSU SITEF: ${nsuSitef}`,
      `NSU HOST: ${nsuHost}`,
      `AUTORIZACAO: ${autorizacao}`,
      'REDE: CIELO',
      '',
      'CARTAO: **** **** **** 1234',
      '',
      '----------------------------------------',
      '',
      '** TRANSACAO SIMULADA - MODO TESTE **',
      '',
      'Para usar servidor SiTef real,',
      'configure SITEF_IP no arquivo .env',
      '',
      '========================================',
    ];
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}

let mockInstance: CliSitefMockService | null = null;

export function getCliSitefMockService(): CliSitefMockService {
  if (!mockInstance) {
    mockInstance = new CliSitefMockService();
  }
  return mockInstance;
}
