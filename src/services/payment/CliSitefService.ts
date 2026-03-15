/**
 * CliSiTef Service - Integração com biblioteca CliSiTef32I.dll
 * 
 * Responsável pela comunicação com o servidor SiTef através da DLL nativa.
 * O CliSiTef gerencia automaticamente o PinPad e a comunicação com adquirentes.
 * 
 * Baseado na documentação: "SiTef - Interface Simplificada com a aplicação (VRS-253)"
 */

import koffi from 'koffi';
import path from 'path';
import { EventEmitter } from 'events';

// ============================================================================
// TIPOS E INTERFACES
// ============================================================================

export interface CliSitefConfig {
  dllPath: string;           // Caminho para CliSiTef32I.dll
  ipServidor: string;        // IP do servidor SiTef
  codigoLoja: string;        // Código da loja (8 dígitos)
  codigoTerminal: string;    // ID do terminal (formato: XX000001)
  parametrosAdicionais?: string; // Parâmetros extras (ex: [PortaPinPad=1])
}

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

export interface DadosColeta {
  comando: number;
  tipoCampo: number;
  minLen: number;
  maxLen: number;
  buffer: string;
  continua: number;
}

// ============================================================================
// CÓDIGOS DE RETORNO (conforme documentação)
// ============================================================================

const CODIGO_RETORNO = {
  CONTINUA: 10000,           // Deve continuar chamando ContinuaFuncaoSiTefInterativo
  SUCESSO: 0,                // Transação concluída com sucesso
  ERRO_SEM_CONEXAO: -5,      // Sem conexão com servidor SiTef
  CANCELADO_USUARIO: -2,     // Cancelado pelo operador
  TIMEOUT: -6,               // Timeout de comunicação
  ERRO_PARAMETROS: -1,       // Parâmetros inválidos
  ERRO_GENERICO: -4,         // Erro genérico
};

// Códigos de Função (FunçãoSiTef)
const FUNCAO_TEF = {
  VENDA_CREDITO: 1,
  VENDA_DEBITO: 2,
  VENDA_FROTA: 3,
  CANCELAMENTO: 200,
  ADMINISTRATIVA: 110,
};

// Comandos retornados por ContinuaFuncaoSiTefInterativo
const COMANDO = {
  EXIBE_MENSAGEM: 0,         // Exibir mensagem ao operador
  OBTEM_CAMPO: 1,            // Coletar dados do operador
  EXIBE_MENU: 2,             // Exibir menu de opções
  CONFIRMA_DADOS: 3,         // Confirmar dados com o operador
  IMPRIME_COMPROVANTE: 11,   // Imprimir cupom TEF
  MENSAGEM_AGUARDE: 20,      // Mensagem "Aguarde..."
  REMOVE_MENSAGEM_AGUARDE: 21, // Remove mensagem
  COLETA_CARTAO_DIGITADO: 30,  // Coleta número do cartão
  COLETA_SENHA: 31,          // Coleta senha (reservado PinPad)
  COLETA_DADOS_CHEQUE: 32,   // Coleta dados do cheque
  EXIBE_CODIGO_BARRAS: 34,   // Exibe código de barras/QRCode
};

// Tipos de Campo
const TIPO_CAMPO = {
  VALOR_MONETARIO: 1,
  NUMERO: 2,
  ALFA_NUMERICO: 3,
  DATA: 4,
  HORA: 5,
  MENU: 11,
  MENSAGEM: 12,
  COMPROVANTE: 13,
};

// ============================================================================
// CLASSE PRINCIPAL
// ============================================================================

export class CliSitefService extends EventEmitter {
  private dll: any;
  private config: CliSitefConfig;
  private configurado: boolean = false;
  private transacaoEmAndamento: boolean = false;

  // Dados coletados durante a transação
  private dadosTransacao: Map<number, string> = new Map();

  constructor(config: CliSitefConfig) {
    super();
    this.config = config;
    this.carregarDLL();
  }

