import fs from 'fs';
import https from 'https';
import crypto from 'crypto';
import QRCode from 'qrcode';
import {
  IPixProvider,
  InitiatePaymentRequest,
  InitiatePaymentResponse,
  QueryPaymentResponse,
  CancelPaymentRequest,
  CancelPaymentResponse,
  PaymentStatus,
} from './PaymentGateway';

interface BradescoPixTransaction {
  id: string;
  providerTransactionId: string;
  orderId: string;
  amount: number;
  qrCode?: string;
  qrCodeBase64?: string;
  status: PaymentStatus;
  expiresAt: Date;
  createdAt: Date;
  lastMessage?: string;
}

type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

class BradescoHttpError extends Error {
  statusCode: number;
  responseBody: string;

  constructor(statusCode: number, responseBody: string) {
    super(`Bradesco PIX HTTP ${statusCode}: ${responseBody || 'erro sem detalhes'}`);
    this.name = 'BradescoHttpError';
    this.statusCode = statusCode;
    this.responseBody = responseBody;
  }
}

export class BradescoPixProvider implements IPixProvider {
  private readonly transactions = new Map<string, BradescoPixTransaction>();
  private readonly providerToInternal = new Map<string, string>();
  private accessToken: string | null = null;
  private tokenExpiresAt = 0;

  private readonly baseUrl = (process.env.BRADESCO_PIX_BASE_URL || '').trim();
  private readonly oauthUrl = (process.env.BRADESCO_PIX_OAUTH_URL || '').trim();
  private readonly oauthPath = (process.env.BRADESCO_PIX_OAUTH_PATH || '/oauth/token').trim();
  private readonly clientId = (process.env.BRADESCO_PIX_CLIENT_ID || '').trim();
  private readonly clientSecret = (process.env.BRADESCO_PIX_CLIENT_SECRET || '').trim();
  private readonly pixKey = (process.env.BRADESCO_PIX_KEY || '').trim();
  private readonly scope = (process.env.BRADESCO_PIX_SCOPE || 'cob.write cob.read').trim();
  private readonly developmentKey = (process.env.BRADESCO_PIX_DEVELOPMENT_KEY || '').trim();
  private readonly developmentKeyHeaderName = (process.env.BRADESCO_PIX_DEVELOPMENT_KEY_HEADER || 'x-developer-application-key').trim();
  private readonly developmentKeyQueryName = (process.env.BRADESCO_PIX_DEVELOPMENT_KEY_QUERY || '').trim();
  private readonly createChargePath = (process.env.BRADESCO_PIX_CREATE_CHARGE_PATH || '/v2/cob').trim();
  private readonly createChargeMethod = ((process.env.BRADESCO_PIX_CREATE_CHARGE_METHOD || 'PUT').trim().toUpperCase() as HttpMethod);
  private readonly queryChargePath = (process.env.BRADESCO_PIX_QUERY_CHARGE_PATH || '/v2/cob').trim();
  private readonly queryPixByTxidPath = (process.env.BRADESCO_PIX_QUERY_PIX_BY_TXID_PATH || '/v2/pix').trim();
  private readonly refundPathTemplate = (process.env.BRADESCO_PIX_REFUND_PATH || '/v2/pix/{e2eid}/devolucao/{id}').trim();
  private readonly qrcodePathTemplate = (process.env.BRADESCO_PIX_QRCODE_PATH || '/v2/loc/{id}/qrcode').trim();
  private readonly timeoutMs = Number(process.env.BRADESCO_PIX_TIMEOUT_MS || 15000);
  private readonly certPath = (process.env.BRADESCO_PIX_CERT_PATH || '').trim();
  private readonly keyPath = (process.env.BRADESCO_PIX_KEY_PATH || '').trim();
  private readonly pfxPath = (process.env.BRADESCO_PIX_PFX_PATH || '').trim();
  private readonly pfxPassphrase = (process.env.BRADESCO_PIX_PFX_PASSPHRASE || '').trim();
  private readonly caPath = (process.env.BRADESCO_PIX_CA_PATH || '').trim();
  private readonly sandboxStrict = (process.env.BRADESCO_PIX_SANDBOX_STRICT || '').trim().toLowerCase() === 'true'
    || this.baseUrl.includes('openapisandbox.prebanco.com.br');
  private readonly sandboxExpectedTxid = (process.env.BRADESCO_PIX_SANDBOX_TXID || '123').trim();
  private readonly sandboxExpectedOriginal = (process.env.BRADESCO_PIX_SANDBOX_VALOR_ORIGINAL || '1.00').trim();
  private readonly sandboxExpectedSolicitacao = (process.env.BRADESCO_PIX_SANDBOX_SOLICITACAO || 'Teste do Revisar').trim();
  private readonly sandboxExpectedExpiracao = Number(process.env.BRADESCO_PIX_SANDBOX_EXPIRACAO || 3600);
  private readonly sandboxExpectedKey = (process.env.BRADESCO_PIX_SANDBOX_KEY || '').trim();

