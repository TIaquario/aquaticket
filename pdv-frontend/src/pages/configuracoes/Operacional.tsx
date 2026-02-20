import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';

interface OperationalSettings {
  openingTime: string;
  closingTime: string;
  enableTimeSlots: boolean;
  slotDurationMinutes: number;
  slotCapacity: number;
  maxOverallCapacity: number;
}

type Notice = { type: 'success' | 'error'; text: string } | null;
type OperacionalTab = 'horarios' | 'capacidade';

const defaults: OperationalSettings = {
  openingTime: '09:00',
  closingTime: '22:00',
  enableTimeSlots: false,
  slotDurationMinutes: 60,
  slotCapacity: 100,
  maxOverallCapacity: 500,
};

const card =
  'bg-white rounded-xl shadow-md border border-gray-100 p-6 space-y-5';
const input =
  'w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 outline-none';
const label = 'block text-sm font-medium text-gray-700 mb-1';

export function Operacional() {
  const { token } = useAuth();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [activeTab, setActiveTab] = useState<OperacionalTab>('horarios');
  const [data, setData] = useState<OperationalSettings>(defaults);
  const [notice, setNotice] = useState<Notice>(null);

  const api = 'http://localhost:3000';
  const authHeaders = useMemo<Record<string, string> | null>(
    () => (token ? { Authorization: `Bearer ${token}` } : null),
    [token]
  );

  const getErrorMessage = (error: unknown) =>
    error instanceof Error ? error.message : 'Erro inesperado';

  const notify = (type: 'success' | 'error', text: string) => {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 4000);
  };

  useEffect(() => {
    const load = async () => {
      if (!token) return;
      setLoading(true);
      try {
        const res = await fetch(`${api}/api/settings/operational`, { headers: authHeaders ?? undefined });
        if (res.ok) {
          const json = await res.json();
          setData({ ...defaults, ...json });
        }
      } catch (error) {
        console.error('Erro ao carregar operacional:', error);
        notify('error', 'Falha ao carregar configuracoes operacionais.');
      } finally {
        setLoading(false);
      }
    };

    load();
  }, [token, authHeaders]);

  const validate = () => {
    if (data.slotDurationMinutes < 5) return 'Duracao do slot deve ser >= 5 minutos.';
    if (data.slotCapacity < 1) return 'Capacidade por slot deve ser >= 1.';
    if (data.maxOverallCapacity < 1) return 'Capacidade maxima total deve ser >= 1.';
    if (data.slotCapacity > data.maxOverallCapacity) {
      return 'Capacidade por slot não pode ser maior que capacidade máxima total.';
    }
    if (data.openingTime >= data.closingTime) {
      return 'Horario de abertura deve ser menor que horario de fechamento.';
    }
    return null;
  };

  const save = async () => {
    if (!token) return;
    const validation = validate();
    if (validation) {
      notify('error', validation);
      return;
    }

    setSaving(true);
    try {
      const res = await fetch(`${api}/api/settings/operational`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(authHeaders ?? {}),
        },
        body: JSON.stringify(data),
      });

      const json = await res.json().catch(() => null);
      if (!res.ok) throw new Error(json?.error || 'Falha ao salvar operacional');
      notify('success', 'Configurações operacionais salvas com sucesso.');
    } catch (error: unknown) {
      notify('error', `Erro ao salvar operacional: ${getErrorMessage(error)}`);
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <div className="p-6 text-gray-600">Carregando configuracoes operacionais...</div>;

  return (
    <div className="p-6 space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-800">Configurações Operacionais</h1>
        <p className="text-sm text-gray-500 mt-1">
          Defina janelas de funcionamento, lotacao e estrategia de entrada.
        </p>
      </div>

      {notice && (
        <div
          className={`rounded-lg px-4 py-3 text-sm font-medium ${
            notice.type === 'success'
              ? 'bg-green-50 text-green-800 border border-green-200'
              : 'bg-red-50 text-red-800 border border-red-200'
          }`}
        >
          {notice.text}
        </div>
      )}

      <section className={card}>
        <div className="flex flex-wrap gap-2">
          {[
            { id: 'horarios', label: 'Horários e Regras' },
            { id: 'capacidade', label: 'Capacidade e Slots' },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as OperacionalTab)}
              className={`px-4 py-2 rounded-lg text-sm font-semibold border ${
                activeTab === tab.id
                  ? 'bg-slate-800 text-white border-slate-800'
                  : 'bg-white text-gray-700 border-gray-300 hover:bg-gray-50'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </section>

      <section className={card}>
        {activeTab === 'horarios' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className={label}>Abertura</label>
            <input type="time" className={input} value={data.openingTime} onChange={(e) => setData({ ...data, openingTime: e.target.value })} />
          </div>
          <div>
            <label className={label}>Fechamento</label>
            <input type="time" className={input} value={data.closingTime} onChange={(e) => setData({ ...data, closingTime: e.target.value })} />
          </div>
          <label className="flex items-center gap-2 mt-7 text-sm font-medium text-gray-700">
            <input type="checkbox" checked={data.enableTimeSlots} onChange={(e) => setData({ ...data, enableTimeSlots: e.target.checked })} />
            Habilitar controle por slots
          </label>
        </div>
        )}

        {activeTab === 'capacidade' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className={label}>Duracao do slot (min)</label>
            <input type="number" min={5} className={input} value={data.slotDurationMinutes} onChange={(e) => setData({ ...data, slotDurationMinutes: Number(e.target.value) })} />
          </div>
          <div>
            <label className={label}>Capacidade por slot</label>
            <input type="number" min={1} className={input} value={data.slotCapacity} onChange={(e) => setData({ ...data, slotCapacity: Number(e.target.value) })} />
          </div>
          <div>
            <label className={label}>Capacidade maxima total</label>
            <input type="number" min={1} className={input} value={data.maxOverallCapacity} onChange={(e) => setData({ ...data, maxOverallCapacity: Number(e.target.value) })} />
          </div>
        </div>
        )}

        <div className="rounded-lg bg-blue-50 border border-blue-200 px-4 py-3 text-sm text-blue-800">
          Recomendacao: mantenha margem de seguranca entre capacidade maxima total e capacidade efetiva de visita.
        </div>

        <div className="flex justify-end">
          <button
            onClick={save}
            disabled={saving}
            className="bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700 disabled:opacity-60 text-sm font-semibold"
          >
            {saving ? 'Salvando...' : 'Salvar operacional'}
          </button>
        </div>
      </section>
    </div>
  );
}


