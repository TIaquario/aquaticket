const { PrismaClient } = require('@prisma/client');
(async () => {
  const p = new PrismaClient();
  const id = process.argv[2];
  const o = await p.order.findUnique({ where: { id }, select: { id: true, status: true, canceledAt: true, updatedAt: true } });
  console.log(JSON.stringify(o));
  await p.$disconnect();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
