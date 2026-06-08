import { prisma } from '../lib/prisma';
import { AccessControlEngine } from './access/AccessControlEngine';
import { emailService } from './EmailService';
import Redis from 'ioredis';
import crypto from 'crypto';
import { TicketPricingService } from './TicketPricingService';
import { createRedisClient, probeRedisAvailability } from '../lib/redis';

interface PurchaseRequest {
  apiKey: string;
  customerName: string;
  customerEmail: string;
  customerPhone?: string;
  customerDocument?: string;
  items: Array<{
    ticketId: string;
    quantity: number;
  }>;
  paymentMethod: 'PIX' | 'CREDIT' | 'DEBIT';
  transactionId?: string;
  metadata?: Record<string, any>;
  initialOrderStatus?: 'PENDING' | 'PAID';
  issueTicketsOnCreate?: boolean;
}

interface PurchaseResponse {
  success: boolean;
  orderId: string;
  total: number;
  tickets: Array<{
    id: string;
    qrCode: string;
    ticketType: string;
    status: string;
    maxUses: number;
  }>;
  message: string;
  orderStatus?: 'PENDING' | 'PAID';
}

export class EcommerceService {
  private static publicTicketsCache = new Map<
    string,
    { expiresAt: number; payload: Array<Record<string, unknown>> }
  >();
  private static rateLimitFallbackCache = new Map<string, { count: number; resetAt: number }>();
  private static redisProbeState = { available: false, lastCheckedAt: 0 };

  private redis: Redis;
  private accessControl: AccessControlEngine;

  constructor() {
    this.redis = createRedisClient();
    this.accessControl = new AccessControlEngine();
  }

  private static async isRedisAvailable(): Promise<boolean> {
    const ttlRaw = Number(process.env.REDIS_AVAILABILITY_CACHE_MS || '5000');
    const ttl = Number.isFinite(ttlRaw) && ttlRaw >= 0 ? ttlRaw : 5000;
    const now = Date.now();

    if (now - EcommerceService.redisProbeState.lastCheckedAt < ttl) {
      return EcommerceService.redisProbeState.available;
    }

    const host = process.env.REDIS_HOST || 'localhost';
    const port = Number.parseInt(process.env.REDIS_PORT || '6379', 10);
    const available = await probeRedisAvailability(host, port, 750);
    EcommerceService.redisProbeState = { available, lastCheckedAt: now };
    return available;
  }

  async validateApiKey(apiKey: string): Promise<{ valid: boolean; keyData?: any; error?: string }> {
    try {
      const normalizedApiKey = String(apiKey || '').trim();
      const envSiteApiKey = String(process.env.SITE_PUBLIC_API_KEY || '').trim();

      // Fallback seguro para operação do site público:
      // quando a chave oficial está no ambiente mas não existe na tabela api_keys.
      if (normalizedApiKey && envSiteApiKey && normalizedApiKey === envSiteApiKey) {
        return {
          valid: true,
          keyData: {
            id: 'env-site-public-api-key',
            key: normalizedApiKey,
            isActive: true,
            rateLimit: 120,
          },
        };
      }

      const key = await prisma.apiKey.findUnique({
        where: { key: normalizedApiKey },
      });

      if (!key) {
        return { valid: false, error: 'API Key invalida' };
      }

      if (!key.isActive) {
        return { valid: false, error: 'API Key desativada' };
      }

      await prisma.apiKey.update({
        where: { id: key.id },
        data: {
          lastUsedAt: new Date(),
          usageCount: key.usageCount + 1,
        },
      });

      return { valid: true, keyData: key };
    } catch (error) {
      console.error('[Ecommerce] Erro ao validar API Key:', error);
      return { valid: false, error: 'Erro ao validar chave' };
    }
  }