  /**
   * Carrega a DLL do CliSiTef usando Koffi
   */
  private carregarDLL(): void {
    try {
      console.log(`[CliSiTef] 📚 Carregando DLL: ${this.config.dllPath}`);

      // Carregar biblioteca
      const lib = koffi.load(this.config.dllPath);

      // Definir assinaturas das funções (stdcall)
      // ConfiguraIntSiTefInterativo(IPSiTef, IdLoja, IdTerminal, Reservado)
      this.dll = {
        ConfiguraIntSiTefInterativo: lib.stdcall(
          'ConfiguraIntSiTefInterativo',
          'int',
          ['string', 'string', 'string', 'int']
        ),

        // IniciaFuncaoSiTefInterativo(Funcao, Valor, CupomFiscal, DataFiscal, HoraFiscal, Operador, ParamAdicionais)
        IniciaFuncaoSiTefInterativo: lib.stdcall(
          'IniciaFuncaoSiTefInterativo',
          'int',
          ['int', 'string', 'string', 'string', 'string', 'string', 'string']
        ),

        // ContinuaFuncaoSiTefInterativo(Comando*, TipoCampo*, TamMinimo*, TamMaximo*, Buffer*, TamBuffer, Continua*)
        ContinuaFuncaoSiTefInterativo: lib.stdcall(
          'ContinuaFuncaoSiTefInterativo',
          'int',
          [koffi.out('int*'), koffi.out('int*'), koffi.out('int*'), koffi.out('int*'), koffi.out(koffi.pointer('char', 10000)), 'int', 'int']
        ),

        // FinalizaFuncaoSiTefInterativo(Confirma, CupomFiscal, DataFiscal, HoraFiscal, ParamAdicionais)
        FinalizaFuncaoSiTefInterativo: lib.stdcall(
          'FinalizaFuncaoSiTefInterativo',
          'int',
          ['int', 'string', 'string', 'string', 'string']
        ),
      };

      console.log('[CliSiTef] ✅ DLL carregada com sucesso');
    } catch (error) {
      console.error('[CliSiTef] ❌ Erro ao carregar DLL:', error);
      throw new Error(`Falha ao carregar CliSiTef DLL: ${error}`);
    }
  }

  /**
   * Configura a conexão com o servidor SiTef
   * Deve ser chamado uma vez ao iniciar o sistema
   */
  async configurar(): Promise<void> {
    if (this.configurado) {
      console.log('[CliSiTef] ⚠️  Já configurado, pulando...');
      return;
    }

    console.log('[CliSiTef] ⚙️  Configurando conexão com servidor SiTef...');
    console.log(`[CliSiTef] 🖥️  Servidor: ${this.config.ipServidor}`);
    console.log(`[CliSiTef] 🏪 Loja: ${this.config.codigoLoja}`);
    console.log(`[CliSiTef] 💻 Terminal: ${this.config.codigoTerminal}`);

    try {
      const resultado = this.dll.ConfiguraIntSiTefInterativo(
        this.config.ipServidor,
        this.config.codigoLoja,
        this.config.codigoTerminal,
        0 // Reservado (sempre 0)
      );

      if (resultado !== 0) {
        throw new Error(`Erro ao configurar CliSiTef: ${this.getMensagemErroConfiguracao(resultado)}`);
      }

      this.configurado = true;
      console.log('[CliSiTef] ✅ Configuração bem-sucedida');
    } catch (error) {
      console.error('[CliSiTef] ❌ Erro na configuração:', error);
      throw error;
    }
  }

