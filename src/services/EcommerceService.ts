import { prisma } from '../lib/prisma';
import { AccessControlEngine } from './access/AccessControlEngine';
import { emailService } from './EmailService';
import Redis from 'ioredis';
import crypto from 'crypto';
import { TicketPricingService } from './TicketPricingService';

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
  }>;
  message: string;
}

export class EcommerceService {
  private redis: Redis;
  private accessControl: AccessControlEngine;
  private rateLimitCache: Map<string, { count: number; resetAt: number }>;

  constructor() {
    this.redis = new Redis({ host: 'localhost', port: 6379 });
    this.accessControl = new AccessControlEngine();
    this.rateLimitCache = new Map();
  }

  async validateApiKey(apiKey: string): Promise<{ valid: boolean; keyData?: any; error?: string }> {
    try {
      const key = await prisma.apiKey.findUnique({
        where: { key: apiKey },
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
    const cached = this.rateLimitCache.get(apiKey);

    if (cached && cached.resetAt > now) {
      if (cached.count >= limit) {
        return { allowed: false, remaining: 0 };
      }

      cached.count++;
      return { allowed: true, remaining: limit - cached.count };
    }

    this.rateLimitCache.set(apiKey, {
      count: 1,
      resetAt: now + windowMs,
    });

    return { allowed: true, remaining: limit - 1 };
  }

  async createPublicOrder(request: PurchaseRequest): Promise<PurchaseResponse> {
    console.log('[Ecommerce] Recebendo pedido externo:', request);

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

      if (ticket.stock < item.quantity) {
        throw new Error(`Estoque insuficiente para ${ticket.name}`);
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
        status: 'PAID',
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

    await prisma.transaction.create({
      data: {
        orderId: order.id,
        paymentMethod: request.paymentMethod,
        amount: total,
        status: 'approved',
        fiscalData: {
          customerName: request.customerName,
          customerEmail: request.customerEmail,
          customerPhone: request.customerPhone,
          customerDocument: request.customerDocument,
          transactionId: request.transactionId,
          source: 'external_api',
          metadata: request.metadata,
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
    }> = [];

    for (const item of order.OrderItem) {
      if (!item.Ticket) {
        throw new Error(`Ticket nao encontrado para o item ${item.id}`);
      }

      const totalTickets = item.quantity * item.Ticket.ticketsPerUnit;

      for (let i = 0; i < totalTickets; i++) {
        const qrCode = `AQUA-${order.id}-${item.id}-${i}-${Date.now()}`;

        const ticketInstance = await prisma.ticketInstance.create({
          data: {
            orderItemId: item.id,
            qrCode,
            status: 'VALID',
            maxUses: 1,
            usedCount: 0,
          },
        });

        generatedTickets.push({
          id: ticketInstance.id,
          qrCode: ticketInstance.qrCode!,
          ticketType: item.Ticket.name,
          status: ticketInstance.status,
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
            maxUses: 1,
            currentUses: 0,
            createdAt: new Date().toISOString(),
            source: 'external_api',
          }),
          'EX',
          60 * 60 * 24 * 30
        );
      }

      await prisma.ticket.update({
        where: { id: item.Ticket.id },
        data: { stock: { decrement: item.quantity } },
      });
    }

    console.log(`[Ecommerce] Pedido externo criado: ${order.id} - ${generatedTickets.length} ingressos`);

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

    return {
      success: true,
      orderId: order.id,
      total,
      tickets: generatedTickets,
      message: `Pedido criado com sucesso! ${generatedTickets.length} ingresso(s) gerado(s).`,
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

  static async listAvailableTickets() {
    const now = new Date();
    const tickets = await prisma.ticket.findMany({
      where: {
        stock: { gt: 0 },
        isActive: true,
        allowSite: true,
        OR: [{ saleStartAt: null }, { saleStartAt: { lte: now } }],
        AND: [{ OR: [{ saleEndAt: null }, { saleEndAt: { gte: now } }] }],
      },
      include: { TicketBatch: true },
      orderBy: { name: 'asc' },
    });

    return tickets.map((ticket) => {
      const pricing = TicketPricingService.resolvePrice(ticket, 'SITE', now);
      return {
        ...ticket,
        price: pricing.unitPrice,
        basePrice: ticket.price,
        activeBatchId: pricing.batchId,
        activeBatchName: pricing.batchName,
      };
    });
  }

  static async getTicketDetails(id: string) {
    const now = new Date();
    const ticket = await prisma.ticket.findUnique({
      where: { id },
      include: { TicketBatch: true },
    });
    if (!ticket) return null;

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
    });
  }
}

export const ecommerceService = new EcommerceService();
