import { prisma } from '../lib/prisma';
import { SalesChannel, Ticket, TicketBatch } from '@prisma/client';

export interface CreateTicketDTO {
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
  saleStartAt?: string | Date;
  saleEndAt?: string | Date;
  sessionDate?: string | Date;
  ticketsPerUnit?: number;
}

export interface UpdateTicketDTO {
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
  saleStartAt?: string | Date | null;
  saleEndAt?: string | Date | null;
  sessionDate?: string | Date | null;
  ticketsPerUnit?: number;
}

export interface CreateTicketBatchDTO {
  name: string;
  salesChannel?: SalesChannel;
  price: number;
  startsAt: string | Date;
  endsAt?: string | Date | null;
  priority?: number;
  isActive?: boolean;
}

export interface UpdateTicketBatchDTO {
  name?: string;
  salesChannel?: SalesChannel;
  price?: number;
  startsAt?: string | Date;
  endsAt?: string | Date | null;
  priority?: number;
  isActive?: boolean;
}

function parseOptionalDate(value?: string | Date | null): Date | null | undefined {
  if (value === undefined) return undefined;
  if (value === null || value === '') return null;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed;
}

export class TicketConfigService {
  async getAllTickets(): Promise<Ticket[]> {
    return prisma.ticket.findMany({
      orderBy: { name: 'asc' },
    });
  }

  async getTicketById(id: string): Promise<Ticket | null> {
    return prisma.ticket.findUnique({
      where: { id },
    });
  }

  async createTicket(data: CreateTicketDTO): Promise<Ticket> {
    const name = data.name.trim();
    const code = data.code?.trim() || undefined;
    const category = data.category?.trim() || undefined;
    const imageUrl = data.imageUrl?.trim() || undefined;
    const imageFit = data.imageFit === 'COVER' ? 'COVER' : 'CONTAIN';

    const existingTicket = await prisma.ticket.findUnique({
      where: { name },
    });

    if (existingTicket) {
      throw new Error(`Ja existe um ingresso com o nome "${name}"`);
    }

    if (code) {
      const existingCode = await prisma.ticket.findUnique({
        where: { code },
      });
      if (existingCode) {
        throw new Error(`Ja existe um ingresso com o codigo "${code}"`);
      }
    }

    if (!category) {
      throw new Error('Categoria do ingresso é obrigatória no cadastro.');
    }

    const categoryRecord = await prisma.ticketCategory.findFirst({
      where: {
        name: {
          equals: category,
          mode: 'insensitive',
        },
      },
    });
    if (!categoryRecord) {
      throw new Error('Categoria informada não está cadastrada.');
    }
    if (!categoryRecord.isActive) {
      throw new Error('Categoria informada está inativa. Ative a categoria para usar no ingresso.');
    }

    if (data.price < 0) {
      throw new Error('O preco nao pode ser negativo');
    }

    if ((data.serviceFee ?? 0) < 0) {
      throw new Error('A taxa de servico nao pode ser negativa');
    }

    if ((data.taxRate ?? 0) < 0 || (data.taxRate ?? 0) > 100) {
      throw new Error('A aliquota deve estar entre 0 e 100');
    }

    if (data.stock < 0) {
      throw new Error('O estoque nao pode ser negativo');
    }

    if ((data.minPerOrder ?? 1) < 1) {
      throw new Error('Quantidade minima por pedido deve ser no minimo 1');
    }

    if ((data.maxPerOrder ?? 10) < 1) {
      throw new Error('Quantidade maxima por pedido deve ser no minimo 1');
    }

    if ((data.minPerOrder ?? 1) > (data.maxPerOrder ?? 10)) {
      throw new Error('Quantidade minima por pedido nao pode ser maior que a maxima');
    }

    if ((data.allowPdv ?? true) === false && (data.allowSite ?? true) === false) {
      throw new Error('O ingresso precisa estar habilitado para ao menos um canal de venda');
    }

    if (data.ticketsPerUnit !== undefined && data.ticketsPerUnit < 1) {
      throw new Error('Quantidade de ingressos por unidade deve ser no minimo 1');
    }

    const saleStartAt = parseOptionalDate(data.saleStartAt);
    const saleEndAt = parseOptionalDate(data.saleEndAt);
    const sessionDate = parseOptionalDate(data.sessionDate);

    if (data.saleStartAt !== undefined && saleStartAt === null) {
      throw new Error('Data de inicio de venda invalida');
    }

    if (data.saleEndAt !== undefined && saleEndAt === null) {
      throw new Error('Data de fim de venda invalida');
    }

    if (data.sessionDate !== undefined && sessionDate === null) {
      throw new Error('Data da sessao invalida');
    }

    if (saleStartAt && saleEndAt && saleEndAt < saleStartAt) {
      throw new Error('Data de fim de venda nao pode ser anterior ao inicio');
    }

    return prisma.ticket.create({
      data: {
        name,
        code,
        category,
        imageUrl,
        imageFit,
        description: data.description,
        price: data.price,
        serviceFee: data.serviceFee ?? 0,
        taxRate: data.taxRate ?? 0,
        stock: data.stock,
        minPerOrder: data.minPerOrder ?? 1,
        maxPerOrder: data.maxPerOrder ?? 10,
        isActive: data.isActive ?? true,
        allowCourtesy: data.allowCourtesy ?? false,
        allowPdv: data.allowPdv ?? true,
        allowSite: data.allowSite ?? true,
        saleStartAt: saleStartAt ?? undefined,
        saleEndAt: saleEndAt ?? undefined,
        sessionDate: sessionDate ?? undefined,
        ticketsPerUnit: data.ticketsPerUnit ?? 1,
      },
    });
  }

