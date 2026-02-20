const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function recalculateCustomerStats() {
  try {
    console.log('🔄 Recalculando estatísticas de clientes...\n');

    const customers = await prisma.customer.findMany({
      include: {
        CustomerOrder: {
          where: {
            Order: {
              status: 'PAID'
            }
          },
          include: {
            Order: true
          }
        }
      }
    });

    for (const customer of customers) {
      const totalSpent = customer.CustomerOrder.reduce((sum, co) => sum + co.total, 0);
      const loyaltyPoints = Math.floor(totalSpent / 10); // 1 ponto a cada R$ 10

      await prisma.customer.update({
        where: { id: customer.id },
        data: {
          totalSpent,
          loyaltyPoints
        }
      });

      console.log(`✅ ${customer.name} (${customer.email})`);
      console.log(`   Total Gasto: R$ ${totalSpent.toFixed(2)}`);
      console.log(`   Pontos: ${loyaltyPoints}`);
      console.log(`   Pedidos Pagos: ${customer.CustomerOrder.length}\n`);
    }

    console.log('✨ Recalculação concluída!');
  } catch (error) {
    console.error('❌ Erro:', error);
  } finally {
    await prisma.$disconnect();
  }
}

recalculateCustomerStats();