  constructor() {
    if (!this.baseUrl || !this.oauthUrl || !this.clientId || !this.clientSecret || !this.pixKey) {
      throw new Error(
        'Configuracao PIX Bradesco incompleta (BRADESCO_PIX_BASE_URL, BRADESCO_PIX_OAUTH_URL, BRADESCO_PIX_CLIENT_ID, BRADESCO_PIX_CLIENT_SECRET, BRADESCO_PIX_KEY)'
      );
    }
  }

  async initiatePayment(request: InitiatePaymentRequest): Promise<InitiatePaymentResponse> {
    const generatedTxid = this.buildProviderTransactionId(request.orderId);
    const providerTxidCandidate =
      this.sandboxStrict && this.createChargeMethod === 'PUT'
        ? this.sandboxExpectedTxid
        : generatedTxid;
    const expiresSeconds = this.sandboxStrict ? this.sandboxExpectedExpiracao : 15 * 60;
    const expiresAt = new Date(Date.now() + expiresSeconds * 1000);

    let payload: any = {
      calendario: { expiracao: expiresSeconds },
      valor: { original: request.amount.toFixed(2), modalidadeAlteracao: 0 },
      chave: this.sandboxExpectedKey || this.pixKey,
      solicitacaoPagador: request.description || `Pedido ${request.orderId}`,
    };

    if (this.sandboxStrict) {
      payload = {
        calendario: { expiracao: this.sandboxExpectedExpiracao },
        valor: { original: this.sandboxExpectedOriginal, modalidadeAlteracao: 0 },
        chave: this.sandboxExpectedKey || this.pixKey,
        solicitacaoPagador: this.sandboxExpectedSolicitacao,
      };
    }

    const createUrl =
      this.createChargeMethod === 'POST'
        ? `${this.baseUrl}${this.createChargePath}`
        : `${this.baseUrl}${this.queryChargePath}/${providerTxidCandidate}`;

    let created: any;
    try {
      created = await this.requestJson<any>({
        method: this.createChargeMethod,
        url: createUrl,
        body: payload,
        auth: true,
      });
    } catch (error) {
      if (!(error instanceof BradescoHttpError) || error.statusCode !== 422 || !this.sandboxStrict) {
        throw error;
      }

      const retryPayload = {
        calendario: { expiracao: this.sandboxExpectedExpiracao },
        valor: { original: this.sandboxExpectedOriginal, modalidadeAlteracao: 0 },
        chave: this.sandboxExpectedKey || this.pixKey,
        solicitacaoPagador: this.sandboxExpectedSolicitacao,
      };
      created = await this.requestJson<any>({
        method: this.createChargeMethod,
        url: createUrl,
        body: retryPayload,
        auth: true,
      });
    }

    const providerTransactionIdFromCreate =
      typeof created?.txid === 'string' && created.txid.trim()
        ? created.txid.trim()
        : providerTxidCandidate;

    const qrCode = this.extractQrCodeValue(created);
    const locId = this.extractLocationId(created);
    let qrCodeFromLocation = qrCode;

    if (!qrCodeFromLocation && locId) {
      const locationResponse = await this.requestJson<any>({
        method: 'GET',
        url: `${this.baseUrl}${this.qrcodePathTemplate.replace('{id}', String(locId))}`,
        auth: true,
      });
      qrCodeFromLocation = this.extractQrCodeValue(locationResponse);
    }

    const providerTransactionIdFromQr = this.extractTxidFromQrCodePayload(qrCodeFromLocation);
    // Importante: o txid oficial da cobrança vem do create (created.txid).
    // O valor extraído do payload QR (/qr/v2/...) pode não representar o txid consultável.
    const providerTransactionId = (
      providerTransactionIdFromCreate ||
      providerTransactionIdFromQr ||
      providerTxidCandidate
    ).trim();
    const transactionId = `pix_${providerTransactionId}`;

    const qrCodeBase64 = qrCodeFromLocation
      ? await QRCode.toDataURL(qrCodeFromLocation, {
          errorCorrectionLevel: 'M',
          margin: 1,
          width: 300,
        })
      : undefined;

    const transaction: BradescoPixTransaction = {
      id: transactionId,
      providerTransactionId,
      orderId: request.orderId,
      amount: request.amount,
      qrCode: qrCodeFromLocation,
      qrCodeBase64,
      status: PaymentStatus.PENDING,
      expiresAt,
      createdAt: new Date(),
      lastMessage: 'QR Code gerado. Aguardando pagamento...',
    };

    this.transactions.set(transactionId, transaction);
    this.providerToInternal.set(providerTransactionId, transactionId);

    return {
      transactionId,
      providerTransactionId,
      status: PaymentStatus.PENDING,
      qrCode: qrCodeFromLocation,
      qrCodeBase64,
      expiresAt,
      message: transaction.lastMessage,
    };
  }

