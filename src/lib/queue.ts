import { Queue } from 'bullmq';

// Configuração da conexão com o Redis.
// Como estamos usando Docker Compose, o nome do serviço 'redis' é o hostname.
const connection = {
  host: 'localhost', // 'redis' quando a aplicação estiver rodando dentro do Docker
  port: 6379,
};

// Cria e exporta a fila 'fiscalQueue'.
// É aqui que os jobs para processamento de NFC-e serão adicionados.
export const fiscalQueue = new Queue('fiscalQueue', { connection });
