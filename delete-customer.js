const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

async function deleteCustomer() {
  const email = 'assisteq@gmail.com';

  try {
    console.log(`🔍 Buscando cliente com email: ${email}`);

    const customer = await prisma.customer.findUnique({
      where: { email },
      include: {
        CustomerOrder: true,
        CustomerAddress: true,
      }
    });

    if (!customer) {
      console.log('❌ Cliente não encontrado');
      return;
    }

    console.log(`✅ Cliente encontrado: ${customer.name} (${customer.id})`);
    console.log(`   - Pedidos: ${customer.CustomerOrder.length}`);
    console.log(`   - Endereços: ${customer.CustomerAddress.length}`);

    // Deletar relacionamentos primeiro
    if (customer.CustomerOrder.length > 0) {
      await prisma.customerOrder.deleteMany({
        where: { customerId: customer.id }
      });
      console.log(`🗑️  ${customer.CustomerOrder.length} pedidos deletados`);
    }

    if (customer.CustomerAddress.length > 0) {
      await prisma.customerAddress.deleteMany({
        where: { customerId: customer.id }
      });
      console.log(`🗑️  ${customer.CustomerAddress.length} endereços deletados`);
    }

    // Deletar reviews
    const reviews = await prisma.review.deleteMany({
      where: { customerId: customer.id }
    });
    if (reviews.count > 0) {
      console.log(`🗑️  ${reviews.count} avaliações deletadas`);
    }

    // Deletar wishlist
    const wishlist = await prisma.wishlistItem.deleteMany({
      where: { customerId: customer.id }
    });
    if (wishlist.count > 0) {
      console.log(`🗑️  ${wishlist.count} itens da wishlist deletados`);
    }

    // Deletar cliente
    await prisma.customer.delete({
      where: { id: customer.id }
    });

    console.log(`✅ Cliente ${customer.name} deletado com sucesso!`);
    console.log(`📧 Agora você pode registrar novamente com o email: ${email}`);

  } catch (error) {
    console.error('❌ Erro ao deletar cliente:', error.message);
  } finally {
    await prisma.$disconnect();
  }
}

deleteCustomer();
