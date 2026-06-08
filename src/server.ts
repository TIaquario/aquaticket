import 'dotenv/config';
import fastify from 'fastify';
import cors from '@fastify/cors';
import fastifyCompress from '@fastify/compress';
import fastifyStatic from '@fastify/static';
import fastifyRateLimit from '@fastify/rate-limit';
import fastifyMultipart from '@fastify/multipart';
import path from 'path';
import fs from 'fs';
import * as crypto from 'crypto';
import writeExcelFile from 'write-excel-file/node';
import { Server } from 'socket.io';
import { prisma } from './lib/prisma';
import { AccessControlEngine } from './services/access/AccessControlEngine';
import Redis from 'ioredis';
import { Queue } from 'bullmq';
import { AuthService } from './services/auth/AuthService';
import { UserAccessPolicyService } from './services/auth/UserAccessPolicyService';
import { authenticateToken, requireAdmin, requireCashier, requireGate } from './middleware/auth';
import { OrderCancellationService } from './services/OrderCancellationService';
import { FechamentoCaixaService } from './services/FechamentoCaixaService';
import { ReprintService } from './services/ReprintService';
import { ReportsService } from './services/ReportsService';
import { ExportService } from './services/ExportService';
import { reportsAdvancedService } from './services/ReportsAdvancedService';
import { ticketConfigService } from './services/TicketConfigService';
import { queuesMonitorService } from './services/QueuesMonitorService';
import { EcommerceService, ecommerceService } from './services/EcommerceService';
import { applyPixOperationalSettings, PaymentService } from './services/payment/PaymentService';
import { CancelPaymentResponse, PaymentMethod, PaymentStatus } from './services/payment/PaymentGateway';
import { pinpadService } from './services/hardware/PinpadService';
import { catracaService } from './services/hardware/CatracaService';
import { catracaMonitorServer } from './services/hardware/CatracaMonitorServer';
import { getCliSitefService } from './services/payment/CliSitefService';
import { CustomerAuthService } from './services/CustomerAuthService';
import { authenticateCustomer, generateCustomerToken } from './middleware/customerAuth';
import { publicRoutes } from './routes/public.routes';
import { settingsRoutes } from './routes/settings.routes';
import { TicketPricingService } from './services/TicketPricingService';
import { AuditTrailService } from './services/AuditTrailService';
import { SettingsService } from './services/SettingsService';
import zlib from 'zlib';
import { NfseAdnClient } from './services/fiscal/NfseAdnClient';
import { applyCliSitefOperationalSettings } from './services/payment/CliSitefService'; 
import { applySmartTefOperationalSettings } from './services/payment/SmartTefProvider';
import { applyPlugPagBridgeOperationalSettings } from './services/payment/PlugPagBridgeTefProvider';
import type { PlugPagAndroidDeviceResultPayload } from './services/payment/PlugPagAndroidTefProvider';
import { createRedisClient, getBullMqRedisConnection, probeRedisAvailability } from './lib/redis';

const server = fastify({
  logger: true,
  bodyLimit: 15 * 1024 * 1024,
});
const accessControl = new AccessControlEngine();
const redis = createRedisClient();
const paymentService = new PaymentService();
const catracaStatus = catracaService.getStatus();
const getPixWebhookSecret = (): string => process.env.PIX_WEBHOOK_SECRET?.trim() || '';

server.log.info(
  {
    enabled: catracaStatus.enabled,
    mode: catracaStatus.mode,
    host: catracaStatus.host || null,
    port: catracaStatus.port,
  },
  '[Catraca] Configuracao carregada'
);

let io: Server;

const stableJson = (value: unknown): string => {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`;
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableJson(obj[k])}`).join(',')}}`;
};

const buildWebhookEventId = (body: unknown, headerEventId?: string): string => {
  if (headerEventId?.trim()) return headerEventId.trim();
  const bodyObj = (body && typeof body === 'object' && !Array.isArray(body))
    ? (body as Record<string, unknown>)
    : {};
  if (typeof bodyObj.eventId === 'string' && bodyObj.eventId.trim()) {
    return bodyObj.eventId.trim();
  }
  const digest = crypto
    .createHash('sha256')
    .update(stableJson(bodyObj))
    .digest('hex');
  return `auto_${digest}`;
};

const extractPixTransactionIdFromWebhook = (body: unknown): string | null => {
  if (!body || typeof body !== 'object') return null;
  const b = body as Record<string, unknown>;

  const directCandidates = [
    b.transactionId,
    b.providerTransactionId,
    b.txid,
  ];
  for (const candidate of directCandidates) {
    if (typeof candidate === 'string' && candidate.trim()) {
      const raw = candidate.trim();
      return raw.startsWith('pix_') ? raw : `pix_${raw}`;
    }
  }

  const pixList = Array.isArray(b.pix) ? b.pix : [];
  for (const item of pixList) {
    if (item && typeof item === 'object') {
      const txid = (item as Record<string, unknown>).txid;
      if (typeof txid === 'string' && txid.trim()) {
        return `pix_${txid.trim()}`;
      }
    }
  }

  const cobranca = b.cobranca;
  if (cobranca && typeof cobranca === 'object') {
    const txid = (cobranca as Record<string, unknown>).txid;
    if (typeof txid === 'string' && txid.trim()) {
      return `pix_${txid.trim()}`;
    }
  }

  return null;
};

const parseDateOnlyLocal = (dateStr: string): Date => {
  const [year, month, day] = dateStr.split('-').map((v) => Number(v));
  if (!year || !month || !day) {
    return new Date(dateStr);
  }
  return new Date(year, month - 1, day);
};

const parseNonNegativeEnvNumber = (value: string | undefined, fallback: number): number => {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
};

const parseAllowedOrigins = (raw: string | undefined): string[] => {
  return String(raw || '')
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);
};

const parseTimeToMinutes = (time: string): number => {
  const [h, m] = String(time || '').split(':').map((v) => Number(v));
  if (!Number.isFinite(h) || !Number.isFinite(m)) return -1;
  return h * 60 + m;
};

const toLocalDateKey = (date: Date): string => {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

const toStoredDateKey = (date: Date): string => {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

const parsePgTextArray = (value: unknown): string[] => {
  if (Array.isArray(value)) {
    return value.map((v) => String(v || '').trim()).filter(Boolean);
  }
  if (typeof value !== 'string') return [];
  const text = value.trim();
  if (!text.startsWith('{') || !text.endsWith('}')) return [];
  const inner = text.slice(1, -1).trim();
  if (!inner) return [];
  return inner
    .split(',')
    .map((entry) => entry.replace(/^"+|"+$/g, '').trim())
    .filter(Boolean);
};

const PAYMENT_METHODS_ALLOWED = ['PIX', 'CREDITO', 'DEBITO', 'DINHEIRO'] as const;
type PaymentMethodAllowed = (typeof PAYMENT_METHODS_ALLOWED)[number];
let operationalPaymentColumnsEnsured = false;

const normalizePaymentMethodValue = (value: string): PaymentMethodAllowed | null => {
  const normalized = String(value || '').trim().toUpperCase();
  if (normalized === 'CREDIT') return 'CREDITO';
  if (normalized === 'DEBIT') return 'DEBITO';
  if (normalized === 'CASH') return 'DINHEIRO';
  if (PAYMENT_METHODS_ALLOWED.includes(normalized as PaymentMethodAllowed)) {
    return normalized as PaymentMethodAllowed;
  }
  return null;
};

const ensureOperationalPaymentColumns = async () => {
  if (operationalPaymentColumnsEnsured) return;
  await prisma.$executeRawUnsafe(`
    ALTER TABLE "OperationalSettings"
    ADD COLUMN IF NOT EXISTS pdv_payment_methods_enabled TEXT[] NOT NULL DEFAULT '{"PIX","DINHEIRO","CREDITO","DEBITO"}'
  `);
  await prisma.$executeRawUnsafe(`
    ALTER TABLE "OperationalSettings"
    ADD COLUMN IF NOT EXISTS site_payment_methods_enabled TEXT[] NOT NULL DEFAULT '{"PIX","CREDITO","DEBITO"}'
  `);
  operationalPaymentColumnsEnsured = true;
};

const getEnabledPaymentMethodsForChannel = async (
  channel: 'PDV' | 'SITE'
): Promise<PaymentMethodAllowed[]> => {
  await ensureOperationalPaymentColumns();
  const column = channel === 'PDV' ? 'pdv_payment_methods_enabled' : 'site_payment_methods_enabled';
  const fallback: PaymentMethodAllowed[] =
    channel === 'PDV' ? ['PIX', 'DINHEIRO', 'CREDITO', 'DEBITO'] : ['PIX', 'CREDITO', 'DEBITO'];
  try {
    const rows = await prisma.$queryRawUnsafe<Array<{ methods: unknown }>>(
      `SELECT ${column} AS methods FROM "OperationalSettings" ORDER BY "updatedAt" DESC LIMIT 1`
    );
    const methods = parsePgTextArray(rows[0]?.methods)
      .map((entry) => normalizePaymentMethodValue(entry))
      .filter((entry): entry is PaymentMethodAllowed => !!entry);
    if (methods.length === 0) return fallback;
    return [...new Set(methods)];
  } catch {
    return fallback;
  }
};

const isDateInRange = (date: Date, start?: Date | null, end?: Date | null): boolean => {
  const currentDateKey = toLocalDateKey(date);
  const startDateKey = start ? toStoredDateKey(start) : null;
  const endDateKey = end ? toStoredDateKey(end) : null;
  if (startDateKey && currentDateKey < startDateKey) return false;
  if (endDateKey && currentDateKey > endDateKey) return false;
  return true;
};

const extractPaymentTransactionId = (fiscalData: unknown): string | null => {
  if (!fiscalData || typeof fiscalData !== 'object' || Array.isArray(fiscalData)) return null;
  const data = fiscalData as Record<string, unknown>;
  const candidates = [
    data.paymentTransactionId,
    data.transactionId,
    data.providerTransactionId,
  ];
  for (const raw of candidates) {
    if (typeof raw !== 'string') continue;
    const value = raw.trim();
    if (value) return value;
  }
  return null;
};

const settlePendingOrderAfterPixApproval = async (orderId: string) => {
  if (!orderId) return false;
  const settled = await prisma.$transaction(async (txDb) => {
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
    if (!locked) return false;
    if (String(locked.status || '').toUpperCase() === 'PAID') {
      await txDb.customerOrder.updateMany({
        where: { orderId: locked.id },
        data: { paymentStatus: PaymentStatus.APPROVED },
      });
      return true;
    }

    await txDb.order.update({
      where: { id: locked.id },
      data: { status: 'PAID' },
    });

    await txDb.customerOrder.updateMany({
      where: { orderId: locked.id },
      data: { paymentStatus: PaymentStatus.APPROVED },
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
        const qrCode = accessControl.generateTicketToken(instance.id);
        await txDb.ticketInstance.update({
          where: { id: instance.id },
          data: { qrCode },
        });
      }
    }
    return true;
  });
  return settled;
};

const getPartialFinancialRefunded = (fiscalData: unknown): number => {
  if (!fiscalData || typeof fiscalData !== 'object' || Array.isArray(fiscalData)) return 0;
  const value = Number((fiscalData as Record<string, unknown>).partialFinancialRefunded || 0);
  return Number.isFinite(value) && value > 0 ? value : 0;
};

const isPixRetryWindowError = (message: unknown): boolean => {
  const text = String(message || '').toLowerCase();
  return (
    text.includes('precondicaofalhou') ||
    text.includes('pré-condição falhou') ||
    text.includes('pre-condicao falhou') ||
    (text.includes('menos de 10 segundos') && text.includes('devolu'))
  );
};

const isEcommercePixFiscalData = (paymentMethod: string, fiscalData: Record<string, unknown>): boolean => {
  if (paymentMethod !== 'PIX') return false;
  const source = String(fiscalData.source || '').trim().toLowerCase();
  const metadata =
    fiscalData.metadata && typeof fiscalData.metadata === 'object' && !Array.isArray(fiscalData.metadata)
      ? (fiscalData.metadata as Record<string, unknown>)
      : {};
  const channel = String(fiscalData.channel || metadata.channel || '').trim().toLowerCase();
  return source === 'external_api' || source === 'site_publico' || channel === 'site_publico' || channel === 'ecommerce';
};

const isEcommerceCardFiscalData = (paymentMethod: string, fiscalData: Record<string, unknown>): boolean => {
  const method = String(paymentMethod || '').toUpperCase();
  const isCard =
    method === 'CREDITO' || method === 'CREDIT' || method === 'DEBITO' || method === 'DEBIT';
  if (!isCard) return false;
  const source = String(fiscalData.source || '').trim().toLowerCase();
  const metadata =
    fiscalData.metadata && typeof fiscalData.metadata === 'object' && !Array.isArray(fiscalData.metadata)
      ? (fiscalData.metadata as Record<string, unknown>)
      : {};
  const channel = String(fiscalData.channel || metadata.channel || '').trim().toLowerCase();
  return source === 'external_api' || source === 'site_publico' || channel === 'site_publico' || channel === 'ecommerce';
};

const isGatewayTransactionNotFound = (message: unknown): boolean => {
  const text = String(message || '').toLowerCase();
  return (
    text.includes('transacao nao encontrada') ||
    text.includes('transação não encontrada') ||
    text.includes('transacao não encontrada') ||
    text.includes('transação nao encontrada')
  );
};

const isCardRefundRetryableError = (message: unknown): boolean => {
  const text = String(message || '').toLowerCase();
  return (
    text.includes('40008') ||
    text.includes('indisponibilidade temporaria para estorno de cartao') ||
    text.includes('indisponibilidade temporária para estorno de cartão') ||
    text.includes('refund_temporarily_unavailable') ||
    text.includes('transaction is not found') ||
    text.includes('pagbank cartao http 400: invalid_parameter') ||
    text.includes('transacao nao encontrada') ||
    text.includes('transação não encontrada')
  );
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

const authFingerprint = (value: string): string => {
  const raw = String(value || '').trim();
  if (!raw) return 'auth=empty';
  const head = raw.slice(0, 6);
  const tail = raw.slice(-6);
  return `auth=len:${raw.length}|${head}...${tail}`;
};

const pagbankE2eLogPath = path.join(process.cwd(), 'runtime', 'pagbank-homolog-end2end.jsonl');
const redactSensitiveLogFields = (input: any): any => {
  if (input === null || typeof input !== 'object') return input;
  if (Array.isArray(input)) return input.map((item) => redactSensitiveLogFields(item));
  const obj: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input)) {
    const lower = key.toLowerCase();
    if (lower === 'authorization' && typeof value === 'string') {
      obj[key] = `${value.slice(0, 16)}...`;
      continue;
    }
    if (lower === 'security_code' || lower === 'cvv') {
      obj[key] = '***';
      continue;
    }
    if (lower === 'number' && typeof value === 'string') {
      const digits = value.replace(/\D/g, '');
      obj[key] = digits.length >= 4 ? `**** **** **** ${digits.slice(-4)}` : '****';
      continue;
    }
    obj[key] = redactSensitiveLogFields(value);
  }
  return obj;
};
const appendPagbankE2eLog = (payload: Record<string, unknown>) => {
  try {
    fs.mkdirSync(path.dirname(pagbankE2eLogPath), { recursive: true });
    const line = `${new Date().toISOString()} ${JSON.stringify(redactSensitiveLogFields(payload))}\n`;
    fs.appendFileSync(pagbankE2eLogPath, line, 'utf8');
  } catch {
    // nao deve interromper operacao
  }
};

const resolveSiteCardApiBaseFromSettings = async (): Promise<string> => {
  const settings = (await SettingsService.getOperationalSettings()) as Record<string, unknown>;
  const explicit = String(settings.siteCardApiBaseUrl || '').trim();
  if (explicit) return explicit.replace(/\/+$/, '');
  const environment = String(settings.siteCardEnvironment || 'PRODUCAO').trim().toUpperCase();
  return environment === 'PRODUCAO' ? 'https://api.pagseguro.com' : 'https://sandbox.api.pagseguro.com';
};

const cancelEcommerceCardViaPagBank = async (params: {
  paymentTransactionId: string;
  fiscalData: Record<string, unknown>;
  amount?: number;
}): Promise<CancelPaymentResponse> => {
  const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
  const settings = (await SettingsService.getOperationalSettings()) as Record<string, unknown>;
  const auth = normalizeCardGatewayAuthorization(settings.siteCardAuthorization);
  if (!auth) {
    return {
      success: false,
      message:
        'Token PagBank (Authorization) invalido/ausente no painel. Cole o token completo sem mascaramento.',
    };
  }
  const authFp = authFingerprint(auth);

  const apiBase = await resolveSiteCardApiBaseFromSettings();
  let chargeId = String(params.paymentTransactionId || '').trim();
  const orderProviderId = String(params.fiscalData.providerTransactionId || '').trim();
  let orderId =
    (orderProviderId.startsWith('ORDE_') ? orderProviderId : '') ||
    (chargeId.startsWith('ORDE_') ? chargeId : '');
  let amountCents = Number.isFinite(Number(params.amount))
    ? Math.max(0, Math.round(Number(params.amount) * 100))
    : null;
  const authHeader = `Bearer ${auth}`;

  // Alguns fluxos antigos gravaram ORDE_* como transactionId.
  // Nesse caso, resolve a charge (CHAR_*) via GET /orders/{id}
  // e cancela sempre pela rota de charge, que é a compatível no PagBank.
  const candidate = chargeId || orderProviderId;
  if ((!chargeId || chargeId.startsWith('ORDE_')) && candidate && candidate.startsWith('ORDE_')) {
    try {
      const orderLookupUrl = `${apiBase}/orders/${encodeURIComponent(candidate)}`;
      appendPagbankE2eLog({
        tag: 'PAGBANK_E2E',
        stage: 'refund.order_lookup.request',
        orderRef: params.fiscalData?.orderId || null,
        candidate,
        method: 'GET',
        url: orderLookupUrl,
      });
      const orderResp = await fetch(`${apiBase}/orders/${encodeURIComponent(candidate)}`, {
        method: 'GET',
        headers: { Authorization: authHeader },
      });
      const raw = await orderResp.text();
      let parsed: any = {};
      try {
        parsed = raw ? JSON.parse(raw) : {};
      } catch {
        parsed = {};
      }
      appendPagbankE2eLog({
        tag: 'PAGBANK_E2E',
        stage: 'refund.order_lookup.response',
        orderRef: params.fiscalData?.orderId || null,
        candidate,
        status: orderResp.status,
        ok: orderResp.ok,
        body: parsed,
      });
      const resolvedChargeId = String(parsed?.charges?.[0]?.id || '').trim();
      const resolvedOrderId = String(parsed?.id || candidate || '').trim();
      if (resolvedOrderId && resolvedOrderId.startsWith('ORDE_')) {
        orderId = resolvedOrderId;
      }
      if (resolvedChargeId) {
        chargeId = resolvedChargeId;
        if (!amountCents) {
          const fromOrderAmount = Number(parsed?.charges?.[0]?.amount?.value);
          if (Number.isFinite(fromOrderAmount) && fromOrderAmount > 0) {
            amountCents = Math.round(fromOrderAmount);
          }
        }
      }
    } catch {
      // fallback abaixo lida com ausência de charge resolvida
    }
  }

  if (chargeId && (!amountCents || amountCents <= 0)) {
    try {
      const chargeLookupUrl = `${apiBase}/charges/${encodeURIComponent(chargeId)}`;
      appendPagbankE2eLog({
        tag: 'PAGBANK_E2E',
        stage: 'refund.charge_lookup.request',
        orderRef: params.fiscalData?.orderId || null,
        chargeId,
        method: 'GET',
        url: chargeLookupUrl,
      });
      const chargeResp = await fetch(`${apiBase}/charges/${encodeURIComponent(chargeId)}`, {
        method: 'GET',
        headers: { Authorization: authHeader },
      });
      const raw = await chargeResp.text();
      let parsed: any = {};
      try {
        parsed = raw ? JSON.parse(raw) : {};
      } catch {
        parsed = {};
      }
      appendPagbankE2eLog({
        tag: 'PAGBANK_E2E',
        stage: 'refund.charge_lookup.response',
        orderRef: params.fiscalData?.orderId || null,
        chargeId,
        status: chargeResp.status,
        ok: chargeResp.ok,
        body: parsed,
      });
      const fromChargeAmount = Number(parsed?.amount?.value);
      if (Number.isFinite(fromChargeAmount) && fromChargeAmount > 0) {
        amountCents = Math.round(fromChargeAmount);
      }
    } catch {
      // segue com fallback sem amount
    }
  }

  const attempts: Array<{ url: string; body?: Record<string, unknown> }> = [];
  if (orderId) {
    if (amountCents && amountCents > 0) {
      attempts.push({
        url: `${apiBase}/orders/${encodeURIComponent(orderId)}/cancel`,
        body: { amount: { value: amountCents } },
      });
    }
    attempts.push({ url: `${apiBase}/orders/${encodeURIComponent(orderId)}/cancel` });
  }

  if (chargeId) {
    if (amountCents && amountCents > 0) {
      attempts.push({
        url: `${apiBase}/charges/${encodeURIComponent(chargeId)}/cancel`,
        body: { amount: { value: amountCents } },
      });
    }
    attempts.push({ url: `${apiBase}/charges/${encodeURIComponent(chargeId)}/cancel` });
  }

  if (attempts.length === 0) {
    return {
      success: false,
      message: 'Sem referencia valida ORDE_*/CHAR_* no PagBank para estornar.',
    };
  }

  let lastError = 'Falha ao estornar no PagBank.';
  for (const attempt of attempts) {
    let retryable40008Count = 0;
    try {
      while (retryable40008Count < 3) {
        appendPagbankE2eLog({
          tag: 'PAGBANK_E2E',
          stage: 'refund.cancel.request',
          orderRef: params.fiscalData?.orderId || null,
          paymentTransactionId: params.paymentTransactionId,
          method: 'POST',
          url: attempt.url,
          body: attempt.body || null,
          attempt: retryable40008Count + 1,
        });
        const response = await fetch(attempt.url, {
          method: 'POST',
          headers: {
            Authorization: authHeader,
            'Content-Type': 'application/json',
          },
          body: attempt.body ? JSON.stringify(attempt.body) : undefined,
        });
        const raw = await response.text();
        let parsed: any = {};
        try {
          parsed = raw ? JSON.parse(raw) : {};
        } catch {
          parsed = { raw };
        }
        appendPagbankE2eLog({
          tag: 'PAGBANK_E2E',
          stage: 'refund.cancel.response',
          orderRef: params.fiscalData?.orderId || null,
          paymentTransactionId: params.paymentTransactionId,
          status: response.status,
          ok: response.ok,
          url: attempt.url,
          attempt: retryable40008Count + 1,
          body: parsed,
        });

        if (response.ok) {
          const cancellationId = String(parsed?.id || parsed?.charge_id || chargeId || orderProviderId || '').trim() || undefined;
          return {
            success: true,
            cancellationId,
            message: retryable40008Count > 0
              ? 'Estorno de cartao confirmado no PagBank apos retentativa automatica.'
              : 'Estorno de cartao confirmado no PagBank.',
          };
        }

        const details =
          (Array.isArray(parsed?.error_messages) && parsed.error_messages[0]?.description) ||
          parsed?.message ||
          raw ||
          `HTTP ${response.status}`;
        const text = String(details || '').toLowerCase();
        if (
          response.status === 409 &&
          (text.includes('already') || text.includes('ja') || text.includes('já') || text.includes('cancel'))
        ) {
          return {
            success: true,
            cancellationId: chargeId || orderProviderId || undefined,
            message: 'Estorno de cartao ja constava como cancelado no PagBank.',
          };
        }
        if (response.status === 400 && isCardRefundRetryableError(details)) {
          retryable40008Count += 1;
          if (retryable40008Count >= 3) {
            return {
              success: false,
              message:
                'PagBank retornou indisponibilidade temporaria para estorno de cartao (40008) apos 3 tentativas automáticas. Tente novamente em instantes.',
            };
          }
          await wait(1200 * retryable40008Count);
          continue;
        }

        lastError = `PagBank cartao HTTP ${response.status}: ${String(details).slice(0, 350)} (authMode=bearer; ${authFp})`;
        break;
      }
    } catch (error) {
      lastError = `Falha de comunicacao com PagBank: ${(error as Error).message}`;
    }
  }

  return { success: false, message: lastError };
};

const buildCapturedPaymentFiscalData = (
  existingFiscalData: unknown,
  orchestrated: {
    transactionId: string;
    providerTransactionId?: string;
    authorizationCode?: string;
    receipt?: string;
    receiptStore?: string;
    receiptCustomer?: string;
    nsuSitef?: string;
    nsuHost?: string;
    transactionDateTime?: string;
    method?: string;
    metadata?: Record<string, unknown>;
    lifecycleState?: string;
    providerStatus?: string;
    capturedAt?: Date;
  }
): Record<string, unknown> => {
  const current =
    existingFiscalData && typeof existingFiscalData === 'object' && !Array.isArray(existingFiscalData)
      ? (existingFiscalData as Record<string, unknown>)
      : {};

  const mergedMetadata =
    orchestrated.metadata && typeof orchestrated.metadata === 'object' && !Array.isArray(orchestrated.metadata)
      ? orchestrated.metadata
      : {};

  return {
    ...current,
    paymentTransactionId: orchestrated.transactionId,
    source: 'payment_orchestrator',
    provider: String((mergedMetadata.tefProvider as string | undefined) || current.provider || orchestrated.method || '').trim() || current.provider || undefined,
    providerTransactionId: orchestrated.providerTransactionId || current.providerTransactionId,
    authorizationCode: orchestrated.authorizationCode || current.authorizationCode,
    receipt: orchestrated.receipt || current.receipt,
    receiptStore: orchestrated.receiptStore || current.receiptStore,
    receiptCustomer: orchestrated.receiptCustomer || current.receiptCustomer,
    nsuSitef: orchestrated.nsuSitef || current.nsuSitef,
    nsuHost: orchestrated.nsuHost || current.nsuHost,
    nsu:
      orchestrated.nsuSitef ||
      orchestrated.nsuHost ||
      (typeof current.nsu === 'string' ? current.nsu : undefined) ||
      (typeof current.providerTransactionId === 'string' ? current.providerTransactionId : undefined),
    network:
      (typeof mergedMetadata.network === 'string' && mergedMetadata.network.trim()) ||
      (typeof current.network === 'string' ? current.network : undefined),
    transactionDateTime:
      orchestrated.transactionDateTime ||
      (typeof current.transactionDateTime === 'string' ? current.transactionDateTime : undefined),
    lifecycleState: orchestrated.lifecycleState || current.lifecycleState,
    providerStatus: orchestrated.providerStatus || current.providerStatus,
    capturedAt: orchestrated.capturedAt?.toISOString() || current.capturedAt,
  };
};

const isTimeInRange = (date: Date, openingTime: string, closingTime: string): boolean => {
  const opening = parseTimeToMinutes(openingTime);
  const closing = parseTimeToMinutes(closingTime);
  if (opening < 0 || closing < 0) return true;
  const now = date.getHours() * 60 + date.getMinutes();
  if (opening <= closing) return now >= opening && now <= closing;
  return now >= opening || now <= closing;
};

const isPdvOperationalOpen = async (at: Date = new Date()): Promise<boolean> => {
  const settings = await prisma.operationalSettings.findFirst();
  if (!settings) return true;
  if (settings.pdvSalesEnabled === false) return false;
  const openDays = Array.isArray(settings.openWeekDaysPdv) && settings.openWeekDaysPdv.length > 0
    ? settings.openWeekDaysPdv
    : Array.isArray(settings.openWeekDays) && settings.openWeekDays.length > 0
    ? settings.openWeekDays
    : [0, 1, 2, 3, 4, 5, 6];
  if (!openDays.includes(at.getDay())) return false;
  if (!isDateInRange(at, settings.pdvStartDate, settings.pdvEndDate)) return false;
  try {
    const blockedRows = await prisma.$queryRawUnsafe<Array<{ blocked_dates_pdv: unknown }>>(
      `SELECT blocked_dates_pdv FROM "OperationalSettings" WHERE id = $1 LIMIT 1`,
      settings.id
    );
    const blockedDates = parsePgTextArray(blockedRows[0]?.blocked_dates_pdv);
    if (blockedDates.includes(toLocalDateKey(at))) return false;
  } catch {
    // Fallback: se a coluna ainda nao existir, ignora bloqueio especifico por data.
  }
  return isTimeInRange(at, settings.openingTime, settings.closingTime);
};

const caixaOperadorLimites = {
  aberturaSuprimento: parseNonNegativeEnvNumber(process.env.CAIXA_MAX_ABERTURA_SUPRIMENTO_CASHIER, 5000),
  suprimento: parseNonNegativeEnvNumber(process.env.CAIXA_MAX_SUPRIMENTO_CASHIER, 5000),
  sangria: parseNonNegativeEnvNumber(process.env.CAIXA_MAX_SANGRIA_CASHIER, 5000),
  ajustePositivo: parseNonNegativeEnvNumber(process.env.CAIXA_MAX_AJUSTE_POSITIVO_CASHIER, 1000),
  ajusteNegativo: parseNonNegativeEnvNumber(process.env.CAIXA_MAX_AJUSTE_NEGATIVO_CASHIER, 1000),
};

const resolveCaixaMovimentacaoLimite = (
  role: string | undefined,
  tipo: 'SUPRIMENTO' | 'SANGRIA' | 'AJUSTE_POSITIVO' | 'AJUSTE_NEGATIVO'
): number => {
  if (role === 'ADMIN') return Number.POSITIVE_INFINITY;
  if (tipo === 'SUPRIMENTO') return caixaOperadorLimites.suprimento;
  if (tipo === 'SANGRIA') return caixaOperadorLimites.sangria;
  if (tipo === 'AJUSTE_POSITIVO') return caixaOperadorLimites.ajustePositivo;
  return caixaOperadorLimites.ajusteNegativo;
};

const ensureTicketCategoriesTable = async () => {
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS ticket_categories (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      description TEXT NULL,
      is_active BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  await prisma.$executeRawUnsafe(`
    CREATE INDEX IF NOT EXISTS idx_ticket_categories_name
    ON ticket_categories (name);
  `);
};

const verifyPixWebhookSignature = (body: unknown, signature?: string): boolean => {
  const pixWebhookSecret = getPixWebhookSecret();
  if (!pixWebhookSecret) return true;
  if (!signature) return false;
  const expected = crypto
    .createHmac('sha256', pixWebhookSecret)
    .update(stableJson(body))
    .digest('hex');

  const sig = signature.trim().toLowerCase();
  const exp = expected.trim().toLowerCase();
  const sigBuf = Buffer.from(sig, 'utf8');
  const expBuf = Buffer.from(exp, 'utf8');
  if (sigBuf.length !== expBuf.length) return false;
  return crypto.timingSafeEqual(sigBuf, expBuf);
};

const csvEscape = (value: unknown): string => {
  if (value === null || value === undefined) return '';
  const text = String(value);
  if (text.includes('"') || text.includes(',') || text.includes('\n')) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
};

const toCsvFromRows = (input: unknown): string => {
  const rows = Array.isArray(input) ? input : [input];
  if (!rows.length) return '';

  const normalized: Record<string, unknown>[] = rows.map((row) => {
    if (!row || typeof row !== 'object' || Array.isArray(row)) {
      return { value: row };
    }
    return row as Record<string, unknown>;
  });

  const headers = Array.from(
    new Set(normalized.flatMap((row) => Object.keys(row)))
  );
  if (!headers.length) return '';

  const lines = [headers.map(csvEscape).join(',')];
  for (const row of normalized) {
    const line = headers
      .map((header) => {
        const raw = row[header];
        if (raw === null || raw === undefined) return '';
        if (raw instanceof Date) return csvEscape(raw.toISOString());
        if (typeof raw === 'object') return csvEscape(JSON.stringify(raw));
        return csvEscape(raw);
      })
      .join(',');
    lines.push(line);
  }
  return lines.join('\n');
};

const prettifyHeader = (key: string): string =>
  String(key || '')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b\w/g, (c) => c.toUpperCase());

const flattenRowForXlsx = (row: Record<string, unknown>): Record<string, unknown> => {
  const flat: Record<string, unknown> = {};
  Object.entries(row).forEach(([key, value]) => {
    if (
      value &&
      typeof value === 'object' &&
      !Array.isArray(value) &&
      !(value instanceof Date)
    ) {
      Object.entries(value as Record<string, unknown>).forEach(([innerKey, innerValue]) => {
        flat[`${key}_${innerKey}`] = innerValue;
      });
      return;
    }
    flat[key] = value;
  });
  return flat;
};

const normalizeRowsForXlsx = (input: unknown): Record<string, unknown>[] => {
  const rows = Array.isArray(input) ? input : [input];
  return rows.map((row) => {
    if (!row || typeof row !== 'object' || Array.isArray(row)) {
      return { valor: row };
    }
    return flattenRowForXlsx(row as Record<string, unknown>);
  });
};

const toExcelCellValue = (raw: unknown): string | number | boolean | Date => {
  if (raw === null || raw === undefined) return '';
  if (raw instanceof Date) return raw;
  if (typeof raw === 'string' || typeof raw === 'number' || typeof raw === 'boolean') return raw;
  return JSON.stringify(raw);
};

const buildXlsxSheetData = (
  rows: Record<string, unknown>[]
): { sheetData: Array<Array<string | number | boolean | Date>>; columnWidths: Array<{ width?: number }> } => {
  const headers = Array.from(new Set(rows.flatMap((row) => Object.keys(row))));
  if (headers.length === 0) {
    return { sheetData: [['Sem dados']], columnWidths: [{ width: 16 }] };
  }

  const sheetData: Array<Array<string | number | boolean | Date>> = [];
  sheetData.push(headers.map((header) => prettifyHeader(header)));

  rows.forEach((row) => {
    sheetData.push(
      headers.map((header) => toExcelCellValue(row[header]))
    );
  });

  const columnWidths = headers.map((header, index) => {
    let maxLength = prettifyHeader(header).length;
    sheetData.forEach((line, rowIndex) => {
      if (rowIndex === 0) return;
      const value = line[index];
      const text = value instanceof Date ? value.toISOString() : String(value ?? '');
      if (text.length > maxLength) maxLength = text.length;
    });
    return { width: Math.min(Math.max(maxLength + 2, 12), 60) };
  });

  return { sheetData, columnWidths };
};

const toXlsxBufferFromRows = async (input: unknown, sheetName = 'Relatorio'): Promise<Buffer> => {
  const rows = normalizeRowsForXlsx(input);
  const { sheetData, columnWidths } = buildXlsxSheetData(rows);
  const xlsx = await writeExcelFile(sheetData, {
    sheet: String(sheetName || 'Relatorio').slice(0, 31),
    columns: columnWidths,
    stickyRowsCount: 1,
  });
  return await xlsx.toBuffer();
};

const ensureGroupSchedulingTable = async () => {
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS group_scheduling_requests (
      id TEXT PRIMARY KEY,
      kind TEXT NOT NULL DEFAULT 'SOLICITACAO',
      status TEXT NOT NULL DEFAULT 'SOLICITADO',
      source TEXT NOT NULL DEFAULT 'WHATSAPP',
      contact_name TEXT NOT NULL,
      contact_phone TEXT NOT NULL,
      contact_email TEXT,
      preferred_date DATE NOT NULL,
      preferred_time TEXT,
      group_size INT NOT NULL CHECK (group_size > 0),
      notes TEXT,
      internal_notes TEXT,
      priority TEXT NOT NULL DEFAULT 'NORMAL',
      sla_deadline TIMESTAMPTZ,
      confirmation_data JSONB,
      confirmed_at TIMESTAMPTZ,
      confirmed_by TEXT,
      created_by TEXT,
      assigned_to TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  await prisma.$executeRawUnsafe(`
    ALTER TABLE group_scheduling_requests
    ADD COLUMN IF NOT EXISTS priority TEXT NOT NULL DEFAULT 'NORMAL';
  `);

  await prisma.$executeRawUnsafe(`
    ALTER TABLE group_scheduling_requests
    ADD COLUMN IF NOT EXISTS sla_deadline TIMESTAMPTZ;
  `);

  await prisma.$executeRawUnsafe(`
    ALTER TABLE group_scheduling_requests
    ADD COLUMN IF NOT EXISTS confirmation_data JSONB;
  `);

  await prisma.$executeRawUnsafe(`
    ALTER TABLE group_scheduling_requests
    ADD COLUMN IF NOT EXISTS confirmed_at TIMESTAMPTZ;
  `);

  await prisma.$executeRawUnsafe(`
    ALTER TABLE group_scheduling_requests
    ADD COLUMN IF NOT EXISTS confirmed_by TEXT;
  `);

  await prisma.$executeRawUnsafe(`
    CREATE INDEX IF NOT EXISTS idx_group_sched_status_date
    ON group_scheduling_requests (status, preferred_date);
  `);

  await prisma.$executeRawUnsafe(`
    CREATE INDEX IF NOT EXISTS idx_group_sched_created_at
    ON group_scheduling_requests (created_at DESC);
  `);
};

const toXlsxBufferFromSheets = async (
  sheets: Array<{ sheetName?: string; data: unknown }>
): Promise<Buffer> => {
  const workbookSheets = sheets.map((sheet) => {
    const rows = normalizeRowsForXlsx(sheet.data);
    const { sheetData, columnWidths } = buildXlsxSheetData(rows);
    return {
      data: sheetData,
      sheet: String(sheet.sheetName || 'Relatorio').slice(0, 31),
      columns: columnWidths,
      stickyRowsCount: 1,
    };
  });
  const xlsx = await writeExcelFile(workbookSheets);
  return await xlsx.toBuffer();
};

type PaymentMethodCanonical = 'PIX' | 'CREDITO' | 'DEBITO' | 'DINHEIRO' | 'OUTROS';

const normalizePaymentMethod = (method: string | null | undefined): PaymentMethodCanonical => {
  const value = String(method || '').trim().toUpperCase();
  if (value === 'PIX') return 'PIX';
  if (value === 'CREDITO' || value === 'CREDIT') return 'CREDITO';
  if (value === 'DEBITO' || value === 'DEBIT') return 'DEBITO';
  if (value === 'DINHEIRO' || value === 'CASH') return 'DINHEIRO';
  return 'OUTROS';
};

const paymentMethodQueryVariants = (method: string | null | undefined): string[] => {
  const canonical = normalizePaymentMethod(method);
  if (canonical === 'CREDITO') return ['CREDITO', 'CREDIT'];
  if (canonical === 'DEBITO') return ['DEBITO', 'DEBIT'];
  if (canonical === 'DINHEIRO') return ['DINHEIRO', 'CASH'];
  if (canonical === 'PIX') return ['PIX'];
  return ['OUTROS'];
};

const hasOperationalPermission = async (
  userId: string,
  role: 'ADMIN' | 'CASHIER' | 'GATE',
  permission:
    | 'pdv.sell'
    | 'pdv.reprint'
    | 'pdv.cancel.order'
    | 'pdv.cancel.payment'
    | 'cash.open'
    | 'cash.close'
    | 'cash.movement'
) => {
  const matrix = await UserAccessPolicyService.getEffectivePermissions(userId, role);
  const map: Record<typeof permission, boolean> = {
    'pdv.sell': matrix.pdv.sell,
    'pdv.reprint': matrix.pdv.reprint,
    'pdv.cancel.order': matrix.pdv.cancelOrder,
    'pdv.cancel.payment': matrix.pdv.cancelPayment,
    'cash.open': matrix.cash.open,
    'cash.close': matrix.cash.close,
    'cash.movement': matrix.cash.movement,
  };
  return map[permission] === true;
};

const CHECKIN_DEBOUNCE_MS = parseNonNegativeEnvNumber(process.env.CHECKIN_DEBOUNCE_MS, 1500);

const acquireCheckInDebounce = async (ticketInstanceId: string, qrCodeToken: string): Promise<boolean> => {
  const tokenHash = crypto.createHash('sha1').update(String(qrCodeToken || '')).digest('hex').slice(0, 12);
  const lockKey = `checkin:lock:${ticketInstanceId}:${tokenHash}`;
  const result = await redis.set(lockKey, '1', 'PX', CHECKIN_DEBOUNCE_MS, 'NX');
  return result === 'OK';
};

const auditRequest = async (
  request: any,
  payload: {
    action: string;
    entityType: string;
    entityId?: string | null;
    status?: 'SUCCESS' | 'FAILURE';
    details?: unknown;
  }
) => {
  const userAgentRaw = request?.headers?.['user-agent'];
  const userAgent = Array.isArray(userAgentRaw) ? userAgentRaw.join('; ') : (userAgentRaw || null);
  try {
    await AuditTrailService.log({
      userId: request?.user?.userId || null,
      userEmail: request?.user?.email || null,
      userRole: request?.user?.role || null,
      action: payload.action,
      entityType: payload.entityType,
      entityId: payload.entityId || null,
      status: payload.status || 'SUCCESS',
      details: payload.details || {},
      ipAddress: request?.ip || null,
      userAgent,
    });
  } catch (auditError) {
    server.log.error({ auditError, action: payload.action }, 'Falha ao registrar auditoria');
  }
};

// Filas BullMQ
const redisEnabledAtBoot = String(process.env.AQUA_REDIS_AVAILABLE || '').trim() === '1';
const bullMqRedisConnection = redisEnabledAtBoot ? getBullMqRedisConnection() : null;
const dbUpdateQueue = redisEnabledAtBoot
  ? new Queue('dbUpdateQueue', { connection: bullMqRedisConnection! })
  : ({
      add: async () => ({ id: null, name: 'noop' }),
    } as any);
const fiscalQueue = redisEnabledAtBoot
  ? new Queue('fiscalQueue', { connection: bullMqRedisConnection! })
  : ({
      add: async () => ({ id: null, name: 'noop' }),
    } as any);
const allowedOrigins = parseAllowedOrigins(process.env.ALLOWED_ORIGINS);
const isAnyOriginAllowed = allowedOrigins.length === 0 || allowedOrigins.includes('*');
const corsOriginHandler = (origin: string | undefined, callback: (err: Error | null, allow: boolean) => void): void => {
  if (isAnyOriginAllowed) {
    callback(null, true);
    return;
  }
  if (!origin) {
    callback(null, true);
    return;
  }
  callback(null, allowedOrigins.includes(origin));
};

// Registrar o plugin de CORS
server.register(cors, {
  origin: corsOriginHandler,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: [
    'Content-Type',
    'Authorization',
    'x-api-key',
    'x-idempotency-key',
    'Cache-Control',
    'Pragma',
    'Expires',
    'X-Requested-With',
  ],
  credentials: true,
});

server.register(fastifyCompress, {
  global: true,
  encodings: ['br', 'gzip', 'deflate'],
});

const apiRateLimitMax = parseNonNegativeEnvNumber(process.env.API_RATE_LIMIT_MAX, 240);
const apiRateLimitWindowMs = parseNonNegativeEnvNumber(process.env.API_RATE_LIMIT_WINDOW_MS, 60_000);

server.register(fastifyRateLimit, {
  global: true,
  max: apiRateLimitMax,
  timeWindow: apiRateLimitWindowMs,
  allowList: ['127.0.0.1', '::1'],
  errorResponseBuilder: (_request, context) => ({
    statusCode: 429,
    error: 'Too Many Requests',
    message: `Limite de ${context.max} requisicoes em ${Math.ceil(apiRateLimitWindowMs / 1000)}s excedido.`,
  }),
});

server.register(fastifyMultipart, {
  attachFieldsToBody: false,
  limits: {
    fileSize: 200 * 1024 * 1024,
    files: 1,
  },
});

// Registrar plugin para servir arquivos estáticos (relatórios)
server.register(fastifyStatic, {
  root: path.join(process.cwd(), 'reports'),
  prefix: '/reports/files/',
});

// Arquivos de vídeo enviados pelo painel para hero e tela do comprador
server.get('/videos/:file', async (request, reply) => {
  const fileName = path.basename(String((request.params as { file?: string })?.file || '').trim());
  if (!fileName) {
    return reply.status(404).send({ error: 'Arquivo não encontrado' });
  }

  const videoPath = path.join(process.cwd(), 'site-publico', 'public', 'videos', fileName);
  if (!fs.existsSync(videoPath)) {
    return reply.status(404).send({ error: 'Arquivo não encontrado' });
  }

  const ext = path.extname(fileName).toLowerCase();
  const contentType =
    ext === '.webm'
      ? 'video/webm'
      : ext === '.ogg'
        ? 'video/ogg'
        : ext === '.mov'
          ? 'video/quicktime'
          : 'video/mp4';

  reply.header('Cache-Control', 'public, max-age=31536000, immutable');
  reply.type(contentType);
  return reply.send(fs.createReadStream(videoPath));
});

// Registrar rotas públicas da API
// Rotas públicas (site e e-commerce)
server.register(publicRoutes);

// Rotas de configurações
server.register(settingsRoutes);

// Configurar Socket.IO para WebSocket
server.ready().then(() => {
  io = new Server(server.server, {
    cors: {
      origin: isAnyOriginAllowed ? true : allowedOrigins,
      methods: ['GET', 'POST']
    }
  });

  io.on('connection', (socket) => {
    server.log.info(`Cliente conectado via WebSocket: ${socket.id}`);
    
    socket.on('disconnect', () => {
      server.log.info(`Cliente desconectado: ${socket.id}`);
    });
  });
});

server.get('/health', async (_request, reply) => {
  return reply.status(200).send({ ok: true, ts: new Date().toISOString() });
});

server.get('/ready', async (_request, reply) => {
  try {
    await prisma.$queryRawUnsafe('SELECT 1');
    await redis.ping();
    const queuesHealth = await queuesMonitorService.getAllQueuesHealth();
    const hasCriticalQueue = queuesHealth.some((queue) => queue.status === 'critical');

    if (hasCriticalQueue) {
      return reply.status(503).send({
        ok: false,
        reason: 'queue_critical',
        queues: queuesHealth,
      });
    }

    return reply.status(200).send({
      ok: true,
      ts: new Date().toISOString(),
      queues: queuesHealth,
    });
  } catch (error) {
    return reply.status(503).send({
      ok: false,
      reason: 'dependency_unavailable',
      error: (error as Error).message,
    });
  }
});

// Tipagens para as requisições
interface CheckInBody {
  qrCodeToken: string;
}

const CHECKIN_TIMEZONE = process.env.CHECKIN_TIMEZONE?.trim() || 'America/Sao_Paulo';
const VISITORS_ACTIVE_KEY = 'visitantes:atuais';
const VISITORS_COUNTER_DAY_KEY = 'visitantes:atuais:day';

const localDateKey = (value: Date): string => {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: CHECKIN_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(value);
};

const getTimeZoneOffsetMinutes = (date: Date, timeZone: string): number => {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
  const parts = formatter.formatToParts(date);
  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  const asUtc = Date.UTC(
    Number(map.year),
    Number(map.month) - 1,
    Number(map.day),
    Number(map.hour),
    Number(map.minute),
    Number(map.second)
  );
  return Math.round((asUtc - date.getTime()) / 60000);
};

const getUtcRangeForLocalDateKey = (
  dateKey: string,
  timeZone: string
): { startUtc: Date; endUtcExclusive: Date } => {
  const [y, m, d] = dateKey.split('-').map((v) => Number(v));
  if (!y || !m || !d) {
    const fallback = new Date(dateKey);
    fallback.setHours(0, 0, 0, 0);
    const end = new Date(fallback);
    end.setDate(end.getDate() + 1);
    return { startUtc: fallback, endUtcExclusive: end };
  }

  const utcGuess = Date.UTC(y, m - 1, d, 0, 0, 0, 0);
  let offsetMinutes = getTimeZoneOffsetMinutes(new Date(utcGuess), timeZone);
  let startMs = utcGuess - offsetMinutes * 60_000;
  const offsetAfter = getTimeZoneOffsetMinutes(new Date(startMs), timeZone);
  if (offsetAfter !== offsetMinutes) {
    offsetMinutes = offsetAfter;
    startMs = utcGuess - offsetMinutes * 60_000;
  }

  const endMs = startMs + 24 * 60 * 60 * 1000;
  return {
    startUtc: new Date(startMs),
    endUtcExclusive: new Date(endMs),
  };
};

const getLocalDayUtcRange = (now: Date = new Date()): { startUtc: Date; endUtcExclusive: Date } => {
  return getUtcRangeForLocalDateKey(localDateKey(now), CHECKIN_TIMEZONE);
};

const ensureVisitorsCounterCurrentDay = async (now: Date = new Date()): Promise<void> => {
  const todayKey = localDateKey(now);
  try {
    const storedDay = await redis.get(VISITORS_COUNTER_DAY_KEY);
    if (storedDay === todayKey) return;

    await redis
      .multi()
      .set(VISITORS_ACTIVE_KEY, '0')
      .set(VISITORS_COUNTER_DAY_KEY, todayKey)
      .exec();

    server.log.info(
      { todayKey, previousDay: storedDay || null },
      '[Visitantes] Contador diario reiniciado automaticamente'
    );
  } catch (error) {
    server.log.warn(
      { error: (error as Error).message, todayKey },
      '[Visitantes] Redis indisponivel no bootstrap; contador diario mantido em memoria'
    );
  }
};

const parseVisitDateKey = (value: unknown): string | null => {
  const raw = String(value || '').trim();
  const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  return `${match[1]}-${match[2]}-${match[3]}`;
};

const extractVisitDateKeyFromFiscalData = (fiscalData: unknown): string | null => {
  if (!fiscalData || typeof fiscalData !== 'object' || Array.isArray(fiscalData)) return null;
  const map = fiscalData as Record<string, unknown>;
  const metadata =
    map.metadata && typeof map.metadata === 'object' && !Array.isArray(map.metadata)
      ? (map.metadata as Record<string, unknown>)
      : null;
  return parseVisitDateKey(metadata?.visitDate);
};

async function resolveTicketAccessDate(
  ticketInstanceId: string,
  ticketData?: any
): Promise<{ date: Date | null; source: 'visit_date' | 'purchase_date' | 'unknown' }> {
  const cacheVisitDate = parseVisitDateKey(ticketData?.visitDate || ticketData?.metadata?.visitDate);
  if (cacheVisitDate) {
    const parsed = new Date(`${cacheVisitDate}T12:00:00`);
    if (!Number.isNaN(parsed.getTime())) {
      return { date: parsed, source: 'visit_date' };
    }
  }

  const fromDb = await prisma.ticketInstance.findUnique({
    where: { id: ticketInstanceId },
    select: {
      OrderItem: {
        select: {
          Order: {
            select: {
              createdAt: true,
              Transaction: {
                select: {
                  fiscalData: true,
                },
              },
            },
          },
        },
      },
    },
  });

  const transactions = fromDb?.OrderItem?.Order?.Transaction || [];
  for (const tx of transactions) {
    const visitDateKey = extractVisitDateKeyFromFiscalData(tx.fiscalData);
    if (!visitDateKey) continue;
    const parsed = new Date(`${visitDateKey}T12:00:00`);
    if (!Number.isNaN(parsed.getTime())) {
      return { date: parsed, source: 'visit_date' };
    }
  }

  const purchaseDate = fromDb?.OrderItem?.Order?.createdAt || null;
  if (purchaseDate) {
    return { date: purchaseDate, source: 'purchase_date' };
  }

  return { date: null, source: 'unknown' };
}

function isSameAccessDay(accessDate: Date, now = new Date()): boolean {
  return localDateKey(accessDate) === localDateKey(now);
}

function toOperatorFriendlyCheckInMessage(rawMessage?: string): string {
  const message = String(rawMessage || '').trim();
  if (!message) return 'Erro ao processar check-in.';
  if (/valido apenas na data da visita/i.test(message)) {
    return 'Ingresso vencido: valido apenas na data da visita.';
  }
  if (/valido apenas na data da compra/i.test(message)) {
    return 'Ingresso vencido: valido apenas no dia da compra.';
  }
  if (/qr code invalido|token_invalido|invalido ou expirado/i.test(message)) {
    return 'QR Code invalido ou expirado.';
  }
  return message;
}

async function resolveTicketInstanceIdFromQr(rawQrCodeToken: string): Promise<{ ticketInstanceId: string; source: string }> {
  const input = String(rawQrCodeToken || '').trim();
  if (!input) {
    throw new Error('QR Code token nao fornecido.');
  }

  const looksLikeDirectInstanceId = /^[a-z0-9]{20,40}$/i.test(input);
  const looksLikeJwt = /[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/.test(input);
  const shouldAttemptJwtVerification = looksLikeDirectInstanceId || looksLikeJwt || /^bearer\s+/i.test(input);

  if (shouldAttemptJwtVerification) {
    try {
      const verified = accessControl.verifyTicketToken(input);
      return { ticketInstanceId: verified.ticketInstanceId, source: 'jwt-or-id' };
    } catch {
      // Fallback por lookup direto em qrCode abaixo.
    }
  }

  const candidates = new Set<string>();
  candidates.add(input);

  const jwtMatch = input.match(/([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)/);
  if (jwtMatch?.[1]) candidates.add(jwtMatch[1]);

  const quoteMatches = input.match(/'([^']+)'/g) || [];
  for (const quoted of quoteMatches) {
    const clean = quoted.replace(/^'|'$/g, '').trim();
    if (clean) candidates.add(clean);
  }

  const numericMatches = input.match(/\d{6,20}/g) || [];
  for (const numeric of numericMatches) candidates.add(numeric);

  for (const candidate of candidates) {
    const byQrCode = await prisma.ticketInstance.findUnique({
      where: { qrCode: candidate },
      select: { id: true },
    });
    if (byQrCode?.id) {
      return { ticketInstanceId: byQrCode.id, source: 'ticketInstance.qrCode' };
    }
  }

  throw new Error('QR Code invalido ou expirado.');
}

interface OrderItemRequest {
  ticketId: string;
  quantity: number;
}

interface CreateOrderBody {
  items: OrderItemRequest[];
  userId: string; // Em um sistema real, isso viria do token de autenticação do operador
  paymentMethod: string;
  transactionId?: string;
  splitPayments?: Array<{
    paymentMethod: string;
    amount: number;
    transactionId?: string;
  }>;
}

interface CreateCortesiaBody {
  ticketId: string;
  quantity: number;
  observacao: string;
}

// ==================== ROTAS DE AUTENTICAÇÃO ====================

// POST /login - Login público
server.post('/login', async (request, reply) => {
  const { email, password } = request.body as any;
  try {
    const result = await AuthService.login(email, password);
    return reply.status(200).send(result);
  } catch (error) {
    return reply.status(401).send({ error: (error as Error).message });
  }
});

// GET /me - Dados do usuário logado
server.get('/me', { preHandler: authenticateToken }, async (request, reply) => {
  try {
    const user = await AuthService.getUserById(request.user!.userId);
    return reply.status(200).send(user);
  } catch (error) {
    return reply.status(404).send({ error: (error as Error).message });
  }
});

// GET /me/permissions - Matriz operacional do usuario logado
server.get('/me/permissions', { preHandler: authenticateToken }, async (request, reply) => {
  const role = request.user!.role as 'ADMIN' | 'CASHIER' | 'GATE';
  const permissions = await UserAccessPolicyService.getEffectivePermissions(request.user!.userId, role);
  return reply.status(200).send({ role, permissions });
});

// GET /catraca/status - Status da integracao de catraca
server.get('/catraca/status', { preHandler: [authenticateToken, requireAdmin] }, async (_request, reply) => {
  return reply.status(200).send({
    ...catracaService.getStatus(),
    monitor: catracaMonitorServer.getStatus(),
    blockOnFailure: catracaService.shouldBlockOnFailure(),
    checkedAt: new Date().toISOString(),
  });
});

// GET /catraca/monitor/events - Eventos recentes do monitor TCP da catraca
server.get('/catraca/monitor/events', { preHandler: [authenticateToken, requireGate] }, async (request, reply) => {
  const query = (request.query || {}) as { limit?: string };
  const parsedLimit = Number(query.limit || 100);
  const limit = Number.isFinite(parsedLimit) ? parsedLimit : 100;
  const parseTxHex = (raw: string) => {
    const match = String(raw || '').match(/^TX_HEX:([0-9A-F]+)$/i);
    if (!match?.[1]) return null;
    const hex = match[1].toUpperCase();
    if (hex.length < 24 || hex.slice(0, 2) !== '02') return { hex, valid: false };
    const buf = Buffer.from(hex, 'hex');
    const size = buf.readUInt16LE(1);
    const destinationId = buf.readUInt16LE(3);
    const subDestination = buf[5];
    const sourceId = buf.readUInt16LE(6);
    const commandRaw = buf.readUInt16LE(8);
    const command = commandRaw.toString(16).toUpperCase().padStart(4, '0');
    const headerChecksum = buf[10];
    const payloadHex = size > 0 && buf.length >= 12 + size ? buf.subarray(12, 12 + size).toString('hex').toUpperCase() : '';
    const payloadChecksum = size > 0 && buf.length > 12 + size ? buf[12 + size] : null;
    return {
      hex,
      valid: true,
      stx: buf[0],
      size,
      destinationId,
      subDestination,
      sourceId,
      command,
      headerChecksum,
      payloadHex,
      payloadChecksum,
      etx: buf[11],
    };
  };
  const events = catracaMonitorServer.getRecentEvents(limit).map((event) => ({
    ...event,
    parsed: parseTxHex(event.raw),
  }));
  return reply.status(200).send({
    monitor: catracaMonitorServer.getStatus(),
    events,
    fetchedAt: new Date().toISOString(),
  });
});

// POST /catraca/test-connect - Testa conectividade com catraca
server.post('/catraca/test-connect', { preHandler: [authenticateToken, requireAdmin] }, async (_request, reply) => {
  try {
    const result = await catracaService.testConnection();
    return reply.status(result.success ? 200 : 502).send(result);
  } catch (error) {
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// POST /catraca/test-release - Disparo manual de liberacao para teste
server.post('/catraca/test-release', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const body = (request.body || {}) as {
    ticketInstanceId?: string;
    qrCodeToken?: string;
    ticketName?: string;
    orderId?: string;
    remainingUses?: number;
    mode?: 'technical' | 'real';
  };

  const mode = body.mode === 'real' ? 'real' : 'technical';
  const ticketInstanceId = (body.ticketInstanceId || `manual_${Date.now()}`).trim();
  const qrCodeToken =
    mode === 'real'
      ? (body.qrCodeToken || `manual_token_${Date.now()}`).trim()
      : 'TESTE_TECNICO';

  try {
    const result = await catracaService.releaseAccess({
      ticketInstanceId,
      qrCodeToken,
      ticketName: body.ticketName || (mode === 'real' ? 'Teste manual (real)' : 'Teste tecnico (sem validar QR)'),
      orderId: body.orderId || null,
      remainingUses: Number.isFinite(Number(body.remainingUses)) ? Number(body.remainingUses) : undefined,
    });
    return reply.status(result.success ? 200 : 502).send({
      ...result,
      mode,
      message:
        mode === 'technical'
          ? `${result.message} (modo tecnico sem validacao de QR)`
          : result.message,
    });
  } catch (error) {
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// POST /catraca/test-raw-hex - Envia comando hexadecimal bruto para depuracao de protocolo
server.post('/catraca/test-raw-hex', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const body = (request.body || {}) as { hex?: string; host?: string; port?: number };
  const hex = String(body.hex || '').trim();
  if (!hex) {
    return reply.status(400).send({ error: 'Campo "hex" e obrigatorio.' });
  }

  const host = body.host ? String(body.host).trim() : undefined;
  const port = Number.isFinite(Number(body.port)) ? Number(body.port) : undefined;

  try {
    const result = await catracaService.sendRawHex(hex, { host, port });
    return reply.status(result.success ? 200 : 502).send(result);
  } catch (error) {
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// POST /users - Criar usuário (apenas ADMIN)
server.post('/users', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const { email, name, password, role } = request.body as any;
  try {
    const user = await AuthService.createUser({ email, name, password, role });
    return reply.status(201).send(user);
  } catch (error) {
    return reply.status(400).send({ error: (error as Error).message });
  }
});

// GET /users - Listar usuários (apenas ADMIN)
server.get('/users', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  try {
    const users = await AuthService.listUsers();
    return reply.status(200).send(users);
  } catch (error) {
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// PATCH /users/:id/status - Ativar/desativar usuário (apenas ADMIN)
server.patch('/users/:id/status', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const { id } = request.params as any;
  const { isActive } = request.body as any;
  try {
    const user = await AuthService.updateUserStatus(id, isActive);
    return reply.status(200).send(user);
  } catch (error) {
    return reply.status(400).send({ error: (error as Error).message });
  }
});

// PATCH /users/:id/profile - Editar perfil do usuario (ADMIN)
server.patch('/users/:id/profile', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const { id } = request.params as any;
  const { name, email, role } = request.body as any;
  try {
    const updated = await AuthService.updateUserProfile(id, { name, email, role });
    return reply.status(200).send(updated);
  } catch (error) {
    return reply.status(400).send({ error: (error as Error).message });
  }
});

// POST /users/:id/reset-password - Redefinir senha de usuario (ADMIN)
server.post('/users/:id/reset-password', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const { id } = request.params as any;
  const { newPassword } = request.body as any;
  try {
    const result = await AuthService.adminResetUserPassword(id, newPassword);
    return reply.status(200).send(result);
  } catch (error) {
    return reply.status(400).send({ error: (error as Error).message });
  }
});

// GET /users/:id/access - Obter permissoes efetivas e policy customizada (ADMIN)
server.get('/users/:id/access', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const { id } = request.params as any;
  try {
    const user = await AuthService.getUserById(id);
    const customPolicy = await UserAccessPolicyService.getRawPolicy(id);
    const effectivePermissions = await UserAccessPolicyService.getEffectivePermissions(
      id,
      user.role as 'ADMIN' | 'CASHIER' | 'GATE'
    );
    return reply.status(200).send({
      userId: id,
      role: user.role,
      customPolicy,
      effectivePermissions,
    });
  } catch (error) {
    return reply.status(400).send({ error: (error as Error).message });
  }
});

// PUT /users/:id/access - Salvar policy customizada de permissoes (ADMIN)
server.put('/users/:id/access', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const { id } = request.params as any;
  const { permissions } = request.body as any;
  try {
    await AuthService.getUserById(id);
    await UserAccessPolicyService.setUserPolicy(id, permissions || {});
    const user = await AuthService.getUserById(id);
    const effectivePermissions = await UserAccessPolicyService.getEffectivePermissions(
      id,
      user.role as 'ADMIN' | 'CASHIER' | 'GATE'
    );
    return reply.status(200).send({
      success: true,
      message: 'Permissoes atualizadas com sucesso',
      effectivePermissions,
    });
  } catch (error) {
    return reply.status(400).send({ error: (error as Error).message });
  }
});

// POST /change-password - Alterar senha
server.post('/change-password', { preHandler: authenticateToken }, async (request, reply) => {
  const { oldPassword, newPassword } = request.body as any;
  try {
    const result = await AuthService.changePassword(request.user!.userId, oldPassword, newPassword);
    return reply.status(200).send(result);
  } catch (error) {
    return reply.status(400).send({ error: (error as Error).message });
  }
});

// POST /admin/verify-password - Validar senha admin para acoes sensiveis no PDV
server.post('/admin/verify-password', { preHandler: [authenticateToken, requireCashier] }, async (request, reply) => {
  const { adminPassword } = request.body as { adminPassword?: string };
  const password = String(adminPassword || '').trim();

  if (!password) {
    return reply.status(400).send({ error: 'Senha admin obrigatoria.' });
  }

  try {
    const admin = await AuthService.verifyActiveAdminPassword(password);
    if (!admin) {
      return reply.status(422).send({ error: 'Senha admin invalida.' });
    }
    return reply.status(200).send({
      valid: true,
      adminId: admin.id,
      adminName: admin.name,
    });
  } catch {
    return reply.status(422).send({ error: 'Senha admin invalida.' });
  }
});

// ==================== ROTAS PÚBLICAS ====================

// Endpoint para buscar as categorias de ingresso (novo)
server.get('/ticket-categories', async (request, reply) => {
  try {
    if (!(await isPdvOperationalOpen())) {
      return reply.status(403).send({ error: 'PDV indisponivel no momento conforme configuracao operacional.' });
    }

    const now = new Date();
    const tickets = await prisma.ticket.findMany({
      where: {
        isActive: true,
        allowPdv: true,
        OR: [{ saleStartAt: null }, { saleStartAt: { lte: now } }],
        AND: [{ OR: [{ saleEndAt: null }, { saleEndAt: { gte: now } }] }],
      },
      include: { TicketBatch: true },
      orderBy: { name: 'asc' },
    });

    const normalized = tickets.map((ticket) => {
      const pricing = TicketPricingService.resolvePrice(ticket, 'PDV', now);
      return {
        ...ticket,
        price: pricing.unitPrice,
        basePrice: ticket.price,
        activeBatchId: pricing.batchId,
        activeBatchName: pricing.batchName,
      };
    });

    return reply.status(200).send(normalized);
  } catch (error) {
    server.log.error(error);
    return reply.status(500).send({ error: 'Falha ao buscar categorias de ingresso.' });
  }
});

type ComboPeriod = 'today' | '7d' | '30d';

type ComboTempoRealMetrics = {
  totalCombosVendidos: number;
  totalEntradasCombo: number;
  totalEntradasConsumidas: number;
  totalEntradasPendentes: number;
  taxaConsumoPct: number;
  porProduto: Array<{
    ticketId: string;
    ticketNome: string;
    combosVendidos: number;
    entradasTotais: number;
    entradasConsumidas: number;
    entradasPendentes: number;
    taxaConsumoPct: number;
  }>;
};

type TicketTempoRealMetrics = {
  totalItensVendidos: number;
  totalEntradas: number;
  totalEntradasConsumidas: number;
  totalEntradasPendentes: number;
  taxaConsumoPct: number;
  porProduto: Array<{
    ticketId: string;
    ticketNome: string;
    itensVendidos: number;
    entradasTotais: number;
    entradasConsumidas: number;
    entradasPendentes: number;
    taxaConsumoPct: number;
  }>;
};

const resolveComboPeriodStart = (period: ComboPeriod): Date => {
  const base = getLocalDayUtcRange().startUtc;
  if (period === '7d') {
    base.setDate(base.getDate() - 6);
  } else if (period === '30d') {
    base.setDate(base.getDate() - 29);
  }
  return base;
};

const computeComboTempoRealMetrics = async (startDate: Date): Promise<ComboTempoRealMetrics> => {
  const combosRaw = await prisma.$queryRaw<Array<{
    ticket_id: string;
    ticket_nome: string;
    combos_vendidos: number;
    entradas_totais: number;
    entradas_consumidas: number;
  }>>`
    WITH combos_sold AS (
      SELECT
        t.id AS ticket_id,
        t.name AS ticket_nome,
        SUM(oi.quantity)::int AS combos_vendidos,
        SUM((oi.quantity * COALESCE(t."ticketsPerUnit", 1)))::int AS entradas_totais
      FROM "Order" o
      JOIN "OrderItem" oi ON oi."orderId" = o.id
      JOIN "Ticket" t ON t.id = oi."ticketId"
      WHERE o.status = 'PAID'
        AND o."createdAt" >= ${startDate}
        AND COALESCE(t."ticketsPerUnit", 1) > 1
      GROUP BY t.id, t.name
    ),
    combos_used AS (
      SELECT
        oi."ticketId" AS ticket_id,
        COALESCE(SUM(ti."usedCount"), 0)::int AS entradas_consumidas
      FROM "Order" o
      JOIN "OrderItem" oi ON oi."orderId" = o.id
      JOIN "Ticket" t ON t.id = oi."ticketId"
      JOIN "TicketInstance" ti ON ti."orderItemId" = oi.id
      WHERE o.status = 'PAID'
        AND o."createdAt" >= ${startDate}
        AND COALESCE(t."ticketsPerUnit", 1) > 1
      GROUP BY oi."ticketId"
    )
    SELECT
      cs.ticket_id,
      cs.ticket_nome,
      cs.combos_vendidos,
      cs.entradas_totais,
      COALESCE(cu.entradas_consumidas, 0)::int AS entradas_consumidas
    FROM combos_sold cs
    LEFT JOIN combos_used cu ON cu.ticket_id = cs.ticket_id
    ORDER BY cs.entradas_totais DESC, cs.ticket_nome ASC
  `;

  const combosPorProduto = combosRaw.map((row) => {
    const combosVendidos = Number(row.combos_vendidos || 0);
    const entradasTotais = Number(row.entradas_totais || 0);
    const entradasConsumidas = Number(row.entradas_consumidas || 0);
    const entradasPendentes = Math.max(0, entradasTotais - entradasConsumidas);
    const taxaConsumoPct = entradasTotais > 0 ? Number(((entradasConsumidas / entradasTotais) * 100).toFixed(2)) : 0;
    return {
      ticketId: String(row.ticket_id),
      ticketNome: String(row.ticket_nome),
      combosVendidos,
      entradasTotais,
      entradasConsumidas,
      entradasPendentes,
      taxaConsumoPct,
    };
  });

  const totalCombosVendidos = combosPorProduto.reduce((acc, row) => acc + row.combosVendidos, 0);
  const totalEntradasCombo = combosPorProduto.reduce((acc, row) => acc + row.entradasTotais, 0);
  const totalEntradasConsumidas = combosPorProduto.reduce((acc, row) => acc + row.entradasConsumidas, 0);
  const totalEntradasPendentes = Math.max(0, totalEntradasCombo - totalEntradasConsumidas);
  const taxaConsumoPct = totalEntradasCombo > 0
    ? Number(((totalEntradasConsumidas / totalEntradasCombo) * 100).toFixed(2))
    : 0;

  return {
    totalCombosVendidos,
    totalEntradasCombo,
    totalEntradasConsumidas,
    totalEntradasPendentes,
    taxaConsumoPct,
    porProduto: combosPorProduto,
  };
};

const computeTicketTempoRealMetrics = async (startDate: Date): Promise<TicketTempoRealMetrics> => {
  const ticketsRaw = await prisma.$queryRaw<Array<{
    ticket_id: string;
    ticket_nome: string;
    itens_vendidos: number;
    entradas_totais: number;
    entradas_consumidas: number;
  }>>`
    WITH tickets_sold AS (
      SELECT
        t.id AS ticket_id,
        t.name AS ticket_nome,
        SUM(oi.quantity)::int AS itens_vendidos,
        SUM((oi.quantity * COALESCE(t."ticketsPerUnit", 1)))::int AS entradas_totais
      FROM "Order" o
      JOIN "OrderItem" oi ON oi."orderId" = o.id
      JOIN "Ticket" t ON t.id = oi."ticketId"
      WHERE o.status = 'PAID'
        AND o."createdAt" >= ${startDate}
      GROUP BY t.id, t.name
    ),
    tickets_used AS (
      SELECT
        oi."ticketId" AS ticket_id,
        COALESCE(SUM(ti."usedCount"), 0)::int AS entradas_consumidas
      FROM "Order" o
      JOIN "OrderItem" oi ON oi."orderId" = o.id
      JOIN "Ticket" t ON t.id = oi."ticketId"
      JOIN "TicketInstance" ti ON ti."orderItemId" = oi.id
      WHERE o.status = 'PAID'
        AND o."createdAt" >= ${startDate}
      GROUP BY oi."ticketId"
    )
    SELECT
      ts.ticket_id,
      ts.ticket_nome,
      ts.itens_vendidos,
      ts.entradas_totais,
      COALESCE(tu.entradas_consumidas, 0)::int AS entradas_consumidas
    FROM tickets_sold ts
    LEFT JOIN tickets_used tu ON tu.ticket_id = ts.ticket_id
    ORDER BY ts.entradas_totais DESC, ts.ticket_nome ASC
  `;

  const porProduto = ticketsRaw.map((row) => {
    const itensVendidos = Number(row.itens_vendidos || 0);
    const entradasTotais = Number(row.entradas_totais || 0);
    const entradasConsumidas = Number(row.entradas_consumidas || 0);
    const entradasPendentes = Math.max(0, entradasTotais - entradasConsumidas);
    const taxaConsumoPct = entradasTotais > 0 ? Number(((entradasConsumidas / entradasTotais) * 100).toFixed(2)) : 0;
    return {
      ticketId: String(row.ticket_id),
      ticketNome: String(row.ticket_nome),
      itensVendidos,
      entradasTotais,
      entradasConsumidas,
      entradasPendentes,
      taxaConsumoPct,
    };
  });

  const totalItensVendidos = porProduto.reduce((acc, row) => acc + row.itensVendidos, 0);
  const totalEntradas = porProduto.reduce((acc, row) => acc + row.entradasTotais, 0);
  const totalEntradasConsumidas = porProduto.reduce((acc, row) => acc + row.entradasConsumidas, 0);
  const totalEntradasPendentes = Math.max(0, totalEntradas - totalEntradasConsumidas);
  const taxaConsumoPct = totalEntradas > 0 ? Number(((totalEntradasConsumidas / totalEntradas) * 100).toFixed(2)) : 0;

  return {
    totalItensVendidos,
    totalEntradas,
    totalEntradasConsumidas,
    totalEntradasPendentes,
    taxaConsumoPct,
    porProduto,
  };
};

server.get<{ Querystring: { period?: ComboPeriod } }>(
  '/dashboard/combos-metrics',
  { preHandler: [authenticateToken, requireAdmin] },
  async (request, reply) => {
    try {
      const period = (request.query?.period || 'today') as ComboPeriod;
      if (!['today', '7d', '30d'].includes(period)) {
        return reply.status(400).send({ error: 'Periodo invalido. Use: today, 7d ou 30d.' });
      }
      const startDate = resolveComboPeriodStart(period);
      const metrics = await computeComboTempoRealMetrics(startDate);
      return reply.status(200).send({
        period,
        startDate: startDate.toISOString(),
        ...metrics,
      });
    } catch (error) {
      server.log.error(error);
      return reply.status(500).send({ error: 'Falha ao buscar metricas de combos.' });
    }
  }
);

server.get<{ Querystring: { period?: ComboPeriod } }>(
  '/dashboard/tickets-metrics',
  { preHandler: [authenticateToken, requireAdmin] },
  async (request, reply) => {
    try {
      const period = (request.query?.period || 'today') as ComboPeriod;
      if (!['today', '7d', '30d'].includes(period)) {
        return reply.status(400).send({ error: 'Periodo invalido. Use: today, 7d ou 30d.' });
      }
      const startDate = resolveComboPeriodStart(period);
      const metrics = await computeTicketTempoRealMetrics(startDate);
      return reply.status(200).send({
        period,
        startDate: startDate.toISOString(),
        ...metrics,
      });
    } catch (error) {
      server.log.error(error);
      return reply.status(500).send({ error: 'Falha ao buscar metricas de ingressos.' });
    }
  }
);

// Endpoint para Métricas em Tempo Real
server.get('/dashboard/metrics', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  try {
    const now = new Date();
    const { startUtc: todayStartUtc, endUtcExclusive: todayEndUtcExclusive } = getLocalDayUtcRange(now);
    await ensureVisitorsCounterCurrentDay(now);

    const visitantesAtuais = await redis.get(VISITORS_ACTIVE_KEY) || '0';
    
    const vendasHoje = await prisma.order.aggregate({
      where: {
        status: 'PAID',
        createdAt: { gte: todayStartUtc, lt: todayEndUtcExclusive }
      },
      _sum: { total: true },
      _count: true
    });

    const vendasPorHora = await prisma.$queryRaw<Array<{ hora: number; total: number; count: number }>>`
      SELECT 
        EXTRACT(HOUR FROM "createdAt") as hora,
        SUM(total) as total,
        COUNT(*) as count
      FROM "Order"
      WHERE status = 'PAID' 
        AND "createdAt" >= ${todayStartUtc}
        AND "createdAt" < ${todayEndUtcExclusive}
      GROUP BY EXTRACT(HOUR FROM "createdAt")
      ORDER BY hora ASC
    `;

    const capacidadeMaxima = parseInt(await redis.get('capacidade:maxima') || '500');
    const visitantesAtivos = parseInt(visitantesAtuais);
    const percentualOcupacao = (visitantesAtivos / capacidadeMaxima) * 100;

    const vendasPausadas = await redis.get('vendas:pausadas') === 'true';
    const caixasAbertos = await prisma.fechamentoCaixa.count({
      where: { status: 'ABERTO' },
    });

    // Buscar usuário E-commerce
    const ecommerceUser = await prisma.user.findUnique({
      where: { email: 'ecommerce@aquaticket.com' },
      select: { id: true }
    });

    // Métricas de vendas online vs física
    let vendasOnline = { total: 0, quantidade: 0 };
    let vendasFisica = { total: 0, quantidade: 0 };
    let vendasPorCategoria: Array<{
      categoria: string;
      total: number;
      ingressos: number;
      quantidade: number;
      participacaoPct: number;
    }> = [];
    let alertasMix: Array<{
      categoria: string;
      media7dPct: number;
      hojePct: number;
      quedaPct: number;
    }> = [];
    let alertasRupturaEstoque: Array<{
      categoria: string;
      ingressosAtivosSemEstoque: number;
    }> = [];
    let combosTempoReal: {
      totalCombosVendidos: number;
      totalEntradasCombo: number;
      totalEntradasConsumidas: number;
      totalEntradasPendentes: number;
      taxaConsumoPct: number;
      porProduto: Array<{
        ticketId: string;
        ticketNome: string;
        combosVendidos: number;
        entradasTotais: number;
        entradasConsumidas: number;
        entradasPendentes: number;
        taxaConsumoPct: number;
      }>;
    } = {
      totalCombosVendidos: 0,
      totalEntradasCombo: 0,
      totalEntradasConsumidas: 0,
      totalEntradasPendentes: 0,
      taxaConsumoPct: 0,
      porProduto: [],
    };

    if (ecommerceUser) {
      const vendasOnlineData = await prisma.order.aggregate({
        where: {
          status: 'PAID',
          createdAt: { gte: todayStartUtc, lt: todayEndUtcExclusive },
          userId: ecommerceUser.id
        },
        _sum: { total: true },
        _count: true
      });

      const vendasFisicaData = await prisma.order.aggregate({
        where: {
          status: 'PAID',
          createdAt: { gte: todayStartUtc, lt: todayEndUtcExclusive },
          userId: { not: ecommerceUser.id }
        },
        _sum: { total: true },
        _count: true
      });

      vendasOnline = {
        total: vendasOnlineData._sum.total || 0,
        quantidade: vendasOnlineData._count || 0
      };

      vendasFisica = {
        total: vendasFisicaData._sum.total || 0,
        quantidade: vendasFisicaData._count || 0
      };
    }

    const vendasCategoriaRaw = await prisma.$queryRaw<Array<{
      categoria: string;
      total: number;
      ingressos: number;
      quantidade: number;
    }>>`
      SELECT
        COALESCE(NULLIF(TRIM(t.category), ''), 'Sem categoria') AS categoria,
        SUM(oi.price * oi.quantity)::float AS total,
        SUM(oi.quantity)::int AS ingressos,
        COUNT(DISTINCT o.id)::int AS quantidade
      FROM "Order" o
      JOIN "OrderItem" oi ON oi."orderId" = o.id
      LEFT JOIN "Ticket" t ON t.id = oi."ticketId"
      WHERE o.status = 'PAID'
        AND o."createdAt" >= ${todayStartUtc}
        AND o."createdAt" < ${todayEndUtcExclusive}
      GROUP BY 1
      ORDER BY SUM(oi.price * oi.quantity) DESC
      LIMIT 10
    `;

    const totalHojeValor = Number(vendasHoje._sum.total || 0);
    vendasPorCategoria = vendasCategoriaRaw.map((row) => {
      const total = Number(row.total || 0);
      return {
        categoria: row.categoria,
        total,
        ingressos: Number(row.ingressos || 0),
        quantidade: Number(row.quantidade || 0),
        participacaoPct: totalHojeValor > 0 ? Number(((total / totalHojeValor) * 100).toFixed(2)) : 0,
      };
    });

    const seteDiasAtras = new Date(todayStartUtc);
    seteDiasAtras.setDate(todayStartUtc.getDate() - 7);

    const mixHistoricoRaw = await prisma.$queryRaw<Array<{
      categoria: string;
      media_7d_pct: number;
    }>>`
      WITH daily_category AS (
        SELECT
          DATE_TRUNC('day', o."createdAt")::date AS dia,
          COALESCE(NULLIF(TRIM(t.category), ''), 'Sem categoria') AS categoria,
          SUM(oi.price * oi.quantity)::float AS total
        FROM "Order" o
        JOIN "OrderItem" oi ON oi."orderId" = o.id
        LEFT JOIN "Ticket" t ON t.id = oi."ticketId"
        WHERE o.status = 'PAID'
          AND o."createdAt" >= ${seteDiasAtras}
          AND o."createdAt" < ${todayStartUtc}
        GROUP BY 1, 2
      ),
      daily_with_pct AS (
        SELECT
          dia,
          categoria,
          total,
          CASE
            WHEN SUM(total) OVER (PARTITION BY dia) > 0
              THEN (total / SUM(total) OVER (PARTITION BY dia)) * 100
            ELSE 0
          END AS pct
        FROM daily_category
      )
      SELECT
        categoria,
        AVG(pct)::float AS media_7d_pct
      FROM daily_with_pct
      GROUP BY categoria
    `;

    const pctHojeMap = new Map(vendasPorCategoria.map((row) => [row.categoria, row.participacaoPct]));
    alertasMix = mixHistoricoRaw
      .map((row) => {
        const media7dPct = Number(row.media_7d_pct || 0);
        const hojePct = Number(pctHojeMap.get(row.categoria) || 0);
        const quedaPct = media7dPct > 0 ? Number((((media7dPct - hojePct) / media7dPct) * 100).toFixed(2)) : 0;
        return {
          categoria: row.categoria,
          media7dPct: Number(media7dPct.toFixed(2)),
          hojePct: Number(hojePct.toFixed(2)),
          quedaPct,
        };
      })
      .filter((row) => row.media7dPct >= 5 && row.hojePct < row.media7dPct * 0.7)
      .sort((a, b) => b.quedaPct - a.quedaPct)
      .slice(0, 5);

    const rupturaRaw = await prisma.$queryRaw<Array<{
      categoria: string;
      ingressos_ativos_sem_estoque: number;
    }>>`
      SELECT
        COALESCE(NULLIF(TRIM(category), ''), 'Sem categoria') AS categoria,
        COUNT(*)::int AS ingressos_ativos_sem_estoque
      FROM "Ticket"
      WHERE "isActive" = true
        AND stock <= 0
      GROUP BY 1
      ORDER BY 2 DESC, 1 ASC
    `;

    alertasRupturaEstoque = rupturaRaw.map((row) => ({
      categoria: row.categoria,
      ingressosAtivosSemEstoque: Number(row.ingressos_ativos_sem_estoque || 0),
    }));

    combosTempoReal = await computeComboTempoRealMetrics(todayStartUtc);

    return reply.status(200).send({
      visitantesAtuais: visitantesAtivos,
      capacidadeMaxima,
      percentualOcupacao: Math.round(percentualOcupacao),
      vendasHoje: {
        total: vendasHoje._sum.total || 0,
        quantidade: vendasHoje._count || 0
      },
      vendasOnline,
      vendasFisica,
      vendasPorCategoria,
      alertasExecutivos: {
        mixCategoria: alertasMix,
        rupturaEstoqueCategoria: alertasRupturaEstoque,
      },
      caixasAbertos,
      vendasPorHora: vendasPorHora.map(v => ({
        hora: Number(v.hora),
        total: Number(v.total),
        quantidade: Number(v.count)
      })),
      combosTempoReal,
      vendasPausadas
    });
  } catch (error) {
    server.log.error(error);
    return reply.status(500).send({ error: 'Falha ao buscar métricas.' });
  }
});

// GET /pdv/status - Status operacional simplificado para tela de caixa
server.get('/pdv/status', { preHandler: [authenticateToken, requireCashier] }, async (_request, reply) => {
  try {
    const vendasPausadas = (await redis.get('vendas:pausadas')) === 'true';
    const tefProvider = (process.env.TEF_PROVIDER || '').trim().toLowerCase();
    /** Quando true, o PDV não deve usar rotas/polling de sessão interativa CliSiTef (ex.: Smart POS + PlugPag Android). */
    const tefDisableClisitefSessionUi = tefProvider === 'plugpag_android';
    return reply.status(200).send({
      vendasPausadas,
      checkedAt: new Date().toISOString(),
      tefDisableClisitefSessionUi,
    });
  } catch (error) {
    server.log.error({ error }, 'Erro ao consultar status operacional do PDV');
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// Endpoint para Log de Transmissão SEFAZ 
server.get('/fiscal/status', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => { 
  try {
    const movimentacoes = await prisma.movimentacaoFiscal.findMany({
      take: 50,
      orderBy: { createdAt: 'desc' },
      include: {
        Order: {
          select: {
            id: true,
            total: true,
            createdAt: true
          }
        }
      }
    });

    const movimentacoesFormatadas = movimentacoes.map(m => ({
      id: m.id,
      orderId: m.orderId,
      status: m.status,
      contingencia: m.contingencia,
      errorLog: m.errorLog,
      createdAt: m.createdAt,
      updatedAt: m.updatedAt,
      order: m.Order
    }));

    const statusSummary = {
      total: movimentacoes.length,
      contingencia: movimentacoes.filter(m => m.contingencia).length,
      falha: movimentacoes.filter(m => m.status === 'FALHA').length,
      enviado: movimentacoes.filter(m => m.status === 'ENVIADO').length,
      processando: movimentacoes.filter(m => m.status === 'PROCESSANDO').length
    };

    return reply.status(200).send({
      movimentacoes: movimentacoesFormatadas,
      summary: statusSummary
    });
  } catch (error) {
    server.log.error(error);
    return reply.status(500).send({ error: 'Falha ao buscar status fiscal.' });
  } 
}); 

server.get('/fiscal/nfse/historico', { preHandler: [authenticateToken, requireAdmin] }, async (_request, reply) => {
  try {
    const movimentacoes = await prisma.movimentacaoFiscal.findMany({
      take: 200,
      orderBy: { updatedAt: 'desc' },
      include: {
        Order: {
          select: {
            id: true,
            total: true,
            createdAt: true,
          },
        },
      },
    });

    const notas = movimentacoes.map((mov) => parseNfseHistoryEntry(mov));
    return reply.status(200).send({
      success: true,
      total: notas.length,
      notas,
    });
  } catch (error) {
    server.log.error({ error }, 'Erro ao montar historico NFS-e');
    return reply.status(500).send({ success: false, error: 'Falha ao carregar histórico da NFS-e.' });
  }
});

const buildNfseAdnClientFromSettings = async () => {
  const settings = (await SettingsService.getOperationalSettings()) as Record<string, unknown>;
  const company = ((await SettingsService.getCompanySettings()) || {}) as Record<string, unknown>;
  return new NfseAdnClient({
    enabled: Boolean(settings.nfseEnabled),
    environment: String(settings.nfseEnvironment || 'HOMOLOGACAO').toUpperCase() === 'PRODUCAO' ? 'PRODUCAO' : 'HOMOLOGACAO',
    baseUrlHomolog: String(settings.nfseAdnBaseUrlHomolog || ''),
    baseUrlProd: String(settings.nfseAdnBaseUrlProd || ''),
    certPath: String(settings.nfseAdnCertPath || ''),
    keyPath: String(settings.nfseAdnKeyPath || ''),
    pfxPath: String(settings.nfseAdnPfxPath || ''),
    pfxPassphrase: String(settings.nfseAdnPfxPassphrase || ''),
    cnpjConsulta: String(settings.nfseAdnCnpjConsulta || ''),
    defaultPrestadorCnpj: String(company.document || '').trim(),
    defaultPrestadorInscricaoMunicipal: String(company.cityRegistration || '').trim(),
    defaultPrestadorTaxRegime: String(company.taxRegime || '').trim(),
    defaultEventStreet: String(company.street || '').trim(),
    defaultEventNumber: String(company.number || '').trim(),
    defaultEventComplement: String(company.complement || '').trim(),
    defaultEventNeighborhood: String(company.neighborhood || '').trim(),
    defaultEventCity: String(company.city || '').trim(),
    defaultEventState: String(company.state || '').trim(),
    defaultEventZipCode: String(company.zipCode || '').trim(),
    defaultPisRate: Number(settings.nfsePisAliquotaPercentual || company.pisRate || 0.65),
    defaultCofinsRate: Number(settings.nfseCofinsAliquotaPercentual || company.cofinsRate || 3),
    defaultPisCofinsCst: String(settings.nfsePisCofinsCst || '01'),
    defaultTpRetPisCofins: String(settings.nfseTpRetPisCofins || '0'),
    defaultNbsCode: String(settings.nfseNbsCode || '118066300'),
    defaultApproxTaxFederalPercent: Number(settings.nfseTotTribFedPercentual || 13.45),
    defaultApproxTaxStatePercent: Number(settings.nfseTotTribEstPercentual || 0),
    defaultApproxTaxMunicipalPercent: Number(settings.nfseTotTribMunPercentual || 4.37),
    timeoutMs: Number(settings.nfseAdnTimeoutMs || 15000),
  });
};

const buildNfseAdnClientForEnvironment = async (environment: 'HOMOLOGACAO' | 'PRODUCAO') => {
  const settings = (await SettingsService.getOperationalSettings()) as Record<string, unknown>;
  const company = ((await SettingsService.getCompanySettings()) || {}) as Record<string, unknown>;
  return new NfseAdnClient({
    enabled: Boolean(settings.nfseEnabled),
    environment,
    baseUrlHomolog: String(settings.nfseAdnBaseUrlHomolog || ''),
    baseUrlProd: String(settings.nfseAdnBaseUrlProd || ''),
    certPath: String(settings.nfseAdnCertPath || ''),
    keyPath: String(settings.nfseAdnKeyPath || ''),
    pfxPath: String(settings.nfseAdnPfxPath || ''),
    pfxPassphrase: String(settings.nfseAdnPfxPassphrase || ''),
    cnpjConsulta: String(settings.nfseAdnCnpjConsulta || ''),
    defaultPrestadorCnpj: String(company.document || '').trim(),
    defaultPrestadorInscricaoMunicipal: String(company.cityRegistration || '').trim(),
    defaultPrestadorTaxRegime: String(company.taxRegime || '').trim(),
    defaultEventStreet: String(company.street || '').trim(),
    defaultEventNumber: String(company.number || '').trim(),
    defaultEventComplement: String(company.complement || '').trim(),
    defaultEventNeighborhood: String(company.neighborhood || '').trim(),
    defaultEventCity: String(company.city || '').trim(),
    defaultEventState: String(company.state || '').trim(),
    defaultEventZipCode: String(company.zipCode || '').trim(),
    defaultPisRate: Number(settings.nfsePisAliquotaPercentual || company.pisRate || 0.65),
    defaultCofinsRate: Number(settings.nfseCofinsAliquotaPercentual || company.cofinsRate || 3),
    defaultPisCofinsCst: String(settings.nfsePisCofinsCst || '01'),
    defaultTpRetPisCofins: String(settings.nfseTpRetPisCofins || '0'),
    defaultNbsCode: String(settings.nfseNbsCode || '118066300'),
    defaultApproxTaxFederalPercent: Number(settings.nfseTotTribFedPercentual || 13.45),
    defaultApproxTaxStatePercent: Number(settings.nfseTotTribEstPercentual || 0),
    defaultApproxTaxMunicipalPercent: Number(settings.nfseTotTribMunPercentual || 4.37),
    timeoutMs: Number(settings.nfseAdnTimeoutMs || 15000),
  });
};

const extractDecodedNfseXml = (payload: unknown): string | null => {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return null;
  const raw = String((payload as { nfseXmlGZipB64?: unknown }).nfseXmlGZipB64 || '').trim();
  if (!raw) return null;
  try {
    const normalized = raw.replace(/\s+/g, '');
    return zlib.gunzipSync(Buffer.from(normalized, 'base64')).toString('utf-8');
  } catch {
    return null;
  }
};

const extractAttemptMetaFromPayload = (payload: unknown): {
  dpsId?: string | null;
  serie?: string | null;
  numero?: string | null;
  ambiente?: string | null;
  movimentacaoIds?: string[] | null;
} | null => {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return null;
  const root = payload as Record<string, unknown>;
  const dps = root.dps;
  if (!dps || typeof dps !== 'object' || Array.isArray(dps)) return null;
  const dpsObj = dps as Record<string, unknown>;
  const numero = String(dpsObj.numero || dpsObj.nDPS || '').trim() || null;
  const serie = String(dpsObj.serie || '').trim() || null;
  const dpsId = String(dpsObj.id || '').trim() || null;
  const tpAmb = String(dpsObj.tpAmb || '').trim();
  const ambiente = tpAmb === '1' ? 'PRODUCAO' : tpAmb === '2' ? 'HOMOLOGACAO' : null;
  return { dpsId, serie, numero, ambiente };
};

const encodeAttemptMeta = (meta: Record<string, unknown>): string => `SNNFSE_META:${JSON.stringify(meta)}`;

const decodeAttemptMeta = (value: string | null | undefined): Record<string, unknown> | null => {
  const raw = String(value || '').trim();
  if (!raw.includes('SNNFSE_META:')) return null;
  const idx = raw.indexOf('SNNFSE_META:');
  const json = raw.slice(idx + 'SNNFSE_META:'.length).trim();
  try {
    return JSON.parse(json) as Record<string, unknown>;
  } catch {
    return null;
  }
};

const parseNfseHistoryEntry = (mov: {
  id: string;
  orderId: string;
  status: string;
  contingencia: boolean;
  errorLog: string | null;
  xml: string | null;
  createdAt: Date;
  updatedAt: Date;
  Order?: { id: string; total: number; createdAt: Date } | null;
}) => {
  const xml = String(mov.xml || '');
  const errorLog = String(mov.errorLog || '');
  const meta = decodeAttemptMeta(mov.xml) || decodeAttemptMeta(mov.errorLog) || {};
  const chaveFromXml = (xml.match(/<infNFSe\s+Id="NFS(\d{50})"/i) || [])[1]
    || (xml.match(/"chaveAcesso":"(\d{50})"/i) || [])[1]
    || null;
  const nNFSe = (xml.match(/<nNFSe>(\d+)<\/nNFSe>/i) || [])[1]
    || (errorLog.match(/"nNFSe":"?(\d+)"?/i) || [])[1]
    || null;
  const nDFSe = (xml.match(/<nDFSe>(\d+)<\/nDFSe>/i) || [])[1] || null;
  const dpsId =
    (xml.match(/<infDPS\s+Id="([^"]+)"/i) || [])[1]
    || (errorLog.match(/"idDPS":"([^"]+)"/i) || [])[1]
    || (errorLog.match(/"idDps":"([^"]+)"/i) || [])[1]
    || (typeof meta.dpsId === 'string' ? meta.dpsId : null)
    || null;
  const serie =
    (xml.match(/<serie>([^<]+)<\/serie>/i) || [])[1]
    || (dpsId?.match(/^DPS\d{7}\d{14}\d{5}([A-Z0-9]+?)\d{15}$/i) || [])[1]
    || (typeof meta.serie === 'string' ? meta.serie : null)
    || null;
  const numero =
    (xml.match(/<nDPS>([^<]+)<\/nDPS>/i) || [])[1]
    || (dpsId?.match(/(\d{15})$/) || [])[1]
    || (typeof meta.numero === 'string' ? meta.numero : null)
    || null;
  const ambiente =
    (xml.match(/<tpAmb>(\d+)<\/tpAmb>/i) || [])[1] === '1'
      ? 'PRODUCAO'
      : (xml.match(/<tpAmb>(\d+)<\/tpAmb>/i) || [])[1] === '2'
        ? 'HOMOLOGACAO'
        : (typeof meta.ambiente === 'string' ? meta.ambiente : null);

  return {
    id: mov.id,
    orderId: mov.orderId,
    status: mov.status,
    contingencia: mov.contingencia,
    errorLog: mov.errorLog,
    createdAt: mov.createdAt,
    updatedAt: mov.updatedAt,
    chaveAcesso: chaveFromXml,
    numeroNfse: nNFSe,
    numeroDfse: nDFSe,
    dpsId,
    serie,
    numero,
    ambiente,
    hasXml: xml.trim().startsWith('<?xml') || /<NFSe\b/i.test(xml),
    order: mov.Order || null,
  };
};

const isNfseDuplicateNumberError = (data: unknown): boolean => {
  const raw = typeof data === 'string' ? data : JSON.stringify(data || {});
  return raw.includes('"Codigo":"E0014"') || raw.includes('"Código":"E0014"') || raw.includes('E0014');
};

const buildNextDuplicateRetryPayload = (payload: unknown): { payload: unknown; numero: number } | null => {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return null;
  const cloned = JSON.parse(JSON.stringify(payload)) as Record<string, unknown>;
  const dps = cloned.dps;
  if (!dps || typeof dps !== 'object' || Array.isArray(dps)) return null;
  const dpsObj = dps as Record<string, unknown>;
  const currentNumero = Math.max(1, Math.floor(Number(dpsObj.numero || dpsObj.nDPS || 1) || 1));
  const nextNumero = currentNumero + 1;
  dpsObj.numero = String(nextNumero);
  dpsObj.nDPS = String(nextNumero);
  const infDps = dpsObj.infDPS;
  if (infDps && typeof infDps === 'object' && !Array.isArray(infDps)) {
    const infDpsObj = infDps as Record<string, unknown>;
    infDpsObj.numero = String(nextNumero);
    infDpsObj.nDPS = String(nextNumero);
  }
  return { payload: cloned, numero: nextNumero };
};

const mapNfseMtlsErrorMessage = (rawMessage: string): string => {
  const message = String(rawMessage || '').toLowerCase();
  if (message.includes('mac verify failure')) {
    return 'PFX inválido ou senha incorreta. Reenvie o arquivo PFX e confira a senha.';
  }
  if (
    message.includes('bad decrypt')
    || message.includes('pkcs12')
    || message.includes('unsupported')
  ) {
    return 'Falha ao ler o PFX. Verifique o arquivo e a senha do certificado.';
  }
  if (message.includes('no such file') || message.includes('nao encontrado')) {
    return 'Arquivo do certificado não encontrado. Verifique o caminho configurado.';
  }
  return rawMessage;
};

const mapNfseUpstreamHttpError = (status: number, data: unknown): string => {
  const asText = typeof data === 'string' ? data : JSON.stringify(data || {});
  if (status === 404) {
    return `API NFS-e retornou 404 (rota não encontrada). Verifique a Base URL sem sufixos de /docs. Detalhe: ${asText.slice(0, 300)}`;
  }
  if (status === 401 || status === 403) {
    return `API NFS-e recusou autenticação/autorização. Verifique certificado mTLS e permissões do contribuinte. Detalhe: ${asText.slice(0, 300)}`;
  }
  if (status >= 500) {
    return 'API NFS-e indisponível no momento. Tente novamente em instantes.';
  }
  return `API NFS-e retornou erro HTTP ${status}: ${asText.slice(0, 400)}`;
};

// Teste de conectividade NFS-e (ADN distribuição) via mTLS
server.post('/fiscal/nfse/adn/test', { preHandler: [authenticateToken, requireAdmin] }, async (_request, reply) => {
  try {
    const client = await buildNfseAdnClientFromSettings();
    const response = (await client.healthCheck()) as {
      status: number;
      data: unknown;
      url?: string;
      tried?: Array<{ url: string; status: number }>;
    };
    const httpOk = Number(response.status || 0) >= 200 && Number(response.status || 0) < 400;
    const dataObj =
      response.data && typeof response.data === 'object'
        ? (response.data as { Erros?: Array<{ Codigo?: string }>; StatusProcessamento?: string })
        : null;
    const logicalOk =
      dataObj?.StatusProcessamento === 'NENHUM_DOCUMENTO_LOCALIZADO' ||
      Boolean(dataObj?.Erros?.some((err) => String(err?.Codigo || '').toUpperCase() === 'E2220'));
    const ok = httpOk || logicalOk;
    return reply.status(200).send({
      success: ok,
      status: response.status,
      data: response.data,
      testedUrl: response.url,
      tried: response.tried || [],
      message: ok
        ? logicalOk
          ? 'Conectividade NFS-e ADN validada (mTLS ativo). Sem documentos para o NSU informado (E2220).'
          : 'Conectividade NFS-e ADN validada (mTLS ativo).'
        : 'mTLS validado, mas a rota de distribuicao retornou erro. Revise a Base URL.',
    });
  } catch (error) {
    const raw = (error as Error).message || 'Falha ao validar mTLS da NFS-e.';
    const friendly = mapNfseMtlsErrorMessage(raw);
    server.log.warn({ err: raw }, 'NFS-e mTLS test failed');
    return reply.status(400).send({
      success: false,
      error: friendly,
      technicalError: raw,
    });
  }
});

server.get<{ Params: { codigoMunicipio: string } }>(
  '/fiscal/nfse/adn/parametros-municipais/:codigoMunicipio/convenio',
  { preHandler: [authenticateToken, requireAdmin] },
  async (request, reply) => {
    const codigoMunicipio = String(request.params.codigoMunicipio || '').replace(/\D/g, '');
    if (codigoMunicipio.length !== 7) {
      return reply.status(400).send({
        success: false,
        error: 'Codigo do municipio invalido. Informe o codigo IBGE com 7 digitos.',
      });
    }

    const runLookup = async (environment: 'HOMOLOGACAO' | 'PRODUCAO') => {
      try {
        const client = await buildNfseAdnClientForEnvironment(environment);
        const response = await client.consultarConvenioMunicipal(codigoMunicipio);
        return {
          environment,
          success: response.status >= 200 && response.status < 300,
          status: response.status,
          data: response.data,
          testedUrl: response.url,
          tried: response.tried || [],
        };
      } catch (error) {
        const raw = (error as Error).message || 'Falha ao consultar convenio municipal.';
        return {
          environment,
          success: false,
          error: mapNfseMtlsErrorMessage(raw),
          technicalError: raw,
        };
      }
    };

    try {
      const [homologacao, producao] = await Promise.all([
        runLookup('HOMOLOGACAO'),
        runLookup('PRODUCAO'),
      ]);

      const overallSuccess = homologacao.success || producao.success;
      return reply.status(overallSuccess ? 200 : 400).send({
        success: overallSuccess,
        codigoMunicipio,
        results: {
          homologacao,
          producao,
        },
      });
    } catch (error) {
      const raw = (error as Error).message || 'Falha ao comparar convenio municipal entre ambientes.';
      const friendly = mapNfseMtlsErrorMessage(raw);
      server.log.warn({ err: raw, codigoMunicipio }, 'NFS-e municipal convention diagnostic failed');
      return reply.status(400).send({
        success: false,
        error: friendly,
        technicalError: raw,
      });
    }
  },
);

// Consulta distribuição por NSU
server.get<{ Params: { nsu: string }; Querystring: { cnpjConsulta?: string; lote?: string } }>(
  '/fiscal/nfse/adn/dfe/:nsu',
  { preHandler: [authenticateToken, requireAdmin] },
  async (request, reply) => {
    try {
      const nsu = String(request.params.nsu || '').trim();
      if (!/^\d+$/.test(nsu)) {
        return reply.status(400).send({ error: 'NSU inválido. Use apenas números.' });
      }
      const client = await buildNfseAdnClientFromSettings();
      const lote = String(request.query.lote || 'true').toLowerCase() !== 'false';
      const response = await client.consultarPorNsu(nsu, request.query.cnpjConsulta, lote);
      return reply.status(200).send({
        success: true,
        status: response.status,
        data: response.data,
      });
    } catch (error) {
      const raw = (error as Error).message || 'Falha ao consultar distribuição NFS-e.';
      const friendly = mapNfseMtlsErrorMessage(raw);
      server.log.warn({ err: raw }, 'NFS-e DFe query failed');
      return reply.status(400).send({
        success: false,
        error: friendly,
        technicalError: raw,
      });
    }
  }
);

// Consulta eventos por chave de acesso
server.get<{ Params: { chaveAcesso: string } }>(
  '/fiscal/nfse/adn/eventos/:chaveAcesso',
  { preHandler: [authenticateToken, requireAdmin] },
  async (request, reply) => {
    try {
      const chaveAcesso = String(request.params.chaveAcesso || '').trim();
      if (!chaveAcesso) {
        return reply.status(400).send({ error: 'Chave de acesso obrigatória.' });
      }
      const client = await buildNfseAdnClientFromSettings();
      const response = await client.consultarEventos(chaveAcesso);
      return reply.status(200).send({
        success: true,
        status: response.status,
        data: response.data,
      });
    } catch (error) {
      const raw = (error as Error).message || 'Falha ao consultar eventos da NFS-e.';
      const friendly = mapNfseMtlsErrorMessage(raw);
      server.log.warn({ err: raw }, 'NFS-e events query failed');
      return reply.status(400).send({
        success: false,
        error: friendly,
        technicalError: raw,
      });
    }
  }
);

// Emissao sincrona de NFS-e no Sistema Nacional (manual assistida via tela)
server.post<{ Body: { payload: unknown; contentType?: string } }>(
  '/fiscal/nfse/adn/preview',
  { preHandler: [authenticateToken, requireAdmin] },
  async (request, reply) => {
    try {
      const payload = request.body?.payload;
      const contentType = String(request.body?.contentType || 'application/json').trim() || 'application/json';

      if (payload === undefined || payload === null || (typeof payload === 'string' && !String(payload).trim())) {
        return reply.status(400).send({ success: false, error: 'Payload da NFS-e obrigatorio.' });
      }

      const client = await buildNfseAdnClientFromSettings();
      const dpsXml = client.previewDpsXml(payload, contentType);
      if (!dpsXml) {
        return reply.status(400).send({
          success: false,
          error: 'Nao foi possivel montar a pre-visualizacao da DPS com o payload informado.',
        });
      }

      return reply.status(200).send({
        success: true,
        xml: dpsXml,
      });
    } catch (error) {
      const raw = (error as Error).message || 'Falha ao gerar pre-visualizacao da NFS-e.';
      return reply.status(400).send({ success: false, error: raw });
    }
  },
);

// Emissao sincrona de NFS-e no Sistema Nacional (manual assistida via tela)
server.post<{ Body: { payload: unknown; contentType?: string; movimentacaoIds?: string[] } }>(
  '/fiscal/nfse/adn/emitir',
  { preHandler: [authenticateToken, requireAdmin] },
  async (request, reply) => {
    try {
      const payload = request.body?.payload;
      const contentType = String(request.body?.contentType || 'application/json').trim() || 'application/json';
      const movimentacaoIds = Array.isArray(request.body?.movimentacaoIds)
        ? request.body.movimentacaoIds.map((id) => String(id || '').trim()).filter(Boolean)
        : [];

      if (payload === undefined || payload === null || (typeof payload === 'string' && !String(payload).trim())) {
        return reply.status(400).send({ error: 'Payload da NFS-e obrigatorio.' });
      }

      if (contentType.toLowerCase().includes('json') && typeof payload === 'object' && payload !== null) {
        const obj = payload as Record<string, unknown>;
        const hasInternalDps = Boolean(obj.dps && typeof obj.dps === 'object');
        const hasAcceptedJsonField =
          (typeof obj.dpsXmlGZipB64 === 'string' && obj.dpsXmlGZipB64.trim().length > 0)
          || (typeof obj.pedidoRegistroEventoXmlGZipB64 === 'string' && obj.pedidoRegistroEventoXmlGZipB64.trim().length > 0);
        if (!hasAcceptedJsonField && !hasInternalDps) {
          return reply.status(400).send({
            success: false,
            error:
              'Formato de emissão inválido para API Nacional. Envie JSON com dps (interno), dpsXmlGZipB64 ou XML bruto.',
          });
        }
      }

      const client = await buildNfseAdnClientFromSettings();
      let payloadToSend: unknown = payload;
      let attemptMeta = extractAttemptMetaFromPayload(payloadToSend) || {};
      let response = (await client.emitirNfse(payloadToSend, contentType)) as {
        status: number;
        data: unknown;
        url?: string;
        tried?: Array<{ url: string; status: number }>;
      };

      let retriedDuplicateNumero: number | null = null;
      if (
        response.status >= 400
        && contentType.toLowerCase().includes('json')
        && isNfseDuplicateNumberError(response.data)
      ) {
        const retriedPayload = buildNextDuplicateRetryPayload(payloadToSend);
        if (retriedPayload) {
          payloadToSend = retriedPayload.payload;
          retriedDuplicateNumero = retriedPayload.numero;
          attemptMeta = extractAttemptMetaFromPayload(payloadToSend) || attemptMeta;
          response = (await client.emitirNfse(payloadToSend, contentType)) as {
            status: number;
            data: unknown;
            url?: string;
            tried?: Array<{ url: string; status: number }>;
          };
        }
      }

      if (response.status < 200 || response.status >= 300) {
        const friendly = mapNfseUpstreamHttpError(response.status, response.data);
        if (movimentacaoIds.length > 0) {
          const metaText = encodeAttemptMeta({
            ...attemptMeta,
            testedUrl: response.url || null,
            upstreamStatus: response.status,
          });
          await prisma.movimentacaoFiscal.updateMany({
            where: { id: { in: movimentacaoIds } },
            data: {
              status: 'FALHA',
              errorLog: `${friendly} (HTTP ${response.status}) | ${metaText}`,
              xml: metaText,
            },
          });
        }
        return reply.status(400).send({
          success: false,
          error: friendly,
          upstreamStatus: response.status,
          upstreamData: response.data,
          testedUrl: response.url,
          tried: response.tried || [],
        });
      }

      if (retriedDuplicateNumero !== null) {
        const operationalSettings = (await SettingsService.getOperationalSettings()) as Record<string, unknown>;
        const isProd =
          String(operationalSettings.nfseEnvironment || 'HOMOLOGACAO').toUpperCase() === 'PRODUCAO';
        await SettingsService.saveOperationalSettings(
          isProd
            ? { nfseProximoNumeroProd: retriedDuplicateNumero + 1 }
            : { nfseProximoNumeroHomolog: retriedDuplicateNumero + 1 }
        );
      }

      if (movimentacaoIds.length > 0) {
        const ok = response.status >= 200 && response.status < 300;
        const resumido = typeof response.data === 'string' ? response.data.slice(0, 3000) : JSON.stringify(response.data).slice(0, 3000);
        const decodedNfseXml = ok ? extractDecodedNfseXml(response.data) : null;
        const metaText = encodeAttemptMeta({
          ...attemptMeta,
          testedUrl: response.url || null,
          upstreamStatus: response.status,
        });
        await prisma.movimentacaoFiscal.updateMany({
          where: { id: { in: movimentacaoIds } },
          data: {
            status: ok ? 'ENVIADO' : 'FALHA',
            xml: decodedNfseXml || `SNNFSE:${ok ? 'SUCESSO' : 'ERRO'}|HTTP:${response.status}|${resumido} | ${metaText}`,
            errorLog: ok ? null : `Falha emissao NFS-e nacional. HTTP ${response.status} | ${metaText}`,
          },
        });
      }

      const decodedNfseXml = extractDecodedNfseXml(response.data);

      return reply.status(200).send({
        success: response.status >= 200 && response.status < 300,
        status: response.status,
        data: response.data,
        artifacts: {
          nfseXml: decodedNfseXml,
        },
        testedUrl: response.url,
        tried: response.tried || [],
      });
    } catch (error) {
      const raw = (error as Error).message || 'Falha ao emitir NFS-e.';
      const friendly = mapNfseMtlsErrorMessage(raw);
      server.log.warn({ err: raw }, 'NFS-e issue failed');
      return reply.status(400).send({ success: false, error: friendly, technicalError: raw });
    }
  },
);

// Utilitário: converte XML DPS em JSON aceito pela API Nacional (dpsXmlGZipB64)
server.post<{ Body: { xml?: string } }>(
  '/fiscal/nfse/adn/encode-dps',
  { preHandler: [authenticateToken, requireAdmin] },
  async (request, reply) => {
    try {
      const xml = String(request.body?.xml || '').trim();
      if (!xml) {
        return reply.status(400).send({ success: false, error: 'XML da DPS é obrigatório.' });
      }
      if (!xml.startsWith('<')) {
        return reply.status(400).send({ success: false, error: 'Conteúdo XML inválido.' });
      }
      const gz = zlib.gzipSync(Buffer.from(xml, 'utf-8'));
      const dpsXmlGZipB64 = gz.toString('base64');
      return reply.status(200).send({
        success: true,
        payload: { dpsXmlGZipB64 },
      });
    } catch (error) {
      const raw = (error as Error).message || 'Falha ao converter XML da DPS.';
      return reply.status(400).send({ success: false, error: raw });
    }
  },
);

server.get<{ Params: { chaveAcesso: string } }>(
  '/fiscal/nfse/adn/nfse/:chaveAcesso',
  { preHandler: [authenticateToken, requireAdmin] },
  async (request, reply) => {
    try {
      const chaveAcesso = String(request.params.chaveAcesso || '').trim();
      if (!chaveAcesso) return reply.status(400).send({ error: 'Chave de acesso obrigatoria.' });
      const client = await buildNfseAdnClientFromSettings();
      const response = await client.consultarNfsePorChave(chaveAcesso);
      return reply.status(200).send({
        success: true,
        status: response.status,
        data: response.data,
        artifacts: {
          nfseXml: extractDecodedNfseXml(response.data),
        },
      });
    } catch (error) {
      const raw = (error as Error).message || 'Falha ao consultar NFS-e por chave.';
      const friendly = mapNfseMtlsErrorMessage(raw);
      server.log.warn({ err: raw }, 'NFS-e by key query failed');
      return reply.status(400).send({ success: false, error: friendly, technicalError: raw });
    }
  },
);

server.get<{ Params: { id: string } }>(
  '/fiscal/nfse/adn/dps/:id',
  { preHandler: [authenticateToken, requireAdmin] },
  async (request, reply) => {
    try {
      const id = String(request.params.id || '').trim();
      if (!id) return reply.status(400).send({ error: 'Identificador da DPS obrigatorio.' });
      const client = await buildNfseAdnClientFromSettings();
      const response = await client.consultarDpsPorId(id);
      return reply.status(200).send({ success: true, status: response.status, data: response.data });
    } catch (error) {
      const raw = (error as Error).message || 'Falha ao consultar DPS.';
      const friendly = mapNfseMtlsErrorMessage(raw);
      server.log.warn({ err: raw }, 'NFS-e DPS query failed');
      return reply.status(400).send({ success: false, error: friendly, technicalError: raw });
    }
  },
);

// Cancelamento oficial NFS-e (registro de evento na API Nacional)
server.post<{ Body: { chaveAcesso: string; payload?: unknown; motivo?: string; contentType?: string } }>(
  '/fiscal/nfse/adn/cancelar',
  { preHandler: [authenticateToken, requireAdmin] },
  async (request, reply) => {
    try {
      const chaveAcesso = String(request.body?.chaveAcesso || '').trim();
      const payload = request.body?.payload;
      const motivo = String(request.body?.motivo || '').trim();
      const contentType = String(request.body?.contentType || 'application/json').trim() || 'application/json';

      if (!chaveAcesso) {
        return reply.status(400).send({ success: false, error: 'Chave de acesso obrigatória para cancelamento.' });
      }
      if (
        (payload === undefined || payload === null || (typeof payload === 'string' && !String(payload).trim()))
        && !motivo
      ) {
        return reply.status(400).send({ success: false, error: 'Informe o payload do evento ou ao menos o motivo para cancelamento automático.' });
      }

      const client = await buildNfseAdnClientFromSettings();
      const eventoPayload = payload === undefined || payload === null || (typeof payload === 'string' && !String(payload).trim())
        ? { motivo: motivo || 'Cancelamento operacional' }
        : payload;
      const response = (await client.registrarEvento(chaveAcesso, eventoPayload, contentType)) as {
        status: number;
        data: unknown;
        url?: string;
        tried?: Array<{ url: string; status: number }>;
      };

      if (response.status < 200 || response.status >= 300) {
        const friendly = mapNfseUpstreamHttpError(response.status, response.data);
        return reply.status(400).send({
          success: false,
          error: friendly,
          upstreamStatus: response.status,
          upstreamData: response.data,
          testedUrl: response.url,
          tried: response.tried || [],
        });
      }

      return reply.status(200).send({
        success: true,
        status: response.status,
        data: response.data,
        testedUrl: response.url,
        tried: response.tried || [],
      });
    } catch (error) {
      const raw = (error as Error).message || 'Falha ao cancelar NFS-e no Sistema Nacional.';
      const friendly = mapNfseMtlsErrorMessage(raw);
      server.log.warn({ err: raw }, 'NFS-e cancel event failed');
      return reply.status(400).send({ success: false, error: friendly, technicalError: raw });
    }
  },
);

// Endpoint para listar vendas pendentes de NFS-e 
server.get('/fiscal/pendentes-nfse', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => { 
  try {
    const vendasPendentes = await prisma.movimentacaoFiscal.findMany({
      where: {
        status: 'PENDENTE_NFS'
      },
      include: {
        Order: {
          include: {
            OrderItem: {
              include: {
                Ticket: true
              }
            }
          }
        }
      },
      orderBy: { createdAt: 'desc' },
      take: 100
    });

    const formatadas = vendasPendentes.map(m => ({
      id: m.id,
      orderId: m.orderId,
      createdAt: m.createdAt,
      order: {
        id: m.Order.id,
        total: m.Order.total,
        createdAt: m.Order.createdAt,
        items: m.Order.OrderItem.map((item: any) => ({
          ticketName: item.Ticket?.name || 'Desconhecido',
          quantity: item.quantity,
          price: item.price
        }))
      }
    }));

    return reply.status(200).send({
      total: formatadas.length,
      vendas: formatadas
    });
  } catch (error) {
    server.log.error(error);
    return reply.status(500).send({ error: 'Falha ao buscar vendas pendentes.' });
  }
}); 

// Endpoint com dados completos para emissao manual da NFS-e
server.get<{ Params: { movimentacaoId: string } }>(
  '/fiscal/pendentes-nfse/:movimentacaoId/dados',
  { preHandler: [authenticateToken, requireAdmin] },
  async (request, reply) => {
    try {
      const movimentacaoId = String(request.params.movimentacaoId || '').trim();
      if (!movimentacaoId) {
        return reply.status(400).send({ error: 'movimentacaoId é obrigatório.' });
      }

      const movimentacao = await prisma.movimentacaoFiscal.findUnique({
        where: { id: movimentacaoId },
        include: {
          Order: {
            include: {
              CustomerOrder: {
                include: {
                  Customer: true,
                },
              },
              OrderItem: {
                include: {
                  Ticket: true,
                  Product: true,
                  TicketInstance: true,
                },
              },
              Transaction: true,
            },
          },
        },
      });

      if (!movimentacao) {
        return reply.status(404).send({ error: 'Movimentação fiscal não encontrada.' });
      }

      const order = movimentacao.Order;
      const customerOrder = order.CustomerOrder;
      const customer = customerOrder?.Customer;

      const itens = order.OrderItem.map((item) => {
        const descricao = item.Ticket?.name || item.Product?.name || 'Item';
        const quantidade = Number(item.quantity || 0);
        const valorUnitario = Number(item.price || 0);
        const valorTotal = quantidade * valorUnitario;
        return {
          descricao,
          quantidade,
          valorUnitario,
          valorTotal,
          ticketId: item.ticketId || null,
          productId: item.productId || null,
          usosDisponiveis: Array.isArray(item.TicketInstance)
            ? item.TicketInstance.reduce((acc, t) => acc + Math.max(0, (t.maxUses || 1) - (t.usedCount || 0)), 0)
            : 0,
        };
      });

      const pagamentos = order.Transaction.map((tx) => {
        const fiscalData =
          tx.fiscalData && typeof tx.fiscalData === 'object' && !Array.isArray(tx.fiscalData)
            ? (tx.fiscalData as Record<string, unknown>)
            : {};
        return {
          id: tx.id,
          metodo: tx.paymentMethod,
          valor: Number(tx.amount || 0),
          status: tx.status,
          transactionId: String(fiscalData.transactionId || fiscalData.paymentTransactionId || ''),
          nsu: String(fiscalData.nsu || fiscalData.nsuHost || ''),
          autorizacao: String(fiscalData.authorizationCode || fiscalData.authCode || ''),
        };
      });

      return reply.status(200).send({
        movimentacaoFiscal: {
          id: movimentacao.id,
          status: movimentacao.status,
          createdAt: movimentacao.createdAt,
          updatedAt: movimentacao.updatedAt,
          errorLog: movimentacao.errorLog,
        },
        emissaoManualNfse: {
          pedidoId: order.id,
          dataVenda: order.createdAt,
          statusPedido: order.status,
          valorTotal: Number(order.total || 0),
          cliente: {
            nome: customer?.name || '',
            email: customer?.email || '',
            documento: customer?.document || '',
            telefone: customer?.phone || '',
          },
          itens,
          pagamentos,
          observacoesSugeridas: [
            'Emissão manual de NFS-e para venda de ingressos.',
            `Pedido ${order.id} - total R$ ${Number(order.total || 0).toFixed(2)}.`,
          ],
        },
      });
    } catch (error) {
      server.log.error(error);
      return reply.status(500).send({ error: 'Falha ao montar dados para emissão manual de NFS-e.' });
    }
  }
);

// Endpoint para marcar NFS-e como emitida 
server.post<{ Body: { movimentacaoId: string; numeroNfse: string; chaveAcesso?: string; observacao?: string } }>('/fiscal/marcar-nfse-emitida', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => { 
  try { 
    const { movimentacaoId, numeroNfse, chaveAcesso, observacao } = request.body; 
     
    if (!movimentacaoId || !numeroNfse) { 
      return reply.status(400).send({ error: 'Dados inválidos.' }); 
    } 

    const registro = [
      `NFS-e: ${String(numeroNfse).trim()}`,
      chaveAcesso ? `Chave: ${String(chaveAcesso).trim()}` : null,
      observacao ? `Obs: ${String(observacao).trim()}` : null,
      `Registrado em: ${new Date().toISOString()}`,
    ]
      .filter(Boolean)
      .join(' | ');

    await prisma.movimentacaoFiscal.update({ 
      where: { id: movimentacaoId }, 
      data: { 
        status: 'ENVIADO', 
        xml: registro, 
        errorLog: null 
      } 
    }); 

    return reply.status(200).send({ success: true, message: 'NFS-e registrada com sucesso.' });
  } catch (error) {
    server.log.error(error);
    return reply.status(500).send({ error: 'Falha ao registrar NFS-e.' });
  }
});

// Endpoint para Pausar/Retomar Vendas
server.post<{ Body: { pausar: boolean } }>('/dashboard/toggle-vendas', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  try {
    const { pausar } = request.body;
    await redis.set('vendas:pausadas', pausar ? 'true' : 'false');
    return reply.status(200).send({ 
      success: true, 
      message: pausar ? 'Vendas pausadas com sucesso' : 'Vendas retomadas com sucesso' 
    });
  } catch (error) {
    server.log.error(error);
    return reply.status(500).send({ error: 'Falha ao alterar status de vendas.' });
  }
});

// Endpoint para Atualizar Capacidade Máxima
server.post<{ Body: { capacidade: number } }>('/dashboard/capacidade', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  try {
    const { capacidade } = request.body;
    if (!capacidade || capacidade <= 0) {
      return reply.status(400).send({ error: 'Capacidade inválida.' });
    }
    await redis.set('capacidade:maxima', capacidade.toString());
    return reply.status(200).send({ success: true, capacidade });
  } catch (error) {
    server.log.error(error);
    return reply.status(500).send({ error: 'Falha ao atualizar capacidade.' });
  }
});


// Endpoint para CHECK-IN com fallback PostgreSQL
server.post<{ Body: CheckInBody }>('/check-in', async (request, reply) => {
  const { qrCodeToken } = request.body;
  if (!qrCodeToken) {
    return reply.status(400).send({ error: 'QR Code token não fornecido.' });
  }
  
  try {
    const { ticketInstanceId, source } = await resolveTicketInstanceIdFromQr(qrCodeToken);
    server.log.info({ source, ticketInstanceId }, '[Portaria] Token resolvido para check-in');
    const allowCheckIn = await acquireCheckInDebounce(ticketInstanceId, qrCodeToken);
    if (!allowCheckIn) {
      return reply.status(409).send({
        success: false,
        message: 'Leitura duplicada detectada. Aguarde um instante e tente novamente.',
      });
    }
    const redisKey = `ticket:${ticketInstanceId}`;
    const usedCountKey = `ticket:${ticketInstanceId}:usedCount`;

    let ticketData: any = null;
    let currentUsedCount = 0;
    let isRedisAvailable = true;

    try {
      const redisTicketData = await redis.get(redisKey);
      
      if (redisTicketData) {
        ticketData = JSON.parse(redisTicketData);
        currentUsedCount = parseInt(await redis.get(usedCountKey) || '0');
      } else {
        isRedisAvailable = false;
      }
    } catch (redisError) {
      server.log.warn(`Redis indisponível: ${(redisError as Error).message}. Usando fallback PostgreSQL.`);
      isRedisAvailable = false;
    }

    if (!isRedisAvailable || !ticketData) {
      server.log.info(`Usando FALLBACK PostgreSQL para ticket ${ticketInstanceId}`);
      
      const instance = await prisma.ticketInstance.findUnique({
        where: { id: ticketInstanceId },
        include: {
          OrderItem: {
            include: {
              Ticket: true,
              Order: {
                select: {
                  createdAt: true,
                },
              },
            }
          }
        }
      });

      if (!instance) {
        return reply.status(404).send({ success: false, message: 'Ingresso inválido ou não encontrado.' });
      }

      if (instance.status === 'INVALID') {
        return reply.status(403).send({ success: false, message: 'Ingresso cancelado ou inválido.' });
      }

      if (instance.usedCount >= instance.maxUses) {
        return reply.status(409).send({ 
          success: false, 
          message: `Ingresso totalmente utilizado. Última entrada: ${instance.checkInAt?.toLocaleString('pt-BR') || 'N/A'}`,
          usedCount: instance.usedCount,
          maxUses: instance.maxUses
        });
      }


      const accessDateFallback = await resolveTicketAccessDate(ticketInstanceId);
      if (!accessDateFallback.date || !isSameAccessDay(accessDateFallback.date)) {
        return reply.status(403).send({
          success: false,
          message:
            accessDateFallback.source === 'visit_date'
              ? 'Ingresso expirado para portaria: valido apenas na data da visita.'
              : 'Ingresso expirado para portaria: valido apenas na data da compra.',
        });
      }

      const catracaResultFallback = await catracaService.releaseAccess({
        ticketInstanceId,
        qrCodeToken,
        ticketName: instance.OrderItem.Ticket?.name || 'Ingresso',
        orderId: instance.orderItemId || null,
        remainingUses: Math.max(0, instance.maxUses - (instance.usedCount + 1)),
      });

      if (!catracaResultFallback.success) {
        server.log.warn({ catracaResultFallback, ticketInstanceId }, '[Catraca] Falha ao liberar no check-in fallback');
        if (catracaService.shouldBlockOnFailure()) {
          return reply.status(502).send({
            success: false,
            message: 'Falha ao comunicar com a catraca. Check-in nao concluido.',
            catraca: catracaResultFallback,
          });
        }
      }

      const incrementResult = await prisma.ticketInstance.updateMany({
        where: {
          id: ticketInstanceId,
          usedCount: { lt: instance.maxUses },
          status: { not: 'INVALID' },
        },
        data: {
          usedCount: { increment: 1 },
          updatedAt: new Date(),
        },
      });

      if (incrementResult.count === 0) {
        return reply.status(409).send({
          success: false,
          message: 'Ingresso totalmente utilizado.',
        });
      }

      const updatedInstance = await prisma.ticketInstance.findUnique({
        where: { id: ticketInstanceId },
        select: { usedCount: true, maxUses: true, checkInAt: true, status: true },
      });

      if (!updatedInstance) {
        return reply.status(404).send({ success: false, message: 'Ingresso nao encontrado apos check-in.' });
      }

      const newUsedCount = Math.min(updatedInstance.usedCount, updatedInstance.maxUses);
      const newStatus = newUsedCount >= updatedInstance.maxUses ? 'USED' : 'VALID';

      await prisma.ticketInstance.update({
        where: { id: ticketInstanceId },
        data: {
          usedCount: newUsedCount,
          status: newStatus,
          checkInAt: updatedInstance.checkInAt || new Date(),
          updatedAt: new Date(),
        },
      });

      const remainingUses = Math.max(0, updatedInstance.maxUses - newUsedCount);
      const ticketName = instance.OrderItem.Ticket?.name || 'Ingresso';
      const catracaWarningFallback = !catracaResultFallback.success
        ? ` Aviso catraca: ${catracaResultFallback.message}`
        : '';

      // Emitir evento WebSocket para fallback também
      if (io) {
        io.emit('check-in', {
          success: true,
          ticketName,
          remainingUses,
          totalUses: updatedInstance.maxUses,
          timestamp: new Date().toISOString(),
          fallbackMode: true,
          catraca: catracaResultFallback
        });
      }

      return reply.status(200).send({
        success: true,
        message: `${ticketName} - Bem-vindo(a)! ${remainingUses > 0 ? `Restam ${remainingUses} entrada(s).` : 'Todas as entradas foram utilizadas.'}${catracaWarningFallback}`,
        ticketName,
        remainingUses,
        totalUses: updatedInstance.maxUses,
        usedCount: newUsedCount,
        checkInTime: new Date().toISOString(),
        fallbackMode: true,
        catraca: catracaResultFallback
      });
    }

    if (ticketData.status !== 'VALID_TO_ENTER') {
      return reply.status(409).send({ success: false, message: 'Ingresso já totalmente utilizado.' });
    }

    const accessDate = await resolveTicketAccessDate(ticketInstanceId, ticketData);
    if (!accessDate.date || !isSameAccessDay(accessDate.date)) {
      return reply.status(403).send({
        success: false,
        message:
          accessDate.source === 'visit_date'
            ? 'Ingresso expirado para portaria: valido apenas na data da visita.'
            : 'Ingresso expirado para portaria: valido apenas na data da compra.',
      });
    }

    if (currentUsedCount >= ticketData.maxUses) {
      await redis.set(redisKey, JSON.stringify({ ...ticketData, status: 'USED' }));
      return reply.status(409).send({ 
        success: false, 
        message: `Ingresso totalmente utilizado (${currentUsedCount}/${ticketData.maxUses} entradas já usadas).` 
      });
    }

    const catracaResult = await catracaService.releaseAccess({
      ticketInstanceId,
      qrCodeToken,
      ticketName: ticketData.ticketName || 'Ingresso',
      orderId: ticketData.orderItemId || null,
      remainingUses: Math.max(0, ticketData.maxUses - (currentUsedCount + 1)),
    });

    if (!catracaResult.success) {
      server.log.warn({ catracaResult, ticketInstanceId }, '[Catraca] Falha ao liberar no check-in');
      if (catracaService.shouldBlockOnFailure()) {
        return reply.status(502).send({
          success: false,
          message: 'Falha ao comunicar com a catraca. Check-in nao concluido.',
          catraca: catracaResult,
        });
      }
    }

    const newUsedCountRaw = await redis.incr(usedCountKey);
    const boundedUsedCount = Math.min(newUsedCountRaw, ticketData.maxUses);
    if (newUsedCountRaw !== boundedUsedCount) {
      await redis.set(usedCountKey, String(boundedUsedCount));
    }
    
    await dbUpdateQueue.add('updateTicketUsage', { 
      ticketInstanceId, 
      usedCount: boundedUsedCount,
      maxUses: ticketData.maxUses
    });
    
    await ensureVisitorsCounterCurrentDay();
    await redis.incr(VISITORS_ACTIVE_KEY);

    const remainingUses = Math.max(0, ticketData.maxUses - boundedUsedCount);
    const catracaWarning = !catracaResult.success
      ? ` Aviso catraca: ${catracaResult.message}`
      : '';
    
    if (remainingUses === 0) {
      await redis.set(redisKey, JSON.stringify({ ...ticketData, status: 'USED' }));
    }

    // Emitir evento WebSocket para atualizar tela /portaria em tempo real
    if (io) {
      io.emit('check-in', {
        success: true,
        ticketName: ticketData.ticketName || 'Ingresso',
        remainingUses,
        totalUses: ticketData.maxUses,
        timestamp: new Date().toISOString(),
        catraca: catracaResult
      });
    }
    
    return reply.status(200).send({ 
      success: true, 
      message: `Check-in realizado com sucesso! ${remainingUses > 0 ? `Restam ${remainingUses} entrada(s).` : 'Todas as entradas foram utilizadas.'}${catracaWarning}`,
      remainingUses,
      totalUses: ticketData.maxUses,
        usedCount: boundedUsedCount,
        checkInTime: new Date().toISOString(),
      fallbackMode: false,
      catraca: catracaResult
    });

  } catch (error) {
    server.log.error(error);
    
    // Emitir evento de erro para WebSocket
    if (io) {
      io.emit('check-in', {
        success: false,
        message: (error as Error).message,
        timestamp: new Date().toISOString()
      });
    }
    
    return reply.status(401).send({ success: false, message: (error as Error).message });
  }
});


// Endpoint para CRIAR VENDA (novo)
server.post<{ Body: CreateOrderBody }>('/orders', { preHandler: [authenticateToken, requireCashier] }, async (request, reply) => {
  const { items, userId, paymentMethod, transactionId, splitPayments } = request.body;

  if (!items || items.length === 0 || !userId) {
    return reply.status(400).send({ error: 'Dados do pedido invalidos.' });
  }

  const enabledPdvMethods = await getEnabledPaymentMethodsForChannel('PDV');

  const vendasPausadas = await redis.get('vendas:pausadas') === 'true';
  if (vendasPausadas) {
    return reply.status(403).send({ error: 'Vendas pausadas temporariamente devido a capacidade maxima.' });
  }
  if (!(await isPdvOperationalOpen())) {
    return reply.status(403).send({ error: 'PDV indisponivel no momento conforme configuracao operacional.' });
  }

  try {
    await FechamentoCaixaService.ensureCaixaAberto(userId);

    const ticketDetails = await prisma.ticket.findMany({
      where: { id: { in: items.map((i) => i.ticketId) } },
      include: { TicketBatch: true },
    });

    const preparedItems = items.map((item) => {
      const detail = ticketDetails.find((t) => t.id === item.ticketId);
      if (!detail) {
        throw new Error(`Ingresso ${item.ticketId} nao encontrado`);
      }

      if (item.quantity < detail.minPerOrder || item.quantity > detail.maxPerOrder) {
        throw new Error(
          `${detail.name}: quantidade deve estar entre ${detail.minPerOrder} e ${detail.maxPerOrder}`
        );
      }

      if (!detail.isActive || !detail.allowPdv) {
        throw new Error(`Ingresso indisponivel para PDV: ${detail.name}`);
      }

      const now = new Date();
      if (detail.saleStartAt && detail.saleStartAt > now) {
        throw new Error(`Venda ainda nao iniciada para ${detail.name}`);
      }
      if (detail.saleEndAt && detail.saleEndAt < now) {
        throw new Error(`Venda encerrada para ${detail.name}`);
      }

      const pricing = TicketPricingService.resolvePrice(detail, 'PDV');
      return {
        ticket: detail,
        quantity: item.quantity,
        unitPrice: pricing.unitPrice,
        batchId: pricing.batchId,
        batchName: pricing.batchName,
      };
    });

    const total = preparedItems.reduce((acc, item) => acc + item.unitPrice * item.quantity, 0);

    const rawParts =
      Array.isArray(splitPayments) && splitPayments.length > 0
        ? splitPayments
        : [{ paymentMethod, amount: total, transactionId }];

    if (!rawParts.length || rawParts.length > 2) {
      return reply.status(400).send({ error: 'Informe 1 ou 2 formas de pagamento.' });
    }

    const paymentParts = rawParts.map((part) => {
      const normalized = normalizePaymentMethodValue(String(part.paymentMethod || ''));
      if (!normalized) {
        throw new Error('Forma de pagamento invalida.');
      }
      if (!enabledPdvMethods.includes(normalized)) {
        throw new Error(`Forma de pagamento ${normalized} desabilitada para o PDV.`);
      }
      const amount = Number(part.amount);
      if (!Number.isFinite(amount) || amount <= 0) {
        throw new Error('Valor da forma de pagamento invalido.');
      }
      return {
        method: normalized,
        amount: Number(amount.toFixed(2)),
        transactionId: String(part.transactionId || '').trim() || undefined,
      };
    });

    const totalPayments = Number(paymentParts.reduce((acc, p) => acc + p.amount, 0).toFixed(2));
    if (Math.abs(totalPayments - Number(total.toFixed(2))) > 0.01) {
      return reply.status(400).send({
        error: `Soma dos pagamentos (${totalPayments.toFixed(2)}) difere do total da venda (${total.toFixed(2)}).`,
      });
    }

    const seenTx = new Set<string>();
    for (const part of paymentParts) {
      const paymentMethodEnum = part.method as PaymentMethod;
      if (paymentMethodEnum === PaymentMethod.CASH) {
        continue;
      }

      if (!part.transactionId) {
        return reply.status(400).send({
          error: `transactionId e obrigatorio para ${part.method}.`,
        });
      }

      if (seenTx.has(part.transactionId)) {
        return reply.status(400).send({ error: 'transactionId duplicado no pagamento dividido.' });
      }
      seenTx.add(part.transactionId);

      const validation = await paymentService.validateTransactionForCapture(
        part.transactionId,
        part.amount
      );
      if (!validation.valid) {
        return reply.status(409).send({
          error: `Pagamento nao apto para captura: ${validation.message}`,
          paymentStatus: validation.status,
        });
      }

      const orchestrated = await paymentService.getOrchestratedPayment(part.transactionId);
      if (
        orchestrated?.capturedAt &&
        orchestrated.orderId &&
        !orchestrated.orderId.startsWith('temp_')
      ) {
        const existingOrder = await prisma.order.findUnique({
          where: { id: orchestrated.orderId },
          select: { id: true, status: true, total: true, createdAt: true },
        });

        if (existingOrder) {
          return reply.status(409).send({
            error: `Pagamento ja utilizado no pedido ${existingOrder.id}.`,
            existingOrderId: existingOrder.id,
            existingOrderStatus: existingOrder.status,
            existingOrderTotal: existingOrder.total,
            existingOrderCreatedAt: existingOrder.createdAt,
          });
        }
      }

      const existingByFiscalData = await prisma.$queryRaw<Array<{ order_id: string }>>`
        SELECT t."orderId" AS order_id
        FROM "Transaction" t
        WHERE t."fiscalData"->>'paymentTransactionId' = ${part.transactionId}
        LIMIT 1
      `;
      if (existingByFiscalData[0]?.order_id) {
        return reply.status(409).send({
          error: `Pagamento ja utilizado no pedido ${existingByFiscalData[0].order_id}.`,
          existingOrderId: existingByFiscalData[0].order_id,
        });
      }
    }

    let generatedTickets: { name: string; qrToken: string; maxUses: number }[] = [];

    const order = await prisma.$transaction(async (tx) => {
      const newOrder = await tx.order.create({
        data: {
          userId,
          total,
          status: 'PAID',
          OrderItem: {
            create: preparedItems.map((item) => ({
              ticketId: item.ticket.id,
              quantity: item.quantity,
              price: item.unitPrice,
            })),
          },
          Transaction: {
            create: paymentParts.map((part) => ({
              paymentMethod: part.method,
              amount: part.amount,
              status: 'APPROVED',
              fiscalData: part.transactionId
                ? {
                    paymentTransactionId: part.transactionId,
                    source: 'payment_orchestrator',
                  }
                : undefined,
            })),
          },
        },
        include: { OrderItem: true, Transaction: true },
      });

      for (const item of newOrder.OrderItem) {
        if (item.ticketId) {
          const ticketDetail = preparedItems.find((t) => t.ticket.id === item.ticketId)?.ticket;
          const ticketName = ticketDetail?.name || 'Ingresso';
          const ticketsPerUnit = ticketDetail?.ticketsPerUnit || 1;

          for (let i = 0; i < item.quantity; i++) {
            const instance = await tx.ticketInstance.create({
              data: {
                orderItemId: item.id,
                status: 'VALID',
                maxUses: ticketsPerUnit,
                usedCount: 0,
              },
            });
            const qrToken = accessControl.generateTicketToken(instance.id);
            await tx.ticketInstance.update({
              where: { id: instance.id },
              data: { qrCode: qrToken },
            });
            generatedTickets.push({ name: ticketName, qrToken, maxUses: ticketsPerUnit });
          }
        }
      }
      return newOrder;
    });

    for (const part of paymentParts) {
      if (!part.transactionId) continue;
      const paymentMethodEnum = part.method as PaymentMethod;
      const dbTransaction = order.Transaction.find((tx) => {
        const fiscal =
          tx.fiscalData && typeof tx.fiscalData === 'object' && !Array.isArray(tx.fiscalData)
            ? (tx.fiscalData as Record<string, unknown>)
            : null;
        return String(fiscal?.paymentTransactionId || '') === part.transactionId;
      });
      const captured = await paymentService.capturePaymentForOrder({
        transactionId: part.transactionId,
        orderId: order.id,
        method: paymentMethodEnum,
        amount: part.amount,
        metadata: {
          userId,
          dbTransactionId: dbTransaction?.id,
        },
      });
      if (dbTransaction?.id) {
        const nextFiscalData = buildCapturedPaymentFiscalData(dbTransaction.fiscalData, {
          transactionId: captured.transactionId,
          providerTransactionId: captured.providerTransactionId,
          authorizationCode: captured.authorizationCode,
          receipt: captured.receipt,
          receiptStore: captured.receiptStore,
          receiptCustomer: captured.receiptCustomer,
          nsuSitef: captured.nsuSitef,
          nsuHost: captured.nsuHost,
          transactionDateTime: captured.transactionDateTime,
          method: captured.method,
          metadata: captured.metadata,
          lifecycleState: captured.lifecycleState,
          providerStatus: captured.providerStatus,
          capturedAt: captured.capturedAt,
        });
        await prisma.transaction.update({
          where: { id: dbTransaction.id },
          data: {
            fiscalData: nextFiscalData as any,
          },
        });
      }
    }

    await fiscalQueue.add('processarNfce', { orderId: order.id });
    await auditRequest(request, {
      action: 'PDV_ORDER_CREATE',
      entityType: 'ORDER',
      entityId: order.id,
      details: {
        userId,
        paymentMethod: paymentParts.length === 1 ? paymentParts[0].method : 'SPLIT',
        splitPayments: paymentParts,
        total: Number(total.toFixed(2)),
        items: preparedItems.map((item) => ({
          ticketId: item.ticket.id,
          ticketName: item.ticket.name,
          quantity: item.quantity,
          unitPrice: Number(item.unitPrice.toFixed(2)),
          batchId: item.batchId,
          batchName: item.batchName,
        })),
        transactionId: transactionId || null,
      },
    });

    return reply.status(201).send({
      orderId: order.id,
      tickets: generatedTickets,
    });
  } catch (error) {
    server.log.error(error);
    const message = error instanceof Error ? error.message : 'Falha ao criar o pedido.';
    await auditRequest(request, {
      action: 'PDV_ORDER_CREATE',
      entityType: 'ORDER',
      status: 'FAILURE',
      details: {
        userId,
        paymentMethod: paymentMethod || null,
        splitPayments: splitPayments || null,
        transactionId: transactionId || null,
        error: message,
      },
    });
    if (error instanceof Error && error.message === 'CAIXA_NAO_ABERTO') {
      return reply.status(409).send({ error: 'Caixa fechado. Abra o caixa para iniciar vendas.' });
    }
    if (error instanceof Error) {
      return reply.status(400).send({ error: message });
    }
    return reply.status(500).send({ error: 'Falha ao criar o pedido.' });
  }
});

// GET /system/modules/overview - Visao executiva de modulos ERP/PDV
server.get('/system/modules/overview', { preHandler: [authenticateToken, requireAdmin] }, async (_request, reply) => {
  const response = {
    generatedAt: new Date().toISOString(),
    platform: {
      api: { status: 'HEALTHY', detail: 'API online' },
      database: { status: 'UNKNOWN', detail: '' },
      redis: { status: 'UNKNOWN', detail: '' },
      queues: { status: 'UNKNOWN', detail: '' },
    },
    operations: {
      caixasAbertos: 0,
      caixasAbertosDetalhes: [] as Array<{
        caixaId: string;
        userId: string;
        operatorName: string;
        operatorEmail: string;
        openedAt: string;
      }>,
      vendasPausadas: false,
      activeApiKeys: 0,
      usersActive: 0,
    },
    financeiro: {
      scheduler: {
        enabled: false,
        scheduleLocal: '23:55',
        nextRunAt: dreSnapshotSchedulerNextRunAt?.toISOString() || null,
      },
      snapshotsLast30Days: 0,
      reconciliationStatus: 'UNKNOWN',
    },
  };

  try {
    await prisma.$queryRawUnsafe('SELECT 1');
    response.platform.database = { status: 'HEALTHY', detail: 'Conexao com banco OK' };
  } catch (error) {
    response.platform.database = { status: 'CRITICAL', detail: (error as Error).message };
  }

  try {
    const pong = await redis.ping();
    response.platform.redis = {
      status: pong === 'PONG' ? 'HEALTHY' : 'WARNING',
      detail: `Redis ping: ${pong}`,
    };
  } catch (error) {
    response.platform.redis = { status: 'CRITICAL', detail: (error as Error).message };
  }

  try {
    const health = await queuesMonitorService.getAllQueuesHealth();
    const hasCritical = Array.isArray(health)
      ? health.some((item: any) => `${item.status || ''}`.toUpperCase() === 'CRITICAL')
      : false;
    response.platform.queues = {
      status: hasCritical ? 'WARNING' : 'HEALTHY',
      detail: Array.isArray(health)
        ? `${health.length} fila(s) monitorada(s)`
        : 'Filas monitoradas',
    };
  } catch (error) {
    response.platform.queues = { status: 'WARNING', detail: `Monitor indisponivel: ${(error as Error).message}` };
  }

  try {
    const caixasAbertos = await prisma.fechamentoCaixa.findMany({
      where: { status: 'ABERTO' },
      include: {
        User: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
      },
      orderBy: { dataAbertura: 'asc' },
    });
    response.operations.caixasAbertos = caixasAbertos.length;
    response.operations.caixasAbertosDetalhes = caixasAbertos.map((caixa) => ({
      caixaId: caixa.id,
      userId: caixa.userId,
      operatorName: caixa.User?.name || 'Operador não identificado',
      operatorEmail: caixa.User?.email || '-',
      openedAt: caixa.dataAbertura.toISOString(),
    }));
    response.operations.vendasPausadas = (await redis.get('vendas:pausadas')) === 'true';
    response.operations.activeApiKeys = await prisma.apiKey.count({
      where: { isActive: true },
    });
    response.operations.usersActive = await prisma.user.count({
      where: { isActive: true },
    });
  } catch {
    // nao bloquear resposta de overview
  }

  try {
    await ensureFinanceiroDreSnapshotsTable();
    const snapshots = await prisma.$queryRawUnsafe<Array<{ total: number }>>(
      `
      SELECT COUNT(*)::int AS total
      FROM financeiro_dre_snapshots
      WHERE snapshot_date >= (CURRENT_DATE - INTERVAL '30 days')
      `
    );
    response.financeiro.snapshotsLast30Days = snapshots[0]?.total || 0;
  } catch {
    response.financeiro.snapshotsLast30Days = 0;
  }

  try {
    const enabledRaw = (process.env.DRE_SNAPSHOT_SCHEDULER_ENABLED || 'true').trim().toLowerCase();
    const enabled = enabledRaw !== 'false' && enabledRaw !== '0' && enabledRaw !== 'off';
    const schedule = parseScheduleTime(process.env.DRE_SNAPSHOT_SCHEDULE_LOCAL || '23:55');
    response.financeiro.scheduler.enabled = enabled;
    response.financeiro.scheduler.scheduleLocal = `${String(schedule.hour).padStart(2, '0')}:${String(schedule.minute).padStart(2, '0')}`;
    response.financeiro.scheduler.nextRunAt = dreSnapshotSchedulerNextRunAt?.toISOString() || null;
  } catch {
    // noop
  }

  try {
    const recon = await getReconciliationSettlement({
      startDate: new Date().toISOString().slice(0, 10),
      endDate: new Date().toISOString().slice(0, 10),
      limit: '300',
    });
    const total = Math.max(recon.totals.count, 1);
    const divergencePct = (recon.totals.divergentCount / total) * 100;
    const pendingPct = (recon.totals.pendingCount / total) * 100;
    response.financeiro.reconciliationStatus =
      divergencePct > 2 || pendingPct > 8
        ? 'WARNING'
        : 'HEALTHY';
  } catch {
    response.financeiro.reconciliationStatus = 'UNKNOWN';
  }

  return reply.status(200).send(response);
});


// Endpoint para GERAR CORTESIA/VIP (sem pagamento)
server.post<{ Body: CreateCortesiaBody }>('/cortesia', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const { ticketId, quantity, observacao } = request.body;

  if (!ticketId || !quantity || quantity <= 0) {
    return reply.status(400).send({ error: 'Dados inválidos para gerar cortesia.' });
  }

  try {
    server.log.info({ ticketId, quantity, observacao }, 'Iniciando geração de cortesia');

    const ticketDetail = await prisma.ticket.findUnique({
      where: { id: ticketId }
    });

    if (!ticketDetail) {
      server.log.warn({ ticketId }, 'Tipo de ingresso não encontrado');
      return reply.status(404).send({ error: 'Tipo de ingresso não encontrado.' });
    }

    // Garantir que existe um usuário de sistema para cortesias
    let systemUser = await prisma.user.findUnique({
      where: { email: 'sistema@cortesia.local' }
    });

    if (!systemUser) {
      const passwordHash = await import('bcrypt').then(bcrypt => bcrypt.hash('123456', 10));
      systemUser = await prisma.user.create({
        data: {
          email: 'sistema@cortesia.local',
          name: 'Sistema de Cortesias',
          passwordHash,
          role: 'ADMIN'
        }
      });
      server.log.info('Usuário de sistema criado para cortesias');
    }

    const ticketsPerUnit = ticketDetail.ticketsPerUnit || 1;
    const generatedTickets: { name: string; qrToken: string; maxUses: number }[] = [];

    const order = await prisma.$transaction(async (tx) => {
      const cortesiaOrder = await tx.order.create({
        data: {
          userId: systemUser.id,
          total: 0,
          status: 'PAID',
          OrderItem: {
            create: [{
              ticketId,
              quantity,
              price: 0,
            }]
          }
        },
        include: { OrderItem: true }
      });

      for (const item of cortesiaOrder.OrderItem) {
        for (let i = 0; i < item.quantity; i++) {
          const instance = await tx.ticketInstance.create({
            data: {
              orderItemId: item.id,
              status: 'VALID',
              maxUses: ticketsPerUnit,
              usedCount: 0
            }
          });
          
          const qrToken = accessControl.generateTicketToken(instance.id);
          await tx.ticketInstance.update({
            where: { id: instance.id },
            data: { qrCode: qrToken },
          });
          generatedTickets.push({
            name: `${ticketDetail.name} (CORTESIA)`,
            qrToken,
            maxUses: ticketsPerUnit,
          });
        }
      }

      await tx.movimentacaoFiscal.create({
        data: {
          orderId: cortesiaOrder.id,
          status: 'ISENTO',
          contingencia: false,
          errorLog: `CORTESIA: ${observacao}`
        }
      });

      return cortesiaOrder;
    });

    server.log.info({ orderId: order.id, quantity }, `Cortesia gerada: ${quantity}x ${ticketDetail.name}`);

    return reply.status(201).send({
      orderId: order.id,
      tickets: generatedTickets,
      message: `${quantity} cortesia(s) gerada(s) com sucesso!`
    });

  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Erro desconhecido';
    const errorStack = error instanceof Error ? error.stack : '';
    server.log.error({ error, errorMessage, errorStack }, 'Erro ao gerar cortesia');
    return reply.status(500).send({ 
      error: 'Falha ao gerar cortesia.', 
      details: errorMessage 
    });
  }
});


// Endpoint para RELATÓRIO DE CORTESIAS
server.get('/relatorio/cortesias', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  try {
    // Buscar usuário de sistema de cortesias
    const systemUser = await prisma.user.findUnique({
      where: { email: 'sistema@cortesia.local' }
    });

    if (!systemUser) {
      return reply.status(200).send({
        total: 0,
        cortesias: [],
        message: 'Nenhuma cortesia emitida ainda.'
      });
    }

    // Buscar pedidos de cortesia
    const cortesias = await prisma.order.findMany({
      where: {
        userId: systemUser.id,
        total: 0
      },
      include: {
        OrderItem: {
          include: {
            Ticket: true,
            TicketInstance: true
          }
        },
        MovimentacaoFiscal: true
      },
      orderBy: {
        createdAt: 'desc'
      }
    });

    const relatorioFormatado = cortesias.map(cortesia => ({
      id: cortesia.id,
      data: cortesia.createdAt,
      items: cortesia.OrderItem.map(item => ({
        tipo: item.Ticket?.name || 'Desconhecido',
        quantidade: item.quantity,
        ticketsGerados: item.TicketInstance.length,
        usado: item.TicketInstance.filter(t => t.status === 'USED').length
      })),
      observacao: cortesia.MovimentacaoFiscal?.errorLog?.replace('CORTESIA: ', '') || 'N/A',
      status: cortesia.status
    }));

    const totalCortesias = cortesias.length;
    const totalIngressos = cortesias.reduce((acc, c) => 
      acc + c.OrderItem.reduce((sum, i) => sum + i.quantity, 0), 0
    );
    const totalUsados = cortesias.reduce((acc, c) => 
      acc + c.OrderItem.reduce((sum, i) => 
        sum + i.TicketInstance.filter(t => t.status === 'USED').length, 0
      ), 0
    );

    return reply.status(200).send({
      total: totalCortesias,
      totalIngressos,
      totalUsados,
      totalPendentes: totalIngressos - totalUsados,
      cortesias: relatorioFormatado
    });

  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Erro desconhecido';
    server.log.error({ error }, `Erro ao gerar relatório de cortesias: ${errorMessage}`);
    return reply.status(500).send({ 
      error: 'Falha ao gerar relatório de cortesias.' 
    });
  }
});


// ==================== ROTAS DE CANCELAMENTO ====================

// GET /orders/:id/cancel-info - Buscar informações para confirmação de cancelamento
server.get('/orders/:id/cancel-info', { preHandler: [authenticateToken, requireCashier] }, async (request, reply) => {
  const { id } = request.params as { id: string };
  try {
    const result = await OrderCancellationService.getOrderForCancellation(id);
    return reply.status(200).send(result);
  } catch (error) {
    return reply.status(400).send({ error: (error as Error).message });
  }
});

// POST /orders/:id/cancel - Cancelar um pedido
server.post('/orders/:id/cancel', { preHandler: [authenticateToken, requireCashier] }, async (request, reply) => {
  const { id } = request.params as { id: string };
  const { reason, adminPassword } = request.body as { reason: string; adminPassword?: string };
  const effectivePermissions = await UserAccessPolicyService.getEffectivePermissions(
    request.user!.userId,
    request.user!.role as 'ADMIN' | 'CASHIER' | 'GATE'
  );
  const canCancelOrder = await hasOperationalPermission(
    request.user!.userId,
    request.user!.role as 'ADMIN' | 'CASHIER' | 'GATE',
    'pdv.cancel.order'
  );
  if (!canCancelOrder) {
    return reply.status(403).send({ error: 'Perfil sem permissao para cancelar venda.' });
  }
  
  if (!reason || reason.trim() === '') {
    return reply.status(400).send({ error: 'Motivo do cancelamento é obrigatório' });
  }
  const requireManagerPassword = true;
  if (requireManagerPassword && (!adminPassword || adminPassword.trim() === '')) {
    return reply.status(400).send({ error: 'Senha gerencial obrigatoria para cancelar pedido' });
  }

  try {
    let admin: { id: string } | null = null;
    if (requireManagerPassword) {
      admin = await AuthService.verifyActiveAdminPassword(adminPassword!);
      if (!admin) {
        return reply.status(422).send({ error: 'Senha gerencial invalida' });
      }
    }

    const cancelPreview = await OrderCancellationService.getOrderForCancellation(id);
    if (!cancelPreview.canCancel) {
      return reply.status(400).send({ error: cancelPreview.reason || 'Pedido não pode ser cancelado no momento' });
    }

    // Primeiro tenta estorno/cancelamento financeiro.
    // Somente se tudo estiver OK, cancela o pedido.
    const financialSync: Array<{
      transactionId: string;
      paymentMethod: string;
      paymentTransactionId: string | null;
      status: 'CANCELED' | 'REFUND_PENDING';
      message: string;
    }> = [];
    const txList = Array.isArray(cancelPreview.order?.Transaction) ? cancelPreview.order.Transaction : [];

    for (const tx of txList) {
      const paymentMethod = String(tx.paymentMethod || '').toUpperCase();
      const paymentTransactionId = extractPaymentTransactionId(tx.fiscalData);
      const isTefMethod =
        paymentMethod === 'CREDITO' ||
        paymentMethod === 'CREDIT' ||
        paymentMethod === 'DEBITO' ||
        paymentMethod === 'DEBIT';
      const fiscalData =
        tx.fiscalData && typeof tx.fiscalData === 'object' && !Array.isArray(tx.fiscalData)
          ? (tx.fiscalData as Record<string, unknown>)
          : {};

      // Dinheiro nao depende de provider para estorno/cancelamento externo.
      if (paymentMethod === 'DINHEIRO' || paymentMethod === 'CASH') {
        financialSync.push({
          transactionId: tx.id,
          paymentMethod,
          paymentTransactionId: null,
          status: 'CANCELED',
          message: 'Transacao em dinheiro marcada como cancelada.',
        });
        continue;
      }

      const isEcommercePix = isEcommercePixFiscalData(paymentMethod, fiscalData);
      const isEcommerceCard = isEcommerceCardFiscalData(paymentMethod, fiscalData);
      if (!paymentTransactionId) {
        if (isEcommercePix) {
          financialSync.push({
            transactionId: tx.id,
            paymentMethod,
            paymentTransactionId: null,
            status: 'CANCELED',
            message: 'PIX e-commerce sem referencia de gateway registrado como estorno administrativo.',
          });
          continue;
        }
        return reply.status(409).send({
          error: `Nao foi possivel cancelar: transacao ${paymentMethod} sem referencia financeira.`,
        });
      }

      try {
        let cancelResponse;
        if (isTefMethod && paymentTransactionId.startsWith('tef_')) {
          // Para TEF em venda cancelada, tentar cancelamento administrativo direto
          // para garantir estorno da parcela de cartao em pagamento dividido.
          cancelResponse = await paymentService.administrativeCancel(
            paymentTransactionId,
            adminPassword?.trim() || undefined
          );
        } else if (isEcommerceCard) {
          cancelResponse = await cancelEcommerceCardViaPagBank({
            paymentTransactionId,
            fiscalData,
            amount: Number(tx.amount) || undefined,
          });
        } else {
          cancelResponse = await paymentService.cancelPayment({
            transactionId: paymentTransactionId,
            orderId: id,
            reason: admin
              ? `${reason.trim()} | aprovado_por_admin:${admin.id}`
              : reason.trim(),
            metadata: {
              source: String(fiscalData.source || ''),
              channel: isEcommercePix ? 'site_publico' : 'pdv',
            },
          });
        }

        let nextStatus: 'CANCELED' | 'REFUND_PENDING' = cancelResponse.success
          ? 'CANCELED'
          : 'REFUND_PENDING';
        if (!cancelResponse.success) {
          const cancelMessage = String(cancelResponse.message || '').toLowerCase();
          const isPixApprovedPendingRefund =
            paymentMethod === 'PIX' &&
            (cancelMessage.includes('ja aprovado') ||
              cancelMessage.includes('já aprovado') ||
              cancelMessage.includes('estorno'));
          const isEcommercePixWithoutProvider =
            isEcommercePix &&
            paymentMethod === 'PIX' &&
            isGatewayTransactionNotFound(cancelMessage);
          const isPixTemporaryRetryWindow =
            paymentMethod === 'PIX' && isPixRetryWindowError(cancelMessage);

          const isEcommerceCardRetryWindow =
            isEcommerceCard &&
            (paymentMethod === 'CREDITO' ||
              paymentMethod === 'CREDIT' ||
              paymentMethod === 'DEBITO' ||
              paymentMethod === 'DEBIT') &&
            isCardRefundRetryableError(cancelMessage);

          if (
            !isPixApprovedPendingRefund &&
            !isEcommercePixWithoutProvider &&
            !isPixTemporaryRetryWindow &&
            !isEcommerceCardRetryWindow
          ) {
            return reply.status(409).send({
              error: `Cancelamento financeiro recusado para ${paymentMethod}: ${String(cancelResponse.message || 'sem mensagem')}`,
            });
          }

          nextStatus = isEcommercePixWithoutProvider ? 'CANCELED' : 'REFUND_PENDING';
          if (isEcommercePixWithoutProvider) {
            cancelResponse.message = 'PIX e-commerce sem transacao ativa no gateway registrado como estorno administrativo.';
          } else if (isPixTemporaryRetryWindow) {
            cancelResponse.message = 'PIX em janela de processamento do banco (<10s). Tente novamente em alguns segundos.';
          } else if (isEcommerceCardRetryWindow) {
            cancelResponse.message = 'Cartao em indisponibilidade temporaria de estorno no gateway. Reprocesse em instantes.';
          }
        }
        financialSync.push({
          transactionId: tx.id,
          paymentMethod,
          paymentTransactionId,
          status: nextStatus,
          message: String(cancelResponse.message || '').trim() || 'Sincronizacao financeira concluida.',
        });
      } catch (syncError) {
        return reply.status(409).send({
          error: `Falha no cancelamento financeiro de ${paymentMethod}: ${(syncError as Error).message}`,
        });
      }
    }

    const result = await OrderCancellationService.cancelOrder({
      orderId: id,
      userId: request.user!.userId,
      reason: admin ? `${reason.trim()} | aprovado_por_admin:${admin.id}` : reason.trim(),
    });

    // Pedido cancelado: persistir status financeiro final.
    const canceledTxList = Array.isArray(result.order?.Transaction) ? result.order.Transaction : [];
    for (const tx of canceledTxList) {
      const fiscalData =
        tx.fiscalData && typeof tx.fiscalData === 'object' && !Array.isArray(tx.fiscalData)
          ? (tx.fiscalData as Record<string, unknown>)
          : {};
      const sync = financialSync.find((entry) => entry.transactionId === tx.id);
      const nextStatus = sync?.status || 'CANCELED';
      await prisma.transaction.update({
        where: { id: tx.id },
        data: {
          status: nextStatus,
          fiscalData: {
            ...fiscalData,
            refundStatus: nextStatus,
            refundAt: new Date().toISOString(),
            refundReason: reason.trim(),
            refundMessage: sync?.message || 'Cancelamento financeiro concluido.',
          } as any,
        },
      });
    }

    await auditRequest(request, {
      action: 'PDV_ORDER_CANCEL',
      entityType: 'ORDER',
      entityId: id,
      details: {
        reason: reason.trim(),
        approvedByAdminId: admin?.id || null,
        financialSync,
      },
    });
    
    server.log.info(
      { orderId: id, userId: request.user!.userId, approvedBy: admin?.id || null },
      'Pedido cancelado com sucesso'
    );
    
    return reply.status(200).send({
      message: 'Pedido cancelado com sucesso',
      financialSync,
      ...result,
    });
  } catch (error) {
    await auditRequest(request, {
      action: 'PDV_ORDER_CANCEL',
      entityType: 'ORDER',
      entityId: id,
      status: 'FAILURE',
      details: {
        reason: reason?.trim() || null,
        error: (error as Error).message,
      },
    });
    server.log.error({ error, orderId: id }, 'Erro ao cancelar pedido');
    return reply.status(400).send({ error: (error as Error).message });
  }
});

// POST /orders/:id/refund/retry - Reprocessar estornos financeiros pendentes (PIX/Cartão)
server.post('/orders/:id/refund/retry', { preHandler: [authenticateToken, requireCashier] }, async (request, reply) => {
  const { id } = request.params as { id: string };
  const { adminPassword } = request.body as { adminPassword?: string };

  const canCancelOrder = await hasOperationalPermission(
    request.user!.userId,
    request.user!.role as 'ADMIN' | 'CASHIER' | 'GATE',
    'pdv.cancel.order'
  );
  if (!canCancelOrder) {
    return reply.status(403).send({ error: 'Perfil sem permissao para reprocessar estorno.' });
  }

  if (!adminPassword || !adminPassword.trim()) {
    return reply.status(400).send({ error: 'Senha gerencial obrigatoria para reprocessar estorno' });
  }

  const admin = await AuthService.verifyActiveAdminPassword(adminPassword.trim());
  if (!admin) {
    return reply.status(422).send({ error: 'Senha gerencial invalida' });
  }

  try {
    const order = await prisma.order.findUnique({
      where: { id },
      include: {
        Transaction: true,
      },
    });

    if (!order) {
      return reply.status(404).send({ error: 'Pedido nao encontrado' });
    }

    const pendingTx = (order.Transaction || []).filter((tx) => {
      const fiscalData =
        tx.fiscalData && typeof tx.fiscalData === 'object' && !Array.isArray(tx.fiscalData)
          ? (tx.fiscalData as Record<string, unknown>)
          : {};
      const refundStatus = String(fiscalData.refundStatus || '').toUpperCase();
      return refundStatus === 'REFUND_PENDING';
    });

    if (!pendingTx.length) {
      return reply.status(200).send({
        message: 'Nao ha estorno pendente para este pedido.',
        financialSync: [],
      });
    }

    const financialSync: Array<{
      transactionId: string;
      paymentMethod: string;
      paymentTransactionId: string | null;
      status: 'CANCELED' | 'REFUND_PENDING';
      message: string;
    }> = [];

    for (const tx of pendingTx) {
      const paymentMethod = String(tx.paymentMethod || '').toUpperCase();
      const paymentTransactionId = extractPaymentTransactionId(tx.fiscalData);
      const isTefMethod =
        paymentMethod === 'CREDITO' ||
        paymentMethod === 'CREDIT' ||
        paymentMethod === 'DEBITO' ||
        paymentMethod === 'DEBIT';
      const txFiscalData =
        tx.fiscalData && typeof tx.fiscalData === 'object' && !Array.isArray(tx.fiscalData)
          ? (tx.fiscalData as Record<string, unknown>)
          : {};
      const isEcommercePix = isEcommercePixFiscalData(paymentMethod, txFiscalData);
      const isEcommerceCard = isEcommerceCardFiscalData(paymentMethod, txFiscalData);

      if (!paymentTransactionId) {
        financialSync.push({
          transactionId: tx.id,
          paymentMethod,
          paymentTransactionId: null,
          status: 'REFUND_PENDING',
          message: 'Sem referencia financeira para reprocessar estorno.',
        });
        continue;
      }

      try {
        let cancelResponse;
        if (isTefMethod && paymentTransactionId.startsWith('tef_')) {
          cancelResponse = await paymentService.administrativeCancel(paymentTransactionId, adminPassword.trim());
        } else if (isEcommerceCard) {
          cancelResponse = await cancelEcommerceCardViaPagBank({
            paymentTransactionId,
            fiscalData: txFiscalData,
            amount: Number(tx.amount) || undefined,
          });
        } else {
          cancelResponse = await paymentService.cancelPayment({
            transactionId: paymentTransactionId,
            orderId: id,
            reason: `Reprocessamento de estorno | aprovado_por_admin:${admin.id}`,
            metadata: {
              source: String(txFiscalData.source || ''),
              channel: isEcommercePix ? 'site_publico' : 'pdv',
            },
          });
        }

        const nextStatus: 'CANCELED' | 'REFUND_PENDING' = cancelResponse.success ? 'CANCELED' : 'REFUND_PENDING';
        financialSync.push({
          transactionId: tx.id,
          paymentMethod,
          paymentTransactionId,
          status: nextStatus,
          message: String(cancelResponse.message || '').trim() || 'Reprocessamento executado.',
        });
      } catch (error) {
        financialSync.push({
          transactionId: tx.id,
          paymentMethod,
          paymentTransactionId,
          status: 'REFUND_PENDING',
          message: `Falha ao reprocessar: ${(error as Error).message}`,
        });
      }
    }

    for (const tx of pendingTx) {
      const fiscalData =
        tx.fiscalData && typeof tx.fiscalData === 'object' && !Array.isArray(tx.fiscalData)
          ? (tx.fiscalData as Record<string, unknown>)
          : {};
      const sync = financialSync.find((entry) => entry.transactionId === tx.id);
      if (!sync) continue;
      await prisma.transaction.update({
        where: { id: tx.id },
        data: {
          status: sync.status,
          fiscalData: {
            ...fiscalData,
            refundStatus: sync.status,
            refundAt: new Date().toISOString(),
            refundMessage: sync.message,
            refundRetriedAt: new Date().toISOString(),
          } as any,
        },
      });
    }

    return reply.status(200).send({
      message: 'Reprocessamento de estorno concluido.',
      financialSync,
    });
  } catch (error) {
    server.log.error({ error, orderId: id }, 'Erro ao reprocessar estorno');
    return reply.status(400).send({ error: (error as Error).message });
  }
});

// Endpoint para marcar NFS-e emitida em lote (selecao manual de vendas)
server.post<{ Body: { movimentacaoIds: string[]; numeroNfse: string; chaveAcesso?: string; observacao?: string } }>(
  '/fiscal/marcar-nfse-emitida-lote',
  { preHandler: [authenticateToken, requireAdmin] },
  async (request, reply) => {
    try {
      const { movimentacaoIds, numeroNfse, chaveAcesso, observacao } = request.body;

      const ids = Array.isArray(movimentacaoIds)
        ? movimentacaoIds.map((id) => String(id || '').trim()).filter(Boolean)
        : [];
      const uniqueIds = Array.from(new Set(ids));

      if (uniqueIds.length === 0 || !numeroNfse?.trim()) {
        return reply.status(400).send({ error: 'Dados invalidos para emissao em lote.' });
      }

      const registro = [
        `NFS-e: ${String(numeroNfse).trim()}`,
        chaveAcesso ? `Chave: ${String(chaveAcesso).trim()}` : null,
        observacao ? `Obs: ${String(observacao).trim()}` : null,
        `Lote manual com ${uniqueIds.length} venda(s)`,
        `Registrado em: ${new Date().toISOString()}`,
      ]
        .filter(Boolean)
        .join(' | ');

      const updateResult = await prisma.movimentacaoFiscal.updateMany({
        where: { id: { in: uniqueIds } },
        data: {
          status: 'ENVIADO',
          xml: registro,
          errorLog: null,
        },
      });

      const totalAtualizadas = Number(updateResult.count || 0);
      const idsIgnoradas = uniqueIds.length > totalAtualizadas ? uniqueIds.length - totalAtualizadas : 0;

      return reply.status(200).send({
        success: true,
        message: `NFS-e registrada para ${totalAtualizadas} venda(s).`,
        totalSelecionadas: uniqueIds.length,
        totalAtualizadas,
        totalIgnoradas: idsIgnoradas,
      });
    } catch (error) {
      server.log.error(error);
      return reply.status(500).send({ error: 'Falha ao registrar NFS-e em lote.' });
    }
  },
);

// POST /orders/:id/refund/manual-register - Registrar devolucao manual no banco (auditoria)
server.post('/orders/:id/refund/manual-register', { preHandler: [authenticateToken, requireCashier] }, async (request, reply) => {
  const { id } = request.params as { id: string };
  const { adminPassword, protocol, note } = request.body as {
    adminPassword?: string;
    protocol?: string;
    note?: string;
  };

  const canCancelOrder = await hasOperationalPermission(
    request.user!.userId,
    request.user!.role as 'ADMIN' | 'CASHIER' | 'GATE',
    'pdv.cancel.order'
  );
  if (!canCancelOrder) {
    return reply.status(403).send({ error: 'Perfil sem permissao para registrar devolucao manual.' });
  }

  if (!adminPassword || !adminPassword.trim()) {
    return reply.status(400).send({ error: 'Senha gerencial obrigatoria para registrar devolucao manual.' });
  }
  if (!protocol || !protocol.trim()) {
    return reply.status(400).send({ error: 'Protocolo da devolucao manual e obrigatorio.' });
  }

  const admin = await AuthService.verifyActiveAdminPassword(adminPassword.trim());
  if (!admin) {
    return reply.status(422).send({ error: 'Senha gerencial invalida' });
  }

  try {
    const order = await prisma.order.findUnique({
      where: { id },
      include: { Transaction: true },
    });
    if (!order) {
      return reply.status(404).send({ error: 'Pedido nao encontrado' });
    }

    const manualEligible = (order.Transaction || []).filter((tx) => {
      const paymentMethod = String(tx.paymentMethod || '').toUpperCase();
      if (paymentMethod !== 'PIX') return false;
      const fiscalData =
        tx.fiscalData && typeof tx.fiscalData === 'object' && !Array.isArray(tx.fiscalData)
          ? (tx.fiscalData as Record<string, unknown>)
          : {};
      const refundStatus = String(fiscalData.refundStatus || '').toUpperCase();
      const refundMessage = String(fiscalData.refundMessage || '').toLowerCase();
      const alreadyManual = Boolean(fiscalData.manualRefundRegisteredAt);
      const looksLikeNoBankRefund =
        refundMessage.includes('sem liquidacao') ||
        refundMessage.includes('sem referencia') ||
        refundMessage.includes('administrativo');
      return refundStatus === 'CANCELED' && looksLikeNoBankRefund && !alreadyManual;
    });

    if (!manualEligible.length) {
      return reply.status(200).send({
        message: 'Nao ha transacao elegivel para registro manual neste pedido.',
        financialSync: [],
      });
    }

    const nowIso = new Date().toISOString();
    const financialSync: Array<{
      transactionId: string;
      paymentMethod: string;
      amount: number;
      status: 'CANCELED';
      message: string;
      protocol: string;
    }> = [];

    for (const tx of manualEligible) {
      const fiscalData =
        tx.fiscalData && typeof tx.fiscalData === 'object' && !Array.isArray(tx.fiscalData)
          ? (tx.fiscalData as Record<string, unknown>)
          : {};
      const prevMessage = String(fiscalData.refundMessage || '').trim();
      const nextMessage = prevMessage
        ? `${prevMessage} | Devolucao manual registrada no banco.`
        : 'Devolucao manual registrada no banco.';

      await prisma.transaction.update({
        where: { id: tx.id },
        data: {
          status: 'CANCELED',
          fiscalData: {
            ...fiscalData,
            refundStatus: 'CANCELED',
            refundAt: nowIso,
            refundMessage: nextMessage,
            manualRefundRegisteredAt: nowIso,
            manualRefundProtocol: protocol.trim(),
            manualRefundNote: String(note || '').trim() || null,
            manualRefundRegisteredByAdminId: admin.id,
            manualRefundRegisteredByUserId: request.user!.userId,
          } as any,
        },
      });

      financialSync.push({
        transactionId: tx.id,
        paymentMethod: 'PIX',
        amount: Number(tx.amount || 0),
        status: 'CANCELED',
        message: 'Devolucao manual registrada com sucesso.',
        protocol: protocol.trim(),
      });
    }

    await auditRequest(request, {
      action: 'PDV_ORDER_REFUND_MANUAL_REGISTER',
      entityType: 'ORDER',
      entityId: id,
      details: {
        protocol: protocol.trim(),
        note: String(note || '').trim() || null,
        approvedByAdminId: admin.id,
        financialSync,
      },
    });

    return reply.status(200).send({
      message: 'Registro de devolucao manual concluido.',
      financialSync,
    });
  } catch (error) {
    server.log.error({ error, orderId: id }, 'Erro ao registrar devolucao manual');
    return reply.status(400).send({ error: (error as Error).message });
  }
});

// GET /orders/:id/cancel-receipt - Comprovante de cancelamento (total/parcial)
server.get('/orders/:id/cancel-receipt', { preHandler: [authenticateToken, requireCashier] }, async (request, reply) => {
  const { id } = request.params as { id: string };
  try {
    const order = await prisma.order.findUnique({
      where: { id },
      include: {
        User: {
          select: { name: true, email: true },
        },
        Transaction: true,
      },
    });

    if (!order) {
      return reply.status(404).send({ error: 'Pedido nao encontrado' });
    }

    const totalEntries: Array<{
      method: string;
      amount: number;
      status: string;
      message: string;
      txid: string;
    }> = [];
    const partialEntries: Array<{
      index: number;
      at: string;
      reason: string;
      amount: number;
      method: string;
      items: Array<{
        ticketName: string;
        quantity: number;
        unitPrice: number;
        amount: number;
      }>;
    }> = [];
    let hasAnyCancellationData = false;

    for (const tx of order.Transaction || []) {
      const fiscalData =
        tx.fiscalData && typeof tx.fiscalData === 'object' && !Array.isArray(tx.fiscalData)
          ? (tx.fiscalData as Record<string, unknown>)
          : {};

      const refundStatus = String(fiscalData.refundStatus || '').trim();
      const refundMessage = String(fiscalData.refundMessage || fiscalData.refundError || '').trim();
      const txid = String(fiscalData.paymentTransactionId || '').trim();
      const partialHistory = Array.isArray(fiscalData.partialCancellations)
        ? (fiscalData.partialCancellations as Array<Record<string, unknown>>)
        : [];

      if (refundStatus) {
        hasAnyCancellationData = true;
        totalEntries.push({
          method: String(tx.paymentMethod || 'PAGAMENTO').toUpperCase(),
          amount: Number(tx.amount || 0),
          status: refundStatus,
          message: refundMessage,
          txid,
        });
      }

      if (partialHistory.length) {
        hasAnyCancellationData = true;
        partialHistory.forEach((entry, idx) => {
          const amount = Number(entry.amount || 0);
          const reason = String(entry.reason || '').trim();
          const at = String(entry.at || '').trim();
          const items = Array.isArray(entry.items) ? (entry.items as Array<Record<string, unknown>>) : [];
          partialEntries.push({
            index: idx + 1,
            at,
            reason,
            amount,
            method: String(tx.paymentMethod || 'PAGAMENTO').toUpperCase(),
            items: items.map((item) => ({
              ticketName: String(item.ticketName || 'Item'),
              quantity: Number(item.quantity || 0),
              unitPrice: Number(item.unitPrice || 0),
              amount: Number(item.amount || 0),
            })),
          });
        });
      }
    }

    if (order.status !== 'CANCELED' && !hasAnyCancellationData) {
      return reply.status(404).send({ error: 'Pedido sem cancelamento registrado' });
    }

    const hasTotal = totalEntries.length > 0;
    const hasPartial = partialEntries.length > 0;
    const receiptType: 'TOTAL' | 'PARCIAL' | 'MISTO' =
      hasTotal && hasPartial ? 'MISTO' : hasTotal ? 'TOTAL' : 'PARCIAL';
    const separator = '------------------------------------------';
    const brl = (value: number) => `R$ ${Number(value || 0).toFixed(2)}`;
    const safe = (value: unknown) => String(value || '-');
    const lines: string[] = [];

    lines.push(`AQUATICKET - ${receiptType}`);
    lines.push('COMPROVANTE DE CANCELAMENTO');
    lines.push(separator);
    lines.push(`PEDIDO: ${order.id}`);
    lines.push(`EMISSAO: ${new Date().toLocaleString('pt-BR')}`);
    lines.push(`STATUS: ${safe(order.status)}`);
    lines.push(`OPERADOR: ${safe(order.User?.name || order.User?.email)}`);
    lines.push(`CANCELADO EM: ${order.canceledAt ? new Date(order.canceledAt).toLocaleString('pt-BR') : '-'}`);
    lines.push(`MOTIVO: ${safe(order.cancelReason)}`);
    lines.push(separator);

    let totalFinanceiroCancelado = 0;
    if (hasTotal) {
      lines.push('CANCELAMENTO TOTAL - FINANCEIRO');
      lines.push(separator);
      totalEntries.forEach((entry, idx) => {
        totalFinanceiroCancelado += Number(entry.amount || 0);
        lines.push(`${idx + 1}. ${entry.method} | ${brl(entry.amount)}`);
        lines.push(`   STATUS: ${safe(entry.status)}`);
        if (entry.txid) lines.push(`   TXID: ${entry.txid}`);
        if (entry.message) lines.push(`   MSG: ${entry.message}`);
        lines.push('');
      });
      lines.push(separator);
    }

    let totalParcialCancelado = 0;
    if (hasPartial) {
      lines.push('ESTORNO PARCIAL - ITENS');
      lines.push(separator);
      partialEntries.forEach((entry) => {
        totalParcialCancelado += Number(entry.amount || 0);
        lines.push(
          `${entry.index}. ${entry.method} | ${brl(entry.amount)} | ${entry.at || '-'}`
        );
        if (entry.reason) lines.push(`   MOTIVO: ${entry.reason}`);
        if (entry.items.length) {
          entry.items.forEach((item) => {
            lines.push(
              `   - ${item.ticketName} x${item.quantity} | ${brl(item.unitPrice)} | ${brl(item.amount)}`
            );
          });
        }
        lines.push('');
      });
      lines.push(separator);
    }

    lines.push('RESUMO');
    lines.push(separator);
    if (hasTotal) lines.push(`TOTAL CANCELADO: ${brl(totalFinanceiroCancelado)}`);
    if (hasPartial) lines.push(`TOTAL ESTORNO PARCIAL: ${brl(totalParcialCancelado)}`);
    if (!hasTotal && !hasPartial) lines.push('SEM DETALHAMENTO FINANCEIRO DISPONIVEL');
    lines.push(separator);
    const protocolPayload = [
      order.id,
      receiptType,
      order.status || '',
      String(order.canceledAt ? new Date(order.canceledAt).toISOString() : ''),
      Number(totalFinanceiroCancelado || 0).toFixed(2),
      Number(totalParcialCancelado || 0).toFixed(2),
      String(order.cancelReason || ''),
    ].join('|');
    const protocol = crypto
      .createHash('sha1')
      .update(protocolPayload)
      .digest('hex')
      .slice(0, 12)
      .toUpperCase();
    lines.push(`PROTOCOLO: ${protocol}`);
    lines.push(separator);
    lines.push('DOCUMENTO AUXILIAR - NAO FISCAL');

    return reply.status(200).send({
      orderId: order.id,
      status: order.status,
      receiptType,
      protocol,
      receipt: lines.join('\n'),
    });
  } catch (error) {
    server.log.error({ error, orderId: id }, 'Erro ao gerar comprovante de cancelamento');
    return reply.status(500).send({ error: 'Falha ao gerar comprovante de cancelamento' });
  }
});

// GET /orders/canceled - Listar pedidos cancelados (ADMIN)
server.get('/orders/canceled', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const query = request.query as { startDate?: string; endDate?: string; limit?: string };
  try {
    const startDate = query.startDate ? new Date(query.startDate) : undefined;
    const endDate = query.endDate ? new Date(query.endDate) : undefined;
    const limit = query.limit ? parseInt(query.limit) : 50;
    
    const result = await OrderCancellationService.listCanceledOrders(startDate, endDate, limit);
    return reply.status(200).send(result);
  } catch (error) {
    return reply.status(500).send({ error: (error as Error).message });
  }
});


// ==================== ROTAS DE FECHAMENTO DE CAIXA ====================

// GET /caixa/resumo - Resumo do turno atual
server.get('/caixa/resumo', { preHandler: [authenticateToken, requireCashier] }, async (request, reply) => {
  try {
    const resumo = await FechamentoCaixaService.getResumoTurno(request.user!.userId);
    return reply.status(200).send(resumo);
  } catch (error) {
    if (error instanceof Error && error.message === 'CAIXA_NAO_ABERTO') {
      return reply.status(409).send({ error: 'Caixa nao aberto para este operador.' });
    }
    server.log.error({ error }, 'Erro ao gerar resumo do turno');
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// GET /caixa/status - Status do caixa atual do operador
server.get('/caixa/status', { preHandler: [authenticateToken, requireCashier] }, async (request, reply) => {
  try {
    const caixa = await FechamentoCaixaService.getCaixaAberto(request.user!.userId);
    return reply.status(200).send({
      isOpen: !!caixa,
      caixa,
    });
  } catch (error) {
    server.log.error({ error }, 'Erro ao consultar status do caixa');
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// GET /caixa/abertos/resumo - Resumo de caixas abertos para alertas de saída/logout
server.get('/caixa/abertos/resumo', { preHandler: [authenticateToken] }, async (request, reply) => {
  try {
    if (!request.user?.userId) {
      return reply.status(401).send({ error: 'Nao autenticado.' });
    }

    const caixasAbertos = await FechamentoCaixaService.getCaixasAbertosGlobais();
    return reply.status(200).send({
      openCount: caixasAbertos.length,
      currentUserHasOpen: caixasAbertos.some((caixa) => caixa.userId === request.user!.userId),
      openCashiers: caixasAbertos.map((caixa) => ({
        caixaId: caixa.id,
        userId: caixa.userId,
        operatorName: caixa.User?.name || 'Operador não identificado',
        operatorEmail: caixa.User?.email || '-',
        openedAt: (() => {
          try {
            return new Date(caixa.dataAbertura).toISOString();
          } catch {
            return null;
          }
        })(),
      })),
    });
  } catch (error) {
    server.log.error({ error }, 'Erro ao consultar resumo de caixas abertos');
    return reply.status(500).send({ error: 'Erro ao consultar caixas abertos.' });
  }
});

// POST /caixa/movimentacoes - Registrar suprimento/sangria/ajuste no caixa aberto
server.post('/caixa/movimentacoes', { preHandler: [authenticateToken, requireCashier] }, async (request, reply) => {
  const body = request.body as {
    tipo?: 'SUPRIMENTO' | 'SANGRIA' | 'AJUSTE_POSITIVO' | 'AJUSTE_NEGATIVO';
    valor?: number | string;
    descricao?: string;
  };

  const tipo = body?.tipo;
  const valor = Number(body?.valor);
  const descricao = typeof body?.descricao === 'string' ? body.descricao : undefined;
  const allowedTypes = ['SUPRIMENTO', 'SANGRIA', 'AJUSTE_POSITIVO', 'AJUSTE_NEGATIVO'];

  if (!tipo || !allowedTypes.includes(tipo)) {
    return reply.status(400).send({ error: 'Tipo de movimentacao invalido.' });
  }
  if (!Number.isFinite(valor) || valor <= 0) {
    return reply.status(400).send({ error: 'Valor deve ser maior que zero.' });
  }

  const limitePorPerfil = resolveCaixaMovimentacaoLimite(request.user?.role, tipo);
  if (valor > limitePorPerfil) {
    return reply.status(403).send({
      error: `Limite excedido para ${tipo.toLowerCase()}. Limite por operacao: R$ ${limitePorPerfil.toFixed(2)}.`,
      limit: limitePorPerfil,
      role: request.user?.role || null,
    });
  }

  try {
    const result = await FechamentoCaixaService.registrarMovimentacao(
      request.user!.userId,
      tipo,
      valor,
      descricao
    );
    await auditRequest(request, {
      action: 'CAIXA_MOVIMENTACAO_CREATE',
      entityType: 'CAIXA_MOVIMENTACAO',
      entityId: result.movimentacao?.id || null,
      details: { tipo, valor, descricao: descricao || null },
    });
    return reply.status(201).send({
      message: 'Movimentacao registrada com sucesso.',
      ...result,
    });
  } catch (error) {
    if (error instanceof Error && error.message === 'CAIXA_NAO_ABERTO') {
      return reply.status(409).send({ error: 'Nao existe caixa aberto para movimentar.' });
    }
    if (error instanceof Error && error.message === 'VALOR_INVALIDO') {
      return reply.status(400).send({ error: 'Valor deve ser maior que zero.' });
    }
    if (error instanceof Error && error.message === 'SALDO_DINHEIRO_INSUFICIENTE') {
      return reply.status(409).send({ error: 'Saldo de dinheiro insuficiente para esta movimentacao.' });
    }
    await auditRequest(request, {
      action: 'CAIXA_MOVIMENTACAO_CREATE',
      entityType: 'CAIXA_MOVIMENTACAO',
      status: 'FAILURE',
      details: { tipo, valor, error: (error as Error).message },
    });
    server.log.error({ error }, 'Erro ao registrar movimentacao de caixa');
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// GET /caixa/movimentacoes - Lista movimentacoes do caixa aberto
server.get('/caixa/movimentacoes', { preHandler: [authenticateToken, requireCashier] }, async (request, reply) => {
  const query = request.query as { limit?: string };
  const limit = query.limit ? parseInt(query.limit, 10) : 100;
  try {
    const result = await FechamentoCaixaService.listarMovimentacoes(request.user!.userId, limit);
    return reply.status(200).send(result);
  } catch (error) {
    if (error instanceof Error && error.message === 'CAIXA_NAO_ABERTO') {
      return reply.status(409).send({ error: 'Nao existe caixa aberto.' });
    }
    server.log.error({ error }, 'Erro ao listar movimentacoes de caixa');
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// GET /caixa/conferencia - Conferencia de fechamento (valores esperados por forma)
server.get('/caixa/conferencia', { preHandler: [authenticateToken, requireCashier] }, async (request, reply) => {
  try {
    const result = await FechamentoCaixaService.getConferencia(request.user!.userId);
    return reply.status(200).send(result);
  } catch (error) {
    if (error instanceof Error && error.message === 'CAIXA_NAO_ABERTO') {
      return reply.status(409).send({ error: 'Nao existe caixa aberto para conferencia.' });
    }
    server.log.error({ error }, 'Erro ao gerar conferencia de caixa');
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// POST /caixa/abrir - Abrir caixa do turno
server.post('/caixa/abrir', { preHandler: [authenticateToken, requireCashier] }, async (request, reply) => {
  const canOpenCash = await hasOperationalPermission(
    request.user!.userId,
    request.user!.role as 'ADMIN' | 'CASHIER' | 'GATE',
    'cash.open'
  );
  if (!canOpenCash) {
    return reply.status(403).send({ error: 'Perfil sem permissao para abrir caixa.' });
  }

  const { observacoes, suprimentoAbertura, climaAbertura } = request.body as {
    observacoes?: string;
    suprimentoAbertura?: number | string;
    climaAbertura?: string;
  };
  const climaNormalizado = String(climaAbertura || '').trim().toUpperCase();
  if (!['SOL', 'CHUVA', 'NUBLADO'].includes(climaNormalizado)) {
    return reply.status(400).send({ error: 'Informe o clima atual na abertura (SOL, CHUVA ou NUBLADO).' });
  }
  const suprimentoInicial = Number(suprimentoAbertura ?? 0);
  if (!Number.isFinite(suprimentoInicial) || suprimentoInicial < 0) {
    return reply.status(400).send({ error: 'Suprimento de abertura invalido.' });
  }
  if (request.user?.role !== 'ADMIN' && suprimentoInicial > caixaOperadorLimites.aberturaSuprimento) {
    return reply.status(403).send({
      error: `Limite excedido para suprimento de abertura. Limite: R$ ${caixaOperadorLimites.aberturaSuprimento.toFixed(2)}.`,
      limit: caixaOperadorLimites.aberturaSuprimento,
      role: request.user?.role || null,
    });
  }
  try {
    const observacoesComClima = [
      `Clima abertura: ${climaNormalizado}`,
      String(observacoes || '').trim(),
    ]
      .filter(Boolean)
      .join(' | ');

    const caixa = await FechamentoCaixaService.abrirCaixa(
      request.user!.userId,
      observacoesComClima,
      suprimentoInicial
    );
    await auditRequest(request, {
      action: 'CAIXA_ABRIR',
      entityType: 'CAIXA',
      entityId: caixa.id,
      details: {
        observacoes: observacoes || null,
        suprimentoAbertura: suprimentoInicial,
        climaAbertura: climaNormalizado,
      },
    });
    return reply.status(201).send({
      message: 'Caixa aberto com sucesso',
      caixa,
      suprimentoAbertura: Number(suprimentoInicial.toFixed(2)),
      climaAbertura: climaNormalizado,
    });
  } catch (error) {
    if (error instanceof Error && error.message === 'CAIXA_JA_ABERTO') {
      return reply.status(409).send({ error: 'Ja existe um caixa aberto para este operador.' });
    }
    if (error instanceof Error && error.message === 'CAIXA_GLOBAL_JA_ABERTO') {
      const caixasAbertos = await FechamentoCaixaService.getCaixasAbertosGlobais().catch(() => []);
      const caixaPrincipal = caixasAbertos[0];
      return reply.status(409).send({
        error: caixaPrincipal?.User?.name
          ? `Já existe um caixa aberto no sistema por ${caixaPrincipal.User.name}. Feche o caixa atual antes de abrir outro.`
          : 'Já existe um caixa aberto no sistema. Feche o caixa atual antes de abrir outro.',
      });
    }
    if (error instanceof Error && error.message === 'SUPRIMENTO_ABERTURA_INVALIDO') {
      return reply.status(400).send({ error: 'Suprimento de abertura invalido.' });
    }
    if ((error as any)?.code === 'P2003') {
      return reply.status(401).send({
        error: 'Sessao invalida para abertura de caixa. Faça login novamente.',
      });
    }
    await auditRequest(request, {
      action: 'CAIXA_ABRIR',
      entityType: 'CAIXA',
      status: 'FAILURE',
      details: {
        error: (error as Error).message,
        suprimentoAbertura: suprimentoInicial,
        climaAbertura: climaNormalizado || null,
      },
    });
    server.log.error({ error }, 'Erro ao abrir caixa');
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// POST /caixa/fechar - Fechar caixa do turno
server.post('/caixa/fechar', { preHandler: [authenticateToken, requireCashier] }, async (request, reply) => {
  const canCloseCash = await hasOperationalPermission(
    request.user!.userId,
    request.user!.role as 'ADMIN' | 'CASHIER' | 'GATE',
    'cash.close'
  );
  if (!canCloseCash) {
    return reply.status(403).send({ error: 'Perfil sem permissao para fechar caixa.' });
  }

  const { observacoes, conferencia } = request.body as {
    observacoes?: string;
    conferencia?: {
      dinheiroContado?: number | string;
      pixContado?: number | string;
      debitoContado?: number | string;
      creditoContado?: number | string;
    };
  };
  
  try {
    const parsedConferencia = conferencia
      ? {
          dinheiroContado: Number(conferencia.dinheiroContado),
          pixContado: Number(conferencia.pixContado),
          debitoContado: Number(conferencia.debitoContado),
          creditoContado: Number(conferencia.creditoContado),
        }
      : undefined;

    const result = await FechamentoCaixaService.fecharCaixa(
      request.user!.userId,
      observacoes,
      parsedConferencia
    );
    await auditRequest(request, {
      action: 'CAIXA_FECHAR',
      entityType: 'CAIXA',
      entityId: result.fechamento?.id || null,
      details: {
        observacoes: observacoes || null,
        conferencia: parsedConferencia || null,
        totalVendido: result.resumo?.totalVendido || null,
      },
    });
    
    server.log.info({ userId: request.user!.userId, fechamentoId: result.fechamento.id }, 'Caixa fechado com sucesso');
    
    return reply.status(200).send({
      message: 'Caixa fechado com sucesso',
      ...result,
    });
  } catch (error) {
    if (error instanceof Error && error.message === 'CAIXA_NAO_ABERTO') {
      return reply.status(409).send({ error: 'Nao existe caixa aberto para fechar.' });
    }
    if (error instanceof Error && error.message === 'CONFERENCIA_OBRIGATORIA') {
      return reply.status(400).send({ error: 'Informe os valores de fechamento (dinheiro, PIX, debito e credito).' });
    }
    if (error instanceof Error && error.message === 'VALORES_FECHAMENTO_INVALIDOS') {
      return reply.status(400).send({ error: 'Valores de fechamento invalidos. Use apenas numeros >= 0.' });
    }
    await auditRequest(request, {
      action: 'CAIXA_FECHAR',
      entityType: 'CAIXA',
      status: 'FAILURE',
      details: { error: (error as Error).message },
    });
    server.log.error({ error }, 'Erro ao fechar caixa');
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// GET /caixa/historico - Histórico de fechamentos
server.get('/caixa/historico', { preHandler: [authenticateToken, requireCashier] }, async (request, reply) => {
  const query = request.query as {
    startDate?: string;
    endDate?: string;
    limit?: string;
    all?: string;
    clima?: string;
  };
  
  try {
    const startDate = query.startDate ? new Date(query.startDate) : undefined;
    const endDate = query.endDate ? new Date(query.endDate) : undefined;
    const limit = query.limit ? parseInt(query.limit) : 50;
    const clima = String(query.clima || '').trim().toUpperCase();
    if (clima && !['SOL', 'CHUVA', 'NUBLADO'].includes(clima)) {
      return reply.status(400).send({ error: 'Parametro clima invalido. Use SOL, CHUVA ou NUBLADO.' });
    }
    
    // Se o usuário for ADMIN e passar ?all=true, lista todos os fechamentos
    const userId = request.user!.role === 'ADMIN' && query.all === 'true' 
      ? undefined 
      : request.user!.userId;
    
    const result = await FechamentoCaixaService.listarFechamentos(
      userId,
      startDate,
      endDate,
      limit,
      (clima || undefined) as 'SOL' | 'CHUVA' | 'NUBLADO' | undefined
    );
    return reply.status(200).send(result);
  } catch (error) {
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// GET /caixa/fechamento/:id - Detalhes de um fechamento específico
server.get('/caixa/fechamento/:id', { preHandler: [authenticateToken, requireCashier] }, async (request, reply) => {
  const { id } = request.params as { id: string };
  
  try {
    const result = await FechamentoCaixaService.getFechamento(id);
    
    // Verificar se o usuário tem permissão (apenas ADMIN ou dono do fechamento)
    if (request.user!.role !== 'ADMIN' && result.fechamento.userId !== request.user!.userId) {
      return reply.status(403).send({ error: 'Acesso negado' });
    }
    
    return reply.status(200).send(result);
  } catch (error) {
    return reply.status(404).send({ error: (error as Error).message });
  }
});


// ==================== ROTAS DE REIMPRESSÃO ====================

// GET /orders/recent - Lista pedidos recentes para reimpressão
server.get('/orders/recent', { preHandler: [authenticateToken, requireCashier] }, async (request, reply) => {
  const query = request.query as {
    limit?: string;
    all?: string;
    date?: string;
    startDate?: string;
    endDate?: string;
    includeOnline?: string;
  };
  
  try {
    const rawLimit = query.limit ? parseInt(query.limit) : 20;
    const limit = Number.isFinite(rawLimit) ? Math.max(1, Math.min(rawLimit, 5000)) : 20;
    const todayRange = getLocalDayUtcRange(new Date());
    let startUtc = todayRange.startUtc;
    let endUtcExclusive = todayRange.endUtcExclusive;

    if (query.date && /^\d{4}-\d{2}-\d{2}$/.test(query.date)) {
      const range = getUtcRangeForLocalDateKey(query.date, CHECKIN_TIMEZONE);
      startUtc = range.startUtc;
      endUtcExclusive = range.endUtcExclusive;
    } else if (query.startDate || query.endDate) {
      if (query.startDate && /^\d{4}-\d{2}-\d{2}$/.test(query.startDate)) {
        startUtc = getUtcRangeForLocalDateKey(query.startDate, CHECKIN_TIMEZONE).startUtc;
      }
      if (query.endDate && /^\d{4}-\d{2}-\d{2}$/.test(query.endDate)) {
        endUtcExclusive = getUtcRangeForLocalDateKey(query.endDate, CHECKIN_TIMEZONE).endUtcExclusive;
      }
    }
    
    // Se o usuário for ADMIN e passar ?all=true, lista todos os pedidos
    const includeOnline = query.includeOnline === 'true';

    const reconcilePendingOnlinePixInRange = async () => {
      try {
        const pendingOrders = await prisma.order.findMany({
          where: {
            status: 'PENDING',
            createdAt: { gte: startUtc, lt: endUtcExclusive },
            Transaction: {
              some: {
                paymentMethod: 'PIX',
              },
            },
          },
          include: {
            Transaction: true,
          },
          take: 200,
          orderBy: { createdAt: 'desc' },
        });

        for (const pendingOrder of pendingOrders) {
          const pixTransactions = (pendingOrder.Transaction || []).filter(
            (tx) => String(tx.paymentMethod || '').toUpperCase() === 'PIX'
          );
          if (!pixTransactions.length) continue;

          const hasApprovedTx = pixTransactions.some(
            (tx) => String(tx.status || '').toUpperCase() === 'APPROVED'
          );

          let shouldPromoteToPaid = hasApprovedTx;
          if (!shouldPromoteToPaid) {
            const refs = pixTransactions
              .flatMap((tx) => {
                const fiscal =
                  tx?.fiscalData && typeof tx.fiscalData === 'object' && !Array.isArray(tx.fiscalData)
                    ? (tx.fiscalData as Record<string, unknown>)
                    : {};
                const candidates = [
                  String(fiscal.paymentTransactionId || '').trim(),
                  String(fiscal.transactionId || '').trim(),
                  String(fiscal.providerTransactionId || '').trim(),
                  String(tx.id || '').trim(),
                ];
                return candidates.filter(Boolean);
              })
              .filter((value, index, arr) => arr.indexOf(value) === index);

            for (const ref of refs) {
              try {
                const orchestrated = await paymentService.getOrchestratedPayment(ref);
                const lifecycle = String(orchestrated?.lifecycleState || '').toUpperCase();
                const providerStatus = String(orchestrated?.providerStatus || '').toUpperCase();
                if (lifecycle === 'CAPTURED' || providerStatus === 'APPROVED') {
                  shouldPromoteToPaid = true;
                  break;
                }

                const queried = await paymentService.queryPayment(ref);
                const queriedStatus = String(queried?.status || '').toUpperCase();
                if (queriedStatus === 'APPROVED') {
                  shouldPromoteToPaid = true;
                  break;
                }
              } catch {
                // Mantém pendente quando não houver evidência de captura.
              }
            }
          }

          if (!shouldPromoteToPaid) continue;

          await prisma.$transaction(async (txDb) => {
            const locked = await txDb.order.findUnique({
              where: { id: pendingOrder.id },
              include: { Transaction: true },
            });
            if (!locked) return;
            if (String(locked.status || '').toUpperCase() !== 'PENDING') return;

            await txDb.order.update({
              where: { id: locked.id },
              data: { status: 'PAID' },
            });

            for (const txItem of locked.Transaction) {
              if (String(txItem.paymentMethod || '').toUpperCase() !== 'PIX') continue;
              const fiscal =
                txItem?.fiscalData && typeof txItem.fiscalData === 'object' && !Array.isArray(txItem.fiscalData)
                  ? (txItem.fiscalData as Record<string, unknown>)
                  : {};
              await txDb.transaction.update({
                where: { id: txItem.id },
                data: {
                  status: 'APPROVED',
                  fiscalData: {
                    ...fiscal,
                    paymentStatus: 'APPROVED',
                    approvedAt: String(fiscal.approvedAt || new Date().toISOString()),
                  } as any,
                },
              });
            }
          });
        }
      } catch (error) {
        request.log.warn(
          { error: (error as Error).message },
          '[orders/recent] falha ao reconciliar pendentes PIX online'
        );
      }
    };

    if (includeOnline || (request.user!.role === 'ADMIN' && query.all === 'true')) {
      await reconcilePendingOnlinePixInRange();
    }

    const result =
      request.user!.role === 'ADMIN' && query.all === 'true'
        ? await ReprintService.getAllRecentOrders(limit, startUtc, endUtcExclusive)
        : includeOnline
          ? await (async () => {
              // Busca mais amplo e filtra: operador atual OU venda online.
              // Isso evita depender de um usuário fixo (ex.: ecommerce@aquaticket.com).
              const broadFetchLimit = Math.max(limit * 20, 2000);
              const broad = await ReprintService.getAllRecentOrders(broadFetchLimit, startUtc, endUtcExclusive);
              const filtered = broad.filter((order: any) => {
                const isOwner = String(order?.userId || '') === String(request.user!.userId || '');
                const txs = Array.isArray(order?.Transaction) ? order.Transaction : [];
                const isOnlineByTx = txs.some((tx: any) => {
                  const fiscal =
                    tx?.fiscalData && typeof tx.fiscalData === 'object' && !Array.isArray(tx.fiscalData)
                      ? (tx.fiscalData as Record<string, unknown>)
                      : {};
                  const source = String(fiscal.source || '').trim().toLowerCase();
                  const channel = String(fiscal.channel || '').trim().toLowerCase();
                  return source === 'external_api' || source === 'site_publico' || channel === 'site_publico' || channel === 'ecommerce';
                });
                return isOwner || isOnlineByTx;
              });
              return filtered.slice(0, limit);
            })()
          : await ReprintService.getRecentOrders(request.user!.userId, limit, startUtc, endUtcExclusive);

    const normalized = result.map((order: any) => {
      const txs = Array.isArray(order.Transaction) ? order.Transaction : [];
      const onlineByTx = txs.some((tx: any) => tx?.fiscalData?.source === 'external_api');
      const onlineByUser = order?.User?.email === 'ecommerce@aquaticket.com';

      return {
        ...order,
        saleSource: onlineByTx || onlineByUser ? 'ONLINE' : 'PHYSICAL',
      };
    });

    return reply.status(200).send(normalized);
  } catch (error) {
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// GET /orders/ecommerce/visit-date/search - Busca pedidos e-commerce por id/email para remarcacao
server.get('/orders/ecommerce/visit-date/search', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const query = request.query as { q?: string; limit?: string };
  const q = String(query.q || '').trim();
  const rawLimit = Number.parseInt(String(query.limit || '30'), 10);
  const limit = Number.isFinite(rawLimit) ? Math.max(1, Math.min(rawLimit, 100)) : 30;

  try {
    const whereClause = q
      ? {
          OR: [
            { id: { contains: q, mode: 'insensitive' as const } },
            {
              Transaction: {
                some: {
                  fiscalData: {
                    path: ['customerEmail'],
                    string_contains: q,
                  },
                },
              },
            },
          ],
        }
      : {};

    const rows = await prisma.order.findMany({
      where: {
        ...whereClause,
        Transaction: {
          some: {
            OR: [
              { fiscalData: { path: ['channel'], equals: 'site_publico' } },
              { fiscalData: { path: ['source'], equals: 'external_api' } },
            ],
          },
        },
      },
      include: {
        OrderItem: {
          include: {
            Ticket: { select: { id: true, name: true } },
            TicketInstance: { select: { id: true, status: true, usedCount: true, maxUses: true } },
          },
        },
        Transaction: {
          select: {
            id: true,
            paymentMethod: true,
            status: true,
            fiscalData: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });

    const payload = rows.map((order) => {
      const visitDate =
        order.Transaction.map((tx) => extractVisitDateKeyFromFiscalData(tx.fiscalData)).find(Boolean) || null;
      const customerEmail = order.Transaction
        .map((tx) => {
          const fiscal =
            tx.fiscalData && typeof tx.fiscalData === 'object' && !Array.isArray(tx.fiscalData)
              ? (tx.fiscalData as Record<string, unknown>)
              : {};
          return String(fiscal.customerEmail || '').trim();
        })
        .find(Boolean);

      return {
        id: order.id,
        createdAt: order.createdAt,
        status: order.status,
        total: order.total,
        visitDate,
        customerEmail: customerEmail || null,
        items: order.OrderItem.map((item) => ({
          id: item.id,
          ticketName: item.Ticket?.name || 'Ingresso',
          quantity: item.quantity,
          used: item.TicketInstance.reduce((sum, inst) => sum + Number(inst.usedCount || 0), 0),
        })),
      };
    });

    return reply.status(200).send(payload);
  } catch (error) {
    request.log.error({ error }, 'Erro ao buscar pedidos e-commerce para remarcacao');
    return reply.status(500).send({ error: 'Falha ao buscar pedidos e-commerce.' });
  }
});

// PATCH /orders/:id/ecommerce/visit-date - Remarca data de visita para pedido e-commerce
server.patch('/orders/:id/ecommerce/visit-date', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const { id } = request.params as { id: string };
  const body = request.body as { visitDate?: string; reason?: string };
  const visitDate = parseVisitDateKey(body.visitDate);
  const reason = String(body.reason || '').trim();

  if (!visitDate) {
    return reply.status(400).send({ error: 'Data de visita invalida. Use YYYY-MM-DD.' });
  }
  if (!reason) {
    return reply.status(400).send({ error: 'Motivo da remarcacao e obrigatorio.' });
  }

  try {
    await EcommerceService.assertVisitDateOrThrow(visitDate);

    const order = await prisma.order.findUnique({
      where: { id },
      include: {
        Transaction: true,
      },
    });
    if (!order) return reply.status(404).send({ error: 'Pedido nao encontrado.' });

    const ecommerceTx = (order.Transaction || []).filter((tx) => {
      const fiscal =
        tx.fiscalData && typeof tx.fiscalData === 'object' && !Array.isArray(tx.fiscalData)
          ? (tx.fiscalData as Record<string, unknown>)
          : {};
      const source = String(fiscal.source || '').trim().toLowerCase();
      const channel = String(fiscal.channel || '').trim().toLowerCase();
      return source === 'external_api' || channel === 'site_publico' || channel === 'ecommerce';
    });
    if (!ecommerceTx.length) {
      return reply.status(400).send({ error: 'Pedido nao pertence ao e-commerce.' });
    }

    const hasUsedTicket = await prisma.ticketInstance.findFirst({
      where: {
        OrderItem: { orderId: id },
        usedCount: { gt: 0 },
      },
      select: { id: true },
    });
    if (hasUsedTicket) {
      return reply.status(409).send({ error: 'Nao e permitido remarcar pedido com ingresso ja utilizado.' });
    }

    for (const tx of ecommerceTx) {
      const fiscal =
        tx.fiscalData && typeof tx.fiscalData === 'object' && !Array.isArray(tx.fiscalData)
          ? (tx.fiscalData as Record<string, unknown>)
          : {};
      const metadata =
        fiscal.metadata && typeof fiscal.metadata === 'object' && !Array.isArray(fiscal.metadata)
          ? (fiscal.metadata as Record<string, unknown>)
          : {};

      await prisma.transaction.update({
        where: { id: tx.id },
        data: {
          fiscalData: {
            ...fiscal,
            metadata: {
              ...metadata,
              visitDate,
              visitDateUpdatedAt: new Date().toISOString(),
              visitDateUpdatedBy: request.user!.userId,
              visitDateUpdateReason: reason,
            },
          } as any,
        },
      });
    }

    await auditRequest(request, {
      action: 'ECOMMERCE_VISIT_DATE_UPDATE',
      entityType: 'ORDER',
      entityId: id,
      details: { visitDate, reason },
    });

    return reply.status(200).send({
      success: true,
      message: 'Data de visita atualizada com sucesso.',
      orderId: id,
      visitDate,
    });
  } catch (error) {
    await auditRequest(request, {
      action: 'ECOMMERCE_VISIT_DATE_UPDATE',
      entityType: 'ORDER',
      entityId: id,
      status: 'FAILURE',
      details: {
        visitDate,
        reason,
        error: (error as Error).message,
      },
    });
    return reply.status(400).send({ error: (error as Error).message || 'Falha ao atualizar data de visita.' });
  }
});

// GET /orders/:id/reprint - Buscar dados para reimpressão
server.get('/orders/:id/reprint', { preHandler: [authenticateToken, requireCashier] }, async (request, reply) => {
  const { id } = request.params as { id: string };
  
  try {
    const canReprint = await hasOperationalPermission(
      request.user!.userId,
      request.user!.role as 'ADMIN' | 'CASHIER' | 'GATE',
      'pdv.reprint'
    );
    if (!canReprint) {
      return reply.status(403).send({ error: 'Perfil sem permissao para reimpressao.' });
    }

    const order = await ReprintService.getOrderForReprint(id);
    
    // Verificar se o usuário tem permissão (apenas ADMIN ou dono do pedido)
    
    return reply.status(200).send(order);
  } catch (error) {
    return reply.status(400).send({ error: (error as Error).message });
  }
});

// POST /orders/:id/reprint - Registrar reimpressão
server.post('/orders/:id/reprint', { preHandler: [authenticateToken, requireCashier] }, async (request, reply) => {
  const canReprint = await hasOperationalPermission(
    request.user!.userId,
    request.user!.role as 'ADMIN' | 'CASHIER' | 'GATE',
    'pdv.reprint'
  );
  if (!canReprint) {
    return reply.status(403).send({ error: 'Perfil sem permissao para reimpressao.' });
  }

  const { id } = request.params as { id: string };
  const { reason } = request.body as { reason?: string };
  
  try {
    const order = await ReprintService.getOrderForReprint(id);
    
    // Verificar permissão
    
    const log = await ReprintService.logReprint(id, request.user!.userId, reason);
    await auditRequest(request, {
      action: 'PDV_ORDER_REPRINT',
      entityType: 'ORDER',
      entityId: id,
      details: { reason: reason || null },
    });

    server.log.info({ orderId: id, userId: request.user!.userId, reason }, 'Reimpressão registrada');
    
    return reply.status(200).send({
      message: 'Reimpressão registrada com sucesso',
      order,
      log,
    });
  } catch (error) {
    await auditRequest(request, {
      action: 'PDV_ORDER_REPRINT',
      entityType: 'ORDER',
      entityId: id,
      status: 'FAILURE',
      details: { reason: reason || null, error: (error as Error).message },
    });
    return reply.status(400).send({ error: (error as Error).message });
  }
});

// POST /orders/:id/cancel-items - Cancelamento parcial de itens do pedido
server.post('/orders/:id/cancel-items', { preHandler: [authenticateToken, requireCashier] }, async (request, reply) => {
  const canCancelOrder = await hasOperationalPermission(
    request.user!.userId,
    request.user!.role as 'ADMIN' | 'CASHIER' | 'GATE',
    'pdv.cancel.order'
  );
  if (!canCancelOrder) {
    return reply.status(403).send({ error: 'Perfil sem permissao para cancelar venda.' });
  }

  const { id } = request.params as { id: string };
  const effectivePermissions = await UserAccessPolicyService.getEffectivePermissions(
    request.user!.userId,
    request.user!.role as 'ADMIN' | 'CASHIER' | 'GATE'
  );
  const body = request.body as {
    reason?: string;
    adminPassword?: string;
    items?: Array<{ orderItemId: string; quantity: number | string }>;
    refundStrategy?: 'PROPORTIONAL' | 'PIX_FIRST' | 'CASH_FIRST' | 'PIX_ONLY' | 'CASH_ONLY';
  };

  const reason = body?.reason?.trim() || '';
  const adminPassword = body?.adminPassword?.trim() || '';
  const items = Array.isArray(body?.items)
    ? body.items.map((item) => ({
        orderItemId: item.orderItemId,
        quantity: Number(item.quantity),
      }))
    : [];
  const refundStrategyRaw = String(body?.refundStrategy || 'PROPORTIONAL').trim().toUpperCase();
  const refundStrategy: 'PROPORTIONAL' | 'PIX_FIRST' | 'CASH_FIRST' | 'PIX_ONLY' | 'CASH_ONLY' =
    refundStrategyRaw === 'PIX_FIRST' ||
    refundStrategyRaw === 'CASH_FIRST' ||
    refundStrategyRaw === 'PIX_ONLY' ||
    refundStrategyRaw === 'CASH_ONLY'
      ? (refundStrategyRaw as 'PIX_FIRST' | 'CASH_FIRST' | 'PIX_ONLY' | 'CASH_ONLY')
      : 'PROPORTIONAL';

  if (!reason) {
    return reply.status(400).send({ error: 'Motivo do cancelamento parcial e obrigatorio' });
  }
  const requireManagerPassword = true;
  if (requireManagerPassword && !adminPassword) {
    return reply.status(400).send({ error: 'Senha gerencial obrigatoria para cancelamento parcial' });
  }
  if (!items.length) {
    return reply.status(400).send({ error: 'Selecione ao menos um item para cancelamento parcial' });
  }

  try {
    let admin: { id: string } | null = null;
    if (requireManagerPassword) {
      admin = await AuthService.verifyActiveAdminPassword(adminPassword);
      if (!admin) {
        return reply.status(422).send({ error: 'Senha gerencial invalida' });
      }
    }

    const result = await OrderCancellationService.cancelOrderItems({
      orderId: id,
      userId: request.user!.userId,
      reason: admin ? `${reason} | aprovado_por_admin:${admin.id}` : reason,
      items,
    });

    const txList = Array.isArray(result.order?.Transaction) ? result.order.Transaction : [];
    let remainingRefund = Number(result.refundAmount || 0);
    type TxAlloc = {
      txId: string;
      paymentMethod: string;
      paymentTransactionId: string | null;
      available: number;
      allocate: number;
      alreadyRefunded: number;
    };
    const allocBase: TxAlloc[] = txList
      .map((tx) => {
        const fiscalData =
          tx.fiscalData && typeof tx.fiscalData === 'object' && !Array.isArray(tx.fiscalData)
            ? (tx.fiscalData as Record<string, unknown>)
            : {};
        const alreadyRefunded = Number(fiscalData.partialFinancialRefunded || 0);
        const available = Number(Math.max(0, Number(tx.amount || 0) - alreadyRefunded).toFixed(2));
        const paymentTransactionId = extractPaymentTransactionId(tx.fiscalData);
        return {
          txId: tx.id,
          paymentMethod: String(tx.paymentMethod || '').toUpperCase(),
          paymentTransactionId,
          available,
          allocate: 0,
          alreadyRefunded,
        };
      })
      .filter((entry) => entry.available > 0);

    const sortByStrategy = (entries: TxAlloc[]): TxAlloc[] => {
      if (refundStrategy === 'PIX_FIRST') {
        return [...entries].sort((a, b) => {
          const pa = a.paymentMethod === 'PIX' ? 0 : a.paymentMethod === 'DINHEIRO' ? 2 : 1;
          const pb = b.paymentMethod === 'PIX' ? 0 : b.paymentMethod === 'DINHEIRO' ? 2 : 1;
          return pa - pb;
        });
      }
      if (refundStrategy === 'CASH_FIRST') {
        return [...entries].sort((a, b) => {
          const pa = a.paymentMethod === 'DINHEIRO' ? 0 : a.paymentMethod === 'PIX' ? 1 : 2;
          const pb = b.paymentMethod === 'DINHEIRO' ? 0 : b.paymentMethod === 'PIX' ? 1 : 2;
          return pa - pb;
        });
      }
      return entries;
    };

    const filterByExclusiveStrategy = (entries: TxAlloc[]): TxAlloc[] => {
      if (refundStrategy === 'PIX_ONLY') {
        return entries.filter((entry) => entry.paymentMethod === 'PIX');
      }
      if (refundStrategy === 'CASH_ONLY') {
        return entries.filter((entry) => entry.paymentMethod === 'DINHEIRO' || entry.paymentMethod === 'CASH');
      }
      return entries;
    };

    if (refundStrategy === 'PROPORTIONAL') {
      const totalAvailable = allocBase.reduce((sum, e) => sum + e.available, 0);
      if (totalAvailable > 0 && remainingRefund > 0) {
        let allocated = 0;
        for (let i = 0; i < allocBase.length; i++) {
          const entry = allocBase[i];
          if (i === allocBase.length - 1) {
            entry.allocate = Number(Math.max(0, Math.min(entry.available, remainingRefund - allocated)).toFixed(2));
          } else {
            const share = (remainingRefund * entry.available) / totalAvailable;
            entry.allocate = Number(Math.max(0, Math.min(entry.available, share)).toFixed(2));
          }
          allocated = Number((allocated + entry.allocate).toFixed(2));
        }
      }
    } else {
      for (const entry of sortByStrategy(filterByExclusiveStrategy(allocBase))) {
        if (remainingRefund <= 0) break;
        entry.allocate = Number(Math.min(entry.available, remainingRefund).toFixed(2));
        remainingRefund = Number((remainingRefund - entry.allocate).toFixed(2));
      }
    }

    const allocatedTotal = Number(
      allocBase.reduce((sum, entry) => sum + Number(entry.allocate || 0), 0).toFixed(2)
    );
    const expectedTotal = Number(Number(result.refundAmount || 0).toFixed(2));
    if (allocatedTotal + 0.0001 < expectedTotal) {
      const missing = Number((expectedTotal - allocatedTotal).toFixed(2));
      if (refundStrategy === 'PIX_ONLY') {
        return reply.status(409).send({
          error: `Saldo PIX insuficiente para estorno exclusivo. Falta R$ ${missing.toFixed(2)}.`,
        });
      }
      if (refundStrategy === 'CASH_ONLY') {
        return reply.status(409).send({
          error: `Saldo em dinheiro insuficiente para estorno exclusivo. Falta R$ ${missing.toFixed(2)}.`,
        });
      }
      return reply.status(409).send({
        error: `Nao foi possivel alocar o valor total do estorno parcial. Falta R$ ${missing.toFixed(2)}.`,
      });
    }

    const financialSync: Array<{
      transactionId: string;
      paymentMethod: string;
      paymentTransactionId: string | null;
      requestedAmount: number;
      status: 'CANCELED' | 'REFUND_PENDING';
      message: string;
    }> = [];

    for (const entry of allocBase.filter((e) => e.allocate > 0)) {
      const tx = txList.find((item) => item.id === entry.txId);
      const txFiscalData =
        tx?.fiscalData && typeof tx.fiscalData === 'object' && !Array.isArray(tx.fiscalData)
          ? (tx.fiscalData as Record<string, unknown>)
          : {};
      const isEcommercePix = isEcommercePixFiscalData(entry.paymentMethod, txFiscalData);
      const isEcommerceCard = isEcommerceCardFiscalData(entry.paymentMethod, txFiscalData);
      const isCash = entry.paymentMethod === 'DINHEIRO' || entry.paymentMethod === 'CASH';
      const isTef =
        entry.paymentMethod === 'CREDITO' ||
        entry.paymentMethod === 'CREDIT' ||
        entry.paymentMethod === 'DEBITO' ||
        entry.paymentMethod === 'DEBIT';
      let status: 'CANCELED' | 'REFUND_PENDING' = 'CANCELED';
      let message = 'Estorno parcial aplicado.';

      try {
        if (isCash) {
          message = `Parcela em dinheiro estornada internamente (R$ ${entry.allocate.toFixed(2)}).`;
        } else if (!entry.paymentTransactionId) {
          status = 'REFUND_PENDING';
          message = 'Sem referencia financeira para estorno desta parcela.';
        } else {
          const cancelResponse = isTef && entry.paymentTransactionId.startsWith('tef_')
            ? await paymentService.administrativeCancel(entry.paymentTransactionId, adminPassword.trim())
            : isEcommerceCard
              ? await cancelEcommerceCardViaPagBank({
                  paymentTransactionId: entry.paymentTransactionId,
                  fiscalData: txFiscalData,
                  amount: entry.allocate,
                })
              : await paymentService.cancelPayment({
                  transactionId: entry.paymentTransactionId,
                  orderId: id,
                  reason: `Estorno parcial | aprovado_por_admin:${admin?.id || request.user!.userId}`,
                  amount: entry.allocate,
                  metadata: {
                    source: String(txFiscalData.source || ''),
                    channel: isEcommercePix ? 'site_publico' : 'pdv',
                  },
                });
          status = cancelResponse.success ? 'CANCELED' : 'REFUND_PENDING';
          message = String(cancelResponse.message || '').trim() || message;
        }
      } catch (error) {
        status = 'REFUND_PENDING';
        message = `Falha ao estornar parcela: ${(error as Error).message}`;
      }

      if (tx) {
        const fiscalData =
          tx.fiscalData && typeof tx.fiscalData === 'object' && !Array.isArray(tx.fiscalData)
            ? (tx.fiscalData as Record<string, unknown>)
            : {};
        const history = Array.isArray(fiscalData.partialFinancialHistory)
          ? [...(fiscalData.partialFinancialHistory as unknown[])]
          : [];
        history.push({
          at: new Date().toISOString(),
          amount: entry.allocate,
          strategy: refundStrategy,
          status,
          paymentMethod: entry.paymentMethod,
          message,
          approvedBy: admin?.id || request.user!.userId,
        });
        const partialFinancialRefunded =
          status === 'CANCELED'
            ? Number((entry.alreadyRefunded + entry.allocate).toFixed(2))
            : Number(entry.alreadyRefunded.toFixed(2));
        await prisma.transaction.update({
          where: { id: tx.id },
          data: {
            status: partialFinancialRefunded + 0.0001 >= Number(tx.amount || 0) ? status : tx.status,
            fiscalData: {
              ...fiscalData,
              partialFinancialRefunded,
              partialFinancialHistory: history,
              refundStatus: status,
              refundAt: new Date().toISOString(),
              refundMessage: message,
            } as any,
          },
        });
      }

      financialSync.push({
        transactionId: entry.txId,
        paymentMethod: entry.paymentMethod,
        paymentTransactionId: entry.paymentTransactionId,
        requestedAmount: entry.allocate,
        status,
        message,
      });
    }

    await auditRequest(request, {
      action: 'PDV_ORDER_CANCEL_PARTIAL',
      entityType: 'ORDER',
      entityId: id,
      details: {
        reason,
        approvedByAdminId: admin?.id || null,
        refundAmount: result.refundAmount,
        items: result.affectedItems,
        refundStrategy,
        financialSync,
      },
    });

    return reply.status(200).send({
      message: 'Cancelamento parcial aplicado com sucesso',
      refundStrategy,
      financialSync,
      ...result,
    });
  } catch (error) {
    await auditRequest(request, {
      action: 'PDV_ORDER_CANCEL_PARTIAL',
      entityType: 'ORDER',
      entityId: id,
      status: 'FAILURE',
      details: {
        reason: reason || null,
        items,
        error: (error as Error).message,
      },
    });
    return reply.status(400).send({ error: (error as Error).message });
  }
});


// ==================== ROTAS DE RELATÓRIOS ====================

// GET /relatorios/vendas - Relatório de vendas por período
server.get('/relatorios/vendas', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const query = request.query as { startDate: string; endDate: string; agruparPor?: 'dia' | 'semana' | 'mes'; format?: 'json' | 'csv' | 'xlsx' };
  
  try {
    const startDate = parseDateOnlyLocal(query.startDate);
    startDate.setHours(0, 0, 0, 0);
    
    const endDate = parseDateOnlyLocal(query.endDate);
    endDate.setHours(23, 59, 59, 999);
    
    const agruparPor = query.agruparPor || 'dia';
    
    server.log.info({ startDate, endDate, agruparPor }, 'Gerando relatório de vendas');
    
    const data = await ReportsService.getRelatorioVendas(startDate, endDate, agruparPor);
    
    server.log.info({ resultCount: data.length }, 'Relatório gerado');
    
    if (query.format === 'csv') {
      const csv = await ExportService.exportVendasCSV(data);
      reply.header('Content-Type', 'text/csv; charset=utf-8');
      reply.header('Content-Disposition', `attachment; filename=vendas_${query.startDate}_${query.endDate}.csv`);
      return reply.send(csv);
    }
    if (query.format === 'xlsx') {
      const xlsx = await toXlsxBufferFromRows(data, 'Vendas');
      reply.header('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      reply.header('Content-Disposition', `attachment; filename=vendas_${query.startDate}_${query.endDate}.xlsx`);
      return reply.send(xlsx);
    }
    
    return reply.status(200).send(data);
  } catch (error) {
    server.log.error({ error }, 'Erro ao gerar relatório de vendas');
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// GET /relatorios/visitantes-hora - Relatório de visitantes por hora
server.get('/relatorios/visitantes-hora', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const query = request.query as { startDate: string; endDate: string; format?: 'json' | 'csv' | 'xlsx' };
  
  try {
    const startDateKey = String(query.startDate || '').trim();
    const endDateKey = String(query.endDate || '').trim();
    if (!startDateKey || !endDateKey) {
      return reply.status(400).send({ error: 'startDate e endDate são obrigatórios (YYYY-MM-DD).' });
    }

    const startRange = getUtcRangeForLocalDateKey(startDateKey, CHECKIN_TIMEZONE);
    const endRange = getUtcRangeForLocalDateKey(endDateKey, CHECKIN_TIMEZONE);
    const startDate = startRange.startUtc;
    const endDate = new Date(endRange.endUtcExclusive.getTime() - 1);
    
    const data = await ReportsService.getRelatorioVisitantesPorHora(startDate, endDate);
    
    if (query.format === 'csv') {
      const csv = await ExportService.exportVisitantesPorHoraCSV(data);
      reply.header('Content-Type', 'text/csv; charset=utf-8');
      reply.header('Content-Disposition', `attachment; filename=visitantes_hora_${query.startDate}_${query.endDate}.csv`);
      return reply.send(csv);
    }
    if (query.format === 'xlsx') {
      const xlsx = await toXlsxBufferFromRows(data, 'Visitantes');
      reply.header('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      reply.header('Content-Disposition', `attachment; filename=visitantes_hora_${query.startDate}_${query.endDate}.xlsx`);
      return reply.send(xlsx);
    }
    
    return reply.status(200).send(data);
  } catch (error) {
    server.log.error({ error }, 'Erro ao gerar relatório de visitantes');
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// GET /relatorios/tributario - Relatório tributário
server.get('/relatorios/tributario', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const query = request.query as { startDate: string; endDate: string; format?: 'json' | 'csv' | 'xlsx' };
  
  try {
    const startDate = parseDateOnlyLocal(query.startDate);
    startDate.setHours(0, 0, 0, 0);
    
    const endDate = parseDateOnlyLocal(query.endDate);
    endDate.setHours(23, 59, 59, 999);
    
    const data = await ReportsService.getRelatorioTributario(startDate, endDate);
    
    if (query.format === 'csv') {
      const csv = await ExportService.exportTributarioCSV(data);
      reply.header('Content-Type', 'text/csv; charset=utf-8');
      reply.header('Content-Disposition', `attachment; filename=tributario_${query.startDate}_${query.endDate}.csv`);
      return reply.send(csv);
    }
    if (query.format === 'xlsx') {
      const linhas = [
        {
          periodo: data.periodo,
          totalBruto: data.totalBruto,
          totalCancelamentos: data.totalCancelamentos,
          totalLiquido: data.totalLiquido,
          quantidadeNFEmitidas: data.quantidadeNFEmitidas,
          quantidadeNFCanceladas: data.quantidadeNFCanceladas,
          quantidadeCortesias: data.quantidadeCortesias,
          valorCortesias: data.valorCortesias,
          baseCalculoICMS: data.baseCalculoICMS,
        },
        ...(Array.isArray(data.porTipoIngresso) ? data.porTipoIngresso.map((item: any) => ({
          tipoIngresso: item.tipo,
          tipoQuantidade: item.quantidade,
          tipoValor: item.valor,
        })) : []),
      ];
      const xlsx = await toXlsxBufferFromRows(linhas, 'Tributario');
      reply.header('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      reply.header('Content-Disposition', `attachment; filename=tributario_${query.startDate}_${query.endDate}.xlsx`);
      return reply.send(xlsx);
    }
    
    return reply.status(200).send(data);
  } catch (error) {
    server.log.error({ error }, 'Erro ao gerar relatório tributário');
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// GET /relatorios/vendas-operador - Relatório de vendas por operador
server.get('/relatorios/vendas-operador', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const query = request.query as { startDate: string; endDate: string; format?: 'json' | 'csv' | 'xlsx' };
  
  try {
    const startDate = parseDateOnlyLocal(query.startDate);
    startDate.setHours(0, 0, 0, 0);
    
    const endDate = parseDateOnlyLocal(query.endDate);
    endDate.setHours(23, 59, 59, 999);
    
    const data = await ReportsService.getRelatorioVendasPorOperador(startDate, endDate);
    
    if (query.format === 'csv') {
      const csv = await ExportService.exportVendasPorOperadorCSV(data);
      reply.header('Content-Type', 'text/csv; charset=utf-8');
      reply.header('Content-Disposition', `attachment; filename=vendas_operador_${query.startDate}_${query.endDate}.csv`);
      return reply.send(csv);
    }
    if (query.format === 'xlsx') {
      const xlsx = await toXlsxBufferFromRows(data, 'Operadores');
      reply.header('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      reply.header('Content-Disposition', `attachment; filename=vendas_operador_${query.startDate}_${query.endDate}.xlsx`);
      return reply.send(xlsx);
    }
    
    return reply.status(200).send(data);
  } catch (error) {
    server.log.error({ error }, 'Erro ao gerar relatório de vendas por operador');
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// GET /relatorios/catalogo - Catalogo de relatorios equivalentes ao sistema legado
server.get('/relatorios/catalogo', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const query = request.query as {
    report: string;
    startDate: string;
    endDate: string;
    format?: 'json' | 'csv' | 'xlsx' | 'pdf';
  };

  try {
    if (!query.report?.trim()) {
      return reply.status(400).send({ error: 'Parametro "report" e obrigatorio' });
    }

    const startDate = parseDateOnlyLocal(query.startDate);
    startDate.setHours(0, 0, 0, 0);

    const endDate = parseDateOnlyLocal(query.endDate);
    endDate.setHours(23, 59, 59, 999);

    const data = await ReportsService.getLegacyReport(query.report, startDate, endDate);

    if (query.format === 'csv') {
      const csv = toCsvFromRows(data);
      reply.header('Content-Type', 'text/csv; charset=utf-8');
      reply.header(
        'Content-Disposition',
        `attachment; filename=relatorio_${query.report}_${query.startDate}_${query.endDate}.csv`
      );
      return reply.send(csv);
    }
    if (query.format === 'xlsx') {
      const xlsx = await toXlsxBufferFromRows(data, 'Relatorio');
      reply.header('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      reply.header(
        'Content-Disposition',
        `attachment; filename=relatorio_${query.report}_${query.startDate}_${query.endDate}.xlsx`
      );
      return reply.send(xlsx);
    }

    if (query.format === 'pdf') {
      const titleMap: Record<string, string> = {
        'resumo-vendas': 'Resumo de Vendas',
        'receita-cupom-desconto': 'Receita por Cupom de Desconto',
        'padrao-de-carrinho': 'Padrão de Carrinho',
        'predicao-de-visitacao': 'Predição de Visitação',
        'horario-de-vendas': 'Horário de Vendas',
        'previsao-de-publico': 'Previsão de Público',
        'ranking-de-vendedores': 'Ranking de Vendedores',
        'ranking-de-parceiros': 'Ranking de Parceiros',
        'ingressos-emitidos-por-grupo-categoria': 'Ingressos Emitidos por Grupo e Categoria',
        'origem-do-visitante': 'Origem do Visitante',
        'vendas-por-ponto-venda-usuario': 'Vendas por Ponto de Venda e Usuário',
        'faturamento-por-meio-venda': 'Faturamento por Meio de Venda',
        'vendas-por-cupom-desconto': 'Vendas por Cupom de Desconto',
        'vendas-por-codigo-promocional': 'Vendas por Código Promocional',
        'detalhamento-de-receita-reconhecida': 'Detalhamento de Receita Reconhecida',
        'detalhamento-de-vendas': 'Detalhamento de Vendas',
        vendas: 'Vendas por Período',
        'visitantes-hora': 'Visitantes por Hora',
        tributario: 'Relatório Tributário',
        'vendas-operador': 'Vendas por Operador',
        'vendas-categoria': 'Vendas por Categoria',
        'operador-turno': 'Operador por Turno',
      };
      const filepath = await reportsAdvancedService.exportGenericReportPDF(
        titleMap[query.report] || `Relatório: ${query.report}`,
        data,
        { startDate, endDate }
      );
      const filename = path.basename(filepath);
      const fileStream = fs.createReadStream(filepath);
      reply.header('Content-Disposition', `attachment; filename="${filename}"`);
      reply.header('Content-Type', 'application/pdf');
      return reply.send(fileStream);
    }

    return reply.status(200).send(data);
  } catch (error) {
    server.log.error({ error, report: query.report }, 'Erro ao gerar relatorio de catalogo');
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// POST /relatorios/catalogo/pdf-custom - Exporta PDF com dados filtrados da tela e colunas selecionadas
server.post('/relatorios/catalogo/pdf-custom', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const body = request.body as {
    reportTitle?: string;
    startDate?: string;
    endDate?: string;
    data?: unknown;
    selectedColumns?: string[];
    template?: 'operational' | 'director';
  };

  try {
    if (!body?.data) {
      return reply.status(400).send({ error: 'Dados do relatório são obrigatórios' });
    }

    const startDate = body.startDate ? parseDateOnlyLocal(body.startDate) : undefined;
    if (startDate) startDate.setHours(0, 0, 0, 0);

    const endDate = body.endDate ? parseDateOnlyLocal(body.endDate) : undefined;
    if (endDate) endDate.setHours(23, 59, 59, 999);

    const filepath = await reportsAdvancedService.exportGenericReportPDF(
      body.reportTitle || 'Relatório',
      body.data,
      { startDate, endDate },
      {
        selectedColumns: Array.isArray(body.selectedColumns) ? body.selectedColumns : [],
        template: body.template === 'director' ? 'director' : 'operational',
      }
    );

    const filename = path.basename(filepath);
    const fileStream = fs.createReadStream(filepath);
    reply.header('Content-Disposition', `attachment; filename="${filename}"`);
    reply.header('Content-Type', 'application/pdf');
    return reply.send(fileStream);
  } catch (error) {
    server.log.error({ error }, 'Erro ao exportar PDF customizado de relatorios');
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// POST /relatorios/catalogo/xlsx-custom - Exporta XLSX com dados já filtrados da tela
server.post('/relatorios/catalogo/xlsx-custom', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const body = request.body as {
    reportTitle?: string;
    filename?: string;
    data?: unknown;
    sheets?: Array<{
      sheetName?: string;
      data?: unknown;
    }>;
  };

  try {
    const hasMultiSheets = Array.isArray(body?.sheets) && body.sheets.length > 0;
    if (!hasMultiSheets && body?.data === undefined) {
      return reply.status(400).send({ error: 'Dados do relatório são obrigatórios' });
    }

    let xlsx: Buffer;
    if (hasMultiSheets) {
      const sheets = (body.sheets || [])
        .filter((sheet) => sheet && sheet.data !== undefined)
        .map((sheet) => ({
          sheetName: (sheet.sheetName || 'Relatorio').slice(0, 31),
          data: sheet.data,
        }));
      if (!sheets.length) {
        return reply.status(400).send({ error: 'Nenhuma aba valida para exportacao' });
      }
      xlsx = await toXlsxBufferFromSheets(sheets);
    } else {
      const sheetName = (body.reportTitle || 'Relatorio').slice(0, 31);
      xlsx = await toXlsxBufferFromRows(body.data, sheetName || 'Relatorio');
    }

    const safeFilename = String(body?.filename || `relatorio_custom_${Date.now()}.xlsx`)
      .replace(/[^\w.-]+/g, '_')
      .replace(/_+/g, '_')
      .replace(/^_+|_+$/g, '');
    const finalFilename = safeFilename.toLowerCase().endsWith('.xlsx') ? safeFilename : `${safeFilename}.xlsx`;
    reply.header('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    reply.header('Content-Disposition', `attachment; filename="${finalFilename}"`);
    return reply.send(xlsx);
  } catch (error) {
    server.log.error({ error }, 'Erro ao exportar XLSX customizado de relatorios');
    return reply.status(500).send({ error: (error as Error).message });
  }
});


// ============================================================================
// ROTAS DE PAGAMENTO
// ============================================================================

// POST /payment/initiate - Iniciar pagamento (PIX ou TEF)
server.post('/payment/initiate', { preHandler: [authenticateToken, requireCashier] }, async (request, reply) => {
  const body = request.body as {
    orderId: string;
    amount: number;
    method: string;
    description?: string;
    idempotencyKey?: string;
  };

  const idempotencyKeyHeader = (request.headers['x-idempotency-key'] as string | undefined)?.trim();
  const idempotencyKeyBody = body.idempotencyKey?.trim();
  const idempotencyKey = idempotencyKeyHeader || idempotencyKeyBody;

  try {
    if (!body?.orderId || typeof body.orderId !== 'string') {
      return reply.status(400).send({ error: 'orderId invalido' });
    }
    if (!Number.isFinite(Number(body?.amount)) || Number(body.amount) <= 0) {
      return reply.status(400).send({ error: 'amount invalido' });
    }
    if (!body?.method || typeof body.method !== 'string') {
      return reply.status(400).send({ error: 'method invalido' });
    }

    const paymentMethod = body.method.toUpperCase() as PaymentMethod;

    if (!Object.values(PaymentMethod).includes(paymentMethod)) {
      return reply.status(400).send({ error: 'Metodo de pagamento invalido' });
    }

    // Dinheiro nao precisa de integracao
    if (paymentMethod === PaymentMethod.CASH) {
      return reply.status(200).send({
        transactionId: `cash_${Date.now()}`,
        status: PaymentStatus.APPROVED,
        lifecycleState: 'CAPTURED',
        message: 'Pagamento em dinheiro confirmado',
      });
    }

    const response = await paymentService.initiatePayment({
      orderId: body.orderId,
      amount: body.amount,
      method: paymentMethod,
      description: body.description,
      idempotencyKey,
    });

    let pinpadPixDisplay: {
      success: boolean;
      mode: 'QRCODE' | 'COPY_PASTE';
      message: string;
    } | null = null;

    if (paymentMethod === PaymentMethod.PIX && response.qrCode) {
      try {
        server.log.info({ orderId: body.orderId, amount: body.amount }, 'Tentando exibir PIX no pinpad');
        pinpadPixDisplay = await pinpadService.exibirPixQrCode(response.qrCode, body.amount);
        server.log.info({ pinpadPixDisplay }, 'Resultado exibicao PIX no pinpad');
      } catch (pinpadError) {
        server.log.warn({ pinpadError }, 'Falha ao exibir PIX no pinpad');
        pinpadPixDisplay = {
          success: false,
          mode: 'COPY_PASTE',
          message: 'Nao foi possivel exibir o PIX no pinpad',
        };
      }
    }

    return reply.status(200).send({
      ...response,
      pinpadPixDisplay,
    });
  } catch (error) {
    server.log.error({ error }, 'Erro ao iniciar pagamento');
    const message = (error as Error).message || 'Erro ao iniciar pagamento';
    if (/transa.c.a.o em andamento/i.test(message)) {
      return reply.status(409).send({ error: message });
    }
    return reply.status(500).send({ error: message });
  }
});

// GET /payment/status/:transactionId - Consultar status de pagamento
server.get('/payment/status/:transactionId', { preHandler: [authenticateToken, requireCashier] }, async (request, reply) => {
  const { transactionId } = request.params as { transactionId: string };

  try {
    const response = await paymentService.queryPayment(transactionId);
    return reply.status(200).send(response);
  } catch (error) {
    server.log.error({ error }, 'Erro ao consultar status de pagamento');
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// POST /payment/tef/device-result - Resultado do SDK PlugPag no terminal Android (TEF_PROVIDER=plugpag_android)
server.post('/payment/tef/device-result', { preHandler: [authenticateToken, requireCashier] }, async (request, reply) => {
  const plugpagAndroidSecret = (process.env.PLUGPAG_ANDROID_DEVICE_SECRET || '').trim();
  if (plugpagAndroidSecret) {
    const hdr = String(request.headers['x-plugpag-android-secret'] || '').trim();
    if (hdr !== plugpagAndroidSecret) {
      return reply.status(401).send({ error: 'Credencial de terminal invalida.' });
    }
  }

  const body = request.body as Partial<PlugPagAndroidDeviceResultPayload>;

  try {
    if (!body?.transactionId || typeof body.transactionId !== 'string') {
      return reply.status(400).send({ error: 'transactionId obrigatorio' });
    }
    if (!body?.orderId || typeof body.orderId !== 'string') {
      return reply.status(400).send({ error: 'orderId obrigatorio' });
    }
    if (body.status === undefined || body.status === null || String(body.status).trim() === '') {
      return reply.status(400).send({ error: 'status obrigatorio' });
    }

    const response = await paymentService.applyPlugPagAndroidDeviceResult({
      transactionId: body.transactionId.trim(),
      orderId: body.orderId.trim(),
      status: String(body.status).trim(),
      message: typeof body.message === 'string' ? body.message : undefined,
      providerTransactionId:
        typeof body.providerTransactionId === 'string' ? body.providerTransactionId : undefined,
      authorizationCode: typeof body.authorizationCode === 'string' ? body.authorizationCode : undefined,
      receipt: typeof body.receipt === 'string' ? body.receipt : undefined,
      receiptStore: typeof body.receiptStore === 'string' ? body.receiptStore : undefined,
      receiptCustomer: typeof body.receiptCustomer === 'string' ? body.receiptCustomer : undefined,
      nsuSitef: typeof body.nsuSitef === 'string' ? body.nsuSitef : undefined,
      nsuHost: typeof body.nsuHost === 'string' ? body.nsuHost : undefined,
      transactionDateTime:
        typeof body.transactionDateTime === 'string' ? body.transactionDateTime : undefined,
      metadata: body.metadata && typeof body.metadata === 'object' ? body.metadata : undefined,
    });

    return reply.status(200).send(response);
  } catch (error) {
    const message = (error as Error).message || 'Erro ao registrar resultado do terminal';
    server.log.error({ error }, 'Erro em /payment/tef/device-result');
    if (/inativa/i.test(message)) {
      return reply.status(503).send({ error: message });
    }
    if (/nao encontrada|incompativel|nao permite/i.test(message)) {
      return reply.status(409).send({ error: message });
    }
    return reply.status(500).send({ error: message });
  }
});

// GET /relatorios/vendas-categoria - Relatório de vendas por categoria
server.get('/relatorios/vendas-categoria', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const query = request.query as { startDate: string; endDate: string; format?: 'json' | 'csv' | 'xlsx' };

  try {
    const startDate = parseDateOnlyLocal(query.startDate);
    startDate.setHours(0, 0, 0, 0);

    const endDate = parseDateOnlyLocal(query.endDate);
    endDate.setHours(23, 59, 59, 999);

    const data = await ReportsService.getRelatorioVendasPorCategoria(startDate, endDate);

    if (query.format === 'csv') {
      const lines = [
        'categoria,quantidade_vendas,quantidade_ingressos,total_vendido,ticket_medio',
        ...data.map((row) =>
          [
            `"${String(row.categoria).replace(/"/g, '""')}"`,
            row.quantidadeVendas,
            row.quantidadeIngressos,
            row.totalVendido.toFixed(2),
            row.ticketMedio.toFixed(2),
          ].join(',')
        ),
      ];
      reply.header('Content-Type', 'text/csv; charset=utf-8');
      reply.header('Content-Disposition', `attachment; filename=vendas_categoria_${query.startDate}_${query.endDate}.csv`);
      return reply.send(lines.join('\n'));
    }
    if (query.format === 'xlsx') {
      const xlsx = await toXlsxBufferFromRows(data, 'Categorias');
      reply.header('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      reply.header('Content-Disposition', `attachment; filename=vendas_categoria_${query.startDate}_${query.endDate}.xlsx`);
      return reply.send(xlsx);
    }

    return reply.status(200).send(data);
  } catch (error) {
    server.log.error({ error }, 'Erro ao gerar relatorio de vendas por categoria');
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// GET /payment/orchestration/:transactionId - Estado interno do orquestrador
server.get('/payment/orchestration/:transactionId', { preHandler: [authenticateToken, requireCashier] }, async (request, reply) => {
  const { transactionId } = request.params as { transactionId: string };

  try {
    const record = await paymentService.getOrchestratedPayment(transactionId);
    if (!record) {
      return reply.status(404).send({ error: 'Transacao nao encontrada no orquestrador' });
    }
    return reply.status(200).send(record);
  } catch (error) {
    server.log.error({ error }, 'Erro ao consultar orquestrador de pagamento');
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// GET /payment/reconciliation/summary - Resumo operacional de conciliacao
server.get('/payment/reconciliation/summary', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const query = request.query as { startDate?: string; endDate?: string };

  const start = query.startDate ? new Date(query.startDate) : new Date();
  const end = query.endDate ? new Date(query.endDate) : new Date();

  start.setHours(0, 0, 0, 0);
  end.setHours(23, 59, 59, 999);

  try {
    const transactions = await prisma.transaction.findMany({
      where: {
        createdAt: {
          gte: start,
          lte: end,
        },
      },
      select: {
        id: true,
        paymentMethod: true,
        amount: true,
        status: true,
        fiscalData: true,
        createdAt: true,
        orderId: true,
      },
      orderBy: {
        createdAt: 'desc',
      },
    });

    const totals = {
      count: transactions.length,
      grossAmount: 0,
      byMethod: {
        PIX: 0,
        CREDITO: 0,
        DEBITO: 0,
        DINHEIRO: 0,
        OUTROS: 0,
      },
      withPaymentReference: 0,
      withoutPaymentReference: 0,
      capturedInOrchestrator: 0,
      pendingInOrchestrator: 0,
      failedInOrchestrator: 0,
    };

    for (const tx of transactions) {
      totals.grossAmount += tx.amount;

      const method = normalizePaymentMethod(tx.paymentMethod);
      totals.byMethod[method] += tx.amount;

      const paymentTransactionId =
        tx.fiscalData && typeof tx.fiscalData === 'object' && !Array.isArray(tx.fiscalData)
          ? (tx.fiscalData as Record<string, unknown>).paymentTransactionId
          : undefined;

      if (typeof paymentTransactionId === 'string' && paymentTransactionId.trim()) {
        totals.withPaymentReference += 1;
        const orchestrated = await paymentService.getOrchestratedPayment(paymentTransactionId);
        if (orchestrated) {
          if (orchestrated.lifecycleState === 'CAPTURED') {
            totals.capturedInOrchestrator += 1;
          } else if (orchestrated.lifecycleState === 'FAILED' || orchestrated.lifecycleState === 'REVERSED') {
            totals.failedInOrchestrator += 1;
          } else {
            totals.pendingInOrchestrator += 1;
          }
        } else {
          totals.pendingInOrchestrator += 1;
        }
      } else {
        totals.withoutPaymentReference += 1;
      }
    }

    return reply.status(200).send({
      period: {
        start: start.toISOString(),
        end: end.toISOString(),
      },
      totals: {
        ...totals,
        grossAmount: Number(totals.grossAmount.toFixed(2)),
      },
    });
  } catch (error) {
    server.log.error({ error }, 'Erro ao gerar resumo de conciliacao');
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// GET /payment/reconciliation/details - Detalhamento de conciliacao
server.get('/payment/reconciliation/details', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const query = request.query as {
    startDate?: string;
    endDate?: string;
    method?: string;
    status?: string;
    limit?: string;
  };

  const start = query.startDate ? new Date(query.startDate) : new Date();
  const end = query.endDate ? new Date(query.endDate) : new Date();
  const limit = Math.min(Math.max(Number(query.limit || 200), 1), 1000);

  start.setHours(0, 0, 0, 0);
  end.setHours(23, 59, 59, 999);

  try {
    const where: {
      createdAt: { gte: Date; lte: Date };
      paymentMethod?: { in: string[] };
      status?: string;
    } = {
      createdAt: { gte: start, lte: end },
    };

    if (query.method?.trim()) {
      where.paymentMethod = { in: paymentMethodQueryVariants(query.method) };
    }
    if (query.status?.trim()) {
      where.status = query.status.trim().toUpperCase();
    }

    const transactions = await prisma.transaction.findMany({
      where,
      select: {
        id: true,
        orderId: true,
        paymentMethod: true,
        amount: true,
        status: true,
        fiscalData: true,
        createdAt: true,
      },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });

    const rows = await Promise.all(
      transactions.map(async (tx) => {
        const fiscalMap =
          tx.fiscalData && typeof tx.fiscalData === 'object' && !Array.isArray(tx.fiscalData)
            ? (tx.fiscalData as Record<string, unknown>)
            : {};
        const paymentTransactionId =
          typeof fiscalMap.paymentTransactionId === 'string'
            ? fiscalMap.paymentTransactionId
            : null;
        const orchestrated = paymentTransactionId
          ? await paymentService.getOrchestratedPayment(paymentTransactionId)
          : null;

        return {
          dbTransactionId: tx.id,
          orderId: tx.orderId,
          method: normalizePaymentMethod(tx.paymentMethod),
          amount: tx.amount,
          dbStatus: tx.status,
          createdAt: tx.createdAt.toISOString(),
          paymentTransactionId,
          orchestrator: orchestrated
            ? {
                lifecycleState: orchestrated.lifecycleState,
                providerStatus: orchestrated.providerStatus,
                authorizationCode: orchestrated.authorizationCode,
                providerTransactionId: orchestrated.providerTransactionId,
                capturedAt: orchestrated.capturedAt?.toISOString() || null,
                updatedAt: orchestrated.updatedAt.toISOString(),
              }
            : null,
          reconciliationStatus: !paymentTransactionId
            ? 'MISSING_REFERENCE'
            : !orchestrated
            ? 'NOT_FOUND_IN_ORCHESTRATOR'
            : orchestrated.lifecycleState === 'CAPTURED'
            ? 'MATCHED_CAPTURED'
            : orchestrated.lifecycleState === 'FAILED' || orchestrated.lifecycleState === 'REVERSED'
            ? 'DIVERGENT_FAILED'
            : 'PENDING',
        };
      })
    );

    return reply.status(200).send({
      period: {
        start: start.toISOString(),
        end: end.toISOString(),
      },
      total: rows.length,
      rows,
    });
  } catch (error) {
    server.log.error({ error }, 'Erro ao gerar detalhamento de conciliacao');
    return reply.status(500).send({ error: (error as Error).message });
  }
});

const getReconciliationSettlement = async (params: {
  startDate?: string;
  endDate?: string;
  method?: string;
  status?: string;
  limit?: string;
}) => {
  const start = params.startDate ? new Date(params.startDate) : new Date();
  const end = params.endDate ? new Date(params.endDate) : new Date();
  const limit = Math.min(Math.max(Number(params.limit || 500), 1), 2000);

  start.setHours(0, 0, 0, 0);
  end.setHours(23, 59, 59, 999);

  const where: {
    createdAt: { gte: Date; lte: Date };
    paymentMethod?: { in: string[] };
    status?: string;
  } = {
    createdAt: { gte: start, lte: end },
  };

  if (params.method?.trim()) {
    where.paymentMethod = { in: paymentMethodQueryVariants(params.method) };
  }
  if (params.status?.trim()) {
    where.status = params.status.trim().toUpperCase();
  }

  const transactions = await prisma.transaction.findMany({
    where,
    select: {
      id: true,
      orderId: true,
      paymentMethod: true,
      amount: true,
      status: true,
      fiscalData: true,
      createdAt: true,
    },
    orderBy: { createdAt: 'desc' },
    take: limit,
  });

  const rows = await Promise.all(
    transactions.map(async (tx) => {
      const fiscalMap =
        tx.fiscalData && typeof tx.fiscalData === 'object' && !Array.isArray(tx.fiscalData)
          ? (tx.fiscalData as Record<string, unknown>)
          : {};
      const paymentTransactionId =
        typeof fiscalMap.paymentTransactionId === 'string'
          ? fiscalMap.paymentTransactionId
          : null;
      const orchestrated = paymentTransactionId
        ? await paymentService.getOrchestratedPayment(paymentTransactionId)
        : null;

      const authorizationCode = orchestrated?.authorizationCode || null;
      const providerTransactionId = orchestrated?.providerTransactionId || null;
      const nsuSitef =
        orchestrated?.nsuSitef ||
        (typeof (orchestrated?.metadata as Record<string, unknown> | undefined)?.nsuSitef === 'string'
          ? ((orchestrated?.metadata as Record<string, unknown>).nsuSitef as string)
          : null);
      const nsuHost =
        orchestrated?.nsuHost ||
        (typeof (orchestrated?.metadata as Record<string, unknown> | undefined)?.nsuHost === 'string'
          ? ((orchestrated?.metadata as Record<string, unknown>).nsuHost as string)
          : null);
      const nsu = nsuSitef || nsuHost || authorizationCode || providerTransactionId || null;

      const explicitBatch =
        orchestrated?.metadata &&
        typeof orchestrated.metadata === 'object' &&
        !Array.isArray(orchestrated.metadata) &&
        typeof (orchestrated.metadata as Record<string, unknown>).batchId === 'string'
          ? ((orchestrated.metadata as Record<string, unknown>).batchId as string)
          : null;

      const dateRef = orchestrated?.capturedAt || tx.createdAt;
      const canonicalMethod = normalizePaymentMethod(tx.paymentMethod);
      const autoBatch = `BATCH_${dateRef.toISOString().slice(0, 10)}_${canonicalMethod}`;
      const batchId = explicitBatch || autoBatch;

      const reconciliationStatus = !paymentTransactionId
        ? 'MISSING_REFERENCE'
        : !orchestrated
        ? 'NOT_FOUND_IN_ORCHESTRATOR'
        : orchestrated.lifecycleState === 'CAPTURED'
        ? 'MATCHED_CAPTURED'
        : orchestrated.lifecycleState === 'FAILED' || orchestrated.lifecycleState === 'REVERSED'
        ? 'DIVERGENT_FAILED'
        : 'PENDING';

      return {
        dbTransactionId: tx.id,
        orderId: tx.orderId,
        method: canonicalMethod,
        amount: Number(tx.amount.toFixed(2)),
        dbStatus: tx.status,
        createdAt: tx.createdAt.toISOString(),
        paymentTransactionId,
        batchId,
        nsu,
        nsuSitef,
        nsuHost,
        authorizationCode,
        providerTransactionId,
        lifecycleState: orchestrated?.lifecycleState || null,
        providerStatus: orchestrated?.providerStatus || null,
        capturedAt: orchestrated?.capturedAt?.toISOString() || null,
        reconciliationStatus,
      };
    })
  );

  const totals = {
    count: rows.length,
    grossAmount: Number(rows.reduce((sum, row) => sum + row.amount, 0).toFixed(2)),
    matchedCount: rows.filter((r) => r.reconciliationStatus === 'MATCHED_CAPTURED').length,
    divergentCount: rows.filter((r) => r.reconciliationStatus === 'DIVERGENT_FAILED').length,
    pendingCount: rows.filter((r) => r.reconciliationStatus === 'PENDING').length,
    missingReferenceCount: rows.filter((r) => r.reconciliationStatus === 'MISSING_REFERENCE').length,
  };

  const byBatchMap = new Map<
    string,
    {
      batchId: string;
      count: number;
      grossAmount: number;
      matchedCount: number;
      divergentCount: number;
    }
  >();

  for (const row of rows) {
    const current = byBatchMap.get(row.batchId) || {
      batchId: row.batchId,
      count: 0,
      grossAmount: 0,
      matchedCount: 0,
      divergentCount: 0,
    };
    current.count += 1;
    current.grossAmount += row.amount;
    if (row.reconciliationStatus === 'MATCHED_CAPTURED') current.matchedCount += 1;
    if (row.reconciliationStatus === 'DIVERGENT_FAILED') current.divergentCount += 1;
    byBatchMap.set(row.batchId, current);
  }

  const byBatch = Array.from(byBatchMap.values())
    .map((batch) => ({
      ...batch,
      grossAmount: Number(batch.grossAmount.toFixed(2)),
    }))
    .sort((a, b) => b.grossAmount - a.grossAmount);

  return {
    period: {
      start: start.toISOString(),
      end: end.toISOString(),
    },
    totals,
    byBatch,
    rows,
  };
};

const parsePercentValue = (value: string | undefined, fallback: number): number => {
  if (!value?.trim()) return fallback;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0) return fallback;
  return parsed;
};

const getFinanceiroDre = async (params: {
  startDate?: string;
  endDate?: string;
  pixFeeRate?: string;
  debitFeeRate?: string;
  creditFeeRate?: string;
  cashFeeRate?: string;
  fixedCost?: string;
}) => {
  const start = params.startDate ? parseDateOnlyLocal(params.startDate) : new Date();
  const end = params.endDate ? parseDateOnlyLocal(params.endDate) : new Date();
  start.setHours(0, 0, 0, 0);
  end.setHours(23, 59, 59, 999);

  const pixFeeRate = parsePercentValue(params.pixFeeRate, 0.99);
  const debitFeeRate = parsePercentValue(params.debitFeeRate, 1.99);
  const creditFeeRate = parsePercentValue(params.creditFeeRate, 3.49);
  const cashFeeRate = parsePercentValue(params.cashFeeRate, 0);
  const fixedCost = parsePercentValue(params.fixedCost, 0);

  const orders = await prisma.order.findMany({
    where: {
      createdAt: {
        gte: start,
        lte: end,
      },
    },
    select: {
      id: true,
      status: true,
      total: true,
      createdAt: true,
      canceledAt: true,
      User: {
        select: {
          email: true,
        },
      },
      OrderItem: {
        select: {
          quantity: true,
          price: true,
          Ticket: {
            select: {
              id: true,
              name: true,
              category: true,
              price: true,
              taxRate: true,
              serviceFee: true,
            },
          },
        },
      },
      Transaction: {
        select: {
          paymentMethod: true,
          amount: true,
          status: true,
        },
      },
    },
    orderBy: {
      createdAt: 'asc',
    },
  });

  const paidOrders = orders.filter((order) => order.status === 'PAID');
  const canceledOrders = orders.filter((order) => order.status === 'CANCELED');

  const grossRevenue = paidOrders.reduce((sum, order) => sum + order.total, 0);
  const cancellationsValue = canceledOrders.reduce((sum, order) => sum + order.total, 0);
  const netRevenue = grossRevenue - cancellationsValue;

  const paymentByMethod: Record<'PIX' | 'CREDITO' | 'DEBITO' | 'DINHEIRO' | 'OUTROS', number> = {
    PIX: 0,
    CREDITO: 0,
    DEBITO: 0,
    DINHEIRO: 0,
    OUTROS: 0,
  };

  let serviceFeesAmount = 0;
  let estimatedTaxes = 0;
  let ticketsSold = 0;
  let courtesyOrders = 0;
  let courtesyReferenceValue = 0;
  const ticketMix = new Map<string, { ticketName: string; category: string; quantity: number; gross: number }>();
  const byDayMap = new Map<string, { day: string; paidOrders: number; canceledOrders: number; gross: number; canceled: number }>();

  for (const order of orders) {
    const day = order.createdAt.toISOString().slice(0, 10);
    const dayEntry = byDayMap.get(day) || {
      day,
      paidOrders: 0,
      canceledOrders: 0,
      gross: 0,
      canceled: 0,
    };
    if (order.status === 'PAID') {
      dayEntry.paidOrders += 1;
      dayEntry.gross += order.total;
    }
    if (order.status === 'CANCELED') {
      dayEntry.canceledOrders += 1;
      dayEntry.canceled += order.total;
    }
    byDayMap.set(day, dayEntry);

    const isCourtesyOrder =
      order.total <= 0 &&
      (order.User?.email === 'sistema@cortesia.local' ||
        order.OrderItem.every((item) => item.price <= 0));

    if (isCourtesyOrder) {
      courtesyOrders += 1;
      courtesyReferenceValue += order.OrderItem.reduce((sum, item) => {
        const baseTicketPrice = item.Ticket?.price ?? item.price;
        return sum + baseTicketPrice * item.quantity;
      }, 0);
    }

    if (order.status === 'PAID') {
      const approvedTransactions = order.Transaction.filter(
        (tx) => tx.status.toUpperCase() === 'APPROVED'
      );

      for (const tx of approvedTransactions) {
        const method = tx.paymentMethod.toUpperCase();
        if (method === 'PIX') paymentByMethod.PIX += tx.amount;
        else if (method === 'CREDITO' || method === 'CREDIT') paymentByMethod.CREDITO += tx.amount;
        else if (method === 'DEBITO' || method === 'DEBIT') paymentByMethod.DEBITO += tx.amount;
        else if (method === 'DINHEIRO' || method === 'CASH') paymentByMethod.DINHEIRO += tx.amount;
        else paymentByMethod.OUTROS += tx.amount;
      }

      for (const item of order.OrderItem) {
        ticketsSold += item.quantity;
        const itemBase = item.price * item.quantity;
        const taxRate = item.Ticket?.taxRate ?? 0;
        const serviceFee = item.Ticket?.serviceFee ?? 0;
        estimatedTaxes += itemBase * (taxRate / 100);
        serviceFeesAmount += serviceFee * item.quantity;

        const ticketId = item.Ticket?.id || `ticket_unknown_${item.Ticket?.name || 'N/A'}`;
        const current = ticketMix.get(ticketId) || {
          ticketName: item.Ticket?.name || 'Ingresso',
          category: item.Ticket?.category || 'Sem categoria',
          quantity: 0,
          gross: 0,
        };
        current.quantity += item.quantity;
        current.gross += itemBase;
        ticketMix.set(ticketId, current);
      }
    }
  }

  const paymentFeesByMethod = {
    PIX: paymentByMethod.PIX * (pixFeeRate / 100),
    CREDITO: paymentByMethod.CREDITO * (creditFeeRate / 100),
    DEBITO: paymentByMethod.DEBITO * (debitFeeRate / 100),
    DINHEIRO: paymentByMethod.DINHEIRO * (cashFeeRate / 100),
    OUTROS: 0,
  };
  const totalPaymentFees = Object.values(paymentFeesByMethod).reduce((sum, value) => sum + value, 0);

  const contributionMargin = netRevenue - estimatedTaxes - serviceFeesAmount - totalPaymentFees;
  const netOperationalResult = contributionMargin - fixedCost;
  const marginPct = netRevenue > 0 ? (netOperationalResult / netRevenue) * 100 : 0;
  const avgTicket = ticketsSold > 0 ? netRevenue / ticketsSold : 0;

  const byDay = Array.from(byDayMap.values())
    .map((row) => ({
      ...row,
      net: Number((row.gross - row.canceled).toFixed(2)),
      gross: Number(row.gross.toFixed(2)),
      canceled: Number(row.canceled.toFixed(2)),
    }))
    .sort((a, b) => a.day.localeCompare(b.day));

  const topTickets = Array.from(ticketMix.values())
    .map((row) => ({
      ...row,
      gross: Number(row.gross.toFixed(2)),
    }))
    .sort((a, b) => b.gross - a.gross)
    .slice(0, 10);

  return {
    period: {
      start: start.toISOString(),
      end: end.toISOString(),
    },
    assumptions: {
      rates: {
        pixFeeRate,
        debitFeeRate,
        creditFeeRate,
        cashFeeRate,
      },
      fixedCost: Number(fixedCost.toFixed(2)),
    },
    summary: {
      paidOrders: paidOrders.length,
      canceledOrders: canceledOrders.length,
      courtesyOrders,
      ticketsSold,
      avgTicket: Number(avgTicket.toFixed(2)),
      grossRevenue: Number(grossRevenue.toFixed(2)),
      cancellationsValue: Number(cancellationsValue.toFixed(2)),
      netRevenue: Number(netRevenue.toFixed(2)),
      courtesyReferenceValue: Number(courtesyReferenceValue.toFixed(2)),
      estimatedTaxes: Number(estimatedTaxes.toFixed(2)),
      serviceFees: Number(serviceFeesAmount.toFixed(2)),
      paymentFees: Number(totalPaymentFees.toFixed(2)),
      contributionMargin: Number(contributionMargin.toFixed(2)),
      netOperationalResult: Number(netOperationalResult.toFixed(2)),
      netMarginPct: Number(marginPct.toFixed(2)),
    },
    paymentMix: {
      grossByMethod: {
        PIX: Number(paymentByMethod.PIX.toFixed(2)),
        CREDITO: Number(paymentByMethod.CREDITO.toFixed(2)),
        DEBITO: Number(paymentByMethod.DEBITO.toFixed(2)),
        DINHEIRO: Number(paymentByMethod.DINHEIRO.toFixed(2)),
        OUTROS: Number(paymentByMethod.OUTROS.toFixed(2)),
      },
      feesByMethod: {
        PIX: Number(paymentFeesByMethod.PIX.toFixed(2)),
        CREDITO: Number(paymentFeesByMethod.CREDITO.toFixed(2)),
        DEBITO: Number(paymentFeesByMethod.DEBITO.toFixed(2)),
        DINHEIRO: Number(paymentFeesByMethod.DINHEIRO.toFixed(2)),
        OUTROS: 0,
      },
    },
    byDay,
    topTickets,
    generatedAt: new Date().toISOString(),
  };
};

const SCHEMA_CHECK_TTL_MS = 5 * 60 * 1000;
const schemaCheckCache = new Map<string, number>();

const assertTablesExist = async (cacheKey: string, tableNames: string[]) => {
  const lastCheckedAt = schemaCheckCache.get(cacheKey) || 0;
  const now = Date.now();
  if (now - lastCheckedAt < SCHEMA_CHECK_TTL_MS) return;

  const tableListSql = tableNames.map((name) => `'${name}'`).join(', ');
  const rows = await prisma.$queryRawUnsafe<Array<{ table_name: string }>>(
    `
      SELECT table_name
      FROM information_schema.tables
      WHERE table_schema = 'public'
      AND table_name IN (${tableListSql})
    `
  );

  const existing = new Set(rows.map((row) => row.table_name));
  const missing = tableNames.filter((name) => !existing.has(name));
  if (missing.length > 0) {
    throw new Error(
      `[Financeiro] Estrutura de banco ausente (${missing.join(', ')}). Execute "npx prisma migrate deploy".`
    );
  }

  schemaCheckCache.set(cacheKey, now);
};

const ensureFinanceiroDreSnapshotsTable = async () => {
  await assertTablesExist('financeiro_dre', ['financeiro_dre_snapshots']);
};

const persistFinanceiroDreSnapshot = async (
  snapshotDate: string,
  params: {
    pixFeeRate?: string;
    debitFeeRate?: string;
    creditFeeRate?: string;
    cashFeeRate?: string;
    fixedCost?: string;
  }
) => {
  const dre = await getFinanceiroDre({
    startDate: snapshotDate,
    endDate: snapshotDate,
    ...params,
  });

  const snapshotId = `dre_${snapshotDate}_${crypto.randomUUID().slice(0, 8)}`;
  await prisma.$executeRawUnsafe(
    `
      INSERT INTO financeiro_dre_snapshots (
        id, snapshot_date, period_start, period_end,
        gross_revenue, net_revenue, net_operational_result, net_margin_pct,
        tickets_sold, paid_orders, canceled_orders, courtesy_orders, payload,
        created_at, updated_at
      ) VALUES (
        $1, $2::date, $3::timestamptz, $4::timestamptz,
        $5::numeric, $6::numeric, $7::numeric, $8::numeric,
        $9::integer, $10::integer, $11::integer, $12::integer, $13::jsonb,
        NOW(), NOW()
      )
      ON CONFLICT (snapshot_date) DO UPDATE SET
        period_start = EXCLUDED.period_start,
        period_end = EXCLUDED.period_end,
        gross_revenue = EXCLUDED.gross_revenue,
        net_revenue = EXCLUDED.net_revenue,
        net_operational_result = EXCLUDED.net_operational_result,
        net_margin_pct = EXCLUDED.net_margin_pct,
        tickets_sold = EXCLUDED.tickets_sold,
        paid_orders = EXCLUDED.paid_orders,
        canceled_orders = EXCLUDED.canceled_orders,
        courtesy_orders = EXCLUDED.courtesy_orders,
        payload = EXCLUDED.payload,
        updated_at = NOW()
    `,
    snapshotId,
    snapshotDate,
    dre.period.start,
    dre.period.end,
    dre.summary.grossRevenue,
    dre.summary.netRevenue,
    dre.summary.netOperationalResult,
    dre.summary.netMarginPct,
    dre.summary.ticketsSold,
    dre.summary.paidOrders,
    dre.summary.canceledOrders,
    dre.summary.courtesyOrders,
    JSON.stringify(dre)
  );

  return dre;
};

const listFinanceiroDreSnapshots = async (params: {
  startDate?: string;
  endDate?: string;
  limit?: string;
}) => {
  const limit = Math.min(Math.max(Number(params.limit || 30), 1), 400);
  const today = new Date();
  const defaultStart = new Date(today);
  defaultStart.setDate(today.getDate() - 29);

  const start = params.startDate ? parseDateOnlyLocal(params.startDate) : defaultStart;
  const end = params.endDate ? parseDateOnlyLocal(params.endDate) : today;
  start.setHours(0, 0, 0, 0);
  end.setHours(23, 59, 59, 999);

  const rows = await prisma.$queryRawUnsafe<
    Array<{
      id: string;
      snapshot_date: Date;
      period_start: Date;
      period_end: Date;
      gross_revenue: number;
      net_revenue: number;
      net_operational_result: number;
      net_margin_pct: number;
      tickets_sold: number;
      paid_orders: number;
      canceled_orders: number;
      courtesy_orders: number;
      payload: Record<string, unknown>;
      created_at: Date;
      updated_at: Date;
    }>
  >(
    `
      SELECT *
      FROM financeiro_dre_snapshots
      WHERE snapshot_date BETWEEN $1::date AND $2::date
      ORDER BY snapshot_date DESC
      LIMIT $3
    `,
    start.toISOString().slice(0, 10),
    end.toISOString().slice(0, 10),
    limit
  );

  return rows.map((row) => ({
    id: row.id,
    snapshotDate: row.snapshot_date.toISOString().slice(0, 10),
    period: {
      start: row.period_start.toISOString(),
      end: row.period_end.toISOString(),
    },
    summary: {
      grossRevenue: Number(row.gross_revenue),
      netRevenue: Number(row.net_revenue),
      netOperationalResult: Number(row.net_operational_result),
      netMarginPct: Number(row.net_margin_pct),
      ticketsSold: Number(row.tickets_sold),
      paidOrders: Number(row.paid_orders),
      canceledOrders: Number(row.canceled_orders),
      courtesyOrders: Number(row.courtesy_orders),
    },
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
    payload: row.payload,
  }));
};

let dreSnapshotSchedulerTimer: NodeJS.Timeout | null = null;
let dreSnapshotSchedulerNextRunAt: Date | null = null;

const parseScheduleTime = (raw: string): { hour: number; minute: number } => {
  const normalized = (raw || '').trim();
  const match = normalized.match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return { hour: 23, minute: 55 };
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (!Number.isFinite(hour) || !Number.isFinite(minute)) return { hour: 23, minute: 55 };
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return { hour: 23, minute: 55 };
  return { hour, minute };
};

type FinanceiroContaKind = 'RECEBER' | 'PAGAR';
type FinanceiroContaStatus = 'ABERTO' | 'PAGO' | 'CANCELADO' | 'VENCIDO';

interface FinanceiroContaRow {
  id: string;
  kind: FinanceiroContaKind;
  description: string;
  counterparty: string | null;
  category: string | null;
  status: FinanceiroContaStatus;
  amount: string | number;
  due_date: Date;
  paid_at: Date | null;
  paid_amount: string | number | null;
  account_id: string | null;
  cost_center_id: string | null;
  source_type: string | null;
  source_id: string | null;
  notes: string | null;
  created_by: string | null;
  created_at: Date;
  updated_at: Date;
}

const parseMoneyValue = (value: unknown, fallback = 0): number => {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string') {
    const normalized = value.replace(',', '.').trim();
    if (!normalized) return fallback;
    const parsed = Number(normalized);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
};

const toNumber = (value: string | number | null | undefined): number => {
  if (typeof value === 'number') return value;
  if (!value) return 0;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

const normalizeContaStatus = (raw: unknown): FinanceiroContaStatus => {
  const value = typeof raw === 'string' ? raw.trim().toUpperCase() : '';
  if (value === 'ABERTO' || value === 'PAGO' || value === 'CANCELADO' || value === 'VENCIDO') {
    return value;
  }
  return 'ABERTO';
};

const normalizeContaKind = (raw: unknown): FinanceiroContaKind | null => {
  const value = typeof raw === 'string' ? raw.trim().toUpperCase() : '';
  if (value === 'RECEBER' || value === 'PAGAR') return value;
  return null;
};

const buildFinanceiroKindScopedQuery = (
  rawQuery: Record<string, unknown> | undefined,
  kind: FinanceiroContaKind
) => {
  const params = new URLSearchParams();
  if (rawQuery) {
    for (const [key, value] of Object.entries(rawQuery)) {
      if (value === undefined || value === null) continue;
      if (Array.isArray(value)) {
        value.forEach((item) => params.append(key, String(item)));
      } else {
        params.set(key, String(value));
      }
    }
  }
  params.set('kind', kind);
  return params.toString();
};

const ensureFinanceiroContasTable = async () => {
  await assertTablesExist('financeiro_contas', ['financeiro_contas']);
};

const ensureFinanceiroEstruturaTables = async () => {
  await assertTablesExist('financeiro_estrutura', [
    'financeiro_contas',
    'financeiro_plano_contas',
    'financeiro_centros_custo',
    'financeiro_lancamentos',
    'financeiro_orcamentos_mensais',
    'financeiro_fechamentos_mensais',
    'financeiro_cobranca_historico',
    'financeiro_extrato_bancario',
  ]);

  // Compatibilidade entre versões de schema financeiro.
  await prisma.$executeRawUnsafe(
    `
    ALTER TABLE financeiro_plano_contas
    ADD COLUMN IF NOT EXISTS parent_id TEXT NULL;
    `
  );

  await prisma.$executeRawUnsafe(
    `
    ALTER TABLE financeiro_centros_custo
    ADD COLUMN IF NOT EXISTS description TEXT NULL;
    `
  );

  await prisma.$executeRawUnsafe(
    `
    ALTER TABLE financeiro_lancamentos
    ADD COLUMN IF NOT EXISTS counterparty TEXT NULL;
    `
  );
  await prisma.$executeRawUnsafe(
    `
    ALTER TABLE financeiro_lancamentos
    ADD COLUMN IF NOT EXISTS category TEXT NULL;
    `
  );

  await prisma.$executeRawUnsafe(
    `
    ALTER TABLE financeiro_orcamentos_mensais
    ADD COLUMN IF NOT EXISTS planned_amount NUMERIC(14,2) NULL;
    `
  );
  await prisma.$executeRawUnsafe(
    `
    UPDATE financeiro_orcamentos_mensais
    SET planned_amount = amount
    WHERE planned_amount IS NULL;
    `
  );
  await prisma.$executeRawUnsafe(
    `
    ALTER TABLE financeiro_orcamentos_mensais
    ALTER COLUMN planned_amount SET NOT NULL;
    `
  );
  await prisma.$executeRawUnsafe(
    `
    CREATE UNIQUE INDEX IF NOT EXISTS uq_financeiro_orcamentos_scope
    ON financeiro_orcamentos_mensais (
      year,
      month,
      kind,
      account_id,
      cost_center_id
    );
    `
  );

  await prisma.$executeRawUnsafe(
    `
    UPDATE financeiro_contas
    SET updated_at = NOW()
    WHERE updated_at IS NULL;
    `
  );
  await prisma.$executeRawUnsafe(
    `
    ALTER TABLE financeiro_contas
    ALTER COLUMN updated_at SET DEFAULT NOW();
    `
  );

  // Estrutura de conciliação bancária persistida (compatível com versões antigas).
  await prisma.$executeRawUnsafe(
    `
    ALTER TABLE financeiro_extrato_bancario
    ADD COLUMN IF NOT EXISTS document_ref TEXT NULL;
    `
  );
  await prisma.$executeRawUnsafe(
    `
    UPDATE financeiro_extrato_bancario
    SET document_ref = reference
    WHERE document_ref IS NULL
      AND reference IS NOT NULL;
    `
  );
  await prisma.$executeRawUnsafe(
    `
    ALTER TABLE financeiro_extrato_bancario
    ADD COLUMN IF NOT EXISTS matched_conta_id TEXT NULL;
    `
  );
  await prisma.$executeRawUnsafe(
    `
    ALTER TABLE financeiro_extrato_bancario
    ADD COLUMN IF NOT EXISTS matched_at TIMESTAMPTZ NULL;
    `
  );
  await prisma.$executeRawUnsafe(
    `
    ALTER TABLE financeiro_extrato_bancario
    ADD COLUMN IF NOT EXISTS match_score NUMERIC(6,2) NULL;
    `
  );
  await prisma.$executeRawUnsafe(
    `
    ALTER TABLE financeiro_extrato_bancario
    ADD COLUMN IF NOT EXISTS match_rule VARCHAR(32) NULL;
    `
  );
  await prisma.$executeRawUnsafe(
    `
    ALTER TABLE financeiro_extrato_bancario
    ADD COLUMN IF NOT EXISTS manual_match BOOLEAN NOT NULL DEFAULT FALSE;
    `
  );
  await prisma.$executeRawUnsafe(
    `
    ALTER TABLE financeiro_extrato_bancario
    ADD COLUMN IF NOT EXISTS match_note TEXT NULL;
    `
  );

  await prisma.$executeRawUnsafe(
    `
    CREATE INDEX IF NOT EXISTS idx_financeiro_extrato_match_status
    ON financeiro_extrato_bancario (tx_date DESC, direction, matched_conta_id);
    `
  );
};

const ensureFinanceiroCategoriasTable = async () => {
  await prisma.$executeRawUnsafe(
    `
    CREATE TABLE IF NOT EXISTS financeiro_categorias (
      id TEXT PRIMARY KEY,
      code TEXT NULL,
      name TEXT NOT NULL,
      description TEXT NULL,
      is_active BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    `
  );
  await prisma.$executeRawUnsafe(
    `
    ALTER TABLE financeiro_categorias
    ADD COLUMN IF NOT EXISTS code TEXT NULL;
    `
  );
  await prisma.$executeRawUnsafe(
    `
    WITH pending AS (
      SELECT id, ROW_NUMBER() OVER (ORDER BY created_at, id) AS rn
      FROM financeiro_categorias
      WHERE code IS NULL OR TRIM(code) = ''
    )
    UPDATE financeiro_categorias fc
    SET code = 'CAT-' || LPAD(p.rn::text, 4, '0'),
        updated_at = NOW()
    FROM pending p
    WHERE fc.id = p.id;
    `
  );
  await prisma.$executeRawUnsafe(
    `
    ALTER TABLE financeiro_categorias
    ALTER COLUMN code SET NOT NULL;
    `
  );
  await prisma.$executeRawUnsafe(
    `
    CREATE UNIQUE INDEX IF NOT EXISTS uq_financeiro_categorias_code
    ON financeiro_categorias (code);
    `
  );
  await prisma.$executeRawUnsafe(
    `
    CREATE UNIQUE INDEX IF NOT EXISTS uq_financeiro_categorias_name_ci
    ON financeiro_categorias (LOWER(name));
    `
  );
  await prisma.$executeRawUnsafe(
    `
    CREATE INDEX IF NOT EXISTS idx_financeiro_categorias_active_name
    ON financeiro_categorias (is_active, name);
    `
  );
};

const getYearMonthFromDate = (date: Date) => ({
  year: date.getFullYear(),
  month: date.getMonth() + 1,
});

const isFinanceMonthClosed = async (year: number, month: number) => {
  const rows = await prisma.$queryRawUnsafe<Array<{ status: string }>>(
    `
    SELECT status
    FROM financeiro_fechamentos_mensais
    WHERE year = $1 AND month = $2
    LIMIT 1
    `,
    year,
    month
  );
  return rows[0]?.status === 'FECHADO';
};

const assertFinanceMonthOpen = async (referenceDate: Date, actionLabel: string) => {
  const { year, month } = getYearMonthFromDate(referenceDate);
  const closed = await isFinanceMonthClosed(year, month);
  if (closed) {
    throw new Error(`${actionLabel} bloqueado: período ${String(month).padStart(2, '0')}/${year} está fechado`);
  }
};

const splitCsvLine = (line: string, delimiter: string) => {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }
    if (ch === delimiter && !inQuotes) {
      result.push(current.trim());
      current = '';
      continue;
    }
    current += ch;
  }
  result.push(current.trim());
  return result;
};

const extractOfxTag = (block: string, tag: string): string | null => {
  const regex = new RegExp(`<${tag}>([^<\\r\\n]+)`, 'i');
  const match = block.match(regex);
  return match?.[1]?.trim() || null;
};

const parseOfxPostedDate = (raw: string | null): Date | null => {
  if (!raw) return null;
  const digits = raw.replace(/[^\d]/g, '');
  if (digits.length < 8) return null;
  const yyyy = Number(digits.slice(0, 4));
  const mm = Number(digits.slice(4, 6));
  const dd = Number(digits.slice(6, 8));
  if (!yyyy || !mm || !dd) return null;
  return new Date(yyyy, mm - 1, dd);
};

type ParsedOfxTransaction = {
  txDate: Date;
  description: string;
  amount: number;
  direction: 'IN' | 'OUT';
  documentRef: string | null;
};

const parseOfxTransactions = (ofxText: string): ParsedOfxTransaction[] => {
  const blocks = ofxText.match(/<STMTTRN>[\s\S]*?(?=<STMTTRN>|<\/BANKTRANLIST>|$)/gi) || [];
  const rows: ParsedOfxTransaction[] = [];

  for (const blockRaw of blocks) {
    const block = blockRaw || '';
    const dtPosted = extractOfxTag(block, 'DTPOSTED');
    const trnAmt = extractOfxTag(block, 'TRNAMT');
    const memo = extractOfxTag(block, 'MEMO');
    const name = extractOfxTag(block, 'NAME');
    const fitId = extractOfxTag(block, 'FITID');
    const checkNum = extractOfxTag(block, 'CHECKNUM');
    const trnType = (extractOfxTag(block, 'TRNTYPE') || '').toUpperCase();

    const txDate = parseOfxPostedDate(dtPosted);
    const amountRaw = parseMoneyValue(trnAmt ?? '', NaN);
    if (!txDate || !Number.isFinite(amountRaw) || amountRaw === 0) continue;

    const description = [memo, name, trnType].filter(Boolean).join(' - ').trim() || 'Lançamento OFX';
    const direction: 'IN' | 'OUT' = amountRaw < 0 ? 'OUT' : 'IN';
    const amount = Math.abs(Number(amountRaw.toFixed(2)));
    const documentRef = (fitId || checkNum || null);

    rows.push({ txDate, description, amount, direction, documentRef });
  }

  return rows;
};

type ParsedBankTransaction = {
  txDate: Date;
  description: string;
  amount: number;
  direction: 'IN' | 'OUT';
  documentRef: string | null;
};

const normalizeBankTransaction = (raw: Record<string, unknown>): ParsedBankTransaction | null => {
  const dateRaw = String(raw.date || raw.txDate || raw.postedAt || '').trim();
  const descriptionRaw = String(raw.description || raw.memo || raw.name || '').trim();
  const amountRaw = raw.amount ?? raw.value ?? raw.transactionAmount;
  const directionRaw = String(raw.direction || raw.type || '').trim().toUpperCase();
  const documentRefRaw = String(raw.documentRef || raw.reference || raw.fitId || raw.id || '').trim();

  const parsedDate = dateRaw
    ? parseDateOnlyLocal(dateRaw.includes('T') ? new Date(dateRaw).toISOString().slice(0, 10) : dateRaw.slice(0, 10))
    : null;
  const parsedAmount = Number(parseMoneyValue(amountRaw, NaN).toFixed(2));
  if (!parsedDate || Number.isNaN(parsedDate.getTime()) || !Number.isFinite(parsedAmount) || parsedAmount === 0) {
    return null;
  }

  const isOutByDirection = ['OUT', 'DEBIT', 'PAYMENT', 'PAGAR', 'SAIDA'].includes(directionRaw);
  const direction: 'IN' | 'OUT' = isOutByDirection || parsedAmount < 0 ? 'OUT' : 'IN';
  return {
    txDate: parsedDate,
    description: descriptionRaw || 'Lancamento bancario',
    amount: Math.abs(parsedAmount),
    direction,
    documentRef: documentRefRaw || null,
  };
};

const parseCnabDate = (raw: string): Date | null => {
  const value = (raw || '').replace(/[^\d]/g, '');
  if (value.length === 8) {
    const yyyy = Number(value.slice(0, 4));
    const mm = Number(value.slice(4, 6));
    const dd = Number(value.slice(6, 8));
    if (yyyy && mm && dd) return new Date(yyyy, mm - 1, dd);
  }
  if (value.length === 6) {
    const dd = Number(value.slice(0, 2));
    const mm = Number(value.slice(2, 4));
    const yy = Number(value.slice(4, 6));
    if (dd && mm && Number.isFinite(yy)) return new Date(2000 + yy, mm - 1, dd);
  }
  return null;
};

const cnabSlice = (line: string, start1: number, end1: number) => {
  const start = Math.max(0, start1 - 1);
  const end = Math.max(start, end1);
  return line.slice(start, end);
};

const parseCnabAmount = (raw: string, decimals = 2): number | null => {
  const digits = (raw || '').replace(/[^\d-]/g, '');
  if (!digits) return null;
  const negative = digits.startsWith('-');
  const clean = digits.replace('-', '');
  if (!/^\d+$/.test(clean)) return null;
  const value = Number(clean) / Math.pow(10, decimals);
  if (!Number.isFinite(value)) return null;
  return negative ? -value : value;
};

type ParsedCnabTransaction = {
  txDate: Date;
  description: string;
  amount: number;
  direction: 'IN' | 'OUT';
  documentRef: string | null;
};

const parseCnab240SegmentU = (line: string, direction: 'IN' | 'OUT'): ParsedCnabTransaction | null => {
  if (line.length < 240) return null;
  if (line[7] !== '3') return null;
  if ((line[13] || '').toUpperCase() !== 'U') return null;

  const amountCandidates = [
    parseCnabAmount(cnabSlice(line, 78, 92)),
    parseCnabAmount(cnabSlice(line, 93, 107)),
    parseCnabAmount(cnabSlice(line, 82, 96)),
  ].filter((v): v is number => typeof v === 'number' && v > 0);
  if (!amountCandidates.length) return null;

  const dateCandidates = [
    parseCnabDate(cnabSlice(line, 138, 145)),
    parseCnabDate(cnabSlice(line, 146, 153)),
    parseCnabDate(cnabSlice(line, 74, 81)),
  ].filter((v): v is Date => v instanceof Date && !Number.isNaN(v.getTime()));
  if (!dateCandidates.length) return null;

  const doc = cnabSlice(line, 58, 72).trim() || cnabSlice(line, 39, 57).trim() || null;
  const lote = cnabSlice(line, 4, 7).trim();
  const seq = cnabSlice(line, 9, 13).trim();
  return {
    txDate: dateCandidates[0],
    description: `CNAB240 U lote ${lote || '-'} seq ${seq || '-'}`,
    amount: Number(Math.abs(amountCandidates[0]).toFixed(2)),
    direction,
    documentRef: doc || null,
  };
};

const parseCnab400Detail = (line: string, direction: 'IN' | 'OUT'): ParsedCnabTransaction | null => {
  if (line.length < 400) return null;
  if (line[0] !== '1') return null;

  const amountCandidates = [
    parseCnabAmount(cnabSlice(line, 254, 266)),
    parseCnabAmount(cnabSlice(line, 153, 165)),
  ].filter((v): v is number => typeof v === 'number' && v > 0);
  if (!amountCandidates.length) return null;

  const dateCandidates = [
    parseCnabDate(cnabSlice(line, 111, 116)),
    parseCnabDate(cnabSlice(line, 95, 100)),
  ].filter((v): v is Date => v instanceof Date && !Number.isNaN(v.getTime()));
  if (!dateCandidates.length) return null;

  const doc = cnabSlice(line, 117, 126).trim() || cnabSlice(line, 63, 70).trim() || null;
  const desc = cnabSlice(line, 146, 171).trim() || 'CNAB400 detalhe';
  return {
    txDate: dateCandidates[0],
    description: desc,
    amount: Number(Math.abs(amountCandidates[0]).toFixed(2)),
    direction,
    documentRef: doc || null,
  };
};

const validateFinanceiroStructureRefs = async (
  accountId?: string | null,
  costCenterId?: string | null
) => {
  if (accountId) {
    const accountExists = await prisma.$queryRawUnsafe<Array<{ id: string }>>(
      `SELECT id FROM financeiro_plano_contas WHERE id = $1 AND is_active = TRUE LIMIT 1`,
      accountId
    );
    if (!accountExists[0]) throw new Error('Plano de contas informado nao existe ou esta inativo');
  }

  if (costCenterId) {
    const centerExists = await prisma.$queryRawUnsafe<Array<{ id: string }>>(
      `SELECT id FROM financeiro_centros_custo WHERE id = $1 AND is_active = TRUE LIMIT 1`,
      costCenterId
    );
    if (!centerExists[0]) throw new Error('Centro de custo informado nao existe ou esta inativo');
  }
};

const validateFinanceiroCategoryRef = async (category?: string | null) => {
  const normalized = (category || '').trim();
  if (!normalized) return null;
  await ensureFinanceiroCategoriasTable();

  const categoryExists = await prisma.$queryRawUnsafe<Array<{ id: string }>>(
    `SELECT id FROM financeiro_categorias WHERE UPPER(name) = UPPER($1) AND is_active = TRUE LIMIT 1`,
    normalized
  );
  if (!categoryExists[0]) {
    throw new Error('Categoria financeira informada nao existe ou esta inativa');
  }

  return normalized;
};

const parseSequentialCode = (value: string, prefix: string) => {
  const normalized = (value || '').trim().toUpperCase();
  const expectedPrefix = `${prefix.toUpperCase()}-`;
  if (!normalized.startsWith(expectedPrefix)) return null;
  const suffix = normalized.slice(expectedPrefix.length);
  if (!/^\d+$/.test(suffix)) return null;
  return Number(suffix);
};

const getNextFinanceCode = async (
  tableName: 'financeiro_plano_contas' | 'financeiro_centros_custo' | 'financeiro_categorias',
  prefix: string
) => {
  const rows = await prisma.$queryRawUnsafe<Array<{ code: string }>>(
    `SELECT code FROM ${tableName} WHERE code ILIKE $1`,
    `${prefix}-%`
  );

  let max = 0;
  for (const row of rows) {
    const parsed = parseSequentialCode(row.code, prefix);
    if (parsed && parsed > max) max = parsed;
  }
  return `${prefix}-${String(max + 1).padStart(4, '0')}`;
};

const syncFinanceiroOverdueStatuses = async (referenceDate?: Date) => {
  const ref = referenceDate ? new Date(referenceDate) : new Date();
  ref.setHours(0, 0, 0, 0);
  const refDate = ref.toISOString().slice(0, 10);

  await prisma.$executeRawUnsafe(
    `
      UPDATE financeiro_contas
      SET status = 'VENCIDO', updated_at = NOW()
      WHERE status = 'ABERTO'
        AND due_date < $1::date
    `,
    refDate
  );

  await prisma.$executeRawUnsafe(
    `
      UPDATE financeiro_contas
      SET status = 'ABERTO', updated_at = NOW()
      WHERE status = 'VENCIDO'
        AND due_date >= $1::date
        AND paid_at IS NULL
    `,
    refDate
  );
};

const getNextRunAt = (hour: number, minute: number): Date => {
  const now = new Date();
  const next = new Date(now);
  next.setSeconds(0, 0);
  next.setHours(hour, minute, 0, 0);
  if (next <= now) {
    next.setDate(next.getDate() + 1);
  }
  return next;
};

const scheduleDailyDreSnapshot = () => {
  const enabledRaw = (process.env.DRE_SNAPSHOT_SCHEDULER_ENABLED || 'true').trim().toLowerCase();
  const enabled = enabledRaw !== 'false' && enabledRaw !== '0' && enabledRaw !== 'off';
  if (!enabled) {
    server.log.info('[Financeiro] Scheduler de snapshot DRE desabilitado por env');
    return;
  }

  const { hour, minute } = parseScheduleTime(process.env.DRE_SNAPSHOT_SCHEDULE_LOCAL || '23:55');
  const nextRunAt = getNextRunAt(hour, minute);
  dreSnapshotSchedulerNextRunAt = nextRunAt;

  const delayMs = Math.max(nextRunAt.getTime() - Date.now(), 1000);
  if (dreSnapshotSchedulerTimer) {
    clearTimeout(dreSnapshotSchedulerTimer);
    dreSnapshotSchedulerTimer = null;
  }

  server.log.info(
    { nextRunAt: nextRunAt.toISOString(), scheduleLocal: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}` },
    '[Financeiro] Scheduler de snapshot DRE agendado'
  );

  dreSnapshotSchedulerTimer = setTimeout(async () => {
    const snapshotDate = new Date().toISOString().slice(0, 10);
    try {
      await ensureFinanceiroDreSnapshotsTable();
      const dre = await persistFinanceiroDreSnapshot(snapshotDate, {
        pixFeeRate: process.env.DRE_SNAPSHOT_PIX_FEE_RATE,
        debitFeeRate: process.env.DRE_SNAPSHOT_DEBIT_FEE_RATE,
        creditFeeRate: process.env.DRE_SNAPSHOT_CREDIT_FEE_RATE,
        cashFeeRate: process.env.DRE_SNAPSHOT_CASH_FEE_RATE,
        fixedCost: process.env.DRE_SNAPSHOT_FIXED_COST,
      });

      server.log.info(
        {
          snapshotDate,
          netRevenue: dre.summary.netRevenue,
          netOperationalResult: dre.summary.netOperationalResult,
          netMarginPct: dre.summary.netMarginPct,
        },
        '[Financeiro] Snapshot DRE diario executado com sucesso'
      );
    } catch (error) {
      server.log.error({ error, snapshotDate }, '[Financeiro] Falha no scheduler de snapshot DRE');
    } finally {
      scheduleDailyDreSnapshot();
    }
  }, delayMs);
};

process.once('SIGINT', () => {
  if (dreSnapshotSchedulerTimer) clearTimeout(dreSnapshotSchedulerTimer);
});
process.once('SIGTERM', () => {
  if (dreSnapshotSchedulerTimer) clearTimeout(dreSnapshotSchedulerTimer);
});

// GET /payment/reconciliation/settlement - Consolidado por lote/NSU/autorizacao
server.get('/payment/reconciliation/settlement', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const query = request.query as {
    startDate?: string;
    endDate?: string;
    method?: string;
    status?: string;
    limit?: string;
  };

  try {
    const result = await getReconciliationSettlement(query);
    return reply.status(200).send(result);
  } catch (error) {
    server.log.error({ error }, 'Erro ao gerar consolidado de conciliacao');
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// GET /payment/reconciliation/settlement/export.csv - Exportacao CSV da conciliacao
server.get('/payment/reconciliation/settlement/export.csv', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const query = request.query as {
    startDate?: string;
    endDate?: string;
    method?: string;
    status?: string;
    limit?: string;
  };

  try {
    const result = await getReconciliationSettlement(query);
    const header = [
      'dbTransactionId',
      'orderId',
      'method',
      'amount',
      'dbStatus',
      'createdAt',
      'paymentTransactionId',
      'batchId',
      'nsu',
      'authorizationCode',
      'providerTransactionId',
      'lifecycleState',
      'providerStatus',
      'capturedAt',
      'reconciliationStatus',
    ];

    const lines = [
      header.join(','),
      ...result.rows.map((row) =>
        [
          row.dbTransactionId,
          row.orderId,
          row.method,
          row.amount.toFixed(2),
          row.dbStatus,
          row.createdAt,
          row.paymentTransactionId,
          row.batchId,
          row.nsu,
          row.authorizationCode,
          row.providerTransactionId,
          row.lifecycleState,
          row.providerStatus,
          row.capturedAt,
          row.reconciliationStatus,
        ]
          .map(csvEscape)
          .join(',')
      ),
    ];

    const csv = lines.join('\n');
    const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
    reply.header('Content-Type', 'text/csv; charset=utf-8');
    reply.header('Content-Disposition', `attachment; filename="reconciliation_settlement_${stamp}.csv"`);
    return reply.send(csv);
  } catch (error) {
    server.log.error({ error }, 'Erro ao exportar conciliacao CSV');
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// GET /financeiro/reconciliation/auto - Health automatico da conciliacao
server.get('/financeiro/reconciliation/auto', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const query = request.query as {
    startDate?: string;
    endDate?: string;
    method?: string;
    status?: string;
    limit?: string;
    pendingMaxPct?: string;
    divergentMaxPct?: string;
    missingReferenceMaxPct?: string;
  };

  try {
    const settlement = await getReconciliationSettlement(query);
    const total = Math.max(settlement.totals.count, 1);

    const pendingPct = (settlement.totals.pendingCount / total) * 100;
    const divergentPct = (settlement.totals.divergentCount / total) * 100;

    // Referencia de conciliacao eh aplicavel apenas para meios eletronicos.
    // Em dinheiro, a ausencia de paymentTransactionId e esperada.
    const applicableForReference = settlement.rows.filter((row) => {
      const method = String(row.method || '').toUpperCase();
      return method !== 'DINHEIRO' && method !== 'CASH';
    }).length;
    const missingReferencePct =
      applicableForReference > 0
        ? (settlement.totals.missingReferenceCount / applicableForReference) * 100
        : 0;

    const thresholds = {
      pendingMaxPct: parsePercentValue(query.pendingMaxPct, 5),
      divergentMaxPct: parsePercentValue(query.divergentMaxPct, 1.5),
      missingReferenceMaxPct: parsePercentValue(query.missingReferenceMaxPct, 0.5),
    };

    const alerts: Array<{ severity: 'warning' | 'critical'; code: string; message: string; valuePct: number }> = [];
    if (pendingPct > thresholds.pendingMaxPct) {
      alerts.push({
        severity: pendingPct > thresholds.pendingMaxPct * 1.5 ? 'critical' : 'warning',
        code: 'PENDING_ABOVE_THRESHOLD',
        message: `Pendencias acima do limite: ${pendingPct.toFixed(2)}%`,
        valuePct: Number(pendingPct.toFixed(2)),
      });
    }
    if (divergentPct > thresholds.divergentMaxPct) {
      alerts.push({
        severity: divergentPct > thresholds.divergentMaxPct * 1.5 ? 'critical' : 'warning',
        code: 'DIVERGENT_ABOVE_THRESHOLD',
        message: `Divergencias acima do limite: ${divergentPct.toFixed(2)}%`,
        valuePct: Number(divergentPct.toFixed(2)),
      });
    }
    if (missingReferencePct > thresholds.missingReferenceMaxPct) {
      alerts.push({
        severity: missingReferencePct > thresholds.missingReferenceMaxPct * 1.5 ? 'critical' : 'warning',
        code: 'MISSING_REFERENCE_ABOVE_THRESHOLD',
        message: `Sem referencia acima do limite (meios eletronicos): ${missingReferencePct.toFixed(2)}%`,
        valuePct: Number(missingReferencePct.toFixed(2)),
      });
    }

    const hasCritical = alerts.some((a) => a.severity === 'critical');
    const status = hasCritical ? 'CRITICAL' : alerts.length > 0 ? 'WARNING' : 'HEALTHY';

    return reply.status(200).send({
      status,
      period: settlement.period,
      thresholds,
      metrics: {
        total: settlement.totals.count,
        matchedCount: settlement.totals.matchedCount,
        pendingCount: settlement.totals.pendingCount,
        divergentCount: settlement.totals.divergentCount,
        missingReferenceCount: settlement.totals.missingReferenceCount,
        applicableForReference,
        pendingPct: Number(pendingPct.toFixed(2)),
        divergentPct: Number(divergentPct.toFixed(2)),
        missingReferencePct: Number(missingReferencePct.toFixed(2)),
      },
      alerts,
      generatedAt: new Date().toISOString(),
    });
  } catch (error) {
    server.log.error({ error }, 'Erro ao gerar health automatico da conciliacao');
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// GET /financeiro/dre - Demonstrativo operacional da bilheteria
server.get('/financeiro/dre', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const query = request.query as {
    startDate?: string;
    endDate?: string;
    pixFeeRate?: string;
    debitFeeRate?: string;
    creditFeeRate?: string;
    cashFeeRate?: string;
    fixedCost?: string;
  };

  try {
    const result = await getFinanceiroDre(query);
    return reply.status(200).send(result);
  } catch (error) {
    server.log.error({ error }, 'Erro ao gerar DRE operacional');
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// GET /financeiro/dre/export.csv - Exportacao CSV do DRE operacional
server.get('/financeiro/dre/export.csv', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const query = request.query as {
    startDate?: string;
    endDate?: string;
    pixFeeRate?: string;
    debitFeeRate?: string;
    creditFeeRate?: string;
    cashFeeRate?: string;
    fixedCost?: string;
  };

  try {
    const dre = await getFinanceiroDre(query);

    const summaryRows = [
      ['metric', 'value'],
      ['period_start', dre.period.start],
      ['period_end', dre.period.end],
      ['gross_revenue', dre.summary.grossRevenue],
      ['cancellations_value', dre.summary.cancellationsValue],
      ['net_revenue', dre.summary.netRevenue],
      ['estimated_taxes', dre.summary.estimatedTaxes],
      ['service_fees', dre.summary.serviceFees],
      ['payment_fees', dre.summary.paymentFees],
      ['contribution_margin', dre.summary.contributionMargin],
      ['fixed_cost', dre.assumptions.fixedCost],
      ['net_operational_result', dre.summary.netOperationalResult],
      ['net_margin_pct', dre.summary.netMarginPct],
      ['tickets_sold', dre.summary.ticketsSold],
      ['paid_orders', dre.summary.paidOrders],
      ['canceled_orders', dre.summary.canceledOrders],
      ['courtesy_orders', dre.summary.courtesyOrders],
      ['courtesy_reference_value', dre.summary.courtesyReferenceValue],
    ];

    const paymentRows = [
      ['method', 'gross', 'fee'],
      ['PIX', dre.paymentMix.grossByMethod.PIX, dre.paymentMix.feesByMethod.PIX],
      ['CREDITO', dre.paymentMix.grossByMethod.CREDITO, dre.paymentMix.feesByMethod.CREDITO],
      ['DEBITO', dre.paymentMix.grossByMethod.DEBITO, dre.paymentMix.feesByMethod.DEBITO],
      ['DINHEIRO', dre.paymentMix.grossByMethod.DINHEIRO, dre.paymentMix.feesByMethod.DINHEIRO],
      ['OUTROS', dre.paymentMix.grossByMethod.OUTROS, dre.paymentMix.feesByMethod.OUTROS],
    ];

    const byDayRows = [
      ['day', 'paid_orders', 'canceled_orders', 'gross', 'canceled', 'net'],
      ...dre.byDay.map((row) => [row.day, row.paidOrders, row.canceledOrders, row.gross, row.canceled, row.net]),
    ];

    const ticketRows = [
      ['ticket_name', 'category', 'quantity', 'gross'],
      ...dre.topTickets.map((row) => [row.ticketName, row.category, row.quantity, row.gross]),
    ];

    const sections = [
      '# summary',
      ...summaryRows.map((row) => row.map(csvEscape).join(',')),
      '',
      '# payment_mix',
      ...paymentRows.map((row) => row.map(csvEscape).join(',')),
      '',
      '# by_day',
      ...byDayRows.map((row) => row.map(csvEscape).join(',')),
      '',
      '# top_tickets',
      ...ticketRows.map((row) => row.map(csvEscape).join(',')),
    ];

    const csv = sections.join('\n');
    const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
    reply.header('Content-Type', 'text/csv; charset=utf-8');
    reply.header('Content-Disposition', `attachment; filename="financeiro_dre_${stamp}.csv"`);
    return reply.send(csv);
  } catch (error) {
    server.log.error({ error }, 'Erro ao exportar DRE CSV');
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// POST /financeiro/dre/snapshot/daily - Gera snapshot diario (upsert por data)
server.post('/financeiro/dre/snapshot/daily', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const body = (request.body || {}) as {
    date?: string;
    pixFeeRate?: string;
    debitFeeRate?: string;
    creditFeeRate?: string;
    cashFeeRate?: string;
    fixedCost?: string;
  };

  try {
    await ensureFinanceiroDreSnapshotsTable();
    const snapshotDate = body.date?.trim() || new Date().toISOString().slice(0, 10);
    const dre = await persistFinanceiroDreSnapshot(snapshotDate, {
      pixFeeRate: body.pixFeeRate,
      debitFeeRate: body.debitFeeRate,
      creditFeeRate: body.creditFeeRate,
      cashFeeRate: body.cashFeeRate,
      fixedCost: body.fixedCost,
    });

    return reply.status(200).send({
      message: `Snapshot DRE salvo para ${snapshotDate}`,
      snapshotDate,
      summary: dre.summary,
      generatedAt: dre.generatedAt,
    });
  } catch (error) {
    server.log.error({ error }, 'Erro ao gerar snapshot diario DRE');
    const message = error instanceof Error ? error.message : 'Erro desconhecido ao gerar snapshot diario';
    return reply.status(500).send({
      error: message,
      route: '/financeiro/dre/snapshot/daily',
    });
  }
});

// GET /financeiro/dre/snapshot/scheduler-status - Status do scheduler automatico
server.get('/financeiro/dre/snapshot/scheduler-status', { preHandler: [authenticateToken, requireAdmin] }, async (_request, reply) => {
  const enabledRaw = (process.env.DRE_SNAPSHOT_SCHEDULER_ENABLED || 'true').trim().toLowerCase();
  const enabled = enabledRaw !== 'false' && enabledRaw !== '0' && enabledRaw !== 'off';
  const schedule = parseScheduleTime(process.env.DRE_SNAPSHOT_SCHEDULE_LOCAL || '23:55');

  return reply.status(200).send({
    enabled,
    scheduleLocal: `${String(schedule.hour).padStart(2, '0')}:${String(schedule.minute).padStart(2, '0')}`,
    nextRunAt: dreSnapshotSchedulerNextRunAt?.toISOString() || null,
    fixedCost: process.env.DRE_SNAPSHOT_FIXED_COST || null,
    rates: {
      pixFeeRate: process.env.DRE_SNAPSHOT_PIX_FEE_RATE || null,
      debitFeeRate: process.env.DRE_SNAPSHOT_DEBIT_FEE_RATE || null,
      creditFeeRate: process.env.DRE_SNAPSHOT_CREDIT_FEE_RATE || null,
      cashFeeRate: process.env.DRE_SNAPSHOT_CASH_FEE_RATE || null,
    },
  });
});

// POST /financeiro/dre/snapshot/backfill - Backfill de snapshots diarios
server.post('/financeiro/dre/snapshot/backfill', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const body = (request.body || {}) as {
    startDate: string;
    endDate: string;
    pixFeeRate?: string;
    debitFeeRate?: string;
    creditFeeRate?: string;
    cashFeeRate?: string;
    fixedCost?: string;
  };

  if (!body.startDate || !body.endDate) {
    return reply.status(400).send({ error: 'startDate e endDate sao obrigatorios' });
  }

  try {
    await ensureFinanceiroDreSnapshotsTable();
    const start = parseDateOnlyLocal(body.startDate);
    const end = parseDateOnlyLocal(body.endDate);
    start.setHours(0, 0, 0, 0);
    end.setHours(0, 0, 0, 0);

    if (end < start) {
      return reply.status(400).send({ error: 'endDate deve ser maior ou igual a startDate' });
    }

    const days = Math.floor((end.getTime() - start.getTime()) / (24 * 60 * 60 * 1000)) + 1;
    if (days > 120) {
      return reply.status(400).send({ error: 'Intervalo maximo de backfill e 120 dias por execucao' });
    }

    const results: Array<{ snapshotDate: string; netRevenue: number; netOperationalResult: number }> = [];
    const cursor = new Date(start);

    while (cursor <= end) {
      const day = cursor.toISOString().slice(0, 10);
      const dre = await persistFinanceiroDreSnapshot(day, {
        pixFeeRate: body.pixFeeRate,
        debitFeeRate: body.debitFeeRate,
        creditFeeRate: body.creditFeeRate,
        cashFeeRate: body.cashFeeRate,
        fixedCost: body.fixedCost,
      });

      results.push({
        snapshotDate: day,
        netRevenue: dre.summary.netRevenue,
        netOperationalResult: dre.summary.netOperationalResult,
      });
      cursor.setDate(cursor.getDate() + 1);
    }

    return reply.status(200).send({
      message: `Backfill concluido (${results.length} dias)`,
      totalDays: results.length,
      results,
    });
  } catch (error) {
    server.log.error({ error }, 'Erro no backfill de snapshots DRE');
    const message = error instanceof Error ? error.message : 'Erro desconhecido no backfill de snapshots';
    return reply.status(500).send({
      error: message,
      route: '/financeiro/dre/snapshot/backfill',
    });
  }
});

// GET /financeiro/dre/snapshots - Historico de snapshots diarios
server.get('/financeiro/dre/snapshots', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const query = request.query as {
    startDate?: string;
    endDate?: string;
    limit?: string;
  };

  try {
    await ensureFinanceiroDreSnapshotsTable();
    const rows = await listFinanceiroDreSnapshots(query);
    return reply.status(200).send({
      total: rows.length,
      rows,
    });
  } catch (error) {
    server.log.error({ error }, 'Erro ao consultar historico de snapshots DRE');
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// GET /financeiro/contas - Listagem de contas a pagar/receber
server.get('/financeiro/contas/receber', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const qs = buildFinanceiroKindScopedQuery((request.query || {}) as Record<string, unknown>, 'RECEBER');
  return reply.redirect(`/financeiro/contas?${qs}`, 302);
});

server.get('/financeiro/contas/pagar', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const qs = buildFinanceiroKindScopedQuery((request.query || {}) as Record<string, unknown>, 'PAGAR');
  return reply.redirect(`/financeiro/contas?${qs}`, 302);
});

server.get('/financeiro/contas', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const query = request.query as {
    kind?: string;
    status?: string;
    startDate?: string;
    endDate?: string;
    search?: string;
    limit?: string;
  };

  try {
    await ensureFinanceiroEstruturaTables();
    await ensureFinanceiroCategoriasTable();
    await syncFinanceiroOverdueStatuses();
    const kind = normalizeContaKind(query.kind);
    const status = query.status ? normalizeContaStatus(query.status) : null;
    const search = (query.search || '').trim().toLowerCase();
    const startDate = query.startDate ? parseDateOnlyLocal(query.startDate) : parseDateOnlyLocal(new Date().toISOString().slice(0, 10));
    const endDate = query.endDate ? parseDateOnlyLocal(query.endDate) : parseDateOnlyLocal(new Date().toISOString().slice(0, 10));
    const limit = Math.max(1, Math.min(300, Number(query.limit || 120)));

    startDate.setHours(0, 0, 0, 0);
    endDate.setHours(23, 59, 59, 999);

    const rows = await prisma.$queryRawUnsafe<FinanceiroContaRow[]>(
      `
      SELECT
        id, kind, description, counterparty, category, status,
        amount, due_date, paid_at, paid_amount, account_id, cost_center_id, source_type, source_id,
        notes, created_by, created_at, updated_at
      FROM financeiro_contas
      WHERE due_date BETWEEN $1::date AND $2::date
        AND ($3::text IS NULL OR kind = $3::text)
        AND ($4::text IS NULL OR status = $4::text)
        AND (
          $5::text = ''
          OR LOWER(description) LIKE ('%' || $5::text || '%')
          OR LOWER(COALESCE(counterparty, '')) LIKE ('%' || $5::text || '%')
          OR LOWER(COALESCE(category, '')) LIKE ('%' || $5::text || '%')
        )
      ORDER BY due_date ASC, created_at DESC
      LIMIT $6::int
      `,
      startDate.toISOString().slice(0, 10),
      endDate.toISOString().slice(0, 10),
      kind,
      status,
      search,
      limit
    );

    const normalized = rows.map((row) => ({
      id: row.id,
      kind: row.kind,
      description: row.description,
      counterparty: row.counterparty,
      category: row.category,
      status: row.status,
      amount: toNumber(row.amount),
      dueDate: row.due_date.toISOString().slice(0, 10),
      paidAt: row.paid_at ? row.paid_at.toISOString() : null,
      paidAmount: row.paid_amount !== null ? toNumber(row.paid_amount) : null,
      accountId: row.account_id,
      costCenterId: row.cost_center_id,
      sourceType: row.source_type || 'MANUAL',
      sourceId: row.source_id,
      notes: row.notes,
      createdBy: row.created_by,
      createdAt: row.created_at.toISOString(),
      updatedAt: row.updated_at.toISOString(),
    }));

    const totals = normalized.reduce(
      (acc, row) => {
        const isOutstanding = row.status === 'ABERTO' || row.status === 'VENCIDO';
        if (isOutstanding && row.kind === 'RECEBER') acc.receber += row.amount;
        if (isOutstanding && row.kind === 'PAGAR') acc.pagar += row.amount;
        if (row.status === 'ABERTO') acc.aberto += row.amount;
        if (row.status === 'PAGO') acc.pago += row.paidAmount ?? row.amount;
        if (row.status === 'VENCIDO') acc.vencido += row.amount;
        return acc;
      },
      { receber: 0, pagar: 0, aberto: 0, pago: 0, vencido: 0 }
    );

    return reply.status(200).send({
      period: {
        start: startDate.toISOString().slice(0, 10),
        end: endDate.toISOString().slice(0, 10),
      },
      totals,
      rows: normalized,
    });
  } catch (error) {
    server.log.error({ error }, 'Erro ao listar contas financeiras');
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// GET /financeiro/contas/resumo - Resumo executivo de contas com aging de vencimento
server.get('/financeiro/contas/receber/resumo', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const qs = buildFinanceiroKindScopedQuery((request.query || {}) as Record<string, unknown>, 'RECEBER');
  return reply.redirect(`/financeiro/contas/resumo?${qs}`, 302);
});

server.get('/financeiro/contas/pagar/resumo', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const qs = buildFinanceiroKindScopedQuery((request.query || {}) as Record<string, unknown>, 'PAGAR');
  return reply.redirect(`/financeiro/contas/resumo?${qs}`, 302);
});

server.get('/financeiro/contas/resumo', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const query = request.query as {
    kind?: string;
    status?: string;
    startDate?: string;
    endDate?: string;
    search?: string;
    limit?: string;
  };

  try {
    await ensureFinanceiroEstruturaTables();
    await ensureFinanceiroCategoriasTable();
    await syncFinanceiroOverdueStatuses();

    const kind = normalizeContaKind(query.kind);
    const status = query.status ? normalizeContaStatus(query.status) : null;
    const search = (query.search || '').trim().toLowerCase();
    const startDate = query.startDate ? parseDateOnlyLocal(query.startDate) : parseDateOnlyLocal(new Date().toISOString().slice(0, 10));
    const endDate = query.endDate ? parseDateOnlyLocal(query.endDate) : parseDateOnlyLocal(new Date().toISOString().slice(0, 10));
    const limit = Math.max(1, Math.min(3000, Number(query.limit || 1500)));

    startDate.setHours(0, 0, 0, 0);
    endDate.setHours(23, 59, 59, 999);

    const rows = await prisma.$queryRawUnsafe<FinanceiroContaRow[]>(
      `
      SELECT
        id, kind, description, counterparty, category, status,
        amount, due_date, paid_at, paid_amount, account_id, cost_center_id, source_type, source_id,
        notes, created_by, created_at, updated_at
      FROM financeiro_contas
      WHERE due_date BETWEEN $1::date AND $2::date
        AND ($3::text IS NULL OR kind = $3::text)
        AND ($4::text IS NULL OR status = $4::text)
        AND (
          $5::text = ''
          OR LOWER(description) LIKE ('%' || $5::text || '%')
          OR LOWER(COALESCE(counterparty, '')) LIKE ('%' || $5::text || '%')
          OR LOWER(COALESCE(category, '')) LIKE ('%' || $5::text || '%')
        )
      ORDER BY due_date ASC, created_at DESC
      LIMIT $6::int
      `,
      startDate.toISOString().slice(0, 10),
      endDate.toISOString().slice(0, 10),
      kind,
      status,
      search,
      limit
    );

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const bucketTemplate = {
      current: 0,
      overdue_1_30: 0,
      overdue_31_60: 0,
      overdue_61_90: 0,
      overdue_90_plus: 0,
    };

    const summary = {
      counts: {
        total: 0,
        receber: 0,
        pagar: 0,
        aberto: 0,
        pago: 0,
        vencido: 0,
        cancelado: 0,
      },
      amounts: {
        outstandingReceber: 0,
        outstandingPagar: 0,
        overdueReceber: 0,
        overduePagar: 0,
        paidReceber: 0,
        paidPagar: 0,
      },
      aging: {
        receber: { ...bucketTemplate },
        pagar: { ...bucketTemplate },
      },
      dueWindow: {
        next7DaysReceber: 0,
        next7DaysPagar: 0,
      },
      topCategories: [] as Array<{ category: string; amount: number }>,
    };

    const categoryTotals = new Map<string, number>();
    const next7 = new Date(today);
    next7.setDate(today.getDate() + 7);

    for (const row of rows) {
      const amount = toNumber(row.amount);
      const paidAmount = row.paid_amount !== null ? toNumber(row.paid_amount) : amount;
      const isOutstanding = row.status === 'ABERTO' || row.status === 'VENCIDO';
      const rowKind = row.kind === 'PAGAR' ? 'pagar' : 'receber';

      summary.counts.total += 1;
      summary.counts[rowKind] += 1;
      if (row.status === 'ABERTO') summary.counts.aberto += 1;
      if (row.status === 'PAGO') summary.counts.pago += 1;
      if (row.status === 'VENCIDO') summary.counts.vencido += 1;
      if (row.status === 'CANCELADO') summary.counts.cancelado += 1;

      if (isOutstanding) {
        if (row.kind === 'RECEBER') summary.amounts.outstandingReceber += amount;
        if (row.kind === 'PAGAR') summary.amounts.outstandingPagar += amount;

        const due = new Date(row.due_date);
        due.setHours(0, 0, 0, 0);
        const diffDays = Math.floor((today.getTime() - due.getTime()) / (24 * 60 * 60 * 1000));

        let agingBucket: keyof typeof bucketTemplate = 'current';
        if (diffDays > 90) agingBucket = 'overdue_90_plus';
        else if (diffDays > 60) agingBucket = 'overdue_61_90';
        else if (diffDays > 30) agingBucket = 'overdue_31_60';
        else if (diffDays > 0) agingBucket = 'overdue_1_30';

        summary.aging[rowKind][agingBucket] += amount;

        if (diffDays > 0) {
          if (row.kind === 'RECEBER') summary.amounts.overdueReceber += amount;
          if (row.kind === 'PAGAR') summary.amounts.overduePagar += amount;
        } else if (due >= today && due <= next7) {
          if (row.kind === 'RECEBER') summary.dueWindow.next7DaysReceber += amount;
          if (row.kind === 'PAGAR') summary.dueWindow.next7DaysPagar += amount;
        }

        const category = (row.category || 'Sem categoria').trim() || 'Sem categoria';
        categoryTotals.set(category, (categoryTotals.get(category) || 0) + amount);
      }

      if (row.status === 'PAGO') {
        if (row.kind === 'RECEBER') summary.amounts.paidReceber += paidAmount;
        if (row.kind === 'PAGAR') summary.amounts.paidPagar += paidAmount;
      }
    }

    summary.topCategories = [...categoryTotals.entries()]
      .map(([category, amount]) => ({ category, amount: Number(amount.toFixed(2)) }))
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 8);

    summary.amounts.outstandingReceber = Number(summary.amounts.outstandingReceber.toFixed(2));
    summary.amounts.outstandingPagar = Number(summary.amounts.outstandingPagar.toFixed(2));
    summary.amounts.overdueReceber = Number(summary.amounts.overdueReceber.toFixed(2));
    summary.amounts.overduePagar = Number(summary.amounts.overduePagar.toFixed(2));
    summary.amounts.paidReceber = Number(summary.amounts.paidReceber.toFixed(2));
    summary.amounts.paidPagar = Number(summary.amounts.paidPagar.toFixed(2));
    summary.dueWindow.next7DaysReceber = Number(summary.dueWindow.next7DaysReceber.toFixed(2));
    summary.dueWindow.next7DaysPagar = Number(summary.dueWindow.next7DaysPagar.toFixed(2));

    (['receber', 'pagar'] as const).forEach((kindKey) => {
      (Object.keys(summary.aging[kindKey]) as Array<keyof typeof bucketTemplate>).forEach((bucket) => {
        summary.aging[kindKey][bucket] = Number(summary.aging[kindKey][bucket].toFixed(2));
      });
    });

    return reply.status(200).send({
      period: {
        start: startDate.toISOString().slice(0, 10),
        end: endDate.toISOString().slice(0, 10),
      },
      summary,
    });
  } catch (error) {
    server.log.error({ error }, 'Erro ao gerar resumo financeiro de contas');
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// GET /financeiro/contas/export.csv - Exporta contas filtradas em CSV
server.get('/financeiro/contas/receber/export.csv', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const qs = buildFinanceiroKindScopedQuery((request.query || {}) as Record<string, unknown>, 'RECEBER');
  return reply.redirect(`/financeiro/contas/export.csv?${qs}`, 302);
});

server.get('/financeiro/contas/pagar/export.csv', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const qs = buildFinanceiroKindScopedQuery((request.query || {}) as Record<string, unknown>, 'PAGAR');
  return reply.redirect(`/financeiro/contas/export.csv?${qs}`, 302);
});

server.get('/financeiro/contas/export.csv', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const query = request.query as {
    kind?: string;
    status?: string;
    startDate?: string;
    endDate?: string;
    search?: string;
    limit?: string;
  };

  try {
    await ensureFinanceiroEstruturaTables();
    await ensureFinanceiroCategoriasTable();
    await syncFinanceiroOverdueStatuses();

    const kind = normalizeContaKind(query.kind);
    const status = query.status ? normalizeContaStatus(query.status) : null;
    const search = (query.search || '').trim().toLowerCase();
    const startDate = query.startDate ? parseDateOnlyLocal(query.startDate) : parseDateOnlyLocal(new Date().toISOString().slice(0, 10));
    const endDate = query.endDate ? parseDateOnlyLocal(query.endDate) : parseDateOnlyLocal(new Date().toISOString().slice(0, 10));
    const limit = Math.max(1, Math.min(8000, Number(query.limit || 3000)));

    startDate.setHours(0, 0, 0, 0);
    endDate.setHours(23, 59, 59, 999);

    const rows = await prisma.$queryRawUnsafe<FinanceiroContaRow[]>(
      `
      SELECT
        id, kind, description, counterparty, category, status,
        amount, due_date, paid_at, paid_amount, account_id, cost_center_id, source_type, source_id,
        notes, created_by, created_at, updated_at
      FROM financeiro_contas
      WHERE due_date BETWEEN $1::date AND $2::date
        AND ($3::text IS NULL OR kind = $3::text)
        AND ($4::text IS NULL OR status = $4::text)
        AND (
          $5::text = ''
          OR LOWER(description) LIKE ('%' || $5::text || '%')
          OR LOWER(COALESCE(counterparty, '')) LIKE ('%' || $5::text || '%')
          OR LOWER(COALESCE(category, '')) LIKE ('%' || $5::text || '%')
        )
      ORDER BY due_date ASC, created_at DESC
      LIMIT $6::int
      `,
      startDate.toISOString().slice(0, 10),
      endDate.toISOString().slice(0, 10),
      kind,
      status,
      search,
      limit
    );

    const header = [
      'id',
      'kind',
      'description',
      'counterparty',
      'category',
      'status',
      'amount',
      'due_date',
      'paid_at',
      'paid_amount',
      'account_id',
      'cost_center_id',
      'source_type',
      'source_id',
      'notes',
      'created_by',
      'created_at',
      'updated_at',
    ];

    const lines = [
      header.join(','),
      ...rows.map((row) =>
        [
          row.id,
          row.kind,
          row.description,
          row.counterparty || '',
          row.category || '',
          row.status,
          toNumber(row.amount).toFixed(2),
          row.due_date.toISOString().slice(0, 10),
          row.paid_at ? row.paid_at.toISOString() : '',
          row.paid_amount !== null ? toNumber(row.paid_amount).toFixed(2) : '',
          row.account_id || '',
          row.cost_center_id || '',
          row.source_type || 'MANUAL',
          row.source_id || '',
          row.notes || '',
          row.created_by || '',
          row.created_at.toISOString(),
          row.updated_at.toISOString(),
        ]
          .map(csvEscape)
          .join(',')
      ),
    ];

    const csv = lines.join('\n');
    const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
    reply.header('Content-Type', 'text/csv; charset=utf-8');
    reply.header('Content-Disposition', `attachment; filename="financeiro_contas_${stamp}.csv"`);
    return reply.send(csv);
  } catch (error) {
    server.log.error({ error }, 'Erro ao exportar contas CSV');
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// PATCH /financeiro/contas/:id - Atualiza dados base da conta
server.patch('/financeiro/contas/:id', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const params = request.params as { id: string };
  const body = (request.body || {}) as {
    kind?: string;
    description?: string;
    counterparty?: string;
    category?: string;
    amount?: number | string;
    dueDate?: string;
    accountId?: string | null;
    costCenterId?: string | null;
    notes?: string;
  };

  try {
    await ensureFinanceiroEstruturaTables();
    const existing = await prisma.$queryRawUnsafe<FinanceiroContaRow[]>(
      `
        SELECT
          id, kind, description, counterparty, category, status,
          amount, due_date, paid_at, paid_amount, account_id, cost_center_id, source_type, source_id,
          notes, created_by, created_at, updated_at
        FROM financeiro_contas
        WHERE id = $1
        LIMIT 1
      `,
      params.id
    );
    if (!existing[0]) return reply.status(404).send({ error: 'Conta nao encontrada' });
    if (existing[0].status === 'PAGO') {
      return reply.status(409).send({ error: 'Conta paga deve ser ajustada via estorno/reabertura antes de edicao.' });
    }

    const nextKind = body.kind ? normalizeContaKind(body.kind) : (existing[0].kind as FinanceiroContaKind);
    if (!nextKind) return reply.status(400).send({ error: 'kind invalido (RECEBER ou PAGAR)' });

    const nextDescription = body.description !== undefined ? body.description.trim() : existing[0].description;
    if (!nextDescription) return reply.status(400).send({ error: 'description nao pode ficar vazio' });

    const nextAmount = body.amount !== undefined
      ? parseMoneyValue(body.amount, NaN)
      : toNumber(existing[0].amount);
    if (!Number.isFinite(nextAmount) || nextAmount <= 0) {
      return reply.status(400).send({ error: 'amount deve ser maior que zero' });
    }

    const nextDueDate = body.dueDate?.trim()
      ? parseDateOnlyLocal(body.dueDate.trim()).toISOString().slice(0, 10)
      : existing[0].due_date.toISOString().slice(0, 10);
    await assertFinanceMonthOpen(parseDateOnlyLocal(nextDueDate), 'Edição de conta');

    const nextCounterparty = body.counterparty !== undefined ? body.counterparty.trim() || null : existing[0].counterparty;
    const nextCategory = body.category !== undefined ? body.category.trim() || null : existing[0].category;
    const nextAccountId = body.accountId !== undefined ? (body.accountId || '').trim() || null : existing[0].account_id;
    const nextCostCenterId = body.costCenterId !== undefined ? (body.costCenterId || '').trim() || null : existing[0].cost_center_id;
    const nextNotes = body.notes !== undefined ? body.notes.trim() || null : existing[0].notes;
    await validateFinanceiroStructureRefs(nextAccountId, nextCostCenterId);
    const normalizedCategory = await validateFinanceiroCategoryRef(nextCategory);

    await prisma.$executeRawUnsafe(
      `
      UPDATE financeiro_contas
      SET kind = $2,
          description = $3,
          counterparty = $4,
          category = $5,
          amount = $6,
          due_date = $7::date,
          account_id = $8,
          cost_center_id = $9,
          notes = $10,
          updated_at = NOW()
      WHERE id = $1
      `,
      params.id,
      nextKind,
      nextDescription,
      nextCounterparty,
      normalizedCategory,
      Number(nextAmount.toFixed(2)),
      nextDueDate,
      nextAccountId,
      nextCostCenterId,
      nextNotes
    );

    await syncFinanceiroOverdueStatuses();
    await auditRequest(request, {
      action: 'FINANCEIRO_CONTA_UPDATE',
      entityType: 'FINANCEIRO_CONTA',
      entityId: params.id,
      details: {
        kind: nextKind,
        amount: Number(nextAmount.toFixed(2)),
        dueDate: nextDueDate,
      },
    });
    return reply.status(200).send({ message: 'Conta atualizada com sucesso' });
  } catch (error) {
    await auditRequest(request, {
      action: 'FINANCEIRO_CONTA_UPDATE',
      entityType: 'FINANCEIRO_CONTA',
      entityId: params.id,
      status: 'FAILURE',
      details: { error: (error as Error).message },
    });
    server.log.error({ error }, 'Erro ao atualizar conta financeira');
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// POST /financeiro/contas - Cadastra conta a pagar/receber
server.post('/financeiro/contas', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const body = (request.body || {}) as {
    kind: string;
    description: string;
    counterparty?: string;
    category?: string;
    amount: number | string;
    dueDate: string;
    accountId?: string | null;
    costCenterId?: string | null;
    notes?: string;
  };

  const kind = normalizeContaKind(body.kind);
  const description = (body.description || '').trim();
  const dueDate = (body.dueDate || '').trim();
  const amount = parseMoneyValue(body.amount, NaN);

  if (!kind) return reply.status(400).send({ error: 'kind deve ser RECEBER ou PAGAR' });
  if (!description) return reply.status(400).send({ error: 'description e obrigatorio' });
  if (!dueDate) return reply.status(400).send({ error: 'dueDate e obrigatorio (YYYY-MM-DD)' });
  if (!Number.isFinite(amount) || amount <= 0) return reply.status(400).send({ error: 'amount deve ser maior que zero' });

  try {
    await ensureFinanceiroEstruturaTables();
    const id = `conta_${crypto.randomUUID().slice(0, 12)}`;
    const createdBy = request.user?.userId || null;
    const parsedDueDate = parseDateOnlyLocal(dueDate);
    await assertFinanceMonthOpen(parsedDueDate, 'Cadastro de conta');
    const accountId = (body.accountId || '').trim() || null;
    const costCenterId = (body.costCenterId || '').trim() || null;
    await validateFinanceiroStructureRefs(accountId, costCenterId);
    const normalizedCategory = await validateFinanceiroCategoryRef(body.category?.trim() || null);

    await prisma.$executeRawUnsafe(
      `
      INSERT INTO financeiro_contas (
        id, kind, description, counterparty, category, status, amount, due_date,
        account_id, cost_center_id, source_type, source_id, notes, created_by, updated_at
      )
      VALUES ($1, $2, $3, $4, $5, 'ABERTO', $6, $7::date, $8, $9, 'MANUAL', NULL, $10, $11, NOW())
      `,
      id,
      kind,
      description,
      body.counterparty?.trim() || null,
      normalizedCategory,
      Number(amount.toFixed(2)),
      parsedDueDate.toISOString().slice(0, 10),
      accountId,
      costCenterId,
      body.notes?.trim() || null,
      createdBy
    );

    await auditRequest(request, {
      action: 'FINANCEIRO_CONTA_CREATE',
      entityType: 'FINANCEIRO_CONTA',
      entityId: id,
      details: {
        kind,
        description,
        amount: Number(amount.toFixed(2)),
        dueDate: parsedDueDate.toISOString().slice(0, 10),
      },
    });

    return reply.status(201).send({
      message: 'Conta cadastrada com sucesso',
      id,
    });
  } catch (error) {
    await auditRequest(request, {
      action: 'FINANCEIRO_CONTA_CREATE',
      entityType: 'FINANCEIRO_CONTA',
      status: 'FAILURE',
      details: { description, kind, amount, dueDate, error: (error as Error).message },
    });
    server.log.error({ error }, 'Erro ao cadastrar conta financeira');
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// PATCH /financeiro/contas/:id/pay - Baixa de conta
server.patch('/financeiro/contas/:id/pay', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const params = request.params as { id: string };
  const body = (request.body || {}) as {
    paidAmount?: number | string;
    paidAt?: string;
  };
  const paidAmount = body.paidAmount !== undefined ? parseMoneyValue(body.paidAmount, NaN) : null;
  const paidAt = body.paidAt?.trim() || new Date().toISOString();

  try {
    await ensureFinanceiroEstruturaTables();
    const existing = await prisma.$queryRawUnsafe<FinanceiroContaRow[]>(
      `SELECT id, amount, status, source_type, source_id FROM financeiro_contas WHERE id = $1 LIMIT 1`,
      params.id
    );
    if (!existing[0]) return reply.status(404).send({ error: 'Conta nao encontrada' });

    if (existing[0].status === 'CANCELADO') {
      return reply.status(409).send({ error: 'Conta cancelada nao pode ser baixada' });
    }

    const normalizedPaid = Number(((paidAmount ?? toNumber(existing[0].amount))).toFixed(2));
    if (!Number.isFinite(normalizedPaid) || normalizedPaid <= 0) {
      return reply.status(400).send({ error: 'paidAmount invalido' });
    }
    const paidAtDate = new Date(paidAt);
    if (Number.isNaN(paidAtDate.getTime())) {
      return reply.status(400).send({ error: 'paidAt invalido' });
    }
    await assertFinanceMonthOpen(paidAtDate, 'Baixa de conta');

    await prisma.$executeRawUnsafe(
      `
      UPDATE financeiro_contas
      SET status = 'PAGO',
          paid_at = $2::timestamptz,
          paid_amount = $3,
          updated_at = NOW()
      WHERE id = $1
      `,
      params.id,
      paidAtDate.toISOString(),
      normalizedPaid
    );

    if (existing[0].source_type === 'LANCAMENTO_MANUAL' && existing[0].source_id) {
      await prisma.$executeRawUnsafe(
        `
        UPDATE financeiro_lancamentos
        SET status = 'PAGO', updated_at = NOW()
        WHERE id = $1
        `,
        existing[0].source_id
      );
    }

    await auditRequest(request, {
      action: 'FINANCEIRO_CONTA_PAY',
      entityType: 'FINANCEIRO_CONTA',
      entityId: params.id,
      details: {
        paidAmount: normalizedPaid,
        paidAt: paidAtDate.toISOString(),
      },
    });

    return reply.status(200).send({ message: 'Conta baixada com sucesso' });
  } catch (error) {
    await auditRequest(request, {
      action: 'FINANCEIRO_CONTA_PAY',
      entityType: 'FINANCEIRO_CONTA',
      entityId: params.id,
      status: 'FAILURE',
      details: { error: (error as Error).message },
    });
    server.log.error({ error }, 'Erro ao baixar conta financeira');
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// PATCH /financeiro/contas/:id/status - Atualiza status manual
server.patch('/financeiro/contas/:id/status', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const params = request.params as { id: string };
  const body = (request.body || {}) as { status?: string };
  const status = normalizeContaStatus(body.status);

  if (status === 'PAGO') {
    return reply.status(400).send({ error: 'Para status PAGO utilize /financeiro/contas/:id/pay' });
  }

  try {
    await ensureFinanceiroEstruturaTables();
    const existing = await prisma.$queryRawUnsafe<Array<{ id: string; source_type: string | null; source_id: string | null }>>(
      `SELECT id, source_type, source_id FROM financeiro_contas WHERE id = $1 LIMIT 1`,
      params.id
    );
    if (!existing[0]) return reply.status(404).send({ error: 'Conta nao encontrada' });
    const ref = await prisma.$queryRawUnsafe<Array<{ due_date: Date }>>(
      `SELECT due_date FROM financeiro_contas WHERE id = $1 LIMIT 1`,
      params.id
    );
    if (ref[0]) {
      await assertFinanceMonthOpen(ref[0].due_date, 'Atualização de status');
    }

    await prisma.$executeRawUnsafe(
      `
      UPDATE financeiro_contas
      SET status = $2, updated_at = NOW()
      WHERE id = $1
      `,
      params.id,
      status
    );

    if (existing[0].source_type === 'LANCAMENTO_MANUAL' && existing[0].source_id) {
      await prisma.$executeRawUnsafe(
        `
        UPDATE financeiro_lancamentos
        SET status = $2, updated_at = NOW()
        WHERE id = $1
        `,
        existing[0].source_id,
        status
      );
    }

    await auditRequest(request, {
      action: 'FINANCEIRO_CONTA_STATUS_UPDATE',
      entityType: 'FINANCEIRO_CONTA',
      entityId: params.id,
      details: { status },
    });

    return reply.status(200).send({ message: 'Status da conta atualizado' });
  } catch (error) {
    await auditRequest(request, {
      action: 'FINANCEIRO_CONTA_STATUS_UPDATE',
      entityType: 'FINANCEIRO_CONTA',
      entityId: params.id,
      status: 'FAILURE',
      details: { status, error: (error as Error).message },
    });
    server.log.error({ error }, 'Erro ao atualizar status da conta');
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// GET /financeiro/fluxo-caixa - Fluxo de caixa diario (realizado + projetado)
server.get('/financeiro/fluxo-caixa', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const query = request.query as { startDate?: string; endDate?: string; includeEmpty?: string };
  const start = query.startDate ? parseDateOnlyLocal(query.startDate) : parseDateOnlyLocal(new Date().toISOString().slice(0, 10));
  const end = query.endDate ? parseDateOnlyLocal(query.endDate) : parseDateOnlyLocal(new Date().toISOString().slice(0, 10));
  start.setHours(0, 0, 0, 0);
  end.setHours(23, 59, 59, 999);

  if (end < start) {
    return reply.status(400).send({ error: 'endDate deve ser maior ou igual a startDate' });
  }

  const days = Math.floor((end.getTime() - start.getTime()) / (24 * 60 * 60 * 1000)) + 1;
  if (days > 180) {
    return reply.status(400).send({ error: 'Janela maxima do fluxo de caixa: 180 dias' });
  }

  try {
    await ensureFinanceiroEstruturaTables();

    const paidOrdersByDay = await prisma.$queryRawUnsafe<Array<{ day: Date; amount: string | number }>>(
      `
      SELECT DATE(created_at) AS day, COALESCE(SUM(amount), 0)::numeric(14,2) AS amount
      FROM payment_orchestrations
      WHERE lifecycle_state = 'COMPLETED'
        AND created_at BETWEEN $1::timestamptz AND $2::timestamptz
      GROUP BY DATE(created_at)
      `,
      start.toISOString(),
      end.toISOString()
    );

    // Fallback para vendas pagas legadas/alternativas que não geraram payment_orchestrations.
    // Evita fluxo zerado quando existem pedidos pagos no período.
    const paidOrdersFallbackByDay = await prisma.$queryRawUnsafe<Array<{ day: Date; amount: string | number }>>(
      `
      SELECT DATE(o."updatedAt") AS day, COALESCE(SUM(o.total), 0)::numeric(14,2) AS amount
      FROM "Order" o
      LEFT JOIN payment_orchestrations po
        ON po.order_id = o.id
       AND po.lifecycle_state = 'COMPLETED'
      WHERE o.status = 'PAID'
        AND po.transaction_id IS NULL
        AND o."updatedAt" BETWEEN $1::timestamptz AND $2::timestamptz
      GROUP BY DATE(o."updatedAt")
      `,
      start.toISOString(),
      end.toISOString()
    );

    const ticketSalesByDay = await prisma.$queryRawUnsafe<Array<{
      day: Date;
      amount: string | number;
      orders_count: string | number;
      tickets_sold: string | number;
    }>>(
      `
      WITH ticket_orders AS (
        SELECT
          o.id,
          o."createdAt",
          COALESCE(SUM(oi.price * oi.quantity), 0)::numeric(14,2) AS ticket_amount,
          COALESCE(SUM(oi.quantity), 0)::int AS tickets_sold
        FROM "Order" o
        JOIN "OrderItem" oi ON oi."orderId" = o.id
        WHERE o.status = 'PAID'
          AND oi."ticketId" IS NOT NULL
          AND o."createdAt" BETWEEN $1::timestamptz AND $2::timestamptz
        GROUP BY o.id, o."createdAt"
      )
      SELECT
        DATE("createdAt") AS day,
        COALESCE(SUM(ticket_amount), 0)::numeric(14,2) AS amount,
        COUNT(*)::int AS orders_count,
        COALESCE(SUM(tickets_sold), 0)::int AS tickets_sold
      FROM ticket_orders
      GROUP BY DATE("createdAt")
      `,
      start.toISOString(),
      end.toISOString()
    );

    const contasPaidByDay = await prisma.$queryRawUnsafe<Array<{ day: Date; inflow: string | number; outflow: string | number }>>(
      `
      SELECT
        DATE(paid_at) AS day,
        COALESCE(SUM(CASE WHEN kind = 'RECEBER' THEN COALESCE(paid_amount, amount) ELSE 0 END), 0)::numeric(14,2) AS inflow,
        COALESCE(SUM(CASE WHEN kind = 'PAGAR' THEN COALESCE(paid_amount, amount) ELSE 0 END), 0)::numeric(14,2) AS outflow
      FROM financeiro_contas
      WHERE status = 'PAGO'
        AND paid_at IS NOT NULL
        AND paid_at BETWEEN $1::timestamptz AND $2::timestamptz
      GROUP BY DATE(paid_at)
      `,
      start.toISOString(),
      end.toISOString()
    );

    const contasProjectedByDay = await prisma.$queryRawUnsafe<Array<{ day: Date; inflow: string | number; outflow: string | number }>>(
      `
      SELECT
        due_date AS day,
        COALESCE(SUM(CASE WHEN kind = 'RECEBER' THEN amount ELSE 0 END), 0)::numeric(14,2) AS inflow,
        COALESCE(SUM(CASE WHEN kind = 'PAGAR' THEN amount ELSE 0 END), 0)::numeric(14,2) AS outflow
      FROM financeiro_contas
      WHERE status IN ('ABERTO', 'VENCIDO')
        AND due_date BETWEEN $1::date AND $2::date
      GROUP BY due_date
      `,
      start.toISOString().slice(0, 10),
      end.toISOString().slice(0, 10)
    );

    const byDay = new Map<string, {
      day: string;
      salesInflow: number;
      ticketSalesAmount: number;
      ticketOrdersCount: number;
      ticketsSold: number;
      contasReceberPaid: number;
      contasPagarPaid: number;
      projectedReceber: number;
      projectedPagar: number;
      realizedNet: number;
      projectedNet: number;
    }>();

    const cursor = new Date(start);
    while (cursor <= end) {
      const day = cursor.toISOString().slice(0, 10);
      byDay.set(day, {
        day,
        salesInflow: 0,
        ticketSalesAmount: 0,
        ticketOrdersCount: 0,
        ticketsSold: 0,
        contasReceberPaid: 0,
        contasPagarPaid: 0,
        projectedReceber: 0,
        projectedPagar: 0,
        realizedNet: 0,
        projectedNet: 0,
      });
      cursor.setDate(cursor.getDate() + 1);
    }

    paidOrdersByDay.forEach((row) => {
      const day = row.day.toISOString().slice(0, 10);
      const bucket = byDay.get(day);
      if (!bucket) return;
      bucket.salesInflow += toNumber(row.amount);
    });

    paidOrdersFallbackByDay.forEach((row) => {
      const day = row.day.toISOString().slice(0, 10);
      const bucket = byDay.get(day);
      if (!bucket) return;
      bucket.salesInflow += toNumber(row.amount);
    });

    ticketSalesByDay.forEach((row) => {
      const day = row.day.toISOString().slice(0, 10);
      const bucket = byDay.get(day);
      if (!bucket) return;
      bucket.ticketSalesAmount += toNumber(row.amount);
      bucket.ticketOrdersCount += Math.trunc(toNumber(row.orders_count));
      bucket.ticketsSold += Math.trunc(toNumber(row.tickets_sold));
    });

    contasPaidByDay.forEach((row) => {
      const day = row.day.toISOString().slice(0, 10);
      const bucket = byDay.get(day);
      if (!bucket) return;
      bucket.contasReceberPaid += toNumber(row.inflow);
      bucket.contasPagarPaid += toNumber(row.outflow);
    });

    contasProjectedByDay.forEach((row) => {
      const day = row.day.toISOString().slice(0, 10);
      const bucket = byDay.get(day);
      if (!bucket) return;
      bucket.projectedReceber += toNumber(row.inflow);
      bucket.projectedPagar += toNumber(row.outflow);
    });

    const rows = [...byDay.values()].map((row) => {
      const realizedInflow = row.salesInflow + row.contasReceberPaid;
      const realizedOutflow = row.contasPagarPaid;
      row.realizedNet = Number((realizedInflow - realizedOutflow).toFixed(2));
      row.projectedNet = Number((row.projectedReceber - row.projectedPagar).toFixed(2));
      return {
        ...row,
        salesInflow: Number(row.salesInflow.toFixed(2)),
        ticketSalesAmount: Number(row.ticketSalesAmount.toFixed(2)),
        contasReceberPaid: Number(row.contasReceberPaid.toFixed(2)),
        contasPagarPaid: Number(row.contasPagarPaid.toFixed(2)),
        projectedReceber: Number(row.projectedReceber.toFixed(2)),
        projectedPagar: Number(row.projectedPagar.toFixed(2)),
      };
    });

    const includeEmptyRaw = (query.includeEmpty || '').trim().toLowerCase();
    const includeEmpty = includeEmptyRaw === '1' || includeEmptyRaw === 'true' || includeEmptyRaw === 'yes';
    const filteredRows = includeEmpty
      ? rows
      : rows.filter(
          (row) =>
            row.salesInflow !== 0 ||
            row.ticketSalesAmount !== 0 ||
            row.ticketOrdersCount !== 0 ||
            row.ticketsSold !== 0 ||
            row.contasReceberPaid !== 0 ||
            row.contasPagarPaid !== 0 ||
            row.projectedReceber !== 0 ||
            row.projectedPagar !== 0 ||
            row.realizedNet !== 0 ||
            row.projectedNet !== 0
        );

    const totals = filteredRows.reduce(
      (acc, row) => {
        acc.realizedInflow += row.salesInflow + row.contasReceberPaid;
        acc.ticketSalesAmount += row.ticketSalesAmount;
        acc.ticketOrdersCount += row.ticketOrdersCount;
        acc.ticketsSold += row.ticketsSold;
        acc.realizedOutflow += row.contasPagarPaid;
        acc.realizedNet += row.realizedNet;
        acc.projectedReceber += row.projectedReceber;
        acc.projectedPagar += row.projectedPagar;
        acc.projectedNet += row.projectedNet;
        return acc;
      },
      {
        realizedInflow: 0,
        ticketSalesAmount: 0,
        ticketOrdersCount: 0,
        ticketsSold: 0,
        realizedOutflow: 0,
        realizedNet: 0,
        projectedReceber: 0,
        projectedPagar: 0,
        projectedNet: 0,
      }
    );

    return reply.status(200).send({
      period: {
        start: toLocalDateKey(start),
        end: toLocalDateKey(end),
      },
      totals: {
        realizedInflow: Number(totals.realizedInflow.toFixed(2)),
        ticketSalesAmount: Number(totals.ticketSalesAmount.toFixed(2)),
        ticketOrdersCount: totals.ticketOrdersCount,
        ticketsSold: totals.ticketsSold,
        realizedOutflow: Number(totals.realizedOutflow.toFixed(2)),
        realizedNet: Number(totals.realizedNet.toFixed(2)),
        projectedReceber: Number(totals.projectedReceber.toFixed(2)),
        projectedPagar: Number(totals.projectedPagar.toFixed(2)),
        projectedNet: Number(totals.projectedNet.toFixed(2)),
      },
      rows: filteredRows,
    });
  } catch (error) {
    server.log.error({ error }, 'Erro ao gerar fluxo de caixa');
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// GET /financeiro/categorias - Lista categorias financeiras
server.get('/financeiro/categorias', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const query = request.query as { active?: string };

  try {
    await ensureFinanceiroEstruturaTables();
    const activeRaw = (query.active || '').trim().toLowerCase();
    const activeFilter = activeRaw === '' ? null : !(activeRaw === '0' || activeRaw === 'false' || activeRaw === 'no');

    const rows = await prisma.$queryRawUnsafe<Array<{
      id: string;
      code: string;
      name: string;
      description: string | null;
      is_active: boolean;
      usage_count: number;
      created_at: Date;
      updated_at: Date;
    }>>(
      `
      SELECT
        fc.id,
        fc.code,
        fc.name,
        fc.description,
        fc.is_active,
        COALESCE((
          SELECT COUNT(*)::int
          FROM financeiro_contas c
          WHERE c.category IS NOT NULL
            AND UPPER(TRIM(c.category)) = UPPER(TRIM(fc.name))
        ), 0) AS usage_count,
        fc.created_at,
        fc.updated_at
      FROM financeiro_categorias fc
      WHERE ($1::boolean IS NULL OR fc.is_active = $1::boolean)
      ORDER BY fc.name ASC
      `,
      activeFilter
    );

    return reply.status(200).send({
      total: rows.length,
      rows: rows.map((row) => ({
        id: row.id,
        code: row.code,
        name: row.name,
        description: row.description,
        isActive: row.is_active,
        usageCount: Number(row.usage_count || 0),
        createdAt: row.created_at.toISOString(),
        updatedAt: row.updated_at.toISOString(),
      })),
    });
  } catch (error) {
    server.log.error({ error }, 'Erro ao listar categorias financeiras');
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// POST /financeiro/categorias - Cadastra categoria financeira
server.post('/financeiro/categorias', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const body = (request.body || {}) as {
    code?: string;
    name: string;
    description?: string | null;
    isActive?: boolean;
  };

  let code = (body.code || '').trim().toUpperCase();
  const name = (body.name || '').trim();
  const description = (body.description || '').trim() || null;
  const isActive = body.isActive !== undefined ? Boolean(body.isActive) : true;

  if (!name) return reply.status(400).send({ error: 'name e obrigatorio' });

  try {
    await ensureFinanceiroEstruturaTables();
    await ensureFinanceiroCategoriasTable();
    if (!code) {
      code = await getNextFinanceCode('financeiro_categorias', 'CAT');
    }
    const duplicated = await prisma.$queryRawUnsafe<Array<{ id: string }>>(
      `SELECT id FROM financeiro_categorias WHERE UPPER(name) = UPPER($1) LIMIT 1`,
      name
    );
    if (duplicated[0]) return reply.status(409).send({ error: 'Categoria financeira ja cadastrada' });
    const duplicatedCode = await prisma.$queryRawUnsafe<Array<{ id: string }>>(
      `SELECT id FROM financeiro_categorias WHERE UPPER(code) = UPPER($1) LIMIT 1`,
      code
    );
    if (duplicatedCode[0]) return reply.status(409).send({ error: 'Codigo de categoria financeira ja cadastrado' });

    const id = `cat_${crypto.randomUUID().slice(0, 12)}`;
    await prisma.$executeRawUnsafe(
      `
      INSERT INTO financeiro_categorias (id, code, name, description, is_active)
      VALUES ($1, $2, $3, $4, $5)
      `,
      id,
      code,
      name,
      description,
      isActive
    );

    return reply.status(201).send({ message: 'Categoria financeira cadastrada', id });
  } catch (error) {
    server.log.error({ error }, 'Erro ao cadastrar categoria financeira');
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// PATCH /financeiro/categorias/:id - Atualiza categoria financeira
server.patch('/financeiro/categorias/:id', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const params = request.params as { id: string };
  const body = (request.body || {}) as {
    code?: string;
    name?: string;
    description?: string | null;
    isActive?: boolean;
  };

  try {
    await ensureFinanceiroEstruturaTables();
    const existing = await prisma.$queryRawUnsafe<Array<{
      id: string;
      code: string;
      name: string;
      description: string | null;
      is_active: boolean;
    }>>(
      `SELECT id, code, name, description, is_active FROM financeiro_categorias WHERE id = $1 LIMIT 1`,
      params.id
    );
    if (!existing[0]) return reply.status(404).send({ error: 'Categoria financeira nao encontrada' });

    const nextCode = body.code !== undefined ? body.code.trim().toUpperCase() : existing[0].code;
    const nextName = body.name !== undefined ? body.name.trim() : existing[0].name;
    const nextDescription = body.description !== undefined ? ((body.description || '').trim() || null) : existing[0].description;
    const nextIsActive = body.isActive !== undefined ? Boolean(body.isActive) : existing[0].is_active;

    if (!nextCode) return reply.status(400).send({ error: 'code nao pode ficar vazio' });
    if (!nextName) return reply.status(400).send({ error: 'name nao pode ficar vazio' });
    const duplicatedCode = await prisma.$queryRawUnsafe<Array<{ id: string }>>(
      `SELECT id FROM financeiro_categorias WHERE UPPER(code) = UPPER($1) AND id <> $2 LIMIT 1`,
      nextCode,
      params.id
    );
    if (duplicatedCode[0]) return reply.status(409).send({ error: 'Ja existe categoria financeira com esse codigo' });

    const duplicated = await prisma.$queryRawUnsafe<Array<{ id: string }>>(
      `SELECT id FROM financeiro_categorias WHERE UPPER(name) = UPPER($1) AND id <> $2 LIMIT 1`,
      nextName,
      params.id
    );
    if (duplicated[0]) return reply.status(409).send({ error: 'Ja existe categoria financeira com esse nome' });

    if (!nextIsActive) {
      const inUse = await prisma.$queryRawUnsafe<Array<{ count: number }>>(
        `
        SELECT COUNT(*)::int AS count
        FROM financeiro_contas
        WHERE category IS NOT NULL
          AND UPPER(TRIM(category)) = UPPER(TRIM($1))
          AND status IN ('ABERTO', 'VENCIDO')
        `,
        nextName
      );
      if (Number(inUse[0]?.count || 0) > 0) {
        return reply.status(409).send({
          error: 'Nao e possivel inativar categoria com contas abertas/vencidas vinculadas',
        });
      }
    }

    await prisma.$executeRawUnsafe(
      `
      UPDATE financeiro_categorias
      SET code = $2, name = $3, description = $4, is_active = $5, updated_at = NOW()
      WHERE id = $1
      `,
      params.id,
      nextCode,
      nextName,
      nextDescription,
      nextIsActive
    );

    return reply.status(200).send({ message: 'Categoria financeira atualizada' });
  } catch (error) {
    server.log.error({ error }, 'Erro ao atualizar categoria financeira');
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// GET /financeiro/plano-contas - Lista plano de contas
server.get('/financeiro/plano-contas', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const query = request.query as { kind?: string; active?: string };

  try {
    await ensureFinanceiroEstruturaTables();
    const kind = query.kind ? normalizeContaKind(query.kind) : null;
    const activeRaw = (query.active || '').trim().toLowerCase();
    const activeFilter = activeRaw === '' ? null : !(activeRaw === '0' || activeRaw === 'false' || activeRaw === 'no');

    const rows = await prisma.$queryRawUnsafe<Array<{
      id: string;
      code: string;
      name: string;
      kind: FinanceiroContaKind;
      parent_id: string | null;
      is_active: boolean;
      created_at: Date;
      updated_at: Date;
    }>>(
      `
      SELECT id, code, name, kind, parent_id, is_active, created_at, updated_at
      FROM financeiro_plano_contas
      WHERE ($1::text IS NULL OR kind = $1::text)
        AND ($2::boolean IS NULL OR is_active = $2::boolean)
      ORDER BY code ASC, name ASC
      `,
      kind,
      activeFilter
    );

    return reply.status(200).send({
      total: rows.length,
      rows: rows.map((row) => ({
        id: row.id,
        code: row.code,
        name: row.name,
        kind: row.kind,
        parentId: row.parent_id,
        isActive: row.is_active,
        createdAt: row.created_at.toISOString(),
        updatedAt: row.updated_at.toISOString(),
      })),
    });
  } catch (error) {
    server.log.error({ error }, 'Erro ao listar plano de contas');
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// POST /financeiro/plano-contas - Cadastra conta contábil
server.post('/financeiro/plano-contas', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const body = (request.body || {}) as {
    code?: string;
    name: string;
    kind: string;
    parentId?: string | null;
    isActive?: boolean;
  };

  let code = (body.code || '').trim().toUpperCase();
  const name = (body.name || '').trim();
  const kind = normalizeContaKind(body.kind);
  const parentId = (body.parentId || '').trim() || null;
  const isActive = body.isActive !== undefined ? Boolean(body.isActive) : true;

  if (!name) return reply.status(400).send({ error: 'name e obrigatorio' });
  if (!kind) return reply.status(400).send({ error: 'kind deve ser RECEBER ou PAGAR' });

  try {
    await ensureFinanceiroEstruturaTables();
    if (!code) {
      code = await getNextFinanceCode('financeiro_plano_contas', kind === 'RECEBER' ? 'PCR' : 'PCP');
    }
    if (parentId) {
      const parent = await prisma.$queryRawUnsafe<Array<{ id: string }>>(
        `SELECT id FROM financeiro_plano_contas WHERE id = $1 LIMIT 1`,
        parentId
      );
      if (!parent[0]) return reply.status(400).send({ error: 'parentId invalido' });
    }

    const id = `pc_${crypto.randomUUID().slice(0, 12)}`;
    await prisma.$executeRawUnsafe(
      `
      INSERT INTO financeiro_plano_contas (id, code, name, kind, parent_id, is_active)
      VALUES ($1, $2, $3, $4, $5, $6)
      `,
      id,
      code,
      name,
      kind,
      parentId,
      isActive
    );

    return reply.status(201).send({ message: 'Plano de contas cadastrado', id });
  } catch (error) {
    server.log.error({ error }, 'Erro ao cadastrar plano de contas');
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// PATCH /financeiro/plano-contas/:id - Atualiza plano de contas
server.patch('/financeiro/plano-contas/:id', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const params = request.params as { id: string };
  const body = (request.body || {}) as {
    code?: string;
    name?: string;
    parentId?: string | null;
    isActive?: boolean;
  };

  try {
    await ensureFinanceiroEstruturaTables();
    const existing = await prisma.$queryRawUnsafe<Array<{ id: string; code: string; name: string; parent_id: string | null; is_active: boolean }>>(
      `SELECT id, code, name, parent_id, is_active FROM financeiro_plano_contas WHERE id = $1 LIMIT 1`,
      params.id
    );
    if (!existing[0]) return reply.status(404).send({ error: 'Plano de contas nao encontrado' });

    const nextCode = body.code !== undefined ? body.code.trim().toUpperCase() : existing[0].code;
    const nextName = body.name !== undefined ? body.name.trim() : existing[0].name;
    const nextParentId = body.parentId !== undefined ? ((body.parentId || '').trim() || null) : existing[0].parent_id;
    const nextIsActive = body.isActive !== undefined ? Boolean(body.isActive) : existing[0].is_active;

    if (!nextCode) return reply.status(400).send({ error: 'code nao pode ficar vazio' });
    if (!nextName) return reply.status(400).send({ error: 'name nao pode ficar vazio' });
    if (nextParentId) {
      if (nextParentId === params.id) return reply.status(400).send({ error: 'parentId nao pode ser a propria conta' });
      const parent = await prisma.$queryRawUnsafe<Array<{ id: string }>>(
        `SELECT id FROM financeiro_plano_contas WHERE id = $1 LIMIT 1`,
        nextParentId
      );
      if (!parent[0]) return reply.status(400).send({ error: 'parentId invalido' });
    }

    await prisma.$executeRawUnsafe(
      `
      UPDATE financeiro_plano_contas
      SET code = $2, name = $3, parent_id = $4, is_active = $5, updated_at = NOW()
      WHERE id = $1
      `,
      params.id,
      nextCode,
      nextName,
      nextParentId,
      nextIsActive
    );

    return reply.status(200).send({ message: 'Plano de contas atualizado' });
  } catch (error) {
    server.log.error({ error }, 'Erro ao atualizar plano de contas');
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// GET /financeiro/centros-custo - Lista centros de custo
server.get('/financeiro/centros-custo', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const query = request.query as { active?: string };

  try {
    await ensureFinanceiroEstruturaTables();
    const activeRaw = (query.active || '').trim().toLowerCase();
    const activeFilter = activeRaw === '' ? null : !(activeRaw === '0' || activeRaw === 'false' || activeRaw === 'no');

    const rows = await prisma.$queryRawUnsafe<Array<{
      id: string;
      code: string;
      name: string;
      description: string | null;
      is_active: boolean;
      created_at: Date;
      updated_at: Date;
    }>>(
      `
      SELECT id, code, name, description, is_active, created_at, updated_at
      FROM financeiro_centros_custo
      WHERE ($1::boolean IS NULL OR is_active = $1::boolean)
      ORDER BY code ASC, name ASC
      `,
      activeFilter
    );

    return reply.status(200).send({
      total: rows.length,
      rows: rows.map((row) => ({
        id: row.id,
        code: row.code,
        name: row.name,
        description: row.description,
        isActive: row.is_active,
        createdAt: row.created_at.toISOString(),
        updatedAt: row.updated_at.toISOString(),
      })),
    });
  } catch (error) {
    server.log.error({ error }, 'Erro ao listar centros de custo');
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// POST /financeiro/centros-custo - Cadastra centro de custo
server.post('/financeiro/centros-custo', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const body = (request.body || {}) as {
    code?: string;
    name: string;
    description?: string;
    isActive?: boolean;
  };

  let code = (body.code || '').trim().toUpperCase();
  const name = (body.name || '').trim();
  const description = (body.description || '').trim() || null;
  const isActive = body.isActive !== undefined ? Boolean(body.isActive) : true;

  if (!name) return reply.status(400).send({ error: 'name e obrigatorio' });

  try {
    await ensureFinanceiroEstruturaTables();
    if (!code) {
      code = await getNextFinanceCode('financeiro_centros_custo', 'CC');
    }
    const id = `cc_${crypto.randomUUID().slice(0, 12)}`;
    await prisma.$executeRawUnsafe(
      `
      INSERT INTO financeiro_centros_custo (id, code, name, description, is_active)
      VALUES ($1, $2, $3, $4, $5)
      `,
      id,
      code,
      name,
      description,
      isActive
    );
    return reply.status(201).send({ message: 'Centro de custo cadastrado', id });
  } catch (error) {
    server.log.error({ error }, 'Erro ao cadastrar centro de custo');
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// PATCH /financeiro/centros-custo/:id - Atualiza centro de custo
server.patch('/financeiro/centros-custo/:id', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const params = request.params as { id: string };
  const body = (request.body || {}) as {
    code?: string;
    name?: string;
    description?: string | null;
    isActive?: boolean;
  };

  try {
    await ensureFinanceiroEstruturaTables();
    const existing = await prisma.$queryRawUnsafe<Array<{ id: string; code: string; name: string; description: string | null; is_active: boolean }>>(
      `SELECT id, code, name, description, is_active FROM financeiro_centros_custo WHERE id = $1 LIMIT 1`,
      params.id
    );
    if (!existing[0]) return reply.status(404).send({ error: 'Centro de custo nao encontrado' });

    const nextCode = body.code !== undefined ? body.code.trim().toUpperCase() : existing[0].code;
    const nextName = body.name !== undefined ? body.name.trim() : existing[0].name;
    const nextDescription = body.description !== undefined ? ((body.description || '').trim() || null) : existing[0].description;
    const nextIsActive = body.isActive !== undefined ? Boolean(body.isActive) : existing[0].is_active;

    if (!nextCode) return reply.status(400).send({ error: 'code nao pode ficar vazio' });
    if (!nextName) return reply.status(400).send({ error: 'name nao pode ficar vazio' });

    await prisma.$executeRawUnsafe(
      `
      UPDATE financeiro_centros_custo
      SET code = $2, name = $3, description = $4, is_active = $5, updated_at = NOW()
      WHERE id = $1
      `,
      params.id,
      nextCode,
      nextName,
      nextDescription,
      nextIsActive
    );

    return reply.status(200).send({ message: 'Centro de custo atualizado' });
  } catch (error) {
    server.log.error({ error }, 'Erro ao atualizar centro de custo');
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// POST /financeiro/lancamentos - Lançamento manual (gera conta vinculada)
server.post('/financeiro/lancamentos', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const body = (request.body || {}) as {
    kind: string;
    description: string;
    counterparty?: string;
    category?: string;
    amount: number | string;
    dueDate: string;
    accountId?: string | null;
    costCenterId?: string | null;
    notes?: string;
  };

  const kind = normalizeContaKind(body.kind);
  const description = (body.description || '').trim();
  const dueDate = (body.dueDate || '').trim();
  const amount = parseMoneyValue(body.amount, NaN);
  const accountId = (body.accountId || '').trim() || null;
  const costCenterId = (body.costCenterId || '').trim() || null;
  const category = body.category?.trim() || null;
  const createdBy = request.user?.userId || null;

  if (!kind) return reply.status(400).send({ error: 'kind deve ser RECEBER ou PAGAR' });
  if (!description) return reply.status(400).send({ error: 'description e obrigatorio' });
  if (!dueDate) return reply.status(400).send({ error: 'dueDate e obrigatorio' });
  if (!Number.isFinite(amount) || amount <= 0) return reply.status(400).send({ error: 'amount deve ser maior que zero' });

  try {
    await ensureFinanceiroEstruturaTables();
    await validateFinanceiroStructureRefs(accountId, costCenterId);
    const normalizedCategory = await validateFinanceiroCategoryRef(category);

    const parsedDueDate = parseDateOnlyLocal(dueDate);
    await assertFinanceMonthOpen(parsedDueDate, 'Lançamento manual');
    const lancamentoId = `lanc_${crypto.randomUUID().slice(0, 12)}`;
    const contaId = `conta_${crypto.randomUUID().slice(0, 12)}`;
    const normalizedAmount = Number(amount.toFixed(2));

    await prisma.$executeRawUnsafe(
      `
      INSERT INTO financeiro_lancamentos (
        id, kind, description, counterparty, category, amount, due_date, account_id, cost_center_id, status, notes, created_by
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7::date, $8, $9, 'ABERTO', $10, $11)
      `,
      lancamentoId,
      kind,
      description,
      body.counterparty?.trim() || null,
      normalizedCategory,
      normalizedAmount,
      parsedDueDate.toISOString().slice(0, 10),
      accountId,
      costCenterId,
      body.notes?.trim() || null,
      createdBy
    );

    await prisma.$executeRawUnsafe(
      `
      INSERT INTO financeiro_contas (
        id, kind, description, counterparty, category, status, amount, due_date,
        account_id, cost_center_id, source_type, source_id, notes, created_by, updated_at
      )
      VALUES ($1, $2, $3, $4, $5, 'ABERTO', $6, $7::date, $8, $9, 'LANCAMENTO_MANUAL', $10, $11, $12, NOW())
      `,
      contaId,
      kind,
      description,
      body.counterparty?.trim() || null,
      normalizedCategory,
      normalizedAmount,
      parsedDueDate.toISOString().slice(0, 10),
      accountId,
      costCenterId,
      lancamentoId,
      body.notes?.trim() || null,
      createdBy
    );

    return reply.status(201).send({
      message: 'Lancamento manual criado e vinculado a conta financeira',
      lancamentoId,
      contaId,
    });
  } catch (error) {
    server.log.error({ error }, 'Erro ao criar lancamento manual financeiro');
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// GET /financeiro/lancamentos - Lista lançamentos manuais
server.get('/financeiro/lancamentos', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const query = request.query as {
    kind?: string;
    status?: string;
    startDate?: string;
    endDate?: string;
    limit?: string;
  };

  try {
    await ensureFinanceiroEstruturaTables();
    await syncFinanceiroOverdueStatuses();
    const kind = normalizeContaKind(query.kind);
    const status = query.status ? normalizeContaStatus(query.status) : null;
    const startDate = query.startDate ? parseDateOnlyLocal(query.startDate) : parseDateOnlyLocal(new Date().toISOString().slice(0, 10));
    const endDate = query.endDate ? parseDateOnlyLocal(query.endDate) : parseDateOnlyLocal(new Date().toISOString().slice(0, 10));
    const limit = Math.max(1, Math.min(4000, Number(query.limit || 1200)));

    startDate.setHours(0, 0, 0, 0);
    endDate.setHours(23, 59, 59, 999);

    const rows = await prisma.$queryRawUnsafe<Array<{
      id: string;
      kind: FinanceiroContaKind;
      description: string;
      counterparty: string | null;
      category: string | null;
      amount: string | number;
      due_date: Date;
      account_id: string | null;
      account_code: string | null;
      account_name: string | null;
      cost_center_id: string | null;
      center_code: string | null;
      center_name: string | null;
      status: FinanceiroContaStatus;
      notes: string | null;
      created_by: string | null;
      created_at: Date;
      updated_at: Date;
    }>>(
      `
      SELECT
        l.id, l.kind, l.description, l.counterparty, l.category, l.amount, l.due_date,
        l.account_id, pc.code AS account_code, pc.name AS account_name,
        l.cost_center_id, cc.code AS center_code, cc.name AS center_name,
        l.status, l.notes, l.created_by, l.created_at, l.updated_at
      FROM financeiro_lancamentos l
      LEFT JOIN financeiro_plano_contas pc ON pc.id = l.account_id
      LEFT JOIN financeiro_centros_custo cc ON cc.id = l.cost_center_id
      WHERE l.due_date BETWEEN $1::date AND $2::date
        AND ($3::text IS NULL OR l.kind = $3::text)
        AND ($4::text IS NULL OR l.status = $4::text)
      ORDER BY l.due_date ASC, l.created_at DESC
      LIMIT $5::int
      `,
      startDate.toISOString().slice(0, 10),
      endDate.toISOString().slice(0, 10),
      kind,
      status,
      limit
    );

    return reply.status(200).send({
      total: rows.length,
      rows: rows.map((row) => ({
        id: row.id,
        kind: row.kind,
        description: row.description,
        counterparty: row.counterparty,
        category: row.category,
        amount: toNumber(row.amount),
        dueDate: row.due_date.toISOString().slice(0, 10),
        accountId: row.account_id,
        accountCode: row.account_code,
        accountName: row.account_name,
        costCenterId: row.cost_center_id,
        costCenterCode: row.center_code,
        costCenterName: row.center_name,
        status: row.status,
        notes: row.notes,
        createdBy: row.created_by,
        createdAt: row.created_at.toISOString(),
        updatedAt: row.updated_at.toISOString(),
      })),
    });
  } catch (error) {
    server.log.error({ error }, 'Erro ao listar lancamentos financeiros');
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// GET /financeiro/estrutura/resumo - Consolidação por plano de contas e centro de custo
server.get('/financeiro/estrutura/resumo', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const query = request.query as { startDate?: string; endDate?: string };

  try {
    await ensureFinanceiroEstruturaTables();
    await syncFinanceiroOverdueStatuses();
    const startDate = query.startDate ? parseDateOnlyLocal(query.startDate) : parseDateOnlyLocal(new Date().toISOString().slice(0, 10));
    const endDate = query.endDate ? parseDateOnlyLocal(query.endDate) : parseDateOnlyLocal(new Date().toISOString().slice(0, 10));

    startDate.setHours(0, 0, 0, 0);
    endDate.setHours(23, 59, 59, 999);

    const byAccount = await prisma.$queryRawUnsafe<Array<{
      account_id: string | null;
      label: string;
      receber_open: string | number;
      pagar_open: string | number;
      paid_receber: string | number;
      paid_pagar: string | number;
    }>>(
      `
      SELECT
        c.account_id,
        COALESCE(pc.code || ' - ' || pc.name, 'SEM PLANO') AS label,
        COALESCE(SUM(CASE WHEN c.kind = 'RECEBER' AND c.status IN ('ABERTO','VENCIDO') THEN c.amount ELSE 0 END), 0)::numeric(14,2) AS receber_open,
        COALESCE(SUM(CASE WHEN c.kind = 'PAGAR' AND c.status IN ('ABERTO','VENCIDO') THEN c.amount ELSE 0 END), 0)::numeric(14,2) AS pagar_open,
        COALESCE(SUM(CASE WHEN c.kind = 'RECEBER' AND c.status = 'PAGO' THEN COALESCE(c.paid_amount, c.amount) ELSE 0 END), 0)::numeric(14,2) AS paid_receber,
        COALESCE(SUM(CASE WHEN c.kind = 'PAGAR' AND c.status = 'PAGO' THEN COALESCE(c.paid_amount, c.amount) ELSE 0 END), 0)::numeric(14,2) AS paid_pagar
      FROM financeiro_contas c
      LEFT JOIN financeiro_plano_contas pc ON pc.id = c.account_id
      WHERE c.due_date BETWEEN $1::date AND $2::date
      GROUP BY c.account_id, label
      ORDER BY label ASC
      `,
      startDate.toISOString().slice(0, 10),
      endDate.toISOString().slice(0, 10)
    );

    const byCostCenter = await prisma.$queryRawUnsafe<Array<{
      cost_center_id: string | null;
      label: string;
      receber_open: string | number;
      pagar_open: string | number;
      paid_receber: string | number;
      paid_pagar: string | number;
    }>>(
      `
      SELECT
        c.cost_center_id,
        COALESCE(cc.code || ' - ' || cc.name, 'SEM CENTRO') AS label,
        COALESCE(SUM(CASE WHEN c.kind = 'RECEBER' AND c.status IN ('ABERTO','VENCIDO') THEN c.amount ELSE 0 END), 0)::numeric(14,2) AS receber_open,
        COALESCE(SUM(CASE WHEN c.kind = 'PAGAR' AND c.status IN ('ABERTO','VENCIDO') THEN c.amount ELSE 0 END), 0)::numeric(14,2) AS pagar_open,
        COALESCE(SUM(CASE WHEN c.kind = 'RECEBER' AND c.status = 'PAGO' THEN COALESCE(c.paid_amount, c.amount) ELSE 0 END), 0)::numeric(14,2) AS paid_receber,
        COALESCE(SUM(CASE WHEN c.kind = 'PAGAR' AND c.status = 'PAGO' THEN COALESCE(c.paid_amount, c.amount) ELSE 0 END), 0)::numeric(14,2) AS paid_pagar
      FROM financeiro_contas c
      LEFT JOIN financeiro_centros_custo cc ON cc.id = c.cost_center_id
      WHERE c.due_date BETWEEN $1::date AND $2::date
      GROUP BY c.cost_center_id, label
      ORDER BY label ASC
      `,
      startDate.toISOString().slice(0, 10),
      endDate.toISOString().slice(0, 10)
    );

    const stats = await prisma.$queryRawUnsafe<Array<{ total_plano: number; total_centro: number; total_lancamentos: number }>>(
      `
      SELECT
        (SELECT COUNT(*)::int FROM financeiro_plano_contas WHERE is_active = TRUE) AS total_plano,
        (SELECT COUNT(*)::int FROM financeiro_centros_custo WHERE is_active = TRUE) AS total_centro,
        (SELECT COUNT(*)::int FROM financeiro_lancamentos WHERE due_date BETWEEN $1::date AND $2::date) AS total_lancamentos
      `,
      startDate.toISOString().slice(0, 10),
      endDate.toISOString().slice(0, 10)
    );

    return reply.status(200).send({
      period: {
        start: startDate.toISOString().slice(0, 10),
        end: endDate.toISOString().slice(0, 10),
      },
      stats: {
        totalPlanoAtivo: stats[0]?.total_plano || 0,
        totalCentroAtivo: stats[0]?.total_centro || 0,
        totalLancamentos: stats[0]?.total_lancamentos || 0,
      },
      byAccount: byAccount.map((row) => ({
        accountId: row.account_id,
        label: row.label,
        outstandingReceber: toNumber(row.receber_open),
        outstandingPagar: toNumber(row.pagar_open),
        paidReceber: toNumber(row.paid_receber),
        paidPagar: toNumber(row.paid_pagar),
      })),
      byCostCenter: byCostCenter.map((row) => ({
        costCenterId: row.cost_center_id,
        label: row.label,
        outstandingReceber: toNumber(row.receber_open),
        outstandingPagar: toNumber(row.pagar_open),
        paidReceber: toNumber(row.paid_receber),
        paidPagar: toNumber(row.paid_pagar),
      })),
    });
  } catch (error) {
    server.log.error({ error }, 'Erro ao consolidar estrutura financeira');
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// GET /financeiro/orcamento - Orçamento mensal
server.get('/financeiro/orcamento', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const query = request.query as { year?: string; month?: string };
  const now = new Date();
  const year = Number(query.year || now.getFullYear());
  const month = Number(query.month || now.getMonth() + 1);

  if (!Number.isFinite(year) || !Number.isFinite(month) || month < 1 || month > 12) {
    return reply.status(400).send({ error: 'ParÃ¢metros year/month inválidos' });
  }

  try {
    await ensureFinanceiroEstruturaTables();
    const rows = await prisma.$queryRawUnsafe<Array<{
      id: string;
      year: number;
      month: number;
      kind: FinanceiroContaKind;
      account_id: string | null;
      account_code: string | null;
      account_name: string | null;
      cost_center_id: string | null;
      center_code: string | null;
      center_name: string | null;
      planned_amount: string | number;
      notes: string | null;
    }>>(
      `
      SELECT
        o.id, o.year, o.month, o.kind,
        o.account_id, pc.code AS account_code, pc.name AS account_name,
        o.cost_center_id, cc.code AS center_code, cc.name AS center_name,
        o.planned_amount, o.notes
      FROM financeiro_orcamentos_mensais o
      LEFT JOIN financeiro_plano_contas pc ON pc.id = o.account_id
      LEFT JOIN financeiro_centros_custo cc ON cc.id = o.cost_center_id
      WHERE o.year = $1 AND o.month = $2
      ORDER BY o.kind, account_code NULLS LAST, center_code NULLS LAST, o.id
      `,
      year,
      month
    );

    const totals = rows.reduce(
      (acc, row) => {
        const value = toNumber(row.planned_amount);
        if (row.kind === 'RECEBER') acc.receber += value;
        if (row.kind === 'PAGAR') acc.pagar += value;
        return acc;
      },
      { receber: 0, pagar: 0 }
    );

    return reply.status(200).send({
      period: { year, month },
      totals: {
        receber: Number(totals.receber.toFixed(2)),
        pagar: Number(totals.pagar.toFixed(2)),
        net: Number((totals.receber - totals.pagar).toFixed(2)),
      },
      rows: rows.map((row) => ({
        id: row.id,
        year: row.year,
        month: row.month,
        kind: row.kind,
        accountId: row.account_id,
        accountCode: row.account_code,
        accountName: row.account_name,
        costCenterId: row.cost_center_id,
        costCenterCode: row.center_code,
        costCenterName: row.center_name,
        plannedAmount: toNumber(row.planned_amount),
        notes: row.notes,
      })),
    });
  } catch (error) {
    server.log.error({ error }, 'Erro ao listar orçamento mensal');
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// POST /financeiro/orcamento - Upsert de orçamento mensal
server.post('/financeiro/orcamento', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const body = (request.body || {}) as {
    year: number | string;
    month: number | string;
    kind: string;
    accountId?: string | null;
    costCenterId?: string | null;
    plannedAmount: number | string;
    notes?: string;
  };

  const year = Number(body.year);
  const month = Number(body.month);
  const kind = normalizeContaKind(body.kind);
  const plannedAmount = Number(parseMoneyValue(body.plannedAmount, NaN).toFixed(2));
  const accountId = (body.accountId || '').trim() || null;
  const costCenterId = (body.costCenterId || '').trim() || null;

  if (!Number.isFinite(year) || !Number.isFinite(month) || month < 1 || month > 12) {
    return reply.status(400).send({ error: 'year/month inválidos' });
  }
  if (!kind) return reply.status(400).send({ error: 'kind deve ser RECEBER ou PAGAR' });
  if (!Number.isFinite(plannedAmount) || plannedAmount < 0) {
    return reply.status(400).send({ error: 'plannedAmount inválido' });
  }

  try {
    await ensureFinanceiroEstruturaTables();
    await validateFinanceiroStructureRefs(accountId, costCenterId);
    const closed = await isFinanceMonthClosed(year, month);
    if (closed) return reply.status(409).send({ error: 'Período fechado para orçamento' });

    const id = `orc_${crypto.randomUUID().slice(0, 12)}`;
    await prisma.$executeRawUnsafe(
      `
      INSERT INTO financeiro_orcamentos_mensais (
        id, year, month, kind, account_id, cost_center_id, planned_amount, notes, created_by
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
      ON CONFLICT (year, month, kind, account_id, cost_center_id)
      DO UPDATE SET planned_amount = EXCLUDED.planned_amount, notes = EXCLUDED.notes, updated_at = NOW()
      `,
      id,
      year,
      month,
      kind,
      accountId,
      costCenterId,
      plannedAmount,
      (body.notes || '').trim() || null,
      request.user?.userId || null
    );

    return reply.status(201).send({ message: 'Orçamento salvo com sucesso' });
  } catch (error) {
    server.log.error({ error }, 'Erro ao salvar orçamento mensal');
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// GET /financeiro/orcamento-vs-realizado - Comparativo orçamento x realizado
server.get('/financeiro/orcamento-vs-realizado', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const query = request.query as { startDate?: string; endDate?: string };
  const startDate = query.startDate ? parseDateOnlyLocal(query.startDate) : parseDateOnlyLocal(new Date().toISOString().slice(0, 10));
  const endDate = query.endDate ? parseDateOnlyLocal(query.endDate) : parseDateOnlyLocal(new Date().toISOString().slice(0, 10));

  if (endDate < startDate) {
    return reply.status(400).send({ error: 'endDate deve ser >= startDate' });
  }

  try {
    await ensureFinanceiroEstruturaTables();
    const startYear = startDate.getFullYear();
    const startMonth = startDate.getMonth() + 1;
    const endYear = endDate.getFullYear();
    const endMonth = endDate.getMonth() + 1;

    const budget = await prisma.$queryRawUnsafe<Array<{ receber: string | number; pagar: string | number }>>(
      `
      SELECT
        COALESCE(SUM(CASE WHEN kind = 'RECEBER' THEN planned_amount ELSE 0 END), 0)::numeric(14,2) AS receber,
        COALESCE(SUM(CASE WHEN kind = 'PAGAR' THEN planned_amount ELSE 0 END), 0)::numeric(14,2) AS pagar
      FROM financeiro_orcamentos_mensais
      WHERE (year > $1 OR (year = $1 AND month >= $2))
        AND (year < $3 OR (year = $3 AND month <= $4))
      `,
      startYear,
      startMonth,
      endYear,
      endMonth
    );

    const realized = await prisma.$queryRawUnsafe<Array<{ receber: string | number; pagar: string | number }>>(
      `
      SELECT
        COALESCE(SUM(CASE WHEN kind = 'RECEBER' AND status = 'PAGO' THEN COALESCE(paid_amount, amount) ELSE 0 END), 0)::numeric(14,2) AS receber,
        COALESCE(SUM(CASE WHEN kind = 'PAGAR' AND status = 'PAGO' THEN COALESCE(paid_amount, amount) ELSE 0 END), 0)::numeric(14,2) AS pagar
      FROM financeiro_contas
      WHERE due_date BETWEEN $1::date AND $2::date
      `,
      startDate.toISOString().slice(0, 10),
      endDate.toISOString().slice(0, 10)
    );

    const plannedReceber = toNumber(budget[0]?.receber);
    const plannedPagar = toNumber(budget[0]?.pagar);
    const realReceber = toNumber(realized[0]?.receber);
    const realPagar = toNumber(realized[0]?.pagar);

    return reply.status(200).send({
      period: {
        start: startDate.toISOString().slice(0, 10),
        end: endDate.toISOString().slice(0, 10),
      },
      planned: {
        receber: Number(plannedReceber.toFixed(2)),
        pagar: Number(plannedPagar.toFixed(2)),
        net: Number((plannedReceber - plannedPagar).toFixed(2)),
      },
      realized: {
        receber: Number(realReceber.toFixed(2)),
        pagar: Number(realPagar.toFixed(2)),
        net: Number((realReceber - realPagar).toFixed(2)),
      },
      variance: {
        receber: Number((realReceber - plannedReceber).toFixed(2)),
        pagar: Number((realPagar - plannedPagar).toFixed(2)),
        net: Number(((realReceber - realPagar) - (plannedReceber - plannedPagar)).toFixed(2)),
      },
    });
  } catch (error) {
    server.log.error({ error }, 'Erro no orçamento vs realizado');
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// GET /financeiro/fechamento-status - Status do fechamento mensal
server.get('/financeiro/fechamento-status', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const query = request.query as { year?: string; month?: string };
  const now = new Date();
  const year = Number(query.year || now.getFullYear());
  const month = Number(query.month || now.getMonth() + 1);

  try {
    await ensureFinanceiroEstruturaTables();
    const row = await prisma.$queryRawUnsafe<Array<{
      id: string;
      year: number;
      month: number;
      status: string;
      closed_by: string | null;
      closed_at: Date | null;
      notes: string | null;
    }>>(
      `
      SELECT id, year, month, status, closed_by, closed_at, notes
      FROM financeiro_fechamentos_mensais
      WHERE year = $1 AND month = $2
      LIMIT 1
      `,
      year,
      month
    );

    return reply.status(200).send({
      year,
      month,
      status: row[0]?.status || 'ABERTO',
      closedBy: row[0]?.closed_by || null,
      closedAt: row[0]?.closed_at ? row[0].closed_at.toISOString() : null,
      notes: row[0]?.notes || null,
    });
  } catch (error) {
    server.log.error({ error }, 'Erro ao consultar fechamento mensal');
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// POST /financeiro/fechamento/close - Fecha período mensal
server.post('/financeiro/fechamento/close', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const body = (request.body || {}) as { year: number | string; month: number | string; notes?: string };
  const year = Number(body.year);
  const month = Number(body.month);
  if (!Number.isFinite(year) || !Number.isFinite(month) || month < 1 || month > 12) {
    return reply.status(400).send({ error: 'year/month inválidos' });
  }

  try {
    await ensureFinanceiroEstruturaTables();
    const id = `close_${year}_${String(month).padStart(2, '0')}`;
    await prisma.$executeRawUnsafe(
      `
      INSERT INTO financeiro_fechamentos_mensais (id, year, month, status, closed_by, closed_at, notes)
      VALUES ($1, $2, $3, 'FECHADO', $4, NOW(), $5)
      ON CONFLICT (year, month)
      DO UPDATE SET status = 'FECHADO', closed_by = EXCLUDED.closed_by, closed_at = NOW(), notes = EXCLUDED.notes, updated_at = NOW()
      `,
      id,
      year,
      month,
      request.user?.userId || null,
      (body.notes || '').trim() || null
    );
    return reply.status(200).send({ message: `Período ${String(month).padStart(2, '0')}/${year} fechado` });
  } catch (error) {
    server.log.error({ error }, 'Erro ao fechar período mensal');
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// POST /financeiro/fechamento/reopen - Reabre período mensal
server.post('/financeiro/fechamento/reopen', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const body = (request.body || {}) as { year: number | string; month: number | string; notes?: string };
  const year = Number(body.year);
  const month = Number(body.month);
  if (!Number.isFinite(year) || !Number.isFinite(month) || month < 1 || month > 12) {
    return reply.status(400).send({ error: 'year/month inválidos' });
  }

  try {
    await ensureFinanceiroEstruturaTables();
    await prisma.$executeRawUnsafe(
      `
      INSERT INTO financeiro_fechamentos_mensais (id, year, month, status, closed_by, closed_at, notes)
      VALUES ($1, $2, $3, 'ABERTO', NULL, NULL, $4)
      ON CONFLICT (year, month)
      DO UPDATE SET status = 'ABERTO', closed_by = NULL, closed_at = NULL, notes = EXCLUDED.notes, updated_at = NOW()
      `,
      `close_${year}_${String(month).padStart(2, '0')}`,
      year,
      month,
      (body.notes || '').trim() || null
    );
    return reply.status(200).send({ message: `Período ${String(month).padStart(2, '0')}/${year} reaberto` });
  } catch (error) {
    server.log.error({ error }, 'Erro ao reabrir período mensal');
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// GET /financeiro/cobranca/receber - Carteira de cobrança para contas a receber
server.get('/financeiro/cobranca/receber', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const query = request.query as { startDate?: string; endDate?: string; onlyOverdue?: string; limit?: string };
  const startDate = query.startDate ? parseDateOnlyLocal(query.startDate) : parseDateOnlyLocal(new Date().toISOString().slice(0, 10));
  const endDate = query.endDate ? parseDateOnlyLocal(query.endDate) : parseDateOnlyLocal(new Date().toISOString().slice(0, 10));
  const onlyOverdueRaw = (query.onlyOverdue || '').trim().toLowerCase();
  const onlyOverdue = onlyOverdueRaw === '1' || onlyOverdueRaw === 'true' || onlyOverdueRaw === 'yes';
  const limit = Math.max(1, Math.min(2000, Number(query.limit || 500)));

  try {
    await ensureFinanceiroEstruturaTables();
    await syncFinanceiroOverdueStatuses();

    const rows = await prisma.$queryRawUnsafe<Array<{
      id: string;
      description: string;
      counterparty: string | null;
      amount: string | number;
      due_date: Date;
      status: FinanceiroContaStatus;
      last_contact_at: Date | null;
      contacts: number;
    }>>(
      `
      SELECT
        c.id, c.description, c.counterparty, c.amount, c.due_date, c.status,
        MAX(h.created_at) AS last_contact_at,
        COUNT(h.id)::int AS contacts
      FROM financeiro_contas c
      LEFT JOIN financeiro_cobranca_historico h ON h.conta_id = c.id
      WHERE c.kind = 'RECEBER'
        AND c.status IN ('ABERTO', 'VENCIDO')
        AND c.due_date BETWEEN $1::date AND $2::date
        AND ($3::boolean = FALSE OR c.status = 'VENCIDO')
      GROUP BY c.id, c.description, c.counterparty, c.amount, c.due_date, c.status
      ORDER BY c.status DESC, c.due_date ASC
      LIMIT $4::int
      `,
      startDate.toISOString().slice(0, 10),
      endDate.toISOString().slice(0, 10),
      onlyOverdue,
      limit
    );

    return reply.status(200).send({
      total: rows.length,
      rows: rows.map((row) => ({
        id: row.id,
        description: row.description,
        counterparty: row.counterparty,
        amount: toNumber(row.amount),
        dueDate: row.due_date.toISOString().slice(0, 10),
        status: row.status,
        contacts: Number(row.contacts || 0),
        lastContactAt: row.last_contact_at ? row.last_contact_at.toISOString() : null,
      })),
    });
  } catch (error) {
    server.log.error({ error }, 'Erro ao listar carteira de cobrança');
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// POST /financeiro/cobranca/receber/:id/registrar-contato - Registro de contato de cobrança
server.post('/financeiro/cobranca/receber/:id/registrar-contato', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const params = request.params as { id: string };
  const body = (request.body || {}) as {
    channel: 'WHATSAPP' | 'EMAIL' | 'PHONE' | 'MANUAL';
    note: string;
    nextActionDate?: string;
  };

  const channel = (body.channel || 'MANUAL').toUpperCase();
  const note = (body.note || '').trim();
  const nextActionDate = (body.nextActionDate || '').trim();

  if (!note) return reply.status(400).send({ error: 'note é obrigatório' });
  if (!['WHATSAPP', 'EMAIL', 'PHONE', 'MANUAL'].includes(channel)) {
    return reply.status(400).send({ error: 'channel inválido' });
  }

  try {
    await ensureFinanceiroEstruturaTables();
    const conta = await prisma.$queryRawUnsafe<Array<{ id: string; kind: FinanceiroContaKind }>>(
      `SELECT id, kind FROM financeiro_contas WHERE id = $1 LIMIT 1`,
      params.id
    );
    if (!conta[0]) return reply.status(404).send({ error: 'Conta não encontrada' });
    if (conta[0].kind !== 'RECEBER') {
      return reply.status(400).send({ error: 'Cobrança disponível apenas para RECEBER' });
    }

    const id = `cob_${crypto.randomUUID().slice(0, 12)}`;
    await prisma.$executeRawUnsafe(
      `
      INSERT INTO financeiro_cobranca_historico (id, conta_id, channel, note, next_action_date, created_by)
      VALUES ($1, $2, $3, $4, $5::date, $6)
      `,
      id,
      params.id,
      channel,
      note,
      nextActionDate || null,
      request.user?.userId || null
    );

    return reply.status(201).send({ message: 'Contato de cobrança registrado', id });
  } catch (error) {
    server.log.error({ error }, 'Erro ao registrar contato de cobrança');
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// GET /financeiro/cobranca/receber/:id/historico - Histórico de cobrança por conta
server.get('/financeiro/cobranca/receber/:id/historico', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const params = request.params as { id: string };
  try {
    await ensureFinanceiroEstruturaTables();
    const rows = await prisma.$queryRawUnsafe<Array<{
      id: string;
      channel: string;
      note: string;
      next_action_date: Date | null;
      created_by: string | null;
      created_at: Date;
    }>>(
      `
      SELECT id, channel, note, next_action_date, created_by, created_at
      FROM financeiro_cobranca_historico
      WHERE conta_id = $1
      ORDER BY created_at DESC
      `,
      params.id
    );

    return reply.status(200).send({
      total: rows.length,
      rows: rows.map((row) => ({
        id: row.id,
        channel: row.channel,
        note: row.note,
        nextActionDate: row.next_action_date ? row.next_action_date.toISOString().slice(0, 10) : null,
        createdBy: row.created_by,
        createdAt: row.created_at.toISOString(),
      })),
    });
  } catch (error) {
    server.log.error({ error }, 'Erro ao consultar histórico de cobrança');
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// POST /financeiro/conciliacao-bancaria/import-csv - Importa extrato bancário em CSV
server.post('/financeiro/conciliacao-bancaria/import-csv', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const body = (request.body || {}) as {
    csvText?: string;
    delimiter?: string;
  };
  const csvText = (body.csvText || '').trim();
  const delimiter = body.delimiter === ';' ? ';' : ',';
  if (!csvText) return reply.status(400).send({ error: 'csvText é obrigatório' });

  try {
    await ensureFinanceiroEstruturaTables();
    const lines = csvText.split(/\r?\n/).filter((line) => line.trim().length > 0);
    if (lines.length < 2) return reply.status(400).send({ error: 'CSV sem dados suficientes' });

    const headers = splitCsvLine(lines[0], delimiter).map((h) => h.trim().toLowerCase());
    const dateIdx = headers.findIndex((h) => ['date', 'data', 'tx_date'].includes(h));
    const descIdx = headers.findIndex((h) => ['description', 'descricao', 'histórico', 'historico'].includes(h));
    const amountIdx = headers.findIndex((h) => ['amount', 'valor'].includes(h));
    const dirIdx = headers.findIndex((h) => ['direction', 'tipo', 'natureza'].includes(h));
    const docIdx = headers.findIndex((h) => ['document', 'documento', 'ref', 'referencia'].includes(h));

    if (dateIdx < 0 || descIdx < 0 || amountIdx < 0) {
      return reply.status(400).send({ error: 'CSV precisa ter colunas de data, descrição e valor' });
    }

    let imported = 0;
    for (let i = 1; i < lines.length; i += 1) {
      const cols = splitCsvLine(lines[i], delimiter);
      const rawDate = (cols[dateIdx] || '').replace(/\//g, '-').trim();
      const rawDesc = (cols[descIdx] || '').trim();
      const rawAmount = (cols[amountIdx] || '').trim();
      if (!rawDate || !rawDesc || !rawAmount) continue;

      const parsedDate = rawDate.includes('-')
        ? parseDateOnlyLocal(rawDate.length === 10 ? rawDate : new Date(rawDate).toISOString().slice(0, 10))
        : null;
      if (!parsedDate || Number.isNaN(parsedDate.getTime())) continue;

      const amount = Number(parseMoneyValue(rawAmount, NaN).toFixed(2));
      if (!Number.isFinite(amount) || amount === 0) continue;

      const rawDirection = (dirIdx >= 0 ? cols[dirIdx] || '' : '').trim().toUpperCase();
      const isOutByLabel =
        rawDirection.includes('SAI') ||
        rawDirection.includes('OUT') ||
        rawDirection.includes('DEBIT') ||
        rawDirection.includes('PAGAMENTO') ||
        rawDirection.includes('DESPESA');
      const direction = isOutByLabel || amount < 0 ? 'OUT' : 'IN';
      const documentRef = docIdx >= 0 ? (cols[docIdx] || '').trim() || null : null;

      await prisma.$executeRawUnsafe(
        `
        INSERT INTO financeiro_extrato_bancario (
          id, tx_date, description, amount, direction, document_ref, imported_by
        )
        VALUES ($1, $2::date, $3, $4, $5, $6, $7)
        `,
        `ext_${crypto.randomUUID().slice(0, 12)}`,
        parsedDate.toISOString().slice(0, 10),
        rawDesc,
        Math.abs(amount),
        direction,
        documentRef,
        request.user?.userId || null
      );
      imported += 1;
    }

    return reply.status(201).send({ message: 'Extrato importado', imported });
  } catch (error) {
    server.log.error({ error }, 'Erro ao importar extrato bancário CSV');
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// GET /financeiro/conciliacao-bancaria/extrato - Lista extrato bancário importado
// POST /financeiro/conciliacao-bancaria/import-ofx - Importa extrato bancario em OFX
server.post('/financeiro/conciliacao-bancaria/import-ofx', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const body = (request.body || {}) as {
    ofxText?: string;
    skipDuplicates?: boolean;
  };
  const ofxText = (body.ofxText || '').trim();
  const skipDuplicates = body.skipDuplicates !== false;
  if (!ofxText) return reply.status(400).send({ error: 'ofxText e obrigatorio' });

  try {
    await ensureFinanceiroEstruturaTables();
    const transactions = parseOfxTransactions(ofxText);
    if (!transactions.length) {
      return reply.status(400).send({ error: 'Nenhuma transacao OFX valida encontrada' });
    }

    let imported = 0;
    let skipped = 0;
    for (const tx of transactions) {
      if (skipDuplicates) {
        const dup = await prisma.$queryRawUnsafe<Array<{ id: string }>>(
          `
          SELECT id
          FROM financeiro_extrato_bancario
          WHERE tx_date = $1::date
            AND ABS(amount::numeric - $2::numeric) <= 0.01
            AND direction = $3
            AND (
              ($4::text IS NOT NULL AND document_ref = $4::text)
              OR (description = $5)
            )
          LIMIT 1
          `,
          tx.txDate.toISOString().slice(0, 10),
          tx.amount,
          tx.direction,
          tx.documentRef,
          tx.description
        );
        if (dup[0]) {
          skipped += 1;
          continue;
        }
      }

      await prisma.$executeRawUnsafe(
        `
        INSERT INTO financeiro_extrato_bancario (
          id, tx_date, description, amount, direction, document_ref, imported_by
        )
        VALUES ($1, $2::date, $3, $4, $5, $6, $7)
        `,
        `ext_${crypto.randomUUID().slice(0, 12)}`,
        tx.txDate.toISOString().slice(0, 10),
        tx.description,
        tx.amount,
        tx.direction,
        tx.documentRef,
        request.user?.userId || null
      );
      imported += 1;
    }

    return reply.status(201).send({
      message: 'Extrato OFX importado',
      total: transactions.length,
      imported,
      skipped,
    });
  } catch (error) {
    server.log.error({ error }, 'Erro ao importar extrato OFX');
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// POST /financeiro/conciliacao-bancaria/import-json - Importa extrato bancario via payload JSON
server.post('/financeiro/conciliacao-bancaria/import-json', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const body = (request.body || {}) as {
    payload?: unknown;
    skipDuplicates?: boolean;
  };
  const skipDuplicates = body.skipDuplicates !== false;
  const payload = body.payload;
  if (!payload || typeof payload !== 'object') {
    return reply.status(400).send({ error: 'payload JSON e obrigatorio' });
  }

  const arrayRaw = Array.isArray(payload)
    ? payload
    : Array.isArray((payload as Record<string, unknown>).transactions)
      ? ((payload as Record<string, unknown>).transactions as unknown[])
      : [];
  if (!arrayRaw.length) {
    return reply.status(400).send({ error: 'payload precisa conter uma lista de transacoes' });
  }

  try {
    await ensureFinanceiroEstruturaTables();
    const transactions = arrayRaw
      .map((item) => (item && typeof item === 'object' ? normalizeBankTransaction(item as Record<string, unknown>) : null))
      .filter((item): item is ParsedBankTransaction => item !== null);
    if (!transactions.length) {
      return reply.status(400).send({ error: 'Nenhuma transacao valida encontrada no payload' });
    }

    let imported = 0;
    let skipped = 0;
    for (const tx of transactions) {
      if (skipDuplicates) {
        const dup = await prisma.$queryRawUnsafe<Array<{ id: string }>>(
          `
          SELECT id
          FROM financeiro_extrato_bancario
          WHERE tx_date = $1::date
            AND ABS(amount::numeric - $2::numeric) <= 0.01
            AND direction = $3
            AND (
              ($4::text IS NOT NULL AND document_ref = $4::text)
              OR (description = $5)
            )
          LIMIT 1
          `,
          tx.txDate.toISOString().slice(0, 10),
          tx.amount,
          tx.direction,
          tx.documentRef,
          tx.description
        );
        if (dup[0]) {
          skipped += 1;
          continue;
        }
      }

      await prisma.$executeRawUnsafe(
        `
        INSERT INTO financeiro_extrato_bancario (
          id, tx_date, description, amount, direction, document_ref, imported_by
        )
        VALUES ($1, $2::date, $3, $4, $5, $6, $7)
        `,
        `ext_${crypto.randomUUID().slice(0, 12)}`,
        tx.txDate.toISOString().slice(0, 10),
        tx.description,
        tx.amount,
        tx.direction,
        tx.documentRef,
        request.user?.userId || null
      );
      imported += 1;
    }

    return reply.status(201).send({
      message: 'Extrato JSON importado',
      total: transactions.length,
      imported,
      skipped,
    });
  } catch (error) {
    server.log.error({ error }, 'Erro ao importar extrato JSON');
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// POST /financeiro/conciliacao-bancaria/import-cnab - Importa retorno CNAB 240/400
server.post('/financeiro/conciliacao-bancaria/import-cnab', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const body = (request.body || {}) as {
    cnabText?: string;
    layout?: '240' | '400' | 'AUTO';
    direction?: 'IN' | 'OUT';
    skipDuplicates?: boolean;
  };
  const cnabText = (body.cnabText || '').trim();
  const layout = (body.layout || 'AUTO').toUpperCase() as '240' | '400' | 'AUTO';
  const direction = (body.direction || 'IN').toUpperCase() === 'OUT' ? 'OUT' : 'IN';
  const skipDuplicates = body.skipDuplicates !== false;
  if (!cnabText) return reply.status(400).send({ error: 'cnabText e obrigatorio' });

  try {
    await ensureFinanceiroEstruturaTables();
    const lines = cnabText
      .split(/\r?\n/)
      .map((line) => line.replace(/\r/g, ''))
      .filter((line) => line.trim().length > 0);
    if (!lines.length) return reply.status(400).send({ error: 'Arquivo CNAB vazio' });

    const parsedRows: ParsedCnabTransaction[] = [];
    let invalidLines = 0;
    for (const line of lines) {
      const size = line.length;
      let parsed: ParsedCnabTransaction | null = null;
      if (layout === '240' || (layout === 'AUTO' && size >= 240 && size < 400)) {
        parsed = parseCnab240SegmentU(line, direction);
      } else if (layout === '400' || (layout === 'AUTO' && size >= 400)) {
        parsed = parseCnab400Detail(line, direction);
      } else if (layout === 'AUTO') {
        parsed = parseCnab240SegmentU(line, direction) || parseCnab400Detail(line, direction);
      }

      if (!parsed) {
        invalidLines += 1;
        continue;
      }
      parsedRows.push(parsed);
    }

    if (!parsedRows.length) {
      return reply.status(400).send({ error: 'Nenhum registro CNAB reconhecido para importacao' });
    }

    let imported = 0;
    let skipped = 0;
    for (const tx of parsedRows) {
      if (skipDuplicates) {
        const dup = await prisma.$queryRawUnsafe<Array<{ id: string }>>(
          `
          SELECT id
          FROM financeiro_extrato_bancario
          WHERE tx_date = $1::date
            AND ABS(amount::numeric - $2::numeric) <= 0.01
            AND direction = $3
            AND (
              ($4::text IS NOT NULL AND document_ref = $4::text)
              OR (description = $5)
            )
          LIMIT 1
          `,
          tx.txDate.toISOString().slice(0, 10),
          tx.amount,
          tx.direction,
          tx.documentRef,
          tx.description
        );
        if (dup[0]) {
          skipped += 1;
          continue;
        }
      }

      await prisma.$executeRawUnsafe(
        `
        INSERT INTO financeiro_extrato_bancario (
          id, tx_date, description, amount, direction, document_ref, imported_by
        )
        VALUES ($1, $2::date, $3, $4, $5, $6, $7)
        `,
        `ext_${crypto.randomUUID().slice(0, 12)}`,
        tx.txDate.toISOString().slice(0, 10),
        tx.description,
        tx.amount,
        tx.direction,
        tx.documentRef,
        request.user?.userId || null
      );
      imported += 1;
    }

    return reply.status(201).send({
      message: 'Extrato CNAB importado',
      layout,
      direction,
      total: parsedRows.length,
      imported,
      skipped,
      invalidLines,
    });
  } catch (error) {
    server.log.error({ error }, 'Erro ao importar extrato CNAB');
    return reply.status(500).send({ error: (error as Error).message });
  }
});

server.get('/financeiro/conciliacao-bancaria/extrato', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const query = request.query as { startDate?: string; endDate?: string; limit?: string };
  const startDate = query.startDate ? parseDateOnlyLocal(query.startDate) : parseDateOnlyLocal(new Date().toISOString().slice(0, 10));
  const endDate = query.endDate ? parseDateOnlyLocal(query.endDate) : parseDateOnlyLocal(new Date().toISOString().slice(0, 10));
  const limit = Math.max(1, Math.min(3000, Number(query.limit || 800)));

  try {
    await ensureFinanceiroEstruturaTables();
    const rows = await prisma.$queryRawUnsafe<Array<{
      id: string;
      tx_date: Date;
      description: string;
      amount: string | number;
      direction: string;
      document_ref: string | null;
      imported_by: string | null;
      imported_at: Date;
    }>>(
      `
      SELECT id, tx_date, description, amount, direction, document_ref, imported_by, imported_at
      FROM financeiro_extrato_bancario
      WHERE tx_date BETWEEN $1::date AND $2::date
      ORDER BY tx_date DESC, imported_at DESC
      LIMIT $3::int
      `,
      startDate.toISOString().slice(0, 10),
      endDate.toISOString().slice(0, 10),
      limit
    );

    return reply.status(200).send({
      total: rows.length,
      rows: rows.map((row) => ({
        id: row.id,
        txDate: row.tx_date.toISOString().slice(0, 10),
        description: row.description,
        amount: toNumber(row.amount),
        direction: row.direction,
        documentRef: row.document_ref,
        importedBy: row.imported_by,
        importedAt: row.imported_at.toISOString(),
      })),
    });
  } catch (error) {
    server.log.error({ error }, 'Erro ao listar extrato bancário');
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// GET /financeiro/conciliacao-bancaria/resumo - Resumo de match entre extrato e contas pagas
server.get('/financeiro/conciliacao-bancaria/resumo', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const query = request.query as { startDate?: string; endDate?: string };
  const startDate = query.startDate ? parseDateOnlyLocal(query.startDate) : parseDateOnlyLocal(new Date().toISOString().slice(0, 10));
  const endDate = query.endDate ? parseDateOnlyLocal(query.endDate) : parseDateOnlyLocal(new Date().toISOString().slice(0, 10));

  try {
    await ensureFinanceiroEstruturaTables();
    const rows = await prisma.$queryRawUnsafe<Array<{
      extrato_total: number;
      matched_count: number;
      matched_amount: string | number;
    }>>(
      `
      WITH extrato AS (
        SELECT id, tx_date, amount, direction
        FROM financeiro_extrato_bancario
        WHERE tx_date BETWEEN $1::date AND $2::date
      ),
      contas AS (
        SELECT id, kind, COALESCE(paid_amount, amount) AS paid_amount, DATE(paid_at) AS paid_day
        FROM financeiro_contas
        WHERE status = 'PAGO'
          AND paid_at IS NOT NULL
          AND DATE(paid_at) BETWEEN $1::date AND $2::date
      ),
      match_rows AS (
        SELECT e.id
        FROM extrato e
        JOIN contas c
          ON c.paid_day = e.tx_date
         AND ABS((c.paid_amount::numeric) - (e.amount::numeric)) <= 0.01
         AND ((e.direction = 'IN' AND c.kind = 'RECEBER') OR (e.direction = 'OUT' AND c.kind = 'PAGAR'))
      )
      SELECT
        (SELECT COUNT(*)::int FROM extrato) AS extrato_total,
        (SELECT COUNT(*)::int FROM match_rows) AS matched_count,
        (SELECT COALESCE(SUM(e.amount), 0)::numeric(14,2) FROM extrato e JOIN match_rows m ON m.id = e.id) AS matched_amount
      `
      ,
      startDate.toISOString().slice(0, 10),
      endDate.toISOString().slice(0, 10)
    );

    const total = rows[0]?.extrato_total || 0;
    const matched = rows[0]?.matched_count || 0;
    const matchedAmount = toNumber(rows[0]?.matched_amount);
    return reply.status(200).send({
      totalEntries: total,
      matchedEntries: matched,
      unmatchedEntries: Math.max(0, total - matched),
      matchedAmount: Number(matchedAmount.toFixed(2)),
      matchPct: total > 0 ? Number(((matched / total) * 100).toFixed(2)) : 0,
    });
  } catch (error) {
    server.log.error({ error }, 'Erro no resumo de conciliação bancária');
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// GET /financeiro/conciliacao-bancaria/matches - Lista status de match persistido do extrato
server.get('/financeiro/conciliacao-bancaria/matches', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const query = request.query as {
    startDate?: string;
    endDate?: string;
    status?: 'MATCHED' | 'UNMATCHED' | 'ALL';
    limit?: string;
  };
  const startDate = query.startDate ? parseDateOnlyLocal(query.startDate) : parseDateOnlyLocal(new Date().toISOString().slice(0, 10));
  const endDate = query.endDate ? parseDateOnlyLocal(query.endDate) : parseDateOnlyLocal(new Date().toISOString().slice(0, 10));
  const status = ((query.status || 'ALL') as string).toUpperCase();
  const limit = Math.max(1, Math.min(5000, Number(query.limit || 1000)));

  try {
    await ensureFinanceiroEstruturaTables();
    const rows = await prisma.$queryRawUnsafe<Array<{
      id: string;
      tx_date: Date;
      description: string;
      amount: string | number;
      direction: string;
      document_ref: string | null;
      matched_conta_id: string | null;
      matched_at: Date | null;
      match_score: string | number | null;
      match_rule: string | null;
      manual_match: boolean;
      match_note: string | null;
      conta_kind: string | null;
      conta_description: string | null;
      conta_amount: string | number | null;
      conta_paid_at: Date | null;
    }>>(
      `
      SELECT
        e.id, e.tx_date, e.description, e.amount, e.direction, e.document_ref,
        e.matched_conta_id, e.matched_at, e.match_score, e.match_rule, e.manual_match, e.match_note,
        c.kind AS conta_kind, c.description AS conta_description, COALESCE(c.paid_amount, c.amount) AS conta_amount, c.paid_at AS conta_paid_at
      FROM financeiro_extrato_bancario e
      LEFT JOIN financeiro_contas c ON c.id = e.matched_conta_id
      WHERE e.tx_date BETWEEN $1::date AND $2::date
        AND (
          $3::text = 'ALL'
          OR ($3::text = 'MATCHED' AND e.matched_conta_id IS NOT NULL)
          OR ($3::text = 'UNMATCHED' AND e.matched_conta_id IS NULL)
        )
      ORDER BY e.tx_date DESC, e.imported_at DESC
      LIMIT $4::int
      `,
      startDate.toISOString().slice(0, 10),
      endDate.toISOString().slice(0, 10),
      ['MATCHED', 'UNMATCHED', 'ALL'].includes(status) ? status : 'ALL',
      limit
    );

    return reply.status(200).send({
      total: rows.length,
      rows: rows.map((row) => ({
        id: row.id,
        txDate: row.tx_date.toISOString().slice(0, 10),
        description: row.description,
        amount: toNumber(row.amount),
        direction: row.direction,
        documentRef: row.document_ref,
        matchedContaId: row.matched_conta_id,
        matchedAt: row.matched_at ? row.matched_at.toISOString() : null,
        matchScore: row.match_score !== null ? toNumber(row.match_score) : null,
        matchRule: row.match_rule,
        manualMatch: row.manual_match,
        matchNote: row.match_note,
        conta: row.conta_kind
          ? {
              kind: row.conta_kind,
              description: row.conta_description,
              amount: row.conta_amount !== null ? toNumber(row.conta_amount) : null,
              paidAt: row.conta_paid_at ? row.conta_paid_at.toISOString() : null,
            }
          : null,
      })),
    });
  } catch (error) {
    server.log.error({ error }, 'Erro ao listar matches da conciliação bancária');
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// GET /financeiro/conciliacao-bancaria/export.csv - Exporta conciliação bancária detalhada
server.get('/financeiro/conciliacao-bancaria/export.csv', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const query = request.query as {
    startDate?: string;
    endDate?: string;
    status?: 'MATCHED' | 'UNMATCHED' | 'ALL';
    limit?: string;
  };
  const startDate = query.startDate ? parseDateOnlyLocal(query.startDate) : parseDateOnlyLocal(new Date().toISOString().slice(0, 10));
  const endDate = query.endDate ? parseDateOnlyLocal(query.endDate) : parseDateOnlyLocal(new Date().toISOString().slice(0, 10));
  const status = ((query.status || 'ALL') as string).toUpperCase();
  const limit = Math.max(1, Math.min(10000, Number(query.limit || 3000)));

  try {
    await ensureFinanceiroEstruturaTables();
    const rows = await prisma.$queryRawUnsafe<Array<{
      id: string;
      tx_date: Date;
      description: string;
      amount: string | number;
      direction: string;
      document_ref: string | null;
      matched_conta_id: string | null;
      matched_at: Date | null;
      match_score: string | number | null;
      match_rule: string | null;
      manual_match: boolean;
      match_note: string | null;
      conta_kind: string | null;
      conta_description: string | null;
      conta_amount: string | number | null;
      conta_paid_at: Date | null;
      conta_status: string | null;
    }>>(
      `
      SELECT
        e.id, e.tx_date, e.description, e.amount, e.direction, e.document_ref,
        e.matched_conta_id, e.matched_at, e.match_score, e.match_rule, e.manual_match, e.match_note,
        c.kind AS conta_kind, c.description AS conta_description, COALESCE(c.paid_amount, c.amount) AS conta_amount, c.paid_at AS conta_paid_at, c.status AS conta_status
      FROM financeiro_extrato_bancario e
      LEFT JOIN financeiro_contas c ON c.id = e.matched_conta_id
      WHERE e.tx_date BETWEEN $1::date AND $2::date
        AND (
          $3::text = 'ALL'
          OR ($3::text = 'MATCHED' AND e.matched_conta_id IS NOT NULL)
          OR ($3::text = 'UNMATCHED' AND e.matched_conta_id IS NULL)
        )
      ORDER BY e.tx_date DESC, e.imported_at DESC
      LIMIT $4::int
      `,
      startDate.toISOString().slice(0, 10),
      endDate.toISOString().slice(0, 10),
      ['MATCHED', 'UNMATCHED', 'ALL'].includes(status) ? status : 'ALL',
      limit
    );

    const header = [
      'extrato_id',
      'data_extrato',
      'descricao_extrato',
      'valor_extrato',
      'direcao_extrato',
      'documento_ref',
      'status_match',
      'regra_match',
      'score_match',
      'manual_match',
      'observacao_match',
      'data_match',
      'conta_id',
      'conta_tipo',
      'conta_descricao',
      'conta_valor',
      'conta_status',
      'conta_data_pagamento',
    ];
    const escape = (v: string | number | null | undefined) => {
      if (v === null || v === undefined) return '';
      const s = String(v);
      if (s.includes('"') || s.includes(',') || s.includes('\n') || s.includes('\r')) {
        return `"${s.replace(/"/g, '""')}"`;
      }
      return s;
    };

    const lines = rows.map((row) => {
      const statusMatch = row.matched_conta_id ? 'MATCHED' : 'UNMATCHED';
      return [
        row.id,
        row.tx_date.toISOString().slice(0, 10),
        row.description,
        Number(toNumber(row.amount).toFixed(2)),
        row.direction,
        row.document_ref,
        statusMatch,
        row.match_rule || '',
        row.match_score !== null ? Number(toNumber(row.match_score).toFixed(2)) : '',
        row.manual_match ? 'TRUE' : 'FALSE',
        row.match_note,
        row.matched_at ? row.matched_at.toISOString() : '',
        row.matched_conta_id,
        row.conta_kind,
        row.conta_description,
        row.conta_amount !== null ? Number(toNumber(row.conta_amount).toFixed(2)) : '',
        row.conta_status,
        row.conta_paid_at ? row.conta_paid_at.toISOString() : '',
      ].map(escape).join(',');
    });

    const csv = [header.join(','), ...lines].join('\n');
    const filename = `conciliacao_bancaria_${startDate.toISOString().slice(0, 10)}_${endDate.toISOString().slice(0, 10)}.csv`;
    reply
      .header('Content-Type', 'text/csv; charset=utf-8')
      .header('Content-Disposition', `attachment; filename="${filename}"`)
      .send(csv);
  } catch (error) {
    server.log.error({ error }, 'Erro ao exportar conciliação bancária CSV');
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// POST /financeiro/conciliacao-bancaria/auto-match - Conciliação automática extrato x contas pagas
server.post('/financeiro/conciliacao-bancaria/auto-match', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const body = (request.body || {}) as {
    startDate?: string;
    endDate?: string;
    toleranceAmount?: number | string;
    maxDayDiff?: number | string;
    overwriteExisting?: boolean;
  };
  const startDate = body.startDate ? parseDateOnlyLocal(body.startDate) : parseDateOnlyLocal(new Date().toISOString().slice(0, 10));
  const endDate = body.endDate ? parseDateOnlyLocal(body.endDate) : parseDateOnlyLocal(new Date().toISOString().slice(0, 10));
  const toleranceAmount = Number(parseMoneyValue(body.toleranceAmount ?? 0.01, 0.01).toFixed(2));
  const maxDayDiff = Math.max(0, Math.min(10, Number(body.maxDayDiff ?? 1)));
  const overwriteExisting = Boolean(body.overwriteExisting);

  try {
    await ensureFinanceiroEstruturaTables();
    const extratoRows = await prisma.$queryRawUnsafe<Array<{
      id: string;
      tx_date: Date;
      amount: string | number;
      direction: 'IN' | 'OUT';
      matched_conta_id: string | null;
      document_ref: string | null;
    }>>(
      `
      SELECT id, tx_date, amount, direction, matched_conta_id, document_ref
      FROM financeiro_extrato_bancario
      WHERE tx_date BETWEEN $1::date AND $2::date
      ORDER BY tx_date ASC, imported_at ASC
      `,
      startDate.toISOString().slice(0, 10),
      endDate.toISOString().slice(0, 10)
    );

    const contasRows = await prisma.$queryRawUnsafe<Array<{
      id: string;
      kind: 'RECEBER' | 'PAGAR';
      paid_amount: string | number | null;
      amount: string | number;
      paid_day: Date;
      source_id: string | null;
      description: string;
    }>>(
      `
      SELECT id, kind, paid_amount, amount, DATE(paid_at) AS paid_day, source_id, description
      FROM financeiro_contas
      WHERE status = 'PAGO'
        AND paid_at IS NOT NULL
        AND DATE(paid_at) BETWEEN ($1::date - ($3::int * INTERVAL '1 day')) AND ($2::date + ($3::int * INTERVAL '1 day'))
      `,
      startDate.toISOString().slice(0, 10),
      endDate.toISOString().slice(0, 10),
      maxDayDiff
    );

    const alreadyUsedConta = new Set<string>();
    const matchedRows: Array<{ extratoId: string; contaId: string; score: number; amountDiff: number; dayDiff: number }> = [];

    const getDayDiff = (a: Date, b: Date) => {
      const ad = new Date(a);
      const bd = new Date(b);
      ad.setHours(0, 0, 0, 0);
      bd.setHours(0, 0, 0, 0);
      return Math.abs(Math.round((ad.getTime() - bd.getTime()) / (24 * 60 * 60 * 1000)));
    };

    for (const ext of extratoRows) {
      if (!overwriteExisting && ext.matched_conta_id) continue;
      const expectedKind = ext.direction === 'IN' ? 'RECEBER' : 'PAGAR';
      const extAmount = toNumber(ext.amount);

      const candidates = contasRows
        .filter((c) => c.kind === expectedKind)
        .filter((c) => !alreadyUsedConta.has(c.id))
        .map((c) => {
          const contaAmount = toNumber(c.paid_amount ?? c.amount);
          const amountDiff = Math.abs(contaAmount - extAmount);
          const dayDiff = getDayDiff(ext.tx_date, c.paid_day);
          const extDoc = (ext.document_ref || '').trim().toLowerCase();
          const sourceId = (c.source_id || '').toLowerCase();
          const desc = (c.description || '').toLowerCase();
          const docMatch =
            extDoc.length > 0 &&
            (sourceId.includes(extDoc) || desc.includes(extDoc));
          return { conta: c, amountDiff, dayDiff, docMatch };
        })
        .filter((c) => c.amountDiff <= toleranceAmount && c.dayDiff <= maxDayDiff)
        .sort((a, b) => {
          if (a.docMatch !== b.docMatch) return a.docMatch ? -1 : 1;
          if (a.amountDiff !== b.amountDiff) return a.amountDiff - b.amountDiff;
          if (a.dayDiff !== b.dayDiff) return a.dayDiff - b.dayDiff;
          return a.conta.id.localeCompare(b.conta.id);
        });

      const best = candidates[0];
      if (!best) continue;

      const docBonus = best.docMatch ? 15 : 0;
      const score = Math.max(0, Number((100 - best.amountDiff * 100 - best.dayDiff * 5 + docBonus).toFixed(2)));
      const rule = best.docMatch ? 'AUTO_DOC' : 'AUTO';
      await prisma.$executeRawUnsafe(
        `
        UPDATE financeiro_extrato_bancario
        SET matched_conta_id = $2,
            matched_at = NOW(),
            match_score = $3,
            match_rule = $4,
            manual_match = FALSE,
            match_note = NULL
        WHERE id = $1
        `,
        ext.id,
        best.conta.id,
        score,
        rule
      );

      alreadyUsedConta.add(best.conta.id);
      matchedRows.push({
        extratoId: ext.id,
        contaId: best.conta.id,
        score,
        amountDiff: Number(best.amountDiff.toFixed(2)),
        dayDiff: best.dayDiff,
      });
    }

    return reply.status(200).send({
      message: 'Conciliação automática executada',
      matched: matchedRows.length,
      rows: matchedRows,
      toleranceAmount,
      maxDayDiff,
    });
  } catch (error) {
    server.log.error({ error }, 'Erro na conciliação automática bancária');
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// POST /financeiro/conciliacao-bancaria/manual-match - Vincula manualmente extrato a uma conta
server.post('/financeiro/conciliacao-bancaria/manual-match', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const body = (request.body || {}) as {
    extratoId?: string;
    contaId?: string;
    note?: string;
    force?: boolean;
  };
  const extratoId = (body.extratoId || '').trim();
  const contaId = (body.contaId || '').trim();
  const note = (body.note || '').trim() || null;
  const force = Boolean(body.force);

  if (!extratoId) return reply.status(400).send({ error: 'extratoId e obrigatorio' });
  if (!contaId) return reply.status(400).send({ error: 'contaId e obrigatorio' });

  try {
    await ensureFinanceiroEstruturaTables();
    const extrato = await prisma.$queryRawUnsafe<Array<{
      id: string;
      tx_date: Date;
      amount: string | number;
      direction: 'IN' | 'OUT';
      matched_conta_id: string | null;
    }>>(
      `
      SELECT id, tx_date, amount, direction, matched_conta_id
      FROM financeiro_extrato_bancario
      WHERE id = $1
      LIMIT 1
      `,
      extratoId
    );
    if (!extrato[0]) return reply.status(404).send({ error: 'Lançamento de extrato nao encontrado' });

    const conta = await prisma.$queryRawUnsafe<Array<{
      id: string;
      kind: 'RECEBER' | 'PAGAR';
      amount: string | number;
      paid_amount: string | number | null;
      paid_at: Date | null;
      status: string;
    }>>(
      `
      SELECT id, kind, amount, paid_amount, paid_at, status
      FROM financeiro_contas
      WHERE id = $1
      LIMIT 1
      `,
      contaId
    );
    if (!conta[0]) return reply.status(404).send({ error: 'Conta financeira nao encontrada' });
    if (conta[0].status !== 'PAGO' || !conta[0].paid_at) {
      return reply.status(409).send({ error: 'Conta precisa estar PAGA para conciliar com extrato' });
    }

    const expectedKind = extrato[0].direction === 'IN' ? 'RECEBER' : 'PAGAR';
    const amountDiff = Math.abs(toNumber(extrato[0].amount) - toNumber(conta[0].paid_amount ?? conta[0].amount));
    if (!force) {
      if (conta[0].kind !== expectedKind) {
        return reply.status(409).send({ error: 'Direção do extrato incompatível com natureza da conta. Use force=true para sobrescrever.' });
      }
      if (amountDiff > 0.01) {
        return reply.status(409).send({ error: 'Valor incompatível entre extrato e conta. Use force=true para sobrescrever.' });
      }
    }

    await prisma.$executeRawUnsafe(
      `
      UPDATE financeiro_extrato_bancario
      SET matched_conta_id = $2,
          matched_at = NOW(),
          match_score = $3,
          match_rule = 'MANUAL',
          manual_match = TRUE,
          match_note = $4
      WHERE id = $1
      `,
      extratoId,
      contaId,
      Number((force ? 70 : 100).toFixed(2)),
      note
    );

    return reply.status(200).send({
      message: 'Match manual registrado com sucesso',
      extratoId,
      contaId,
      amountDiff: Number(amountDiff.toFixed(2)),
      forced: force,
    });
  } catch (error) {
    server.log.error({ error }, 'Erro ao registrar match manual bancário');
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// POST /payment/cancel - Cancelar pagamento
server.post('/payment/cancel', { preHandler: [authenticateToken, requireCashier] }, async (request, reply) => {
  const canCancelPayment = await hasOperationalPermission(
    request.user!.userId,
    request.user!.role as 'ADMIN' | 'CASHIER' | 'GATE',
    'pdv.cancel.payment'
  );
  if (!canCancelPayment) {
    return reply.status(403).send({ error: 'Perfil sem permissao para cancelar pagamento.' });
  }

  const body = request.body as {
    transactionId: string;
    orderId: string;
    reason?: string;
  };

  try {
    // Regra de estorno: nunca permitir cancelamento de pagamento
    // se houver qualquer ingresso já utilizado na venda.
    const orderForRefundGuard = await prisma.order.findUnique({
      where: { id: body.orderId },
      select: {
        id: true,
        OrderItem: {
          select: {
            TicketInstance: {
              select: {
                usedCount: true,
              },
            },
          },
        },
      },
    });

    if (orderForRefundGuard) {
      const hasUsedTickets = orderForRefundGuard.OrderItem.some((item) =>
        item.TicketInstance.some((instance) => Number(instance.usedCount || 0) > 0)
      );
      if (hasUsedTickets) {
        return reply.status(409).send({
          error: 'Não é possível estornar pagamento de venda com ingresso já utilizado',
        });
      }
    }

    const response = await paymentService.cancelPayment({
      transactionId: body.transactionId,
      orderId: body.orderId,
      reason: (body.reason || 'Cancelado pelo operador').trim(),
      metadata: {
        channel: 'pdv',
      },
    });
    await auditRequest(request, {
      action: 'PDV_PAYMENT_CANCEL',
      entityType: 'PAYMENT',
      entityId: body.transactionId,
      details: {
        orderId: body.orderId,
        reason: (body.reason || 'Cancelado pelo operador').trim(),
        approvedByAdminId: null,
      },
    });

    return reply.status(200).send(response);
  } catch (error) {
    await auditRequest(request, {
      action: 'PDV_PAYMENT_CANCEL',
      entityType: 'PAYMENT',
      entityId: body.transactionId || null,
      status: 'FAILURE',
      details: {
        orderId: body.orderId || null,
        error: (error as Error).message,
      },
    });
    server.log.error({ error }, 'Erro ao cancelar pagamento');
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// POST /payment/tef/reprint - Reimpressão de comprovante TEF
server.post('/payment/tef/reprint', { preHandler: [authenticateToken, requireCashier] }, async (request, reply) => {
  const body = request.body as { transactionId: string };

  try {
    if (!body?.transactionId || typeof body.transactionId !== 'string') {
      return reply.status(400).send({ error: 'transactionId obrigatorio' });
    }
    const receipt = await paymentService.reprintReceipt(body.transactionId);
    return reply.status(200).send({ receipt });
  } catch (error) {
    server.log.error({ error }, 'Erro ao reimprimir comprovante');
    const message = (error as Error).message || 'Erro ao reimprimir comprovante';
    if (/nao encontrado|não encontrado/i.test(message)) {
      return reply.status(404).send({ error: message });
    }
    if (/obrigatorio|obrigatório|invalido|inválido/i.test(message)) {
      return reply.status(400).send({ error: message });
    }
    return reply.status(500).send({ error: message });
  }
});

// POST /payment/mock/confirm/:transactionId - Forcar confirmacao PIX em mock (homologacao)
server.post('/payment/mock/confirm/:transactionId', { preHandler: [authenticateToken, requireCashier] }, async (request, reply) => {
  const { transactionId } = request.params as { transactionId: string };
  const pixMode = (process.env.PIX_MODE || 'mock').trim().toLowerCase();
  const pixProvider = (process.env.PIX_PROVIDER || 'mock').trim().toLowerCase();

  if (!(pixMode === 'mock' || pixProvider === 'mock')) {
    return reply.status(409).send({ error: 'Confirmacao mock disponivel apenas em PIX mock' });
  }

  if (!transactionId || !transactionId.startsWith('pix_')) {
    return reply.status(400).send({ error: 'transactionId PIX invalido' });
  }

  try {
    await paymentService.handlePixWebhook(transactionId);
    const status = await paymentService.queryPayment(transactionId);
    return reply.status(200).send({
      success: true,
      transactionId,
      status: status.status,
      message: status.message || 'PIX mock confirmado',
    });
  } catch (error) {
    server.log.error({ error, transactionId }, 'Erro ao forcar confirmacao PIX mock');
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// POST /payment/tef/admin-cancel - Cancelamento administrativo TEF (com senha)
server.post('/payment/tef/admin-cancel', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const body = request.body as {
    transactionId: string;
    password: string;
  };

  try {
    const password = String(body.password || '').trim();
    if (!password) {
      return reply.status(400).send({ error: 'Senha gerencial obrigatoria' });
    }
    const admin = await AuthService.verifyActiveAdminPassword(password);
    if (!admin) {
      return reply.status(422).send({ error: 'Senha gerencial invalida' });
    }

    const response = await paymentService.administrativeCancel(
      body.transactionId,
      password
    );
    await auditRequest(request, {
      action: 'TEF_ADMIN_CANCEL',
      entityType: 'TEF_TRANSACTION',
      entityId: body.transactionId,
      details: { success: true },
    });

    return reply.status(200).send(response);
  } catch (error) {
    await auditRequest(request, {
      action: 'TEF_ADMIN_CANCEL',
      entityType: 'TEF_TRANSACTION',
      entityId: body.transactionId,
      status: 'FAILURE',
      details: { error: (error as Error).message },
    });
    server.log.error({ error }, 'Erro ao realizar cancelamento administrativo');
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// POST /payment/tef/close-batch - Fechamento de lote TEF
server.post('/payment/tef/close-batch', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  try {
    const response = await paymentService.closeTefBatch();
    await auditRequest(request, {
      action: 'TEF_BATCH_CLOSE',
      entityType: 'TEF_BATCH',
      details: { success: true },
    });
    return reply.status(200).send(response);
  } catch (error) {
    await auditRequest(request, {
      action: 'TEF_BATCH_CLOSE',
      entityType: 'TEF_BATCH',
      status: 'FAILURE',
      details: { error: (error as Error).message },
    });
    server.log.error({ error }, 'Erro ao fechar lote TEF');
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// GET /payment/tef/pending - Consultar transações TEF pendentes
server.get('/payment/tef/pending', { preHandler: [authenticateToken, requireCashier] }, async (request, reply) => {
  try {
    const pending = await paymentService.queryPendingTefTransactions();
    return reply.status(200).send({ transactions: pending });
  } catch (error) {
    server.log.error({ error }, 'Erro ao consultar transações pendentes');
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// GET /payment/tef/recovery-pending - Pendências TEF após reinício que exigem conferência
server.get('/payment/tef/recovery-pending', { preHandler: [authenticateToken, requireAdmin] }, async (_request, reply) => {
  try {
    const items = await paymentService.getTefRecoveryPendingItems();
    return reply.status(200).send({
      count: items.length,
      items,
    });
  } catch (error) {
    server.log.error({ error }, 'Erro ao consultar pendências de recuperação TEF');
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// POST /payment/tef/approve - Aprovar transação TEF manualmente
server.post('/payment/tef/approve', { preHandler: [authenticateToken, requireCashier] }, async (request, reply) => {
  const body = request.body as { transactionId: string };

  console.log('✅ [PAYMENT TEF] Aprovando transação manualmente:', body.transactionId);

  try {
    const response = await paymentService.approveTransaction(body.transactionId);
    console.log('✅ [PAYMENT TEF] Transação aprovada:', response);
    return reply.status(200).send(response);
  } catch (error) {
    console.error('❌ [PAYMENT TEF] Erro ao aprovar transação:', error);
    server.log.error({ error }, 'Erro ao aprovar transação TEF');
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// POST /payment/tef/decline - Recusar transação TEF manualmente
server.post('/payment/tef/decline', { preHandler: [authenticateToken, requireCashier] }, async (request, reply) => {
  const body = request.body as { transactionId: string };

  console.log('❌ [PAYMENT TEF] Recusando transação manualmente:', body.transactionId);

  try {
    const response = await paymentService.declineTransaction(body.transactionId);
    console.log('❌ [PAYMENT TEF] Transação recusada:', response);
    return reply.status(200).send(response);
  } catch (error) {
    console.error('❌ [PAYMENT TEF] Erro ao recusar transação:', error);
    server.log.error({ error }, 'Erro ao recusar transação TEF');
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// ============================================================================
// ROTAS CLISITEF - Integração com DLL CliSiTef32I
// ============================================================================

// POST /payment/clisitef/transacao - Realizar transação TEF via CliSiTef
server.post('/payment/clisitef/transacao', { preHandler: [authenticateToken, requireCashier] }, async (request, reply) => {
  const body = request.body as {
    tipo: 'CREDITO' | 'DEBITO';
    valor: number;
    cupomFiscal?: string;
    operador?: string;
  };

  console.log('💳 [CLISITEF] Iniciando transação:', body);

  try {
    const cliSitef = getCliSitefService();
    
    // Configurar (se ainda não foi configurado)
    await cliSitef.configurar();

    // Realizar pagamento
    const resultado = await cliSitef.realizarPagamento(
      body.tipo,
      body.valor,
      body.cupomFiscal,
      body.operador
    );

    console.log('✅ [CLISITEF] Resultado:', resultado);
    
    if (resultado.sucesso) {
      // Auto-confirmar se sucesso
      await cliSitef.confirmarTransacao(true, body.cupomFiscal);
    }

    return reply.status(200).send(resultado);
  } catch (error) {
    console.error('❌ [CLISITEF] Erro na transação:', error);
    return reply.status(500).send({ 
      sucesso: false,
      codigo: -1,
      mensagem: (error as Error).message 
    });
  }
});

// POST /payment/clisitef/confirmar - Confirmar transação TEF
server.post('/payment/clisitef/confirmar', { preHandler: [authenticateToken, requireCashier] }, async (request, reply) => {
  const body = request.body as {
    confirma: boolean;
    cupomFiscal?: string;
  };

  console.log(`💳 [CLISITEF] ${body.confirma ? 'Confirmando' : 'Desfazendo'} transação...`);

  try {
    const cliSitef = getCliSitefService();
    await cliSitef.confirmarTransacao(body.confirma, body.cupomFiscal);

    return reply.status(200).send({ 
      sucesso: true,
      mensagem: body.confirma ? 'Transação confirmada' : 'Transação desfeita'
    });
  } catch (error) {
    console.error('❌ [CLISITEF] Erro ao confirmar/desfazer:', error);
    return reply.status(500).send({ 
      sucesso: false,
      mensagem: (error as Error).message 
    });
  }
});

// GET /payment/clisitef/session - Consultar sessao interativa atual do CliSiTef
server.get('/payment/clisitef/session', { preHandler: [authenticateToken, requireCashier] }, async (_request, reply) => {
  try {
    const cliSitef = getCliSitefService();
    if (typeof cliSitef.getCurrentSessionSnapshot !== 'function') {
      return reply.status(200).send({ session: null, mode: 'mock' });
    }

    const session = cliSitef.getCurrentSessionSnapshot();
    return reply.status(200).send({ session, mode: 'real' });
  } catch (error) {
    console.error('❌ [CLISITEF] Erro ao consultar sessao:', error);
    return reply.status(500).send({
      error: (error as Error).message || 'Falha ao consultar sessao interativa do CliSiTef',
    });
  }
});

// POST /payment/clisitef/session/respond - Responder solicitacao interativa do CliSiTef
server.post('/payment/clisitef/session/respond', { preHandler: [authenticateToken, requireCashier] }, async (request, reply) => {
  const body = request.body as {
    requestId: string;
    value?: string;
    menuOption?: string;
    confirmed?: boolean;
    continueCode?: number;
  };

  try {
    const cliSitef = getCliSitefService();
    if (typeof cliSitef.submitOperatorInteraction !== 'function') {
      return reply.status(409).send({ error: 'Sessao interativa do CliSiTef indisponivel no modo atual.' });
    }

    const session = cliSitef.submitOperatorInteraction(body);
    return reply.status(200).send({
      success: true,
      message: 'Resposta do operador registrada no loop do CliSiTef.',
      session,
    });
  } catch (error) {
    console.error('❌ [CLISITEF] Erro ao responder interacao:', error);
    return reply.status(400).send({
      success: false,
      error: (error as Error).message || 'Falha ao responder solicitacao do CliSiTef',
    });
  }
});

// POST /payment/clisitef/session/cancel - Cancelar solicitacao interativa pendente do CliSiTef
server.post('/payment/clisitef/session/cancel', { preHandler: [authenticateToken, requireCashier] }, async (request, reply) => {
  const body = request.body as { reason?: string };

  try {
    const cliSitef = getCliSitefService();
    if (typeof cliSitef.cancelPendingInteraction !== 'function') {
      return reply.status(409).send({ error: 'Cancelamento interativo do CliSiTef indisponivel no modo atual.' });
    }

    const session = cliSitef.cancelPendingInteraction(body?.reason || 'Cancelado pelo operador');
    return reply.status(200).send({
      success: true,
      message: 'Solicitacao interativa cancelada.',
      session,
    });
  } catch (error) {
    console.error('❌ [CLISITEF] Erro ao cancelar interacao:', error);
    return reply.status(400).send({
      success: false,
      error: (error as Error).message || 'Falha ao cancelar solicitacao do CliSiTef',
    });
  }
});

// ============================================================================
// ROTAS ANTIGAS (PinPad direto) - Manter para compatibilidade
// ============================================================================

// POST /hardware/pinpad/read-card - Leitura de cartão via PinPad (DEPRECATED - usar CliSiTef)
server.post('/hardware/pinpad/read-card', { preHandler: [authenticateToken, requireCashier] }, async (request, reply) => {
  const body = request.body as {
    amount: number;
    transactionType: 'CREDITO' | 'DEBITO';
  };

  console.log('âš ï¸  [PINPAD] Rota deprecated - use /payment/clisitef/transacao');
  console.log('💳 [PINPAD] Iniciando leitura de cartão:', body);

  try {
    const cardData = await pinpadService.iniciarLeituraCartao(body.amount, body.transactionType);
    
    console.log('✅ [PINPAD] Cartão lido com sucesso:', cardData.pan);
    return reply.status(200).send({ success: true, cardData });
  } catch (error) {
    console.error('❌ [PINPAD] Erro ao ler cartão:', error);
    return reply.status(500).send({ 
      success: false, 
      error: (error as Error).message 
    });
  }
});

// POST /hardware/pinpad/cancel - Cancelar operação de leitura
server.post('/hardware/pinpad/cancel', { preHandler: [authenticateToken, requireCashier] }, async (request, reply) => {
  console.log('❌ [PINPAD] Cancelando operação...');

  try {
    await pinpadService.cancelarOperacao();
    
    return reply.status(200).send({ success: true, message: 'Operação cancelada' });
  } catch (error) {
    console.error('❌ [PINPAD] Erro ao cancelar:', error);
    return reply.status(500).send({ 
      success: false, 
      error: (error as Error).message 
    });
  }
});

// GET /hardware/pinpad/status - Status do PinPad
server.get('/hardware/pinpad/status', { preHandler: [authenticateToken, requireCashier] }, async (request, reply) => {
  try {
    const status = pinpadService.getStatus();
    
    return reply.status(200).send(status);
  } catch (error) {
    return reply.status(500).send({ 
      isConnected: false,
      isReading: false,
      lastError: (error as Error).message
    });
  }
});

// POST /hardware/pinpad/simulate - Simular comunicacao com PinPad (modo real ou mock)
server.post('/hardware/pinpad/simulate', { preHandler: [authenticateToken, requireCashier] }, async (request, reply) => {
  const body = (request.body || {}) as {
    action?: 'read-card' | 'display-pix' | 'message';
    amount?: number;
    transactionType?: 'CREDITO' | 'DEBITO';
    pixPayload?: string;
    line1?: string;
    line2?: string;
  };

  const action = String(body.action || '').trim().toLowerCase();

  try {
    if (action === 'read-card') {
      const amount = Number(body.amount || 1);
      const transactionType = body.transactionType === 'DEBITO' ? 'DEBITO' : 'CREDITO';
      const cardData = await pinpadService.iniciarLeituraCartao(amount, transactionType, 20000);
      return reply.status(200).send({ success: true, action: 'read-card', cardData, status: pinpadService.getStatus() });
    }

    if (action === 'display-pix') {
      const amount = Number(body.amount || 1);
      const pixPayload =
        (body.pixPayload && String(body.pixPayload).trim()) ||
        '00020126580014BR.GOV.BCB.PIX0136SIMULACAO-PINPAD-PIX52040000530398654041.005802BR5925AQUATICKET SIMULACAO6009SAO PAULO62070503***6304ABCD';
      const result = await pinpadService.exibirPixQrCode(pixPayload, amount);
      return reply.status(200).send({ success: true, action: 'display-pix', result, status: pinpadService.getStatus() });
    }

    if (action === 'message') {
      const line1 = String(body.line1 || 'PINPAD CONECTADO').slice(0, 32);
      const line2 = body.line2 ? String(body.line2).slice(0, 32) : undefined;
      await pinpadService.exibirMensagem(line1, line2);
      return reply.status(200).send({ success: true, action: 'message', status: pinpadService.getStatus() });
    }

    return reply.status(400).send({
      success: false,
      error: 'Acao invalida. Use: read-card, display-pix ou message',
    });
  } catch (error) {
    return reply.status(500).send({
      success: false,
      error: (error as Error).message,
      status: pinpadService.getStatus(),
    });
  }
});

// POST /payment/pix/webhook - Webhook para confirmação de PIX
server.post('/payment/pix/webhook', async (request, reply) => {
  const body = request.body as {
    transactionId?: string;
    eventId?: string;
    status?: string;
    providerTransactionId?: string;
  };
  const signature = (request.headers['x-pix-signature'] as string | undefined)?.trim();
  const headerEventId = (request.headers['x-event-id'] as string | undefined)?.trim();

  if (!verifyPixWebhookSignature(body, signature)) {
    return reply.status(401).send({ error: 'Assinatura de webhook PIX invalida' });
  }

  const eventId = buildWebhookEventId(body, headerEventId);
  const dedupeKey = `payments:webhook:pix:event:${eventId}`;

  try {
    const inserted = await redis.set(dedupeKey, '1', 'EX', 60 * 60 * 24 * 7, 'NX');
    if (inserted !== 'OK') {
      return reply.status(200).send({ success: true, ignored: true, reason: 'Evento duplicado' });
    }

    const transactionId = extractPixTransactionIdFromWebhook(body);
    if (!transactionId) {
      return reply.status(400).send({ error: 'transactionId nao informado no webhook PIX' });
    }

    const txidPrefix = (process.env.PIX_TXID_PREFIX || '').trim().toLowerCase();
    if (txidPrefix) {
      const normalizedTxid = transactionId.startsWith('pix_')
        ? transactionId.slice(4).toLowerCase()
        : transactionId.toLowerCase();
      if (!normalizedTxid.startsWith(txidPrefix)) {
        return reply.status(200).send({
          success: true,
          ignored: true,
          reason: `Webhook de outro ambiente (prefixo esperado: ${txidPrefix})`,
        });
      }
    }

    const normalizedStatus = (body.status || 'APPROVED').toUpperCase();
    if (normalizedStatus !== 'APPROVED' && normalizedStatus !== 'PAID' && normalizedStatus !== 'AUTHORIZED') {
      return reply.status(200).send({
        success: true,
        ignored: true,
        reason: `Status ${normalizedStatus} nao requer confirmacao`,
      });
    }

    await paymentService.handlePixWebhook(transactionId);
    const status = await paymentService.queryPayment(transactionId);
    const normalizedTxid = transactionId.startsWith('pix_') ? transactionId.slice(4) : transactionId;
    const refs = [transactionId, normalizedTxid].filter(Boolean);
    let settledOrderId: string | null = null;

    if (String(status.status || '').toUpperCase() === PaymentStatus.APPROVED) {
      const rows = await prisma.$queryRawUnsafe<Array<{ order_id: string }>>(
        `
          SELECT order_id
          FROM payment_orchestrations
          WHERE transaction_id = ANY($1::text[])
             OR provider_transaction_id = ANY($1::text[])
          ORDER BY updated_at DESC
          LIMIT 1
        `,
        refs
      );
      const orderId = rows?.[0]?.order_id || null;
      if (orderId) {
        const settled = await settlePendingOrderAfterPixApproval(orderId);
        if (settled) settledOrderId = orderId;
      }
    }

    return reply.status(200).send({
      success: true,
      eventId,
      transactionId,
      status: status.status,
      settledOrderId,
    });
  } catch (error) {
    server.log.error({ error }, 'Erro ao processar webhook PIX');
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// ============================================================================
// RELATÓRIOS AVANÇADOS - Para Gestão e Contabilidade
// ============================================================================

// GET /reports/advanced/sales - Relatório de vendas por período
server.get('/reports/advanced/sales', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const query = request.query as {
    startDate: string;
    endDate: string;
    format?: 'json' | 'csv' | 'pdf';
  };

  console.log('[Reports] Gerando relatório de vendas:', query);

  try {
    const startDate = new Date(query.startDate);
    const endDate = new Date(query.endDate);
    const format = query.format || 'json';

    if (format === 'json') {
      const data = await reportsAdvancedService.getSalesReport({ startDate, endDate });
      return reply.status(200).send(data);
    } else if (format === 'csv') {
      const filepath = await reportsAdvancedService.exportSalesReportCSV({ startDate, endDate });
      const filename = path.basename(filepath);
      reply.header('Content-Disposition', `attachment; filename="${filename}"`);
      reply.header('Content-Type', 'text/csv');
      return reply.sendFile(filename);
    } else if (format === 'pdf') {
      const filepath = await reportsAdvancedService.exportSalesReportPDF({ startDate, endDate });
      const filename = path.basename(filepath);
      const fileStream = fs.createReadStream(filepath);
      reply.header('Content-Disposition', `attachment; filename="${filename}"`);
      reply.header('Content-Type', 'application/pdf');
      return reply.send(fileStream);
    }
  } catch (error) {
    console.error('[Reports] Erro ao gerar relatório de vendas:', error);
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// GET /reports/advanced/visitors-curve - Curva de visitantes por hora
server.get('/reports/advanced/visitors-curve', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const query = request.query as {
    date: string;
    format?: 'json' | 'csv' | 'pdf';
  };

  console.log('[Reports] Gerando curva de visitantes:', query);

  try {
    const date = new Date(query.date);
    const format = query.format || 'json';

    if (format === 'json') {
      const data = await reportsAdvancedService.getVisitorsCurve(date);
      return reply.status(200).send(data);
    } else if (format === 'csv') {
      const filepath = await reportsAdvancedService.exportVisitorsCurveCSV(date);
      const filename = path.basename(filepath);
      reply.header('Content-Disposition', `attachment; filename="${filename}"`);
      reply.header('Content-Type', 'text/csv');
      return reply.sendFile(filename);
    } else if (format === 'pdf') {
      const filepath = await reportsAdvancedService.exportVisitorsCurvePDF(date);
      const filename = path.basename(filepath);
      const fileStream = fs.createReadStream(filepath);
      reply.header('Content-Disposition', `attachment; filename="${filename}"`);
      reply.header('Content-Type', 'application/pdf');
      return reply.send(fileStream);
    }
  } catch (error) {
    console.error('[Reports] Erro ao gerar curva de visitantes:', error);
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// GET /payment/pix/receipt/:orderId - Buscar comprovante PIX para impressao/reimpressao
server.get('/payment/pix/receipt/:orderId', { preHandler: [authenticateToken, requireCashier] }, async (request, reply) => {
  const { orderId } = request.params as { orderId: string };

  try {
    const order = await prisma.order.findUnique({
      where: { id: orderId },
      include: {
        Transaction: {
          orderBy: { createdAt: 'asc' },
        },
      },
    });

    if (!order) {
      return reply.status(404).send({ error: 'Pedido nao encontrado' });
    }

    const pixTx = (order.Transaction || []).find((tx) => {
      const method = String(tx.paymentMethod || '').toUpperCase();
      return method === 'PIX';
    });

    if (!pixTx) {
      return reply.status(404).send({ error: 'Pedido sem transacao PIX' });
    }

    const paymentTransactionId = extractPaymentTransactionId(pixTx.fiscalData);
    const orchestrated = paymentTransactionId
      ? await paymentService.getOrchestratedPayment(paymentTransactionId)
      : null;

    const providerTxId = orchestrated?.providerTransactionId || null;
    const authorizationCode = orchestrated?.authorizationCode || null;
    const status = (orchestrated?.providerStatus || pixTx.status || 'UNKNOWN').toUpperCase();
    const value = Number(pixTx.amount || order.total || 0);
    const createdAt = pixTx.createdAt || order.createdAt;

    const lines = [
      'AQUATICKET - COMPROVANTE PIX',
      '--------------------------------',
      `Pedido: ${order.id}`,
      `Data/Hora: ${new Date(createdAt).toLocaleString('pt-BR')}`,
      `Valor: R$ ${value.toFixed(2)}`,
      `Status: ${status}`,
      `Metodo: PIX`,
      `Tx interna: ${pixTx.id}`,
      `Tx pagamento: ${paymentTransactionId || '-'}`,
      `Tx provedor: ${providerTxId || '-'}`,
      `Autorizacao: ${authorizationCode || '-'}`,
      '--------------------------------',
      'Comprovante nao fiscal',
    ];

    return reply.status(200).send({
      orderId: order.id,
      transactionId: pixTx.id,
      paymentTransactionId,
      providerTransactionId: providerTxId,
      authorizationCode,
      amount: value,
      status,
      createdAt,
      receipt: lines.join('\n'),
    });
  } catch (error) {
    server.log.error({ error, orderId }, 'Erro ao gerar comprovante PIX');
    return reply.status(500).send({ error: 'Falha ao gerar comprovante PIX' });
  }
});

// GET /reports/advanced/operators - Relatório de vendas por operador
server.get('/reports/advanced/operators', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const query = request.query as {
    startDate: string;
    endDate: string;
    format?: 'json' | 'pdf';
  };

  try {
    const startDate = new Date(query.startDate);
    const endDate = new Date(query.endDate);
    const format = query.format || 'json';

    if (format === 'json') {
      const data = await reportsAdvancedService.getOperatorsSalesReport({ startDate, endDate });
      return reply.status(200).send(data);
    }

    if (format === 'pdf') {
      const filepath = await reportsAdvancedService.exportOperatorsSalesReportPDF({ startDate, endDate });
      const filename = path.basename(filepath);
      const fileStream = fs.createReadStream(filepath);
      reply.header('Content-Disposition', `attachment; filename="${filename}"`);
      reply.header('Content-Type', 'application/pdf');
      return reply.send(fileStream);
    }

    return reply.status(400).send({ error: 'Formato inválido' });
  } catch (error) {
    console.error('[Reports] Erro ao gerar relatório de operadores:', error);
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// GET /reports/advanced/tax-summary - Resumo tributário mensal
server.get('/reports/advanced/tax-summary', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const query = request.query as {
    year: string;
    month: string;
    format?: 'json' | 'csv' | 'pdf';
  };

  console.log('[Reports] Gerando resumo tributário:', query);

  try {
    const year = parseInt(query.year);
    const month = parseInt(query.month);
    const format = query.format || 'json';

    console.log('[Reports] Params parsed:', { year, month, format });

    if (format === 'json') {
      const data = await reportsAdvancedService.getTaxSummary(year, month);
      return reply.status(200).send(data);
    } else if (format === 'csv') {
      const filepath = await reportsAdvancedService.exportTaxSummaryCSV(year, month);
      const filename = path.basename(filepath);
      reply.header('Content-Disposition', `attachment; filename="${filename}"`);
      reply.header('Content-Type', 'text/csv');
      return reply.sendFile(filename);
    } else if (format === 'pdf') {
      console.log('[Reports] Iniciando geração de PDF...');
      const filepath = await reportsAdvancedService.exportTaxSummaryPDF(year, month);
      console.log('[Reports] PDF gerado em:', filepath);
      const filename = path.basename(filepath);
      const fileStream = fs.createReadStream(filepath);
      reply.header('Content-Disposition', `attachment; filename="${filename}"`);
      reply.header('Content-Type', 'application/pdf');
      return reply.send(fileStream);
    }
  } catch (error) {
    console.error('[Reports] Erro ao gerar resumo tributário:', error);
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// ============================================================================
// ROTAS DE GERENCIAMENTO DE INGRESSOS
// ============================================================================

// GET /tickets/categories - Lista categorias de ingressos
server.get('/tickets/categories', { preHandler: [authenticateToken, requireAdmin] }, async (_request, reply) => {
  try {
    await ensureTicketCategoriesTable();
    const rows = await prisma.$queryRaw<Array<{
      id: string;
      name: string;
      description: string | null;
      is_active: boolean;
      created_at: Date;
      updated_at: Date;
      usage_count: number;
    }>>`
      SELECT
        tc.id,
        tc.name,
        tc.description,
        tc.is_active,
        tc.created_at,
        tc.updated_at,
        COUNT(t.id)::int AS usage_count
      FROM ticket_categories tc
      LEFT JOIN "Ticket" t ON LOWER(COALESCE(t.category, '')) = LOWER(tc.name)
      GROUP BY tc.id, tc.name, tc.description, tc.is_active, tc.created_at, tc.updated_at
      ORDER BY tc.name ASC
    `;

    return reply.status(200).send(
      rows.map((row) => ({
        id: row.id,
        name: row.name,
        description: row.description,
        isActive: row.is_active,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
        usageCount: Number(row.usage_count || 0),
      }))
    );
  } catch (error) {
    console.error('[TicketCategories] Erro ao listar categorias:', error);
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// POST /tickets/categories - Cria categoria de ingresso
server.post('/tickets/categories', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const body = request.body as { name: string; description?: string; isActive?: boolean };
  const name = body.name?.trim();
  if (!name) {
    await auditRequest(request, {
      action: 'ticket_category.create',
      entityType: 'TICKET_CATEGORY',
      status: 'FAILURE',
      details: { reason: 'missing_name' },
    });
    return reply.status(400).send({ error: 'Nome da categoria e obrigatorio.' });
  }

  try {
    await ensureTicketCategoriesTable();
    const id = crypto.randomUUID();
    const rows = await prisma.$queryRawUnsafe<Array<{
      id: string;
      name: string;
      description: string | null;
      is_active: boolean;
      created_at: Date;
      updated_at: Date;
    }>>(
      `
      INSERT INTO ticket_categories (id, name, description, is_active)
      VALUES ($1, $2, $3, $4)
      RETURNING id, name, description, is_active, created_at, updated_at
      `,
      id,
      name,
      body.description?.trim() || null,
      body.isActive ?? true
    );

    await auditRequest(request, {
      action: 'ticket_category.create',
      entityType: 'TICKET_CATEGORY',
      entityId: rows[0].id,
      status: 'SUCCESS',
      details: { name: rows[0].name, isActive: rows[0].is_active },
    });

    return reply.status(201).send({
      id: rows[0].id,
      name: rows[0].name,
      description: rows[0].description,
      isActive: rows[0].is_active,
      createdAt: rows[0].created_at,
      updatedAt: rows[0].updated_at,
      usageCount: 0,
    });
  } catch (error) {
    const message = (error as Error).message || '';
    await auditRequest(request, {
      action: 'ticket_category.create',
      entityType: 'TICKET_CATEGORY',
      status: 'FAILURE',
      details: { name, error: message },
    });
    if (message.toLowerCase().includes('unique')) {
      return reply.status(409).send({ error: `Ja existe categoria com o nome "${name}".` });
    }
    console.error('[TicketCategories] Erro ao criar categoria:', error);
    return reply.status(400).send({ error: (error as Error).message });
  }
});

// PUT /tickets/categories/:id - Atualiza categoria de ingresso
server.put('/tickets/categories/:id', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const { id } = request.params as { id: string };
  const body = request.body as { name?: string; description?: string | null; isActive?: boolean };

  try {
    await ensureTicketCategoriesTable();

    const existing = await prisma.$queryRawUnsafe<Array<{ id: string; name: string; description: string | null; is_active: boolean }>>(
      `SELECT id, name, description, is_active FROM ticket_categories WHERE id = $1 LIMIT 1`,
      id
    );
    if (!existing.length) {
      await auditRequest(request, {
        action: 'ticket_category.update',
        entityType: 'TICKET_CATEGORY',
        entityId: id,
        status: 'FAILURE',
        details: { reason: 'not_found' },
      });
      return reply.status(404).send({ error: 'Categoria nao encontrada.' });
    }

    const nextName = body.name !== undefined ? body.name.trim() : existing[0].name;
    if (!nextName) {
      await auditRequest(request, {
        action: 'ticket_category.update',
        entityType: 'TICKET_CATEGORY',
        entityId: id,
        status: 'FAILURE',
        details: { reason: 'missing_name' },
      });
      return reply.status(400).send({ error: 'Nome da categoria e obrigatorio.' });
    }

    const nextIsActive = body.isActive !== undefined ? body.isActive : existing[0].is_active;
    const nextDescription =
      body.description !== undefined ? (body.description?.trim() || null) : (existing[0].description || null);

    if (!nextIsActive) {
      const activeUsingCategory = await prisma.ticket.count({
        where: {
          isActive: true,
          category: {
            equals: existing[0].name,
            mode: 'insensitive',
          },
        },
      });

      if (activeUsingCategory > 0) {
        await auditRequest(request, {
          action: 'ticket_category.update',
          entityType: 'TICKET_CATEGORY',
          entityId: id,
          status: 'FAILURE',
          details: {
            reason: 'active_tickets_dependency',
            activeTickets: activeUsingCategory,
            categoryName: existing[0].name,
          },
        });
        return reply.status(409).send({
          error: `Nao e possivel inativar. Existem ${activeUsingCategory} ingresso(s) ativo(s) nesta categoria.`,
        });
      }
    }

    await prisma.$queryRawUnsafe(
      `
      UPDATE ticket_categories
      SET name = $2,
          description = $3,
          is_active = $4,
          updated_at = NOW()
      WHERE id = $1
      `,
      id,
      nextName,
      nextDescription,
      nextIsActive
    );

    if (existing[0].name.toLowerCase() !== nextName.toLowerCase()) {
      await prisma.$queryRawUnsafe(
        `
        UPDATE "Ticket"
        SET category = $2
        WHERE LOWER(COALESCE(category, '')) = LOWER($1)
        `,
        existing[0].name,
        nextName
      );
    }

    await auditRequest(request, {
      action: 'ticket_category.update',
      entityType: 'TICKET_CATEGORY',
      entityId: id,
      status: 'SUCCESS',
      details: {
        previous: {
          name: existing[0].name,
          description: existing[0].description,
          isActive: existing[0].is_active,
        },
        next: {
          name: nextName,
          description: nextDescription,
          isActive: nextIsActive,
        },
      },
    });

    return reply.status(200).send({ ok: true });
  } catch (error) {
    const message = (error as Error).message || '';
    await auditRequest(request, {
      action: 'ticket_category.update',
      entityType: 'TICKET_CATEGORY',
      entityId: id,
      status: 'FAILURE',
      details: { error: message },
    });
    if (message.toLowerCase().includes('unique')) {
      return reply.status(409).send({ error: 'Ja existe uma categoria com este nome.' });
    }
    console.error('[TicketCategories] Erro ao atualizar categoria:', error);
    return reply.status(400).send({ error: (error as Error).message });
  }
});

// DELETE /tickets/categories/:id - Exclui categoria de ingresso
server.delete('/tickets/categories/:id', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const { id } = request.params as { id: string };

  try {
    await ensureTicketCategoriesTable();
    const existing = await prisma.$queryRawUnsafe<Array<{ id: string; name: string }>>(
      `SELECT id, name FROM ticket_categories WHERE id = $1 LIMIT 1`,
      id
    );
    if (!existing.length) {
      await auditRequest(request, {
        action: 'ticket_category.delete',
        entityType: 'TICKET_CATEGORY',
        entityId: id,
        status: 'FAILURE',
        details: { reason: 'not_found' },
      });
      return reply.status(404).send({ error: 'Categoria nao encontrada.' });
    }

    const inUse = await prisma.ticket.count({
      where: {
        category: {
          equals: existing[0].name,
          mode: 'insensitive',
        },
      },
    });
    if (inUse > 0) {
      await auditRequest(request, {
        action: 'ticket_category.delete',
        entityType: 'TICKET_CATEGORY',
        entityId: id,
        status: 'FAILURE',
        details: {
          reason: 'in_use',
          usageCount: inUse,
          categoryName: existing[0].name,
        },
      });
      return reply.status(409).send({
        error: `Categoria em uso por ${inUse} ingresso(s). Reclassifique os ingressos antes de excluir.`,
      });
    }

    await prisma.$queryRawUnsafe(`DELETE FROM ticket_categories WHERE id = $1`, id);
    await auditRequest(request, {
      action: 'ticket_category.delete',
      entityType: 'TICKET_CATEGORY',
      entityId: id,
      status: 'SUCCESS',
      details: { name: existing[0].name },
    });
    return reply.status(204).send();
  } catch (error) {
    await auditRequest(request, {
      action: 'ticket_category.delete',
      entityType: 'TICKET_CATEGORY',
      entityId: id,
      status: 'FAILURE',
      details: { error: (error as Error).message || 'unknown_error' },
    });
    console.error('[TicketCategories] Erro ao excluir categoria:', error);
    return reply.status(400).send({ error: (error as Error).message });
  }
});
// GET /tickets/config - Lista todos os ingressos
server.get('/tickets/config', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  try {
    const tickets = await ticketConfigService.getAllTickets();
    return reply.status(200).send(tickets);
  } catch (error) {
    console.error('[TicketConfig] Erro ao listar ingressos:', error);
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// GET /tickets/config/:id - Busca ingresso por ID
server.get('/tickets/config/:id', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const { id } = request.params as { id: string };

  try {
    const ticket = await ticketConfigService.getTicketById(id);
    
    if (!ticket) {
      return reply.status(404).send({ error: 'Ingresso não encontrado' });
    }

    return reply.status(200).send(ticket);
  } catch (error) {
    console.error('[TicketConfig] Erro ao buscar ingresso:', error);
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// POST /tickets/config - Cria novo ingresso
server.post('/tickets/config', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const data = request.body as {
    name: string;
    code?: string;
    category?: string;
    imageUrl?: string;
    imageFit?: 'CONTAIN' | 'COVER';
    description?: string;
    price: number;
    serviceFee?: number;
    taxRate?: number;
    stock: number;
    minPerOrder?: number;
    maxPerOrder?: number;
    isActive?: boolean;
    allowCourtesy?: boolean;
    allowPdv?: boolean;
    allowSite?: boolean;
    saleStartAt?: string;
    saleEndAt?: string;
    sessionDate?: string;
    ticketsPerUnit?: number;
  };

  try {
    const ticket = await ticketConfigService.createTicket(data);
    return reply.status(201).send(ticket);
  } catch (error) {
    console.error('[TicketConfig] Erro ao criar ingresso:', error);
    return reply.status(400).send({ error: (error as Error).message });
  }
});

// PUT /tickets/config/:id - Atualiza ingresso
server.put('/tickets/config/:id', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const { id } = request.params as { id: string };
  const data = request.body as {
    name?: string;
    code?: string | null;
    category?: string | null;
    imageUrl?: string | null;
    imageFit?: 'CONTAIN' | 'COVER' | null;
    description?: string;
    price?: number;
    serviceFee?: number;
    taxRate?: number;
    stock?: number;
    minPerOrder?: number;
    maxPerOrder?: number;
    isActive?: boolean;
    allowCourtesy?: boolean;
    allowPdv?: boolean;
    allowSite?: boolean;
    saleStartAt?: string | null;
    saleEndAt?: string | null;
    sessionDate?: string | null;
    ticketsPerUnit?: number;
  };

  try {
    const ticket = await ticketConfigService.updateTicket(id, data);
    return reply.status(200).send(ticket);
  } catch (error) {
    console.error('[TicketConfig] Erro ao atualizar ingresso:', error);
    return reply.status(400).send({ error: (error as Error).message });
  }
});

// GET /tickets/config/:id/batches - Lista lotes de um ingresso
server.get('/tickets/config/:id/batches', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const { id } = request.params as { id: string };
  try {
    const batches = await ticketConfigService.getBatchesByTicketId(id);
    return reply.status(200).send(batches);
  } catch (error) {
    console.error('[TicketConfig] Erro ao listar lotes:', error);
    return reply.status(400).send({ error: (error as Error).message });
  }
});

// POST /tickets/config/:id/batches - Cria lote de preco para ingresso
server.post('/tickets/config/:id/batches', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const { id } = request.params as { id: string };
  const data = request.body as {
    name: string;
    salesChannel?: 'PDV' | 'SITE' | 'BOTH';
    price: number;
    startsAt: string;
    endsAt?: string | null;
    priority?: number;
    isActive?: boolean;
  };
  try {
    const batch = await ticketConfigService.createBatch(id, data);
    return reply.status(201).send(batch);
  } catch (error) {
    console.error('[TicketConfig] Erro ao criar lote:', error);
    return reply.status(400).send({ error: (error as Error).message });
  }
});

// PUT /tickets/config/:id/batches/:batchId - Atualiza lote
server.put('/tickets/config/:id/batches/:batchId', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const { id, batchId } = request.params as { id: string; batchId: string };
  const data = request.body as {
    name?: string;
    salesChannel?: 'PDV' | 'SITE' | 'BOTH';
    price?: number;
    startsAt?: string;
    endsAt?: string | null;
    priority?: number;
    isActive?: boolean;
  };
  try {
    const batch = await ticketConfigService.updateBatch(id, batchId, data);
    return reply.status(200).send(batch);
  } catch (error) {
    console.error('[TicketConfig] Erro ao atualizar lote:', error);
    return reply.status(400).send({ error: (error as Error).message });
  }
});

// DELETE /tickets/config/:id/batches/:batchId - Exclui lote
server.delete('/tickets/config/:id/batches/:batchId', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const { id, batchId } = request.params as { id: string; batchId: string };
  try {
    await ticketConfigService.deleteBatch(id, batchId);
    return reply.status(204).send();
  } catch (error) {
    console.error('[TicketConfig] Erro ao excluir lote:', error);
    return reply.status(400).send({ error: (error as Error).message });
  }
});

// DELETE /tickets/config/:id - Exclui ingresso
server.delete('/tickets/config/:id', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const { id } = request.params as { id: string };

  try {
    await ticketConfigService.deleteTicket(id);
    return reply.status(204).send();
  } catch (error) {
    console.error('[TicketConfig] Erro ao excluir ingresso:', error);
    return reply.status(400).send({ error: (error as Error).message });
  }
});

// PATCH /tickets/config/:id/stock - Ajusta estoque
server.patch('/tickets/config/:id/stock', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const { id } = request.params as { id: string };
  const { quantity } = request.body as { quantity: number };

  try {
    const ticket = await ticketConfigService.adjustStock(id, quantity);
    return reply.status(200).send(ticket);
  } catch (error) {
    console.error('[TicketConfig] Erro ao ajustar estoque:', error);
    return reply.status(400).send({ error: (error as Error).message });
  }
});

// POST /tickets/config/:id/duplicate - Duplica ingresso
server.post('/tickets/config/:id/duplicate', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const { id } = request.params as { id: string };
  const { newName } = request.body as { newName: string };

  try {
    const ticket = await ticketConfigService.duplicateTicket(id, newName);
    return reply.status(201).send(ticket);
  } catch (error) {
    console.error('[TicketConfig] Erro ao duplicar ingresso:', error);
    return reply.status(400).send({ error: (error as Error).message });
  }
});

// ============================================================================
// ROTAS DE MONITORAMENTO DE FILAS (BULLMQ)
// ============================================================================

// GET /queues/health - Status de saúde de todas as filas
server.get('/queues/health', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  try {
    const health = await queuesMonitorService.getAllQueuesHealth();
    return reply.status(200).send(health);
  } catch (error) {
    console.error('[Queues] Erro ao obter saúde das filas:', error);
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// GET /queues/metrics - Métricas detalhadas de todas as filas
server.get('/queues/metrics', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  try {
    const metrics = await queuesMonitorService.getAllQueuesMetrics();
    return reply.status(200).send(metrics);
  } catch (error) {
    console.error('[Queues] Erro ao obter métricas das filas:', error);
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// GET /queues/:name/failed - Lista jobs falhados de uma fila
server.get('/queues/:name/failed', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const { name } = request.params as { name: string };
  const { limit } = request.query as { limit?: string };

  try {
    const failedJobs = await queuesMonitorService.getFailedJobs(name, limit ? parseInt(limit) : 10);
    return reply.status(200).send(failedJobs);
  } catch (error) {
    console.error('[Queues] Erro ao obter jobs falhados:', error);
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// POST /queues/:name/retry/:jobId - Reprocessa um job falhado
server.post('/queues/:name/retry/:jobId', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const { name, jobId } = request.params as { name: string; jobId: string };

  try {
    await queuesMonitorService.retryFailedJob(name, jobId);
    return reply.status(200).send({ message: 'Job reenviado para processamento' });
  } catch (error) {
    console.error('[Queues] Erro ao reprocessar job:', error);
    return reply.status(400).send({ error: (error as Error).message });
  }
});

// DELETE /queues/:name/failed - Limpa todos os jobs falhados de uma fila
server.delete('/queues/:name/failed', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const { name } = request.params as { name: string };

  try {
    await queuesMonitorService.clearFailedJobs(name);
    return reply.status(200).send({ message: 'Jobs falhados removidos' });
  } catch (error) {
    console.error('[Queues] Erro ao limpar jobs falhados:', error);
    return reply.status(400).send({ error: (error as Error).message });
  }
});

// POST /queues/:name/pause - Pausa uma fila
server.post('/queues/:name/pause', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const { name } = request.params as { name: string };

  try {
    await queuesMonitorService.pauseQueue(name);
    return reply.status(200).send({ message: `Fila "${name}" pausada` });
  } catch (error) {
    console.error('[Queues] Erro ao pausar fila:', error);
    return reply.status(400).send({ error: (error as Error).message });
  }
});

// POST /queues/:name/resume - Retoma uma fila pausada
server.post('/queues/:name/resume', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const { name } = request.params as { name: string };

  try {
    await queuesMonitorService.resumeQueue(name);
    return reply.status(200).send({ message: `Fila "${name}" retomada` });
  } catch (error) {
    console.error('[Queues] Erro ao retomar fila:', error);
    return reply.status(400).send({ error: (error as Error).message });
  }
});

// GET /queues/redis/info - Informações do Redis
server.get('/queues/redis/info', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  try {
    const redisInfo = await queuesMonitorService.getRedisInfo();
    return reply.status(200).send(redisInfo);
  } catch (error) {
    console.error('[Queues] Erro ao obter info do Redis:', error);
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// ============================================================================
// API PÚBLICA - E-COMMERCE (SEM AUTENTICAÇÃO JWT, USA API KEY)
// ============================================================================
// NOTA: Todas as rotas públicas agora estão em src/routes/public.routes.ts

// ============================================================================
// AUTENTICAÇÃO DE CLIENTES (E-COMMERCE) - TEMPORARIAMENTE DESABILITADO
// ============================================================================
/*
// POST /api/customers/register - Registrar novo cliente
server.post('/api/customers/register', async (request, reply) => {
  const data = request.body as {
    email: string;
    password: string;
    name: string;
    phone?: string;
    document?: string;
  };

  try {
    const customer = await CustomerAuthService.register(data);
    const token = generateCustomerToken({
      customerId: customer.id,
      email: customer.email,
      name: customer.name,
    });

    return reply.status(201).send({
      success: true,
      customer,
      token,
    });
  } catch (error) {
    console.error('[Customer Auth] Erro no registro:', error);
    return reply.status(400).send({ error: (error as Error).message });
  }
});

// POST /api/customers/login - Login de cliente
server.post('/api/customers/login', async (request, reply) => {
  const data = request.body as {
    email: string;
    password: string;
  };

  try {
    const customer = await CustomerAuthService.login(data.email, data.password);
    const token = generateCustomerToken({
      customerId: customer.id,
      email: customer.email,
      name: customer.name,
    });

    return reply.status(200).send({
      success: true,
      customer,
      token,
    });
  } catch (error) {
    console.error('[Customer Auth] Erro no login:', error);
    return reply.status(401).send({ error: (error as Error).message });
  }
});

// POST /api/customers/forgot-password - Solicitar recuperação de senha
server.post('/api/customers/forgot-password', async (request, reply) => {
  const data = request.body as { email: string };

  try {
    await CustomerAuthService.requestPasswordReset(data.email);
    return reply.status(200).send({
      success: true,
      message: 'Se o email existir, você receberá instruções para recuperação.',
    });
  } catch (error) {
    console.error('[Customer Auth] Erro na recuperação:', error);
    return reply.status(500).send({ error: 'Erro ao processar solicitação' });
  }
});

// POST /api/customers/reset-password - Resetar senha com token
server.post('/api/customers/reset-password', async (request, reply) => {
  const data = request.body as {
    token: string;
    newPassword: string;
  };

  try {
    await CustomerAuthService.resetPassword(data.token, data.newPassword);
    return reply.status(200).send({
      success: true,
      message: 'Senha redefinida com sucesso',
    });
  } catch (error) {
    console.error('[Customer Auth] Erro ao resetar senha:', error);
    return reply.status(400).send({ error: (error as Error).message });
  }
});

// GET /api/customers/profile - Buscar perfil do cliente (autenticado)
server.get('/api/customers/profile', { preHandler: [authenticateCustomer] }, async (request, reply) => {
  const customer = (request as any).customer;

  try {
    const profile = await CustomerAuthService.getProfile(customer.customerId);
    return reply.status(200).send(profile);
  } catch (error) {
    console.error('[Customer Auth] Erro ao buscar perfil:', error);
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// PUT /api/customers/profile - Atualizar perfil do cliente (autenticado)
server.put('/api/customers/profile', { preHandler: [authenticateCustomer] }, async (request, reply) => {
  const customer = (request as any).customer;
  const data = request.body as {
    name?: string;
    phone?: string;
    document?: string;
    dateOfBirth?: string;
  };

  try {
    const updated = await CustomerAuthService.updateProfile(customer.customerId, {
      ...data,
      dateOfBirth: data.dateOfBirth ? new Date(data.dateOfBirth) : undefined,
    });

    return reply.status(200).send(updated);
  } catch (error) {
    console.error('[Customer Auth] Erro ao atualizar perfil:', error);
    return reply.status(400).send({ error: (error as Error).message });
  }
});
*/

// ============================================================================
// GERENCIAMENTO DE API KEYS (SOMENTE ADMIN)
// ============================================================================

const SCHEDULING_STATUS_ALLOWED = ['SOLICITADO', 'RESERVADO', 'CONFIRMADO', 'CANCELADO', 'CONCLUIDO'] as const;
const SCHEDULING_KIND_ALLOWED = ['SOLICITACAO', 'RESERVA', 'AGENDAMENTO'] as const;
const SCHEDULING_SOURCE_ALLOWED = ['WHATSAPP', 'SITE', 'TELEFONE', 'PRESENCIAL', 'OUTRO'] as const;
const SCHEDULING_PRIORITY_ALLOWED = ['BAIXA', 'NORMAL', 'ALTA', 'URGENTE'] as const;

const CRITICAL_ROUTE_SPECS: Array<{ method: string; url: string; tag: string }> = [
  { method: 'GET', url: '/retaguarda/agendamentos', tag: 'GROUP_SCHEDULING_LIST' },
  { method: 'POST', url: '/retaguarda/agendamentos', tag: 'GROUP_SCHEDULING_CREATE' },
  { method: 'PATCH', url: '/retaguarda/agendamentos/:id/status', tag: 'GROUP_SCHEDULING_STATUS_UPDATE' },
  { method: 'POST', url: '/retaguarda/agendamentos/:id/confirmar', tag: 'GROUP_SCHEDULING_CONFIRM' },
];

const getCriticalRoutesHealth = () => {
  const hasRouteFn = (server as any).hasRoute as
    | ((opts: { method: string; url: string }) => boolean)
    | undefined;
  const printRoutesText = server.printRoutes();

  const routes = CRITICAL_ROUTE_SPECS.map((spec) => {
    let registered = false;
    if (typeof hasRouteFn === 'function') {
      registered = hasRouteFn({ method: spec.method, url: spec.url });
    } else {
      registered = printRoutesText.includes(spec.url);
    }
    return { ...spec, registered };
  });

  const missing = routes.filter((route) => !route.registered);
  return {
    ok: missing.length === 0,
    routes,
    missing,
  };
};

// GET /retaguarda/agendamentos - Lista solicitações e reservas de grupos
server.get('/retaguarda/agendamentos', { preHandler: [authenticateToken, requireCashier] }, async (request, reply) => {
  const query = request.query as {
    status?: string;
    kind?: string;
    source?: string;
    fromDate?: string;
    toDate?: string;
    q?: string;
    limit?: string;
    offset?: string;
  };

  try {
    await ensureGroupSchedulingTable();

    const where: string[] = [];
    const params: unknown[] = [];
    let idx = 1;

    const status = String(query.status || '').trim().toUpperCase();
    const kind = String(query.kind || '').trim().toUpperCase();
    const source = String(query.source || '').trim().toUpperCase();
    const fromDate = String(query.fromDate || '').trim();
    const toDate = String(query.toDate || '').trim();
    const search = String(query.q || '').trim();
    const limit = Math.max(1, Math.min(200, parseInt(String(query.limit || '100'), 10) || 100));
    const offset = Math.max(0, parseInt(String(query.offset || '0'), 10) || 0);

    if (status && SCHEDULING_STATUS_ALLOWED.includes(status as any)) {
      where.push(`status = $${idx++}`);
      params.push(status);
    }
    if (kind && SCHEDULING_KIND_ALLOWED.includes(kind as any)) {
      where.push(`kind = $${idx++}`);
      params.push(kind);
    }
    if (source && SCHEDULING_SOURCE_ALLOWED.includes(source as any)) {
      where.push(`source = $${idx++}`);
      params.push(source);
    }
    if (fromDate) {
      where.push(`preferred_date >= $${idx++}::date`);
      params.push(fromDate);
    }
    if (toDate) {
      where.push(`preferred_date <= $${idx++}::date`);
      params.push(toDate);
    }
    if (search) {
      where.push(`(
        contact_name ILIKE $${idx}
        OR contact_phone ILIKE $${idx}
        OR COALESCE(contact_email, '') ILIKE $${idx}
      )`);
      params.push(`%${search}%`);
      idx += 1;
    }

    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

    const rows = await prisma.$queryRawUnsafe<Array<{
      id: string;
      kind: string;
      status: string;
      source: string;
      contact_name: string;
      contact_phone: string;
      contact_email: string | null;
      preferred_date: string;
      preferred_time: string | null;
      group_size: number;
      notes: string | null;
      internal_notes: string | null;
      priority: string;
      sla_deadline: Date | null;
      confirmation_data: unknown;
      confirmed_at: Date | null;
      confirmed_by: string | null;
      created_by: string | null;
      assigned_to: string | null;
      created_at: Date;
      updated_at: Date;
    }>>(
      `
      SELECT
        id,
        kind,
        status,
        source,
        contact_name,
        contact_phone,
        contact_email,
        preferred_date::text AS preferred_date,
        preferred_time,
        group_size,
        notes,
        internal_notes,
        priority,
        sla_deadline,
        confirmation_data,
        confirmed_at,
        confirmed_by,
        created_by,
        assigned_to,
        created_at,
        updated_at
      FROM group_scheduling_requests
      ${whereSql}
      ORDER BY preferred_date ASC, created_at DESC
      LIMIT $${idx++} OFFSET $${idx}
      `,
      ...params,
      limit,
      offset
    );

    const totalRows = await prisma.$queryRawUnsafe<Array<{ total: number }>>(
      `SELECT COUNT(*)::int AS total FROM group_scheduling_requests ${whereSql}`,
      ...params
    );

    const items = rows.map((row) => ({
      id: row.id,
      kind: row.kind,
      status: row.status,
      source: row.source,
      contactName: row.contact_name,
      contactPhone: row.contact_phone,
      contactEmail: row.contact_email,
      preferredDate: row.preferred_date,
      preferredTime: row.preferred_time,
      groupSize: row.group_size,
      notes: row.notes,
      internalNotes: row.internal_notes,
      priority: row.priority,
      slaDeadline: row.sla_deadline,
      confirmationChecklist:
        row.confirmation_data && typeof row.confirmation_data === 'object' && !Array.isArray(row.confirmation_data)
          ? row.confirmation_data
          : null,
      confirmedAt: row.confirmed_at,
      confirmedBy: row.confirmed_by,
      createdBy: row.created_by,
      assignedTo: row.assigned_to,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    }));

    return reply.status(200).send({ items, total: totalRows[0]?.total || 0 });
  } catch (error) {
    server.log.error({ error }, 'Erro ao listar agendamentos de grupos');
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// POST /retaguarda/agendamentos - Cria solicitação/reserva de grupo
server.post('/retaguarda/agendamentos', { preHandler: [authenticateToken, requireCashier] }, async (request, reply) => {
  const body = request.body as {
    kind?: string;
    source?: string;
    contactName?: string;
    contactPhone?: string;
    contactEmail?: string;
    preferredDate?: string;
    preferredTime?: string;
    groupSize?: number;
    notes?: string;
    internalNotes?: string;
    assignedTo?: string;
    priority?: string;
    slaDeadline?: string;
  };

  const kind = String(body.kind || 'SOLICITACAO').trim().toUpperCase();
  const source = String(body.source || 'WHATSAPP').trim().toUpperCase();
  const contactName = String(body.contactName || '').trim();
  const contactPhone = String(body.contactPhone || '').trim();
  const contactEmail = String(body.contactEmail || '').trim();
  const preferredDate = String(body.preferredDate || '').trim();
  const preferredTime = String(body.preferredTime || '').trim();
  const groupSize = Number(body.groupSize || 0);
  const notes = String(body.notes || '').trim();
  const internalNotes = String(body.internalNotes || '').trim();
  const assignedTo = String(body.assignedTo || '').trim();
  const priority = String(body.priority || 'NORMAL').trim().toUpperCase();
  const slaDeadline = String(body.slaDeadline || '').trim();

  if (!SCHEDULING_KIND_ALLOWED.includes(kind as any)) {
    return reply.status(400).send({ error: 'Tipo inválido para agendamento.' });
  }
  if (!SCHEDULING_SOURCE_ALLOWED.includes(source as any)) {
    return reply.status(400).send({ error: 'Origem inválida para agendamento.' });
  }
  if (!SCHEDULING_PRIORITY_ALLOWED.includes(priority as any)) {
    return reply.status(400).send({ error: 'Prioridade inválida para agendamento.' });
  }
  if (!contactName || !contactPhone || !preferredDate || !Number.isFinite(groupSize) || groupSize <= 0) {
    return reply.status(400).send({ error: 'Preencha responsável, telefone, data e quantidade do grupo.' });
  }

  try {
    await ensureGroupSchedulingTable();
    const id = crypto.randomUUID();
    await prisma.$executeRawUnsafe(
      `
      INSERT INTO group_scheduling_requests (
        id, kind, status, source, contact_name, contact_phone, contact_email,
        preferred_date, preferred_time, group_size, notes, internal_notes, priority, sla_deadline, created_by, assigned_to, created_at, updated_at
      ) VALUES (
        $1, $2, 'SOLICITADO', $3, $4, $5, $6, $7::date, $8, $9, $10, $11, $12, $13::timestamptz, $14, $15, NOW(), NOW()
      )
      `,
      id,
      kind,
      source,
      contactName,
      contactPhone,
      contactEmail || null,
      preferredDate,
      preferredTime || null,
      Math.floor(groupSize),
      notes || null,
      internalNotes || null,
      priority,
      slaDeadline || null,
      request.user?.email || null,
      assignedTo || null
    );

    await auditRequest(request, {
      action: 'GROUP_SCHEDULING_CREATE',
      entityType: 'GROUP_SCHEDULING',
      entityId: id,
      details: { kind, source, priority, preferredDate, slaDeadline: slaDeadline || null, groupSize: Math.floor(groupSize) },
    });

    return reply.status(201).send({ id, message: 'Agendamento criado com sucesso.' });
  } catch (error) {
    await auditRequest(request, {
      action: 'GROUP_SCHEDULING_CREATE',
      entityType: 'GROUP_SCHEDULING',
      status: 'FAILURE',
      details: { error: (error as Error).message },
    });
    server.log.error({ error }, 'Erro ao criar agendamento de grupo');
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// PATCH /retaguarda/agendamentos/:id/status - Atualiza status operacional
server.patch('/retaguarda/agendamentos/:id/status', { preHandler: [authenticateToken, requireCashier] }, async (request, reply) => {
  const { id } = request.params as { id: string };
  const body = request.body as {
    status?: string;
    internalNotes?: string;
    assignedTo?: string;
    priority?: string;
    slaDeadline?: string;
  };

  const status = String(body.status || '').trim().toUpperCase();
  const internalNotes = String(body.internalNotes || '').trim();
  const assignedTo = String(body.assignedTo || '').trim();
  const priority = String(body.priority || '').trim().toUpperCase();
  const slaDeadline = String(body.slaDeadline || '').trim();

  if (!SCHEDULING_STATUS_ALLOWED.includes(status as any)) {
    return reply.status(400).send({ error: 'Status inválido para agendamento.' });
  }
  if (status === 'CONFIRMADO') {
    return reply.status(400).send({
      error: 'Para confirmar a reserva use o fluxo de confirmação com checklist obrigatório.',
      code: 'CONFIRMATION_CHECKLIST_REQUIRED',
    });
  }
  if (priority && !SCHEDULING_PRIORITY_ALLOWED.includes(priority as any)) {
    return reply.status(400).send({ error: 'Prioridade inválida para agendamento.' });
  }

  try {
    await ensureGroupSchedulingTable();
    const updatedCountRows = await prisma.$queryRawUnsafe<Array<{ updated_count: number }>>(
      `
      WITH updated AS (
        UPDATE group_scheduling_requests
        SET
          status = $2,
          internal_notes = CASE WHEN $3::text = '' THEN internal_notes ELSE $3 END,
          assigned_to = CASE WHEN $4::text = '' THEN assigned_to ELSE $4 END,
          priority = CASE WHEN $5::text = '' THEN priority ELSE $5 END,
          sla_deadline = CASE WHEN $6::text = '' THEN sla_deadline ELSE $6::timestamptz END,
          updated_at = NOW()
        WHERE id = $1
        RETURNING id
      )
      SELECT COUNT(*)::int AS updated_count FROM updated
      `,
      id,
      status,
      internalNotes,
      assignedTo,
      priority,
      slaDeadline
    );

    const updatedCount = updatedCountRows[0]?.updated_count || 0;
    if (updatedCount === 0) {
      return reply.status(404).send({ error: 'Agendamento não encontrado.' });
    }

    await auditRequest(request, {
      action: 'GROUP_SCHEDULING_STATUS_UPDATE',
      entityType: 'GROUP_SCHEDULING',
      entityId: id,
      details: { status, priority: priority || undefined, assignedTo: assignedTo || undefined, slaDeadline: slaDeadline || undefined },
    });

    return reply.status(200).send({ message: 'Status atualizado com sucesso.' });
  } catch (error) {
    await auditRequest(request, {
      action: 'GROUP_SCHEDULING_STATUS_UPDATE',
      entityType: 'GROUP_SCHEDULING',
      entityId: id,
      status: 'FAILURE',
      details: { error: (error as Error).message, status },
    });
    server.log.error({ error }, 'Erro ao atualizar status de agendamento');
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// POST /retaguarda/agendamentos/:id/confirmar - Confirma reserva com checklist obrigatório
server.post('/retaguarda/agendamentos/:id/confirmar', { preHandler: [authenticateToken, requireCashier] }, async (request, reply) => {
  const { id } = request.params as { id: string };
  const body = request.body as {
    finalGroupSize?: number;
    signalPaymentReceived?: boolean;
    responsibleApproved?: boolean;
    confirmationNotes?: string;
    assignedTo?: string;
    slaDeadline?: string;
  };

  const finalGroupSize = Number(body.finalGroupSize || 0);
  const signalPaymentReceived = body.signalPaymentReceived === true;
  const responsibleApproved = body.responsibleApproved === true;
  const confirmationNotes = String(body.confirmationNotes || '').trim();
  const assignedTo = String(body.assignedTo || '').trim();
  const slaDeadline = String(body.slaDeadline || '').trim();

  if (!Number.isFinite(finalGroupSize) || finalGroupSize <= 0) {
    return reply.status(400).send({ error: 'Informe o tamanho final do grupo para confirmar a reserva.' });
  }
  if (!signalPaymentReceived) {
    return reply.status(400).send({ error: 'Confirmação exige sinal de pagamento recebido.' });
  }
  if (!responsibleApproved) {
    return reply.status(400).send({ error: 'Confirmação exige aprovação do responsável.' });
  }

  try {
    await ensureGroupSchedulingTable();
    const checklist = {
      signalPaymentReceived,
      responsibleApproved,
      finalGroupSize: Math.floor(finalGroupSize),
      confirmationNotes: confirmationNotes || null,
      confirmedBy: request.user?.email || null,
      confirmedAt: new Date().toISOString(),
    };

    const updatedRows = await prisma.$queryRawUnsafe<Array<{ updated_count: number }>>(
      `
      WITH updated AS (
        UPDATE group_scheduling_requests
        SET
          status = 'CONFIRMADO',
          group_size = $2,
          confirmation_data = $3::jsonb,
          confirmed_at = NOW(),
          confirmed_by = $4,
          assigned_to = CASE WHEN $5::text = '' THEN assigned_to ELSE $5 END,
          sla_deadline = CASE WHEN $6::text = '' THEN sla_deadline ELSE $6::timestamptz END,
          updated_at = NOW()
        WHERE id = $1
        RETURNING id
      )
      SELECT COUNT(*)::int AS updated_count FROM updated
      `,
      id,
      Math.floor(finalGroupSize),
      JSON.stringify(checklist),
      request.user?.email || null,
      assignedTo,
      slaDeadline
    );

    const updatedCount = updatedRows[0]?.updated_count || 0;
    if (updatedCount === 0) {
      return reply.status(404).send({ error: 'Agendamento não encontrado.' });
    }

    await auditRequest(request, {
      action: 'GROUP_SCHEDULING_CONFIRM',
      entityType: 'GROUP_SCHEDULING',
      entityId: id,
      details: checklist,
    });

    return reply.status(200).send({ message: 'Reserva confirmada com checklist completo.' });
  } catch (error) {
    await auditRequest(request, {
      action: 'GROUP_SCHEDULING_CONFIRM',
      entityType: 'GROUP_SCHEDULING',
      entityId: id,
      status: 'FAILURE',
      details: { error: (error as Error).message },
    });
    server.log.error({ error }, 'Erro ao confirmar reserva com checklist');
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// GET /system/audit/logs - Consulta trilha de auditoria (somente ADMIN)
server.get('/system/audit/logs', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const query = request.query as {
    action?: string;
    entityType?: string;
    status?: 'SUCCESS' | 'FAILURE';
    userId?: string;
    startDate?: string;
    endDate?: string;
    limit?: string;
    offset?: string;
  };

  try {
    const logs = await AuditTrailService.list({
      action: query.action?.trim() || undefined,
      entityType: query.entityType?.trim() || undefined,
      status: query.status,
      userId: query.userId?.trim() || undefined,
      startDate: query.startDate?.trim() || undefined,
      endDate: query.endDate?.trim() || undefined,
      limit: query.limit ? parseInt(query.limit, 10) : 100,
      offset: query.offset ? parseInt(query.offset, 10) : 0,
    });

    return reply.status(200).send({ count: logs.length, logs });
  } catch (error) {
    server.log.error({ error }, 'Erro ao listar auditoria');
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// GET /relatorios/operador-turno - Relatorio operacional por operador e turno
server.get('/relatorios/operador-turno', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const query = request.query as { startDate: string; endDate: string; format?: 'json' | 'csv' | 'xlsx' };

  try {
    const startDate = parseDateOnlyLocal(query.startDate);
    startDate.setHours(0, 0, 0, 0);

    const endDate = parseDateOnlyLocal(query.endDate);
    endDate.setHours(23, 59, 59, 999);

    const data = await ReportsService.getRelatorioOperadorTurno(startDate, endDate);

    if (query.format === 'csv') {
      const csv = await ExportService.exportOperadorTurnoCSV(data);
      reply.header('Content-Type', 'text/csv; charset=utf-8');
      reply.header('Content-Disposition', `attachment; filename=operador_turno_${query.startDate}_${query.endDate}.csv`);
      return reply.send(csv);
    }
    if (query.format === 'xlsx') {
      const xlsx = await toXlsxBufferFromRows(data, 'OperadorTurno');
      reply.header('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      reply.header('Content-Disposition', `attachment; filename=operador_turno_${query.startDate}_${query.endDate}.xlsx`);
      return reply.send(xlsx);
    }

    return reply.status(200).send(data);
  } catch (error) {
    server.log.error({ error }, 'Erro ao gerar relatorio por operador e turno');
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// GET /pdv/auditoria/resumo - Painel executivo de auditoria operacional do PDV
server.get('/pdv/auditoria/resumo', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const query = request.query as {
    startDate?: string;
    endDate?: string;
    userId?: string;
    limit?: string;
  };

  const startDateRaw = query.startDate?.trim();
  const endDateRaw = query.endDate?.trim();
  const userId = query.userId?.trim() || undefined;
  const limit = Math.max(10, Math.min(parseInt(query.limit || '200', 10) || 200, 500));

  const actionList = [
    'PDV_ORDER_CREATE',
    'PDV_ORDER_CANCEL',
    'PDV_ORDER_CANCEL_PARTIAL',
    'PDV_ORDER_REPRINT',
    'PDV_PAYMENT_CANCEL',
    'CAIXA_ABRIR',
    'CAIXA_FECHAR',
    'CAIXA_MOVIMENTACAO_CREATE',
  ];

  try {
    const where: string[] = [];
    const params: any[] = [];
    let idx = 1;

    where.push(`action = ANY($${idx++})`);
    params.push(actionList);

    if (userId) {
      where.push(`user_id = $${idx++}`);
      params.push(userId);
    }
    if (startDateRaw) {
      where.push(`created_at >= $${idx++}::timestamptz`);
      params.push(startDateRaw);
    }
    if (endDateRaw) {
      where.push(`created_at <= $${idx++}::timestamptz`);
      params.push(endDateRaw);
    }

    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

    const totals = await prisma.$queryRawUnsafe<Array<{
      total: number;
      success_count: number;
      failure_count: number;
    }>>(
      `
      SELECT
        COUNT(*)::int AS total,
        COUNT(*) FILTER (WHERE status = 'SUCCESS')::int AS success_count,
        COUNT(*) FILTER (WHERE status = 'FAILURE')::int AS failure_count
      FROM system_audit_logs
      ${whereSql}
      `,
      ...params
    );

    const byAction = await prisma.$queryRawUnsafe<Array<{
      action: string;
      total: number;
      success_count: number;
      failure_count: number;
      last_event_at: Date;
    }>>(
      `
      SELECT
        action,
        COUNT(*)::int AS total,
        COUNT(*) FILTER (WHERE status = 'SUCCESS')::int AS success_count,
        COUNT(*) FILTER (WHERE status = 'FAILURE')::int AS failure_count,
        MAX(created_at) AS last_event_at
      FROM system_audit_logs
      ${whereSql}
      GROUP BY action
      ORDER BY total DESC, action ASC
      `
      ,
      ...params
    );

    const byOperator = await prisma.$queryRawUnsafe<Array<{
      user_id: string | null;
      user_email: string | null;
      user_role: string | null;
      total: number;
      success_count: number;
      failure_count: number;
      last_event_at: Date;
    }>>(
      `
      SELECT
        user_id,
        user_email,
        user_role,
        COUNT(*)::int AS total,
        COUNT(*) FILTER (WHERE status = 'SUCCESS')::int AS success_count,
        COUNT(*) FILTER (WHERE status = 'FAILURE')::int AS failure_count,
        MAX(created_at) AS last_event_at
      FROM system_audit_logs
      ${whereSql}
      GROUP BY user_id, user_email, user_role
      ORDER BY total DESC, last_event_at DESC
      LIMIT 100
      `,
      ...params
    );

    const recentEvents = await prisma.$queryRawUnsafe<Array<{
      id: string;
      user_id: string | null;
      user_email: string | null;
      user_role: string | null;
      action: string;
      entity_type: string;
      entity_id: string | null;
      status: 'SUCCESS' | 'FAILURE';
      details: unknown;
      created_at: Date;
    }>>(
      `
      SELECT id, user_id, user_email, user_role, action, entity_type, entity_id, status, details, created_at
      FROM system_audit_logs
      ${whereSql}
      ORDER BY created_at DESC
      LIMIT $${idx}
      `,
      ...params,
      limit
    );

    const totalRow = totals[0] || { total: 0, success_count: 0, failure_count: 0 };
    return reply.status(200).send({
      filters: {
        startDate: startDateRaw || null,
        endDate: endDateRaw || null,
        userId: userId || null,
        limit,
      },
      totals: {
        total: totalRow.total,
        success: totalRow.success_count,
        failure: totalRow.failure_count,
      },
      byAction,
      byOperator,
      recentEvents,
    });
  } catch (error) {
    server.log.error({ error }, 'Erro ao gerar resumo de auditoria do PDV');
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// GET /api/keys - Listar todas as API Keys
server.get('/api/keys', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  try {
    const keys = await ecommerceService.listApiKeys();
    return reply.status(200).send(keys);
  } catch (error) {
    console.error('[API Keys] Erro ao listar chaves:', error);
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// POST /api/keys - Criar nova API Key
server.post('/api/keys', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const { name, description } = request.body as { name: string; description?: string };
  const user = (request as any).user;

  try {
    const key = await ecommerceService.generateApiKey(name, user.email, description);
    await auditRequest(request, {
      action: 'API_KEY_CREATE',
      entityType: 'API_KEY',
      entityId: name,
      details: { name, description: description || null },
    });
    return reply.status(201).send({ key, message: 'API Key criada com sucesso' });
  } catch (error) {
    await auditRequest(request, {
      action: 'API_KEY_CREATE',
      entityType: 'API_KEY',
      entityId: name || null,
      status: 'FAILURE',
      details: { error: (error as Error).message },
    });
    console.error('[API Keys] Erro ao criar chave:', error);
    return reply.status(400).send({ error: (error as Error).message });
  }
});

// PATCH /api/keys/:id/revoke - Revogar API Key
server.patch('/api/keys/:id/revoke', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const { id } = request.params as { id: string };

  try {
    await ecommerceService.revokeApiKey(id);
    await auditRequest(request, {
      action: 'API_KEY_REVOKE',
      entityType: 'API_KEY',
      entityId: id,
    });
    return reply.status(200).send({ message: 'API Key revogada' });
  } catch (error) {
    await auditRequest(request, {
      action: 'API_KEY_REVOKE',
      entityType: 'API_KEY',
      entityId: id,
      status: 'FAILURE',
      details: { error: (error as Error).message },
    });
    console.error('[API Keys] Erro ao revogar chave:', error);
    return reply.status(400).send({ error: (error as Error).message });
  }
});

// PATCH /api/keys/:id/activate - Ativar API Key
server.patch('/api/keys/:id/activate', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const { id } = request.params as { id: string };

  try {
    await ecommerceService.activateApiKey(id);
    await auditRequest(request, {
      action: 'API_KEY_ACTIVATE',
      entityType: 'API_KEY',
      entityId: id,
    });
    return reply.status(200).send({ message: 'API Key ativada' });
  } catch (error) {
    await auditRequest(request, {
      action: 'API_KEY_ACTIVATE',
      entityType: 'API_KEY',
      entityId: id,
      status: 'FAILURE',
      details: { error: (error as Error).message },
    });
    console.error('[API Keys] Erro ao ativar chave:', error);
    return reply.status(400).send({ error: (error as Error).message });
  }
});

// PATCH /api/keys/:id/rate-limit - Atualizar rate limit
server.patch('/api/keys/:id/rate-limit', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const { id } = request.params as { id: string };
  const { rateLimit } = request.body as { rateLimit: number };

  try {
    await ecommerceService.updateRateLimit(id, rateLimit);
    await auditRequest(request, {
      action: 'API_KEY_RATE_LIMIT_UPDATE',
      entityType: 'API_KEY',
      entityId: id,
      details: { rateLimit },
    });
    return reply.status(200).send({ message: 'Rate limit atualizado' });
  } catch (error) {
    await auditRequest(request, {
      action: 'API_KEY_RATE_LIMIT_UPDATE',
      entityType: 'API_KEY',
      entityId: id,
      status: 'FAILURE',
      details: { rateLimit, error: (error as Error).message },
    });
    console.error('[API Keys] Erro ao atualizar rate limit:', error);
    return reply.status(400).send({ error: (error as Error).message });
  }
});

// DEBUG: Endpoint para verificar vendas online
server.get('/debug/orders', async (request, reply) => {
  try {
    const ecommerceUser = await prisma.user.findUnique({
      where: { email: 'ecommerce@aquaticket.com' },
      select: { id: true, name: true, email: true }
    });

    const allOrders = await prisma.order.findMany({
      include: {
        User: {
          select: { id: true, name: true, email: true }
        },
        OrderItem: {
          include: {
            Ticket: true
          }
        }
      },
      orderBy: { createdAt: 'desc' },
      take: 10
    });

    return reply.status(200).send({
      ecommerceUser,
      totalOrders: allOrders.length,
      orders: allOrders
    });
  } catch (error) {
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// GET /system/health/routes - Diagnóstico de rotas críticas (somente ADMIN)
server.get('/system/health/routes', { preHandler: [authenticateToken, requireAdmin] }, async (_request, reply) => {
  try {
    const health = getCriticalRoutesHealth();
    return reply.status(200).send({
      ok: health.ok,
      checkedAt: new Date().toISOString(),
      routes: health.routes,
      missing: health.missing,
    });
  } catch (error) {
    return reply.status(500).send({ error: (error as Error).message });
  }
});


const start = async () => {
  try {
    const host = String(process.env.HOST || '0.0.0.0').trim();
    const port = Number(String(process.env.PORT || 3000).trim());
    const redisHost = String(process.env.REDIS_HOST || 'localhost').trim();
    const redisPort = Number(String(process.env.REDIS_PORT || 6379).trim());
    const redisAvailable = await probeRedisAvailability(redisHost, redisPort);
    await AuditTrailService.ensureTable();
    await ensureGroupSchedulingTable();
    await ensureFinanceiroDreSnapshotsTable();
    await ensureFinanceiroContasTable();
    const operationalSettings = await SettingsService.getOperationalSettings();
    applyCliSitefOperationalSettings(operationalSettings as Record<string, unknown>);
    applySmartTefOperationalSettings(operationalSettings as Record<string, unknown>);
    applyPlugPagBridgeOperationalSettings(operationalSettings as Record<string, unknown>);
    applyPixOperationalSettings(operationalSettings as Record<string, unknown>);
    paymentService.refreshPixProviderFromEnv();
    scheduleDailyDreSnapshot();
    if (redisAvailable) {
      await ensureVisitorsCounterCurrentDay();
    } else {
      server.log.warn(
        { redisHost, redisPort },
        '[Bootstrap] Redis indisponivel; contador de visitantes e filas permanecem desativados no arranque'
      );
    }
    await server.listen({ host, port });
    server.log.info(`Servidor escutando em ${host}:${port}`);
    if (redisAvailable) {
      const tefRecovery = await paymentService.recoverPendingTefTransactionsOnStartup();
      server.log.info(
        { tefRecovery },
        '[TEF] Recuperação de pendências pós-reinício concluída'
      );
    } else {
      server.log.warn(
        '[TEF] Recuperação de pendências ignorada no arranque porque o Redis nao respondeu'
      );
    }
    const criticalRoutesHealth = getCriticalRoutesHealth();
    if (!criticalRoutesHealth.ok) {
      server.log.error(
        {
          missingRoutes: criticalRoutesHealth.missing,
        },
        'Rotas críticas ausentes no bootstrap'
      );
    } else {
      server.log.info('Health de rotas críticas: OK');
    }

    await catracaMonitorServer.start(
      async (event) => {
        const rawUpper = String(event.raw || '').toUpperCase();
        const tokenUpper = String(event.token || '').toUpperCase();
        if (
          rawUpper.includes('|TESTE_TECNICO') ||
          tokenUpper === 'TESTE_TECNICO'
        ) {
          return {
            ok: true,
            message: 'Teste tecnico recebido pela catraca (sem validar QR).',
          };
        }

        const response = await fetch(`http://127.0.0.1:${port}/check-in`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ qrCodeToken: event.token }),
        });

        let message = `HTTP_${response.status}`;
        try {
          const payload = (await response.json()) as { message?: string; error?: string };
          message = toOperatorFriendlyCheckInMessage(payload.message || payload.error || message);
        } catch {
          // ignore parse errors
        }

        return { ok: response.ok, message: toOperatorFriendlyCheckInMessage(message) };
      },
      server.log
    );
  } catch (err) {
    server.log.error(err);
    process.exit(1);
  }
};

start();


