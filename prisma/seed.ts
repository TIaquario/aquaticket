import { prisma } from '../src/lib/prisma';

const ticketsToSeed = [
  { name: 'Inteira', price: 60.0, stock: 1000, ticketsPerUnit: 1 },
  { name: 'Meia', price: 30.0, stock: 1000, ticketsPerUnit: 1 },
  { name: 'Morador de Ubatuba', price: 25.0, stock: 500, ticketsPerUnit: 1 },
  { name: 'Combo Família (4)', price: 180.0, stock: 200, ticketsPerUnit: 4 },
];

async function main() {
  console.log('Start seeding...');

  const user = await prisma.user.upsert({
    where: { id: 'clx6g4o2t000008jyd98a2z7z' },
    update: {},
    create: {
      id: 'clx6g4o2t000008jyd98a2z7z',
      email: 'operador@aquaticket.com',
      name: 'Operador de Caixa',
      password: 'senha_criptografada_aqui',
    }
  });
  console.log(`Test user ${user.name} is up-to-date.`);


  for (const ticket of ticketsToSeed) {
    await prisma.ticket.upsert({
      where: { name: ticket.name },
      update: { price: ticket.price, stock: ticket.stock, ticketsPerUnit: ticket.ticketsPerUnit },
      create: ticket,
    });
  }

  console.log('Seeding finished. Tickets and test user are up-to-date.');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
