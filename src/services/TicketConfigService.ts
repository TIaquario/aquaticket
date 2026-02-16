import { prisma } from '../lib/prisma';
import { Ticket } from '@prisma/client';

export interface CreateTicketDTO {
  name: string;
  description?: string;
  price: number;
  stock: number;
  ticketsPerUnit?: number;
}

export interface UpdateTicketDTO {
  name?: string;
  description?: string;
  price?: number;
  stock?: number;
  ticketsPerUnit?: number;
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
    const existingTicket = await prisma.ticket.findUnique({
      where: { name: data.name },
    });

    if (existingTicket) {
      throw new Error(`Já existe um ingresso com o nome "${data.name}"`);
    }

    if (data.price < 0) {
      throw new Error('O preço não pode ser negativo');
    }

    if (data.stock < 0) {
      throw new Error('O estoque não pode ser negativo');
    }

    if (data.ticketsPerUnit && data.ticketsPerUnit < 1) {
      throw new Error('Quantidade de ingressos por unidade deve ser no mínimo 1');
    }

    return prisma.ticket.create({
      data: {
        name: data.name,
        description: data.description,
        price: data.price,
        stock: data.stock,
        ticketsPerUnit: data.ticketsPerUnit || 1,
      },
    });
  }

  async updateTicket(id: string, data: UpdateTicketDTO): Promise<Ticket> {
    const ticket = await prisma.ticket.findUnique({ where: { id } });

    if (!ticket) {
      throw new Error('Ingresso não encontrado');
    }

    if (data.name && data.name !== ticket.name) {
      const existingTicket = await prisma.ticket.findUnique({
        where: { name: data.name },
      });

      if (existingTicket) {
        throw new Error(`Já existe um ingresso com o nome "${data.name}"`);
      }
    }

    if (data.price !== undefined && data.price < 0) {
      throw new Error('O preço não pode ser negativo');
    }

    if (data.stock !== undefined && data.stock < 0) {
      throw new Error('O estoque não pode ser negativo');
    }

    if (data.ticketsPerUnit !== undefined && data.ticketsPerUnit < 1) {
      throw new Error('Quantidade de ingressos por unidade deve ser no mínimo 1');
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
      throw new Error('Ingresso não encontrado');
    }

    if (ticket.OrderItem.length > 0) {
      throw new Error('Não é possível excluir um ingresso que já possui vendas associadas');
    }

    await prisma.ticket.delete({ where: { id } });
  }

  async adjustStock(id: string, quantity: number): Promise<Ticket> {
    const ticket = await prisma.ticket.findUnique({ where: { id } });

    if (!ticket) {
      throw new Error('Ingresso não encontrado');
    }

    const newStock = ticket.stock + quantity;

    if (newStock < 0) {
      throw new Error('Estoque resultante não pode ser negativo');
    }

    return prisma.ticket.update({
      where: { id },
      data: { stock: newStock },
    });
  }

  async duplicateTicket(id: string, newName: string): Promise<Ticket> {
    const ticket = await prisma.ticket.findUnique({ where: { id } });

    if (!ticket) {
      throw new Error('Ingresso não encontrado');
    }

    return this.createTicket({
      name: newName,
      description: ticket.description || undefined,
      price: ticket.price,
      stock: ticket.stock,
      ticketsPerUnit: ticket.ticketsPerUnit,
    });
  }
}

export const ticketConfigService = new TicketConfigService();
