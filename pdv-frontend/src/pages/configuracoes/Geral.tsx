import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { API_BASE_URL } from '../../lib/apiBase';
import { saveBrandProfileFromCompany } from '../../constants/brandPrint';

type TaxRegime = 'SIMPLES_NACIONAL' | 'LUCRO_PRESUMIDO' | 'LUCRO_REAL' | 'MEI';
type FiscalEnv = 'PRODUCAO' | 'HOMOLOGACAO';

type Notice = { type: 'success' | 'error'; text: string } | null;
type GeralTab = 'empresa' | 'fiscal' | 'site';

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

interface PublicSiteTheme {
  brandName: string;
  heroTitle: string;
  heroSubtitle: string;
  logoUrl: string;
  heroVideoUrl: string;
  fontFamily: string;
  colors: {
    primary: string;
    secondary: string;
    accent: string;
    backgroundFrom: string;
    backgroundTo: string;
    text: string;
  };
  ticketImages: {
    meiaGeral: string;
    meiaCrianca: string;
    meiaJovem: string;
    meiaPcd: string;
    meiaIdoso: string;
  };
  promoBanners: string[];
  featureCards: Array<{
    title: string;
    description: string;
    imageUrl: string;
  }>;
  visitPlanning: Array<{
    title: string;
    description: string;
  }>;
  faqItems: Array<{
    question: string;
    answer: string;
  }>;
  policies: {
    acceptanceLabel: string;
    termsTitle: string;
    termsText: string;
    privacyTitle: string;
    privacyText: string;
    cancellationTitle: string;
    cancellationText: string;
    refundTitle: string;
    refundText: string;
    usageTitle: string;
    usageText: string;
  };
}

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

const emptyPublicSiteTheme: PublicSiteTheme = {
  brandName: 'Aquario de Ubatuba',
  heroTitle: 'O oceano mais incrivel do litoral comeca aqui.',
  heroSubtitle: 'Garanta seus ingressos oficiais online, evite filas e entre com mais praticidade.',
  logoUrl: '/branding/logo-aquaticket.png',
  heroVideoUrl: '',
  fontFamily: 'Sora',
  colors: {
    primary: '#06b6d4',
    secondary: '#0ea5e9',
    accent: '#22c55e',
    backgroundFrom: '#eff9ff',
    backgroundTo: '#c8ecff',
    text: '#0f2f49',
  },
  ticketImages: {
    meiaGeral: '/ingressos/meia-geral.png',
    meiaCrianca: '/ingressos/meia-crianca.png',
    meiaJovem: '/ingressos/meia-jovem.png',
    meiaPcd: '/ingressos/meia-pcd.png',
    meiaIdoso: '/ingressos/meia-idoso.png',
  },
  promoBanners: [
    '/branding/promo-meia-geral.png',
    '/branding/promo-meia-jovem.png',
    '/branding/promo-meia-pcd.png',
    '/branding/promo-meia-professores.png',
  ],
  featureCards: [
    {
      title: 'Biodiversidade Marinha',
      description: 'Conheca especies fascinantes em tanques tematicos e ambientes educativos.',
      imageUrl: '/branding/promo-meia-geral.png',
    },
    {
      title: 'Experiencia em Familia',
      description: 'Passeio ideal para todas as idades, com estrutura confortavel e visita guiada por circuito.',
      imageUrl: '/branding/promo-meia-jovem.png',
    },
    {
      title: 'Visita Acessivel',
      description: 'Estrutura planejada para inclusao, conforto e seguranca durante toda a visita.',
      imageUrl: '/branding/promo-meia-pcd.png',
    },
  ],
  visitPlanning: [
    {
      title: 'Tempo recomendado',
      description: 'Reserve entre 1h30 e 2h para conhecer os tanques e aproveitar a experiencia completa.',
    },
    {
      title: 'Melhor horario para visitar',
      description: 'Prefira os primeiros horarios do dia para mais conforto e menor fila na entrada.',
    },
    {
      title: 'Acessibilidade e conforto',
      description: 'Ambiente com acessibilidade e equipe preparada para apoiar uma visita segura e inclusiva.',
    },
  ],
  faqItems: [
    {
      question: 'Quais documentos sao aceitos para meia entrada?',
      answer: 'Apresente documento oficial com foto e comprovante valido da categoria de beneficio no acesso.',
    },
    {
      question: 'Criancas pequenas pagam ingresso?',
      answer: 'Criancas ate 3 anos possuem gratuidade, mediante documento comprobatorio.',
    },
    {
      question: 'Posso cancelar uma compra online?',
      answer: 'Sim. O cancelamento segue a politica exibida no checkout e a legislacao aplicavel.',
    },
    {
      question: 'Posso reagendar a data da visita?',
      answer: 'Quando aplicavel, o reagendamento depende de disponibilidade operacional para a nova data.',
    },
  ],
  policies: {
    acceptanceLabel: 'Concordo com os termos de uso e politica de cancelamento.',
    termsTitle: 'Termos de uso',
    termsText:
      'Ao concluir a compra, o cliente declara que os dados informados sao verdadeiros e que leu as regras de visita e acesso.',
    privacyTitle: 'Politica de privacidade',
    privacyText:
      'Os dados pessoais sao utilizados para emissao de ingressos, atendimento ao cliente, comunicacoes operacionais e obrigacoes legais.',
    cancellationTitle: 'Politica de cancelamento',
    cancellationText:
      'Cancelamentos podem ser solicitados conforme os prazos e condicoes informados no checkout, observada a legislacao vigente.',
    refundTitle: 'Politica de reembolso',
    refundText:
      'Quando aplicavel, o reembolso e realizado pelo mesmo meio de pagamento, conforme prazos do provedor financeiro.',
    usageTitle: 'Regras de uso do ingresso',
    usageText:
      'O ingresso e pessoal e pode exigir comprovacao para meia entrada ou gratuidade. Chegue com antecedencia para melhor fluxo de acesso.',
  },
};