  async checkRateLimit(apiKey: string, limit: number): Promise<{ allowed: boolean; remaining: number }> {
    const now = Date.now();
    const windowMs = 60 * 1000;
    const normalizedKey = String(apiKey || '').trim();
    const hash = crypto.createHash('sha1').update(normalizedKey).digest('hex');
    const bucket = Math.floor(now / windowMs);
    const redisKey = `ecommerce:rate-limit:${hash}:${bucket}`;

    if (await EcommerceService.isRedisAvailable()) {
      try {
        const count = await this.redis.incr(redisKey);
        if (count === 1) {
          await this.redis.expire(redisKey, Math.ceil(windowMs / 1000) + 5);
        }
        if (count > limit) {
          return { allowed: false, remaining: 0 };
        }
        return { allowed: true, remaining: Math.max(0, limit - count) };
      } catch (error) {
        console.warn('[Ecommerce] Redis indisponivel para rate limit, usando fallback em memoria:', error);
      }
    }

    const cached = EcommerceService.rateLimitFallbackCache.get(redisKey);

    if (cached && cached.resetAt > now) {
      if (cached.count >= limit) {
        return { allowed: false, remaining: 0 };
      }

      cached.count++;
      return { allowed: true, remaining: Math.max(0, limit - cached.count) };
    }

    EcommerceService.rateLimitFallbackCache.set(redisKey, {
      count: 1,
      resetAt: now + windowMs,
    });

    return { allowed: true, remaining: Math.max(0, limit - 1) };
  }

