import { useState, useEffect } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { API_BASE_URL } from '../lib/apiBase';

interface QueueMetrics {
  name: string;
  active: number;
  waiting: number;
  delayed: number;
  failed: number;
  completed: number;
  paused: boolean;
}

interface QueueHealth {
  name: string;
  status: 'healthy' | 'warning' | 'critical';
  metrics: QueueMetrics;
  message: string;
}

interface FailedJob {
  id: string;
  name: string;
  data: unknown;
  failedReason: string;
  stacktrace: string[];
  timestamp: number;
  attemptsMade: number;
}

const card = 'bg-white rounded-xl border border-gray-200 shadow-sm p-5';

const getQueueHealthLabel = (status: QueueHealth['status']) => {
  if (status === 'healthy') return 'Saudável';
  if (status === 'warning') return 'Atenção';
  if (status === 'critical') return 'Crítica';
  return status;
};

export function QueuesMonitor() {
  const { token } = useAuth();
  const [queuesHealth, setQueuesHealth] = useState<QueueHealth[]>([]);
  const [redisInfo, setRedisInfo] = useState<{ connected: boolean; memory: string; clients: number } | null>(null);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [selectedQueue, setSelectedQueue] = useState<string | null>(null);
  const [failedJobs, setFailedJobs] = useState<FailedJob[]>([]);
  const [showFailedModal, setShowFailedModal] = useState(false);

  const loadQueuesHealth = async () => {
    try {
      const response = await fetch(`${API_BASE_URL}/queues/health`, {
        headers: { Authorization: `Bearer ${token}` },
      });

      if (!response.ok) throw new Error('Erro ao carregar status das filas');
      const data = await response.json();
      setQueuesHealth(data);
    } catch (error) {
      console.error('Erro:', error);
    }
  };

  const loadRedisInfo = async () => {
    try {
      const response = await fetch(`${API_BASE_URL}/queues/redis/info`, {
        headers: { Authorization: `Bearer ${token}` },
      });

      if (!response.ok) throw new Error('Erro ao carregar info do Redis');
      const data = await response.json();
      setRedisInfo(data);
    } catch (error) {
      console.error('Erro:', error);
    }
  };

  const loadFailedJobs = async (queueName: string) => {
    try {
      const response = await fetch(`${API_BASE_URL}/queues/${queueName}/failed?limit=20`, {
        headers: { Authorization: `Bearer ${token}` },
      });

      if (!response.ok) throw new Error('Erro ao carregar jobs falhados');

      const data = await response.json();
      setFailedJobs(data);
      setSelectedQueue(queueName);
      setShowFailedModal(true);
    } catch (error) {
      console.error('Erro:', error);
      alert('Erro ao carregar jobs falhados');
    }
  };

  const handleRetryJob = async (queueName: string, jobId: string) => {
    if (!confirm('Deseja reprocessar este job?')) return;

    try {
      const response = await fetch(`${API_BASE_URL}/queues/${queueName}/retry/${jobId}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });

      if (!response.ok) throw new Error('Erro ao reprocessar job');

      alert('Job reenviado para processamento.');
      loadFailedJobs(queueName);
      loadQueuesHealth();
    } catch (error) {
      console.error('Erro:', error);
      alert('Erro ao reprocessar job');
    }
  };

  const handleClearFailed = async (queueName: string) => {
    if (!confirm(`Deseja limpar todos os jobs falhados da fila "${queueName}"?`)) return;

    try {
      const response = await fetch(`${API_BASE_URL}/queues/${queueName}/failed`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });

      if (!response.ok) throw new Error('Erro ao limpar jobs falhados');

      alert('Jobs falhados removidos.');
      setShowFailedModal(false);
      loadQueuesHealth();
    } catch (error) {
      console.error('Erro:', error);
      alert('Erro ao limpar jobs falhados');
    }
  };

  const handlePauseQueue = async (queueName: string) => {
    if (!confirm(`Deseja pausar a fila "${queueName}"?`)) return;

    try {
      const response = await fetch(`${API_BASE_URL}/queues/${queueName}/pause`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });

      if (!response.ok) throw new Error('Erro ao pausar fila');
      alert('Fila pausada.');
      loadQueuesHealth();
    } catch (error) {
      console.error('Erro:', error);
      alert('Erro ao pausar fila');
    }
  };

  const handleResumeQueue = async (queueName: string) => {
    if (!confirm(`Deseja retomar a fila "${queueName}"?`)) return;

    try {
      const response = await fetch(`${API_BASE_URL}/queues/${queueName}/resume`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });

      if (!response.ok) throw new Error('Erro ao retomar fila');
      alert('Fila retomada.');
      loadQueuesHealth();
    } catch (error) {
      console.error('Erro:', error);
      alert('Erro ao retomar fila');
    }
  };

  useEffect(() => {
    loadQueuesHealth();
    loadRedisInfo();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!autoRefresh) return;
    const interval = setInterval(() => {
      loadQueuesHealth();
      loadRedisInfo();
    }, 5000);
    return () => clearInterval(interval);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoRefresh]);

  const getStatusTone = (status: string) => {
    if (status === 'healthy') return 'bg-emerald-50 border-emerald-200 text-emerald-800';
    if (status === 'warning') return 'bg-amber-50 border-amber-200 text-amber-800';
    if (status === 'critical') return 'bg-rose-50 border-rose-200 text-rose-800';
    return 'bg-slate-50 border-slate-200 text-slate-800';
  };

  const getQueueLabel = (queueName: string) => {
    if (queueName === 'fiscalQueue') return 'Fila Fiscal (NFC-e)';
    if (queueName === 'dbUpdateQueue') return 'Fila Atualização DB';
    return queueName;
  };

  return (
    <div className="space-y-4">
      <div className={card}>
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div>
            <h2 className="text-xl font-bold text-slate-900">Monitoramento de Filas</h2>
            <p className="text-sm text-slate-600">Status em tempo real do BullMQ e Redis.</p>
          </div>
          <div className="flex items-center gap-3">
            <label className="flex items-center gap-2 cursor-pointer text-sm text-slate-700">
              <input
                type="checkbox"
                checked={autoRefresh}
                onChange={(e) => setAutoRefresh(e.target.checked)}
                className="w-4 h-4"
              />
              Atualização automática (5s)
            </label>
            <button
              onClick={() => {
                loadQueuesHealth();
                loadRedisInfo();
              }}
              className="rounded-lg bg-blue-600 text-white px-4 py-2 text-sm font-semibold hover:bg-blue-700"
            >
              Atualizar
            </button>
          </div>
        </div>
      </div>

      {redisInfo && (
        <div className={card}>
          <h3 className="text-base font-bold text-slate-900 mb-3">Redis</h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <p className="text-xs text-slate-500">Conexão</p>
              <p className={`text-lg font-bold ${redisInfo.connected ? 'text-emerald-700' : 'text-rose-700'}`}>
                {redisInfo.connected ? 'Conectado' : 'Desconectado'}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <p className="text-xs text-slate-500">Memória usada</p>
              <p className="text-lg font-bold text-blue-700">{redisInfo.memory}</p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <p className="text-xs text-slate-500">Clientes conectados</p>
              <p className="text-lg font-bold text-violet-700">{redisInfo.clients}</p>
            </div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {queuesHealth.map((queue) => (
          <div key={queue.name} className={`rounded-xl border p-4 shadow-sm ${getStatusTone(queue.status)}`}>
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-lg font-bold">{getQueueLabel(queue.name)}</h3>
                <p className="text-sm mt-1">{queue.message}</p>
              </div>
              <span className="text-xs font-bold px-2 py-1 rounded bg-white/80 border border-slate-300">{getQueueHealthLabel(queue.status)}</span>
            </div>

            <div className="mt-3 grid grid-cols-3 gap-2 text-sm">
              <div className="rounded bg-white/80 border border-slate-200 p-2">
                <p className="text-xs text-slate-500">Ativos</p>
                <p className="font-bold text-blue-700">{queue.metrics.active}</p>
              </div>
              <div className="rounded bg-white/80 border border-slate-200 p-2">
                <p className="text-xs text-slate-500">Aguardando</p>
                <p className="font-bold text-amber-700">{queue.metrics.waiting}</p>
              </div>
              <div className="rounded bg-white/80 border border-slate-200 p-2">
                <p className="text-xs text-slate-500">Falhados</p>
                <p className="font-bold text-rose-700">{queue.metrics.failed}</p>
              </div>
            </div>

            <div className="mt-2 grid grid-cols-2 gap-2 text-sm">
              <div className="rounded bg-white/80 border border-slate-200 p-2">
                <p className="text-xs text-slate-500">Atrasados</p>
                <p className="font-bold text-orange-700">{queue.metrics.delayed}</p>
              </div>
              <div className="rounded bg-white/80 border border-slate-200 p-2">
                <p className="text-xs text-slate-500">Completados</p>
                <p className="font-bold text-emerald-700">{queue.metrics.completed}</p>
              </div>
            </div>

            {queue.metrics.paused && (
              <div className="mt-3 rounded-lg bg-rose-600 text-white px-3 py-2 text-center text-sm font-semibold">
                FILA PAUSADA
              </div>
            )}

            <div className="mt-3 flex flex-wrap gap-2">
              {queue.metrics.failed > 0 && (
                <button
                  onClick={() => loadFailedJobs(queue.name)}
                  className="rounded-md bg-rose-600 text-white px-3 py-1.5 text-xs font-semibold hover:bg-rose-700"
                >
                  Ver falhas
                </button>
              )}
              {queue.metrics.paused ? (
                <button
                  onClick={() => handleResumeQueue(queue.name)}
                  className="rounded-md bg-emerald-600 text-white px-3 py-1.5 text-xs font-semibold hover:bg-emerald-700"
                >
                  Retomar
                </button>
              ) : (
                <button
                  onClick={() => handlePauseQueue(queue.name)}
                  className="rounded-md bg-amber-600 text-white px-3 py-1.5 text-xs font-semibold hover:bg-amber-700"
                >
                  Pausar
                </button>
              )}
            </div>
          </div>
        ))}
      </div>

      {showFailedModal && (
        <div className="fixed inset-0 bg-slate-900/55 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xl max-w-5xl w-full max-h-[90vh] overflow-y-auto">
            <div className="p-5 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-xl font-bold text-slate-900">Jobs Falhados - {selectedQueue}</h2>
              <button
                onClick={() => setShowFailedModal(false)}
                className="text-slate-500 hover:text-slate-700 text-2xl font-bold"
              >
                ×
              </button>
            </div>

            <div className="p-5">
              {failedJobs.length === 0 ? (
                <p className="text-center text-slate-500 py-8">Nenhum job falhado</p>
              ) : (
                <>
                  <div className="mb-4 flex justify-between items-center">
                    <p className="text-sm text-slate-600">
                      Total: <strong>{failedJobs.length}</strong> jobs falhados
                    </p>
                    <button
                      onClick={() => selectedQueue && handleClearFailed(selectedQueue)}
                      className="bg-rose-600 text-white px-4 py-2 rounded hover:bg-rose-700 text-sm font-semibold"
                    >
                      Limpar todos
                    </button>
                  </div>

                  <div className="space-y-4">
                    {failedJobs.map((job) => (
                      <div key={job.id} className="bg-rose-50 border border-rose-200 rounded-lg p-4">
                        <div className="flex items-start justify-between mb-2">
                          <div>
                            <p className="font-bold text-slate-800">Job ID: {job.id}</p>
                            <p className="text-sm text-slate-600">
                              Tentativas: {job.attemptsMade} | {new Date(job.timestamp).toLocaleString()}
                            </p>
                          </div>
                          <button
                            onClick={() => selectedQueue && handleRetryJob(selectedQueue, job.id)}
                            className="bg-blue-600 text-white px-4 py-2 rounded hover:bg-blue-700 text-sm font-semibold"
                          >
                            Reprocessar
                          </button>
                        </div>
                        <div className="bg-white p-3 rounded mt-2 border border-slate-200">
                          <p className="text-sm font-semibold text-rose-700 mb-1">Erro:</p>
                          <p className="text-sm text-slate-800 font-mono">{job.failedReason}</p>
                        </div>
                        <details className="mt-2">
                          <summary className="text-sm font-semibold text-slate-700 cursor-pointer hover:text-slate-900">
                            Ver dados do job
                          </summary>
                          <pre className="bg-slate-100 p-3 rounded mt-2 text-xs overflow-x-auto">
                            {JSON.stringify(job.data, null, 2)}
                          </pre>
                        </details>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
