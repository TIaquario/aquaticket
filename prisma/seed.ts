const { prisma } = require('../src/lib/prisma');

const categoriesToSeed = [
  { id: 'cat-inteira', name: 'Inteira', description: 'Ingressos de tarifa integral', isActive: true },
  { id: 'cat-meia', name: 'Meia', description: 'Ingressos com beneficio de meia-entrada', isActive: true },
  { id: 'cat-regional', name: 'Regional', description: 'Tarifas para publico local', isActive: true },
  { id: 'cat-combo', name: 'Combo', description: 'Combos com multiplas entradas', isActive: true },
];

const ticketsToSeed = [
  { name: 'Inteira', category: 'Inteira', price: 60.0, stock: 1000, ticketsPerUnit: 1 },
  { name: 'Meia', category: 'Meia', price: 30.0, stock: 1000, ticketsPerUnit: 1 },
  { name: 'Morador de Ubatuba', category: 'Regional', price: 25.0, stock: 500, ticketsPerUnit: 1 },
  { name: 'Combo Familia (4)', category: 'Combo', price: 180.0, stock: 200, ticketsPerUnit: 4 },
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
      // password: '123456'
      passwordHash: '$2b$10$y.CV1.IgA4G029pA5Kz7AeVb7.0sJz/bpGGETi6A6/aV9zDb.APa6',
    }
  });
  console.log(`Test user ${user.name} is up-to-date.`);

  for (const category of categoriesToSeed) {
    await prisma.ticketCategory.upsert({
      where: { name: category.name },
      update: {
        description: category.description,
        isActive: category.isActive,
      },
      create: category,
    });
  }

  for (const ticket of ticketsToSeed) {
    await prisma.ticket.upsert({
      where: { name: ticket.name },
      update: {
        category: ticket.category,
        price: ticket.price,
        stock: ticket.stock,
        ticketsPerUnit: ticket.ticketsPerUnit,
      },
      create: ticket,
    });
  }

  console.log('Seeding finished. Categories, tickets and test user are up-to-date.');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