  async createPublicOrder(request: PurchaseRequest): Promise<PurchaseResponse> {
    console.log('[Ecommerce] Recebendo pedido externo:', request);
    const initialOrderStatus = request.initialOrderStatus === 'PENDING' ? 'PENDING' : 'PAID';
    const issueTicketsOnCreate = request.issueTicketsOnCreate !== false;
    const visitDateFromMetadata =
      typeof request.metadata?.visitDate === 'string' && request.metadata.visitDate.trim()
        ? request.metadata.visitDate.trim()
        : null;

    if (visitDateFromMetadata) {
      await EcommerceService.assertVisitDateOrThrow(visitDateFromMetadata);
    } else {
      await EcommerceService.assertOperationalWindowOrThrow();
    }

    const keyValidation = await this.validateApiKey(request.apiKey);
    if (!keyValidation.valid) {
      throw new Error(keyValidation.error || 'API Key invalida');
    }

    const rateLimit = await this.checkRateLimit(request.apiKey, keyValidation.keyData.rateLimit);
    if (!rateLimit.allowed) {
      throw new Error('Rate limit excedido. Tente novamente em 1 minuto.');
    }

    if (!request.items || request.items.length === 0) {
      throw new Error('Nenhum item no pedido');
    }

    let total = 0;
    const ticketsData: Array<{
      ticket: Awaited<ReturnType<typeof prisma.ticket.findUnique>>;
      quantity: number;
      unitPrice: number;
      batchId: string | null;
      batchName: string | null;
    }> = [];

    for (const item of request.items) {
      const ticket = await prisma.ticket.findUnique({
        where: { id: item.ticketId },
        include: { TicketBatch: true },
      });

      if (!ticket) {
        throw new Error(`Ingresso ${item.ticketId} nao encontrado`);
      }

      if (item.quantity < ticket.minPerOrder || item.quantity > ticket.maxPerOrder) {
        throw new Error(
          `${ticket.name}: quantidade deve estar entre ${ticket.minPerOrder} e ${ticket.maxPerOrder}`
        );
      }

      if (!ticket.isActive || !ticket.allowSite) {
        throw new Error(`Ingresso indisponivel para venda online: ${ticket.name}`);
      }

      const now = new Date();
      if (ticket.saleStartAt && ticket.saleStartAt > now) {
        throw new Error(`Venda ainda nao iniciada para ${ticket.name}`);
      }
      if (ticket.saleEndAt && ticket.saleEndAt < now) {
        throw new Error(`Venda encerrada para ${ticket.name}`);
      }

      const pricing = TicketPricingService.resolvePrice(ticket, 'SITE');
      total += pricing.unitPrice * item.quantity;
      ticketsData.push({
        ticket,
        quantity: item.quantity,
        unitPrice: pricing.unitPrice,
        batchId: pricing.batchId,
        batchName: pricing.batchName,
      });
    }

    let externalUser = await prisma.user.findUnique({
      where: { email: 'ecommerce@aquaticket.com' },
    });

    if (!externalUser) {
      externalUser = await prisma.user.create({
        data: {
          email: 'ecommerce@aquaticket.com',
          name: 'E-commerce External',
          passwordHash: crypto.randomBytes(32).toString('hex'),
          role: 'CASHIER',
          isActive: true,
        },
      });
    }

    const order = await prisma.order.create({
      data: {
        userId: externalUser.id,
        total,
        status: initialOrderStatus,
        OrderItem: {
          create: ticketsData.map(({ ticket, quantity, unitPrice }) => ({
            ticketId: ticket!.id,
            quantity,
            price: unitPrice,
          })),
        },
      },
      include: {
        OrderItem: {
          include: {
            Ticket: true,
          },
        },
      },
    });

    const paymentReference =
      typeof request.transactionId === 'string' && request.transactionId.trim()
        ? request.transactionId.trim()
        : request.paymentMethod === 'PIX'
        ? `pix_ecommerce_${order.id}`
        : `ecommerce_${request.paymentMethod.toLowerCase()}_${order.id}`;

    await prisma.transaction.create({
      data: {
        orderId: order.id,
        paymentMethod: request.paymentMethod,
        amount: total,
        status: initialOrderStatus === 'PAID' ? 'APPROVED' : 'PENDING',
        fiscalData: {
          customerName: request.customerName,
          customerEmail: request.customerEmail,
          customerPhone: request.customerPhone,
          customerDocument: request.customerDocument,
          transactionId: paymentReference,
          paymentTransactionId: paymentReference,
          source: 'external_api',
          channel: 'site_publico',
          metadata: {
            ...(request.metadata || {}),
            channel: 'site_publico',
          },
          pricingBatches: ticketsData.map((t) => ({
            ticketId: t.ticket!.id,
            ticketName: t.ticket!.name,
            batchId: t.batchId,
            batchName: t.batchName,
            unitPrice: t.unitPrice,
            quantity: t.quantity,
          })),
        },
      },
    });

    if (request.metadata?.customerId) {
      try {
        const customerOrder = await prisma.customerOrder.create({
          data: {
            customerId: request.metadata.customerId,
            orderId: order.id,
            subtotal: total,
            total,
          },
        });

        console.log(`[Ecommerce] CustomerOrder criado: ${customerOrder.id}`);

        const pointsEarned = Math.floor(total / 10);
        await prisma.customer.update({
          where: { id: request.metadata.customerId },
          data: {
            totalSpent: { increment: total },
            loyaltyPoints: { increment: pointsEarned },
          },
        });
      } catch (error) {
        console.error('[Ecommerce] Erro ao criar CustomerOrder:', error);
      }
    }

    const generatedTickets: Array<{
      id: string;
      qrCode: string;
      ticketType: string;
      status: string;
      maxUses: number;
    }> = [];
    if (issueTicketsOnCreate && initialOrderStatus === 'PAID') {
      for (const item of order.OrderItem) {
        if (!item.Ticket) {
          throw new Error(`Ticket nao encontrado para o item ${item.id}`);
        }

        const ticketsPerUnit = Math.max(1, Number(item.Ticket.ticketsPerUnit || 1));
        const totalQrCodes = Math.max(1, Number(item.quantity || 1));

        for (let i = 0; i < totalQrCodes; i++) {
          const ticketInstance = await prisma.ticketInstance.create({
            data: {
              orderItemId: item.id,
              status: 'VALID',
              maxUses: ticketsPerUnit,
              usedCount: 0,
            },
          });

          const qrCode = this.accessControl.generateTicketToken(ticketInstance.id);
          await prisma.ticketInstance.update({
            where: { id: ticketInstance.id },
            data: { qrCode },
          });

          generatedTickets.push({
            id: ticketInstance.id,
            qrCode,
            ticketType: item.Ticket.name,
            status: ticketInstance.status,
            maxUses: ticketsPerUnit,
          });

          await this.redis.set(
            `ticket:${qrCode}`,
            JSON.stringify({
              ticketInstanceId: ticketInstance.id,
              orderId: order.id,
              ticketType: item.Ticket.name,
              customerName: request.customerName,
              customerEmail: request.customerEmail,
              status: 'VALID',
              maxUses: ticketsPerUnit,
              currentUses: 0,
              createdAt: new Date().toISOString(),
              source: 'external_api',
            }),
            'EX',
            60 * 60 * 24 * 30
          );
        }
      }
    }

    console.log(`[Ecommerce] Pedido externo criado: ${order.id} - ${generatedTickets.length} ingressos`);

    if (generatedTickets.length > 0) {
      try {
        await emailService.sendTicketEmail({
          to: request.customerEmail,
          customerName: request.customerName,
          orderId: order.id,
          tickets: generatedTickets.map((t) => ({
            qrCode: t.qrCode,
            ticketType: t.ticketType,
            ticketId: t.id,
          })),
          total,
          paymentMethod: request.paymentMethod,
        });
      } catch (error) {
        console.error('[Ecommerce] Erro ao enviar email:', error);
      }
    }

    return {
      success: true,
      orderId: order.id,
      total,
      tickets: generatedTickets,
      message:
        initialOrderStatus === 'PENDING'
          ? 'Pedido criado e aguardando confirmação de pagamento.'
          : `Pedido criado com sucesso! ${generatedTickets.length} QR Code(s) gerado(s).`,
      orderStatus: initialOrderStatus,
    };
  }

