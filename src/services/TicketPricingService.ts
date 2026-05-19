export type SalesChannelType = 'PDV' | 'SITE';

type TicketBatchLite = {
  id: string;
  name: string;
  isActive: boolean;
  price: number;
  salesChannel: 'PDV' | 'SITE' | 'BOTH';
  startsAt: Date;
  endsAt: Date | null;
  priority: number;
};

type TicketWithBatches = {
  id: string;
  name: string;
  price: number;
  isActive: boolean;
  allowPdv: boolean;
  allowSite: boolean;
  saleStartAt: Date | null;
  saleEndAt: Date | null;
  TicketBatch?: TicketBatchLite[];
};

export interface ResolvedTicketPrice {
  unitPrice: number;
  batchId: string | null;
  batchName: string | null;
}

export class TicketPricingService {
  static resolvePrice(ticket: TicketWithBatches, channel: SalesChannelType, at: Date = new Date()): ResolvedTicketPrice {
    if (!ticket.isActive) {
      throw new Error(`Ingresso ${ticket.name} inativo`);
    }

    if (channel === 'PDV' && !ticket.allowPdv) {
      throw new Error(`Ingresso ${ticket.name} nao disponivel para PDV`);
    }

    if (channel === 'SITE' && !ticket.allowSite) {
      throw new Error(`Ingresso ${ticket.name} nao disponivel para site`);
    }

    if (ticket.saleStartAt && at < ticket.saleStartAt) {
      throw new Error(`Venda ainda nao iniciada para ${ticket.name}`);
    }

    if (ticket.saleEndAt && at > ticket.saleEndAt) {
      throw new Error(`Venda encerrada para ${ticket.name}`);
    }

    const batches = (ticket.TicketBatch || [])
      .filter((batch) => batch.isActive)
      .filter((batch) => batch.salesChannel === 'BOTH' || batch.salesChannel === channel)
      .filter((batch) => at >= batch.startsAt)
      .filter((batch) => !batch.endsAt || at <= batch.endsAt)
      .sort((a, b) => {
        if (a.priority !== b.priority) return a.priority - b.priority;
        return a.startsAt.getTime() - b.startsAt.getTime();
      });

    if (batches.length > 0) {
      const activeBatch = batches[0];
      return {
        unitPrice: activeBatch.price,
        batchId: activeBatch.id,
        batchName: activeBatch.name,
      };
    }

    return {
      unitPrice: ticket.price,
      batchId: null,
      batchName: null,
    };
  }
}
