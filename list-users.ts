import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function listUsers() {
  console.log('\n🔐 Usuários do Sistema AquaTicket\n');
  console.log('='.repeat(80));
  
  const users = await prisma.user.findMany({
    select: {
      id: true,
      email: true,
      name: true,
      role: true,
      isActive: true,
      lastLoginAt: true,
      createdAt: true
    },
    orderBy: { createdAt: 'asc' }
  });

  if (users.length === 0) {
    console.log('\n❌ Nenhum usuário encontrado no banco de dados.\n');
    return;
  }

  users.forEach((user, index) => {
    console.log(`\n${index + 1}. ${user.name}`);
    console.log('   ' + '-'.repeat(70));
    console.log(`   Email:        ${user.email}`);
    console.log(`   Senha:        123456 (senha padrão após migration)`);
    console.log(`   Role:         ${user.role}`);
    console.log(`   Status:       ${user.isActive ? '✅ Ativo' : '❌ Inativo'}`);
    console.log(`   Último Login: ${user.lastLoginAt ? new Date(user.lastLoginAt).toLocaleString('pt-BR') : 'Nunca'}`);
    console.log(`   Criado em:    ${new Date(user.createdAt).toLocaleString('pt-BR')}`);
  });

  console.log('\n' + '='.repeat(80));
  console.log('\n📋 Resumo:\n');
  console.log(`   Total de usuários: ${users.length}`);
  console.log(`   Ativos: ${users.filter(u => u.isActive).length}`);
  console.log(`   Inativos: ${users.filter(u => !u.isActive).length}`);
  console.log(`   ADMIN: ${users.filter(u => u.role === 'ADMIN').length}`);
  console.log(`   CASHIER: ${users.filter(u => u.role === 'CASHIER').length}`);
  console.log(`   GATE: ${users.filter(u => u.role === 'GATE').length}`);
  
  console.log('\n⚠️  IMPORTANTE:');
  console.log('   Todos os usuários têm a senha padrão: 123456');
  console.log('   Recomenda-se alterar as senhas após o primeiro login!\n');

  await prisma.$disconnect();
}

listUsers().catch(error => {
  console.error('Erro ao listar usuários:', error);
  process.exit(1);
});
