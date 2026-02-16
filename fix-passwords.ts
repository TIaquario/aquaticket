import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcrypt';

const prisma = new PrismaClient();

async function fixPasswords() {
  console.log('🔧 Atualizando senhas de todos os usuários para "123456"\n');

  // Gerar hash correto
  const correctHash = await bcrypt.hash('123456', 10);
  console.log('✅ Hash gerado:', correctHash);
  console.log();

  // Atualizar todos os usuários
  const result = await prisma.user.updateMany({
    data: {
      passwordHash: correctHash
    }
  });

  console.log(`✅ ${result.count} usuário(s) atualizado(s) com sucesso!`);
  console.log();

  // Testar com cada usuário
  const users = await prisma.user.findMany();
  
  console.log('🔍 Testando login de cada usuário:\n');
  
  for (const user of users) {
    const isValid = await bcrypt.compare('123456', user.passwordHash);
    const status = isValid ? '✅' : '❌';
    console.log(`${status} ${user.email} - ${user.name}`);
  }

  await prisma.$disconnect();
}

fixPasswords().catch(console.error);
