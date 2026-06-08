import { Queue } from 'bullmq';
import Redis from 'ioredis';
import { createRedisClient, getBullMqRedisConnection } from '../lib/redis';

export interface QueueMetrics {
  name: string;
  active: number;
  waiting: number;
  delayed: number;
  failed: number;
  completed: number;
  paused: boolean;
}

export interface QueueHealth {
  name: string;
  status: 'healthy' | 'warning' | 'critical';
  metrics: QueueMetrics;
  message: string;
}

export class QueuesMonitorService {
  private redis: Redis;
  private queues: Map<string, any>;

  constructor() {
    this.redis = createRedisClient();
    this.queues = new Map();
    this.registerQueue('fiscalQueue');
    this.registerQueue('dbUpdateQueue');
  }

  private registerQueue(queueName: string): void {
    const queue = new Queue(queueName, {
      connection: getBullMqRedisConnection(),
    });
    this.queues.set(queueName, queue);
  }

  async getQueueMetrics(queueName: string): Promise<QueueMetrics> {
    const queue = this.queues.get(queueName);
    
    if (!queue) {
      throw new Error(`Fila "${queueName}" não encontrada`);
    }

    const [active, waiting, delayed, failed, completed, isPaused] = await Promise.all([
      queue.getActiveCount(),
      queue.getWaitingCount(),
      queue.getDelayedCount(),
      queue.getFailedCount(),
      queue.getCompletedCount(),
      queue.isPaused(),
    ]);

    return {
      name: queueName,
      active,
      waiting,
      delayed,
      failed,
      completed,
      paused: isPaused,
    };
  }

  async getAllQueuesMetrics(): Promise<QueueMetrics[]> {
    const queueNames = Array.from(this.queues.keys());
    const metricsPromises = queueNames.map((name) => this.getQueueMetrics(name));
    return Promise.all(metricsPromises);
  }

  async getQueueHealth(queueName: string): Promise<QueueHealth> {
    const metrics = await this.getQueueMetrics(queueName);

    let status: 'healthy' | 'warning' | 'critical' = 'healthy';
    let message = 'Fila operando normalmente';

    // Lógica de análise de saúde
    if (metrics.paused) {
      status = 'critical';
      message = '⚠️ FILA PAUSADA - Processamento interrompido';
    } else if (metrics.failed > 10) {
      status = 'critical';
      message = `🔴 ${metrics.failed} jobs falharam - Verifique logs`;
    } else if (metrics.failed > 0) {
      status = 'warning';
      message = `⚠️ ${metrics.failed} job(s) com falha`;
    } else if (metrics.waiting > 100) {
      status = 'warning';
      message = `⚠️ Fila congestionada - ${metrics.waiting} jobs aguardando`;
    } else if (metrics.delayed > 50) {
      status = 'warning';
      message = `⏳ ${metrics.delayed} jobs atrasados`;
    } else if (metrics.active > 0) {
      message = `✅ ${metrics.active} job(s) em processamento`;
    } else if (metrics.completed > 0) {
      message = `✅ ${metrics.completed} jobs completados (últimas 24h)`;
    } else {
      message = '✅ Fila vazia e operacional';
    }

    return {
      name: queueName,
      status,
      metrics,
      message,
    };
  }

  async getAllQueuesHealth(): Promise<QueueHealth[]> {
    const queueNames = Array.from(this.queues.keys());
    const healthPromises = queueNames.map((name) => this.getQueueHealth(name));
    return Promise.all(healthPromises);
  }

  async getFailedJobs(queueName: string, limit: number = 10): Promise<any[]> {
    const queue = this.queues.get(queueName);
    
    if (!queue) {
      throw new Error(`Fila "${queueName}" não encontrada`);
    }

    const failedJobs = await queue.getFailed(0, limit - 1);
    
    return failedJobs.map((job: any) => ({
      id: job.id,
      name: job.name,
      data: job.data,
      failedReason: job.failedReason,
      stacktrace: job.stacktrace,
      timestamp: job.timestamp,
      attemptsMade: job.attemptsMade,
    }));
  }

  async retryFailedJob(queueName: string, jobId: string): Promise<void> {
    const queue = this.queues.get(queueName);
    
    if (!queue) {
      throw new Error(`Fila "${queueName}" não encontrada`);
    }

    const job = await queue.getJob(jobId);
    
    if (!job) {
      throw new Error(`Job "${jobId}" não encontrado`);
    }

    await job.retry();
  }

  async clearFailedJobs(queueName: string): Promise<void> {
    const queue = this.queues.get(queueName);
    
    if (!queue) {
      throw new Error(`Fila "${queueName}" não encontrada`);
    }

    await queue.clean(0, 1000, 'failed');
  }

  async pauseQueue(queueName: string): Promise<void> {
    const queue = this.queues.get(queueName);
    
    if (!queue) {
      throw new Error(`Fila "${queueName}" não encontrada`);
    }

    await queue.pause();
  }

  async resumeQueue(queueName: string): Promise<void> {
    const queue = this.queues.get(queueName);
    
    if (!queue) {
      throw new Error(`Fila "${queueName}" não encontrada`);
    }

    await queue.resume();
  }

  async getRedisInfo(): Promise<{ connected: boolean; memory: string; clients: number }> {
    try {
      const info = await this.redis.info('memory');
      const clientList = await this.redis.client('LIST') as string;
      
      const memoryMatch = info.match(/used_memory_human:(.+)/);
      const memory = memoryMatch ? memoryMatch[1].trim() : 'N/A';
      
      const clientsCount = clientList.split('\n').length - 1;

      return {
        connected: true,
        memory,
        clients: clientsCount,
      };
    } catch (error) {
      return {
        connected: false,
        memory: 'N/A',
        clients: 0,
      };
    }
  }
}

export const queuesMonitorService = new QueuesMonitorService();
