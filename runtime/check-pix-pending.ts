import { prisma } from '../src/lib/prisma';
import { SettingsService } from '../src/services/SettingsService';
import { applyPixOperationalSettings, PaymentService } from '../src/services/payment/PaymentService';

async function main() {
  const settings = (await SettingsService.getOperationalSettings()) as Record<string, unknown>;
  applyPixOperationalSettings(settings);

  const pending = await prisma.transaction.findMany({
    where: {
      paymentMethod: 'PIX',
      status: 'PENDING',
    },
    orderBy: { createdAt: 'desc' },
    take: 5,
  });

  console.log(
    JSON.stringify(
      {
        env: {
          pixMode: process.env.PIX_MODE,
          pixProvider: process.env.PIX_PROVIDER,
          baseUrl: process.env.BRADESCO_PIX_BASE_URL,
          oauthUrl: process.env.BRADESCO_PIX_OAUTH_URL,
          pfxPath: process.env.BRADESCO_PIX_PFX_PATH,
          hasKey: Boolean(process.env.BRADESCO_PIX_KEY),
        },
        pending: pending.map((tx) => ({
          id: tx.id,
          orderId: tx.orderId,
          createdAt: tx.createdAt,
          status: tx.status,
          fiscalData: tx.fiscalData,
        })),
      },
      null,
      2
    )
  );

  const paymentService = new PaymentService();
  for (const tx of pending) {
    const fiscal =
      tx.fiscalData && typeof tx.fiscalData === 'object' && !Array.isArray(tx.fiscalData)
        ? (tx.fiscalData as Record<string, unknown>)
        : {};
    const refs = Array.from(
      new Set(
        [
          String(fiscal.paymentTransactionId || '').trim(),
          String(fiscal.providerTransactionId || '').trim(),
          String(fiscal.transactionId || '').trim(),
        ].filter(Boolean)
      )
    );

    for (const ref of refs) {
      try {
        const result = await paymentService.queryPayment(ref);
        console.log(
          JSON.stringify(
            {
              orderId: tx.orderId,
              txId: tx.id,
              ref,
              providerResult: result,
            },
            null,
            2
          )
        );
      } catch (error) {
        console.log(
          JSON.stringify(
            {
              orderId: tx.orderId,
              txId: tx.id,
              ref,
              error: error instanceof Error ? error.message : String(error),
            },
            null,
            2
          )
        );
      }
    }
  }
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

