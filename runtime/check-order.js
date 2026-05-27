const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

async function main() {
  const id = process.argv[2];
  if (!id) {
    throw new Error('Uso: node runtime/check-order.js <orderId>');
  }
  const order = await prisma.order.findUnique({
    where: { id },
    include: {
      OrderItem: true,
      Transaction: true,
      CustomerOrder: true,
      MovimentacaoFiscal: true,
    },
  });
  console.log(JSON.stringify(order, null, 2));
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