  async queryPayment(transactionId: string): Promise<QueryPaymentResponse> {
    const tracked = this.resolveTrackedTransaction(transactionId);
    const providerTransactionId = this.normalizeProviderTransactionId(
      tracked?.providerTransactionId || transactionId
    );
    const trackedBase: BradescoPixTransaction = tracked || {
      id: transactionId.startsWith('pix_') ? transactionId : `pix_${providerTransactionId}`,
      providerTransactionId,
      orderId: '',
      amount: 0,
      status: PaymentStatus.PENDING,
      expiresAt: new Date(Date.now() + 15 * 60 * 1000),
      createdAt: new Date(),
    };

    // Blindagem: nunca consultar Bradesco com txid inválido (ex.: ecommerce_<orderId>).
    // Isso evita HTTP 400 por schema de txid e mantém o polling saudável até achar
    // a referência bancária correta.
    if (!/^[a-zA-Z0-9]{26,35}$/.test(providerTransactionId)) {
      trackedBase.status = PaymentStatus.PENDING;
      trackedBase.lastMessage = 'Aguardando confirmação do pagamento PIX.';
      this.transactions.set(trackedBase.id, trackedBase);
      return {
        transactionId: trackedBase.id,
        status: trackedBase.status,
        message: trackedBase.lastMessage,
      };
    }

    try {
      const response = await this.requestJson<any>({
        method: 'GET',
        url: `${this.baseUrl}${this.queryChargePath}/${providerTransactionId}`,
        auth: true,
      });

      let status = this.mapBradescoStatusToPaymentStatus(response);
      let message = this.extractStatusMessage(response, status);

      if (status === PaymentStatus.PENDING) {
        const settledViaPixList = await this.tryResolveSettlementByPixList(providerTransactionId);
        if (settledViaPixList) {
          status = PaymentStatus.APPROVED;
          message = 'Pagamento aprovado';
        }
      }

      trackedBase.status = status;
      trackedBase.lastMessage = message;
      if (!trackedBase.qrCode) {
        trackedBase.qrCode = this.extractQrCodeValue(response) || trackedBase.qrCode;
      }
      this.transactions.set(trackedBase.id, trackedBase);
      this.providerToInternal.set(providerTransactionId, trackedBase.id);

      return {
        transactionId: trackedBase.id,
        status,
        message,
      };
    } catch (error) {
      if (error instanceof BradescoHttpError) {
        const bodyText = String(error.responseBody || '').toLowerCase();
        const isNotFoundTxid =
          error.statusCode === 404 &&
          (bodyText.includes('naoencontrado') ||
            bodyText.includes('não encontrado') ||
            bodyText.includes('nao encontrado') ||
            bodyText.includes('txid'));

        if (isNotFoundTxid) {
          trackedBase.status = PaymentStatus.PENDING;
          trackedBase.lastMessage = 'Aguardando confirmação do pagamento PIX.';
          this.transactions.set(trackedBase.id, trackedBase);
          return {
            transactionId: trackedBase.id,
            status: trackedBase.status,
            message: trackedBase.lastMessage,
          };
        }
      }

      return {
        transactionId: trackedBase.id,
        status: trackedBase.status,
        message: (error as Error).message || trackedBase.lastMessage || 'Falha ao consultar PIX Bradesco',
      };
    }
  }