  /**
   * Inicia uma transação de pagamento (Crédito ou Débito)
   */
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
      throw new Error('Já existe uma transação em andamento');
    }

    this.transacaoEmAndamento = true;
    this.dadosTransacao.clear();

    const funcao = tipo === 'CREDITO' ? FUNCAO_TEF.VENDA_CREDITO : FUNCAO_TEF.VENDA_DEBITO;
    const valorStr = (valor * 100).toFixed(0).padStart(12, '0'); // Centavos, 12 dígitos

    const dataFiscal = this.getDataFiscal();
    const horaFiscal = this.getHoraFiscal();
    const cupom = cupomFiscal || '000001';
    const op = operador || '001';

    console.log(`[CliSiTef] 💳 Iniciando transação ${tipo}...`);
    console.log(`[CliSiTef] 💰 Valor: R$ ${valor.toFixed(2)}`);

    try {
      // 1. Iniciar transação
      const retornoInicio = this.dll.IniciaFuncaoSiTefInterativo(
        funcao,
        valorStr,
        cupom,
        dataFiscal,
        horaFiscal,
        op,
        '' // Parâmetros adicionais
      );

      console.log(`[CliSiTef] 🔄 Retorno IniciaFuncao: ${retornoInicio}`);

      if (retornoInicio !== CODIGO_RETORNO.CONTINUA && retornoInicio !== CODIGO_RETORNO.SUCESSO) {
        this.transacaoEmAndamento = false;
        return this.criarResultadoErro(retornoInicio);
      }

      // 2. Loop de continuação
      let continuar = retornoInicio === CODIGO_RETORNO.CONTINUA;
      let ultimoRetorno = retornoInicio;

      while (continuar) {
        const dadosColeta = await this.continuarTransacao();
        ultimoRetorno = dadosColeta.continua;

        if (ultimoRetorno === CODIGO_RETORNO.CONTINUA) {
          // Processar comando
          await this.processarComando(dadosColeta);
        } else {
          // Finalizou o loop
          continuar = false;
        }
      }

      // 3. Verificar resultado final
      if (ultimoRetorno === CODIGO_RETORNO.SUCESSO) {
        console.log('[CliSiTef] ✅ Transação autorizada!');
        
        // Extrair dados dos comprovantes
        const resultado = this.extrairDadosTransacao();
        
        return {
          sucesso: true,
          codigo: ultimoRetorno,
          mensagem: 'Transação autorizada',
          dados: resultado,
        };
      } else {
        console.log(`[CliSiTef] ❌ Transação não autorizada: ${ultimoRetorno}`);
        return this.criarResultadoErro(ultimoRetorno);
      }
    } catch (error) {
      console.error('[CliSiTef] ❌ Erro durante transação:', error);
      this.transacaoEmAndamento = false;
      throw error;
    } finally {
      this.transacaoEmAndamento = false;
    }
  }

  /**
   * Continua o fluxo da transação (loop iterativo)
   */
  private async continuarTransacao(): Promise<DadosColeta> {
    const comando = [0];
    const tipoCampo = [0];
    const minLen = [0];
    const maxLen = [0];
    const buffer = Buffer.alloc(10000);
    const continua = 0;

    const retorno = this.dll.ContinuaFuncaoSiTefInterativo(
      comando,
      tipoCampo,
      minLen,
      maxLen,
      buffer,
      buffer.length,
      continua
    );

    // Ler buffer até encontrar null terminator
    let bufferStr = '';
    for (let i = 0; i < buffer.length; i++) {
      if (buffer[i] === 0) break;
      bufferStr += String.fromCharCode(buffer[i]);
    }

    return {
      comando: comando[0],
      tipoCampo: tipoCampo[0],
      minLen: minLen[0],
      maxLen: maxLen[0],
      buffer: bufferStr,
      continua: retorno,
    };
  }

  /**
   * Processa comandos retornados pelo CliSiTef
   */
  private async processarComando(dados: DadosColeta): Promise<void> {
    const { comando, tipoCampo, buffer } = dados;

    console.log(`[CliSiTef] 📟 Comando: ${comando} | TipoCampo: ${tipoCampo} | Buffer: "${buffer}"`);

    switch (comando) {
      case COMANDO.EXIBE_MENSAGEM:
        this.emit('mensagem', buffer);
        console.log(`[CliSiTef] 📢 MENSAGEM: ${buffer}`);
        break;

      case COMANDO.MENSAGEM_AGUARDE:
        this.emit('aguarde', buffer);
        console.log(`[CliSiTef] ⏳ AGUARDE: ${buffer}`);
        break;

      case COMANDO.REMOVE_MENSAGEM_AGUARDE:
        this.emit('remove-aguarde');
        console.log(`[CliSiTef] ✅ Remove aguarde`);
        break;

      case COMANDO.IMPRIME_COMPROVANTE:
        this.armazenarComprovante(tipoCampo, buffer);
        console.log(`[CliSiTef] 🧾 COMPROVANTE [${tipoCampo}]`);
        break;

      case COMANDO.OBTEM_CAMPO:
        // Por enquanto, não coleta dados do operador (PinPad gerencia tudo)
        console.log(`[CliSiTef] ⚠️  OBTEM_CAMPO não implementado (PinPad deve gerenciar)`);
        break;

      default:
        console.log(`[CliSiTef] ⚠️  Comando não tratado: ${comando}`);
    }

    // Aguardar um pouco para não sobrecarregar
    await this.sleep(100);
  }

  /**
   * Armazena comprovantes e dados da transação
   */
  private armazenarComprovante(tipoCampo: number, buffer: string): void {
    // Campos importantes:
    // 121 = NSU
    // 122 = Código de Autorização
    // 123 = Rede
    // 134 = Comprovante Loja
    // 135 = Comprovante Cliente

    this.dadosTransacao.set(tipoCampo, buffer);
  }

  /**
   * Extrai dados da transação dos comprovantes armazenados
   */
  private extrairDadosTransacao(): any {
    const comprovanteLoja = this.dadosTransacao.get(134)?.split('\n') || [];
    const comprovanteCliente = this.dadosTransacao.get(135)?.split('\n') || [];

    return {
      nsu: this.dadosTransacao.get(121) || '',
      autorizacao: this.dadosTransacao.get(122) || '',
      rede: this.dadosTransacao.get(123) || '',
      comprovanteLoja,
      comprovanteCliente,
      todosOsDados: Object.fromEntries(this.dadosTransacao),
    };
  }

  /**
   * Confirma ou desfaz a transação
   */
  async confirmarTransacao(confirma: boolean, cupomFiscal?: string): Promise<void> {
    const dataFiscal = this.getDataFiscal();
    const horaFiscal = this.getHoraFiscal();
    const cupom = cupomFiscal || '000001';

    console.log(`[CliSiTef] ${confirma ? '✅ Confirmando' : '❌ Desfazendo'} transação...`);

    const retorno = this.dll.FinalizaFuncaoSiTefInterativo(
      confirma ? 1 : 0,
      cupom,
      dataFiscal,
      horaFiscal,
      ''
    );

    if (retorno !== 0) {
      console.error(`[CliSiTef] ⚠️  Erro ao finalizar: ${retorno}`);
    } else {
      console.log(`[CliSiTef] ✅ Finalização OK`);
    }
  }

  // ============================================================================
  // MÉTODOS AUXILIARES
  // ============================================================================

  private criarResultadoErro(codigo: number): TransacaoTefResult {
    return {
      sucesso: false,
      codigo,
      mensagem: this.getMensagemErroCodigo(codigo),
    };
  }

  private getMensagemErroConfiguracao(codigo: number): string {
    const mensagens: { [key: number]: string } = {
      1: 'Endereço IP inválido ou não resolvido',
      2: 'Código da loja inválido',
      3: 'Código de terminal inválido',
      6: 'Erro na inicialização do TCP/IP',
      7: 'Falta de memória',
      8: 'CliSiTef não encontrada ou com problemas',
      9: 'Configuração de servidores excedida',
      10: 'Erro de acesso na pasta CliSiTef (falta permissão)',
      11: 'Dados inválidos passados pela automação',
      12: 'Modo seguro não ativo (falta arquivo .cha no servidor)',
      13: 'Caminho DLL inválido (path muito grande)',
    };

    return mensagens[codigo] || `Erro desconhecido: ${codigo}`;
  }

  private getMensagemErroCodigo(codigo: number): string {
    const mensagens: { [key: number]: string } = {
      [CODIGO_RETORNO.ERRO_SEM_CONEXAO]: 'Sem conexão com servidor SiTef',
      [CODIGO_RETORNO.CANCELADO_USUARIO]: 'Transação cancelada pelo operador',
      [CODIGO_RETORNO.TIMEOUT]: 'Timeout de comunicação',
      [CODIGO_RETORNO.ERRO_PARAMETROS]: 'Parâmetros inválidos',
      [CODIGO_RETORNO.ERRO_GENERICO]: 'Erro genérico',
    };

    return mensagens[codigo] || `Erro ${codigo}`;
  }

  private getDataFiscal(): string {
    const now = new Date();
    const dia = String(now.getDate()).padStart(2, '0');
    const mes = String(now.getMonth() + 1).padStart(2, '0');
    const ano = String(now.getFullYear());
    return `${ano}${mes}${dia}`; // AAAAMMDD
  }

  private getHoraFiscal(): string {
    const now = new Date();
    const hora = String(now.getHours()).padStart(2, '0');
    const min = String(now.getMinutes()).padStart(2, '0');
    const seg = String(now.getSeconds()).padStart(2, '0');
    return `${hora}${min}${seg}`; // HHMMSS
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}

