import { prisma } from '../lib/prisma';
import { AccessControlEngine } from './access/AccessControlEngine';
import { emailService } from './EmailService';
import { mercadoPagoService } from './MercadoPagoService';
import Redis from 'ioredis';
import crypto from 'crypto';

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
        return { valid: false, error: 'API Key inválida' };
      }

      if (!key.isActive) {
        return { valid: false, error: 'API Key desativada' };
      }

      // Atualizar último uso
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
    const windowMs = 60 * 1000; // 1 minuto
    const cached = this.rateLimitCache.get(apiKey);

    if (cached && cached.resetAt > now) {
      if (cached.count >= limit) {
        return { allowed: false, remaining: 0 };
      }

      cached.count++;
      return { allowed: true, remaining: limit - cached.count };
    }

    // Nova janela de tempo
    this.rateLimitCache.set(apiKey, {
      count: 1,
      resetAt: now + windowMs,
    });

    return { allowed: true, remaining: limit - 1 };
  }

  async createPublicOrder(request: PurchaseRequest): Promise<PurchaseResponse> {
    console.log('[Ecommerce] Recebendo pedido externo:', request);

    // 1. Validar API Key
    const keyValidation = await this.validateApiKey(request.apiKey);
    if (!keyValidation.valid) {
      throw new Error(keyValidation.error || 'API Key inválida');
    }

    // 2. Verificar rate limit
    const rateLimit = await this.checkRateLimit(request.apiKey, keyValidation.keyData.rateLimit);
    if (!rateLimit.allowed) {
      throw new Error('Rate limit excedido. Tente novamente em 1 minuto.');
    }

    // 3. Validar items
    if (!request.items || request.items.length === 0) {
      throw new Error('Nenhum item no pedido');
    }

    // 4. Validar estoque e calcular total
    let total = 0;
    const ticketsData = [];

    for (const item of request.items) {
      const ticket = await prisma.ticket.findUnique({
        where: { id: item.ticketId },
      });

      if (!ticket) {
        throw new Error(`Ingresso ${item.ticketId} não encontrado`);
      }

      if (ticket.stock < item.quantity) {
        throw new Error(`Estoque insuficiente para ${ticket.name}`);
      }

      total += ticket.price * item.quantity;
      ticketsData.push({ ticket, quantity: item.quantity });
    }

    // 5. Criar usuário temporário para venda externa (se não existir)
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

    // 6. Criar pedido
    const order = await prisma.order.create({
      data: {
        userId: externalUser.id,
        total,
        status: 'PAID',
        OrderItem: {
          create: ticketsData.map(({ ticket, quantity }) => ({
            ticketId: ticket.id,
            quantity,
            price: ticket.price,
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

    // 7. Criar transação de pagamento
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
        },
      },
    });

    // 8. Gerar TicketInstances e QR Codes
    const generatedTickets = [];

    for (const item of order.OrderItem) {
      if (!item.Ticket) {
        throw new Error(`Ticket não encontrado para o item ${item.id}`);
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

        // 9. Injetar no Redis para acesso na portaria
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
          60 * 60 * 24 * 30 // 30 dias
        );
      }

      // 10. Atualizar estoque
      await prisma.ticket.update({
        where: { id: item.Ticket.id },
        data: { stock: { decrement: item.quantity } },
      });
    }

    console.log(`[Ecommerce] Pedido externo criado: ${order.id} - ${generatedTickets.length} ingressos`);

    // 11. Enviar email com ingressos
    try {
      await emailService.sendTicketEmail({
        to: request.customerEmail,
        customerName: request.customerName,
        orderId: order.id,
        tickets: generatedTickets.map(t => ({
          qrCode: t.qrCode,
          ticketType: t.ticketType,
          ticketId: t.id,
        })),
        total,
        paymentMethod: request.paymentMethod,
      });
    } catch (error) {
      console.error('[Ecommerce] Erro ao enviar email:', error);
      // Não falha a compra se email não enviar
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
        rateLimit: 100, // 100 requisições por minuto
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
}

export const ecommerceService = new EcommerceService();
