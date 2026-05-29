import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { API_BASE_URL } from '../../lib/apiBase';
import { CenteredNotice } from '../../components/CenteredNotice';

interface OperationalSettings {
  openingTime: string;
  closingTime: string;
  openWeekDays: number[];
  pdvSalesEnabled: boolean;
  siteSalesEnabled: boolean;
  openWeekDaysPdv: number[];
  openWeekDaysSite: number[];
  pdvStartDate: string | null;
  pdvEndDate: string | null;
  siteStartDate: string | null;
  siteEndDate: string | null;
  blockedDatesPdv: string[];
  blockedDatesSite: string[];
  reportPdfDefaultTemplate: 'operational' | 'director';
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
  openWeekDays: [0, 1, 2, 3, 4, 5, 6],
  pdvSalesEnabled: true,
  siteSalesEnabled: true,
  openWeekDaysPdv: [0, 1, 2, 3, 4, 5, 6],
  openWeekDaysSite: [0, 1, 2, 3, 4, 5, 6],
  pdvStartDate: null,
  pdvEndDate: null,
  siteStartDate: null,
  siteEndDate: null,
  blockedDatesPdv: [],
  blockedDatesSite: [],
  reportPdfDefaultTemplate: 'director',
  enableTimeSlots: false,
  slotDurationMinutes: 60,
  slotCapacity: 100,
  maxOverallCapacity: 500,
};

const weekDays = [
  { value: 0, label: 'Domingo' },
  { value: 1, label: 'Segunda' },
  { value: 2, label: 'Terca' },
  { value: 3, label: 'Quarta' },
  { value: 4, label: 'Quinta' },
  { value: 5, label: 'Sexta' },
  { value: 6, label: 'Sabado' },
];

const card =
  'bg-white rounded-xl shadow-md border border-gray-100 p-4 md:p-6 space-y-5';
const input =
  'w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 outline-none';
const label = 'block text-sm font-medium text-gray-700 mb-1';

const toDateInput = (value: string | null | undefined): string => {
  if (!value) return '';
  const iso = new Date(value).toISOString();
  return iso.slice(0, 10);
};

