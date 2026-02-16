import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcrypt';

const prisma = new PrismaClient();

async function testBcrypt() {
  console.log('🔍 Testando validação de senha com bcrypt\n');

  const email = 'sistema@cortesia.local';
  const password = '123456';

  const user = await prisma.user.findUnique({
    where: { email }
  });

  if (!user) {
    console.error('❌ Usuário não encontrado:', email);
    return;
  }

  console.log('✅ Usuário encontrado:');
  console.log('   Email:', user.email);
  console.log('   Nome:', user.name);
  console.log('   Role:', user.role);
  console.log('   Hash armazenado:', user.passwordHash);
  console.log('   Tamanho do hash:', user.passwordHash.length);
  console.log();

  console.log('🔐 Testando senha "123456"...');
  const isValid = await bcrypt.compare(password, user.passwordHash);
  
  console.log('   Resultado:', isValid ? '✅ Senha VÁLIDA' : '❌ Senha INVÁLIDA');
  console.log();

  // Gerar novo hash para comparação
  console.log('🔧 Gerando novo hash com a senha "123456"...');
  const newHash = await bcrypt.hash(password, 10);
  console.log('   Novo hash:', newHash);
  console.log('   Tamanho:', newHash.length);
  console.log();

  // Testar o novo hash
  const isNewHashValid = await bcrypt.compare(password, newHash);
  console.log('   Testando novo hash:', isNewHashValid ? '✅ VÁLIDO' : '❌ INVÁLIDO');

  await prisma.$disconnect();
}

testBcrypt().catch(console.error);