  private async tryResolveSettlementByPixList(providerTransactionId: string): Promise<boolean> {
    try {
      const url = new URL(`${this.baseUrl}${this.queryPixByTxidPath}`);
      url.searchParams.set('txid', providerTransactionId);
      const response = await this.requestJson<any>({
        method: 'GET',
        url: url.toString(),
        auth: true,
      });
      return this.hasPixSettlementRecursive(response);
    } catch {
      return false;
    }
  }

  async cancelPayment(request: CancelPaymentRequest): Promise<CancelPaymentResponse> {
    const tracked = this.resolveTrackedTransaction(request.transactionId);
    const providerTransactionId = this.normalizeProviderTransactionId(request.transactionId);
    const trackedBase: BradescoPixTransaction = tracked || {
      id: request.transactionId.startsWith('pix_') ? request.transactionId : `pix_${providerTransactionId}`,
      providerTransactionId,
      orderId: request.orderId,
      amount: 0,
      status: PaymentStatus.PENDING,
      expiresAt: new Date(Date.now() + 15 * 60 * 1000),
      createdAt: new Date(),
    };

    if (!tracked) {
      this.transactions.set(trackedBase.id, trackedBase);
      this.providerToInternal.set(providerTransactionId, trackedBase.id);
    }

    const remoteStatus = await this.queryPayment(trackedBase.id).catch(() => null);
    if (remoteStatus?.status === PaymentStatus.APPROVED) {
      const refund: { success: boolean; message: string; cancellationId?: string } = await this.refundApprovedPix(
        trackedBase.providerTransactionId,
        request.amount
      ).catch((error) => ({
        success: false,
        message: (error as Error).message || 'Falha ao solicitar devolucao PIX no banco.',
      }));
      if (refund.success) {
        trackedBase.status = PaymentStatus.CANCELED;
        trackedBase.lastMessage = refund.message || 'Devolucao PIX solicitada ao banco';
        this.transactions.set(trackedBase.id, trackedBase);
        return {
          success: true,
          message: trackedBase.lastMessage,
          cancellationId: refund.cancellationId,
        };
      }
      trackedBase.status = PaymentStatus.APPROVED;
      trackedBase.lastMessage = refund.message || remoteStatus.message || 'Pagamento aprovado sem devolucao concluida.';
      this.transactions.set(trackedBase.id, trackedBase);
      return {
        success: false,
        message: trackedBase.lastMessage,
      };
    }
    if (remoteStatus?.status === PaymentStatus.ERROR && /nao encontrada|não encontrada/i.test(String(remoteStatus.message || ''))) {
      return { success: false, message: 'Transacao PIX nao encontrada' };
    }

    // Fallback defensivo aplicado apenas para e-commerce/site publico.
    if (this.shouldApplyEcommerceFallback(request)) {
      try {
        const chargeSnapshot = await this.requestJson<any>({
          method: 'GET',
          url: `${this.baseUrl}${this.queryChargePath}/${trackedBase.providerTransactionId}`,
          auth: true,
        });
        const chargeSettled = this.hasPixSettlementRecursive(chargeSnapshot);
        if (chargeSettled) {
          const refund: { success: boolean; message: string; cancellationId?: string } = await this.refundApprovedPix(
            trackedBase.providerTransactionId,
            request.amount
          ).catch((error) => ({
            success: false,
            message: (error as Error).message || 'Falha ao solicitar devolucao PIX no banco.',
          }));
          if (refund.success) {
            trackedBase.status = PaymentStatus.CANCELED;
            trackedBase.lastMessage = refund.message || 'Devolucao PIX solicitada ao banco';
            this.transactions.set(trackedBase.id, trackedBase);
            return {
              success: true,
              message: trackedBase.lastMessage,
              cancellationId: refund.cancellationId,
            };
          }
          trackedBase.status = PaymentStatus.APPROVED;
          trackedBase.lastMessage = refund.message || 'Pagamento aprovado sem devolucao concluida.';
          this.transactions.set(trackedBase.id, trackedBase);
          return {
            success: false,
            message: trackedBase.lastMessage,
          };
        }
      } catch {
        // segue fluxo normal
      }
    }

    if (trackedBase.status === PaymentStatus.APPROVED) {
      return {
        success: false,
        message: 'Pagamento ja aprovado. Use processo de estorno.',
      };
    }

    try {
      await this.requestJson({
        method: 'PATCH',
        url: `${this.baseUrl}${this.queryChargePath}/${trackedBase.providerTransactionId}`,
        body: {
          status: 'REMOVIDA_PELO_USUARIO_RECEBEDOR',
        },
        auth: true,
      });
    } catch {
      // Alguns provedores nao suportam cancelamento de cobranca PIX por PATCH.
      // Mesmo assim atualizamos estado local para bloquear reutilizacao.
    }

    trackedBase.status = PaymentStatus.CANCELED;
    trackedBase.lastMessage = 'Cobranca PIX cancelada (sem liquidacao confirmada).';
    this.transactions.set(trackedBase.id, trackedBase);

    return {
      success: true,
      message: 'Cobranca PIX cancelada (sem liquidacao).',
    };
  }

