import Redis from 'ioredis';

const redis = new Redis({ host: 'localhost', port: 6379 });

async function setupRedis() {
  try {
    await redis.set('capacidade:maxima', '500');
    console.log('✓ capacidade:maxima = 500');
    
    await redis.set('visitantes:atuais', '0');
    console.log('✓ visitantes:atuais = 0');
    
    await redis.set('vendas:pausadas', 'false');
    console.log('✓ vendas:pausadas = false');
    
    console.log('\n✓ Redis configurado com sucesso!');
    process.exit(0);
  } catch (error) {
    console.error('Erro ao configurar Redis:', error);
    process.exit(1);
  }
}

setupRedis();