const card = 'bg-white rounded-xl shadow-md border border-gray-100 p-4 md:p-6 space-y-5';
const input = 'w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 outline-none';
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
  const [savingSite, setSavingSite] = useState(false);
  const [uploadingField, setUploadingField] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<GeralTab>('empresa');
  const [company, setCompany] = useState<CompanySettings>(emptyCompany);
  const [fiscal, setFiscal] = useState<FiscalSettings>(emptyFiscal);
  const [publicSiteTheme, setPublicSiteTheme] = useState<PublicSiteTheme>(emptyPublicSiteTheme);
  const [notice, setNotice] = useState<Notice>(null);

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

  const readFileAsDataUrl = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Falha ao ler arquivo de imagem.'));
      reader.readAsDataURL(file);
    });

  const compressImageToDataUrl = async (file: File): Promise<string> => {
    if (!file.type.startsWith('image/')) {
      throw new Error('Selecione um arquivo de imagem válido.');
    }

    const original = await readFileAsDataUrl(file);
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('Não foi possível abrir a imagem.'));
      image.src = original;
    });

    const maxWidth = 1400;
    const maxHeight = 900;
    const ratio = Math.min(1, maxWidth / img.width, maxHeight / img.height);
    const width = Math.max(1, Math.round(img.width * ratio));
    const height = Math.max(1, Math.round(img.height * ratio));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Falha ao processar imagem.');
    ctx.drawImage(img, 0, 0, width, height);

    const outputType = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
    return canvas.toDataURL(outputType, outputType === 'image/jpeg' ? 0.86 : undefined);
  };

  const handleLogoUpload = async (file: File | null) => {
    if (!file) return;
    setUploadingField('logo');
    try {
      const dataUrl = await compressImageToDataUrl(file);
      setPublicSiteTheme((prev) => ({ ...prev, logoUrl: dataUrl }));
      notify('success', 'Logo carregada. Agora clique em salvar tema do site.');
    } catch (error: unknown) {
      notify('error', `Falha no upload da logo: ${getErrorMessage(error)}`);
    } finally {
      setUploadingField(null);
    }
  };

  const handlePromoBannerUpload = async (index: number, file: File | null) => {
    if (!file) return;
    setUploadingField(`banner:${index}`);
    try {
      const dataUrl = await compressImageToDataUrl(file);
      setPublicSiteTheme((prev) => {
        const next = [...prev.promoBanners];
        next[index] = dataUrl;
        return { ...prev, promoBanners: next };
      });
      notify('success', 'Banner carregado. Agora clique em salvar tema do site.');
    } catch (error: unknown) {
      notify('error', `Falha no upload do banner: ${getErrorMessage(error)}`);
    } finally {
      setUploadingField(null);
    }
  };

  const handleFeatureCardImageUpload = async (index: number, file: File | null) => {
    if (!file) return;
    setUploadingField(`feature:${index}`);
    try {
      const dataUrl = await compressImageToDataUrl(file);
      setPublicSiteTheme((prev) => {
        const next = [...prev.featureCards];
        next[index] = { ...next[index], imageUrl: dataUrl };
        return { ...prev, featureCards: next };
      });
      notify('success', 'Imagem do card carregada. Agora clique em salvar tema do site.');
    } catch (error: unknown) {
      notify('error', `Falha no upload da imagem do card: ${getErrorMessage(error)}`);
    } finally {
      setUploadingField(null);
    }
  };

  useEffect(() => {
    const load = async () => {
      if (!token) return;
      setLoading(true);
      try {
        const [companyRes, fiscalRes, siteRes] = await Promise.all([
          fetch(`${api}/api/settings/company`, { headers: authHeaders ?? undefined }),
          fetch(`${api}/api/settings/fiscal`, { headers: authHeaders ?? undefined }),
          fetch(`${api}/api/settings/public-site-theme`, { headers: authHeaders ?? undefined }),
        ]);

        if (companyRes.ok) {
          const data = await companyRes.json();
          setCompany((prev) => ({ ...prev, ...data }));
        }

        if (fiscalRes.ok) {
          const data = await fiscalRes.json();
          setFiscal((prev) => ({ ...prev, ...data }));
        }

        if (siteRes.ok) {
          const data = await siteRes.json();
          setPublicSiteTheme((prev) => ({
            ...prev,
            ...data,
            colors: { ...prev.colors, ...(data.colors || {}) },
            ticketImages: { ...prev.ticketImages, ...(data.ticketImages || {}) },
            policies: { ...prev.policies, ...(data.policies || {}) },
            promoBanners:
              Array.isArray(data.promoBanners) && data.promoBanners.length > 0
                ? data.promoBanners
                : prev.promoBanners,
            featureCards:
              Array.isArray(data.featureCards) && data.featureCards.length > 0
                ? data.featureCards
                : prev.featureCards,
            visitPlanning:
              Array.isArray(data.visitPlanning) && data.visitPlanning.length > 0
                ? data.visitPlanning
                : prev.visitPlanning,
            faqItems:
              Array.isArray(data.faqItems) && data.faqItems.length > 0
                ? data.faqItems
                : prev.faqItems,
          }));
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

  const savePublicSiteTheme = async () => {
    if (!token) return;
    setSavingSite(true);
    try {
      const res = await fetch(`${api}/api/settings/public-site-theme`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(authHeaders ?? {}),
        },
        body: JSON.stringify(publicSiteTheme),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) throw new Error(json?.error || 'Falha ao salvar tema do site publico');
      notify('success', 'Tema do site publico salvo com sucesso.');
    } catch (error: unknown) {
      notify('error', `Erro ao salvar tema: ${getErrorMessage(error)}`);
    } finally {
      setSavingSite(false);
    }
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
      saveBrandProfileFromCompany(company);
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
      notify('success', 'Configuracoes fiscais salvas com sucesso.');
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
    <div className="p-3 sm:p-4 md:p-6 space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-800">Configuracoes Gerais</h1>
          <p className="text-sm text-gray-500 mt-1">Controle central de dados da empresa, fiscal e visual do site publico.</p>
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
        <div className="overflow-x-auto pb-1">
          <div className="flex w-max min-w-full gap-2">
          {[
            { id: 'empresa', label: 'Dados da Empresa' },
            { id: 'fiscal', label: 'Fiscal / NF-e' },
            { id: 'site', label: 'Site Publico' },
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
        </div>
      </section>

      {activeTab === 'empresa' && (
        <section className={card}>
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <h2 className="text-lg font-semibold text-gray-800">Dados da Empresa</h2>
            <button
              onClick={saveCompany}
              disabled={savingCompany}
              className="bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700 disabled:opacity-60 text-sm font-semibold w-full md:w-auto"
            >
              {savingCompany ? 'Salvando...' : 'Salvar empresa'}
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div><label className={label}>Nome fantasia*</label><input className={input} value={company.tradeName} onChange={(e) => setCompany({ ...company, tradeName: e.target.value })} /></div>
            <div><label className={label}>Razao social*</label><input className={input} value={company.legalName} onChange={(e) => setCompany({ ...company, legalName: e.target.value })} /></div>
            <div><label className={label}>CNPJ*</label><input className={input} value={company.document} onChange={(e) => setCompany({ ...company, document: e.target.value })} /></div>
            <div><label className={label}>Inscricao estadual</label><input className={input} value={company.stateRegistration} onChange={(e) => setCompany({ ...company, stateRegistration: e.target.value })} /></div>
            <div><label className={label}>Inscricao municipal</label><input className={input} value={company.cityRegistration} onChange={(e) => setCompany({ ...company, cityRegistration: e.target.value })} /></div>
            <div>
              <label className={label}>Regime tributario</label>
              <select className={input} value={company.taxRegime} onChange={(e) => setCompany({ ...company, taxRegime: e.target.value as TaxRegime })}>
                <option value="SIMPLES_NACIONAL">Simples Nacional</option>
                <option value="LUCRO_PRESUMIDO">Lucro Presumido</option>
                <option value="LUCRO_REAL">Lucro Real</option>
                <option value="MEI">MEI</option>
              </select>
            </div>
            <div><label className={label}>Rua*</label><input className={input} value={company.street} onChange={(e) => setCompany({ ...company, street: e.target.value })} /></div>
            <div><label className={label}>Numero*</label><input className={input} value={company.number} onChange={(e) => setCompany({ ...company, number: e.target.value })} /></div>
            <div><label className={label}>Complemento</label><input className={input} value={company.complement} onChange={(e) => setCompany({ ...company, complement: e.target.value })} /></div>
            <div><label className={label}>Bairro*</label><input className={input} value={company.neighborhood} onChange={(e) => setCompany({ ...company, neighborhood: e.target.value })} /></div>
            <div><label className={label}>Cidade*</label><input className={input} value={company.city} onChange={(e) => setCompany({ ...company, city: e.target.value })} /></div>
            <div><label className={label}>UF*</label><input className={input} maxLength={2} value={company.state} onChange={(e) => setCompany({ ...company, state: e.target.value.toUpperCase() })} /></div>
            <div><label className={label}>CEP*</label><input className={input} value={company.zipCode} onChange={(e) => setCompany({ ...company, zipCode: e.target.value })} /></div>
            <div><label className={label}>Telefone*</label><input className={input} value={company.phone} onChange={(e) => setCompany({ ...company, phone: e.target.value })} /></div>
            <div><label className={label}>Email*</label><input className={input} type="email" value={company.email} onChange={(e) => setCompany({ ...company, email: e.target.value })} /></div>
            <div><label className={label}>Site</label><input className={input} value={company.website} onChange={(e) => setCompany({ ...company, website: e.target.value })} /></div>
            <div><label className={label}>URL da logo</label><input className={input} value={company.logoUrl} onChange={(e) => setCompany({ ...company, logoUrl: e.target.value })} /></div>
            <div><label className={label}>CNAE</label><input className={input} value={company.cnaeCode} onChange={(e) => setCompany({ ...company, cnaeCode: e.target.value })} /></div>
          </div>
        </section>
      )}

      {activeTab === 'fiscal' && (
        <section className={card}>
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <h2 className="text-lg font-semibold text-gray-800">Configuracoes Fiscais</h2>
            <button
              onClick={saveFiscal}
              disabled={savingFiscal}
              className="bg-green-600 text-white px-4 py-2 rounded-lg hover:bg-green-700 disabled:opacity-60 text-sm font-semibold w-full md:w-auto"
            >
              {savingFiscal ? 'Salvando...' : 'Salvar fiscal'}
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <label className="flex items-center gap-2 pt-6"><input type="checkbox" checked={fiscal.nfeEnabled} onChange={(e) => setFiscal({ ...fiscal, nfeEnabled: e.target.checked })} />Habilitar NF-e</label>
            <div><label className={label}>Serie NF-e</label><input className={input} type="number" min={1} value={fiscal.nfeSeries} onChange={(e) => setFiscal({ ...fiscal, nfeSeries: Number(e.target.value) })} /></div>
            <div>
              <label className={label}>Ambiente NF-e</label>
              <select className={input} value={fiscal.nfeEnvironment} onChange={(e) => setFiscal({ ...fiscal, nfeEnvironment: e.target.value as FiscalEnv })}>
                <option value="HOMOLOGACAO">Homologacao</option>
                <option value="PRODUCAO">Producao</option>
              </select>
            </div>
            <div><label className={label}>Certificado A1 (base64)</label><input className={input} value={fiscal.nfeCertificate} onChange={(e) => setFiscal({ ...fiscal, nfeCertificate: e.target.value })} /></div>
            <div><label className={label}>Senha certificado</label><input className={input} type="password" value={fiscal.nfeCertificatePass} onChange={(e) => setFiscal({ ...fiscal, nfeCertificatePass: e.target.value })} /></div>
            <label className="flex items-center gap-2 pt-6"><input type="checkbox" checked={fiscal.nfceEnabled} onChange={(e) => setFiscal({ ...fiscal, nfceEnabled: e.target.checked })} />Habilitar NFC-e</label>
            <div><label className={label}>Serie NFC-e</label><input className={input} type="number" min={1} value={fiscal.nfceSeries} onChange={(e) => setFiscal({ ...fiscal, nfceSeries: Number(e.target.value) })} /></div>
            <div><label className={label}>CSC ID</label><input className={input} value={fiscal.nfceCscId} onChange={(e) => setFiscal({ ...fiscal, nfceCscId: e.target.value })} /></div>
            <div><label className={label}>CSC Token</label><input className={input} value={fiscal.nfceCsc} onChange={(e) => setFiscal({ ...fiscal, nfceCsc: e.target.value })} /></div>
            <div>
              <label className={label}>Ambiente NFC-e</label>
              <select className={input} value={fiscal.nfceEnvironment} onChange={(e) => setFiscal({ ...fiscal, nfceEnvironment: e.target.value as FiscalEnv })}>
                <option value="HOMOLOGACAO">Homologacao</option>
                <option value="PRODUCAO">Producao</option>
              </select>
            </div>
            <div><label className={label}>CFOP padrao</label><input className={input} value={fiscal.defaultCfop} onChange={(e) => setFiscal({ ...fiscal, defaultCfop: e.target.value })} /></div>
            <div><label className={label}>NCM padrao</label><input className={input} value={fiscal.defaultNcm} onChange={(e) => setFiscal({ ...fiscal, defaultNcm: e.target.value })} /></div>
            <div><label className={label}>ICMS (%)</label><input className={input} type="number" step="0.01" value={fiscal.icmsRate} onChange={(e) => setFiscal({ ...fiscal, icmsRate: Number(e.target.value) })} /></div>
            <div><label className={label}>ISS (%)</label><input className={input} type="number" step="0.01" value={fiscal.issRate} onChange={(e) => setFiscal({ ...fiscal, issRate: Number(e.target.value) })} /></div>
            <div><label className={label}>PIS (%)</label><input className={input} type="number" step="0.01" value={fiscal.pisRate} onChange={(e) => setFiscal({ ...fiscal, pisRate: Number(e.target.value) })} /></div>
            <div><label className={label}>COFINS (%)</label><input className={input} type="number" step="0.01" value={fiscal.cofinsRate} onChange={(e) => setFiscal({ ...fiscal, cofinsRate: Number(e.target.value) })} /></div>
          </div>

          <div>
            <label className={label}>Observacao fiscal padrao</label>
            <textarea className={`${input} min-h-24`} rows={3} value={fiscal.defaultObservation} onChange={(e) => setFiscal({ ...fiscal, defaultObservation: e.target.value })} />
          </div>
        </section>
      )}

      {activeTab === 'site' && (
        <section className={card}>
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <h2 className="text-lg font-semibold text-gray-800">Personalizacao do Site Publico</h2>
            <button
              onClick={savePublicSiteTheme}
              disabled={savingSite}
              className="bg-cyan-600 text-white px-4 py-2 rounded-lg hover:bg-cyan-700 disabled:opacity-60 text-sm font-semibold w-full md:w-auto"
            >
              {savingSite ? 'Salvando...' : 'Salvar tema do site'}
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div><label className={label}>Nome da marca</label><input className={input} value={publicSiteTheme.brandName} onChange={(e) => setPublicSiteTheme({ ...publicSiteTheme, brandName: e.target.value })} /></div>
            <div><label className={label}>Familia da fonte</label><input className={input} value={publicSiteTheme.fontFamily} onChange={(e) => setPublicSiteTheme({ ...publicSiteTheme, fontFamily: e.target.value })} /></div>
            <div className="md:col-span-2"><label className={label}>Titulo principal</label><input className={input} value={publicSiteTheme.heroTitle} onChange={(e) => setPublicSiteTheme({ ...publicSiteTheme, heroTitle: e.target.value })} /></div>
            <div className="md:col-span-2"><label className={label}>Subtitulo principal</label><input className={input} value={publicSiteTheme.heroSubtitle} onChange={(e) => setPublicSiteTheme({ ...publicSiteTheme, heroSubtitle: e.target.value })} /></div>
            <div className="md:col-span-2">
              <label className={label}>Video do Hero (URL .mp4/.webm)</label>
              <input
                className={input}
                placeholder="https://.../video.mp4"
                value={publicSiteTheme.heroVideoUrl}
                onChange={(e) => setPublicSiteTheme({ ...publicSiteTheme, heroVideoUrl: e.target.value })}
              />
              <p className="mt-1 text-xs text-gray-500">Se vazio, o site usa fundo visual sem video.</p>
            </div>
            <div className="md:col-span-2">
              <label className={label}>Logo (URL ou upload)</label>
              <input className={input} value={publicSiteTheme.logoUrl} onChange={(e) => setPublicSiteTheme({ ...publicSiteTheme, logoUrl: e.target.value })} />
              <div className="mt-2 flex flex-wrap items-center gap-3">
                <input type="file" accept="image/*" className="text-xs text-gray-600" onChange={(e) => handleLogoUpload(e.target.files?.[0] || null)} />
                {uploadingField === 'logo' && <span className="text-xs text-cyan-700 font-semibold">Processando logo...</span>}
              </div>
              {publicSiteTheme.logoUrl && (
                <div className="mt-3 rounded-lg border border-gray-200 bg-gray-50 p-2">
                  <img src={publicSiteTheme.logoUrl} alt="Preview logo" className="h-12 w-auto object-contain" />
                </div>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div><label className={label}>Cor primaria</label><input className={input} type="color" value={publicSiteTheme.colors.primary} onChange={(e) => setPublicSiteTheme({ ...publicSiteTheme, colors: { ...publicSiteTheme.colors, primary: e.target.value } })} /></div>
            <div><label className={label}>Cor secundaria</label><input className={input} type="color" value={publicSiteTheme.colors.secondary} onChange={(e) => setPublicSiteTheme({ ...publicSiteTheme, colors: { ...publicSiteTheme.colors, secondary: e.target.value } })} /></div>
            <div><label className={label}>Cor destaque</label><input className={input} type="color" value={publicSiteTheme.colors.accent} onChange={(e) => setPublicSiteTheme({ ...publicSiteTheme, colors: { ...publicSiteTheme.colors, accent: e.target.value } })} /></div>
            <div><label className={label}>Fundo inicio</label><input className={input} type="color" value={publicSiteTheme.colors.backgroundFrom} onChange={(e) => setPublicSiteTheme({ ...publicSiteTheme, colors: { ...publicSiteTheme.colors, backgroundFrom: e.target.value } })} /></div>
            <div><label className={label}>Fundo fim</label><input className={input} type="color" value={publicSiteTheme.colors.backgroundTo} onChange={(e) => setPublicSiteTheme({ ...publicSiteTheme, colors: { ...publicSiteTheme.colors, backgroundTo: e.target.value } })} /></div>
            <div><label className={label}>Cor do texto</label><input className={input} type="color" value={publicSiteTheme.colors.text} onChange={(e) => setPublicSiteTheme({ ...publicSiteTheme, colors: { ...publicSiteTheme.colors, text: e.target.value } })} /></div>
          </div>

          <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
            Imagens de ingressos devem ser gerenciadas em <strong>Configuracoes &gt; Ingressos</strong>.
            Esta aba de Geral fica focada em identidade visual, banners, cards e politicas do site publico.
          </div>

          <div className="space-y-3">
            <h3 className="text-base font-semibold text-gray-800">Banners rotativos</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {publicSiteTheme.promoBanners.map((banner, index) => (
                <TicketImageField
                  key={`banner-${index}`}
                  title={`Banner ${index + 1}`}
                  value={banner}
                  uploading={uploadingField === `banner:${index}`}
                  onChange={(value) =>
                    setPublicSiteTheme((prev) => {
                      const next = [...prev.promoBanners];
                      next[index] = value;
                      return { ...prev, promoBanners: next };
                    })
                  }
                  onUpload={(file) => handlePromoBannerUpload(index, file)}
                />
              ))}
            </div>
          </div>

          <div className="space-y-3">
            <h3 className="text-base font-semibold text-gray-800">Cards "Conheca o Aquario"</h3>
            <div className="space-y-3">
              {publicSiteTheme.featureCards.map((cardItem, index) => (
                <div key={`feature-${index}`} className="rounded-lg border border-gray-200 bg-gray-50 p-3">
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div>
                      <label className={label}>Titulo</label>
                      <input
                        className={input}
                        value={cardItem.title}
                        onChange={(e) =>
                          setPublicSiteTheme((prev) => {
                            const next = [...prev.featureCards];
                            next[index] = { ...next[index], title: e.target.value };
                            return { ...prev, featureCards: next };
                          })
                        }
                      />
                    </div>
                    <div className="md:col-span-2">
                      <label className={label}>Descricao</label>
                      <input
                        className={input}
                        value={cardItem.description}
                        onChange={(e) =>
                          setPublicSiteTheme((prev) => {
                            const next = [...prev.featureCards];
                            next[index] = { ...next[index], description: e.target.value };
                            return { ...prev, featureCards: next };
                          })
                        }
                      />
                    </div>
                  </div>
                  <div className="mt-2">
                    <TicketImageField
                      title={`Imagem do card ${index + 1}`}
                      value={cardItem.imageUrl}
                      uploading={uploadingField === `feature:${index}`}
                      onChange={(value) =>
                        setPublicSiteTheme((prev) => {
                          const next = [...prev.featureCards];
                          next[index] = { ...next[index], imageUrl: value };
                          return { ...prev, featureCards: next };
                        })
                      }
                      onUpload={(file) => handleFeatureCardImageUpload(index, file)}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-3">
            <h3 className="text-base font-semibold text-gray-800">Planeje sua visita</h3>
            <div className="space-y-3">
              {publicSiteTheme.visitPlanning.map((item, index) => (
                <div key={`plan-${index}`} className="rounded-lg border border-gray-200 bg-gray-50 p-3">
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div>
                      <label className={label}>Titulo</label>
                      <input
                        className={input}
                        value={item.title}
                        onChange={(e) =>
                          setPublicSiteTheme((prev) => {
                            const next = [...prev.visitPlanning];
                            next[index] = { ...next[index], title: e.target.value };
                            return { ...prev, visitPlanning: next };
                          })
                        }
                      />
                    </div>
                    <div className="md:col-span-2">
                      <label className={label}>Descricao</label>
                      <input
                        className={input}
                        value={item.description}
                        onChange={(e) =>
                          setPublicSiteTheme((prev) => {
                            const next = [...prev.visitPlanning];
                            next[index] = { ...next[index], description: e.target.value };
                            return { ...prev, visitPlanning: next };
                          })
                        }
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-3">
            <h3 className="text-base font-semibold text-gray-800">Perguntas frequentes (FAQ)</h3>
            <div className="space-y-3">
              {publicSiteTheme.faqItems.map((item, index) => (
                <div key={`faq-${index}`} className="rounded-lg border border-gray-200 bg-gray-50 p-3">
                  <div className="grid grid-cols-1 gap-3">
                    <div>
                      <label className={label}>Pergunta</label>
                      <input
                        className={input}
                        value={item.question}
                        onChange={(e) =>
                          setPublicSiteTheme((prev) => {
                            const next = [...prev.faqItems];
                            next[index] = { ...next[index], question: e.target.value };
                            return { ...prev, faqItems: next };
                          })
                        }
                      />
                    </div>
                    <div>
                      <label className={label}>Resposta</label>
                      <textarea
                        className={`${input} min-h-20`}
                        rows={3}
                        value={item.answer}
                        onChange={(e) =>
                          setPublicSiteTheme((prev) => {
                            const next = [...prev.faqItems];
                            next[index] = { ...next[index], answer: e.target.value };
                            return { ...prev, faqItems: next };
                          })
                        }
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-3">
            <h3 className="text-base font-semibold text-gray-800">Politicas do Site Publico</h3>
            <p className="text-xs text-gray-500">
              Esses textos sao exibidos no checkout online e servem como base legal/operacional para a compra.
            </p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="md:col-span-2">
                <label className={label}>Texto de aceite (checkbox)</label>
                <input
                  className={input}
                  value={publicSiteTheme.policies.acceptanceLabel}
                  onChange={(e) =>
                    setPublicSiteTheme((prev) => ({
                      ...prev,
                      policies: { ...prev.policies, acceptanceLabel: e.target.value },
                    }))
                  }
                />
              </div>

              <div>
                <label className={label}>Titulo - Termos de uso</label>
                <input
                  className={input}
                  value={publicSiteTheme.policies.termsTitle}
                  onChange={(e) =>
                    setPublicSiteTheme((prev) => ({
                      ...prev,
                      policies: { ...prev.policies, termsTitle: e.target.value },
                    }))
                  }
                />
              </div>
              <div className="md:col-span-2">
                <label className={label}>Conteudo - Termos de uso</label>
                <textarea
                  className={`${input} min-h-24`}
                  rows={4}
                  value={publicSiteTheme.policies.termsText}
                  onChange={(e) =>
                    setPublicSiteTheme((prev) => ({
                      ...prev,
                      policies: { ...prev.policies, termsText: e.target.value },
                    }))
                  }
                />
              </div>

              <div>
                <label className={label}>Titulo - Politica de privacidade</label>
                <input
                  className={input}
                  value={publicSiteTheme.policies.privacyTitle}
                  onChange={(e) =>
                    setPublicSiteTheme((prev) => ({
                      ...prev,
                      policies: { ...prev.policies, privacyTitle: e.target.value },
                    }))
                  }
                />
              </div>
              <div className="md:col-span-2">
                <label className={label}>Conteudo - Politica de privacidade</label>
                <textarea
                  className={`${input} min-h-24`}
                  rows={4}
                  value={publicSiteTheme.policies.privacyText}
                  onChange={(e) =>
                    setPublicSiteTheme((prev) => ({
                      ...prev,
                      policies: { ...prev.policies, privacyText: e.target.value },
                    }))
                  }
                />
              </div>

              <div>
                <label className={label}>Titulo - Politica de cancelamento</label>
                <input
                  className={input}
                  value={publicSiteTheme.policies.cancellationTitle}
                  onChange={(e) =>
                    setPublicSiteTheme((prev) => ({
                      ...prev,
                      policies: { ...prev.policies, cancellationTitle: e.target.value },
                    }))
                  }
                />
              </div>
              <div className="md:col-span-2">
                <label className={label}>Conteudo - Politica de cancelamento</label>
                <textarea
                  className={`${input} min-h-24`}
                  rows={4}
                  value={publicSiteTheme.policies.cancellationText}
                  onChange={(e) =>
                    setPublicSiteTheme((prev) => ({
                      ...prev,
                      policies: { ...prev.policies, cancellationText: e.target.value },
                    }))
                  }
                />
              </div>

              <div>
                <label className={label}>Titulo - Politica de reembolso</label>
                <input
                  className={input}
                  value={publicSiteTheme.policies.refundTitle}
                  onChange={(e) =>
                    setPublicSiteTheme((prev) => ({
                      ...prev,
                      policies: { ...prev.policies, refundTitle: e.target.value },
                    }))
                  }
                />
              </div>
              <div className="md:col-span-2">
                <label className={label}>Conteudo - Politica de reembolso</label>
                <textarea
                  className={`${input} min-h-24`}
                  rows={4}
                  value={publicSiteTheme.policies.refundText}
                  onChange={(e) =>
                    setPublicSiteTheme((prev) => ({
                      ...prev,
                      policies: { ...prev.policies, refundText: e.target.value },
                    }))
                  }
                />
              </div>

              <div>
                <label className={label}>Titulo - Regras de uso</label>
                <input
                  className={input}
                  value={publicSiteTheme.policies.usageTitle}
                  onChange={(e) =>
                    setPublicSiteTheme((prev) => ({
                      ...prev,
                      policies: { ...prev.policies, usageTitle: e.target.value },
                    }))
                  }
                />
              </div>
              <div className="md:col-span-2">
                <label className={label}>Conteudo - Regras de uso</label>
                <textarea
                  className={`${input} min-h-24`}
                  rows={4}
                  value={publicSiteTheme.policies.usageText}
                  onChange={(e) =>
                    setPublicSiteTheme((prev) => ({
                      ...prev,
                      policies: { ...prev.policies, usageText: e.target.value },
                    }))
                  }
                />
              </div>
            </div>
          </div>

          <p className="text-xs text-gray-500">Voce pode usar URL ou upload. O upload fica salvo no tema (base64).</p>
        </section>
      )}
    </div>
  );
}

function TicketImageField({
  title,
  value,
  uploading,
  onChange,
  onUpload,
}: {
  title: string;
  value: string;
  uploading: boolean;
  onChange: (value: string) => void;
  onUpload: (file: File | null) => void;
}) {
  const inputClass = 'w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 outline-none';
  const labelClass = 'block text-sm font-medium text-gray-700 mb-1';

  return (
    <div>
      <label className={labelClass}>{title}</label>
      <input className={inputClass} value={value} onChange={(e) => onChange(e.target.value)} />
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <input type="file" accept="image/*" className="text-xs text-gray-600" onChange={(e) => onUpload(e.target.files?.[0] || null)} />
        {uploading && <span className="text-xs text-cyan-700 font-semibold">Processando...</span>}
      </div>
      {value && <img src={value} alt={title} className="mt-2 h-16 w-28 rounded border border-gray-200 object-cover" />}
    </div>
  );
}



