const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function ensureCodeAvailable(code, expectedTicketId = null) {
  const existing = await prisma.ticket.findUnique({ where: { code } });
  if (existing && existing.id !== expectedTicketId) {
    throw new Error(`Codigo ${code} ja esta em uso pelo ingresso "${existing.name}" (${existing.id}).`);
  }
}

async function main() {
  console.log('Aplicando ajuste de codigos/valores de ingressos...');

  const crianca = await prisma.ticket.findFirst({
    where: { name: { contains: 'Jovem de 4 a 17 anos' } },
    orderBy: { createdAt: 'asc' },
  });
  if (!crianca) throw new Error('Ingresso de crianca (Jovem de 4 a 17 anos) nao encontrado.');
  await ensureCodeAvailable('2', crianca.id);
  await prisma.ticket.update({
    where: { id: crianca.id },
    data: { code: '2', price: 35, isActive: true },
  });

  const cortesiaGeral = await prisma.ticket.findFirst({
    where: { name: { contains: 'Cortesia - Geral' } },
    orderBy: { createdAt: 'asc' },
  });
  if (!cortesiaGeral) throw new Error('Ingresso Cortesia - Geral nao encontrado.');
  await ensureCodeAvailable('10', cortesiaGeral.id);
  await prisma.ticket.update({
    where: { id: cortesiaGeral.id },
    data: { code: '10', price: 0, allowCourtesy: true, isActive: true },
  });

  const escolaPrivadaSemMonitor = await prisma.ticket.findFirst({
    where: { code: '14' },
  });
  if (!escolaPrivadaSemMonitor) {
    await prisma.ticket.create({
      data: {
        code: '14',
        name: 'Escola Privada SEM Monitor',
        category: 'Grupo Escolar',
        description: 'Ingresso de grupo para escola privada sem monitor acompanhante.',
        price: 35,
        stock: 5000,
        ticketsPerUnit: 1,
        allowPdv: true,
        allowSite: true,
        allowCourtesy: false,
        isActive: true,
      },
    });
  } else {
    await prisma.ticket.update({
      where: { id: escolaPrivadaSemMonitor.id },
      data: {
        name: 'Escola Privada SEM Monitor',
        category: 'Grupo Escolar',
        description: 'Ingresso de grupo para escola privada sem monitor acompanhante.',
        price: 35,
        allowPdv: true,
        allowSite: true,
        allowCourtesy: false,
        isActive: true,
      },
    });
  }

  const escolaPrivadaComMonitor = await prisma.ticket.findFirst({
    where: { code: '15' },
  });
  if (!escolaPrivadaComMonitor) {
    await prisma.ticket.create({
      data: {
        code: '15',
        name: 'Escola Privada COM Monitor',
        category: 'Grupo Escolar',
        description: 'Ingresso de grupo para escola privada com monitor acompanhante.',
        price: 4,
        stock: 5000,
        ticketsPerUnit: 1,
        allowPdv: true,
        allowSite: true,
        allowCourtesy: false,
        isActive: true,
      },
    });
  } else {
    await prisma.ticket.update({
      where: { id: escolaPrivadaComMonitor.id },
      data: {
        name: 'Escola Privada COM Monitor',
        category: 'Grupo Escolar',
        description: 'Ingresso de grupo para escola privada com monitor acompanhante.',
        price: 4,
        allowPdv: true,
        allowSite: true,
        allowCourtesy: false,
        isActive: true,
      },
    });
  }

  const confirmacao = await prisma.ticket.findMany({
    where: { code: { in: ['2', '10', '14', '15'] } },
    select: { code: true, name: true, price: true, isActive: true },
    orderBy: { code: 'asc' },
  });
  console.table(confirmacao);

  console.log('Ajuste concluido com sucesso.');
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
