const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

async function main() {
  const latest = await prisma.operationalSettings.findFirst({
    orderBy: { updatedAt: 'desc' },
  });
  console.log(JSON.stringify(latest, null, 2));
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

