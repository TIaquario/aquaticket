/**
 * CliSiTef Service - Integracao com biblioteca CliSiTef32I.dll
 *
 * Responsavel pela comunicacao com o servidor SiTef atraves da DLL nativa.
 * Esta versao implementa sessao interativa para suportar o loop do
 * ContinuaFuncaoSiTefInterativo com coleta dinamica e confirmacoes do operador.
 */

import koffi from 'koffi';
import path from 'path';
import crypto from 'crypto';
import { EventEmitter } from 'events';

export interface CliSitefConfig {
  dllPath: string;
  ipServidor: string;
  codigoLoja: string;
  codigoTerminal: string;
  parametrosAdicionais?: string;
}

export interface CliSitefRuntimeOverride {
  dllPath?: string;
  ipServidor?: string;
  codigoLoja?: string;
  codigoTerminal?: string;
  parametrosAdicionais?: string;
}

export interface TransacaoTefResult {
  sucesso: boolean;
  codigo: number;
  mensagem: string;
  sessionId?: string;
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

export interface CliSitefAdministrativeCancelRequest {
  valor: number;
  cupomFiscal?: string;
  operador?: string;
  transactionId?: string;
  nsuSitef?: string;
  nsuHost?: string;
  authorizationCode?: string;
  orderId?: string;
}

export interface DadosColeta {
  comando: number;
  tipoCampo: number;
  minLen: number;
  maxLen: number;
  buffer: string;
  continua: number;
}

export type CliSitefInteractionKind =
  | 'DISPLAY'
  | 'WAIT'
  | 'INPUT'
  | 'MENU'
  | 'CONFIRM'
  | 'PRINT'
  | 'QRCODE'
  | 'UNKNOWN';

export interface CliSitefInteractionSnapshot {
  requestId: string;
  command: number;
  fieldType: number;
  kind: CliSitefInteractionKind;
  message: string;
  minLength: number;
  maxLength: number;
  createdAt: string;
}

export interface CliSitefSessionSnapshot {
  sessionId: string;
  active: boolean;
  startedAt: string;
  updatedAt: string;
  status: 'RUNNING' | 'WAITING_OPERATOR' | 'COMPLETED' | 'FAILED' | 'CANCELED';
  currentStage: string;
  currentMessage: string;
  currentRequest: CliSitefInteractionSnapshot | null;
  history: CliSitefInteractionSnapshot[];
}

interface AutomationResponse {
  input: string;
  continueCode: number;
}

interface SessionState {
  sessionId: string;
  active: boolean;
  startedAt: Date;
  updatedAt: Date;
  status: CliSitefSessionSnapshot['status'];
  currentStage: string;
  currentMessage: string;
  currentRequest: CliSitefInteractionSnapshot | null;
  history: CliSitefInteractionSnapshot[];
}

interface UndoAttemptResult {
  attempted: boolean;
  success: boolean;
  message: string;
}

const CODIGO_RETORNO = {
  CONTINUA: 10000,
  SUCESSO: 0,
  ERRO_SEM_CONEXAO: -5,
  CANCELADO_USUARIO: -2,
  TIMEOUT: -6,
  ERRO_PARAMETROS: -1,
  ERRO_GENERICO: -4,
} as const;

const FUNCAO_TEF = {
  VENDA_CREDITO: 1,
  VENDA_DEBITO: 2,
  VENDA_FROTA: 3,
  CANCELAMENTO: 200,
  ADMINISTRATIVA: 110,
} as const;

const COMANDO = {
  EXIBE_MENSAGEM: 0,
  OBTEM_CAMPO: 1,
  EXIBE_MENU: 2,
  CONFIRMA_DADOS: 3,
  IMPRIME_COMPROVANTE: 11,
  MENSAGEM_AGUARDE: 20,
  REMOVE_MENSAGEM_AGUARDE: 21,
  COLETA_CARTAO_DIGITADO: 30,
  COLETA_SENHA: 31,
  COLETA_DADOS_CHEQUE: 32,
  EXIBE_CODIGO_BARRAS: 34,
} as const;

const TIPO_CAMPO = {
  VALOR_MONETARIO: 1,
  NUMERO: 2,
  ALFA_NUMERICO: 3,
  DATA: 4,
  HORA: 5,
  MENU: 11,
  MENSAGEM: 12,
  COMPROVANTE: 13,
} as const;

const OPERATOR_RESPONSE_TIMEOUT_MS = 120000;

export class CliSitefService extends EventEmitter {
  private dll: any;
  private config: CliSitefConfig;
  private configurado = false;
  private transacaoEmAndamento = false;
  private dadosTransacao = new Map<number, string>();
  private currentSession: SessionState | null = null;
  private pendingOperatorRequest:
    | {
        snapshot: CliSitefInteractionSnapshot;
        resolve: (response: AutomationResponse) => void;
        reject: (error: Error) => void;
        timeout: NodeJS.Timeout;
      }
    | null = null;

