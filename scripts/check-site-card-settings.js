const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

async function main() {
  const cols = await prisma.$queryRawUnsafe(`
    SELECT column_name, data_type
    FROM information_schema.columns
    WHERE table_name = 'OperationalSettings'
    ORDER BY ordinal_position
  `);
  console.log('=== OperationalSettings columns ===');
  console.table(cols);

  const rows = await prisma.$queryRawUnsafe(`
    SELECT
      id,
      "updatedAt" as updated_at,
      site_card_environment,
      site_card_api_base_url,
      site_card_authorization,
      site_card_enable_debit
    FROM "OperationalSettings"
    ORDER BY "updatedAt" DESC
    LIMIT 1
  `);
  console.log('=== OperationalSettings latest (card/sandbox related) ===');
  console.log(JSON.stringify(rows[0] || null, null, 2));
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
