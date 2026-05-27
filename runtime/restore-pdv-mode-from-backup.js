const fs = require('fs');
const path = require('path');
const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

async function main() {
  const backupFile = process.argv[2];
  if (!backupFile) {
    throw new Error('Uso: node runtime/restore-pdv-mode-from-backup.js <arquivo-backup.json>');
  }

  const fullPath = path.isAbsolute(backupFile)
    ? backupFile
    : path.join(process.cwd(), backupFile);
  if (!fs.existsSync(fullPath)) {
    throw new Error(`Arquivo de backup não encontrado: ${fullPath}`);
  }

  const backup = JSON.parse(fs.readFileSync(fullPath, 'utf8'));
  if (!backup?.id) {
    throw new Error('Backup inválido: campo "id" ausente.');
  }

  await prisma.$executeRawUnsafe(
    'UPDATE "OperationalSettings" SET pix_mode = $1::text, pix_provider = $2::text, "updatedAt" = NOW() WHERE id = $3',
    String(backup.pix_mode || 'real'),
    String(backup.pix_provider || 'real'),
    String(backup.id)
  );

  const afterRows = await prisma.$queryRawUnsafe(
    'SELECT id, pix_mode, pix_provider, pdv_payment_methods_enabled, site_payment_methods_enabled, "updatedAt" FROM "OperationalSettings" WHERE id = $1',
    String(backup.id)
  );

  console.log(
    JSON.stringify(
      {
        ok: true,
        restoredFrom: fullPath,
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