  constructor(config: CliSitefConfig) {
    super();
    this.config = config;
    this.carregarDLL();
  }

  private carregarDLL(): void {
    try {
      console.log(`[CliSiTef] Carregando DLL: ${this.config.dllPath}`);
      const lib = koffi.load(this.config.dllPath);

      this.dll = {
        ConfiguraIntSiTefInterativo: lib.stdcall(
          'ConfiguraIntSiTefInterativo',
          'int',
          ['string', 'string', 'string', 'int']
        ),
        IniciaFuncaoSiTefInterativo: lib.stdcall(
          'IniciaFuncaoSiTefInterativo',
          'int',
          ['int', 'string', 'string', 'string', 'string', 'string', 'string']
        ),
        ContinuaFuncaoSiTefInterativo: lib.stdcall(
          'ContinuaFuncaoSiTefInterativo',
          'int',
          [
            koffi.out('int*'),
            koffi.out('int*'),
            koffi.out('int*'),
            koffi.out('int*'),
            koffi.out(koffi.pointer('char', 10000)),
            'int',
            'int',
          ]
        ),
        FinalizaFuncaoSiTefInterativo: lib.stdcall(
          'FinalizaFuncaoSiTefInterativo',
          'int',
          ['int', 'string', 'string', 'string', 'string']
        ),
      };

      console.log('[CliSiTef] DLL carregada com sucesso');
    } catch (error) {
      console.error('[CliSiTef] Erro ao carregar DLL:', error);
      throw new Error(`Falha ao carregar CliSiTef DLL: ${error}`);
    }
  }

  async configurar(): Promise<void> {
    if (this.configurado) return;

    console.log('[CliSiTef] Configurando conexao com servidor SiTef...');
    console.log(`[CliSiTef] Servidor: ${this.config.ipServidor}`);
    console.log(`[CliSiTef] Loja: ${this.config.codigoLoja}`);
    console.log(`[CliSiTef] Terminal: ${this.config.codigoTerminal}`);

    const resultado = this.dll.ConfiguraIntSiTefInterativo(
      this.config.ipServidor,
      this.config.codigoLoja,
      this.config.codigoTerminal,
      0
    );

    if (resultado !== 0) {
      throw new Error(`Erro ao configurar CliSiTef: ${this.getMensagemErroConfiguracao(resultado)}`);
    }

    this.configurado = true;
    console.log('[CliSiTef] Configuracao bem-sucedida');
  }

  async realizarPagamento(
    tipo: 'CREDITO' | 'DEBITO',
    valor: number,
    cupomFiscal?: string,
    operador?: string
  ): Promise<TransacaoTefResult> {
    if (!this.configurado) await this.configurar();
    if (this.transacaoEmAndamento) {
      throw new Error('Ja existe uma transacao em andamento');
    }

    const funcao = tipo === 'CREDITO' ? FUNCAO_TEF.VENDA_CREDITO : FUNCAO_TEF.VENDA_DEBITO;
    const valorStr = (valor * 100).toFixed(0).padStart(12, '0');
    const dataFiscal = this.getDataFiscal();
    const horaFiscal = this.getHoraFiscal();
    const cupom = cupomFiscal || '000001';
    const op = operador || '001';

    console.log(`[CliSiTef] Iniciando transacao ${tipo}...`);
    console.log(`[CliSiTef] Valor: R$ ${valor.toFixed(2)}`);

    return await this.executarFluxoInterativo({
      funcao,
      valorStr,
      cupom,
      dataFiscal,
      horaFiscal,
      operador: op,
      parametrosAdicionais: this.config.parametrosAdicionais || '',
      sessionMessage: `Iniciando TEF ${tipo}`,
      successMessage: 'Transacao autorizada',
      errorLogLabel: 'transacao',
    });
  }