  async updateTicket(id: string, data: UpdateTicketDTO): Promise<Ticket> {
    const ticket = await prisma.ticket.findUnique({ where: { id } });

    if (!ticket) {
      throw new Error('Ingresso nao encontrado');
    }

    if (data.name && data.name.trim() !== ticket.name) {
      const existingTicket = await prisma.ticket.findUnique({
        where: { name: data.name.trim() },
      });

      if (existingTicket) {
        throw new Error(`Ja existe um ingresso com o nome "${data.name.trim()}"`);
      }
    }

    if (data.code !== undefined) {
      const normalizedCode = data.code?.trim() || null;
      if (normalizedCode && normalizedCode !== ticket.code) {
        const existingCode = await prisma.ticket.findUnique({
          where: { code: normalizedCode },
        });
        if (existingCode) {
          throw new Error(`Ja existe um ingresso com o codigo "${normalizedCode}"`);
        }
      }
      data.code = normalizedCode;
    }

    if (data.name !== undefined) {
      data.name = data.name.trim();
    }

    if (data.category !== undefined) {
      data.category = data.category?.trim() || null;
    }

    if (data.imageUrl !== undefined) {
      data.imageUrl = data.imageUrl?.trim() || null;
    }

    if (data.imageFit !== undefined) {
      if (data.imageFit === null) {
        data.imageFit = 'CONTAIN';
      } else {
        data.imageFit = data.imageFit === 'COVER' ? 'COVER' : 'CONTAIN';
      }
    }

    if (data.price !== undefined && data.price < 0) {
      throw new Error('O preco nao pode ser negativo');
    }

    if (data.serviceFee !== undefined && data.serviceFee < 0) {
      throw new Error('A taxa de servico nao pode ser negativa');
    }

    if (data.taxRate !== undefined && (data.taxRate < 0 || data.taxRate > 100)) {
      throw new Error('A aliquota deve estar entre 0 e 100');
    }

    if (data.stock !== undefined && data.stock < 0) {
      throw new Error('O estoque nao pode ser negativo');
    }

    if (data.minPerOrder !== undefined && data.minPerOrder < 1) {
      throw new Error('Quantidade minima por pedido deve ser no minimo 1');
    }

    if (data.maxPerOrder !== undefined && data.maxPerOrder < 1) {
      throw new Error('Quantidade maxima por pedido deve ser no minimo 1');
    }

    const nextMin = data.minPerOrder ?? ticket.minPerOrder;
    const nextMax = data.maxPerOrder ?? ticket.maxPerOrder;
    if (nextMin > nextMax) {
      throw new Error('Quantidade minima por pedido nao pode ser maior que a maxima');
    }

    const nextAllowPdv = data.allowPdv ?? ticket.allowPdv;
    const nextAllowSite = data.allowSite ?? ticket.allowSite;
    if (!nextAllowPdv && !nextAllowSite) {
      throw new Error('O ingresso precisa estar habilitado para ao menos um canal de venda');
    }

    if (data.ticketsPerUnit !== undefined && data.ticketsPerUnit < 1) {
      throw new Error('Quantidade de ingressos por unidade deve ser no minimo 1');
    }

    if (data.saleStartAt !== undefined) {
      const saleStartAt = parseOptionalDate(data.saleStartAt);
      if (data.saleStartAt && saleStartAt === null) {
        throw new Error('Data de inicio de venda invalida');
      }
      data.saleStartAt = saleStartAt;
    }

    if (data.saleEndAt !== undefined) {
      const saleEndAt = parseOptionalDate(data.saleEndAt);
      if (data.saleEndAt && saleEndAt === null) {
        throw new Error('Data de fim de venda invalida');
      }
      data.saleEndAt = saleEndAt;
    }

    if (data.sessionDate !== undefined) {
      const sessionDate = parseOptionalDate(data.sessionDate);
      if (data.sessionDate && sessionDate === null) {
        throw new Error('Data da sessao invalida');
      }
      data.sessionDate = sessionDate;
    }

    const nextSaleStart = (data.saleStartAt ?? ticket.saleStartAt) as Date | null;
    const nextSaleEnd = (data.saleEndAt ?? ticket.saleEndAt) as Date | null;
    if (nextSaleStart && nextSaleEnd && nextSaleEnd < nextSaleStart) {
      throw new Error('Data de fim de venda nao pode ser anterior ao inicio');
    }

    return prisma.ticket.update({
      where: { id },
      data,
    });
  }

