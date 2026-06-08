import { Queue } from 'bullmq';
import { getBullMqRedisConnection } from './redis';

const connection = getBullMqRedisConnection();

// Cria e exporta a fila 'fiscalQueue'.
// É aqui que os jobs para processamento de NFC-e serão adicionados.
export const fiscalQueue = new Queue('fiscalQueue', { connection });
