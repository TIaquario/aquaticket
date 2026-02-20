const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

async function checkOrders() {
  try {
    console.log('🔍 Buscando pedidos recentes...\n');

    // Buscar todos os pedidos
    const orders = await prisma.order.findMany({
      orderBy: { createdAt: 'desc' },
      take: 10,
      include: {
        OrderItem: {
          include: {
            Ticket: true,
            TicketInstance: true
          }
        },
        Transaction: true,
        User: {
          select: {
            email: true,
            name: true
          }
        }
      }
    });

    console.log(`📦 Total de pedidos encontrados: ${orders.length}\n`);

    orders.forEach((order, index) => {
      console.log(`\n${index + 1}. Pedido #${order.id.slice(0, 8)}`);
      console.log(`   Status: ${order.status}`);
      console.log(`   Total: R$ ${order.total.toFixed(2)}`);
      console.log(`   Data: ${order.createdAt.toLocaleString('pt-BR')}`);
      console.log(`   Operador: ${order.User ? order.User.name : 'N/A'}`);
      console.log(`   Items: ${order.OrderItem.length}`);
      order.OrderItem.forEach(item => {
        console.log(`     - ${item.quantity}x ${item.Ticket.name} (${item.TicketInstance.length} ingressos)`);
      });
    });

    // Buscar CustomerOrders
    console.log('\n\n🛒 Buscando pedidos de clientes...\n');
    
    const customerOrders = await prisma.customerOrder.findMany({
      orderBy: { createdAt: 'desc' },
      include: {
        Order: {
          include: {
            OrderItem: {
              include: {
                Ticket: true
              }
            }
          }
        },
        Customer: {
          select: {
            email: true,
            name: true
          }
        }
      }
    });

    console.log(`📦 Total de pedidos de clientes: ${customerOrders.length}\n`);

    customerOrders.forEach((co, index) => {
      console.log(`\n${index + 1}. CustomerOrder #${co.id.slice(0, 8)}`);
      console.log(`   Cliente: ${co.Customer.name} (${co.Customer.email})`);
      console.log(`   Order ID: ${co.orderId.slice(0, 8)}`);
      console.log(`   Status: ${co.Order.status}`);
      console.log(`   Total: R$ ${co.Order.total.toFixed(2)}`);
      console.log(`   Data: ${co.createdAt.toLocaleString('pt-BR')}`);
    });

  } catch (error) {
    console.error('❌ Erro:', error.message);
  } finally {
    await prisma.$disconnect();
  }
}

checkOrders();