  async deleteTicket(id: string): Promise<void> {
    const ticket = await prisma.ticket.findUnique({
      where: { id },
      include: { OrderItem: true },
    });

    if (!ticket) {
      throw new Error('Ingresso nao encontrado');
    }

    if (ticket.OrderItem.length > 0) {
      throw new Error('Nao e possivel excluir um ingresso que ja possui vendas associadas');
    }

    await prisma.ticket.delete({ where: { id } });
  }

  async adjustStock(id: string, quantity: number): Promise<Ticket> {
    const ticket = await prisma.ticket.findUnique({ where: { id } });

    if (!ticket) {
      throw new Error('Ingresso nao encontrado');
    }

    const newStock = ticket.stock + quantity;

    if (newStock < 0) {
      throw new Error('Estoque resultante nao pode ser negativo');
    }

    return prisma.ticket.update({
      where: { id },
      data: { stock: newStock },
    });
  }

  async duplicateTicket(id: string, newName: string): Promise<Ticket> {
    const ticket = await prisma.ticket.findUnique({ where: { id } });

    if (!ticket) {
      throw new Error('Ingresso nao encontrado');
    }

    return this.createTicket({
      name: newName,
      category: ticket.category || undefined,
      imageUrl: ticket.imageUrl || undefined,
      imageFit: (ticket.imageFit as 'CONTAIN' | 'COVER' | null) || 'CONTAIN',
      description: ticket.description || undefined,
      price: ticket.price,
      serviceFee: ticket.serviceFee,
      taxRate: ticket.taxRate,
      stock: ticket.stock,
      minPerOrder: ticket.minPerOrder,
      maxPerOrder: ticket.maxPerOrder,
      isActive: ticket.isActive,
      allowCourtesy: ticket.allowCourtesy,
      allowPdv: ticket.allowPdv,
      allowSite: ticket.allowSite,
      saleStartAt: ticket.saleStartAt || undefined,
      saleEndAt: ticket.saleEndAt || undefined,
      sessionDate: ticket.sessionDate || undefined,
      ticketsPerUnit: ticket.ticketsPerUnit,
    });
  }

  async getBatchesByTicketId(ticketId: string): Promise<TicketBatch[]> {
    await this.ensureTicketExists(ticketId);
    return prisma.ticketBatch.findMany({
      where: { ticketId },
      orderBy: [{ priority: 'asc' }, { startsAt: 'asc' }],
    });
  }