  async isQrCodeValid(transactionId: string): Promise<boolean> {
    const tracked = this.resolveTrackedTransaction(transactionId);
    if (!tracked) return false;
    return tracked.status === PaymentStatus.PENDING && new Date() <= tracked.expiresAt;
  }

  async handlePixConfirmation(providerTransactionId: string): Promise<void> {
    const txid = providerTransactionId.startsWith('pix_')
      ? providerTransactionId.slice(4)
      : providerTransactionId;
    const internalId = this.providerToInternal.get(txid) || (providerTransactionId.startsWith('pix_') ? providerTransactionId : `pix_${txid}`);
    const tracked = this.transactions.get(internalId);
    if (!tracked) return;
    tracked.status = PaymentStatus.APPROVED;
    tracked.lastMessage = 'Pagamento confirmado via webhook PIX';
    this.transactions.set(internalId, tracked);
  }

  private resolveTrackedTransaction(transactionId: string): BradescoPixTransaction | null {
    const direct = this.transactions.get(transactionId);
    if (direct) return direct;
    const providerTxid = this.normalizeProviderTransactionId(transactionId);
    const internalId = this.providerToInternal.get(providerTxid);
    if (!internalId) return null;
    return this.transactions.get(internalId) || null;
  }

  private normalizeProviderTransactionId(transactionId: string): string {
    const normalized = String(transactionId || '').trim();
    return normalized.startsWith('pix_') ? normalized.slice(4) : normalized;
  }

  private async refundApprovedPix(providerTransactionId: string, amountOverride?: number): Promise<{
    success: boolean;
    message: string;
    cancellationId?: string;
  }> {
    const charge = await this.requestJson<any>({
      method: 'GET',
      url: `${this.baseUrl}${this.queryChargePath}/${providerTransactionId}`,
      auth: true,
    });

    const pixArray = Array.isArray(charge?.pix) ? charge.pix : [];
    const pixPaid = pixArray.find((entry: any) => entry && typeof entry === 'object') || null;
    const e2eId = String(pixPaid?.endToEndId || '').trim();
    const amountRaw = pixPaid?.valor ?? charge?.valor?.original;
    const paidAmount = Number(String(amountRaw || '0').replace(',', '.'));
    const requestedAmount = Number(amountOverride || 0);
    const amount = Number.isFinite(requestedAmount) && requestedAmount > 0
      ? Number(requestedAmount.toFixed(2))
      : paidAmount;

    if (!e2eId) {
      return {
        success: false,
        message: 'Nao foi possivel identificar endToEndId para devolucao PIX.',
      };
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      return {
        success: false,
        message: 'Nao foi possivel identificar valor valido para devolucao PIX.',
      };
    }
    if (Number.isFinite(paidAmount) && paidAmount > 0 && amount > paidAmount) {
      return {
        success: false,
        message: `Valor solicitado para devolucao (${amount.toFixed(2)}) excede o valor pago (${paidAmount.toFixed(2)}).`,
      };
    }

    const refundId = `r${Date.now().toString(36).slice(-10)}`.slice(0, 35);
    const refundPath = this.refundPathTemplate
      .replace('{e2eid}', encodeURIComponent(e2eId))
      .replace('{id}', encodeURIComponent(refundId));

    const refundResp = await this.requestJson<any>({
      method: 'PUT',
      url: `${this.baseUrl}${refundPath}`,
      body: {
        valor: amount.toFixed(2),
      },
      auth: true,
    });

    const status = String(refundResp?.status || '').toUpperCase();
    const isAccepted = status === 'EM_PROCESSAMENTO' || status === 'DEVOLVIDO' || status === 'EMPROCESSAMENTO';
    if (!isAccepted) {
      return {
        success: false,
        message: `Devolucao PIX nao confirmada pelo banco (status: ${status || 'desconhecido'}).`,
      };
    }

    return {
      success: true,
      cancellationId: String(refundResp?.id || refundId),
      message:
        status === 'DEVOLVIDO'
          ? `PIX devolvido ao cliente (${amount.toFixed(2)}).`
          : `Devolucao PIX em processamento no banco (${amount.toFixed(2)}).`,
    };
  }