  async realizarCancelamentoAdministrativo(
    request: CliSitefAdministrativeCancelRequest
  ): Promise<TransacaoTefResult> {
    if (!this.configurado) await this.configurar();
    if (this.transacaoEmAndamento) {
      throw new Error('Ja existe uma transacao em andamento');
    }

    const valor = Math.max(0, Number(request.valor || 0));
    const valorStr = (valor * 100).toFixed(0).padStart(12, '0');
    const dataFiscal = this.getDataFiscal();
    const horaFiscal = this.getHoraFiscal();
    const cupom = request.cupomFiscal || request.orderId || '000001';
    const operador = request.operador || '001';
    const metadata = {
      transactionId: request.transactionId || '',
      nsuSitef: request.nsuSitef || '',
      nsuHost: request.nsuHost || '',
      authorizationCode: request.authorizationCode || '',
    };

    console.log('[CliSiTef] Iniciando cancelamento administrativo...');
    console.log(`[CliSiTef] Valor de referencia: R$ ${valor.toFixed(2)}`);

    const resultado = await this.executarFluxoInterativo({
      funcao: FUNCAO_TEF.CANCELAMENTO,
      valorStr,
      cupom,
      dataFiscal,
      horaFiscal,
      operador,
      parametrosAdicionais: this.mergeAdditionalParams(metadata),
      sessionMessage: 'Iniciando cancelamento TEF',
      successMessage: 'Cancelamento administrativo autorizado',
      errorLogLabel: 'cancelamento administrativo',
    });

    return {
      ...resultado,
      dados: {
        ...(resultado.dados || {}),
        originalTransactionId: request.transactionId || '',
        originalNsuSitef: request.nsuSitef || '',
        originalNsuHost: request.nsuHost || '',
      },
    };
  }

  getCurrentSessionSnapshot(): CliSitefSessionSnapshot | null {
    if (!this.currentSession) return null;
    return this.toSessionSnapshot(this.currentSession);
  }

  submitOperatorInteraction(input: {
    requestId: string;
    value?: string;
    menuOption?: string;
    confirmed?: boolean;
    continueCode?: number;
  }): CliSitefSessionSnapshot {
    if (!this.currentSession || !this.pendingOperatorRequest) {
      throw new Error('Nao existe solicitacao interativa pendente no CliSiTef');
    }

    const pending = this.pendingOperatorRequest;
    if (pending.snapshot.requestId !== input.requestId) {
      throw new Error('requestId da solicitacao interativa nao confere');
    }

    clearTimeout(pending.timeout);

    const response = this.buildAutomationResponse(pending.snapshot, input);
    this.pendingOperatorRequest = null;

    this.updateSession('RUNNING', `Resposta recebida para ${pending.snapshot.kind}`);
    pending.resolve(response);
    return this.toSessionSnapshot(this.currentSession);
  }

  cancelPendingInteraction(reason = 'Cancelado pelo operador'): CliSitefSessionSnapshot | null {
    if (!this.currentSession || !this.pendingOperatorRequest) return this.getCurrentSessionSnapshot();

    const pending = this.pendingOperatorRequest;
    clearTimeout(pending.timeout);
    this.pendingOperatorRequest = null;
    this.updateSession('CANCELED', reason);
    pending.reject(new Error(reason));
    return this.toSessionSnapshot(this.currentSession);
  }

  async confirmarTransacao(confirma: boolean, cupomFiscal?: string): Promise<void> {
    const dataFiscal = this.getDataFiscal();
    const horaFiscal = this.getHoraFiscal();
    const cupom = cupomFiscal || '000001';

    console.log(`[CliSiTef] ${confirma ? 'Confirmando' : 'Desfazendo'} transacao...`);

    const retorno = this.dll.FinalizaFuncaoSiTefInterativo(
      confirma ? 1 : 0,
      cupom,
      dataFiscal,
      horaFiscal,
      ''
    );

    if (retorno !== 0) {
      console.error(`[CliSiTef] Erro ao finalizar: ${retorno}`);
      throw new Error(`Erro ao finalizar transacao CliSiTef: ${retorno}`);
    }

    console.log('[CliSiTef] Finalizacao OK');
  }

