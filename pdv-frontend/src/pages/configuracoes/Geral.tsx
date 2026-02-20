import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';

type TaxRegime = 'SIMPLES_NACIONAL' | 'LUCRO_PRESUMIDO' | 'LUCRO_REAL' | 'MEI';
type FiscalEnv = 'PRODUCAO' | 'HOMOLOGACAO';

interface CompanySettings {
  tradeName: string;
  legalName: string;
  document: string;
  stateRegistration: string;
  cityRegistration: string;
  street: string;
  number: string;
  complement: string;
  neighborhood: string;
  city: string;
  state: string;
  zipCode: string;
  phone: string;
  email: string;
  website: string;
  logoUrl: string;
  taxRegime: TaxRegime;
  cnaeCode: string;
}

interface FiscalSettings {
  nfeEnabled: boolean;
  nfeSeries: number;
  nfeEnvironment: FiscalEnv;
  nfeCertificate: string;
  nfeCertificatePass: string;
  nfceEnabled: boolean;
  nfceSeries: number;
  nfceCscId: string;
  nfceCsc: string;
  nfceEnvironment: FiscalEnv;
  defaultCfop: string;
  defaultNcm: string;
  icmsRate: number;
  issRate: number;
  pisRate: number;
  cofinsRate: number;
  defaultObservation: string;
}

type Notice = { type: 'success' | 'error'; text: string } | null;
type GeralTab = 'empresa' | 'fiscal';

const emptyCompany: CompanySettings = {
  tradeName: '',
  legalName: '',
  document: '',
  stateRegistration: '',
  cityRegistration: '',
  street: '',
  number: '',
  complement: '',
  neighborhood: '',
  city: '',
  state: '',
  zipCode: '',
  phone: '',
  email: '',
  website: '',
  logoUrl: '',
  taxRegime: 'SIMPLES_NACIONAL',
  cnaeCode: '',
};

const emptyFiscal: FiscalSettings = {
  nfeEnabled: false,
  nfeSeries: 1,
  nfeEnvironment: 'HOMOLOGACAO',
  nfeCertificate: '',
  nfeCertificatePass: '',
  nfceEnabled: false,
  nfceSeries: 1,
  nfceCscId: '',
  nfceCsc: '',
  nfceEnvironment: 'HOMOLOGACAO',
  defaultCfop: '5102',
  defaultNcm: '',
  icmsRate: 0,
  issRate: 0,
  pisRate: 0,
  cofinsRate: 0,
  defaultObservation: '',
};

const card =
  'bg-white rounded-xl shadow-md border border-gray-100 p-6 space-y-5';
const input =
  'w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 outline-none';
const label = 'block text-sm font-medium text-gray-700 mb-1';

const requiredCompanyFields: Array<keyof CompanySettings> = [
  'tradeName',
  'legalName',
  'document',
  'street',
  'number',
  'neighborhood',
  'city',
  'state',
  'zipCode',
  'phone',
  'email',
];