// ============================================================================
// INSTNCIA SINGLETON (para uso global)
// ============================================================================

import { getCliSitefMockService } from './CliSitefMockService';

let cliSitefServiceInstance: CliSitefService | null = null;

export function getCliSitefService(): CliSitefService | any {
  const mode = process.env.CLISITEF_MODE || 'real';
  const allowFallbackToMock = ['1', 'true', 'yes', 'on'].includes(
    String(process.env.CLISITEF_FALLBACK_TO_MOCK || 'true').trim().toLowerCase()
  );

  // Se modo mock, usar serviço simulado
  if (mode === 'mock') {
    console.log('[CliSiTef] ⚠️  Modo MOCK ativado - usando simulação sem servidor SiTef');
    return getCliSitefMockService();
  }

  // Modo real - usar DLL
  if (!cliSitefServiceInstance) {
    const dllPath = process.env.CLISITEF_DLL_PATH || 
      path.join('d:', 'Backup-VRsystem', 'clisitefwin32', 'CliSiTef32I.dll');

    const config: CliSitefConfig = {
      dllPath,
      ipServidor: process.env.SITEF_IP || '127.0.0.1',
      codigoLoja: process.env.SITEF_CODIGO_LOJA || '00000000',
      codigoTerminal: process.env.SITEF_TERMINAL || 'SW000001',
      parametrosAdicionais: process.env.SITEF_PARAMS_ADICIONAIS,
    };

    try {
      cliSitefServiceInstance = new CliSitefService(config);
    } catch (error) {
      const raw = String((error as Error)?.message || error || '');
      const isArchMismatch =
        /intel 386\+/i.test(raw) ||
        /amd x64/i.test(raw) ||
        /wrong elf class/i.test(raw) ||
        /bad cpu type/i.test(raw);

      if (!allowFallbackToMock) {
        throw error;
      }

      console.error('[CliSiTef] Falha no modo real. Fallback para MOCK ativado.', error);
      if (isArchMismatch) {
        console.warn(
          '[CliSiTef] Incompatibilidade de arquitetura detectada (DLL 32-bit x processo 64-bit). ' +
            'Ajuste a DLL/Node para mesma arquitetura para usar TEF real.'
        );
      }
      return getCliSitefMockService();
    }
  }

  return cliSitefServiceInstance;
}
