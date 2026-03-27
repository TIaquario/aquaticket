import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { API_BASE_URL } from '../lib/apiBase';

type Health = 'HEALTHY' | 'WARNING' | 'CRITICAL' | 'UNKNOWN';
type ModuleView = 'executivo' | 'infra' | 'operacao' | 'financeiro';

interface OverviewData {
  generatedAt: string;
  platform: {
    api: { status: Health; detail: string };
    database: { status: Health; detail: string };
    redis: { status: Health; detail: string };
    queues: { status: Health; detail: string };
  };
  operations: {
    caixasAbertos: number;
    caixasAbertosDetalhes: Array<{
      caixaId: string;
      userId: string;
      operatorName: string;
      operatorEmail: string;
      openedAt: string;
    }>;
    vendasPausadas: boolean;
    activeApiKeys: number;
    usersActive: number;
  };
  financeiro: {
    scheduler: {
      enabled: boolean;
      scheduleLocal: string;
      nextRunAt: string | null;
    };
    snapshotsLast30Days: number;
    reconciliationStatus: Health;
  };
}

const card = 'bg-white rounded-xl shadow-md border border-gray-100 p-6 space-y-4';

const healthClass = (status: Health) => {
  if (status === 'HEALTHY') return 'bg-green-100 text-green-800';
  if (status === 'WARNING') return 'bg-yellow-100 text-yellow-800';
  if (status === 'CRITICAL') return 'bg-red-100 text-red-800';
  return 'bg-gray-100 text-gray-700';
};

const healthLabel = (status: Health) => {
  if (status === 'HEALTHY') return 'Saudável';
  if (status === 'WARNING') return 'Atenção';
  if (status === 'CRITICAL') return 'Crítico';
  return 'Indefinido';
};

