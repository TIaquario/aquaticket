const { PrismaClient } = require('@prisma/client');

async function main() {
  const orderId = process.argv[2];
  if (!orderId) {
    console.error('Usage: node runtime/debug-order.js <orderId>');
    process.exit(1);
  }
  const prisma = new PrismaClient();
  const order = await prisma.order.findUnique({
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
  const customerOrder = await prisma.customerOrder.findFirst({
    where: { orderId },
    include: { Customer: true, Order: true },
  });
  console.log(
    JSON.stringify(
      {
        order,
        customerOrder,
      },
      null,
      2
    )
  );
  await prisma.$disconnect();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