  private buildProviderTransactionId(orderId: string): string {
    const configuredPrefix = (process.env.PIX_TXID_PREFIX || '').trim();
    const prefix = configuredPrefix
      .replace(/[^a-zA-Z0-9]/g, '')
      .toLowerCase()
      .slice(0, 10);
    const cleanedOrder = orderId.replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
    const random = crypto.randomBytes(8).toString('hex');
    const raw = `${prefix}${cleanedOrder}${random}`.slice(0, 35);
    return raw || crypto.randomBytes(16).toString('hex').slice(0, 35);
  }

  private async getAccessToken(): Promise<string> {
    const now = Date.now();
    if (this.accessToken && now < this.tokenExpiresAt - 30_000) {
      return this.accessToken;
    }

    const tokenUrl = this.buildOAuthUrl();
    let tokenResp: any = null;
    let lastError: unknown = null;

    const buildTokenBody = (withClientCredentials: boolean, withScope: boolean): string => {
      const params: string[] = ['grant_type=client_credentials'];
      if (withScope && this.scope) {
        params.push(`scope=${encodeURIComponent(this.scope)}`);
      }
      if (withClientCredentials) {
        params.push(`client_id=${encodeURIComponent(this.clientId)}`);
        params.push(`client_secret=${encodeURIComponent(this.clientSecret)}`);
      }
      return params.join('&');
    };

    // Ordem resiliente para sandbox/producao:
    // 1) body credentials sem scope
    // 2) body credentials com scope (quando configurado)
    // 3) basic auth sem scope
    // 4) basic auth com scope (quando configurado)
    const authHeader = Buffer.from(`${this.clientId}:${this.clientSecret}`).toString('base64');
    const developmentHeaders = this.buildDevelopmentKeyHeaders();
    const attempts: Array<{
      headers: Record<string, string>;
      body: string;
    }> = [
      {
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', ...developmentHeaders },
        body: buildTokenBody(true, false),
      },
    ];

    if (this.scope) {
      attempts.push({
          headers: { 'Content-Type': 'application/x-www-form-urlencoded', ...developmentHeaders },
        body: buildTokenBody(true, true),
      });
    }

    attempts.push({
      headers: {
        Authorization: `Basic ${authHeader}`,
        'Content-Type': 'application/x-www-form-urlencoded',
        ...developmentHeaders,
      },
      body: buildTokenBody(false, false),
    });

    if (this.scope) {
      attempts.push({
        headers: {
          Authorization: `Basic ${authHeader}`,
          'Content-Type': 'application/x-www-form-urlencoded',
          ...developmentHeaders,
        },
        body: buildTokenBody(false, true),
      });
    }

    for (const attempt of attempts) {
      try {
        tokenResp = await this.requestJson<any>({
          method: 'POST',
          url: tokenUrl,
          headers: attempt.headers,
          bodyRaw: attempt.body,
          auth: false,
        });
        if (tokenResp?.access_token) {
          break;
        }
      } catch (error) {
        lastError = error;
      }
    }

    const token = tokenResp?.access_token;
    const expiresIn = Number(tokenResp?.expires_in || 300);
    if (!token) {
      if (lastError instanceof Error && lastError.message) {
        throw new Error(`Nao foi possivel obter access_token do Bradesco PIX: ${lastError.message}`);
      }
      throw new Error('Nao foi possivel obter access_token do Bradesco PIX');
    }

    this.accessToken = token;
    this.tokenExpiresAt = Date.now() + expiresIn * 1000;
    return token;
  }

