import { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import fs from 'fs';
import path from 'path';
import { PrismaClient } from '@prisma/client';
import { EcommerceService } from '../services/EcommerceService';
import { CustomerAuthService } from '../services/CustomerAuthService';
import { authenticateCustomer } from '../middleware/customerAuth';
import { PublicSiteThemeService } from '../services/PublicSiteThemeService';
import { SettingsService } from '../services/SettingsService';
import { PublicSiteThemeAnalyticsService } from '../services/PublicSiteThemeAnalyticsService';
import { PaymentService } from '../services/payment/PaymentService';
import { PaymentMethod, PaymentStatus } from '../services/payment/PaymentGateway';
import { AccessControlEngine } from '../services/access/AccessControlEngine';

const prisma = new PrismaClient();
const publicPaymentService = new PaymentService();
const publicAccessControl = new AccessControlEngine();
const oauthStateStore = new Map<string, { provider: 'google' | 'facebook' | 'apple'; redirectTo: string; createdAt: number }>();
const OAUTH_STATE_TTL_MS = 10 * 60 * 1000;

// Extensões de tipo para Fastify
declare module 'fastify' {
  interface FastifyRequest {
    customer?: { customerId: string; email: string };
  }
}

/**
 * Rotas públicas da API do Site Público
 * Prefixo: /api/public
 */
export async function publicRoutes(server: FastifyInstance) {
  const sanitizePublicMediaUrl = (value: unknown): string => {
    const raw = String(value || '').trim();
    if (!raw) return '';
    const lower = raw.toLowerCase();
    if (lower.startsWith('blob:')) return '';
    if (lower.startsWith('data:')) return '';
    return raw;
  };

  const sanitizePublicThemePayload = (theme: any, lite = false) => {
    if (!theme || typeof theme !== 'object') return theme;
    const safe = { ...theme } as any;
    // Mantemos logo/elementos de destaque do aquário como vieram do tema
    // para não sumirem quando estiverem em data URL.
    safe.logoUrl = safe.logoUrl;

    // Cortamos apenas mídias pesadas no payload público inicial.
    safe.heroVideoUrl = sanitizePublicMediaUrl(safe.heroVideoUrl);
    safe.heroVideoUrls = Array.isArray(safe.heroVideoUrls)
      ? safe.heroVideoUrls.map((v: unknown) => sanitizePublicMediaUrl(v)).filter(Boolean)
      : [];
    // Mantemos banners como vieram do tema (incluindo data URL),
    // para não quebrar campanhas já cadastradas no admin.
    safe.promoBanners = Array.isArray(safe.promoBanners)
      ? safe.promoBanners
          .map((v: unknown) => String(v || '').trim())
          .filter(Boolean)
          .filter((src: string) => !lite || !src.toLowerCase().startsWith('data:'))
      : [];
    safe.promoBannersMobile = Array.isArray(safe.promoBannersMobile)
      ? safe.promoBannersMobile
          .map((v: unknown) => String(v || '').trim())
          .filter(Boolean)
          .filter((src: string) => !lite || !src.toLowerCase().startsWith('data:'))
      : [];
    // Mantemos ticketImages sem sanitização de data: para não sumir imagem
    // quando o cadastro do ingresso estiver em base64.
    if (Array.isArray(safe.featureCards)) {
      safe.featureCards = safe.featureCards.map((item: any) => ({
        ...item,
        imageUrl:
          lite && String(item?.imageUrl || '').trim().toLowerCase().startsWith('data:')
            ? ''
            : item?.imageUrl || '',
      }));
    }
    if (lite) {
      safe.heroVideoUrl = '';
      safe.heroVideoUrls = [];
    }
    return safe;
  };

  const perfLogPath = path.join(process.cwd(), 'runtime', 'public-api-perf.log');
  const appendPerfFile = (payload: Record<string, unknown>) => {
    try {
      const line = `${new Date().toISOString()} ${JSON.stringify(payload)}\n`;
      fs.mkdirSync(path.dirname(perfLogPath), { recursive: true });
      fs.appendFileSync(perfLogPath, line, 'utf8');
    } catch {
      // evita quebrar rota por falha de I/O de log
    }
  };

  const setNoStore = (reply: FastifyReply) => {
    reply.header('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    reply.header('Pragma', 'no-cache');
    reply.header('Expires', '0');
  };
  const setPublicCache = (reply: FastifyReply, maxAgeSec: number, swrSec: number) => {
    reply.header('Cache-Control', `public, max-age=${maxAgeSec}, stale-while-revalidate=${swrSec}`);
    reply.header('Vary', 'Accept-Encoding');
  };
  const nowMs = () => Date.now();
  const logPerf = (route: string, startedAt: number, extra?: Record<string, unknown>) => {
    const payload = {
      tag: 'PUBLIC_API_PERF',
      route,
      durationMs: nowMs() - startedAt,
      ...(extra || {}),
    };
    server.log.info(payload, '[PUBLIC_API_PERF]');
    appendPerfFile(payload);
  };
  const appendPurchaseIncident = (payload: Record<string, unknown>) => {
    try {
      const logPath = path.join(process.cwd(), 'runtime', 'public-purchase-errors.log');
      const line = `${new Date().toISOString()} ${JSON.stringify(payload)}\n`;
      fs.mkdirSync(path.dirname(logPath), { recursive: true });
      fs.appendFileSync(logPath, line, 'utf8');
    } catch {
      // evita quebrar rota por falha de I/O de log
    }
  };

  const pagbankE2eLogPath = path.join(process.cwd(), 'runtime', 'pagbank-homolog-end2end.jsonl');
  const redactCardFields = (input: any): any => {
    if (input === null || typeof input !== 'object') return input;
    if (Array.isArray(input)) return input.map((item) => redactCardFields(item));
    const obj: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(input)) {
      const lower = key.toLowerCase();
      if (lower === 'security_code' || lower === 'cvv') {
        obj[key] = '***';
        continue;
      }
      if (lower === 'number' && typeof value === 'string') {
        const digits = value.replace(/\D/g, '');
        obj[key] = digits.length >= 4 ? `**** **** **** ${digits.slice(-4)}` : '****';
        continue;
      }
      if (lower === 'authorization' && typeof value === 'string') {
        obj[key] = `${value.slice(0, 16)}...`;
        continue;
      }
      if (lower === 'encrypted' && typeof value === 'string') {
        obj[key] = `${value.slice(0, 12)}...`;
        continue;
      }
      obj[key] = redactCardFields(value);
    }
    return obj;
  };
  const appendPagBankE2eLog = (payload: Record<string, unknown>) => {
    try {
      fs.mkdirSync(path.dirname(pagbankE2eLogPath), { recursive: true });
      const line = `${new Date().toISOString()} ${JSON.stringify(redactCardFields(payload))}\n`;
      fs.appendFileSync(pagbankE2eLogPath, line, 'utf8');
    } catch {
      // nao deve quebrar fluxo de venda
    }
  };

  const cleanExpiredOauthStates = () => {
    const now = Date.now();
    for (const [key, value] of oauthStateStore.entries()) {
      if (now - value.createdAt > OAUTH_STATE_TTL_MS) oauthStateStore.delete(key);
    }
  };

  const getOauthRuntimeConfig = async () => {
    const settings = (await SettingsService.getOperationalSettings()) as Record<string, unknown>;
    const publicSiteBaseUrl = String(
      settings.publicSiteBaseUrl || process.env.PUBLIC_SITE_BASE_URL || 'http://localhost:5174'
    ).replace(/\/+$/, '');
    const publicApiBaseUrl = String(
      settings.publicApiBaseUrl || process.env.PUBLIC_API_BASE_URL || 'http://localhost:3000'
    ).replace(/\/+$/, '');

    return {
      publicSiteBaseUrl,
      publicApiBaseUrl,
      oauthGoogleClientId: String(settings.oauthGoogleClientId || process.env.OAUTH_GOOGLE_CLIENT_ID || '').trim(),
      oauthGoogleClientSecret: String(
        settings.oauthGoogleClientSecret || process.env.OAUTH_GOOGLE_CLIENT_SECRET || ''
      ).trim(),
      oauthFacebookClientId: String(
        settings.oauthFacebookClientId || process.env.OAUTH_FACEBOOK_CLIENT_ID || ''
      ).trim(),
      oauthFacebookClientSecret: String(
        settings.oauthFacebookClientSecret || process.env.OAUTH_FACEBOOK_CLIENT_SECRET || ''
      ).trim(),
      oauthAppleClientId: String(settings.oauthAppleClientId || process.env.OAUTH_APPLE_CLIENT_ID || '').trim(),
      oauthAppleClientSecret: String(
        settings.oauthAppleClientSecret || process.env.OAUTH_APPLE_CLIENT_SECRET || ''
      ).trim(),
    };
  };
  const buildCallbackUrl = (apiBaseUrl: string, provider: 'google' | 'facebook' | 'apple') =>
    `${apiBaseUrl}/api/public/auth/oauth/${provider}/callback`;

  const encodeState = (provider: 'google' | 'facebook' | 'apple', redirectTo: string) => {
    cleanExpiredOauthStates();
    const state = `${provider}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    oauthStateStore.set(state, { provider, redirectTo, createdAt: Date.now() });
    return state;
  };

  const consumeState = (state: string, provider: 'google' | 'facebook' | 'apple') => {
    cleanExpiredOauthStates();
    const found = oauthStateStore.get(state);
    oauthStateStore.delete(state);
    if (!found || found.provider !== provider) return null;
    return found;
  };

  const redirectFrontWithAuth = async (
    reply: any,
    payload: { token: string; customer: unknown },
    redirectTo?: string
  ) => {
    const oauthConfig = await getOauthRuntimeConfig();
    const targetPath = redirectTo && redirectTo.startsWith('/') ? redirectTo : '/login';
    const serializedCustomer = Buffer.from(JSON.stringify(payload.customer), 'utf-8').toString('base64url');
    const url = `${oauthConfig.publicSiteBaseUrl}${targetPath}?oauth=ok&token=${encodeURIComponent(payload.token)}&customer=${encodeURIComponent(serializedCustomer)}`;
    return reply.redirect(url);
  };

  const redirectFrontWithError = async (reply: any, message: string, redirectTo?: string) => {
    const oauthConfig = await getOauthRuntimeConfig();
    const targetPath = redirectTo && redirectTo.startsWith('/') ? redirectTo : '/login';
    const url = `${oauthConfig.publicSiteBaseUrl}${targetPath}?oauth=error&message=${encodeURIComponent(message)}`;
    return reply.redirect(url);
  };

  const normalizePaymentMethod = (raw: string): 'PIX' | 'CREDITO' | 'DEBITO' | null => {
    const value = String(raw || '').trim().toUpperCase();
    if (value === 'PIX') return 'PIX';
    if (value === 'CREDIT' || value === 'CREDITO' || value === 'CREDIT_CARD') return 'CREDITO';
    if (value === 'DEBIT' || value === 'DEBITO') return 'DEBITO';
    return null;
  };

  const normalizeCardGatewayAuthorization = (rawValue: unknown): string => {
    const raw = String(rawValue || '').trim();
    if (!raw) return '';
    const withoutAuthLabel = raw.replace(/^authorization\s*:\s*/i, '').trim();
    const withoutPrefix = withoutAuthLabel.replace(/^bearer\s+/i, '').trim();
    const compact = withoutPrefix.replace(/\s+/g, '');
    if (!compact || compact.includes('*')) return '';
    if (!/^[A-Za-z0-9._:-]+$/.test(compact)) return '';
    const normalized = compact.replace(/^authorization:/i, '').replace(/^bearer/i, '').trim();
    if (!normalized) return '';
    return normalized;
  };

  const getEnabledSiteMethods = async (): Promise<Array<'PIX' | 'CREDITO' | 'DEBITO'>> => {
    const settings = await SettingsService.getOperationalSettings();
    const configured = Array.isArray((settings as any).sitePaymentMethodsEnabled)
      ? (settings as any).sitePaymentMethodsEnabled
      : ['PIX', 'CREDITO', 'DEBITO'];
    const normalized = configured
      .map((entry: string) => normalizePaymentMethod(entry))
      .filter((entry: 'PIX' | 'CREDITO' | 'DEBITO' | null): entry is 'PIX' | 'CREDITO' | 'DEBITO' => !!entry);
    return normalized.length > 0 ? Array.from(new Set(normalized)) : ['PIX', 'CREDITO', 'DEBITO'];
  };

  const getSiteDebit3dsEnabled = async (): Promise<boolean> => {
    const settings = (await SettingsService.getOperationalSettings()) as Record<string, unknown>;
    // Preferimos a chave oficial do painel administrativo.
    const fromSettings = settings.siteCardEnableDebit;
    if (typeof fromSettings === 'boolean') return fromSettings;
    // Compatibilidade retroativa (chave antiga/experimental).
    const fromLegacySettings = settings.siteCardDebit3dsEnabled;
    if (typeof fromLegacySettings === 'boolean') return fromLegacySettings;
    const fromEnv = String(process.env.SITE_ECOM_DEBIT_3DS_ENABLED || '')
      .trim()
      .toLowerCase();
    return fromEnv === '1' || fromEnv === 'true' || fromEnv === 'yes';
  };

  const getSiteCardConfig = async (): Promise<{
    provider: string;
    apiBaseUrl: string;
    merchantId: string;
    terminalId: string;
    apiKey: string;
    webhookSecret: string;
    acquirer: string;
    environment: string;
    authorization: string;
    encryptionKey: string;
    configured: boolean;
  }> => {
    const settings = (await SettingsService.getOperationalSettings()) as Record<string, unknown>;
    const provider = String(settings.siteCardProvider || '').trim();
    const apiBaseUrl = String(settings.siteCardApiBaseUrl || '').trim();
    const merchantId = String(settings.siteCardMerchantId || '').trim();
    const terminalId = String(settings.siteCardTerminalId || '').trim();
    const apiKey = String(settings.siteCardApiKey || '').trim();
    const webhookSecret = String(settings.siteCardWebhookSecret || '').trim();
    const acquirer = String(settings.siteCardAcquirer || '').trim();
    const environment = String(settings.siteCardEnvironment || '').trim().toUpperCase() || 'PRODUCAO';
    const authorization = String(settings.siteCardAuthorization || '').trim();
    const encryptionKey = String(settings.siteCardEncryptionKey || '').trim();
    const configuredLegacy = Boolean(provider && apiBaseUrl && merchantId && terminalId && apiKey);
    // Para PagBank no e-commerce, o fluxo real depende principalmente do token Authorization.
    // Mantemos suporte legado e aceitamos configuracao minima via token para nao bloquear producao.
    const configuredLimberStyle = Boolean(authorization);
    const configured = configuredLegacy || configuredLimberStyle;
    return {
      provider,
      apiBaseUrl,
      merchantId,
      terminalId,
      apiKey,
      webhookSecret,
      acquirer,
      environment,
      authorization,
      encryptionKey,
      configured,
    };
  };

  const resolveSiteCardApiBase = (cardConfig: Awaited<ReturnType<typeof getSiteCardConfig>>): string => {
    const explicit = String(cardConfig.apiBaseUrl || '').trim();
    if (explicit) return explicit.replace(/\/+$/, '');
    return String(cardConfig.environment || '').toUpperCase() === 'PRODUCAO'
      ? 'https://api.pagseguro.com'
      : 'https://sandbox.api.pagseguro.com';
  };

  const onlyDigits = (value: unknown): string => String(value || '').replace(/\D/g, '');
  const toCents = (value: number): number => Math.max(0, Math.round(Number(value || 0) * 100));
  const PENDING_PIX_EXPIRATION_MS = 14 * 60 * 1000;

  const resolvePixPendingDeadline = (order: any): Date => {
    const txList = Array.isArray(order?.Transaction) ? order.Transaction : [];
    const latestPendingPix = txList
      .filter((tx: any) => String(tx?.paymentMethod || '').toUpperCase() === 'PIX')
      .sort(
        (a: any, b: any) =>
          new Date(b?.createdAt || 0).getTime() - new Date(a?.createdAt || 0).getTime()
      )[0];

    const fiscalData =
      latestPendingPix?.fiscalData &&
      typeof latestPendingPix.fiscalData === 'object' &&
      !Array.isArray(latestPendingPix.fiscalData)
        ? (latestPendingPix.fiscalData as Record<string, unknown>)
        : {};
    const expiresAtRaw = String(fiscalData.expiresAt || '').trim();
    if (expiresAtRaw) {
      const parsed = new Date(expiresAtRaw);
      if (!Number.isNaN(parsed.getTime())) return parsed;
    }
    const fallbackBase = new Date(order?.createdAt || Date.now());
    return new Date(fallbackBase.getTime() + PENDING_PIX_EXPIRATION_MS);
  };

  const expireStalePendingCustomerOrder = async (customerOrderRow: any): Promise<any> => {
    if (!customerOrderRow?.Order) return customerOrderRow;
    const order = customerOrderRow.Order;
    const status = String(order.status || '').toUpperCase();
    if (status !== 'PENDING') return customerOrderRow;

    const txList = Array.isArray(order.Transaction) ? order.Transaction : [];
    const hasPendingPix = txList.some(
      (tx: any) =>
        String(tx?.paymentMethod || '').toUpperCase() === 'PIX' &&
        String(tx?.status || '').toUpperCase() !== 'APPROVED'
    );
    if (!hasPendingPix) return customerOrderRow;

    const deadline = resolvePixPendingDeadline(order);
    if (Date.now() < deadline.getTime()) return customerOrderRow;

    await prisma.$transaction(async (txDb) => {
      await txDb.order.update({
        where: { id: order.id },
        data: { status: 'CANCELED' },
      });
      await txDb.transaction.updateMany({
        where: {
          orderId: order.id,
          paymentMethod: 'PIX',
          status: { not: 'APPROVED' },
        },
        data: { status: PaymentStatus.TIMEOUT as any },
      });
    });

    return {
      ...customerOrderRow,
      paymentStatus: customerOrderRow.paymentStatus,
      Order: {
        ...order,
        status: 'CANCELED',
        Transaction: txList.map((tx: any) =>
          String(tx?.paymentMethod || '').toUpperCase() === 'PIX' &&
          String(tx?.status || '').toUpperCase() !== 'APPROVED'
            ? { ...tx, status: PaymentStatus.TIMEOUT }
            : tx
        ),
      },
    };
  };

  const settlePublicOrderAfterApproval = async (
    orderId: string,
    approvedMethod: 'PIX' | 'CREDIT' | 'DEBIT'
  ): Promise<void> => {
    await prisma.$transaction(async (txDb) => {
      const locked = await txDb.order.findUnique({
        where: { id: orderId },
        include: {
          OrderItem: {
            include: {
              Ticket: true,
              TicketInstance: true,
            },
          },
          Transaction: true,
        },
      });
      if (!locked) return;
      if (String(locked.status || '').toUpperCase() !== 'PAID') {
        await txDb.order.update({
          where: { id: locked.id },
          data: { status: 'PAID' },
        });
      }

      await txDb.customerOrder.updateMany({
        where: { orderId: locked.id },
        data: { paymentStatus: PaymentStatus.APPROVED },
      });

      for (const txItem of locked.Transaction) {
        if (String(txItem.paymentMethod || '').toUpperCase() !== approvedMethod) continue;
        const txFiscal =
          txItem.fiscalData && typeof txItem.fiscalData === 'object' && !Array.isArray(txItem.fiscalData)
            ? (txItem.fiscalData as Record<string, unknown>)
            : {};
        await txDb.transaction.update({
          where: { id: txItem.id },
          data: {
            status: 'APPROVED',
            fiscalData: {
              ...txFiscal,
              paymentStatus: PaymentStatus.APPROVED,
              approvedAt: new Date().toISOString(),
            } as any,
          },
        });
      }

      for (const item of locked.OrderItem) {
        if (!item.Ticket) continue;
        const existingCount = (item.TicketInstance || []).filter(
          (instance) => String(instance.status || '').toUpperCase() !== 'INVALID'
        ).length;
        const expectedCount = Math.max(1, Number(item.quantity || 1));
        const missingCount = Math.max(0, expectedCount - existingCount);
        const ticketsPerUnit = Math.max(1, Number(item.Ticket.ticketsPerUnit || 1));

        for (let i = 0; i < missingCount; i++) {
          const instance = await txDb.ticketInstance.create({
            data: {
              orderItemId: item.id,
              status: 'VALID',
              maxUses: ticketsPerUnit,
              usedCount: 0,
            },
          });
          const qrCode = publicAccessControl.generateTicketToken(instance.id);
          await txDb.ticketInstance.update({
            where: { id: instance.id },
            data: { qrCode },
          });
        }
      }
    });
  };

  const chargePublicOrderWithCard = async (params: {
    cardConfig: Awaited<ReturnType<typeof getSiteCardConfig>>;
    orderId: string;
    amount: number;
    paymentMethod: 'CREDIT' | 'DEBIT';
    customerName: string;
    customerEmail: string;
    customerPhone?: string;
    customerDocument?: string;
    cardData: {
      holderName: string;
      encryptedCard?: string;
      number?: string;
      expiryMonth?: string;
      expiryYear?: string;
      cvv?: string;
    };
    card3dsData?: {
      cavv?: string;
      eci?: string;
      xid?: string;
      version?: string;
      dstrans_id?: string;
      status?: string;
    };
  }) => {
    const apiBase = resolveSiteCardApiBase(params.cardConfig);
    const auth = normalizeCardGatewayAuthorization(params.cardConfig.authorization);
    if (!auth) throw new Error('Token de autorizacao do cartao nao configurado.');

    const phoneDigits = onlyDigits(params.customerPhone);
    const localPhone = phoneDigits.startsWith('55') && phoneDigits.length >= 12 ? phoneDigits.slice(2) : phoneDigits;
    const area = localPhone.slice(0, 2) || '11';
    const number = localPhone.slice(2) || '999999999';
    const taxId = onlyDigits(params.customerDocument).slice(0, 14) || undefined;
    if (params.paymentMethod === 'DEBIT' && (!taxId || (taxId.length !== 11 && taxId.length !== 14))) {
      throw new Error('PagBank debito exige CPF/CNPJ valido do titular (11 ou 14 digitos).');
    }
    const expYearRaw = String(params.cardData.expiryYear || '').trim();
    const expYear = expYearRaw.length === 2 ? `20${expYearRaw}` : expYearRaw;
    const paymentType = params.paymentMethod === 'DEBIT' ? 'DEBIT_CARD' : 'CREDIT_CARD';
    const notificationBase = String(process.env.PUBLIC_API_BASE_URL || '').trim().replace(/\/+$/, '');
    const encryptedCard = String(params.cardData.encryptedCard || '').trim();

    const cardNumber = onlyDigits(params.cardData.number);
    const cardExpMonth = String(params.cardData.expiryMonth || '').padStart(2, '0');
    const cardSecurityCode = onlyDigits(params.cardData.cvv);

    const isDebit = params.paymentMethod === 'DEBIT';
    const isCredit = params.paymentMethod === 'CREDIT';
    let cardToken = '';
    let tokenizationFailedStatus: number | null = null;
    let tokenizationFailedDetails = '';
    if (!isDebit) {
      try {
        const tokenizationUrl = `${apiBase}/tokens/cards`;
        if (isCredit && !encryptedCard) {
          throw new Error('Dados de cartao criptografados ausentes para tokenizacao PagBank.');
        }
        const tokenizationPayload: Record<string, unknown> = encryptedCard
          ? { encrypted: encryptedCard }
          : {
              number: cardNumber,
              exp_month: cardExpMonth,
              exp_year: expYear,
              security_code: cardSecurityCode,
              holder: { name: params.cardData.holderName },
            };
        appendPagBankE2eLog({
          tag: 'PAGBANK_E2E',
          stage: 'tokenization.request',
          orderRef: params.orderId,
          method: 'POST',
          url: tokenizationUrl,
          body: tokenizationPayload,
        });
        const tokenResponse = await fetch(`${apiBase}/tokens/cards`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${auth}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(tokenizationPayload),
        });
        const tokenRaw = await tokenResponse.text();
        let tokenParsed: any = {};
        try {
          tokenParsed = tokenRaw ? JSON.parse(tokenRaw) : {};
        } catch {
          tokenParsed = { raw: tokenRaw };
        }
        appendPagBankE2eLog({
          tag: 'PAGBANK_E2E',
          stage: 'tokenization.response',
          orderRef: params.orderId,
          status: tokenResponse.status,
          ok: tokenResponse.ok,
          body: tokenParsed,
        });
        if (!tokenResponse.ok) {
          tokenizationFailedStatus = tokenResponse.status;
          tokenizationFailedDetails =
            (Array.isArray(tokenParsed?.error_messages) && tokenParsed.error_messages[0]?.description) ||
            tokenParsed?.message ||
            tokenRaw ||
            `HTTP ${tokenResponse.status}`;
        } else {
          cardToken = String(tokenParsed?.id || '').trim();
        }
      } catch (err) {
        tokenizationFailedDetails = err instanceof Error ? err.message : 'falha desconhecida na tokenizacao';
      }
    }

    if (isCredit && !cardToken) {
      const details = String(tokenizationFailedDetails || 'token nao retornado').slice(0, 350);
      const hint = tokenizationFailedStatus ? `HTTP ${tokenizationFailedStatus}` : 'sem status HTTP';
      throw new Error(`PagBank tokenizacao do cartao falhou (${hint}): ${details}`);
    }

    const cardPayload = isDebit
      ? {
          number: cardNumber,
          exp_month: cardExpMonth,
          exp_year: expYear,
          security_code: cardSecurityCode,
          holder: { name: params.cardData.holderName, tax_id: taxId || undefined },
        }
      : { id: cardToken, security_code: cardSecurityCode, holder: { name: params.cardData.holderName } };

    const paymentMethodPayload: Record<string, unknown> = isDebit
      ? {
          type: paymentType,
          card: cardPayload,
          authentication_method: {
            type: 'THREEDS',
            ...(params.card3dsData?.cavv ? { cavv: params.card3dsData.cavv } : {}),
            ...(params.card3dsData?.eci ? { eci: params.card3dsData.eci } : {}),
            ...(params.card3dsData?.xid ? { xid: params.card3dsData.xid } : {}),
            ...(params.card3dsData?.version ? { version: params.card3dsData.version } : {}),
            ...(params.card3dsData?.dstrans_id ? { dstrans_id: params.card3dsData.dstrans_id } : {}),
            ...(params.card3dsData?.status ? { status: params.card3dsData.status } : {}),
          },
        }
      : {
          type: paymentType,
          installments: 1,
          capture: true,
          store: false,
          card: cardPayload,
        };

    const payload: Record<string, unknown> = {
      reference_id: params.orderId,
      customer: {
        name: params.customerName,
        email: params.customerEmail,
        tax_id: taxId,
        phones: [{ country: '55', area, number, type: 'MOBILE' }],
      },
      items: [
        {
          reference_id: `ORDER-${params.orderId}`,
          name: 'Ingressos Aquario de Ubatuba',
          quantity: 1,
          unit_amount: toCents(params.amount),
        },
      ],
      charges: [
        {
          reference_id: `CHARGE-${params.orderId}`,
          description: `Pagamento pedido ${params.orderId}`,
          amount: { value: toCents(params.amount), currency: 'BRL' },
          payment_method: paymentMethodPayload,
          notification_urls: notificationBase ? [`${notificationBase}/api/public/webhooks/pagbank/card`] : [],
        },
      ],
    };

    appendPagBankE2eLog({
      tag: 'PAGBANK_E2E',
      stage: 'order.request',
      orderRef: params.orderId,
      method: 'POST',
      url: `${apiBase}/orders`,
      body: payload,
    });
    const response = await fetch(`${apiBase}/orders`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${auth}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });
    const raw = await response.text();
    let parsed: any = {};
    try {
      parsed = raw ? JSON.parse(raw) : {};
    } catch {
      parsed = { raw };
    }
    appendPagBankE2eLog({
      tag: 'PAGBANK_E2E',
      stage: 'order.response',
      orderRef: params.orderId,
      status: response.status,
      ok: response.ok,
      body: parsed,
    });
    if (!response.ok) {
      const firstError =
        Array.isArray(parsed?.error_messages) && parsed.error_messages.length > 0
          ? parsed.error_messages[0]
          : null;
      const parsedRaw = parsed && Object.keys(parsed).length > 0 ? JSON.stringify(parsed).slice(0, 700) : '';
      const code = firstError?.code ? String(firstError.code) : '';
      const parameterName = firstError?.parameter_name ? String(firstError.parameter_name) : '';
      const description = firstError?.description ? String(firstError.description) : '';
      const detailsBase =
        [
          description || parsed?.message || raw || `HTTP ${response.status}`,
          code ? `[code:${code}]` : '',
          parameterName ? `[campo:${parameterName}]` : '',
        ]
          .filter(Boolean)
          .join(' ') || `HTTP ${response.status}`;
      const details =
        parsedRaw && !String(detailsBase).includes(parsedRaw)
          ? `${detailsBase} | payload: ${parsedRaw}`
          : detailsBase;
      const tokenHint =
        !cardToken && tokenizationFailedStatus
          ? ` | tokenizacao previa ${tokenizationFailedStatus}: ${String(tokenizationFailedDetails).slice(0, 200)}`
          : '';
      throw new Error(`PagBank cartao HTTP ${response.status}: ${String(details).slice(0, 500)}${tokenHint}`);
    }

    const charge = Array.isArray(parsed?.charges) ? parsed.charges[0] || {} : {};
    const paymentResponse = charge?.payment_response && typeof charge.payment_response === 'object' ? charge.payment_response : {};
    return {
      orderProviderId: typeof parsed?.id === 'string' ? parsed.id : null,
      chargeId: typeof charge?.id === 'string' ? charge.id : null,
      status: String(charge?.status || '').toUpperCase() || 'PENDING',
      code: typeof paymentResponse?.code === 'string' ? paymentResponse.code : null,
      message: typeof paymentResponse?.message === 'string' ? paymentResponse.message : null,
      rawResponse: parsed,
    };
  };

  server.get<{ Querystring: { lite?: string } }>('/api/public/site-theme', async (request, reply) => {
    const startedAt = nowMs();
    try {
      setPublicCache(reply, 60, 300);
      const liteRaw = String(request.query?.lite || '').trim().toLowerCase();
      const lite = liteRaw === '1' || liteRaw === 'true' || liteRaw === 'yes';
      const theme = await PublicSiteThemeService.getTheme();
      const safeTheme = sanitizePublicThemePayload(theme, lite);
      logPerf('/api/public/site-theme', startedAt, { lite });
      return reply.send(safeTheme);
    } catch (error) {
      server.log.error(error);
      logPerf('/api/public/site-theme', startedAt, { error: true });
      return reply.status(500).send({ error: 'Erro ao carregar tema do site publico' });
    }
  });

  server.post('/api/public/theme-analytics', async (request, reply) => {
    try {
      const body = request.body as { eventType?: string; variantId?: string };
      const eventType = String(body?.eventType || '').trim();
      if (!eventType) {
        return reply.status(400).send({ error: 'eventType obrigatorio' });
      }
      await PublicSiteThemeAnalyticsService.track(eventType, String(body?.variantId || 'control'));
      return reply.send({ ok: true });
    } catch (error) {
      server.log.error(error);
      return reply.status(500).send({ error: 'Erro ao registrar analytics do tema' });
    }
  });

  server.get<{ Querystring: { date?: string } }>('/api/public/operational-status', async (request, reply) => {
    const startedAt = nowMs();
    try {
      setNoStore(reply);
      const queryDate = request.query?.date;
      let status;
      if (queryDate) {
        const dateRaw = String(queryDate).trim();
        if (!/^\d{4}-\d{2}-\d{2}$/.test(dateRaw)) {
          return reply.status(400).send({ error: 'Parametro "date" invalido. Use YYYY-MM-DD.' });
        }
        const [year, month, day] = dateRaw.split('-').map((v) => Number(v));
        const at = new Date(year, month - 1, day, 12, 0, 0, 0);
        if (
          Number.isNaN(at.getTime()) ||
          at.getFullYear() !== year ||
          at.getMonth() !== month - 1 ||
          at.getDate() !== day
        ) {
          return reply.status(400).send({ error: 'Parametro "date" invalido. Use uma data real no formato YYYY-MM-DD.' });
        }
        status = await EcommerceService.getPublicVisitDateStatus(at);
      } else {
        status = await EcommerceService.getPublicSalesStatusNow();
      }
      const sitePaymentMethodsEnabled = await getEnabledSiteMethods();
      const debit3dsEnabled = await getSiteDebit3dsEnabled();
      const cardConfig = await getSiteCardConfig();
      const dateConstraints = await EcommerceService.getPublicDateConstraints();
      logPerf('/api/public/operational-status', startedAt, { date: queryDate || null });
      return reply.send({
        ...status,
        sitePaymentMethodsEnabled,
        dateConstraints,
        cardGatewayConfigured: cardConfig.configured,
        cardGatewayPublicKey: cardConfig.encryptionKey || '',
        debit3dsEnabled,
      });
    } catch (error) {
      server.log.error(error);
      logPerf('/api/public/operational-status', startedAt, { error: true });
      return reply.status(500).send({
        isOpen: false,
        reason: 'SITE_DISABLED',
        message: 'Nao foi possivel verificar disponibilidade de vendas online.',
        sitePaymentMethodsEnabled: ['PIX', 'CREDITO', 'DEBITO'],
        cardGatewayConfigured: false,
        cardGatewayPublicKey: '',
        debit3dsEnabled: false,
        dateConstraints: {
          minDate: new Date().toISOString().slice(0, 10),
          maxDate: null,
          openWeekDays: [0, 1, 2, 3, 4, 5, 6],
          blockedDates: [],
        },
      });
    }
  });
  
  // ==================== INGRESSOS ====================
  
  /**
   * GET /api/public/tickets
   * Lista todos os ingressos disponíveis para venda
   */
  server.get<{ Querystring: { date?: string; compact?: string } }>('/api/public/tickets', async (request, reply) => {
    const startedAt = nowMs();
    try {
      const queryDate = request.query?.date ? String(request.query.date).trim() : '';
      const compactRaw = String(request.query?.compact || '').trim().toLowerCase();
      const compact = compactRaw === '1' || compactRaw === 'true' || compactRaw === 'yes';
      setPublicCache(reply, compact ? 45 : 20, compact ? 180 : 90);
      const tickets = await EcommerceService.listAvailableTickets(queryDate || undefined, { compact });
      logPerf('/api/public/tickets', startedAt, {
        date: queryDate || null,
        compact,
        count: Array.isArray(tickets) ? tickets.length : 0,
      });
      return reply.send(tickets);
    } catch (error) {
      server.log.error(error);
      logPerf('/api/public/tickets', startedAt, { error: true });
      return reply.status(500).send({ 
        error: 'Erro ao listar ingressos',
        message: error instanceof Error ? error.message : 'Erro desconhecido'
      });
    }
  });

  server.get<{ Querystring: { ids?: string } }>('/api/public/tickets/images', async (request, reply) => {
    const startedAt = nowMs();
    try {
      const idsRaw = String(request.query?.ids || '').trim();
      const ids = idsRaw
        .split(',')
        .map((id) => id.trim())
        .filter(Boolean)
        .slice(0, 200);
      if (ids.length === 0) {
        return reply.send({ images: {} });
      }

      const rows = await prisma.ticket.findMany({
        where: {
          id: { in: ids },
          isActive: true,
          allowSite: true,
        },
        select: {
          id: true,
          imageUrl: true,
          imageFit: true,
        },
      });

      const images: Record<string, { imageUrl: string | null; imageFit: 'CONTAIN' | 'COVER' | null }> = {};
      for (const row of rows) {
        images[row.id] = {
          imageUrl: row.imageUrl ? String(row.imageUrl).trim() : null,
          imageFit: row.imageFit as 'CONTAIN' | 'COVER' | null,
        };
      }

      setPublicCache(reply, 120, 300);
      logPerf('/api/public/tickets/images', startedAt, { count: Object.keys(images).length });
      return reply.send({ images });
    } catch (error) {
      server.log.error(error);
      logPerf('/api/public/tickets/images', startedAt, { error: true });
      return reply.status(500).send({ error: 'Erro ao listar imagens de ingressos' });
    }
  });

  /**
   * GET /api/public/tickets/:id
   * Busca detalhes de um ingresso específico
   */
  server.get<{ Params: { id: string } }>('/api/public/tickets/:id', async (request, reply) => {
    try {
      const { id } = request.params;
      const ticket = await EcommerceService.getTicketDetails(id);
      
      if (!ticket) {
        return reply.status(404).send({ error: 'Ingresso não encontrado' });
      }
      
      return reply.send(ticket);
    } catch (error) {
      server.log.error(error);
      return reply.status(500).send({ error: 'Erro ao buscar ingresso' });
    }
  });

  // ==================== AUTENTICAÇÃO ====================

  server.get<{ Params: { provider: string }; Querystring: { redirectTo?: string } }>(
    '/api/public/auth/oauth/:provider/start',
    async (request, reply) => {
      const provider = String(request.params.provider || '').trim().toLowerCase() as 'google' | 'facebook' | 'apple';
      const redirectTo = String(request.query?.redirectTo || '/login').trim() || '/login';
      try {
        if (!['google', 'facebook', 'apple'].includes(provider)) {
          return reply.status(400).send({ error: 'Provider OAuth invalido' });
        }
        const oauthConfig = await getOauthRuntimeConfig();
        const state = encodeState(provider, redirectTo);
        const callbackUrl = buildCallbackUrl(oauthConfig.publicApiBaseUrl, provider);

        if (provider === 'google') {
          const clientId = oauthConfig.oauthGoogleClientId;
          if (!clientId) throw new Error('OAUTH_GOOGLE_CLIENT_ID nao configurado');
          const params = new URLSearchParams({
            client_id: clientId,
            redirect_uri: callbackUrl,
            response_type: 'code',
            scope: 'openid email profile',
            state,
            prompt: 'select_account',
          });
          return reply.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`);
        }

        if (provider === 'facebook') {
          const clientId = oauthConfig.oauthFacebookClientId;
          if (!clientId) throw new Error('OAUTH_FACEBOOK_CLIENT_ID nao configurado');
          const params = new URLSearchParams({
            client_id: clientId,
            redirect_uri: callbackUrl,
            response_type: 'code',
            scope: 'email,public_profile',
            state,
          });
          return reply.redirect(`https://www.facebook.com/v19.0/dialog/oauth?${params.toString()}`);
        }

        const clientId = oauthConfig.oauthAppleClientId;
        if (!clientId) throw new Error('OAUTH_APPLE_CLIENT_ID nao configurado');
        const params = new URLSearchParams({
          client_id: clientId,
          redirect_uri: callbackUrl,
          response_type: 'code',
          response_mode: 'query',
          scope: 'name email',
          state,
        });
        return reply.redirect(`https://appleid.apple.com/auth/authorize?${params.toString()}`);
      } catch (oauthStartError) {
        server.log.error({ oauthStartError }, 'Erro ao iniciar OAuth');
        return redirectFrontWithError(
          reply,
          (oauthStartError as Error).message || 'Falha ao iniciar OAuth',
          redirectTo
        );
      }
    }
  );

  server.get<{ Params: { provider: string }; Querystring: { code?: string; state?: string; error?: string; error_description?: string } }>(
    '/api/public/auth/oauth/:provider/callback',
    async (request, reply) => {
      const provider = String(request.params.provider || '').trim().toLowerCase() as 'google' | 'facebook' | 'apple';
      const { code, state, error, error_description } = request.query || {};
      const stateData = state ? consumeState(state, provider) : null;
      const redirectTo = stateData?.redirectTo || '/login';

      try {
        if (!['google', 'facebook', 'apple'].includes(provider)) {
          return redirectFrontWithError(reply, 'Provider OAuth invalido', redirectTo);
        }
        if (error) {
          return redirectFrontWithError(reply, String(error_description || error), redirectTo);
        }
        if (!stateData) {
          return redirectFrontWithError(reply, 'Estado OAuth invalido ou expirado', redirectTo);
        }
        if (!code) {
          return redirectFrontWithError(reply, 'Codigo OAuth ausente', redirectTo);
        }
        const oauthConfig = await getOauthRuntimeConfig();

        let profileEmail = '';
        let profileName = '';

        if (provider === 'google') {
          const clientId = oauthConfig.oauthGoogleClientId;
          const clientSecret = oauthConfig.oauthGoogleClientSecret;
          const callbackUrl = buildCallbackUrl(oauthConfig.publicApiBaseUrl, 'google');
          const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams({
              code,
              client_id: clientId,
              client_secret: clientSecret,
              redirect_uri: callbackUrl,
              grant_type: 'authorization_code',
            }),
          });
          const tokenJson = await tokenRes.json().catch(() => ({} as any));
          if (!tokenRes.ok || !tokenJson.access_token) {
            throw new Error(tokenJson.error_description || tokenJson.error || 'Falha ao obter token Google');
          }
          const userRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
            headers: { Authorization: `Bearer ${tokenJson.access_token}` },
          });
          const userJson = await userRes.json().catch(() => ({} as any));
          profileEmail = String(userJson.email || '').trim().toLowerCase();
          profileName = String(userJson.name || '').trim();
        } else if (provider === 'facebook') {
          const clientId = oauthConfig.oauthFacebookClientId;
          const clientSecret = oauthConfig.oauthFacebookClientSecret;
          const callbackUrl = buildCallbackUrl(oauthConfig.publicApiBaseUrl, 'facebook');
          const tokenParams = new URLSearchParams({
            client_id: clientId,
            client_secret: clientSecret,
            redirect_uri: callbackUrl,
            code,
          });
          const tokenRes = await fetch(`https://graph.facebook.com/v19.0/oauth/access_token?${tokenParams.toString()}`);
          const tokenJson = await tokenRes.json().catch(() => ({} as any));
          if (!tokenRes.ok || !tokenJson.access_token) {
            throw new Error(tokenJson.error?.message || 'Falha ao obter token Facebook');
          }
          const userRes = await fetch(`https://graph.facebook.com/me?fields=id,name,email&access_token=${encodeURIComponent(tokenJson.access_token)}`);
          const userJson = await userRes.json().catch(() => ({} as any));
          profileEmail = String(userJson.email || '').trim().toLowerCase();
          profileName = String(userJson.name || '').trim();
        } else {
          const clientId = oauthConfig.oauthAppleClientId;
          const callbackUrl = buildCallbackUrl(oauthConfig.publicApiBaseUrl, 'apple');
          const tokenRes = await fetch('https://appleid.apple.com/auth/token', {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams({
              client_id: clientId,
              client_secret: oauthConfig.oauthAppleClientSecret,
              code,
              grant_type: 'authorization_code',
              redirect_uri: callbackUrl,
            }),
          });
          const tokenJson = await tokenRes.json().catch(() => ({} as any));
          if (!tokenRes.ok || !tokenJson.id_token) {
            throw new Error(tokenJson.error_description || tokenJson.error || 'Falha ao obter token Apple');
          }
          const idTokenPayload = tokenJson.id_token.split('.')[1];
          const decodedRaw = Buffer.from(String(idTokenPayload || ''), 'base64').toString('utf-8');
          const decoded = JSON.parse(decodedRaw || '{}') as { email?: string; name?: string };
          profileEmail = String(decoded.email || '').trim().toLowerCase();
          profileName = String(decoded.name || '').trim() || 'Cliente Apple';
        }

        if (!profileEmail) {
          throw new Error('Provedor OAuth nao retornou email. Garanta permissao de email na conta.');
        }
        if (!profileName) {
          profileName = profileEmail.split('@')[0] || 'Cliente';
        }

        const auth = await CustomerAuthService.loginWithSocialProfile({
          provider,
          email: profileEmail,
          name: profileName,
        });
        return redirectFrontWithAuth(reply, auth, redirectTo);
      } catch (oauthCallbackError) {
        server.log.error({ oauthCallbackError, provider }, 'Erro no callback OAuth');
        return redirectFrontWithError(
          reply,
          (oauthCallbackError as Error).message || 'Falha no login social',
          redirectTo
        );
      }
    }
  );

  /**
   * POST /api/public/auth/register
   * Registro de novo cliente
   */
  server.post<{
    Body: {
      name: string;
      email: string;
      password: string;
      phone?: string;
      document?: string;
    }
  }>('/api/public/auth/register', async (request, reply) => {
    try {
      const { name, email, password, phone, document } = request.body;

      server.log.info({ name, email, phone, document }, 'Tentativa de registro');

      // Validações
      if (!name || !email || !password) {
        return reply.status(400).send({ 
          error: 'Campos obrigatórios faltando',
          required: ['name', 'email', 'password']
        });
      }

      if (password.length < 6) {
        return reply.status(400).send({ 
          error: 'Senha deve ter no mínimo 6 caracteres' 
        });
      }

      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(email)) {
        return reply.status(400).send({ error: 'Email inválido' });
      }

      server.log.info('Chamando CustomerAuthService.register');
      const result = await CustomerAuthService.register({
        name,
        email,
        password,
        phone,
        document
      });

      server.log.info({ customerId: result.customer.id }, 'Registro bem-sucedido');

      return reply.status(201).send(result);
    } catch (error) {
      server.log.error({ error, message: error instanceof Error ? error.message : 'Unknown', stack: error instanceof Error ? error.stack : undefined }, 'Erro ao criar conta');
      
      if (error instanceof Error) {
        if (error.message.includes('já existe') || error.message.includes('já cadastrado')) {
          return reply.status(409).send({ error: error.message });
        }
      }
      
      return reply.status(500).send({ 
        error: 'Erro ao criar conta',
        message: error instanceof Error ? error.message : 'Erro desconhecido'
      });
    }
  });

  /**
   * POST /api/public/auth/login
   * Login de cliente
   */
  server.post<{
    Body: {
      email: string;
      password: string;
    }
  }>('/api/public/auth/login', async (request, reply) => {
    try {
      const { email, password } = request.body;

      if (!email || !password) {
        return reply.status(400).send({ 
          error: 'Email e senha são obrigatórios' 
        });
      }

      const result = await CustomerAuthService.login(email, password);
      return reply.send(result);
    } catch (error) {
      server.log.error(error);
      
      if (error instanceof Error) {
        const message = error.message.toLowerCase();
        if (
          message.includes('invalid_credentials') ||
          message.includes('email ou senha') ||
          message.includes('inval') ||
          message.includes('incorret') ||
          message.includes('nao encontrado')
        ) {
          return reply.status(401).send({ error: 'Email ou senha incorretos' });
        }
        if (message.includes('account_inactive') || message.includes('inativ') || message.includes('desativad')) {
          return reply.status(403).send({ error: 'Conta desativada. Entre em contato com o suporte.' });
        }
      }
      
      return reply.status(500).send({ error: 'Erro ao fazer login' });
    }
  });

  /**
   * POST /api/public/auth/forgot-password
   * Solicitar recuperação de senha
   */
  server.post<{
    Body: {
      email: string;
    }
  }>('/api/public/auth/forgot-password', async (request, reply) => {
    try {
      const { email } = request.body;

      if (!email) {
        return reply.status(400).send({ error: 'Email é obrigatório' });
      }

      await CustomerAuthService.requestPasswordReset(email);
      
      // Sempre retorna sucesso para não expor se email existe
      return reply.send({ 
        message: 'Se o email existir, você receberá instruções para redefinir sua senha' 
      });
    } catch (error) {
      server.log.error(error);
      // Sempre retorna sucesso para segurança
      return reply.send({ 
        message: 'Se o email existir, você receberá instruções para redefinir sua senha' 
      });
    }
  });

  /**
   * POST /api/public/auth/reset-password
   * Redefinir senha com token
   */
  server.post<{
    Body: {
      token: string;
      newPassword: string;
    }
  }>('/api/public/auth/reset-password', async (request, reply) => {
    try {
      const { token, newPassword } = request.body;

      if (!token || !newPassword) {
        return reply.status(400).send({ 
          error: 'Token e nova senha são obrigatórios' 
        });
      }

      if (newPassword.length < 6) {
        return reply.status(400).send({ 
          error: 'Senha deve ter no mínimo 6 caracteres' 
        });
      }

      await CustomerAuthService.resetPassword(token, newPassword);
      
      return reply.send({ 
        message: 'Senha redefinida com sucesso' 
      });
    } catch (error) {
      server.log.error(error);
      
      if (error instanceof Error) {
        if (error.message.includes('inválido') || error.message.includes('expirado')) {
          return reply.status(400).send({ error: error.message });
        }
      }
      
      return reply.status(500).send({ error: 'Erro ao redefinir senha' });
    }
  });

  // ==================== PERFIL (PROTEGIDO) ====================

  /**
   * GET /api/public/profile
   * Buscar perfil do cliente autenticado
   */
  server.get('/api/public/profile', {
    preHandler: authenticateCustomer
  }, async (request, reply) => {
    try {
      if (!request.customer) {
        return reply.status(401).send({ error: 'Não autenticado' });
      }
      
      const customerId = request.customer.customerId;
      const profile = await CustomerAuthService.getProfile(customerId);
      
      return reply.send(profile);
    } catch (error) {
      server.log.error(error);
      return reply.status(500).send({ error: 'Erro ao buscar perfil' });
    }
  });

  /**
   * PUT /api/public/profile
   * Atualizar perfil do cliente
   */
  server.put<{
    Body: {
      name?: string;
      phone?: string;
      document?: string;
    }
  }>('/api/public/profile', {
    preHandler: authenticateCustomer
  }, async (request, reply) => {
    try {
      if (!request.customer) {
        return reply.status(401).send({ error: 'Não autenticado' });
      }
      
      const customerId = request.customer.customerId;
      const data = request.body;

      const updated = await CustomerAuthService.updateProfile(customerId, data);
      
      return reply.send(updated);
    } catch (error) {
      server.log.error(error);
      return reply.status(500).send({ error: 'Erro ao atualizar perfil' });
    }
  });

  // ==================== COMPRAS ====================

  /**
   * POST /api/public/purchase
   * Realizar compra de ingressos (cliente autenticado)
   */
  server.post<{
    Body: {
      tickets: Array<{ ticketId: string; quantity: number }>;
      paymentMethod: 'PIX' | 'CREDIT' | 'DEBIT' | 'CREDITO' | 'DEBITO' | 'CREDIT_CARD';
      visitDate?: string;
      cardData?: {
        holderName?: string;
        encryptedCard?: string;
        number?: string;
        expiryMonth?: string;
        expiryYear?: string;
        cvv?: string;
      };
      card3dsData?: {
        cavv?: string;
        eci?: string;
        xid?: string;
        version?: string;
        dstrans_id?: string;
        status?: string;
      };
      customerData?: {
        name: string;
        email: string;
        phone: string;
        document?: string;
      };
    }
  }>('/api/public/purchase', {
    preHandler: authenticateCustomer
  }, async (request, reply) => {
    try {
      server.log.info('=== Iniciando compra ===');
      
      if (!request.customer) {
        return reply.status(401).send({ error: 'Não autenticado' });
      }
      
      const customerId = request.customer.customerId;
      const { tickets, paymentMethod, customerData, visitDate, cardData, card3dsData } = request.body;

      server.log.info({ customerId, tickets, paymentMethod, hasCustomerData: !!customerData }, 'Dados da compra');

      // Validações
      if (!tickets || tickets.length === 0) {
        return reply.status(400).send({ 
          error: 'Nenhum ingresso selecionado' 
        });
      }

      if (!paymentMethod) {
        return reply.status(400).send({ 
          error: 'Método de pagamento é obrigatório' 
        });
      }

      // Buscar dados do cliente se não fornecidos
      let finalCustomerData = customerData;
      if (!customerData) {
        server.log.info('Buscando dados do cliente...');
        const customer = await CustomerAuthService.getProfile(customerId);
        server.log.info({ customer }, 'Cliente encontrado');
        
        finalCustomerData = {
          name: customer.name,
          email: customer.email,
          phone: customer.phone || '',
          document: customer.document || undefined
        };
      }

      if (!finalCustomerData) {
        return reply.status(400).send({ 
          error: 'Dados do cliente são obrigatórios' 
        });
      }

      await EcommerceService.assertVisitDateOrThrow(visitDate || null);

      // Prioriza API Key enviada no header; fallback apenas por variavel de ambiente.
      const headerApiKey = request.headers['x-api-key'];
      const normalizedHeaderApiKey =
        typeof headerApiKey === 'string'
          ? headerApiKey.trim()
          : Array.isArray(headerApiKey)
          ? String(headerApiKey[0] || '').trim()
          : '';
      const headerApiKeyUsable =
        normalizedHeaderApiKey &&
        normalizedHeaderApiKey.toLowerCase() !== 'undefined' &&
        normalizedHeaderApiKey.toLowerCase() !== 'null'
          ? normalizedHeaderApiKey
          : '';
      const apiKey = headerApiKeyUsable || process.env.SITE_PUBLIC_API_KEY?.trim() || '';

      if (!apiKey) {
        return reply.status(503).send({
          error: 'SITE_PUBLIC_API_KEY não configurada no servidor.',
        });
      }

      server.log.info({ apiKey, finalCustomerData }, 'Chamando EcommerceService.createPurchase');
      
      const rawMethod = String(paymentMethod || '').trim().toUpperCase();
      const normalizedForValidation = normalizePaymentMethod(rawMethod);
      if (!normalizedForValidation) {
        return reply.status(400).send({ error: 'Metodo de pagamento invalido. Use PIX, CREDIT ou DEBIT.' });
      }
      const enabledMethods = await getEnabledSiteMethods();
      if (!enabledMethods.includes(normalizedForValidation)) {
        return reply.status(400).send({ error: 'Metodo de pagamento desabilitado para o site publico.' });
      }
      if (normalizedForValidation === 'CREDITO' || normalizedForValidation === 'DEBITO') {
        const cardConfig = await getSiteCardConfig();
        const debit3dsEnabled = await getSiteDebit3dsEnabled();
        if (!cardConfig.configured) {
          return reply.status(400).send({
            error:
              'Cartao indisponivel no momento: configure o gateway em Pagamentos > Cartao (API) no painel administrativo.',
          });
        }
        if (normalizedForValidation === 'DEBITO') {
          if (!debit3dsEnabled) {
            return reply.status(400).send({
              error:
                'Cartao de debito no e-commerce exige autenticacao 3DS (CAVV). No momento, utilize cartao de credito ou PIX.',
            });
          }
          const cavv = String(card3dsData?.cavv || '').trim();
          const dstransId = String(card3dsData?.dstrans_id || '').trim();
          const eci = String(card3dsData?.eci || '').trim();
          const xid = String(card3dsData?.xid || '').trim();
          const version = String(card3dsData?.version || '').trim();
          const missing3dsFields = [
            !cavv ? 'cavv' : '',
            !eci ? 'eci' : '',
            !xid ? 'xid' : '',
            !version ? 'version' : '',
            !dstransId ? 'dstrans_id' : '',
          ].filter(Boolean);
          if (missing3dsFields.length) {
            return reply.status(400).send({
              error:
                `Debito requer autenticacao 3DS completa. Campos ausentes: ${missing3dsFields.join(', ')}.`,
            });
          }
        }

        const holderName = String(cardData?.holderName || '').trim();
        if (!holderName || holderName.length < 3) {
          return reply.status(400).send({ error: 'Dados do cartao invalidos: nome do titular obrigatorio.' });
        }
        if (normalizedForValidation === 'CREDITO') {
          const encryptedCard = String(cardData?.encryptedCard || '').trim();
          if (!encryptedCard) {
            return reply.status(400).send({
              error:
                'Dados do cartao invalidos: cartao deve ser criptografado no navegador (SDK PagBank) antes do envio.',
            });
          }
        } else {
          const number = String(cardData?.number || '').replace(/\D/g, '');
          const expiryMonth = String(cardData?.expiryMonth || '').replace(/\D/g, '');
          const expiryYear = String(cardData?.expiryYear || '').replace(/\D/g, '');
          const cvv = String(cardData?.cvv || '').replace(/\D/g, '');
          const month = Number(expiryMonth);
          if (number.length < 13 || number.length > 19) {
            return reply.status(400).send({ error: 'Dados do cartao invalidos: numero de cartao invalido.' });
          }
          if (!expiryMonth || Number.isNaN(month) || month < 1 || month > 12) {
            return reply.status(400).send({ error: 'Dados do cartao invalidos: mes de validade invalido.' });
          }
          if (expiryYear.length < 2 || expiryYear.length > 4) {
            return reply.status(400).send({ error: 'Dados do cartao invalidos: ano de validade invalido.' });
          }
          if (cvv.length < 3 || cvv.length > 4) {
            return reply.status(400).send({ error: 'Dados do cartao invalidos: CVV invalido.' });
          }
        }

      }
      const normalizedPaymentMethod =
        rawMethod === 'CREDIT_CARD' || rawMethod === 'CREDIT' || rawMethod === 'CREDITO'
          ? 'CREDIT'
          : rawMethod === 'DEBIT' || rawMethod === 'DEBITO'
          ? 'DEBIT'
          : 'PIX';

      const result = await EcommerceService.createPurchase({
        apiKey,
        tickets,
        paymentMethod: normalizedPaymentMethod,
        customerName: finalCustomerData.name,
        customerEmail: finalCustomerData.email,
        customerPhone: finalCustomerData.phone,
        customerDocument: finalCustomerData.document,
        metadata: { customerId, visitDate: visitDate || null },
        initialOrderStatus: 'PENDING',
        issueTicketsOnCreate: false,
      });

      if (normalizedPaymentMethod === 'PIX') {
        let paymentResponse: Awaited<ReturnType<typeof publicPaymentService.initiatePayment>> | null = null;
        let pixInitErrorMessage: string | null = null;
        try {
          paymentResponse = await publicPaymentService.initiatePayment({
            orderId: result.orderId,
            amount: Number(result.total || 0),
            method: PaymentMethod.PIX,
            description: `Pedido site publico ${result.orderId}`,
            metadata: { channel: 'site_publico', customerId },
          });
        } catch (pixInitError) {
          const details =
            pixInitError instanceof Error
              ? pixInitError.message
              : 'Falha desconhecida ao iniciar PIX no provedor';
          pixInitErrorMessage = `Nao foi possivel iniciar o PIX agora. ${details}`;
          server.log.error(
            { orderId: result.orderId, customerId, details, pixInitError },
            'Falha ao iniciar PIX apos criacao do pedido do site publico'
          );
          appendPurchaseIncident({
            tag: 'PUBLIC_PURCHASE_PIX_INIT_FAILED',
            orderId: result.orderId,
            customerId,
            details,
          });
        }

        const txRows = await prisma.transaction.findMany({
          where: { orderId: result.orderId, paymentMethod: 'PIX' },
          orderBy: { createdAt: 'desc' },
          take: 1,
        });
        const tx = txRows[0];
        if (tx) {
          const fiscal =
            tx.fiscalData && typeof tx.fiscalData === 'object' && !Array.isArray(tx.fiscalData)
              ? (tx.fiscalData as Record<string, unknown>)
              : {};
          await prisma.transaction.update({
            where: { id: tx.id },
            data: {
              status: 'PENDING',
              fiscalData: {
                ...fiscal,
                paymentTransactionId: paymentResponse?.transactionId || fiscal.paymentTransactionId || null,
                transactionId: paymentResponse?.transactionId || fiscal.transactionId || null,
                providerTransactionId: paymentResponse?.providerTransactionId || fiscal.providerTransactionId || null,
                paymentStatus: paymentResponse?.status || 'PENDING',
                qrCode: paymentResponse?.qrCode || null,
                qrCodeBase64: paymentResponse?.qrCodeBase64 || null,
                expiresAt: paymentResponse?.expiresAt || null,
                source: 'payment_orchestrator',
                channel: 'site_publico',
                lastError: pixInitErrorMessage,
              } as any,
            },
          });
        }

        server.log.info({ orderId: result.orderId }, 'Compra PIX criada e aguardando pagamento');
        return reply.status(201).send({
          ...result,
          payment: {
            method: 'PIX',
            status: paymentResponse?.status || 'PENDING',
            transactionId: paymentResponse?.transactionId || null,
            qrCode: paymentResponse?.qrCode || null,
            qrCodeBase64: paymentResponse?.qrCodeBase64 || null,
            expiresAt: paymentResponse?.expiresAt || null,
            message: paymentResponse?.message || pixInitErrorMessage || 'Aguardando pagamento PIX',
            pending: true,
          },
        });
      }

      if (normalizedPaymentMethod === 'CREDIT' || normalizedPaymentMethod === 'DEBIT') {
        const cardConfig = await getSiteCardConfig();
        const chargeResult = await chargePublicOrderWithCard({
          cardConfig,
          orderId: result.orderId,
          amount: Number(result.total || 0),
          paymentMethod: normalizedPaymentMethod,
          customerName: finalCustomerData.name,
          customerEmail: finalCustomerData.email,
          customerPhone: finalCustomerData.phone,
          customerDocument: finalCustomerData.document,
          cardData: {
            holderName: String(cardData?.holderName || '').trim(),
            encryptedCard: String(cardData?.encryptedCard || '').trim() || undefined,
            number: String(cardData?.number || '').replace(/\D/g, ''),
            expiryMonth: String(cardData?.expiryMonth || '').replace(/\D/g, ''),
            expiryYear: String(cardData?.expiryYear || '').replace(/\D/g, ''),
            cvv: String(cardData?.cvv || '').replace(/\D/g, ''),
          },
          card3dsData:
            normalizedPaymentMethod === 'DEBIT'
              ? {
                  cavv: String(card3dsData?.cavv || '').trim(),
                  eci: String(card3dsData?.eci || '').trim(),
                  xid: String(card3dsData?.xid || '').trim() || undefined,
                  version: String(card3dsData?.version || '').trim() || undefined,
                  dstrans_id: String(card3dsData?.dstrans_id || '').trim() || undefined,
                  status: String(card3dsData?.status || '').trim() || undefined,
                }
              : undefined,
        });

        const txRows = await prisma.transaction.findMany({
          where: { orderId: result.orderId, paymentMethod: normalizedPaymentMethod },
          orderBy: { createdAt: 'desc' },
          take: 1,
        });
        const tx = txRows[0];
        if (tx) {
          const fiscal =
            tx.fiscalData && typeof tx.fiscalData === 'object' && !Array.isArray(tx.fiscalData)
              ? (tx.fiscalData as Record<string, unknown>)
              : {};
          await prisma.transaction.update({
            where: { id: tx.id },
            data: {
              status: chargeResult.status === 'PAID' ? 'APPROVED' : 'PENDING',
              fiscalData: {
                ...fiscal,
                paymentTransactionId: chargeResult.chargeId || fiscal.paymentTransactionId || null,
                transactionId: chargeResult.chargeId || fiscal.transactionId || null,
                providerTransactionId: chargeResult.orderProviderId || fiscal.providerTransactionId || null,
                paymentStatus: chargeResult.status,
                gatewayCode: chargeResult.code,
                gatewayMessage: chargeResult.message,
                source: 'site_publico_card_gateway',
                channel: 'site_publico',
              } as any,
            },
          });
        }

        if (chargeResult.status === 'PAID') {
          await settlePublicOrderAfterApproval(result.orderId, normalizedPaymentMethod);
          return reply.status(201).send({
            ...result,
            payment: {
              method: normalizedPaymentMethod,
              status: 'PAID',
              transactionId: chargeResult.chargeId || null,
              message: chargeResult.message || 'Pagamento aprovado.',
              pending: false,
            },
          });
        }

        return reply.status(402).send({
          error: chargeResult.message || 'Pagamento com cartao nao aprovado.',
          details: `Status do adquirente: ${chargeResult.status}`,
        });
      }

      server.log.info({ orderId: result.orderId }, 'Compra concluída com sucesso');
      return reply.status(201).send(result);
    } catch (error) {
      const details = error instanceof Error ? error.message : 'Unknown';
      server.log.error({ error, message: details, stack: error instanceof Error ? error.stack : undefined }, 'ERRO na compra');
      appendPurchaseIncident({
        tag: 'PUBLIC_PURCHASE_ERROR',
        details,
      });
      
      if (error instanceof Error) {
        const message = error.message.toLowerCase();
        if (
          message.includes('estoque') ||
          message.includes('quantidade') ||
          message.includes('obrigator') ||
          message.includes('data passada') ||
          message.includes('data de visita') ||
          message.includes('nao encontrado') ||
          message.includes('não encontrado') ||
          message.includes('nao disponivel') ||
          message.includes('não disponivel') ||
          message.includes('venda') ||
          message.includes('inativ') ||
          message.includes('invalid') ||
          message.includes('falha') ||
          message.includes('pagbank') ||
          message.includes('tokeniza') ||
          message.includes('cartao')
        ) {
          return reply.status(400).send({ error: error.message });
        }
      }
      
      return reply.status(500).send({
        error: 'Erro ao processar compra',
        details: error instanceof Error ? error.message : 'Erro desconhecido',
      });
    }
  });

  /**
   * POST /api/public/orders/:id/retry-payment
   * Reprocessar pagamento de pedido pendente no site público
   */
  server.post<{
    Params: { id: string };
    Body?: {
      paymentMethod?: 'PIX' | 'CREDIT' | 'DEBIT' | 'CREDITO' | 'DEBITO' | 'CREDIT_CARD';
    };
  }>('/api/public/orders/:id/retry-payment', {
    preHandler: authenticateCustomer,
  }, async (request, reply) => {
    try {
      if (!request.customer) {
        return reply.status(401).send({ error: 'NÃ£o autenticado' });
      }

      const customerId = request.customer.customerId;
      const orderId = String(request.params.id || '').trim();
      const requestedMethod = String(request.body?.paymentMethod || '').trim();

      const customerOrder = await prisma.customerOrder.findFirst({
        where: {
          orderId,
          customerId,
        },
        include: {
          Order: {
            include: {
              OrderItem: true,
              Transaction: true,
            },
          },
        },
      });

      if (!customerOrder || !customerOrder.Order) {
        return reply.status(404).send({ error: 'Pedido nÃ£o encontrado' });
      }

      const customerOrderNormalized = await expireStalePendingCustomerOrder(customerOrder);
      const order = customerOrderNormalized.Order;
      const orderStatus = String(order.status || '').toUpperCase();
      if (orderStatus === 'PAID') {
        return reply.status(400).send({ error: 'Pedido ja esta pago.' });
      }
      if (orderStatus === 'CANCELED') {
        return reply.status(400).send({ error: 'Pedido cancelado. Nao e possivel reprocessar.' });
      }

      const fallbackMethodRaw =
        String(order.Transaction?.[0]?.paymentMethod || '').trim() || 'PIX';
      const selectedRawMethod = requestedMethod || fallbackMethodRaw;
      const normalizedForValidation = normalizePaymentMethod(selectedRawMethod);
      if (!normalizedForValidation) {
        return reply.status(400).send({ error: 'Metodo de pagamento invalido. Use PIX, CREDIT ou DEBIT.' });
      }

      const enabledMethods = await getEnabledSiteMethods();
      if (!enabledMethods.includes(normalizedForValidation)) {
        return reply.status(400).send({ error: 'Metodo de pagamento desabilitado para o site publico.' });
      }

      if (normalizedForValidation === 'CREDITO' || normalizedForValidation === 'DEBITO') {
        const cardConfig = await getSiteCardConfig();
        if (!cardConfig.configured) {
          return reply.status(400).send({
            error:
              'Cartao indisponivel no momento: configure o gateway em Pagamentos > Cartao (API) no painel administrativo.',
          });
        }
        return reply.status(400).send({
          error:
            'Para reprocessar cartão, reinicie o checkout e informe novamente os dados do cartão.',
        });
      }

      const normalizedPaymentMethod = normalizedForValidation;

      // Remove transações pendentes antigas para evitar ambiguidade ao consultar status.
      const staleTransactions = (order.Transaction || []).filter(
        (tx: any) => String(tx.status || '').toUpperCase() !== 'APPROVED'
      );
      if (staleTransactions.length > 0) {
        await prisma.transaction.deleteMany({
          where: { id: { in: staleTransactions.map((tx: any) => tx.id) } },
        });
      }

      // Registra nova transação pendente com o método escolhido.
      await prisma.transaction.create({
        data: {
          orderId: order.id,
          paymentMethod: normalizedPaymentMethod as any,
          status: 'PENDING',
          amount: Number(order.total || 0),
          fiscalData: {
            source: 'site_public_retry',
            channel: 'site_publico',
            retriedAt: new Date().toISOString(),
          } as any,
        },
      });

      await prisma.order.update({
        where: { id: order.id },
        data: { status: 'PENDING' },
      });

      if (normalizedPaymentMethod === 'PIX') {
        const paymentResponse = await publicPaymentService.initiatePayment({
          orderId: order.id,
          amount: Number(order.total || 0),
          method: PaymentMethod.PIX,
          description: `Pedido site publico ${order.id} (retry)`,
          metadata: { channel: 'site_publico', customerId, retry: true },
        });

        const txRows = await prisma.transaction.findMany({
          where: { orderId: order.id, paymentMethod: 'PIX' },
          orderBy: { createdAt: 'desc' },
          take: 1,
        });
        const tx = txRows[0];
        if (tx) {
          const fiscal =
            tx.fiscalData && typeof tx.fiscalData === 'object' && !Array.isArray(tx.fiscalData)
              ? (tx.fiscalData as Record<string, unknown>)
              : {};
          await prisma.transaction.update({
            where: { id: tx.id },
            data: {
              status: 'PENDING',
              fiscalData: {
                ...fiscal,
                paymentTransactionId: paymentResponse.transactionId,
                transactionId: paymentResponse.transactionId,
                providerTransactionId: paymentResponse.providerTransactionId || null,
                paymentStatus: paymentResponse.status,
                qrCode: paymentResponse.qrCode || null,
                qrCodeBase64: paymentResponse.qrCodeBase64 || null,
                expiresAt: paymentResponse.expiresAt || null,
                source: 'payment_orchestrator',
                channel: 'site_publico',
                retriedAt: new Date().toISOString(),
              } as any,
            },
          });
        }

        await prisma.customerOrder.updateMany({
          where: { orderId: order.id, customerId },
          data: { paymentStatus: PaymentStatus.PENDING },
        });

        return reply.send({
          orderId: order.id,
          total: Number(order.total || 0),
          status: 'PENDING',
          payment: {
            method: 'PIX',
            status: paymentResponse.status,
            transactionId: paymentResponse.transactionId,
            qrCode: paymentResponse.qrCode || null,
            qrCodeBase64: paymentResponse.qrCodeBase64 || null,
            expiresAt: paymentResponse.expiresAt || null,
            message: paymentResponse.message || 'Aguardando pagamento PIX',
            pending: true,
          },
        });
      }

      // Crédito/Débito no site público mantém o mesmo padrão atual de compra:
      // pedido aguardando confirmação operacional pela integração de cartão.
      await prisma.customerOrder.updateMany({
        where: { orderId: order.id, customerId },
        data: { paymentStatus: PaymentStatus.PENDING },
      });

      return reply.send({
        orderId: order.id,
        total: Number(order.total || 0),
        status: 'PENDING',
        payment: {
          method: normalizedPaymentMethod,
          status: 'PENDING',
          transactionId: null,
          pending: true,
          message: 'Pagamento pendente. Continue o fluxo para confirmar.',
        },
      });
    } catch (error) {
      server.log.error({ error }, 'Erro ao reprocessar pagamento pendente do site publico');
      return reply.status(500).send({
        error: 'Erro ao reprocessar pagamento',
        details: error instanceof Error ? error.message : 'Erro desconhecido',
      });
    }
  });

  /**
   * GET /api/public/orders
   * Listar pedidos do cliente autenticado
   */
  server.get<{ Querystring: { page?: string; limit?: string } }>('/api/public/orders', {
    preHandler: authenticateCustomer
  }, async (request, reply) => {
    try {
      if (!request.customer) {
        return reply.status(401).send({ error: 'Não autenticado' });
      }
      
      const customerId = request.customer.customerId;
      const query = (request.query || {}) as Record<string, unknown>;
      const hasPagination = Object.prototype.hasOwnProperty.call(query, 'page') || Object.prototype.hasOwnProperty.call(query, 'limit');
      const pageRaw = Number.parseInt(String(query.page || '1'), 10);
      const limitRaw = Number.parseInt(String(query.limit || '20'), 10);
      const page = Number.isFinite(pageRaw) && pageRaw > 0 ? pageRaw : 1;
      const limit = Number.isFinite(limitRaw) && limitRaw > 0 ? Math.min(limitRaw, 100) : 20;
      const skip = hasPagination ? (page - 1) * limit : undefined;
      
      const total = hasPagination ? await prisma.customerOrder.count({ where: { customerId } }) : 0;

      const orders = await prisma.customerOrder.findMany({
        where: { customerId },
        include: {
          Order: {
            include: {
              OrderItem: {
                include: {
                  Ticket: true,
                  TicketInstance: true
                }
              },
              Transaction: true
            }
          }
        },
        orderBy: { createdAt: 'desc' },
        ...(hasPagination ? { skip, take: limit } : {})
      });

      const normalizedOrders = await Promise.all(
        orders.map((entry) => expireStalePendingCustomerOrder(entry))
      );
      if (!hasPagination) {
        return reply.send(normalizedOrders);
      }

      return reply.send({
        items: normalizedOrders,
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      });
    } catch (error) {
      server.log.error(error);
      return reply.status(500).send({ error: 'Erro ao buscar pedidos' });
    }
  });

  /**
   * GET /api/public/orders/:id
   * Buscar detalhes de um pedido específico
   */
  server.get<{ Params: { id: string } }>('/api/public/orders/:id', {
    preHandler: authenticateCustomer
  }, async (request, reply) => {
    try {
      if (!request.customer) {
        return reply.status(401).send({ error: 'Não autenticado' });
      }
      
      const customerId = request.customer.customerId;
      const { id } = request.params;

      let order = await prisma.customerOrder.findFirst({
        where: { 
          orderId: id,
          customerId 
        },
        include: {
          Order: {
            include: {
              OrderItem: {
                include: {
                  Ticket: true,
                  TicketInstance: true
                }
              },
              Transaction: true
            }
          }
        }
      });

      if (!order) {
        return reply.status(404).send({ error: 'Pedido não encontrado' });
      }

      const normalizedOrder = await expireStalePendingCustomerOrder(order);
      return reply.send(normalizedOrder);
    } catch (error) {
      server.log.error(error);
      return reply.status(500).send({ error: 'Erro ao buscar pedido' });
    }
  });

  /**
   * GET /api/public/orders/:id/tickets
   * Baixar PDF dos ingressos de um pedido
   */
  server.get<{ Params: { id: string } }>('/api/public/orders/:id/tickets', {
    preHandler: authenticateCustomer
  }, async (request, reply) => {
    try {
      if (!request.customer) {
        return reply.status(401).send({ error: 'Não autenticado' });
      }
      
      const customerId = request.customer.customerId;
      const { id } = request.params;

      // Verificar se o pedido pertence ao cliente
      let order = await prisma.customerOrder.findFirst({
        where: { 
          orderId: id,
          customerId 
        },
        include: {
          Order: {
            include: {
              OrderItem: {
                include: {
                  Ticket: true,
                  TicketInstance: true
                }
              },
              Transaction: true,
            }
          }
        }
      });

      if (!order) {
        return reply.status(404).send({ error: 'Pedido não encontrado' });
      }

      order = await expireStalePendingCustomerOrder(order);

      const ensureTicketsForPaidOrder = async (targetOrderId: string) => {
        await prisma.$transaction(async (txDb) => {
          const locked = await txDb.order.findUnique({
            where: { id: targetOrderId },
            include: {
              OrderItem: {
                include: {
                  Ticket: true,
                  TicketInstance: true,
                },
              },
            },
          });
          if (!locked) return;
          if (String(locked.status || '').toUpperCase() !== 'PAID') return;

          for (const item of locked.OrderItem) {
            if (!item.Ticket) continue;
            const existingCount = (item.TicketInstance || []).filter(
              (instance) => String(instance.status || '').toUpperCase() !== 'INVALID'
            ).length;
            const expectedCount = Math.max(1, Number(item.quantity || 1));
            const missingCount = Math.max(0, expectedCount - existingCount);
            const ticketsPerUnit = Math.max(1, Number(item.Ticket.ticketsPerUnit || 1));

            for (let i = 0; i < missingCount; i++) {
              const instance = await txDb.ticketInstance.create({
                data: {
                  orderItemId: item.id,
                  status: 'VALID',
                  maxUses: ticketsPerUnit,
                  usedCount: 0,
                },
              });
              const qrCode = publicAccessControl.generateTicketToken(instance.id);
              await txDb.ticketInstance.update({
                where: { id: instance.id },
                data: { qrCode },
              });
            }
          }
        });
      };

      if (String(order?.Order?.status || '').toUpperCase() === 'PAID') {
        await ensureTicketsForPaidOrder(id);
        await prisma.customerOrder.updateMany({
          where: { orderId: id, customerId },
          data: { paymentStatus: PaymentStatus.APPROVED },
        });
        order = await prisma.customerOrder.findFirst({
          where: {
            orderId: id,
            customerId,
          },
          include: {
            Order: {
              include: {
                OrderItem: {
                  include: {
                    Ticket: true,
                    TicketInstance: true,
                  },
                },
                Transaction: true,
              },
            },
          },
        });
      }

      if (!order) {
        return reply.status(404).send({ error: 'Pedido nÃ£o encontrado' });
      }

      const pixTransactions = (order?.Order?.Transaction || [])
        .filter((tx) => String(tx.paymentMethod || '').toUpperCase() === 'PIX')
        .sort(
          (a, b) =>
            new Date((b as any).createdAt || 0).getTime() -
            new Date((a as any).createdAt || 0).getTime()
        );
      const approvedPixTx = pixTransactions.find((tx) => String(tx.status || '').toUpperCase() === 'APPROVED');
      const pixTx = approvedPixTx || pixTransactions[0];
      const fiscalData =
        pixTx?.fiscalData && typeof pixTx.fiscalData === 'object' && !Array.isArray(pixTx.fiscalData)
          ? (pixTx.fiscalData as Record<string, unknown>)
          : {};
      const paymentTransactionId = String(fiscalData.paymentTransactionId || '').trim();
      const fiscalTransactionId = String(fiscalData.transactionId || '').trim();
      const providerTransactionId = String(fiscalData.providerTransactionId || '').trim();
      const qrCodeRaw = String(fiscalData.qrCode || '').trim();
      const providerTxidFromQr = (() => {
        if (!qrCodeRaw) return '';
        const marker = '/qr/v2/';
        const index = qrCodeRaw.indexOf(marker);
        if (index < 0) return '';
        const start = index + marker.length;
        const rest = qrCodeRaw.slice(start);
        const endByField = rest.indexOf('5204');
        const candidate = (endByField >= 0 ? rest.slice(0, endByField) : rest).trim();
        return candidate.replace(/[^a-zA-Z0-9]/g, '').slice(0, 35);
      })();

      let latestPaymentStatus: string | null = null;
      let paymentMessage: string | null = null;

      if (
        String(order.Order?.status || '').toUpperCase() === 'PENDING' &&
        (paymentTransactionId || fiscalTransactionId || providerTransactionId || providerTxidFromQr)
      ) {
        try {
          const refsFromAllPixTransactions = pixTransactions
            .flatMap((tx) => {
              const txFiscal =
                tx?.fiscalData && typeof tx.fiscalData === 'object' && !Array.isArray(tx.fiscalData)
                  ? (tx.fiscalData as Record<string, unknown>)
                  : {};
              const txPaymentId = String(txFiscal.paymentTransactionId || '').trim();
              const txFiscalTransactionId = String(txFiscal.transactionId || '').trim();
              const txProviderId = String(txFiscal.providerTransactionId || '').trim();
              const txQrRaw = String(txFiscal.qrCode || '').trim();
              const txProviderFromQr = (() => {
                if (!txQrRaw) return '';
                const marker = '/qr/v2/';
                const index = txQrRaw.indexOf(marker);
                if (index < 0) return '';
                const start = index + marker.length;
                const rest = txQrRaw.slice(start);
                const endByField = rest.indexOf('5204');
                const candidate = (endByField >= 0 ? rest.slice(0, endByField) : rest).trim();
                return candidate.replace(/[^a-zA-Z0-9]/g, '').slice(0, 35);
              })();
              return [txPaymentId, txFiscalTransactionId, txProviderId, txProviderFromQr].filter(Boolean);
            })
            .filter((ref, index, arr) => arr.indexOf(ref) === index);

          const isLikelyProviderTxid = (value: string) => /^[a-zA-Z0-9]{26,35}$/.test(value);
          const isLikelyInternalPixId = (value: string) => /^pix_[a-zA-Z0-9]{26,35}$/.test(value);
          const isSafePixQueryRef = (value: string) => isLikelyProviderTxid(value) || isLikelyInternalPixId(value);
          const isInvalidTxidError = (message: string) => {
            const normalized = String(message || '').toUpperCase();
            return (
              normalized.includes('CONSULTAR.TXID') ||
              normalized.includes('COBRANCA INVALIDA') ||
              normalized.includes('COBRANÇA INVÁLIDA') ||
              normalized.includes('NAO RESPEITA O SCHEMA') ||
              normalized.includes('NÃO RESPEITA O SCHEMA')
            );
          };

          const queryRefs = [
            paymentTransactionId,
            fiscalTransactionId,
            providerTransactionId,
            providerTxidFromQr,
            ...refsFromAllPixTransactions,
          ]
            .filter(Boolean)
            .map((ref) => String(ref).trim())
            .filter((ref, index, arr) => arr.indexOf(ref) === index)
            .filter((ref) => isSafePixQueryRef(ref))
            .filter((ref, index, arr) => arr.indexOf(ref) === index);

          const isNotFoundQueryMessage = (message: string) =>
            message.includes('TRANSACAO NAO ENCONTRADA') ||
            message.includes('TRANSAÇÃO NAO ENCONTRADA') ||
            message.includes('TRANSAÇÃO NÃO ENCONTRADA') ||
            message.includes('TXID INFORMADO');

          for (const ref of queryRefs) {
            try {
              const paymentQuery = await publicPaymentService.queryPayment(ref);
              const status = String(paymentQuery.status || '').toUpperCase();
              const normalizedMessage = String(paymentQuery.message || '').trim();
              const normalizedMessageUpper = normalizedMessage.toUpperCase();
              const notFoundByProvider = isNotFoundQueryMessage(normalizedMessageUpper);

              if (status === PaymentStatus.APPROVED) {
                latestPaymentStatus = status;
                paymentMessage = normalizedMessage || paymentMessage;
                break;
              }

              if (status === PaymentStatus.PENDING) {
                if (!latestPaymentStatus || latestPaymentStatus === PaymentStatus.ERROR) {
                  latestPaymentStatus = status;
                }
                if (normalizedMessage && !notFoundByProvider) {
                  paymentMessage = normalizedMessage;
                }
                continue;
              }

              if (!latestPaymentStatus && status !== PaymentStatus.ERROR) {
                latestPaymentStatus = status;
              }
              if (normalizedMessage && !notFoundByProvider) {
                paymentMessage = normalizedMessage;
              }
            } catch (queryErr) {
              const message = (queryErr as Error)?.message || '';
              if (!isInvalidTxidError(message)) {
                server.log.warn({ orderId: id, ref, queryErr }, 'Falha ao consultar referencia PIX durante polling publico');
              }
              continue;
            }
          }

          const hasApprovedTxInDb = (order.Order?.Transaction || []).some(
            (tx) => String(tx.status || '').toUpperCase() === 'APPROVED'
          );
          if (hasApprovedTxInDb && latestPaymentStatus !== PaymentStatus.APPROVED) {
            latestPaymentStatus = PaymentStatus.APPROVED;
          }

          if (latestPaymentStatus !== PaymentStatus.APPROVED) {
            const refsToCheck = [
              paymentTransactionId,
              providerTransactionId,
              providerTxidFromQr,
              ...refsFromAllPixTransactions,
            ]
              .filter(Boolean)
              .filter((ref, index, arr) => arr.indexOf(ref) === index);
            for (const ref of refsToCheck) {
              const orchestrated = await publicPaymentService.getOrchestratedPayment(ref);
              const orchestratedStatus = String(orchestrated?.providerStatus || '').toUpperCase();
              if (orchestratedStatus === PaymentStatus.APPROVED) {
                latestPaymentStatus = PaymentStatus.APPROVED;
                paymentMessage = orchestrated?.lastMessage || paymentMessage;
                break;
              }
            }
          }

          if (latestPaymentStatus === PaymentStatus.APPROVED) {
            await prisma.$transaction(async (txDb) => {
              const locked = await txDb.order.findUnique({
                where: { id },
                include: {
                  OrderItem: {
                    include: {
                      Ticket: true,
                      TicketInstance: true,
                    },
                  },
                  Transaction: true,
                },
              });
              if (!locked) return;
              if (String(locked.status || '').toUpperCase() === 'PAID') return;

              await txDb.order.update({
                where: { id: locked.id },
                data: { status: 'PAID' },
              });

              for (const txItem of locked.Transaction) {
                if (String(txItem.paymentMethod || '').toUpperCase() !== 'PIX') continue;
                const txFiscal =
                  txItem.fiscalData && typeof txItem.fiscalData === 'object' && !Array.isArray(txItem.fiscalData)
                    ? (txItem.fiscalData as Record<string, unknown>)
                    : {};
                await txDb.transaction.update({
                  where: { id: txItem.id },
                  data: {
                    status: 'APPROVED',
                    fiscalData: {
                      ...txFiscal,
                      paymentStatus: PaymentStatus.APPROVED,
                      approvedAt: new Date().toISOString(),
                    } as any,
                  },
                });
              }

              for (const item of locked.OrderItem) {
                if (!item.Ticket) continue;
                const existingCount = (item.TicketInstance || []).filter(
                  (instance) => String(instance.status || '').toUpperCase() !== 'INVALID'
                ).length;
                const expectedCount = Math.max(1, Number(item.quantity || 1));
                const missingCount = Math.max(0, expectedCount - existingCount);
                const ticketsPerUnit = Math.max(1, Number(item.Ticket.ticketsPerUnit || 1));

                for (let i = 0; i < missingCount; i++) {
                  const instance = await txDb.ticketInstance.create({
                    data: {
                      orderItemId: item.id,
                      status: 'VALID',
                      maxUses: ticketsPerUnit,
                      usedCount: 0,
                    },
                  });
                  const qrCode = publicAccessControl.generateTicketToken(instance.id);
                  await txDb.ticketInstance.update({
                    where: { id: instance.id },
                    data: { qrCode },
                  });
                }
              }
            });

            const refreshed = await prisma.customerOrder.findFirst({
              where: {
                orderId: id,
                customerId,
              },
              include: {
                Order: {
                  include: {
                    OrderItem: {
                      include: {
                        Ticket: true,
                        TicketInstance: true,
                      },
                    },
                    Transaction: true,
                  },
                },
              },
            });

            if (refreshed?.Order) {
              await ensureTicketsForPaidOrder(id);
              await prisma.customerOrder.updateMany({
                where: { orderId: id, customerId },
                data: { paymentStatus: PaymentStatus.APPROVED },
              });
              const ensured = await prisma.customerOrder.findFirst({
                where: {
                  orderId: id,
                  customerId,
                },
                include: {
                  Order: {
                    include: {
                      OrderItem: {
                        include: {
                          Ticket: true,
                          TicketInstance: true,
                        },
                      },
                      Transaction: true,
                    },
                  },
                },
              });
              return reply.send({
                Order: ensured?.Order || refreshed.Order,
                payment: {
                  method: 'PIX',
                  status: PaymentStatus.APPROVED,
                  transactionId: paymentTransactionId || fiscalTransactionId || null,
                  pending: false,
                },
              });
            }
          }
        } catch (paymentQueryError) {
          server.log.warn(
            { orderId: id, paymentTransactionId, paymentQueryError },
            'Nao foi possivel consultar status PIX do pedido no site publico'
          );
        }
      }

      let responseOrder = order.Order;
      if (
        latestPaymentStatus === PaymentStatus.APPROVED &&
        String(order.Order?.status || '').toUpperCase() === 'PENDING'
      ) {
        const refreshedAfterApproval = await prisma.customerOrder.findFirst({
          where: {
            orderId: id,
            customerId,
          },
          include: {
            Order: {
              include: {
                OrderItem: {
                  include: {
                    Ticket: true,
                    TicketInstance: true,
                  },
                },
                Transaction: true,
              },
            },
          },
        });
        if (refreshedAfterApproval?.Order) {
          responseOrder = refreshedAfterApproval.Order;
        }
      }

      const effectiveOrderStatus = String(responseOrder?.status || '').toUpperCase();
      const effectivePaymentStatus =
        latestPaymentStatus || String(fiscalData.paymentStatus || 'PENDING').toUpperCase();
      const keepPending =
        effectiveOrderStatus === 'PENDING' && effectivePaymentStatus !== PaymentStatus.APPROVED;

      return reply.send({
        Order: responseOrder,
        payment: keepPending
          ? {
              method: 'PIX',
              status: effectivePaymentStatus,
              transactionId: paymentTransactionId || fiscalTransactionId || null,
              qrCode: fiscalData.qrCode || null,
              qrCodeBase64: fiscalData.qrCodeBase64 || null,
              expiresAt: fiscalData.expiresAt || null,
              pending: true,
              message: paymentMessage || 'Aguardando confirmacao do pagamento PIX.',
            }
          : undefined,
      });
    } catch (error) {
      server.log.error(error);
      return reply.status(500).send({ error: 'Erro ao buscar ingressos' });
    }
  });

  // ==================== INFORMAÇÕES GERAIS ====================

  /**
   * GET /api/public/info
   * Informações gerais do aquário
   */
  server.get('/api/public/info', async (request, reply) => {
    return reply.send({
      name: 'Aquário de Ubatuba',
      description: 'O maior aquário da América Latina',
      address: {
        street: 'Rua Guarani, 859',
        city: 'Ubatuba',
        state: 'SP',
        zipCode: '11680-000'
      },
      contact: {
        phone: '(12) 3833-5000',
        email: 'contato@aquariodeubatuba.com.br',
        website: 'https://aquariodeubatuba.com.br'
      },
      hours: {
        weekdays: '10:00 - 18:00',
        weekends: '09:00 - 19:00'
      },
      social: {
        facebook: 'aquariodeubatuba',
        instagram: '@aquariodeubatuba',
        youtube: 'aquariodeubatuba'
      }
    });
  });

  /**
   * GET /api/public/health
   * Health check da API pública
   */
  server.get('/api/public/health', async (request, reply) => {
    return reply.send({ 
      status: 'ok',
      timestamp: new Date().toISOString(),
      service: 'aquaticket-public-api',
      version: '1.0.0'
    });
  });
}