  async generateApiKey(name: string, createdBy: string, description?: string): Promise<string> {
    const key = `aqua_${crypto.randomBytes(32).toString('hex')}`;

    await prisma.apiKey.create({
      data: {
        name,
        key,
        description,
        createdBy,
        isActive: true,
        rateLimit: 100,
      },
    });

    return key;
  }

  async listApiKeys(): Promise<any[]> {
    return prisma.apiKey.findMany({
      orderBy: { createdAt: 'desc' },
    });
  }

  async revokeApiKey(keyId: string): Promise<void> {
    await prisma.apiKey.update({
      where: { id: keyId },
      data: { isActive: false },
    });
  }

  async activateApiKey(keyId: string): Promise<void> {
    await prisma.apiKey.update({
      where: { id: keyId },
      data: { isActive: true },
    });
  }

  async updateRateLimit(keyId: string, rateLimit: number): Promise<void> {
    await prisma.apiKey.update({
      where: { id: keyId },
      data: { rateLimit },
    });
  }

  static async listAvailableTickets(
    visitDateRaw?: string | null,
    options?: { compact?: boolean }
  ) {
    const startedAt = Date.now();
    let referenceDate = new Date();
    const cacheMsRaw = Number(process.env.PUBLIC_TICKETS_CACHE_MS || '4000');
    const cacheMs = Number.isFinite(cacheMsRaw) && cacheMsRaw >= 0 ? cacheMsRaw : 4000;
    const dateKey = visitDateRaw && String(visitDateRaw).trim() ? String(visitDateRaw).trim() : '__NOW__';
    const compact = options?.compact === true;
    const cacheKey = `tickets:${dateKey}:${compact ? 'compact' : 'full'}`;
    const cached = EcommerceService.publicTicketsCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.payload as Array<Record<string, unknown>>;
    }

    const redisClient = createRedisClient();
    if (await EcommerceService.isRedisAvailable()) {
      try {
        const cachedRaw = await redisClient.get(cacheKey);
        if (cachedRaw) {
          const parsed = JSON.parse(cachedRaw);
          if (Array.isArray(parsed)) {
            EcommerceService.publicTicketsCache.set(cacheKey, {
              expiresAt: Date.now() + cacheMs,
              payload: parsed as Array<Record<string, unknown>>,
            });
            return parsed as Array<Record<string, unknown>>;
          }
        }
      } catch (error) {
        console.warn('[Ecommerce] Cache Redis indisponivel para lista de ingressos:', error);
      }
    }

    if (visitDateRaw && String(visitDateRaw).trim()) {
      const raw = String(visitDateRaw).trim();
      const [year, month, day] = raw.split('-').map((v) => Number(v));
      if (year && month && day) {
        referenceDate = new Date(year, month - 1, day, 12, 0, 0, 0);
      }
      const status = await EcommerceService.getPublicVisitDateStatus(referenceDate);
      if (!status.isOpen) {
        return [];
      }
    } else if (!(await EcommerceService.isSalesWindowOpen())) {
      return [];
    }