  private buildOAuthUrl(): string {
    const url = new URL(this.oauthUrl);
    if (url.pathname && url.pathname !== '/') {
      return url.toString();
    }
    const normalizedPath = this.oauthPath.startsWith('/') ? this.oauthPath : `/${this.oauthPath}`;
    url.pathname = normalizedPath;
    if (this.developmentKey && this.developmentKeyQueryName) {
      url.searchParams.set(this.developmentKeyQueryName, this.developmentKey);
    }
    return url.toString();
  }

  private buildDevelopmentKeyHeaders(): Record<string, string> {
    if (!this.developmentKey) return {};
    const headerName = this.developmentKeyHeaderName || 'x-developer-application-key';
    return { [headerName]: this.developmentKey };
  }

  private getTlsOptions(): https.RequestOptions {
    const options: https.RequestOptions = {};

    if (this.pfxPath) {
      options.pfx = fs.readFileSync(this.pfxPath);
      if (this.pfxPassphrase) options.passphrase = this.pfxPassphrase;
    } else {
      if (this.certPath) options.cert = fs.readFileSync(this.certPath);
      if (this.keyPath) options.key = fs.readFileSync(this.keyPath);
    }

    if (this.caPath) {
      options.ca = fs.readFileSync(this.caPath);
    }

    return options;
  }

