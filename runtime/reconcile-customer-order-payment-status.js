const { PrismaClient } = require('@prisma/client');

async function main() {
  const prisma = new PrismaClient();
  try {
    const rows = await prisma.$queryRawUnsafe(`
      SELECT
        co.id AS customer_order_id,
        co."orderId" AS order_id,
        co."paymentStatus" AS customer_payment_status,
        o.status AS order_status
      FROM "CustomerOrder" co
      INNER JOIN "Order" o ON o.id = co."orderId"
      WHERE o.status = 'PAID'
        AND (co."paymentStatus" IS NULL OR co."paymentStatus" <> 'APPROVED')
      ORDER BY co."createdAt" DESC
    `);

    const affectedOrderIds = Array.from(new Set(rows.map((r) => String(r.order_id))));
    let updated = 0;
    if (affectedOrderIds.length > 0) {
      const result = await prisma.customerOrder.updateMany({
        where: {
          orderId: { in: affectedOrderIds },
        },
        data: {
          paymentStatus: 'APPROVED',
        },
      });
      updated = result.count;
    }

    const report = {
      scannedMismatchRows: rows.length,
      uniqueOrdersFixed: affectedOrderIds.length,
      customerOrdersUpdated: updated,
      fixedOrderIds: affectedOrderIds,
      generatedAt: new Date().toISOString(),
    };

    console.log(JSON.stringify(report, null, 2));
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

