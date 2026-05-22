const fs = require('fs');
const path = require('path');
const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

function parseArgs() {
  const args = process.argv.slice(2);
  return {
    fix: args.includes('--fix'),
  };
}

function writeLog(payload) {
  try {
    const dir = path.resolve(process.cwd(), 'runtime');
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, 'consistency-monitor.log');
    fs.appendFileSync(file, `${new Date().toISOString()} ${JSON.stringify(payload)}\n`, 'utf8');
  } catch {
    // noop
  }
}

async function findMismatches() {
  return prisma.$queryRawUnsafe(`
    SELECT
      co.id AS customer_order_id,
      co."orderId" AS order_id,
      co."paymentStatus" AS customer_payment_status,
      o.status AS order_status,
      tx.status AS transaction_status,
      tx."paymentMethod" AS payment_method
    FROM "CustomerOrder" co
    INNER JOIN "Order" o ON o.id = co."orderId"
    LEFT JOIN LATERAL (
      SELECT t.status, t."paymentMethod"
      FROM "Transaction" t
      WHERE t."orderId" = o.id
      ORDER BY t."createdAt" DESC
      LIMIT 1
    ) tx ON TRUE
    WHERE o.status = 'PAID'
      AND (co."paymentStatus" IS NULL OR co."paymentStatus" <> 'APPROVED')
    ORDER BY co."createdAt" DESC
  `);
}

async function fixMismatches(rows) {
  const uniqueOrderIds = Array.from(new Set(rows.map((r) => String(r.order_id))));
  if (uniqueOrderIds.length === 0) return 0;
  const result = await prisma.customerOrder.updateMany({
    where: {
      orderId: { in: uniqueOrderIds },
    },
    data: {
      paymentStatus: 'APPROVED',
    },
  });
  return result.count;
}

async function main() {
  const { fix } = parseArgs();
  const startedAt = Date.now();

  const rows = await findMismatches();
  const mismatchCount = rows.length;
  const uniqueOrderIds = Array.from(new Set(rows.map((r) => String(r.order_id))));

  let updated = 0;
  if (fix && mismatchCount > 0) {
    updated = await fixMismatches(rows);
  }

  const payload = {
    tag: 'CONSISTENCY_MONITOR',
    mode: fix ? 'fix' : 'check',
    mismatchCount,
    uniqueOrders: uniqueOrderIds.length,
    updatedCustomerOrders: updated,
    sampleOrderIds: uniqueOrderIds.slice(0, 20),
    durationMs: Date.now() - startedAt,
  };

  writeLog(payload);
  console.log(JSON.stringify(payload, null, 2));

  // Sem --fix: retorna erro operacional se houver inconsistência.
  if (!fix && mismatchCount > 0) {
    process.exitCode = 2;
  }
}

main()
  .catch((error) => {
    const payload = {
      tag: 'CONSISTENCY_MONITOR_ERROR',
      message: error instanceof Error ? error.message : 'Unknown error',
    };
    writeLog(payload);
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

