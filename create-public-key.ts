import { PrismaClient } from '@prisma/client';
import crypto from 'crypto';

const prisma = new PrismaClient();

async function createPublicApiKey() {
  const key = 'aqua_public_website_' + crypto.randomBytes(16).toString('hex');

  await prisma.apiKey.create({
    data: {
      name: 'Site Público',
      key,
      description: 'Chave pública para vendas no site',
      createdBy: 'system',
      isActive: true,
      rateLimit: 500, // 500 requisições por minuto
    },
  });

  console.log('✅ API Key pública criada:');
  console.log('');
  console.log(key);
  console.log('');
  console.log('Use esta chave no frontend (CheckoutPage.tsx)');
}

createPublicApiKey()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