  private async executarFluxoInterativo(payload: {
    funcao: number;
    valorStr: string;
    cupom: string;
    dataFiscal: string;
    horaFiscal: string;
    operador: string;
    parametrosAdicionais: string;
    sessionMessage: string;
    successMessage: string;
    errorLogLabel: string;
  }): Promise<TransacaoTefResult> {
    this.transacaoEmAndamento = true;
    this.dadosTransacao.clear();
    this.startSession(payload.sessionMessage);
    let interactiveStarted = false;

    try {
      const retornoInicio = this.dll.IniciaFuncaoSiTefInterativo(
        payload.funcao,
        payload.valorStr,
        payload.cupom,
        payload.dataFiscal,
        payload.horaFiscal,
        payload.operador,
        payload.parametrosAdicionais
      );

      console.log(`[CliSiTef] Retorno IniciaFuncao: ${retornoInicio}`);

      if (retornoInicio !== CODIGO_RETORNO.CONTINUA && retornoInicio !== CODIGO_RETORNO.SUCESSO) {
        this.failSession(this.getMensagemErroCodigo(retornoInicio));
        return this.criarResultadoErro(retornoInicio);
      }

      interactiveStarted = true;

      let continuar = retornoInicio === CODIGO_RETORNO.CONTINUA;
      let ultimoRetorno = retornoInicio;
      let nextResponse: AutomationResponse = { input: '', continueCode: 0 };

      while (continuar) {
        const dadosColeta = await this.continuarTransacao(nextResponse);
        ultimoRetorno = dadosColeta.continua;

        if (ultimoRetorno === CODIGO_RETORNO.CONTINUA) {
          nextResponse = await this.processarComando(dadosColeta);
        } else {
          continuar = false;
        }
      }

      if (ultimoRetorno === CODIGO_RETORNO.SUCESSO) {
        const resultado = this.extrairDadosTransacao();
        this.completeSession(payload.successMessage);
        return {
          sucesso: true,
          codigo: ultimoRetorno,
          mensagem: payload.successMessage,
          sessionId: this.currentSession?.sessionId,
          dados: resultado,
        };
      }

      const undoResult = await this.tryUndoIfRequired(ultimoRetorno, payload.cupom);
      this.failSession(this.getMensagemErroCodigo(ultimoRetorno));
      return this.criarResultadoErro(ultimoRetorno, undoResult);
    } catch (error) {
      console.error(`[CliSiTef] Erro durante ${payload.errorLogLabel}:`, error);
      const undoResult = interactiveStarted
        ? await this.tryUndoTransaction(payload.cupom, `erro_${payload.errorLogLabel}`)
        : null;
      this.failSession((error as Error).message || `Erro no fluxo de ${payload.errorLogLabel}`);
      if (undoResult?.attempted) {
        return {
          sucesso: false,
          codigo: CODIGO_RETORNO.ERRO_GENERICO,
          mensagem: `${(error as Error).message || `Erro no fluxo de ${payload.errorLogLabel}`}. ${undoResult.message}`,
          sessionId: this.currentSession?.sessionId,
          dados: {
            desfazimentoTentado: undoResult.attempted,
            desfazimentoSucesso: undoResult.success,
            desfazimentoMensagem: undoResult.message,
          },
        };
      }
      throw error;
    } finally {
      this.clearPendingOperatorRequest();
      this.transacaoEmAndamento = false;
    }
  }

  private mergeAdditionalParams(entries: Record<string, string>): string {
    const segments: string[] = [];
    const current = String(this.config.parametrosAdicionais || '').trim();
    if (current) segments.push(current);

    for (const [key, rawValue] of Object.entries(entries)) {
      const value = String(rawValue || '').trim();
      if (!value) continue;
      segments.push(`${key}=${value}`);
    }

    return segments.join(';');
  }

