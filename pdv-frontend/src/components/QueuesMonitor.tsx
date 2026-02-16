import { useState, useEffect } from 'react';
import { useAuth } from '../contexts/AuthContext';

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
  data: any;
  failedReason: string;
  stacktrace: string[];
  timestamp: number;
  attemptsMade: number;
}

export function QueuesMonitor() {
  const { token } = useAuth();
  const [queuesHealth, setQueuesHealth] = useState<QueueHealth[]>([]);
  const [redisInfo, setRedisInfo] = useState<{ connected: boolean; memory: string; clients: number } | null>(null);
  const [loading, setLoading] = useState(false);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [selectedQueue, setSelectedQueue] = useState<string | null>(null);
  const [failedJobs, setFailedJobs] = useState<FailedJob[]>([]);
  const [showFailedModal, setShowFailedModal] = useState(false);

  const loadQueuesHealth = async () => {
    try {
      const response = await fetch('http://localhost:3000/queues/health', {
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
      const response = await fetch('http://localhost:3000/queues/redis/info', {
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
      setLoading(true);
      const response = await fetch(`http://localhost:3000/queues/${queueName}/failed?limit=20`, {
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
    } finally {
      setLoading(false);
    }
  };

  const handleRetryJob = async (queueName: string, jobId: string) => {
    if (!confirm('Deseja reprocessar este job?')) return;

    try {
      const response = await fetch(`http://localhost:3000/queues/${queueName}/retry/${jobId}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });

      if (!response.ok) throw new Error('Erro ao reprocessar job');

      alert('Job reenviado para processamento!');
      loadFailedJobs(queueName);
      loadQueuesHealth();
    } catch (error) {
      console.error('Erro:', error);
      alert('Erro ao reprocessar job');
    }
  };

  const handleClearFailed = async (queueName: string) => {
    if (!confirm(`Deseja limpar TODOS os jobs falhados da fila "${queueName}"?`)) return;

    try {
      const response = await fetch(`http://localhost:3000/queues/${queueName}/failed`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });

      if (!response.ok) throw new Error('Erro ao limpar jobs falhados');

      alert('Jobs falhados removidos!');
      setShowFailedModal(false);
      loadQueuesHealth();
    } catch (error) {
      console.error('Erro:', error);
      alert('Erro ao limpar jobs falhados');
    }
  };

  const handlePauseQueue = async (queueName: string) => {
    if (!confirm(`Deseja PAUSAR a fila "${queueName}"?`)) return;

    try {
      const response = await fetch(`http://localhost:3000/queues/${queueName}/pause`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });

      if (!response.ok) throw new Error('Erro ao pausar fila');

      alert('Fila pausada!');
      loadQueuesHealth();
    } catch (error) {
      console.error('Erro:', error);
      alert('Erro ao pausar fila');
    }
  };

  const handleResumeQueue = async (queueName: string) => {
    if (!confirm(`Deseja RETOMAR a fila "${queueName}"?`)) return;

    try {
      const response = await fetch(`http://localhost:3000/queues/${queueName}/resume`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });

      if (!response.ok) throw new Error('Erro ao retomar fila');

      alert('Fila retomada!');
      loadQueuesHealth();
    } catch (error) {
      console.error('Erro:', error);
      alert('Erro ao retomar fila');
    }
  };

  useEffect(() => {
    loadQueuesHealth();
    loadRedisInfo();
  }, []);

  useEffect(() => {
    if (!autoRefresh) return;

    const interval = setInterval(() => {
      loadQueuesHealth();
      loadRedisInfo();
    }, 5000); // Atualiza a cada 5 segundos

    return () => clearInterval(interval);
  }, [autoRefresh]);

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'healthy':
        return 'bg-green-100 border-green-500 text-green-800';
      case 'warning':
        return 'bg-yellow-100 border-yellow-500 text-yellow-800';
      case 'critical':
        return 'bg-red-100 border-red-500 text-red-800';
      default:
        return 'bg-gray-100 border-gray-500 text-gray-800';
    }
  };

  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'healthy':
        return '✅';
      case 'warning':
        return '⚠️';
      case 'critical':
        return '🔴';
      default:
        return '❓';
    }
  };

  const getQueueIcon = (queueName: string) => {
    if (queueName === 'fiscalQueue') return '📄';
    if (queueName === 'dbUpdateQueue') return '💾';
    return '⚙️';
  };

  const getQueueLabel = (queueName: string) => {
    if (queueName === 'fiscalQueue') return 'Fila Fiscal (NFC-e)';
    if (queueName === 'dbUpdateQueue') return 'Fila de Atualização DB';
    return queueName;
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white rounded-lg shadow-lg p-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <span className="text-3xl">🔧</span>
            <div>
              <h2 className="text-2xl font-bold text-gray-800">Monitoramento de Filas</h2>
              <p className="text-gray-600">Status em tempo real do BullMQ</p>
            </div>
          </div>
          <div className="flex items-center gap-4">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={autoRefresh}
                onChange={(e) => setAutoRefresh(e.target.checked)}
                className="w-5 h-5"
              />
              <span className="text-sm font-semibold text-gray-700">Auto-refresh (5s)</span>
            </label>
            <button
              onClick={() => {
                loadQueuesHealth();
                loadRedisInfo();
              }}
              className="bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700 font-semibold transition-all"
            >
              🔄 Atualizar
            </button>
          </div>
        </div>
      </div>

      {/* Redis Info */}
      {redisInfo && (
        <div className="bg-white rounded-lg shadow-lg p-6">
          <h3 className="text-lg font-bold text-gray-800 mb-4 flex items-center gap-2">
            <span>🗄️</span> Status do Redis
          </h3>
          <div className="grid grid-cols-3 gap-4">
            <div className="bg-gray-50 p-4 rounded-lg">
              <p className="text-sm text-gray-600">Conexão</p>
              <p className="text-2xl font-bold">
                {redisInfo.connected ? (
                  <span className="text-green-600">✅ Conectado</span>
                ) : (
                  <span className="text-red-600">❌ Desconectado</span>
                )}
              </p>
            </div>
            <div className="bg-gray-50 p-4 rounded-lg">
              <p className="text-sm text-gray-600">Memória Usada</p>
              <p className="text-2xl font-bold text-blue-600">{redisInfo.memory}</p>
            </div>
            <div className="bg-gray-50 p-4 rounded-lg">
              <p className="text-sm text-gray-600">Clientes Conectados</p>
              <p className="text-2xl font-bold text-purple-600">{redisInfo.clients}</p>
            </div>
          </div>
        </div>
      )}

      {/* Queues Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {queuesHealth.map((queue) => (
          <div
            key={queue.name}
            className={`rounded-lg shadow-lg p-6 border-l-8 ${getStatusColor(queue.status)}`}
          >
            <div className="flex items-start justify-between mb-4">
              <div className="flex items-center gap-3">
                <span className="text-4xl">{getQueueIcon(queue.name)}</span>
                <div>
                  <h3 className="text-xl font-bold">{getQueueLabel(queue.name)}</h3>
                  <p className="text-sm font-semibold mt-1">{queue.message}</p>
                </div>
              </div>
              <span className="text-3xl">{getStatusIcon(queue.status)}</span>
            </div>

            <div className="grid grid-cols-3 gap-3 mb-4">
              <div className="bg-white bg-opacity-50 p-3 rounded">
                <p className="text-xs text-gray-700 font-semibold">Ativos</p>
                <p className="text-2xl font-bold text-blue-600">{queue.metrics.active}</p>
              </div>
              <div className="bg-white bg-opacity-50 p-3 rounded">
                <p className="text-xs text-gray-700 font-semibold">Aguardando</p>
                <p className="text-2xl font-bold text-yellow-600">{queue.metrics.waiting}</p>
              </div>
              <div className="bg-white bg-opacity-50 p-3 rounded">
                <p className="text-xs text-gray-700 font-semibold">Falhados</p>
                <p className="text-2xl font-bold text-red-600">{queue.metrics.failed}</p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 mb-4 text-sm">
              <div className="bg-white bg-opacity-50 p-2 rounded">
                <p className="text-xs text-gray-700 font-semibold">Atrasados</p>
                <p className="text-lg font-bold text-orange-600">{queue.metrics.delayed}</p>
              </div>
              <div className="bg-white bg-opacity-50 p-2 rounded">
                <p className="text-xs text-gray-700 font-semibold">Completados</p>
                <p className="text-lg font-bold text-green-600">{queue.metrics.completed}</p>
              </div>
            </div>

            {queue.metrics.paused && (
              <div className="bg-red-500 text-white p-3 rounded-lg mb-4 font-bold text-center animate-pulse">
                ⚠️ FILA PAUSADA
              </div>
            )}

            <div className="grid grid-cols-3 gap-2">
              {queue.metrics.failed > 0 && (
                <button
                  onClick={() => loadFailedJobs(queue.name)}
                  className="bg-red-500 text-white px-3 py-2 rounded hover:bg-red-600 text-xs font-semibold transition-all"
                >
                  📋 Ver Falhas
                </button>
              )}
              {queue.metrics.paused ? (
                <button
                  onClick={() => handleResumeQueue(queue.name)}
                  className="bg-green-500 text-white px-3 py-2 rounded hover:bg-green-600 text-xs font-semibold transition-all"
                >
                  ▶️ Retomar
                </button>
              ) : (
                <button
                  onClick={() => handlePauseQueue(queue.name)}
                  className="bg-orange-500 text-white px-3 py-2 rounded hover:bg-orange-600 text-xs font-semibold transition-all"
                >
                  ⏸️ Pausar
                </button>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Modal de Jobs Falhados */}
      {showFailedModal && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-lg shadow-2xl max-w-5xl w-full max-h-[90vh] overflow-y-auto">
            <div className="p-6 border-b flex items-center justify-between">
              <h2 className="text-2xl font-bold text-gray-800">
                Jobs Falhados - {selectedQueue}
              </h2>
              <button
                onClick={() => setShowFailedModal(false)}
                className="text-gray-500 hover:text-gray-700 text-2xl font-bold"
              >
                ✕
              </button>
            </div>

            <div className="p-6">
              {failedJobs.length === 0 ? (
                <p className="text-center text-gray-500 py-8">Nenhum job falhado</p>
              ) : (
                <>
                  <div className="mb-4 flex justify-between items-center">
                    <p className="text-sm text-gray-600">
                      Total: <strong>{failedJobs.length}</strong> jobs falhados
                    </p>
                    <button
                      onClick={() => selectedQueue && handleClearFailed(selectedQueue)}
                      className="bg-red-600 text-white px-4 py-2 rounded hover:bg-red-700 text-sm font-semibold"
                    >
                      🗑️ Limpar Todos
                    </button>
                  </div>

                  <div className="space-y-4">
                    {failedJobs.map((job) => (
                      <div key={job.id} className="bg-red-50 border-2 border-red-200 rounded-lg p-4">
                        <div className="flex items-start justify-between mb-2">
                          <div>
                            <p className="font-bold text-gray-800">Job ID: {job.id}</p>
                            <p className="text-sm text-gray-600">
                              Tentativas: {job.attemptsMade} | {new Date(job.timestamp).toLocaleString()}
                            </p>
                          </div>
                          <button
                            onClick={() => selectedQueue && handleRetryJob(selectedQueue, job.id)}
                            className="bg-blue-500 text-white px-4 py-2 rounded hover:bg-blue-600 text-sm font-semibold"
                          >
                            🔄 Reprocessar
                          </button>
                        </div>
                        <div className="bg-white p-3 rounded mt-2">
                          <p className="text-sm font-semibold text-red-600 mb-1">Erro:</p>
                          <p className="text-sm text-gray-800 font-mono">{job.failedReason}</p>
                        </div>
                        <details className="mt-2">
                          <summary className="text-sm font-semibold text-gray-700 cursor-pointer hover:text-gray-900">
                            Ver Dados do Job
                          </summary>
                          <pre className="bg-gray-100 p-3 rounded mt-2 text-xs overflow-x-auto">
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
