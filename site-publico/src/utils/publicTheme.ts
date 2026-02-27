import { API_BASE_URL } from '../lib/apiBase';

export interface PublicSiteTheme {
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

const defaultTheme: PublicSiteTheme = {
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

let activeTheme: PublicSiteTheme = { ...defaultTheme };

const mergeTheme = (incoming?: Partial<PublicSiteTheme>): PublicSiteTheme => ({
  ...defaultTheme,
  ...(incoming || {}),
  heroVideoUrl: String(incoming?.heroVideoUrl || defaultTheme.heroVideoUrl || '').trim(),
  colors: {
    ...defaultTheme.colors,
    ...(incoming?.colors || {}),
  },
  ticketImages: {
    ...defaultTheme.ticketImages,
    ...(incoming?.ticketImages || {}),
  },
  promoBanners:
    Array.isArray(incoming?.promoBanners) && incoming.promoBanners.length > 0
      ? incoming.promoBanners.filter((v) => typeof v === 'string' && v.trim()).map((v) => v.trim())
      : defaultTheme.promoBanners,
  featureCards:
    Array.isArray(incoming?.featureCards) && incoming.featureCards.length > 0
      ? incoming.featureCards
          .map((card) => ({
            title: String(card?.title || '').trim(),
            description: String(card?.description || '').trim(),
            imageUrl: String(card?.imageUrl || '').trim(),
          }))
          .filter((card) => card.title || card.description || card.imageUrl)
      : defaultTheme.featureCards,
  visitPlanning:
    Array.isArray(incoming?.visitPlanning) && incoming.visitPlanning.length > 0
      ? incoming.visitPlanning
          .map((item) => ({
            title: String(item?.title || '').trim(),
            description: String(item?.description || '').trim(),
          }))
          .filter((item) => item.title || item.description)
      : defaultTheme.visitPlanning,
  faqItems:
    Array.isArray(incoming?.faqItems) && incoming.faqItems.length > 0
      ? incoming.faqItems
          .map((item) => ({
            question: String(item?.question || '').trim(),
            answer: String(item?.answer || '').trim(),
          }))
          .filter((item) => item.question || item.answer)
      : defaultTheme.faqItems,
  policies: {
    ...defaultTheme.policies,
    ...(incoming?.policies || {}),
  },
});

export const getCurrentPublicTheme = (): PublicSiteTheme => activeTheme;

export const applyPublicTheme = (incoming?: Partial<PublicSiteTheme>): PublicSiteTheme => {
  activeTheme = mergeTheme(incoming);
  const root = document.documentElement;
  root.style.setProperty('--public-bg-1', activeTheme.colors.backgroundFrom);
  root.style.setProperty('--public-bg-2', activeTheme.colors.backgroundTo);
  root.style.setProperty('--public-bg-3', activeTheme.colors.secondary);
  root.style.setProperty('--public-text', activeTheme.colors.text);
  root.style.setProperty('--public-primary', activeTheme.colors.primary);
  root.style.setProperty('--public-secondary', activeTheme.colors.secondary);
  root.style.setProperty('--public-accent', activeTheme.colors.accent);
  root.style.setProperty('--public-font-family', activeTheme.fontFamily || 'Sora');
  return activeTheme;
};

export const loadPublicTheme = async (): Promise<PublicSiteTheme> => {
  const api = API_BASE_URL;
  const apiKey = import.meta.env.VITE_API_KEY;
  try {
    const res = await fetch(`${api}/api/public/site-theme`, {
      headers: apiKey ? { 'x-api-key': apiKey } : undefined,
    });
    if (!res.ok) return applyPublicTheme();
    const data = (await res.json()) as Partial<PublicSiteTheme>;
    return applyPublicTheme(data);
  } catch {
    return applyPublicTheme();
  }
};

export const resolvePublicTicketImage = (
  name?: string,
  category?: string | null,
  explicitUrl?: string | null
): string | null => {
  if (explicitUrl?.trim()) return explicitUrl.trim();

  const text = `${name || ''} ${category || ''}`.toLowerCase();
  if (!text.includes('meia')) return null;

  if (text.includes('jovem') || text.includes('estudante')) return activeTheme.ticketImages.meiaJovem;
  if (text.includes('pcd') || text.includes('cadeir') || text.includes('deficien')) return activeTheme.ticketImages.meiaPcd;
  if (text.includes('idos') || text.includes('senior') || text.includes('60+')) return activeTheme.ticketImages.meiaIdoso;
  if (text.includes('crianc') || text.includes('anivers')) return activeTheme.ticketImages.meiaCrianca;
  return activeTheme.ticketImages.meiaGeral;
};