    const tickets = await prisma.ticket.findMany({
      where: {
        isActive: true,
        allowSite: true,
        OR: [{ saleStartAt: null }, { saleStartAt: { lte: referenceDate } }],
        AND: [{ OR: [{ saleEndAt: null }, { saleEndAt: { gte: referenceDate } }] }],
      },
      select: {
        id: true,
        name: true,
        category: true,
        imageUrl: true,
        imageFit: true,
        description: true,
        stock: true,
        ticketsPerUnit: true,
        minPerOrder: true,
        maxPerOrder: true,
        price: true,
        isActive: true,
        allowPdv: true,
        allowSite: true,
        saleStartAt: true,
        saleEndAt: true,
        TicketBatch: {
          select: {
            id: true,
            name: true,
            isActive: true,
            salesChannel: true,
            startsAt: true,
            endsAt: true,
            priority: true,
            price: true,
          },
        },
      },
      orderBy: { name: 'asc' },
    });

    const payload = tickets.map((ticket) => {
      const pricing = TicketPricingService.resolvePrice(ticket, 'SITE', referenceDate);
      return {
        id: ticket.id,
        name: ticket.name,
        category: ticket.category,
        imageUrl: compact ? null : (ticket.imageUrl ? String(ticket.imageUrl).trim() : null),
        imageFit: ticket.imageFit,
        description: ticket.description
          ? String(ticket.description).slice(0, compact ? 220 : 600)
          : null,
        stock: ticket.stock,
        ticketsPerUnit: ticket.ticketsPerUnit,
        minPerOrder: ticket.minPerOrder,
        maxPerOrder: ticket.maxPerOrder,
        price: pricing.unitPrice,
        basePrice: ticket.price,
        activeBatchId: pricing.batchId,
        activeBatchName: pricing.batchName,
      };
    });
    EcommerceService.publicTicketsCache.set(cacheKey, {
      expiresAt: Date.now() + cacheMs,
      payload: payload as Array<Record<string, unknown>>,
    });
    if (await EcommerceService.isRedisAvailable()) {
      try {
        await redisClient.set(cacheKey, JSON.stringify(payload), 'EX', Math.max(1, Math.ceil(cacheMs / 1000)));
      } catch (error) {
        console.warn('[Ecommerce] Falha ao persistir cache de ingressos em Redis:', error);
      }
    }
    if (EcommerceService.publicTicketsCache.size > 25) {
      const keys = Array.from(EcommerceService.publicTicketsCache.keys());
      EcommerceService.publicTicketsCache.delete(keys[0]);
    }

    if (process.env.PUBLIC_PERF_LOG === '1') {
      console.info(
        '[PUBLIC_TICKETS_PERF]',
        JSON.stringify({
          cacheMs,
          dateKey,
          compact,
          count: payload.length,
          durationMs: Date.now() - startedAt,
        })
      );
    }

