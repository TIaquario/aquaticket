const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();
(async () => {
  const r = await prisma.$queryRawUnsafe(
    'SELECT id, "updatedAt", site_card_provider, site_card_api_base_url, site_card_merchant_id, site_card_terminal_id, site_card_api_key, site_card_acquirer, site_card_environment, site_card_authorization, site_card_encryption_key, site_card_enable_debit FROM "OperationalSettings" ORDER BY "updatedAt" DESC LIMIT 10'
  );
  console.log(JSON.stringify(r, null, 2));
  await prisma.$disconnect();
})();
