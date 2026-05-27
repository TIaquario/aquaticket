const fs = require('fs');
const path = require('path');
const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

async function main() {
  const rows = await prisma.$queryRawUnsafe(
    'SELECT id, pix_mode, pix_provider, pdv_payment_methods_enabled, site_payment_methods_enabled, "updatedAt" FROM "OperationalSettings" ORDER BY "updatedAt" DESC LIMIT 1'
  );
  if (!rows || !rows.length) {
    throw new Error('OperationalSettings não encontrado.');
  }

  const current = rows[0];
  const backupDir = path.join(process.cwd(), 'runtime', 'backups');
  fs.mkdirSync(backupDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupFile = path.join(backupDir, `pdv-mock-backup-${stamp}.json`);
  fs.writeFileSync(backupFile, JSON.stringify(current, null, 2), 'utf8');

  await prisma.$executeRawUnsafe(
    'UPDATE "OperationalSettings" SET pix_mode = $1::text, pix_provider = $2::text, "updatedAt" = NOW() WHERE id = $3',
    'mock',
    'mock',
    current.id
  );

  const afterRows = await prisma.$queryRawUnsafe(
    'SELECT id, pix_mode, pix_provider, pdv_payment_methods_enabled, site_payment_methods_enabled, "updatedAt" FROM "OperationalSettings" WHERE id = $1',
    current.id
  );

  console.log(
    JSON.stringify(
      {
        ok: true,
        backupFile,
        before: current,
        after: afterRows[0],
      },
      null,
      2
    )
  );
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
