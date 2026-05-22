const { PrismaClient } = require('@prisma/client');

async function main() {
  const prefix = String(process.argv[2] || '').trim();
  if (!prefix) {
    console.error('Usage: node runtime/find-order-prefix.js <prefix>');
    process.exit(1);
  }
  const prisma = new PrismaClient();
  const rows = await prisma.order.findMany({
    where: { id: { startsWith: prefix } },
    select: {
      id: true,
      status: true,
      total: true,
      createdAt: true,
      updatedAt: true,
    },
    orderBy: { createdAt: 'desc' },
    take: 20,
  });
  console.log(JSON.stringify(rows, null, 2));
  await prisma.$disconnect();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

