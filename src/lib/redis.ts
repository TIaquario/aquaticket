import net from 'net';
import Redis, { type RedisOptions } from 'ioredis';

let sharedRedisClient: Redis | null = null;

export interface RedisConnectionSettings {
  host: string;
  port: number;
  lazyConnect: boolean;
  maxRetriesPerRequest: number | null;
  enableOfflineQueue: boolean;
}

export const getRedisConnectionSettings = (): RedisConnectionSettings => ({
  host: process.env.REDIS_HOST || 'localhost',
  port: Number.parseInt(process.env.REDIS_PORT || '6379', 10),
  lazyConnect: true,
  maxRetriesPerRequest: 1,
  enableOfflineQueue: true,
});

export const createRedisClient = (): Redis => {
  if (sharedRedisClient) return sharedRedisClient;

  const client = new Redis(getRedisConnectionSettings());
  sharedRedisClient = client;

  const resetSharedClient = () => {
    if (sharedRedisClient === client) {
      sharedRedisClient = null;
    }
  };

  client.on('error', () => {
    // Boot resiliente: o chamador decide o que fazer quando o Redis estiver indisponivel.
  });
  client.on('end', resetSharedClient);
  client.on('close', resetSharedClient);

  return client;
};

export const getBullMqRedisConnection = (): RedisOptions => {
  const { host, port, lazyConnect, enableOfflineQueue } = getRedisConnectionSettings();

  return {
    host,
    port,
    lazyConnect,
    maxRetriesPerRequest: null,
    enableOfflineQueue,
  };
};

export const probeRedisAvailability = (
  host = process.env.REDIS_HOST || 'localhost',
  port = Number.parseInt(process.env.REDIS_PORT || '6379', 10),
  timeoutMs = 750
): Promise<boolean> =>
  new Promise((resolve) => {
    const socket = net.createConnection({ host, port });
    const finalize = (value: boolean) => {
      socket.removeAllListeners();
      try {
        socket.destroy();
      } catch {
        // ignore cleanup errors
      }
      resolve(value);
    };

    socket.setTimeout(timeoutMs);
    socket.once('connect', () => finalize(true));
    socket.once('timeout', () => finalize(false));
    socket.once('error', () => finalize(false));
  });