export function GestaoModulos() {
  const { token } = useAuth();
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<OverviewData | null>(null);
  const [error, setError] = useState<string>('');
  const [overviewUnavailable, setOverviewUnavailable] = useState(false);
  const [activeView, setActiveView] = useState<ModuleView>('executivo');

  const fetchOverview = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`${API_BASE_URL}/system/modules/overview`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 404) {
        setOverviewUnavailable(true);
        setData(null);
        return;
      }
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Falha ao carregar visão de módulos');
      setOverviewUnavailable(false);
      setData(json);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erro inesperado');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    fetchOverview().catch(() => undefined);
  }, [fetchOverview]);

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-800">Central de Módulos ERP/PDV</h1>
          <p className="text-sm text-gray-500">Visão executiva da plataforma com status operacional.</p>
        </div>
        <button
          onClick={fetchOverview}
          disabled={loading}
          className="bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700 disabled:opacity-60 text-sm font-semibold"
        >
          {loading ? 'Atualizando...' : 'Atualizar'}
        </button>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 text-red-800 px-4 py-3 text-sm">
          {error}
        </div>
      )}

      {overviewUnavailable && (
        <div className="rounded-lg border border-yellow-200 bg-yellow-50 text-yellow-800 px-4 py-3 text-sm">
          Endpoint `GET /system/modules/overview` não encontrado no backend atual (404). Reinicie o backend para carregar as rotas novas.
        </div>
      )}

      {data && (
        <>
          <section className={card}>
            <div className="flex flex-wrap gap-2">
              {[
                { id: 'executivo', label: 'Visão Executiva' },
                { id: 'infra', label: 'Infraestrutura' },
                { id: 'operacao', label: 'Operação' },
                { id: 'financeiro', label: 'Financeiro' },
              ].map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => setActiveView(tab.id as ModuleView)}
                  className={`px-4 py-2 rounded-lg text-sm font-semibold border transition-all ${
                    activeView === tab.id
                      ? 'bg-blue-600 text-white border-blue-600'
                      : 'bg-gray-50 text-gray-700 border-gray-300 hover:bg-gray-100'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 md:grid-cols-5 gap-3 text-sm">
              <div className="rounded-lg border border-gray-200 bg-gray-50 p-3">
                <p className="text-gray-500">API</p>
                <span className={`inline-block mt-1 px-2 py-1 rounded text-xs font-semibold ${healthClass(data.platform.api.status)}`}>
                    {healthLabel(data.platform.api.status)}
                </span>
              </div>
              <div className="rounded-lg border border-gray-200 bg-gray-50 p-3">
                <p className="text-gray-500">Database</p>
                <span className={`inline-block mt-1 px-2 py-1 rounded text-xs font-semibold ${healthClass(data.platform.database.status)}`}>
                    {healthLabel(data.platform.database.status)}
                </span>
              </div>
              <div className="rounded-lg border border-gray-200 bg-gray-50 p-3">
                <p className="text-gray-500">Redis</p>
                <span className={`inline-block mt-1 px-2 py-1 rounded text-xs font-semibold ${healthClass(data.platform.redis.status)}`}>
                    {healthLabel(data.platform.redis.status)}
                </span>
              </div>
              <div className="rounded-lg border border-gray-200 bg-gray-50 p-3">
                <p className="text-gray-500">Filas</p>
                <span className={`inline-block mt-1 px-2 py-1 rounded text-xs font-semibold ${healthClass(data.platform.queues.status)}`}>
                    {healthLabel(data.platform.queues.status)}
                </span>
              </div>
              <div className="rounded-lg border border-gray-200 bg-gray-50 p-3">
                <p className="text-gray-500">Conciliação</p>
                <span className={`inline-block mt-1 px-2 py-1 rounded text-xs font-semibold ${healthClass(data.financeiro.reconciliationStatus)}`}>
                    {healthLabel(data.financeiro.reconciliationStatus)}
                </span>
              </div>
            </div>
          </section>

          {(activeView === 'executivo' || activeView === 'infra') && (
          <section className={card}>
            <h2 className="text-lg font-semibold text-gray-800">Infraestrutura</h2>
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-sm">
              {[
                ['API', data.platform.api.status, data.platform.api.detail],
                ['Banco de dados', data.platform.database.status, data.platform.database.detail],
                ['Redis', data.platform.redis.status, data.platform.redis.detail],
                ['Filas', data.platform.queues.status, data.platform.queues.detail],
              ].map(([name, status, detail]) => (
                <div key={String(name)} className="rounded-lg border border-gray-200 bg-gray-50 p-3">
                  <p className="text-gray-500">{name}</p>
                  <span className={`inline-block mt-1 px-2 py-1 rounded text-xs font-semibold ${healthClass(status as Health)}`}>
                    {healthLabel(status as Health)}
                  </span>
                  <p className="text-xs text-gray-600 mt-2">{detail}</p>
                </div>
              ))}
            </div>
          </section>
          )}

          {(activeView === 'executivo' || activeView === 'operacao') && (
          <section className={card}>
            <h2 className="text-lg font-semibold text-gray-800">Operação</h2>
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-sm">
              <div className="rounded-lg border border-gray-200 bg-gray-50 p-3">
                <p className="text-gray-500">Caixas abertos</p>
                <p className="font-bold text-gray-800">{data.operations.caixasAbertos}</p>
              </div>
              <div className="rounded-lg border border-gray-200 bg-gray-50 p-3">
                <p className="text-gray-500">Vendas pausadas</p>
                <p className={`font-bold ${data.operations.vendasPausadas ? 'text-red-700' : 'text-green-700'}`}>
                  {data.operations.vendasPausadas ? 'Sim' : 'Não'}
                </p>
              </div>
              <div className="rounded-lg border border-gray-200 bg-gray-50 p-3">
                <p className="text-gray-500">API keys ativas</p>
                <p className="font-bold text-gray-800">{data.operations.activeApiKeys}</p>
              </div>
              <div className="rounded-lg border border-gray-200 bg-gray-50 p-3">
                <p className="text-gray-500">Usuários ativos</p>
                <p className="font-bold text-gray-800">{data.operations.usersActive}</p>
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-semibold text-slate-800">Caixas abertos agora</h3>
                  <p className="text-xs text-slate-500">
                    Veja qual operador está com o caixa aberto e desde quando a sessão foi iniciada.
                  </p>
                </div>
                <span className="rounded-full bg-slate-900 px-3 py-1 text-xs font-semibold text-white">
                  {data.operations.caixasAbertos} aberto(s)
                </span>
              </div>

              {data.operations.caixasAbertosDetalhes.length === 0 ? (
                <div className="mt-3 rounded-lg border border-dashed border-slate-300 bg-white px-4 py-3 text-sm text-slate-600">
                  Nenhum caixa aberto no momento.
                </div>
              ) : (
                <div className="mt-3 space-y-2">
                  {data.operations.caixasAbertosDetalhes.map((caixa) => (
                    <div
                      key={caixa.caixaId}
                      className="flex flex-col gap-2 rounded-lg border border-slate-200 bg-white px-4 py-3 md:flex-row md:items-center md:justify-between"
                    >
                      <div>
                        <p className="text-sm font-semibold text-slate-900">{caixa.operatorName}</p>
                        <p className="text-xs text-slate-500">{caixa.operatorEmail}</p>
                      </div>
                      <div className="flex flex-col gap-2 text-sm text-slate-700 md:items-end">
                        <div>
                          <span className="font-medium">Abertura:</span>{' '}
                          {new Date(caixa.openedAt).toLocaleString('pt-BR')}
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            window.location.href = '/fechamento-caixa';
                          }}
                          className="inline-flex items-center justify-center rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100"
                        >
                          Ir para Caixa
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
          )}

          {(activeView === 'executivo' || activeView === 'financeiro') && (
          <section className={card}>
            <h2 className="text-lg font-semibold text-gray-800">Financeiro</h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-sm">
              <div className="rounded-lg border border-gray-200 bg-gray-50 p-3">
                <p className="text-gray-500">Scheduler DRE</p>
                <p className={`font-bold ${data.financeiro.scheduler.enabled ? 'text-green-700' : 'text-red-700'}`}>
                  {data.financeiro.scheduler.enabled ? 'Ativo' : 'Desativado'}
                </p>
                <p className="text-xs text-gray-600 mt-1">Horário: {data.financeiro.scheduler.scheduleLocal}</p>
                <p className="text-xs text-gray-600">Próxima: {data.financeiro.scheduler.nextRunAt ? new Date(data.financeiro.scheduler.nextRunAt).toLocaleString('pt-BR') : '-'}</p>
              </div>
              <div className="rounded-lg border border-gray-200 bg-gray-50 p-3">
                <p className="text-gray-500">Snapshots DRE (30 dias)</p>
                <p className="font-bold text-gray-800">{data.financeiro.snapshotsLast30Days}</p>
              </div>
              <div className="rounded-lg border border-gray-200 bg-gray-50 p-3">
                <p className="text-gray-500">Conciliação financeira</p>
                <span className={`inline-block mt-1 px-2 py-1 rounded text-xs font-semibold ${healthClass(data.financeiro.reconciliationStatus)}`}>
                  {healthLabel(data.financeiro.reconciliationStatus)}
                </span>
              </div>
            </div>
            <p className="text-xs text-gray-500">
              Atualizado em: {new Date(data.generatedAt).toLocaleString('pt-BR')}
            </p>
          </section>
          )}
        </>
      )}
    </div>
  );
}




