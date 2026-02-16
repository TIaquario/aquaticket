import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts';
import { useAuth } from '../contexts/AuthContext';
import { QueuesMonitor } from '../components/QueuesMonitor';

interface DashboardMetrics {
  visitantesAtuais: number;
  capacidadeMaxima: number;
  percentualOcupacao: number;
  vendasHoje: {
    total: number;
    quantidade: number;
  };
  vendasOnline: {
    total: number;
    quantidade: number;
  };
  vendasFisica: {
    total: number;
    quantidade: number;
  };
  vendasPorHora: Array<{
    hora: number;
    total: number;
    quantidade: number;
  }>;
  vendasPausadas: boolean;
}

interface MovimentacaoFiscal {
  id: string;
  orderId: string;
  status: string;
  contingencia: boolean;
  errorLog: string | null;
  createdAt: string;
  order: {
    id: string;
    total: number;
    createdAt: string;
  };
}

interface FiscalStatus {
  movimentacoes: MovimentacaoFiscal[];
  summary: {
    total: number;
    contingencia: number;
    falha: number;
    enviado: number;
    processando: number;
  };
}

export function Admin() {
  const { token } = useAuth();
  const [metrics, setMetrics] = useState<DashboardMetrics | null>(null);
  const [fiscalStatus, setFiscalStatus] = useState<FiscalStatus | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isToggling, setIsToggling] = useState(false);
  const [capacidadeInput, setCapacidadeInput] = useState('');

  const fetchData = async () => {
    if (!token) return;
    try {
      const [metricsRes, fiscalRes] = await Promise.all([
        fetch('http://localhost:3000/dashboard/metrics', {
          headers: { Authorization: `Bearer ${token}` }
        }),
        fetch('http://localhost:3000/fiscal/status', {
          headers: { Authorization: `Bearer ${token}` }
        })
      ]);

      if (!metricsRes.ok) {
        throw new Error(`Erro ao buscar métricas: ${metricsRes.status}`);
      }
      if (!fiscalRes.ok) {
        throw new Error(`Erro ao buscar status fiscal: ${fiscalRes.status}`);
      }

      const metricsData = await metricsRes.json();
      const fiscalData = await fiscalRes.json();

      setMetrics(metricsData);
      setFiscalStatus(fiscalData);
      if (metricsData?.capacidadeMaxima) {
        setCapacidadeInput(metricsData.capacidadeMaxima.toString());
      }
    } catch (error) {
      console.error('Erro ao buscar dados:', error);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (token) {
      fetchData();
      const interval = setInterval(fetchData, 10000);
      return () => clearInterval(interval);
    }
  }, [token]);

  const handleToggleVendas = async () => {
    if (!metrics || !token) return;
    setIsToggling(true);
    try {
      const response = await fetch('http://localhost:3000/dashboard/toggle-vendas', {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ pausar: !metrics.vendasPausadas })
      });
      if (response.ok) {
        await fetchData();
      }
    } catch (error) {
      console.error('Erro ao alterar status de vendas:', error);
    } finally {
      setIsToggling(false);
    }
  };

  const handleUpdateCapacidade = async () => {
    if (!token) return;
    const capacidade = parseInt(capacidadeInput);
    if (!capacidade || capacidade <= 0) {
      alert('Capacidade inválida');
      return;
    }
    try {
      const response = await fetch('http://localhost:3000/dashboard/capacidade', {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ capacidade })
      });
      if (response.ok) {
        await fetchData();
        alert('Capacidade atualizada com sucesso');
      }
    } catch (error) {
      console.error('Erro ao atualizar capacidade:', error);
    }
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-gray-100 flex items-center justify-center">
        <p className="text-xl text-gray-600">Carregando...</p>
      </div>
    );
  }

  if (!metrics || !fiscalStatus) {
    return (
      <div className="min-h-screen bg-gray-100 flex items-center justify-center">
        <p className="text-xl text-red-600">Erro ao carregar dados</p>
      </div>
    );
  }

  const vendasPorHoraChart = Array.from({ length: 24 }, (_, i) => {
    const horaData = metrics?.vendasPorHora?.find(v => v.hora === i);
    return {
      hora: `${i}h`,
      total: horaData?.total || 0,
      quantidade: horaData?.quantidade || 0
    };
  });

  const getStatusColor = (percentual: number) => {
    if (percentual >= 90) return 'bg-red-500';
    if (percentual >= 70) return 'bg-yellow-500';
    return 'bg-green-500';
  };

  return (
    <div className="min-h-screen bg-gray-100">
      {/* Header da página */}
      <div className="bg-white shadow-md p-6 mb-6">
        <div className="flex items-center gap-3">
          <span className="text-3xl">📈</span>
          <div>
            <h1 className="text-2xl font-bold text-gray-800">Dashboard - Gerenciamento</h1>
            <p className="text-gray-600">Visão geral do sistema e controles</p>
          </div>
        </div>
      </div>

      <main className="p-6 space-y-6">
        {/* Monitoramento de Filas BullMQ */}
        <QueuesMonitor />

        <div className="bg-white p-6 rounded-lg shadow-lg">
          <h2 className="text-xl font-semibold mb-4 text-gray-700">Gerenciamento</h2>
          <div className="flex gap-4">
            <Link to="/users" className="bg-blue-600 text-white px-6 py-3 rounded-lg hover:bg-blue-700 font-bold inline-block">
              Gerenciar Usuários
            </Link>
            <Link to="/cortesia" className="bg-purple-600 text-white px-6 py-3 rounded-lg hover:bg-purple-700 font-bold inline-block">
              Gerar Cortesias
            </Link>
            <Link to="/relatorio/cortesias" className="bg-green-600 text-white px-6 py-3 rounded-lg hover:bg-green-700 font-bold inline-block">
              Relatório de Cortesias
            </Link>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className={`${getStatusColor(metrics.percentualOcupacao)} text-white p-6 rounded-lg shadow-lg`}>
            <h2 className="text-xl font-semibold mb-2">Ocupação do Aquário</h2>
            <p className="text-4xl font-bold">{metrics.percentualOcupacao}%</p>
            <p className="mt-2">{metrics.visitantesAtuais} / {metrics.capacidadeMaxima} visitantes</p>
            <div className="mt-4 flex gap-2">
              <input
                type="number"
                value={capacidadeInput}
                onChange={(e) => setCapacidadeInput(e.target.value)}
                className="px-2 py-1 rounded text-black w-24"
                placeholder="Capacidade"
              />
              <button
                onClick={handleUpdateCapacidade}
                className="bg-white text-blue-600 px-3 py-1 rounded text-sm hover:bg-gray-100"
              >
                Atualizar
              </button>
            </div>
          </div>

          <div className="bg-white p-6 rounded-lg shadow-lg">
            <h2 className="text-xl font-semibold mb-2 text-gray-700">Vendas do Dia</h2>
            <p className="text-4xl font-bold text-green-600">R$ {metrics.vendasHoje.total.toFixed(2)}</p>
            <p className="mt-2 text-gray-600">{metrics.vendasHoje.quantidade} vendas realizadas</p>
          </div>

          <div className="bg-white p-6 rounded-lg shadow-lg">
            <h2 className="text-xl font-semibold mb-2 text-gray-700">Controle de Vendas</h2>
            <p className="mb-4 text-gray-600">
              Status: <span className={`font-bold ${metrics.vendasPausadas ? 'text-red-600' : 'text-green-600'}`}>
                {metrics.vendasPausadas ? 'PAUSADAS' : 'ATIVAS'}
              </span>
            </p>
            <button
              onClick={handleToggleVendas}
              disabled={isToggling}
              className={`w-full py-2 rounded font-bold text-white ${
                metrics.vendasPausadas 
                  ? 'bg-green-500 hover:bg-green-600' 
                  : 'bg-red-500 hover:bg-red-600'
              } disabled:bg-gray-400`}
            >
              {isToggling ? 'Processando...' : (metrics.vendasPausadas ? 'Retomar Vendas' : 'Pausar Vendas')}
            </button>
          </div>
        </div>

        {/* Card de Vendas Online vs Física */}
        <div className="bg-white p-6 rounded-lg shadow-lg">
          <h2 className="text-xl font-semibold mb-4 text-gray-700">Origem das Vendas (Hoje)</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="bg-blue-50 p-4 rounded-lg border-2 border-blue-200">
              <div className="flex items-center justify-between mb-2">
                <span className="text-2xl">🌐</span>
                <span className="text-xs font-semibold text-blue-700 bg-blue-200 px-2 py-1 rounded">ONLINE</span>
              </div>
              <p className="text-3xl font-bold text-blue-700">R$ {metrics.vendasOnline.total.toFixed(2)}</p>
              <p className="text-sm text-blue-600 mt-1">{metrics.vendasOnline.quantidade} vendas</p>
            </div>
            <div className="bg-purple-50 p-4 rounded-lg border-2 border-purple-200">
              <div className="flex items-center justify-between mb-2">
                <span className="text-2xl">🏪</span>
                <span className="text-xs font-semibold text-purple-700 bg-purple-200 px-2 py-1 rounded">FÍSICA</span>
              </div>
              <p className="text-3xl font-bold text-purple-700">R$ {metrics.vendasFisica.total.toFixed(2)}</p>
              <p className="text-sm text-purple-600 mt-1">{metrics.vendasFisica.quantidade} vendas</p>
            </div>
          </div>
        </div>

        <div className="bg-white p-6 rounded-lg shadow-lg">
          <h2 className="text-xl font-semibold mb-4 text-gray-700">Vendas por Hora</h2>
          <ResponsiveContainer width="100%" height={300}>
            <BarChart data={vendasPorHoraChart}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="hora" />
              <YAxis />
              <Tooltip />
              <Legend />
              <Bar dataKey="total" fill="#3b82f6" name="Valor Total (R$)" />
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="bg-white p-6 rounded-lg shadow-lg">
          <h2 className="text-xl font-semibold mb-4 text-gray-700">Status Fiscal - SEFAZ</h2>
          
          <div className="grid grid-cols-5 gap-4 mb-4">
            <div className="bg-blue-100 p-3 rounded text-center">
              <p className="text-sm text-gray-600">Total</p>
              <p className="text-2xl font-bold text-blue-600">{fiscalStatus.summary.total}</p>
            </div>
            <div className="bg-green-100 p-3 rounded text-center">
              <p className="text-sm text-gray-600">Enviado</p>
              <p className="text-2xl font-bold text-green-600">{fiscalStatus.summary.enviado}</p>
            </div>
            <div className="bg-yellow-100 p-3 rounded text-center">
              <p className="text-sm text-gray-600">Processando</p>
              <p className="text-2xl font-bold text-yellow-600">{fiscalStatus.summary.processando}</p>
            </div>
            <div className="bg-orange-100 p-3 rounded text-center">
              <p className="text-sm text-gray-600">Contingência</p>
              <p className="text-2xl font-bold text-orange-600">{fiscalStatus.summary.contingencia}</p>
            </div>
            <div className="bg-red-100 p-3 rounded text-center">
              <p className="text-sm text-gray-600">Falha</p>
              <p className="text-2xl font-bold text-red-600">{fiscalStatus.summary.falha}</p>
            </div>
          </div>

          <div className="max-h-96 overflow-y-auto">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 sticky top-0">
                <tr>
                  <th className="px-4 py-2 text-left">Data</th>
                  <th className="px-4 py-2 text-left">Pedido</th>
                  <th className="px-4 py-2 text-left">Status</th>
                  <th className="px-4 py-2 text-left">Valor</th>
                  <th className="px-4 py-2 text-left">Erro</th>
                </tr>
              </thead>
              <tbody>
                {fiscalStatus.movimentacoes.map((mov) => (
                  <tr 
                    key={mov.id} 
                    className={`border-b ${
                      mov.contingencia ? 'bg-orange-50' : mov.status === 'FALHA' ? 'bg-red-50' : ''
                    }`}
                  >
                    <td className="px-4 py-2">
                      {new Date(mov.createdAt).toLocaleString('pt-BR')}
                    </td>
                    <td className="px-4 py-2 font-mono text-xs">{mov.orderId.slice(0, 8)}...</td>
                    <td className="px-4 py-2">
                      <span className={`px-2 py-1 rounded text-xs font-semibold ${
                        mov.status === 'ENVIADO' ? 'bg-green-100 text-green-800' :
                        mov.status === 'PROCESSANDO' ? 'bg-yellow-100 text-yellow-800' :
                        mov.status === 'FALHA' ? 'bg-red-100 text-red-800' :
                        'bg-gray-100 text-gray-800'
                      }`}>
                        {mov.status}
                      </span>
                      {mov.contingencia && (
                        <span className="ml-2 px-2 py-1 rounded text-xs font-semibold bg-orange-100 text-orange-800">
                          CONTINGÊNCIA
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-2">R$ {mov.order.total.toFixed(2)}</td>
                    <td className="px-4 py-2 text-xs text-red-600 max-w-xs truncate">
                      {mov.errorLog || '-'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </main>
    </div>
  );
}
