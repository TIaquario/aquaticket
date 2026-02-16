import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';

interface CortesiaItem {
  tipo: string;
  quantidade: number;
  ticketsGerados: number;
  usado: number;
}

interface Cortesia {
  id: string;
  data: string;
  items: CortesiaItem[];
  observacao: string;
  status: string;
}

interface RelatorioCortesias {
  total: number;
  totalIngressos: number;
  totalUsados: number;
  totalPendentes: number;
  cortesias: Cortesia[];
}

export function RelatorioCortesias() {
  const { token } = useAuth();
  const [relatorio, setRelatorio] = useState<RelatorioCortesias | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [filtro, setFiltro] = useState<'todos' | 'usados' | 'pendentes'>('todos');

  useEffect(() => {
    if (token) {
      fetchRelatorio();
    }
  }, [token]);

  const fetchRelatorio = async () => {
    if (!token) return;
    try {
      const response = await fetch('http://localhost:3000/relatorio/cortesias', {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await response.json();
      setRelatorio(data);
    } catch (error) {
      console.error('Erro ao buscar relatório:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const cortesiasFiltradas = relatorio?.cortesias.filter(c => {
    const totalUsados = c.items.reduce((sum, i) => sum + i.usado, 0);
    const totalIngressos = c.items.reduce((sum, i) => sum + i.ticketsGerados, 0);

    if (filtro === 'usados') return totalUsados === totalIngressos;
    if (filtro === 'pendentes') return totalUsados < totalIngressos;
    return true;
  }) || [];

  if (isLoading) {
    return (
      <div className="min-h-screen bg-gray-100 flex items-center justify-center">
        <div className="text-2xl text-gray-600">Carregando relatório...</div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-100">
      <div className="bg-white shadow-md p-6 mb-6">
        <div className="flex items-center gap-3">
          <span className="text-3xl">📊</span>
          <div>
            <h1 className="text-2xl font-bold text-gray-800">Relatório de Cortesias</h1>
            <p className="text-gray-600">Histórico de ingressos gratuitos</p>
          </div>
        </div>
      </div>

      <main className="p-6 max-w-7xl mx-auto space-y-6">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <div className="bg-white p-6 rounded-lg shadow">
            <h3 className="text-sm text-gray-600 mb-1">Total de Lotes</h3>
            <p className="text-3xl font-bold text-purple-600">{relatorio?.total || 0}</p>
          </div>
          <div className="bg-white p-6 rounded-lg shadow">
            <h3 className="text-sm text-gray-600 mb-1">Total de Ingressos</h3>
            <p className="text-3xl font-bold text-blue-600">{relatorio?.totalIngressos || 0}</p>
          </div>
          <div className="bg-white p-6 rounded-lg shadow">
            <h3 className="text-sm text-gray-600 mb-1">Já Usados</h3>
            <p className="text-3xl font-bold text-green-600">{relatorio?.totalUsados || 0}</p>
          </div>
          <div className="bg-white p-6 rounded-lg shadow">
            <h3 className="text-sm text-gray-600 mb-1">Pendentes</h3>
            <p className="text-3xl font-bold text-orange-600">{relatorio?.totalPendentes || 0}</p>
          </div>
        </div>

        <div className="bg-white p-6 rounded-lg shadow">
          <div className="flex justify-between items-center mb-4">
            <h2 className="text-xl font-semibold text-gray-700">Histórico de Cortesias</h2>
            <div className="flex gap-2">
              <button
                onClick={() => setFiltro('todos')}
                className={`px-4 py-2 rounded ${filtro === 'todos' ? 'bg-purple-600 text-white' : 'bg-gray-200 text-gray-700'}`}
              >
                Todos
              </button>
              <button
                onClick={() => setFiltro('pendentes')}
                className={`px-4 py-2 rounded ${filtro === 'pendentes' ? 'bg-orange-600 text-white' : 'bg-gray-200 text-gray-700'}`}
              >
                Pendentes
              </button>
              <button
                onClick={() => setFiltro('usados')}
                className={`px-4 py-2 rounded ${filtro === 'usados' ? 'bg-green-600 text-white' : 'bg-gray-200 text-gray-700'}`}
              >
                Usados
              </button>
            </div>
          </div>

          {cortesiasFiltradas.length === 0 ? (
            <div className="text-center py-12 text-gray-500">
              Nenhuma cortesia encontrada para este filtro.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-gray-50">
                  <tr>
                    <th className="px-4 py-3 text-left font-semibold">Data</th>
                    <th className="px-4 py-3 text-left font-semibold">Pedido</th>
                    <th className="px-4 py-3 text-left font-semibold">Tipo</th>
                    <th className="px-4 py-3 text-center font-semibold">Quantidade</th>
                    <th className="px-4 py-3 text-center font-semibold">Usados</th>
                    <th className="px-4 py-3 text-left font-semibold">Observação</th>
                    <th className="px-4 py-3 text-center font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-200">
                  {cortesiasFiltradas.map((cortesia) => {
                    const totalUsados = cortesia.items.reduce((sum, i) => sum + i.usado, 0);
                    const totalIngressos = cortesia.items.reduce((sum, i) => sum + i.ticketsGerados, 0);
                    const statusCor = totalUsados === totalIngressos ? 'text-green-600' : 'text-orange-600';

                    return (
                      <tr key={cortesia.id} className="hover:bg-gray-50">
                        <td className="px-4 py-3">
                          {new Date(cortesia.data).toLocaleDateString('pt-BR')}
                          <div className="text-xs text-gray-500">
                            {new Date(cortesia.data).toLocaleTimeString('pt-BR')}
                          </div>
                        </td>
                        <td className="px-4 py-3 font-mono text-xs">{cortesia.id.slice(0, 8)}...</td>
                        <td className="px-4 py-3">
                          {cortesia.items.map((item, idx) => (
                            <div key={idx} className="text-sm">{item.tipo}</div>
                          ))}
                        </td>
                        <td className="px-4 py-3 text-center font-semibold">
                          {totalIngressos}
                        </td>
                        <td className="px-4 py-3 text-center">
                          <span className={`font-semibold ${statusCor}`}>
                            {totalUsados}/{totalIngressos}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-gray-600 max-w-xs truncate">
                          {cortesia.observacao}
                        </td>
                        <td className="px-4 py-3 text-center">
                          {totalUsados === totalIngressos ? (
                            <span className="bg-green-100 text-green-800 px-2 py-1 rounded text-xs font-semibold">
                              Usado
                            </span>
                          ) : totalUsados > 0 ? (
                            <span className="bg-yellow-100 text-yellow-800 px-2 py-1 rounded text-xs font-semibold">
                              Parcial
                            </span>
                          ) : (
                            <span className="bg-orange-100 text-orange-800 px-2 py-1 rounded text-xs font-semibold">
                              Pendente
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