export function Operacional() {
  const { token } = useAuth();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [activeTab, setActiveTab] = useState<OperacionalTab>('horarios');
  const [data, setData] = useState<OperationalSettings>(defaults);
  const [notice, setNotice] = useState<Notice>(null);
  const [newBlockedDatePdv, setNewBlockedDatePdv] = useState('');
  const [newBlockedDateSite, setNewBlockedDateSite] = useState('');

  const api = API_BASE_URL;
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
          setData({
            ...defaults,
            ...json,
            reportPdfDefaultTemplate:
              String(json?.reportPdfDefaultTemplate || 'director').toLowerCase() === 'operational'
                ? 'operational'
                : 'director',
            pdvStartDate: json?.pdvStartDate ? toDateInput(json.pdvStartDate) : null,
            pdvEndDate: json?.pdvEndDate ? toDateInput(json.pdvEndDate) : null,
            siteStartDate: json?.siteStartDate ? toDateInput(json.siteStartDate) : null,
            siteEndDate: json?.siteEndDate ? toDateInput(json.siteEndDate) : null,
          });
          window.localStorage.setItem(
            'report_pdf_default_template',
            String(json?.reportPdfDefaultTemplate || 'director').toLowerCase() === 'operational'
              ? 'operational'
              : 'director'
          );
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
    if (data.pdvSalesEnabled && (!Array.isArray(data.openWeekDaysPdv) || data.openWeekDaysPdv.length === 0)) {
      return 'Selecione ao menos um dia para o PDV.';
    }
    if (data.siteSalesEnabled && (!Array.isArray(data.openWeekDaysSite) || data.openWeekDaysSite.length === 0)) {
      return 'Selecione ao menos um dia para o Site público.';
    }
    if (data.pdvStartDate && data.pdvEndDate && data.pdvStartDate > data.pdvEndDate) {
      return 'Período do PDV inválido: data inicial maior que final.';
    }
    if (data.siteStartDate && data.siteEndDate && data.siteStartDate > data.siteEndDate) {
      return 'Período do Site inválido: data inicial maior que final.';
    }
    return null;
  };

  const toggleOpenDay = (field: 'openWeekDaysPdv' | 'openWeekDaysSite', day: number) => {
    setData((prev) => {
      const current = prev[field] || [];
      const hasDay = current.includes(day);
      return {
        ...prev,
        [field]: hasDay
          ? current.filter((d) => d !== day).sort((a, b) => a - b)
          : [...current, day].sort((a, b) => a - b),
      };
    });
  };

  const addBlockedDate = (field: 'blockedDatesPdv' | 'blockedDatesSite', value: string) => {
    const date = String(value || '').trim();
    if (!date) return;
    setData((prev) => {
      const current = Array.isArray(prev[field]) ? prev[field] : [];
      if (current.includes(date)) return prev;
      return {
        ...prev,
        [field]: [...current, date].sort(),
      };
    });
  };

  const removeBlockedDate = (field: 'blockedDatesPdv' | 'blockedDatesSite', value: string) => {
    setData((prev) => ({
      ...prev,
      [field]: (prev[field] || []).filter((entry) => entry !== value),
    }));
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
      const payload = {
        ...data,
        openWeekDays: data.openWeekDaysPdv,
        pdvStartDate: data.pdvStartDate || null,
        pdvEndDate: data.pdvEndDate || null,
        siteStartDate: data.siteStartDate || null,
        siteEndDate: data.siteEndDate || null,
      };

      const res = await fetch(`${api}/api/settings/operational`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(authHeaders ?? {}),
        },
        body: JSON.stringify(payload),
      });

      const json = await res.json().catch(() => null);
      if (!res.ok) throw new Error(json?.error || 'Falha ao salvar operacional');
      window.localStorage.setItem(
        'report_pdf_default_template',
        String(json?.reportPdfDefaultTemplate || data.reportPdfDefaultTemplate || 'director').toLowerCase() ===
          'operational'
          ? 'operational'
          : 'director'
      );
      notify('success', 'Configurações operacionais salvas com sucesso.');
    } catch (error: unknown) {
      notify('error', `Erro ao salvar operacional: ${getErrorMessage(error)}`);
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <div className="p-3 sm:p-4 md:p-6 text-gray-600">Carregando configurações operacionais...</div>;

  return (
    <div className="p-3 sm:p-4 md:p-6 space-y-6">
      <div className="rounded-2xl border border-slate-200 bg-gradient-to-r from-slate-50 via-white to-cyan-50 p-4 shadow-sm sm:p-5">
        <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-cyan-700">Configurações • Operação</p>
        <h1 className="mt-1 text-2xl font-bold text-gray-800">Configurações Operacionais</h1>
        <p className="mt-2 text-sm text-gray-600">
          Defina regras separadas para PDV e Site público, com pausa imediata de venda online.
        </p>
      </div>

      <CenteredNotice notice={notice} />

      <section className={card}>
        <div className="overflow-x-auto pb-1">
          <div className="flex w-max min-w-full gap-2">
          {[
            { id: 'horarios', label: 'Canais e Calendario' },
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
        </div>
      </section>

      <section className={card}>
        {activeTab === 'horarios' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className={label}>Abertura geral</label>
                <input type="time" className={input} value={data.openingTime} onChange={(e) => setData({ ...data, openingTime: e.target.value })} />
              </div>
              <div>
                <label className={label}>Fechamento geral</label>
                <input type="time" className={input} value={data.closingTime} onChange={(e) => setData({ ...data, closingTime: e.target.value })} />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className={label}>Template PDF padrão dos relatórios</label>
                <select
                  className={input}
                  value={data.reportPdfDefaultTemplate}
                  onChange={(e) =>
                    setData((prev) => ({
                      ...prev,
                      reportPdfDefaultTemplate:
                        e.target.value === 'operational' ? 'operational' : 'director',
                    }))
                  }
                >
                  <option value="director">Diretoria (capa + executivo)</option>
                  <option value="operational">Operacional (enxuto)</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="border border-gray-200 rounded-xl p-4 space-y-4 bg-slate-50">
                <label className="flex items-center gap-2 text-sm font-semibold text-gray-800">
                  <input type="checkbox" checked={data.pdvSalesEnabled} onChange={(e) => setData({ ...data, pdvSalesEnabled: e.target.checked })} />
                  PDV habilitado
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className={label}>Inicio PDV</label>
                    <input type="date" className={input} value={data.pdvStartDate || ''} onChange={(e) => setData({ ...data, pdvStartDate: e.target.value || null })} />
                  </div>
                  <div>
                    <label className={label}>Fim PDV</label>
                    <input type="date" className={input} value={data.pdvEndDate || ''} onChange={(e) => setData({ ...data, pdvEndDate: e.target.value || null })} />
                  </div>
                </div>
                <div>
                  <label className={label}>Dias de funcionamento PDV</label>
                  <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
                    {weekDays.map((day) => (
                      <label key={`pdv-${day.value}`} className="flex items-center gap-2 text-sm text-gray-700 border border-gray-200 rounded-lg px-3 py-2 bg-white">
                        <input
                          type="checkbox"
                          checked={data.openWeekDaysPdv.includes(day.value)}
                          onChange={() => toggleOpenDay('openWeekDaysPdv', day.value)}
                          disabled={!data.pdvSalesEnabled}
                        />
                        {day.label}
                      </label>
                    ))}
                  </div>
                </div>
                <div>
                  <label className={label}>Datas bloqueadas PDV</label>
                  <div className="flex gap-2">
                    <input
                      type="date"
                      className={input}
                      value={newBlockedDatePdv}
                      onChange={(e) => setNewBlockedDatePdv(e.target.value)}
                    />
                    <button
                      type="button"
                      onClick={() => {
                        addBlockedDate('blockedDatesPdv', newBlockedDatePdv);
                        setNewBlockedDatePdv('');
                      }}
                      className="px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm font-semibold text-slate-700 hover:bg-slate-100"
                    >
                      Adicionar
                    </button>
                  </div>
                  {data.blockedDatesPdv.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-2">
                      {data.blockedDatesPdv.map((date) => (
                        <button
                          type="button"
                          key={`pdv-block-${date}`}
                          onClick={() => removeBlockedDate('blockedDatesPdv', date)}
                          className="rounded-md border border-rose-200 bg-rose-50 px-2 py-1 text-xs font-semibold text-rose-700"
                          title="Remover bloqueio"
                        >
                          {date} x
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="border border-gray-200 rounded-xl p-4 space-y-4 bg-blue-50">
                <label className="flex items-center gap-2 text-sm font-semibold text-gray-800">
                  <input type="checkbox" checked={data.siteSalesEnabled} onChange={(e) => setData({ ...data, siteSalesEnabled: e.target.checked })} />
                  Site público habilitado
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className={label}>Inicio Site</label>
                    <input type="date" className={input} value={data.siteStartDate || ''} onChange={(e) => setData({ ...data, siteStartDate: e.target.value || null })} />
                  </div>
                  <div>
                    <label className={label}>Fim Site</label>
                    <input type="date" className={input} value={data.siteEndDate || ''} onChange={(e) => setData({ ...data, siteEndDate: e.target.value || null })} />
                  </div>
                </div>
                <div>
                  <label className={label}>Dias de funcionamento Site</label>
                  <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
                    {weekDays.map((day) => (
                      <label key={`site-${day.value}`} className="flex items-center gap-2 text-sm text-gray-700 border border-gray-200 rounded-lg px-3 py-2 bg-white">
                        <input
                          type="checkbox"
                          checked={data.openWeekDaysSite.includes(day.value)}
                          onChange={() => toggleOpenDay('openWeekDaysSite', day.value)}
                          disabled={!data.siteSalesEnabled}
                        />
                        {day.label}
                      </label>
                    ))}
                  </div>
                </div>
                <div>
                  <label className={label}>Datas bloqueadas Site</label>
                  <div className="flex gap-2">
                    <input
                      type="date"
                      className={input}
                      value={newBlockedDateSite}
                      onChange={(e) => setNewBlockedDateSite(e.target.value)}
                    />
                    <button
                      type="button"
                      onClick={() => {
                        addBlockedDate('blockedDatesSite', newBlockedDateSite);
                        setNewBlockedDateSite('');
                      }}
                      className="px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm font-semibold text-slate-700 hover:bg-slate-100"
                    >
                      Adicionar
                    </button>
                  </div>
                  {data.blockedDatesSite.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-2">
                      {data.blockedDatesSite.map((date) => (
                        <button
                          type="button"
                          key={`site-block-${date}`}
                          onClick={() => removeBlockedDate('blockedDatesSite', date)}
                          className="rounded-md border border-rose-200 bg-rose-50 px-2 py-1 text-xs font-semibold text-rose-700"
                          title="Remover bloqueio"
                        >
                          {date} x
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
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
            <label className="flex items-center gap-2 text-sm font-medium text-gray-700 md:col-span-3">
              <input type="checkbox" checked={data.enableTimeSlots} onChange={(e) => setData({ ...data, enableTimeSlots: e.target.checked })} />
              Habilitar controle por slots
            </label>
          </div>
        )}

        <div className="rounded-lg bg-blue-50 border border-blue-200 px-4 py-3 text-sm text-blue-800">
          Dica: para parar vendas online imediatamente, desmarque "Site público habilitado" e salve.
        </div>

        <div className="flex justify-stretch md:justify-end">
          <button
            onClick={save}
            disabled={saving}
            className="bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700 disabled:opacity-60 text-sm font-semibold w-full md:w-auto"
          >
            {saving ? 'Salvando...' : 'Salvar operacional'}
          </button>
        </div>
      </section>
    </div>
  );
}


