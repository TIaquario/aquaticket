const { PrismaClient } = require('@prisma/client');

async function main() {
  const orderId = process.argv[2];
  if (!orderId) {
    console.error('Usage: node runtime/fix-customer-order-status.js <orderId>');
    process.exit(1);
  }
  const prisma = new PrismaClient();
  await prisma.customerOrder.updateMany({
    where: { orderId },
    data: { paymentStatus: 'APPROVED' },
  });
  const row = await prisma.customerOrder.findFirst({
    where: { orderId },
    select: { orderId: true, paymentStatus: true, updatedAt: true },
  });
  console.log(JSON.stringify(row, null, 2));
  await prisma.$disconnect();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

