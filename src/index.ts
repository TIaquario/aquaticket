import { prisma } from './lib/prisma';
import { fiscalQueue } from './lib/queue';
import bcrypt from 'bcrypt';

async function main() {
  console.log('--- Iniciando script de simulação de venda (backend) ---');

  // 1. Criar dados de teste (usuário, produto, etc.) se não existirem
  // O `prisma/seed.ts` é o local recomendado para isso.
  // Para esta simulação, garantimos um usuário base.
  const passwordHash = await bcrypt.hash('123', 10);
  
  const user = await prisma.user.upsert({
    where: { email: 'test@user.com' },
    update: {},
    create: {
      email: 'test@user.com',
      name: 'Usuário de Teste',
      passwordHash,
      role: 'CASHIER',
    },
  });

  // NOTA: Para uma simulação completa, os Tickets deveriam ser criados via `db:seed`
  // Se o `db:seed` não funcionar, esta parte da simulação não terá tickets válidos.

  const availableTickets = await prisma.ticket.findMany();
  if (availableTickets.length === 0) {
    console.warn('AVISO: Nenhuma categoria de ingresso encontrada no DB. Por favor, execute `npm run db:seed` com sucesso.');
    console.warn('Ignorando a criação do pedido de simulação.');
    return;
  }

  const firstTicket = availableTickets[0];

  // 2. Criar um novo pedido de simulação
  const order = await prisma.order.create({
    data: {
      userId: user.id,
      total: firstTicket.price * 2,
      status: 'PAID',
      OrderItem: {
        create: {
          ticketId: firstTicket.id,
          quantity: 2,
          price: firstTicket.price,
        },
      },
    },
  });

  console.log(`Pedido de simulação ${order.id} criado com sucesso.`);

  // 3. Adicionar o job à fila fiscal
  await fiscalQueue.add('processarNfce', { orderId: order.id });

  console.log(`Job para o pedido ${order.id} adicionado à fila 'fiscalQueue'.`);
  console.log('\n--- Script de simulação concluído. --- ');
  console.log('Para processar o job, certifique-se de que os workers fiscal e de DB estejam rodando:');
  console.log('  No terminal 2: npm run dev-worker');
  console.log('  No terminal 3: npm run dev-worker-db');
}

main()
  .catch((e) => {
    console.error('Erro no script de simulação:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