  async createBatch(ticketId: string, data: CreateTicketBatchDTO): Promise<TicketBatch> {
    await this.ensureTicketExists(ticketId);

    const name = data.name.trim();
    if (!name) {
      throw new Error('Nome do lote e obrigatorio');
    }

    if (data.price < 0) {
      throw new Error('Preco do lote nao pode ser negativo');
    }

    const startsAt = new Date(data.startsAt);
    if (Number.isNaN(startsAt.getTime())) {
      throw new Error('Data de inicio do lote invalida');
    }

    const endsAt = parseOptionalDate(data.endsAt);
    if (data.endsAt !== undefined && data.endsAt !== null && endsAt === null) {
      throw new Error('Data de fim do lote invalida');
    }

    if (endsAt && endsAt < startsAt) {
      throw new Error('Fim do lote nao pode ser anterior ao inicio');
    }

    await this.validateBatchOverlap(ticketId, {
      startsAt,
      endsAt: endsAt || null,
      salesChannel: data.salesChannel || 'BOTH',
    });

    return prisma.ticketBatch.create({
      data: {
        ticketId,
        name,
        salesChannel: data.salesChannel || 'BOTH',
        price: data.price,
        startsAt,
        endsAt: endsAt || null,
        priority: data.priority ?? 1,
        isActive: data.isActive ?? true,
      },
    });
  }

  async updateBatch(ticketId: string, batchId: string, data: UpdateTicketBatchDTO): Promise<TicketBatch> {
    await this.ensureTicketExists(ticketId);
    const current = await prisma.ticketBatch.findFirst({
      where: { id: batchId, ticketId },
    });

    if (!current) {
      throw new Error('Lote nao encontrado');
    }

    const nextName = data.name !== undefined ? data.name.trim() : current.name;
    if (!nextName) {
      throw new Error('Nome do lote e obrigatorio');
    }

    const nextPrice = data.price ?? current.price;
    if (nextPrice < 0) {
      throw new Error('Preco do lote nao pode ser negativo');
    }

    const nextStartsAt = data.startsAt ? new Date(data.startsAt) : current.startsAt;
    if (Number.isNaN(nextStartsAt.getTime())) {
      throw new Error('Data de inicio do lote invalida');
    }

    const parsedEnd = data.endsAt !== undefined ? parseOptionalDate(data.endsAt) : current.endsAt;
    if (data.endsAt !== undefined && data.endsAt !== null && parsedEnd === null) {
      throw new Error('Data de fim do lote invalida');
    }

    const nextEndsAt = parsedEnd || null;
    if (nextEndsAt && nextEndsAt < nextStartsAt) {
      throw new Error('Fim do lote nao pode ser anterior ao inicio');
    }

    const nextChannel = data.salesChannel || current.salesChannel;
    const nextIsActive = data.isActive ?? current.isActive;

    if (nextIsActive) {
      await this.validateBatchOverlap(
        ticketId,
        {
          startsAt: nextStartsAt,
          endsAt: nextEndsAt,
          salesChannel: nextChannel,
        },
        batchId
      );
    }

    return prisma.ticketBatch.update({
      where: { id: batchId },
      data: {
        name: nextName,
        salesChannel: nextChannel,
        price: nextPrice,
        startsAt: nextStartsAt,
        endsAt: nextEndsAt,
        priority: data.priority ?? current.priority,
        isActive: nextIsActive,
      },
    });
  }

  async deleteBatch(ticketId: string, batchId: string): Promise<void> {
    const batch = await prisma.ticketBatch.findFirst({
      where: { id: batchId, ticketId },
    });

    if (!batch) {
      throw new Error('Lote nao encontrado');
    }

    await prisma.ticketBatch.delete({ where: { id: batchId } });
  }

  private async ensureTicketExists(ticketId: string): Promise<void> {
    const ticket = await prisma.ticket.findUnique({ where: { id: ticketId } });
    if (!ticket) {
      throw new Error('Ingresso nao encontrado');
    }
  }

  private async validateBatchOverlap(
    ticketId: string,
    input: { startsAt: Date; endsAt: Date | null; salesChannel: SalesChannel },
    ignoreBatchId?: string
  ): Promise<void> {
    const channelsToCheck: SalesChannel[] =
      input.salesChannel === 'BOTH' ? ['BOTH', 'PDV', 'SITE'] : [input.salesChannel, 'BOTH'];

    const conflicting = await prisma.ticketBatch.findFirst({
      where: {
        ticketId,
        isActive: true,
        salesChannel: { in: channelsToCheck },
        id: ignoreBatchId ? { not: ignoreBatchId } : undefined,
        startsAt: { lte: input.endsAt || new Date('9999-12-31T23:59:59.999Z') },
        OR: [{ endsAt: null }, { endsAt: { gte: input.startsAt } }],
      },
    });

    if (conflicting) {
      throw new Error(`Conflito de periodo com lote "${conflicting.name}"`);
    }
  }
}

export const ticketConfigService = new TicketConfigService();