  private async requestJson<T>(args: {
    method: HttpMethod;
    url: string;
    body?: unknown;
    bodyRaw?: string;
    headers?: Record<string, string>;
    auth: boolean;
  }): Promise<T> {
    const { method, url, body, bodyRaw, headers = {}, auth } = args;
    const endpoint = new URL(url);
    const token = auth ? await this.getAccessToken() : null;
    const serializedBody =
      bodyRaw !== undefined
        ? bodyRaw
        : body !== undefined
          ? JSON.stringify(body)
          : undefined;

    const requestHeaders: Record<string, string> = {
      Accept: 'application/json',
      ...this.buildDevelopmentKeyHeaders(),
      ...headers,
    };

    if (token && !requestHeaders.Authorization) {
      requestHeaders.Authorization = `Bearer ${token}`;
    }

    if (serializedBody !== undefined && !requestHeaders['Content-Type']) {
      requestHeaders['Content-Type'] = 'application/json';
    }
    if (serializedBody !== undefined) {
      requestHeaders['Content-Length'] = String(Buffer.byteLength(serializedBody));
    }

    const options: https.RequestOptions = {
      ...this.getTlsOptions(),
      protocol: endpoint.protocol,
      hostname: endpoint.hostname,
      port: endpoint.port || (endpoint.protocol === 'https:' ? 443 : 80),
      path: `${endpoint.pathname}${endpoint.search}`,
      method,
      headers: requestHeaders,
      timeout: this.timeoutMs,
    };

    const payload = await new Promise<string>((resolve, reject) => {
      const req = https.request(options, (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          const code = res.statusCode || 0;
          if (code < 200 || code >= 300) {
            return reject(new BradescoHttpError(code, text || 'erro sem detalhes'));
          }
          resolve(text);
        });
      });

      req.on('error', reject);
      req.on('timeout', () => {
        req.destroy(new Error(`Timeout ao chamar Bradesco PIX: ${method} ${url}`));
      });

      if (serializedBody !== undefined) req.write(serializedBody);
      req.end();
    });

    if (!payload) return {} as T;
    try {
      return JSON.parse(payload) as T;
    } catch {
      return { raw: payload } as T;
    }
  }

  private extractQrCodeValue(payload: any): string | undefined {
    if (!payload || typeof payload !== 'object') return undefined;
    if (typeof payload.qrCode === 'string' && payload.qrCode.trim()) return payload.qrCode.trim();
    if (typeof payload.imagemQrcode === 'string' && payload.imagemQrcode.trim()) return payload.imagemQrcode.trim();
    if (typeof payload.pixCopiaECola === 'string' && payload.pixCopiaECola.trim()) return payload.pixCopiaECola.trim();
    if (typeof payload.emv === 'string' && payload.emv.trim()) return payload.emv.trim();
    return undefined;
  }

  private extractTxidFromQrCodePayload(qrCode: unknown): string {
    const raw = String(qrCode || '').trim();
    if (!raw) return '';
    const marker = '/qr/v2/';
    const index = raw.indexOf(marker);
    if (index < 0) return '';
    const start = index + marker.length;
    const rest = raw.slice(start);
    const endByField = rest.indexOf('5204');
    const candidate = (endByField >= 0 ? rest.slice(0, endByField) : rest).trim();
    return candidate.replace(/[^a-zA-Z0-9]/g, '').slice(0, 35);
  }

  private extractLocationId(payload: any): string | undefined {
    if (!payload || typeof payload !== 'object') return undefined;
    const loc = payload.loc || payload.location || null;
    if (!loc || typeof loc !== 'object') return undefined;
    if (loc.id !== undefined && loc.id !== null) return String(loc.id);
    return undefined;
  }

  private mapBradescoStatusToPaymentStatus(payload: any): PaymentStatus {
    const statusRaw = String(payload?.status || '').trim().toUpperCase();
    const pixRaw = payload?.pix;
    const pixList = Array.isArray(pixRaw) ? pixRaw : pixRaw ? [pixRaw] : [];
    const hasPixSettlementDeep = this.hasPixSettlementRecursive(payload);
    const hasPixSettlement = pixList.some((entry: any) => {
      if (!entry || typeof entry !== 'object') return false;
      const e2e = String(entry.endToEndId || '').trim();
      const horario = String(entry.horario || '').trim();
      const valor = String(entry.valor || '').trim();
      return Boolean(e2e || horario || valor);
    });

    const approvedLike =
      statusRaw === 'CONCLUIDA' ||
      statusRaw === 'CONCLUIDO' ||
      statusRaw === 'LIQUIDADA' ||
      statusRaw === 'LIQUIDADO' ||
      statusRaw === 'PAGA' ||
      statusRaw === 'PAGO';

    if (approvedLike || hasPixSettlement || hasPixSettlementDeep) return PaymentStatus.APPROVED;
    if (statusRaw === 'ATIVA') return PaymentStatus.PENDING;
    if (statusRaw.startsWith('REMOVIDA')) return PaymentStatus.CANCELED;
    if (statusRaw === 'EXPIRADA') return PaymentStatus.TIMEOUT;
    if (statusRaw === 'NEGADA' || statusRaw === 'RECUSADA') return PaymentStatus.DECLINED;
    if (!statusRaw) return PaymentStatus.PENDING;
    return PaymentStatus.PROCESSING;
  }

  private hasPixSettlementRecursive(payload: unknown): boolean {
    const stack: unknown[] = [payload];
    const visited = new Set<unknown>();
    while (stack.length > 0) {
      const current = stack.pop();
      if (!current || typeof current !== 'object') continue;
      if (visited.has(current)) continue;
      visited.add(current);

      if (Array.isArray(current)) {
        for (const item of current) stack.push(item);
        continue;
      }

      const record = current as Record<string, unknown>;
      const e2e = String(record.endToEndId || '').trim();
      const horario = String(record.horario || '').trim();
      const valor = String(record.valor || '').trim();
      if (e2e || (horario && valor)) return true;

      for (const value of Object.values(record)) stack.push(value);
    }
    return false;
  }

  private shouldApplyEcommerceFallback(request: CancelPaymentRequest): boolean {
    const metadata =
      request?.metadata && typeof request.metadata === 'object' && !Array.isArray(request.metadata)
        ? (request.metadata as Record<string, unknown>)
        : {};
    const source = String(metadata.source || '').trim().toLowerCase();
    const channel = String(metadata.channel || '').trim().toLowerCase();
    return (
      source === 'external_api' ||
      source === 'site_publico' ||
      channel === 'site_publico' ||
      channel === 'ecommerce' ||
      channel === 'site'
    );
  }

  private extractStatusMessage(payload: any, status: PaymentStatus): string {
    const message =
      payload?.mensagem ||
      payload?.message ||
      payload?.statusDescricao ||
      payload?.status;
    if (typeof message === 'string' && message.trim()) return message.trim();
    const defaultMessages: Record<PaymentStatus, string> = {
      [PaymentStatus.PENDING]: 'Aguardando pagamento',
      [PaymentStatus.PROCESSING]: 'Pagamento em processamento',
      [PaymentStatus.APPROVED]: 'Pagamento aprovado',
      [PaymentStatus.DECLINED]: 'Pagamento recusado',
      [PaymentStatus.CANCELED]: 'Pagamento cancelado',
      [PaymentStatus.TIMEOUT]: 'Tempo expirado para pagamento',
      [PaymentStatus.ERROR]: 'Erro no pagamento',
    };
    return defaultMessages[status];
  }
}
