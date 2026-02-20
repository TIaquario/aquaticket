const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcrypt');

const prisma = new PrismaClient();

async function resetAdminPassword() {
  const email = 'admin@aquario.com';
  const newPassword = 'admin123';

  try {
    console.log(`🔍 Buscando usuário admin: ${email}`);

    const user = await prisma.user.findUnique({
      where: { email }
    });

    if (!user) {
      console.log('❌ Usuário admin não encontrado. Criando novo...');
      
      const passwordHash = await bcrypt.hash(newPassword, 10);
      
      const newUser = await prisma.user.create({
        data: {
          email,
          passwordHash,
          name: 'Administrador',
          role: 'ADMIN',
          isActive: true
        }
      });
      
      console.log(`✅ Admin criado com sucesso!`);
      console.log(`📧 Email: ${email}`);
      console.log(`🔑 Senha: ${newPassword}`);
      console.log(`👤 ID: ${newUser.id}`);
      return;
    }

    // Atualizar senha
    const passwordHash = await bcrypt.hash(newPassword, 10);
    
    await prisma.user.update({
      where: { id: user.id },
      data: { 
        passwordHash,
        isActive: true 
      }
    });

    console.log(`✅ Senha do admin resetada com sucesso!`);
    console.log(`📧 Email: ${email}`);
    console.log(`🔑 Nova senha: ${newPassword}`);
    console.log(`👤 Nome: ${user.name}`);
    console.log(`🎭 Role: ${user.role}`);

  } catch (error) {
    console.error('❌ Erro ao resetar senha:', error.message);
  } finally {
    await prisma.$disconnect();
  }
}

resetAdminPassword();