    return payload;
  }

  static async getTicketDetails(id: string) {
    if (!(await EcommerceService.isSalesWindowOpen())) {
      return null;
    }

    const now = new Date();
    const ticket = await prisma.ticket.findUnique({
      where: { id },
      include: { TicketBatch: true },
    });
    if (!ticket) return null;
    if (!ticket.isActive || !ticket.allowSite) return null;
    if (ticket.saleStartAt && ticket.saleStartAt > now) return null;
    if (ticket.saleEndAt && ticket.saleEndAt < now) return null;

    const pricing = TicketPricingService.resolvePrice(ticket, 'SITE', now);
    return {
      ...ticket,
      price: pricing.unitPrice,
      basePrice: ticket.price,
      activeBatchId: pricing.batchId,
      activeBatchName: pricing.batchName,
    };
  }

  static async createPurchase(data: {
    apiKey: string;
    customerName: string;
    customerEmail: string;
    customerPhone?: string;
    customerDocument?: string;
    tickets: Array<{ ticketId: string; quantity: number }>;
    paymentMethod: string;
    metadata?: any;
    initialOrderStatus?: 'PENDING' | 'PAID';
    issueTicketsOnCreate?: boolean;
  }) {
    return ecommerceService.createPublicOrder({
      apiKey: data.apiKey,
      customerName: data.customerName,
      customerEmail: data.customerEmail,
      customerPhone: data.customerPhone,
      customerDocument: data.customerDocument,
      items: data.tickets,
      paymentMethod: data.paymentMethod as 'PIX' | 'CREDIT' | 'DEBIT',
      metadata: data.metadata,
      initialOrderStatus: data.initialOrderStatus,
      issueTicketsOnCreate: data.issueTicketsOnCreate,
    });
  }

  private static parseTimeToMinutes(time: string): number {
    const [h, m] = String(time || '').split(':').map((v) => Number(v));
    if (!Number.isFinite(h) || !Number.isFinite(m)) return -1;
    return h * 60 + m;
  }

  private static toLocalDateKey(date: Date): string {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  private static toStoredDateKey(date: Date): string {
    const y = date.getUTCFullYear();
    const m = String(date.getUTCMonth() + 1).padStart(2, '0');
    const d = String(date.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  private static parsePgTextArray(value: unknown): string[] {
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
  }

  private static async getBlockedDatesForSite(settingsId: string): Promise<string[]> {
    try {
      const rows = await prisma.$queryRawUnsafe<Array<{ blocked_dates_site: unknown }>>(
        `SELECT blocked_dates_site FROM "OperationalSettings" WHERE id = $1 LIMIT 1`,
        settingsId
      );
      return EcommerceService.parsePgTextArray(rows[0]?.blocked_dates_site);
    } catch {
      // Fallback: se a coluna ainda nao existir, segue sem bloqueio por data.
      return [];
    }
  }

  private static getOpenDaysForSite(settings: {
    openWeekDaysSite: number[];
    openWeekDays: number[];
  }): number[] {
    return Array.isArray(settings.openWeekDaysSite) && settings.openWeekDaysSite.length > 0
      ? settings.openWeekDaysSite
      : Array.isArray(settings.openWeekDays) && settings.openWeekDays.length > 0
      ? settings.openWeekDays
      : [0, 1, 2, 3, 4, 5, 6];
  }

  private static resolveSiteDateRange(settings: {
    siteStartDate: Date | null;
    siteEndDate: Date | null;
  }): { startDateKey: string | null; endDateKey: string | null } {
    return {
      startDateKey: settings.siteStartDate ? EcommerceService.toStoredDateKey(settings.siteStartDate) : null,
      endDateKey: settings.siteEndDate ? EcommerceService.toStoredDateKey(settings.siteEndDate) : null,
    };
  }

  static async getPublicDateConstraints(): Promise<{
    minDate: string;
    maxDate: string | null;
    openWeekDays: number[];
    blockedDates: string[];
  }> {
    const settings = await prisma.operationalSettings.findFirst();
    const today = EcommerceService.toLocalDateKey(new Date());
    if (!settings) {
      return {
        minDate: today,
        maxDate: null,
        openWeekDays: [0, 1, 2, 3, 4, 5, 6],
        blockedDates: [],
      };
    }

    const { startDateKey, endDateKey } = EcommerceService.resolveSiteDateRange({
      siteStartDate: settings.siteStartDate,
      siteEndDate: settings.siteEndDate,
    });
    const blockedDates = await EcommerceService.getBlockedDatesForSite(settings.id);
    return {
      minDate: startDateKey && startDateKey > today ? startDateKey : today,
      maxDate: endDateKey || null,
      openWeekDays: EcommerceService.getOpenDaysForSite(settings),
      blockedDates,
    };
  }

  static async getPublicVisitDateStatus(at: Date): Promise<{
    isOpen: boolean;
    reason: 'OPEN' | 'SITE_DISABLED' | 'DAY_CLOSED' | 'OUT_OF_DATE_RANGE' | 'BLOCKED_DATE';
    message: string;
  }> {
    const settings = await prisma.operationalSettings.findFirst();
    if (!settings) {
      return {
        isOpen: true,
        reason: 'OPEN',
        message: 'Vendas online disponiveis.',
      };
    }

    if (settings.siteSalesEnabled === false) {
      return {
        isOpen: false,
        reason: 'SITE_DISABLED',
        message: 'Vendas online pausadas temporariamente pela administracao.',
      };
    }

    const openDays = EcommerceService.getOpenDaysForSite(settings);
    if (!openDays.includes(at.getDay())) {
      return {
        isOpen: false,
        reason: 'DAY_CLOSED',
        message: 'Vendas online indisponiveis para a data selecionada.',
      };
    }

    const currentDateKey = EcommerceService.toLocalDateKey(at);
    const { startDateKey, endDateKey } = EcommerceService.resolveSiteDateRange({
      siteStartDate: settings.siteStartDate,
      siteEndDate: settings.siteEndDate,
    });
    if (startDateKey && currentDateKey < startDateKey) {
      return {
        isOpen: false,
        reason: 'OUT_OF_DATE_RANGE',
        message: 'Vendas online ainda nao iniciadas para o periodo configurado.',
      };
    }
    if (endDateKey && currentDateKey > endDateKey) {
      return {
        isOpen: false,
        reason: 'OUT_OF_DATE_RANGE',
        message: 'Vendas online encerradas para o periodo configurado.',
      };
    }

    const blockedDates = await EcommerceService.getBlockedDatesForSite(settings.id);
    if (blockedDates.includes(currentDateKey)) {
      return {
        isOpen: false,
        reason: 'BLOCKED_DATE',
        message: 'Vendas online bloqueadas para esta data.',
      };
    }

    return {
      isOpen: true,
      reason: 'OPEN',
      message: 'Data disponivel para visita.',
    };
  }

  static async getPublicOperationalStatus(at: Date = new Date()): Promise<{
    isOpen: boolean;
    reason: 'OPEN' | 'SITE_DISABLED' | 'DAY_CLOSED' | 'OUT_OF_DATE_RANGE' | 'OUT_OF_HOURS' | 'BLOCKED_DATE';
    message: string;
  }> {
    const settings = await prisma.operationalSettings.findFirst();
    if (!settings) {
      return {
        isOpen: true,
        reason: 'OPEN',
        message: 'Vendas online disponiveis.',
      };
    }

    if (settings.siteSalesEnabled === false) {
      return {
        isOpen: false,
        reason: 'SITE_DISABLED',
        message: 'Vendas online pausadas temporariamente pela administracao.',
      };
    }

    const openDays = EcommerceService.getOpenDaysForSite(settings);

    if (!openDays.includes(at.getDay())) {
      return {
        isOpen: false,
        reason: 'DAY_CLOSED',
        message: 'Vendas online indisponiveis para o dia atual.',
      };
    }

    const currentDateKey = EcommerceService.toLocalDateKey(at);
    const { startDateKey, endDateKey } = EcommerceService.resolveSiteDateRange({
      siteStartDate: settings.siteStartDate,
      siteEndDate: settings.siteEndDate,
    });

    if (startDateKey && currentDateKey < startDateKey) {
      return {
        isOpen: false,
        reason: 'OUT_OF_DATE_RANGE',
        message: 'Vendas online ainda nao iniciadas para o periodo configurado.',
      };
    }

    if (endDateKey && currentDateKey > endDateKey) {
      return {
        isOpen: false,
        reason: 'OUT_OF_DATE_RANGE',
        message: 'Vendas online encerradas para o periodo configurado.',
      };
    }

    const blockedDates = await EcommerceService.getBlockedDatesForSite(settings.id);
    if (blockedDates.includes(currentDateKey)) {
      return {
        isOpen: false,
        reason: 'BLOCKED_DATE',
        message: 'Vendas online bloqueadas para esta data.',
      };
    }

    const opening = EcommerceService.parseTimeToMinutes(settings.openingTime);
    const closing = EcommerceService.parseTimeToMinutes(settings.closingTime);
    const now = at.getHours() * 60 + at.getMinutes();
    if (opening >= 0 && closing >= 0) {
      const inside = opening <= closing ? now >= opening && now <= closing : now >= opening || now <= closing;
      if (!inside) {
        return {
          isOpen: false,
          reason: 'OUT_OF_HOURS',
          message: `Vendas online disponiveis entre ${settings.openingTime} e ${settings.closingTime}.`,
        };
      }
    }

    return {
      isOpen: true,
      reason: 'OPEN',
      message: 'Vendas online disponiveis.',
    };
  }

  static async getPublicSalesStatusNow(at: Date = new Date()): Promise<{
    isOpen: boolean;
    reason: 'OPEN' | 'SITE_DISABLED' | 'OUT_OF_HOURS' | 'DAY_CLOSED' | 'OUT_OF_DATE_RANGE' | 'BLOCKED_DATE';
    message: string;
  }> {
    const settings = await prisma.operationalSettings.findFirst();
    if (!settings) {
      return {
        isOpen: true,
        reason: 'OPEN',
        message: 'Vendas online disponiveis.',
      };
    }

    if (settings.siteSalesEnabled === false) {
      return {
        isOpen: false,
        reason: 'SITE_DISABLED',
        message: 'Vendas online pausadas temporariamente pela administracao.',
      };
    }

    const openDays = EcommerceService.getOpenDaysForSite(settings);
    if (!openDays.includes(at.getDay())) {
      return {
        isOpen: false,
        reason: 'DAY_CLOSED',
        message: 'Vendas online indisponiveis para o dia atual.',
      };
    }

    const currentDateKey = EcommerceService.toLocalDateKey(at);
    const { startDateKey, endDateKey } = EcommerceService.resolveSiteDateRange({
      siteStartDate: settings.siteStartDate,
      siteEndDate: settings.siteEndDate,
    });
    if (startDateKey && currentDateKey < startDateKey) {
      return {
        isOpen: false,
        reason: 'OUT_OF_DATE_RANGE',
        message: 'Vendas online ainda nao iniciadas para o periodo configurado.',
      };
    }
    if (endDateKey && currentDateKey > endDateKey) {
      return {
        isOpen: false,
        reason: 'OUT_OF_DATE_RANGE',
        message: 'Vendas online encerradas para o periodo configurado.',
      };
    }

    const blockedDates = await EcommerceService.getBlockedDatesForSite(settings.id);
    if (blockedDates.includes(currentDateKey)) {
      return {
        isOpen: false,
        reason: 'BLOCKED_DATE',
        message: 'Vendas online bloqueadas para esta data.',
      };
    }

    const opening = EcommerceService.parseTimeToMinutes(settings.openingTime);
    const closing = EcommerceService.parseTimeToMinutes(settings.closingTime);
    const now = at.getHours() * 60 + at.getMinutes();
    if (opening >= 0 && closing >= 0) {
      const inside = opening <= closing ? now >= opening && now <= closing : now >= opening || now <= closing;
      if (!inside) {
        return {
          isOpen: false,
          reason: 'OUT_OF_HOURS',
          message: `Vendas online disponiveis entre ${settings.openingTime} e ${settings.closingTime}.`,
        };
      }
    }

    return {
      isOpen: true,
      reason: 'OPEN',
      message: 'Vendas online disponiveis.',
    };
  }

  static async assertVisitDateOrThrow(visitDateRaw?: string | null): Promise<void> {
    if (!visitDateRaw) return;
    const [year, month, day] = String(visitDateRaw).split('-').map((v) => Number(v));
    if (!year || !month || !day) {
      throw new Error('Data de visita invalida. Use o formato YYYY-MM-DD.');
    }
    const visitDate = new Date(year, month - 1, day, 12, 0, 0, 0);
    if (Number.isNaN(visitDate.getTime())) {
      throw new Error('Data de visita invalida.');
    }

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const visitDay = new Date(year, month - 1, day, 0, 0, 0, 0);
    if (visitDay < today) {
      throw new Error('Nao e permitido comprar ingresso para data passada.');
    }

    const status = await EcommerceService.getPublicVisitDateStatus(visitDate);
    if (!status.isOpen) {
      throw new Error(`Data de visita indisponivel: ${status.message}`);
    }
  }

  private static async isSalesWindowOpen(at: Date = new Date()): Promise<boolean> {
    const status = await EcommerceService.getPublicSalesStatusNow(at);
    return status.isOpen;
  }

  private static async assertOperationalWindowOrThrow(): Promise<void> {
    const isOpen = await EcommerceService.isSalesWindowOpen();
    if (!isOpen) {
      throw new Error('Parque fechado no momento. Vendas indisponiveis fora dos dias/horarios configurados.');
    }
  }
}

export const ecommerceService = new EcommerceService();