  private async continuarTransacao(previousResponse: AutomationResponse): Promise<DadosColeta> {
    const comando = [0];
    const tipoCampo = [0];
    const minLen = [0];
    const maxLen = [0];
    const buffer = Buffer.alloc(10000);
    const input = String(previousResponse.input || '');
    if (input) {
      buffer.write(input.slice(0, buffer.length - 1), 0, 'latin1');
    }

    const retorno = this.dll.ContinuaFuncaoSiTefInterativo(
      comando,
      tipoCampo,
      minLen,
      maxLen,
      buffer,
      buffer.length,
      Number(previousResponse.continueCode || 0)
    );

    let bufferStr = '';
    for (let i = 0; i < buffer.length; i += 1) {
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

  private async processarComando(dados: DadosColeta): Promise<AutomationResponse> {
    const { comando, tipoCampo, buffer } = dados;
    console.log(`[CliSiTef] Comando: ${comando} | TipoCampo: ${tipoCampo} | Buffer: "${buffer}"`);

    switch (comando) {
      case COMANDO.EXIBE_MENSAGEM:
        this.emit('mensagem', buffer);
        this.updateSession('RUNNING', buffer || 'Mensagem do SiTef');
        this.registerSnapshot('DISPLAY', dados);
        return { input: '', continueCode: 0 };

      case COMANDO.MENSAGEM_AGUARDE:
        this.emit('aguarde', buffer);
        this.updateSession('RUNNING', buffer || 'Aguarde...');
        this.registerSnapshot('WAIT', dados);
        return { input: '', continueCode: 0 };

      case COMANDO.REMOVE_MENSAGEM_AGUARDE:
        this.emit('remove-aguarde');
        this.updateSession('RUNNING', 'Continuando transacao');
        return { input: '', continueCode: 0 };

      case COMANDO.IMPRIME_COMPROVANTE:
        this.armazenarComprovante(tipoCampo, buffer);
        this.registerSnapshot('PRINT', dados);
        return { input: '', continueCode: 0 };

      case COMANDO.EXIBE_CODIGO_BARRAS:
        this.registerSnapshot('QRCODE', dados);
        this.updateSession('WAITING_OPERATOR', buffer || 'Codigo de barras/QR exibido');
        return { input: '', continueCode: 0 };

      case COMANDO.OBTEM_CAMPO:
      case COMANDO.COLETA_CARTAO_DIGITADO:
      case COMANDO.COLETA_SENHA:
      case COMANDO.COLETA_DADOS_CHEQUE:
        return await this.waitForOperatorInteraction('INPUT', dados);

      case COMANDO.EXIBE_MENU:
        return await this.waitForOperatorInteraction('MENU', dados);

      case COMANDO.CONFIRMA_DADOS:
        return await this.waitForOperatorInteraction('CONFIRM', dados);

      default:
        this.registerSnapshot('UNKNOWN', dados);
        this.updateSession('RUNNING', `Comando ${comando} nao tratado explicitamente`);
        return { input: '', continueCode: 0 };
    }
  }

  private async waitForOperatorInteraction(
    kind: CliSitefInteractionKind,
    dados: DadosColeta
  ): Promise<AutomationResponse> {
    const snapshot = this.registerSnapshot(kind, dados);
    this.updateSession('WAITING_OPERATOR', snapshot.message || `Aguardando ${kind}`);

    return await new Promise<AutomationResponse>((resolve, reject) => {
      const timeout = setTimeout(() => {
        if (this.pendingOperatorRequest?.snapshot.requestId === snapshot.requestId) {
          this.pendingOperatorRequest = null;
        }
        this.updateSession('FAILED', 'Timeout aguardando resposta do operador');
        reject(new Error('Timeout aguardando resposta do operador no loop interativo do SiTef'));
      }, OPERATOR_RESPONSE_TIMEOUT_MS);

      this.pendingOperatorRequest = {
        snapshot,
        resolve,
        reject,
        timeout,
      };
    });
  }

  private buildAutomationResponse(
    snapshot: CliSitefInteractionSnapshot,
    input: {
      value?: string;
      menuOption?: string;
      confirmed?: boolean;
      continueCode?: number;
    }
  ): AutomationResponse {
    if (typeof input.continueCode === 'number') {
      return {
        input: String(input.value || ''),
        continueCode: input.continueCode,
      };
    }

    if (snapshot.kind === 'MENU') {
      return {
        input: String(input.menuOption || input.value || '').trim(),
        continueCode: 0,
      };
    }

    if (snapshot.kind === 'CONFIRM') {
      return {
        input: '',
        continueCode: input.confirmed === false ? -1 : 0,
      };
    }

    return {
      input: String(input.value || ''),
      continueCode: 0,
    };
  }

  private armazenarComprovante(tipoCampo: number, buffer: string): void {
    const previous = this.dadosTransacao.get(tipoCampo);
    if (previous && (tipoCampo === 134 || tipoCampo === 135)) {
      this.dadosTransacao.set(tipoCampo, `${previous}\n${buffer}`);
      return;
    }
    this.dadosTransacao.set(tipoCampo, buffer);
  }

  private extrairDadosTransacao(): Record<string, unknown> {
    const comprovanteLoja = this.dadosTransacao.get(134)?.split('\n') || [];
    const comprovanteCliente = this.dadosTransacao.get(135)?.split('\n') || [];

    return {
      nsu: this.dadosTransacao.get(121) || '',
      nsuSitef: this.dadosTransacao.get(121) || '',
      nsuHost: this.dadosTransacao.get(130) || this.dadosTransacao.get(131) || '',
      autorizacao: this.dadosTransacao.get(122) || '',
      rede: this.dadosTransacao.get(123) || '',
      comprovanteLoja,
      comprovanteCliente,
      dataHoraTransacao: new Date().toISOString(),
      todosOsDados: Object.fromEntries(this.dadosTransacao),
    };
  }

  private startSession(initialMessage: string): void {
    this.currentSession = {
      sessionId: crypto.randomUUID(),
      active: true,
      startedAt: new Date(),
      updatedAt: new Date(),
      status: 'RUNNING',
      currentStage: 'INIT',
      currentMessage: initialMessage,
      currentRequest: null,
      history: [],
    };
    this.emit('session-update', this.toSessionSnapshot(this.currentSession));
  }

  private updateSession(
    status: CliSitefSessionSnapshot['status'],
    message: string,
    stage?: string
  ): void {
    if (!this.currentSession) return;
    this.currentSession.updatedAt = new Date();
    this.currentSession.status = status;
    this.currentSession.currentMessage = message;
    if (stage) this.currentSession.currentStage = stage;
    this.emit('session-update', this.toSessionSnapshot(this.currentSession));
  }

  private completeSession(message: string): void {
    if (!this.currentSession) return;
    this.currentSession.active = false;
    this.currentSession.currentRequest = null;
    this.updateSession('COMPLETED', message, 'DONE');
  }

  private failSession(message: string): void {
    if (!this.currentSession) return;
    this.currentSession.active = false;
    this.currentSession.currentRequest = null;
    this.updateSession('FAILED', message, 'FAILED');
  }

  private registerSnapshot(
    kind: CliSitefInteractionKind,
    dados: DadosColeta
  ): CliSitefInteractionSnapshot {
    const snapshot: CliSitefInteractionSnapshot = {
      requestId: crypto.randomUUID(),
      command: dados.comando,
      fieldType: dados.tipoCampo,
      kind,
      message: dados.buffer || this.describeCommand(dados.comando, dados.tipoCampo),
      minLength: dados.minLen,
      maxLength: dados.maxLen,
      createdAt: new Date().toISOString(),
    };

    if (this.currentSession) {
      this.currentSession.currentRequest =
        kind === 'INPUT' || kind === 'MENU' || kind === 'CONFIRM' ? snapshot : null;
      this.currentSession.currentStage = kind;
      this.currentSession.currentMessage = snapshot.message;
      this.currentSession.updatedAt = new Date();
      this.currentSession.history = [...this.currentSession.history.slice(-24), snapshot];
      this.emit('session-update', this.toSessionSnapshot(this.currentSession));
    }

    return snapshot;
  }

  private clearPendingOperatorRequest(): void {
    if (!this.pendingOperatorRequest) return;
    clearTimeout(this.pendingOperatorRequest.timeout);
    this.pendingOperatorRequest = null;
  }

  private toSessionSnapshot(session: SessionState): CliSitefSessionSnapshot {
    return {
      sessionId: session.sessionId,
      active: session.active,
      startedAt: session.startedAt.toISOString(),
      updatedAt: session.updatedAt.toISOString(),
      status: session.status,
      currentStage: session.currentStage,
      currentMessage: session.currentMessage,
      currentRequest: session.currentRequest,
      history: session.history,
    };
  }

  private describeCommand(command: number, fieldType: number): string {
    switch (command) {
      case COMANDO.OBTEM_CAMPO:
      case COMANDO.COLETA_CARTAO_DIGITADO:
      case COMANDO.COLETA_SENHA:
      case COMANDO.COLETA_DADOS_CHEQUE:
        return `CliSiTef solicitou campo ${fieldType}`;
      case COMANDO.EXIBE_MENU:
        return 'CliSiTef solicitou escolha de menu';
      case COMANDO.CONFIRMA_DADOS:
        return 'CliSiTef solicitou confirmacao de dados';
      case COMANDO.IMPRIME_COMPROVANTE:
        return 'CliSiTef enviou comprovante';
      case COMANDO.MENSAGEM_AGUARDE:
        return 'Aguarde...';
      default:
        return `Comando CliSiTef ${command}`;
    }
  }

  private criarResultadoErro(codigo: number, undoResult?: UndoAttemptResult | null): TransacaoTefResult {
    const baseMessage = this.getMensagemErroCodigo(codigo);
    const undoMessage = undoResult?.attempted ? ` ${undoResult.message}` : '';
    return {
      sucesso: false,
      codigo,
      mensagem: `${baseMessage}${undoMessage}`.trim(),
      sessionId: this.currentSession?.sessionId,
      dados: undoResult?.attempted
        ? {
            desfazimentoTentado: undoResult.attempted,
            desfazimentoSucesso: undoResult.success,
            desfazimentoMensagem: undoResult.message,
          }
        : undefined,
    };
  }

  private async tryUndoIfRequired(codigo: number, cupomFiscal: string): Promise<UndoAttemptResult | null> {
    if (codigo !== CODIGO_RETORNO.TIMEOUT && codigo !== CODIGO_RETORNO.ERRO_GENERICO) {
      return null;
    }
    return await this.tryUndoTransaction(cupomFiscal, codigo === CODIGO_RETORNO.TIMEOUT ? 'timeout' : 'erro_generico');
  }

  private async tryUndoTransaction(
    cupomFiscal: string,
    reason: string
  ): Promise<UndoAttemptResult> {
    try {
      await this.confirmarTransacao(false, cupomFiscal);
      return {
        attempted: true,
        success: true,
        message: `Desfazimento automatico enviado ao SiTef (${reason}).`,
      };
    } catch (error) {
      return {
        attempted: true,
        success: false,
        message:
          (error as Error).message ||
          `Falha ao enviar desfazimento automatico ao SiTef (${reason}).`,
      };
    }
  }

  private getMensagemErroConfiguracao(codigo: number): string {
    const mensagens: Record<number, string> = {
      1: 'Endereco IP invalido ou nao resolvido',
      2: 'Codigo da loja invalido',
      3: 'Codigo de terminal invalido',
      6: 'Erro na inicializacao do TCP/IP',
      7: 'Falta de memoria',
      8: 'CliSiTef nao encontrada ou com problemas',
      9: 'Configuracao de servidores excedida',
      10: 'Erro de acesso na pasta CliSiTef',
      11: 'Dados invalidos passados pela automacao',
      12: 'Modo seguro nao ativo',
      13: 'Caminho DLL invalido',
    };
    return mensagens[codigo] || `Erro desconhecido: ${codigo}`;
  }

  private getMensagemErroCodigo(codigo: number): string {
    const mensagens: Record<number, string> = {
      [CODIGO_RETORNO.ERRO_SEM_CONEXAO]: 'Sem conexao com servidor SiTef',
      [CODIGO_RETORNO.CANCELADO_USUARIO]: 'Transacao cancelada pelo operador',
      [CODIGO_RETORNO.TIMEOUT]: 'Timeout de comunicacao',
      [CODIGO_RETORNO.ERRO_PARAMETROS]: 'Parametros invalidos',
      [CODIGO_RETORNO.ERRO_GENERICO]: 'Erro generico',
    };
    return mensagens[codigo] || `Erro ${codigo}`;
  }

  private getDataFiscal(): string {
    const now = new Date();
    const dia = String(now.getDate()).padStart(2, '0');
    const mes = String(now.getMonth() + 1).padStart(2, '0');
    const ano = String(now.getFullYear());
    return `${ano}${mes}${dia}`;
  }

  private getHoraFiscal(): string {
    const now = new Date();
    const hora = String(now.getHours()).padStart(2, '0');
    const min = String(now.getMinutes()).padStart(2, '0');
    const seg = String(now.getSeconds()).padStart(2, '0');
    return `${hora}${min}${seg}`;
  }
}

import { getCliSitefMockService } from './CliSitefMockService';

let cliSitefServiceInstance: CliSitefService | null = null;
let cliSitefRuntimeOverride: CliSitefRuntimeOverride | null = null;
let cliSitefConfigSignature: string | null = null;

const normalizeRuntimeText = (value: unknown): string | undefined => {
  if (value === undefined || value === null) return undefined;
  const normalized = String(value).trim();
  return normalized || undefined;
};

const buildCliSitefConfig = (): CliSitefConfig => {
  const dllPath =
    normalizeRuntimeText(cliSitefRuntimeOverride?.dllPath) ||
    normalizeRuntimeText(process.env.CLISITEF_DLL_PATH) ||
    path.join('d:', 'Backup-VRsystem', 'clisitefwin32', 'CliSiTef32I.dll');

  return {
    dllPath,
    ipServidor:
      normalizeRuntimeText(cliSitefRuntimeOverride?.ipServidor) ||
      normalizeRuntimeText(process.env.SITEF_IP) ||
      '127.0.0.1',
    codigoLoja:
      normalizeRuntimeText(cliSitefRuntimeOverride?.codigoLoja) ||
      normalizeRuntimeText(process.env.SITEF_CODIGO_LOJA) ||
      '00000000',
    codigoTerminal:
      normalizeRuntimeText(cliSitefRuntimeOverride?.codigoTerminal) ||
      normalizeRuntimeText(process.env.SITEF_TERMINAL) ||
      'SW000001',
    parametrosAdicionais:
      normalizeRuntimeText(cliSitefRuntimeOverride?.parametrosAdicionais) ||
      normalizeRuntimeText(process.env.SITEF_PARAMS_ADICIONAIS),
  };
};

const computeConfigSignature = (config: CliSitefConfig): string =>
  JSON.stringify({
    dllPath: config.dllPath,
    ipServidor: config.ipServidor,
    codigoLoja: config.codigoLoja,
    codigoTerminal: config.codigoTerminal,
    parametrosAdicionais: config.parametrosAdicionais || '',
  });

export function setCliSitefRuntimeConfigOverride(override: CliSitefRuntimeOverride | null): void {
  cliSitefRuntimeOverride = override ? { ...override } : null;
  cliSitefServiceInstance = null;
  cliSitefConfigSignature = null;
}

export function applyCliSitefOperationalSettings(settings: Record<string, unknown> | null | undefined): void {
  if (!settings) {
    setCliSitefRuntimeConfigOverride(null);
    return;
  }

  setCliSitefRuntimeConfigOverride({
    dllPath: normalizeRuntimeText(settings.tefCliSitefDllPath),
    ipServidor: normalizeRuntimeText(settings.tefSitefIp),
    codigoLoja: normalizeRuntimeText(settings.tefSitefCodigoLoja),
    codigoTerminal: normalizeRuntimeText(settings.tefSitefTerminal),
    parametrosAdicionais: normalizeRuntimeText(settings.tefSitefParametrosAdicionais),
  });
}

export function getCliSitefRuntimeInfo() {
  const mode = process.env.CLISITEF_MODE || 'real';
  return {
    mode,
    usingOverride: Boolean(cliSitefRuntimeOverride),
    config: buildCliSitefConfig(),
  };
}

export function getCliSitefService(): CliSitefService | any {
  const mode = process.env.CLISITEF_MODE || 'real';
  const allowFallbackToMock = ['1', 'true', 'yes', 'on'].includes(
    String(process.env.CLISITEF_FALLBACK_TO_MOCK || 'true').trim().toLowerCase()
  );

  if (mode === 'mock') {
    console.log('[CliSiTef] Modo MOCK ativado - usando simulacao sem servidor SiTef');
    return getCliSitefMockService();
  }

  const config = buildCliSitefConfig();
  const signature = computeConfigSignature(config);

  if (!cliSitefServiceInstance || cliSitefConfigSignature !== signature) {
    cliSitefConfigSignature = signature;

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