export function Geral() {
  const { token } = useAuth();
  const [loading, setLoading] = useState(true);
  const [savingCompany, setSavingCompany] = useState(false);
  const [savingFiscal, setSavingFiscal] = useState(false);
  const [activeTab, setActiveTab] = useState<GeralTab>('empresa');
  const [company, setCompany] = useState<CompanySettings>(emptyCompany);
  const [fiscal, setFiscal] = useState<FiscalSettings>(emptyFiscal);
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
        const [companyRes, fiscalRes] = await Promise.all([
          fetch(`${api}/api/settings/company`, { headers: authHeaders ?? undefined }),
          fetch(`${api}/api/settings/fiscal`, { headers: authHeaders ?? undefined }),
        ]);

        if (companyRes.ok) {
          const data = await companyRes.json();
          setCompany((prev) => ({ ...prev, ...data }));
        }

        if (fiscalRes.ok) {
          const data = await fiscalRes.json();
          setFiscal((prev) => ({ ...prev, ...data }));
        }
      } catch (error) {
        console.error('Erro ao carregar configuracoes:', error);
        notify('error', 'Falha ao carregar configuracoes.');
      } finally {
        setLoading(false);
      }
    };

    load();
  }, [token, authHeaders]);

  const validateCompany = () => {
    const missing = requiredCompanyFields.filter((field) => !company[field]?.toString().trim());
    if (missing.length > 0) {
      return `Preencha os campos obrigatorios: ${missing.join(', ')}`;
    }
    if (!company.email.includes('@')) return 'Email da empresa invalido.';
    return null;
  };

  const saveCompany = async () => {
    if (!token) return;
    const validationError = validateCompany();
    if (validationError) {
      notify('error', validationError);
      return;
    }

    setSavingCompany(true);
    try {
      const res = await fetch(`${api}/api/settings/company`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(authHeaders ?? {}),
        },
        body: JSON.stringify(company),
      });

      const json = await res.json().catch(() => null);
      if (!res.ok) throw new Error(json?.error || 'Falha ao salvar empresa');
      notify('success', 'Dados da empresa salvos com sucesso.');
    } catch (error: unknown) {
      notify('error', `Erro ao salvar empresa: ${getErrorMessage(error)}`);
    } finally {
      setSavingCompany(false);
    }
  };

  const saveFiscal = async () => {
    if (!token) return;
    if (fiscal.nfeSeries < 1 || fiscal.nfceSeries < 1) {
      notify('error', 'Series fiscais devem ser maiores que zero.');
      return;
    }

    setSavingFiscal(true);
    try {
      const payload: Record<string, unknown> = { ...fiscal };
      if (payload.nfeCertificate === '***') delete payload.nfeCertificate;
      if (payload.nfeCertificatePass === '***') delete payload.nfeCertificatePass;
      if (payload.nfceCsc === '***') delete payload.nfceCsc;

      const res = await fetch(`${api}/api/settings/fiscal`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(authHeaders ?? {}),
        },
        body: JSON.stringify(payload),
      });

      const json = await res.json().catch(() => null);
      if (!res.ok) throw new Error(json?.error || 'Falha ao salvar fiscal');
      notify('success', 'Configurações fiscais salvas com sucesso.');
    } catch (error: unknown) {
      notify('error', `Erro ao salvar fiscal: ${getErrorMessage(error)}`);
    } finally {
      setSavingFiscal(false);
    }
  };

  if (loading) {
    return <div className="p-6 text-gray-600">Carregando configuracoes...</div>;
  }

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-800">Configurações Gerais</h1>
          <p className="text-sm text-gray-500 mt-1">
            Controle central de dados da empresa e parametros fiscais.
          </p>
        </div>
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
            { id: 'empresa', label: 'Dados da Empresa' },
            { id: 'fiscal', label: 'Fiscal / NF-e' },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as GeralTab)}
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

      {activeTab === 'empresa' && (
      <section className={card}>
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-gray-800">Dados da Empresa</h2>
          <button
            onClick={saveCompany}
            disabled={savingCompany}
            className="bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700 disabled:opacity-60 text-sm font-semibold"
          >
            {savingCompany ? 'Salvando...' : 'Salvar empresa'}
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className={label}>Nome fantasia*</label>
            <input className={input} value={company.tradeName} onChange={(e) => setCompany({ ...company, tradeName: e.target.value })} />
          </div>
          <div>
            <label className={label}>Razao social*</label>
            <input className={input} value={company.legalName} onChange={(e) => setCompany({ ...company, legalName: e.target.value })} />
          </div>
          <div>
            <label className={label}>CNPJ*</label>
            <input className={input} value={company.document} onChange={(e) => setCompany({ ...company, document: e.target.value })} />
          </div>
          <div>
            <label className={label}>Inscricao estadual</label>
            <input className={input} value={company.stateRegistration} onChange={(e) => setCompany({ ...company, stateRegistration: e.target.value })} />
          </div>
          <div>
            <label className={label}>Inscricao municipal</label>
            <input className={input} value={company.cityRegistration} onChange={(e) => setCompany({ ...company, cityRegistration: e.target.value })} />
          </div>
          <div>
            <label className={label}>Regime tributario</label>
            <select className={input} value={company.taxRegime} onChange={(e) => setCompany({ ...company, taxRegime: e.target.value as TaxRegime })}>
              <option value="SIMPLES_NACIONAL">Simples Nacional</option>
              <option value="LUCRO_PRESUMIDO">Lucro Presumido</option>
              <option value="LUCRO_REAL">Lucro Real</option>
              <option value="MEI">MEI</option>
            </select>
          </div>
          <div>
            <label className={label}>Rua*</label>
            <input className={input} value={company.street} onChange={(e) => setCompany({ ...company, street: e.target.value })} />
          </div>
          <div>
            <label className={label}>Numero*</label>
            <input className={input} value={company.number} onChange={(e) => setCompany({ ...company, number: e.target.value })} />
          </div>
          <div>
            <label className={label}>Complemento</label>
            <input className={input} value={company.complement} onChange={(e) => setCompany({ ...company, complement: e.target.value })} />
          </div>
          <div>
            <label className={label}>Bairro*</label>
            <input className={input} value={company.neighborhood} onChange={(e) => setCompany({ ...company, neighborhood: e.target.value })} />
          </div>
          <div>
            <label className={label}>Cidade*</label>
            <input className={input} value={company.city} onChange={(e) => setCompany({ ...company, city: e.target.value })} />
          </div>
          <div>
            <label className={label}>UF*</label>
            <input className={input} maxLength={2} value={company.state} onChange={(e) => setCompany({ ...company, state: e.target.value.toUpperCase() })} />
          </div>
          <div>
            <label className={label}>CEP*</label>
            <input className={input} value={company.zipCode} onChange={(e) => setCompany({ ...company, zipCode: e.target.value })} />
          </div>
          <div>
            <label className={label}>Telefone*</label>
            <input className={input} value={company.phone} onChange={(e) => setCompany({ ...company, phone: e.target.value })} />
          </div>
          <div>
            <label className={label}>Email*</label>
            <input className={input} type="email" value={company.email} onChange={(e) => setCompany({ ...company, email: e.target.value })} />
          </div>
          <div>
            <label className={label}>Site</label>
            <input className={input} value={company.website} onChange={(e) => setCompany({ ...company, website: e.target.value })} />
          </div>
          <div>
            <label className={label}>URL da logo</label>
            <input className={input} value={company.logoUrl} onChange={(e) => setCompany({ ...company, logoUrl: e.target.value })} />
          </div>
          <div>
            <label className={label}>CNAE</label>
            <input className={input} value={company.cnaeCode} onChange={(e) => setCompany({ ...company, cnaeCode: e.target.value })} />
          </div>
        </div>
      </section>
      )}

      {activeTab === 'fiscal' && (
      <section className={card}>
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-gray-800">Configurações Fiscais</h2>
          <button
            onClick={saveFiscal}
            disabled={savingFiscal}
            className="bg-green-600 text-white px-4 py-2 rounded-lg hover:bg-green-700 disabled:opacity-60 text-sm font-semibold"
          >
            {savingFiscal ? 'Salvando...' : 'Salvar fiscal'}
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <label className="flex items-center gap-2 pt-6">
            <input type="checkbox" checked={fiscal.nfeEnabled} onChange={(e) => setFiscal({ ...fiscal, nfeEnabled: e.target.checked })} />
            Habilitar NF-e
          </label>
          <div>
            <label className={label}>Serie NF-e</label>
            <input className={input} type="number" min={1} value={fiscal.nfeSeries} onChange={(e) => setFiscal({ ...fiscal, nfeSeries: Number(e.target.value) })} />
          </div>
          <div>
            <label className={label}>Ambiente NF-e</label>
            <select className={input} value={fiscal.nfeEnvironment} onChange={(e) => setFiscal({ ...fiscal, nfeEnvironment: e.target.value as FiscalEnv })}>
              <option value="HOMOLOGACAO">Homologacao</option>
              <option value="PRODUCAO">Producao</option>
            </select>
          </div>
          <div>
            <label className={label}>Certificado A1 (base64)</label>
            <input className={input} value={fiscal.nfeCertificate} onChange={(e) => setFiscal({ ...fiscal, nfeCertificate: e.target.value })} />
          </div>
          <div>
            <label className={label}>Senha certificado</label>
            <input className={input} type="password" value={fiscal.nfeCertificatePass} onChange={(e) => setFiscal({ ...fiscal, nfeCertificatePass: e.target.value })} />
          </div>
          <label className="flex items-center gap-2 pt-6">
            <input type="checkbox" checked={fiscal.nfceEnabled} onChange={(e) => setFiscal({ ...fiscal, nfceEnabled: e.target.checked })} />
            Habilitar NFC-e
          </label>
          <div>
            <label className={label}>Serie NFC-e</label>
            <input className={input} type="number" min={1} value={fiscal.nfceSeries} onChange={(e) => setFiscal({ ...fiscal, nfceSeries: Number(e.target.value) })} />
          </div>
          <div>
            <label className={label}>CSC ID</label>
            <input className={input} value={fiscal.nfceCscId} onChange={(e) => setFiscal({ ...fiscal, nfceCscId: e.target.value })} />
          </div>
          <div>
            <label className={label}>CSC Token</label>
            <input className={input} value={fiscal.nfceCsc} onChange={(e) => setFiscal({ ...fiscal, nfceCsc: e.target.value })} />
          </div>
          <div>
            <label className={label}>Ambiente NFC-e</label>
            <select className={input} value={fiscal.nfceEnvironment} onChange={(e) => setFiscal({ ...fiscal, nfceEnvironment: e.target.value as FiscalEnv })}>
              <option value="HOMOLOGACAO">Homologacao</option>
              <option value="PRODUCAO">Producao</option>
            </select>
          </div>
          <div>
            <label className={label}>CFOP padrao</label>
            <input className={input} value={fiscal.defaultCfop} onChange={(e) => setFiscal({ ...fiscal, defaultCfop: e.target.value })} />
          </div>
          <div>
            <label className={label}>NCM padrao</label>
            <input className={input} value={fiscal.defaultNcm} onChange={(e) => setFiscal({ ...fiscal, defaultNcm: e.target.value })} />
          </div>
          <div>
            <label className={label}>ICMS (%)</label>
            <input className={input} type="number" step="0.01" value={fiscal.icmsRate} onChange={(e) => setFiscal({ ...fiscal, icmsRate: Number(e.target.value) })} />
          </div>
          <div>
            <label className={label}>ISS (%)</label>
            <input className={input} type="number" step="0.01" value={fiscal.issRate} onChange={(e) => setFiscal({ ...fiscal, issRate: Number(e.target.value) })} />
          </div>
          <div>
            <label className={label}>PIS (%)</label>
            <input className={input} type="number" step="0.01" value={fiscal.pisRate} onChange={(e) => setFiscal({ ...fiscal, pisRate: Number(e.target.value) })} />
          </div>
          <div>
            <label className={label}>COFINS (%)</label>
            <input className={input} type="number" step="0.01" value={fiscal.cofinsRate} onChange={(e) => setFiscal({ ...fiscal, cofinsRate: Number(e.target.value) })} />
          </div>
        </div>

        <div>
          <label className={label}>Observacao fiscal padrao</label>
          <textarea
            className={`${input} min-h-24`}
            rows={3}
            value={fiscal.defaultObservation}
            onChange={(e) => setFiscal({ ...fiscal, defaultObservation: e.target.value })}
          />
        </div>
      </section>
      )}
    </div>
  );
}

