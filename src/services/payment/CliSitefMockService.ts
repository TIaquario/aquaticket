/**
 * CliSiTef Mock Service - Simulação para testes sem servidor SiTef
 * 
 * Simula o comportamento do CliSiTef para testes de desenvolvimento
 * quando não há servidor SiTef disponível.
 */

import { EventEmitter } from 'events';

export interface TransacaoTefResult {
  sucesso: boolean;
  codigo: number;
  mensagem: string;
  dados?: {
    nsu?: string;
    autorizacao?: string;
    rede?: string;
    comprovanteLoja?: string[];
    comprovanteCliente?: string[];
    [key: string]: any;
  };
}

export class CliSitefMockService extends EventEmitter {
  private configurado: boolean = false;
  private transacaoEmAndamento: boolean = false;

  async configurar(): Promise<void> {
    console.log('[CliSiTef MOCK] ⚠️  Modo SIMULADO ativado - sem servidor SiTef real');
    console.log('[CliSiTef MOCK] ⚙️  Configurando conexão simulada...');
    
    await this.sleep(500);
    
    this.configurado = true;
    console.log('[CliSiTef MOCK] ✅ Configuração simulada OK');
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
      console.warn('[CliSiTef MOCK] ⚠️  Transação em andamento, aguardando finalização...');
      // Aguardar um pouco e tentar novamente (proteção contra double-call do React StrictMode)
      await this.sleep(100);
      if (this.transacaoEmAndamento) {
        throw new Error('Já existe uma transação em andamento');
      }
    }

    this.transacaoEmAndamento = true;

    console.log(`[CliSiTef MOCK] 💳 Simulando transação ${tipo} - R$ ${valor.toFixed(2)}`);
    
    try {
      // Simular processo de comunicação com PinPad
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

      // Gerar dados fictícios
      const nsu = this.gerarNSU();
      const autorizacao = this.gerarAutorizacao();
      const rede = '001'; // Cielo

      const comprovanteLoja = this.gerarComprovante(tipo, valor, nsu, autorizacao, 'LOJA');
      const comprovanteCliente = this.gerarComprovante(tipo, valor, nsu, autorizacao, 'CLIENTE');

      console.log('[CliSiTef MOCK] ✅ Transação SIMULADA aprovada!');
      console.log(`[CliSiTef MOCK] NSU: ${nsu} | Autorização: ${autorizacao}`);

      return {
        sucesso: true,
        codigo: 0,
        mensagem: 'Transação autorizada (SIMULADA)',
        dados: {
          nsu,
          autorizacao,
          rede,
          comprovanteLoja,
          comprovanteCliente,
        },
      };
    } catch (error) {
      console.error('[CliSiTef MOCK] ❌ Erro na simulação:', error);
      throw error;
    } finally {
      this.transacaoEmAndamento = false;
    }
  }

  async confirmarTransacao(confirma: boolean, cupomFiscal?: string): Promise<void> {
    console.log(`[CliSiTef MOCK] ${confirma ? '✅ Confirmando' : '❌ Desfazendo'} transação simulada...`);
    await this.sleep(500);
    console.log(`[CliSiTef MOCK] ✅ Finalização OK (simulada)`);
  }

  private gerarNSU(): string {
    const timestamp = Date.now().toString();
    return timestamp.slice(-9); // 9 dígitos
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
    nsu: string,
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
      `NSU: ${nsu}`,
      `AUTORIZACAO: ${autorizacao}`,
      `REDE: CIELO`,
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

// Singleton Mock
let mockInstance: CliSitefMockService | null = null;

export function getCliSitefMockService(): CliSitefMockService {
  if (!mockInstance) {
    mockInstance = new CliSitefMockService();
  }
  return mockInstance;
}
