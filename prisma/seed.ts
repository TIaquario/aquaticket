const { prisma } = require('../src/lib/prisma');

const categoriesToSeed = [
  { id: 'cat-pacotes', name: 'Pacotes Família', description: 'Pacotes promocionais familiares', isActive: true },
  { id: 'cat-inteira', name: 'Inteira', description: 'Ingressos de tarifa integral', isActive: true },
  { id: 'cat-meia', name: 'Meia Entrada', description: 'Ingressos com benefício de meia-entrada', isActive: true },
  { id: 'cat-cortesia', name: 'Cortesia', description: 'Ingressos de gratuidade', isActive: true },
  { id: 'cat-grupo', name: 'Grupo Escolar', description: 'Ingressos para grupos escolares', isActive: true },
];

const ticketsToSeed = [
  { code: '8159', name: 'Pacote Família - 2 Adultos + 1 criança ou idoso', category: 'Pacotes Família', description: 'Pacote familiar com 3 entradas: 2 adultos e 1 criança ou idoso.', price: 150.0, stock: 5000, ticketsPerUnit: 3, allowPdv: true, allowSite: true, allowCourtesy: false },
  { code: '8160', name: 'Pacote Família - 2 Adultos + 2 crianças ou idosos', category: 'Pacotes Família', description: 'Pacote familiar com 4 entradas: 2 adultos e 2 crianças ou idosos.', price: 180.0, stock: 5000, ticketsPerUnit: 4, allowPdv: true, allowSite: true, allowCourtesy: false },
  { code: '8161', name: 'Pacote Família - 2 Adultos + 3 crianças ou idosos', category: 'Pacotes Família', description: 'Pacote familiar com 5 entradas: 2 adultos e 3 crianças ou idosos.', price: 200.0, stock: 5000, ticketsPerUnit: 5, allowPdv: true, allowSite: true, allowCourtesy: false },
  { code: '8162', name: 'Pacote Família - 2 Adultos + 4 crianças ou idosos', category: 'Pacotes Família', description: 'Pacote familiar com 6 entradas: 2 adultos e 4 crianças ou idosos.', price: 220.0, stock: 5000, ticketsPerUnit: 6, allowPdv: true, allowSite: true, allowCourtesy: false },
  { code: '8163', name: 'Inteira - Adulto de 18 a 59 anos', category: 'Inteira', description: 'Ingresso inteiro para visitantes de 18 a 59 anos.', price: 70.0, stock: 5000, ticketsPerUnit: 1, allowPdv: true, allowSite: true, allowCourtesy: false },
  { code: '2', name: 'Meia entrada - Jovem de 4 a 17 anos', category: 'Meia Entrada', description: 'Meia entrada para jovens de 4 a 17 anos, mediante documentação.', price: 35.0, stock: 5000, ticketsPerUnit: 1, allowPdv: true, allowSite: true, allowCourtesy: false },
  { code: '8165', name: 'Meia entrada - Idoso de 60 anos ou mais', category: 'Meia Entrada', description: 'Meia entrada para idosos com 60 anos ou mais, mediante documentação.', price: 35.0, stock: 5000, ticketsPerUnit: 1, allowPdv: true, allowSite: true, allowCourtesy: false },
  { code: '8166', name: 'Meia entrada - Estudante ou professor', category: 'Meia Entrada', description: 'Meia entrada para estudante ou professor com comprovação válida.', price: 35.0, stock: 5000, ticketsPerUnit: 1, allowPdv: true, allowSite: true, allowCourtesy: false },
  { code: '8320', name: 'Cortesia - Aniversariante', category: 'Cortesia', description: 'Cortesia destinada a aniversariantes.', price: 0.0, stock: 5000, ticketsPerUnit: 1, allowPdv: true, allowSite: false, allowCourtesy: true },
  { code: '10', name: 'Cortesia - Geral', category: 'Cortesia', description: 'Cortesia geral para uso operacional autorizado.', price: 0.0, stock: 5000, ticketsPerUnit: 1, allowPdv: true, allowSite: false, allowCourtesy: true },
  { code: '8333', name: 'Cortesia - Criança de 0 a 3 anos', category: 'Cortesia', description: 'Cortesia para crianças de 0 a 3 anos.', price: 0.0, stock: 5000, ticketsPerUnit: 1, allowPdv: true, allowSite: false, allowCourtesy: true },
  { code: '8347', name: 'Grupo R$15 Escola Pública SEM Monitor', category: 'Grupo Escolar', description: 'Ingresso de grupo para escola pública sem monitor acompanhante.', price: 15.0, stock: 5000, ticketsPerUnit: 1, allowPdv: true, allowSite: true, allowCourtesy: false },
  { code: '8348', name: 'Grupo R$20 Escola Pública COM Monitor', category: 'Grupo Escolar', description: 'Ingresso de grupo para escola pública com monitor acompanhante.', price: 20.0, stock: 5000, ticketsPerUnit: 1, allowPdv: true, allowSite: true, allowCourtesy: false },
  { code: '14', name: 'Escola Privada SEM Monitor', category: 'Grupo Escolar', description: 'Ingresso de grupo para escola privada sem monitor acompanhante.', price: 35.0, stock: 5000, ticketsPerUnit: 1, allowPdv: true, allowSite: true, allowCourtesy: false },
  { code: '15', name: 'Escola Privada COM Monitor', category: 'Grupo Escolar', description: 'Ingresso de grupo para escola privada com monitor acompanhante.', price: 4.0, stock: 5000, ticketsPerUnit: 1, allowPdv: true, allowSite: true, allowCourtesy: false },
  { code: '10927', name: 'Inteira - Adulto de 18 a 59 anos (Bilheteria Local)', category: 'Inteira', description: 'Ingresso inteiro local para venda direta na bilheteria.', price: 60.0, stock: 5000, ticketsPerUnit: 1, allowPdv: true, allowSite: false, allowCourtesy: false },
  { code: '10941', name: 'Meia entrada - Jovem de 4 a 17 anos (Bilheteria Local)', category: 'Meia Entrada', description: 'Meia entrada local para jovens de 4 a 17 anos.', price: 30.0, stock: 5000, ticketsPerUnit: 1, allowPdv: true, allowSite: false, allowCourtesy: false },
  { code: '10944', name: 'Meia entrada - Idoso de 60 anos ou mais (Bilheteria Local)', category: 'Meia Entrada', description: 'Meia entrada local para idosos com 60 anos ou mais.', price: 30.0, stock: 5000, ticketsPerUnit: 1, allowPdv: true, allowSite: false, allowCourtesy: false },
  { code: '11174', name: 'Meia entrada - Aniversariante', category: 'Meia Entrada', description: 'Meia entrada promocional para aniversariante, conforme regra vigente.', price: 35.0, stock: 5000, ticketsPerUnit: 1, allowPdv: true, allowSite: true, allowCourtesy: false },
  { code: '11175', name: 'Meia entrada - PCD', category: 'Meia Entrada', description: 'Meia entrada para pessoa com deficiência, mediante comprovação.', price: 35.0, stock: 5000, ticketsPerUnit: 1, allowPdv: true, allowSite: true, allowCourtesy: false },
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
      where: { id: category.id },
      update: {
        name: category.name,
        description: category.description,
        isActive: category.isActive,
      },
      create: category,
    });
  }

  for (const ticket of ticketsToSeed) {
    await prisma.ticket.upsert({
      where: { code: ticket.code },
      update: {
        name: ticket.name,
        code: ticket.code,
        category: ticket.category,
        description: ticket.description,
        price: ticket.price,
        stock: ticket.stock,
        ticketsPerUnit: ticket.ticketsPerUnit,
        allowPdv: ticket.allowPdv,
        allowSite: ticket.allowSite,
        allowCourtesy: ticket.allowCourtesy,
        isActive: true,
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
