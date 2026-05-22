import { prisma } from '../src/lib/prisma';
import { PaymentService } from '../src/services/payment/PaymentService';
import { PaymentStatus } from '../src/services/payment/PaymentGateway';
import { AccessControlEngine } from '../src/services/access/AccessControlEngine';

const paymentService = new PaymentService();
const accessControl = new AccessControlEngine();

function getRefsFromFiscal(fiscalData: unknown): string[] {
  if (!fiscalData || typeof fiscalData !== 'object' || Array.isArray(fiscalData)) return [];
  const f = fiscalData as Record<string, unknown>;
  const refs = [
    String(f.paymentTransactionId || '').trim(),
    String(f.transactionId || '').trim(),
    String(f.providerTransactionId || '').trim(),
  ].filter(Boolean);
  return Array.from(new Set(refs));
}

async function settleOrder(orderId: string) {
  return prisma.$transaction(async (txDb) => {
    const locked = await txDb.order.findUnique({
      where: { id: orderId },
      include: {
        Transaction: true,
        OrderItem: {
          include: {
            Ticket: true,
            TicketInstance: true,
          },
        },
      },
    });
    if (!locked) return { settled: false, reason: 'ORDER_NOT_FOUND' };

    await txDb.order.update({
      where: { id: locked.id },
      data: { status: 'PAID' },
    });

    await txDb.customerOrder.updateMany({
      where: { orderId: locked.id },
      data: { paymentStatus: PaymentStatus.APPROVED },
    });

    for (const tx of locked.Transaction) {
      if (String(tx.paymentMethod || '').toUpperCase() !== 'PIX') continue;
      const fiscal =
        tx.fiscalData && typeof tx.fiscalData === 'object' && !Array.isArray(tx.fiscalData)
          ? (tx.fiscalData as Record<string, unknown>)
          : {};
      await txDb.transaction.update({
        where: { id: tx.id },
        data: {
          status: 'APPROVED',
          fiscalData: {
            ...fiscal,
            paymentStatus: PaymentStatus.APPROVED,
            approvedAt: new Date().toISOString(),
            reconciledAt: new Date().toISOString(),
            source: 'manual_reconcile_single_order',
          } as any,
        },
      });
    }

    for (const item of locked.OrderItem) {
      if (!item.Ticket) continue;
      const existingCount = (item.TicketInstance || []).filter(
        (inst) => String(inst.status || '').toUpperCase() !== 'INVALID'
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

    return { settled: true, reason: 'APPROVED' };
  });
}

async function main() {
  const orderId = String(process.argv[2] || '').trim();
  if (!orderId) {
    console.error('Usage: npx tsx runtime/reconcile-single-pix-order.ts <orderId>');
    process.exit(1);
  }

  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: {
      Transaction: true,
    },
  });
  if (!order) {
    console.error(`Order not found: ${orderId}`);
    process.exit(1);
  }

  const refs = Array.from(
    new Set(
      order.Transaction.filter((tx) => String(tx.paymentMethod || '').toUpperCase() === 'PIX')
        .flatMap((tx) => getRefsFromFiscal(tx.fiscalData))
        .filter(Boolean)
    )
  );

  const checks: Array<{ ref: string; status: string; message?: string }> = [];
  let approved = false;
  for (const ref of refs) {
    try {
      const result = await paymentService.queryPayment(ref);
      checks.push({ ref, status: String(result.status || ''), message: String(result.message || '') });
      if (String(result.status || '').toUpperCase() === PaymentStatus.APPROVED) {
        approved = true;
      }
    } catch (error) {
      checks.push({
        ref,
        status: 'ERROR',
        message: error instanceof Error ? error.message : 'Unknown error',
      });
    }
  }

  if (!approved) {
    console.log(
      JSON.stringify(
        {
          orderId,
          settled: false,
          reason: 'NOT_APPROVED_BY_PROVIDER',
          refs,
          checks,
        },
        null,
        2
      )
    );
    return;
  }

  const settledResult = await settleOrder(orderId);
  console.log(
    JSON.stringify(
      {
        orderId,
        ...settledResult,
        refs,
        checks,
      },
      null,
      2
    )
  );
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

