import bcrypt from 'bcrypt';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const email = 'operador@aquaticket.com';
  const password = '123456';
  const hash = await bcrypt.hash(password, 10);

  await prisma.user.update({
    where: { email },
    data: {
        passwordHash: hash,
        isActive: true
    }
  });

  console.log(`Senha do usuário ${email} resetada para ${password}`);
}

main().catch(console.error).finally(() => prisma.$disconnect());
