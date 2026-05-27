import fs from 'fs/promises';
import path from 'path';

function sanitizeThemeAssetRef(value: unknown, fallback = ''): string {
  const normalized = String(value || fallback || '').trim();
  if (!normalized) return '';
  if (/^blob:/i.test(normalized)) {
    return '';
  }
  if (/^data:/i.test(normalized)) {
    return normalized.slice(0, 2000000);
  }
  return normalized.slice(0, 2048);
}


export interface PublicSiteThemeSettings {
  brandName: string;
  heroBadgeLabel: string;
  heroTitle: string;
  heroSubtitle: string;
  heroPrimaryCtaLabel: string;
  heroSecondaryCtaLabel: string;
  heroShowWhatsappButton: boolean;
  heroInfoLines: string[];
  heroTrustBadges: string[];
  visitStepsTitle: string;
  visitSteps: Array<{
    title: string;
    description: string;
  }>;
  quickPurchaseTitle: string;
  quickPurchaseSubtitle: string;
  footerShowContactInfo: boolean;
  logoUrl: string;
  heroVideoUrl: string;
  heroVideoUrls: string[];
  heroVideoIntensity: 'low' | 'medium' | 'high';
  heroVideoFit: 'cover' | 'contain';
  heroVideoBlur: number;
  heroVideoScale: number;
  fontFamily: string;
  colors: {
    primary: string;
    secondary: string;
    accent: string;
    backgroundFrom: string;
    backgroundTo: string;
    text: string;
    surface: string;
    mutedText: string;
  };
  style: {
    preset: string;
    backgroundPattern: 'aurora' | 'mesh' | 'waves' | 'minimal';
    surfaceStyle: 'glass' | 'solid' | 'elevated';
    radiusStyle: 'soft' | 'rounded' | 'pill';
    motionStyle: 'smooth' | 'calm' | 'none';
  };
  customCss: string;
  googleAds: {
    enabled: boolean;
    adsId: string;
    conversionLabelPurchase: string;
    conversionLabelBeginCheckout: string;
    debug: boolean;
  };
  socialEnabled: boolean;
  footerSocialVariant: 'ultra_minimal' | 'luxury';
  showSocialIconsFooter: boolean;
  showShortcutLinksFooter: boolean;
  showFloatingSocialBar: boolean;
  socialLinks: {
    whatsapp: string;
    instagram: string;
    facebook: string;
    tiktok: string;
    youtube: string;
    linkedin: string;
    x: string;
  };
  shortcutLinks: Array<{
    label: string;
    url: string;
    enabled: boolean;
  }>;
  experiments: {
    hero: {
      enabled: boolean;
      variants: Array<{
        id: string;
        name: string;
        weight: number;
        heroTitle: string;
        heroSubtitle: string;
        heroPrimaryCtaLabel: string;
        heroSecondaryCtaLabel: string;
      }>;
    };
  };
  homeSections: Array<{
    id:
      | 'premium_highlights'
      | 'purchase_journey'
      | 'promo_banners'
      | 'feature_cards'
      | 'visit_planning'
      | 'ticket_comparator'
      | 'faq'
      | 'pricing_rules'
      | 'tickets_grid'
      | 'trust_reviews'
      | 'mobile_stepper';
    label: string;
    enabled: boolean;
    showOnDesktop: boolean;
    showOnMobile: boolean;
    order: number;
    mobileOrder: number;
  }>;
  ticketImages: {
    meiaGeral: string;
    meiaCrianca: string;
    meiaJovem: string;
    meiaPcd: string;
    meiaIdoso: string;
  };
  promoBanners: string[];
  promoBannersMobile: string[];
  featureCards: Array<{
    title: string;
    description: string;
    imageUrl: string;
  }>;
  visitPlanning: Array<{
    title: string;
    description: string;
  }>;
  premiumHighlights: Array<{
    label: string;
    value: string;
    detail: string;
  }>;
  purchaseJourney: Array<{
    step: string;
    title: string;
    description: string;
  }>;
  ticketComparator: Array<{
    profile: string;
    benefit: string;
  }>;
  visitorReviews: Array<{
    name: string;
    text: string;
    rating: string;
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
  buyerScreen: {
    logoUrl: string;
    logoHeight: number;
    waitingEyebrow: string;
    waitingTitle: string;
    waitingHighlight: string;
    waitingBadge: string;
    waitingHeadline: string;
    waitingDescription: string;
    waitingSideEyebrow: string;
    waitingSideTitle: string;
    waitingSideHighlight: string;
    waitingSideDescription: string;
    mediaItems: Array<{
      type: 'video' | 'image';
      url: string;
      posterUrl: string;
      title: string;
      caption: string;
    }>;
  };
}

export interface PublicSiteThemeVersion {
  id: string;
  createdAt: string;
  theme: PublicSiteThemeSettings;
}

const DEFAULT_THEME: PublicSiteThemeSettings = {
  brandName: 'Aquário de Ubatuba',
  heroBadgeLabel: 'Entrada oficial Aquário de Ubatuba',
  heroTitle: 'O oceano mais incrível do litoral começa aqui.',
  heroSubtitle: 'Garanta seus ingressos oficiais online, evite filas e entre com mais praticidade.',
  heroPrimaryCtaLabel: 'Ver ingressos',
  heroSecondaryCtaLabel: 'Ir para pagamento',
  heroShowWhatsappButton: true,
  heroInfoLines: [
    'Rua Guarani, 859 - Itaguá, Ubatuba/SP',
    'Atendimento: 09h às 22h',
    '+55 (12) 3834-1382',
    'contato@aquariodeubatuba.com.br',
  ],
  heroTrustBadges: [
    'Bilheteria oficial com QR Code imediato',
    'Pagamento seguro e confirmação automática',
    'Entrada rápida na catraca com token único',
    'Suporte de compra no WhatsApp',
  ],
  visitStepsTitle: 'Sua visita em 3 passos',
  visitSteps: [
    { title: 'Escolha a data', description: 'Selecione o dia da visita e veja disponibilidade.' },
    { title: 'Monte seu carrinho', description: 'Adicione ingressos e revise quantidades.' },
    { title: 'Acesso rapido', description: 'Pague e receba seu ingresso digital na hora.' },
  ],
  quickPurchaseTitle: 'Compra rápida',
  quickPurchaseSubtitle: 'Escolha a data e avance para a melhor oferta do dia.',
  footerShowContactInfo: true,
  logoUrl: '/branding/logo-aquaticket.png',
  heroVideoUrl: '',
  heroVideoUrls: [],
  heroVideoIntensity: 'medium',
  heroVideoFit: 'cover',
  heroVideoBlur: 0,
  heroVideoScale: 1,
  fontFamily: 'Sora',
  colors: {
    primary: '#22d3ee',
    secondary: '#1d4ed8',
    accent: '#14b8a6',
    backgroundFrom: '#e0f2fe',
    backgroundTo: '#1e3a8a',
    text: '#082f49',
    surface: '#f0f9ff',
    mutedText: '#0f766e',
  },
  style: {
    preset: 'atlantic_depths',
    backgroundPattern: 'waves',
    surfaceStyle: 'glass',
    radiusStyle: 'rounded',
    motionStyle: 'smooth',
  },
  customCss: '',
  googleAds: {
    enabled: false,
    adsId: '',
    conversionLabelPurchase: '',
    conversionLabelBeginCheckout: '',
    debug: false,
  },
  socialEnabled: true,
  footerSocialVariant: 'ultra_minimal',
  showSocialIconsFooter: true,
  showShortcutLinksFooter: true,
  showFloatingSocialBar: false,
  socialLinks: {
    whatsapp: 'https://wa.me/551238341382',
    instagram: '',
    facebook: '',
    tiktok: '',
    youtube: '',
    linkedin: '',
    x: '',
  },
  shortcutLinks: [
    { label: 'Como chegar', url: 'https://maps.google.com/?q=Rua+Guarani,+859,+Ubatuba', enabled: true },
    { label: 'Regras de visita', url: '#regras', enabled: true },
    { label: 'FAQ', url: '#faq', enabled: true },
    { label: 'WhatsApp grupos', url: 'https://wa.me/551238341382', enabled: true },
  ],
  experiments: {
    hero: {
      enabled: false,
      variants: [
        {
          id: 'control',
          name: 'Controle',
          weight: 100,
          heroTitle: 'O oceano mais incrível do litoral começa aqui.',
          heroSubtitle: 'Garanta seus ingressos oficiais online, evite filas e entre com mais praticidade.',
          heroPrimaryCtaLabel: 'Ver ingressos',
          heroSecondaryCtaLabel: 'Ir para pagamento',
        },
      ],
    },
  },
  homeSections: [
    { id: 'premium_highlights', label: 'Destaques Premium', enabled: true, showOnDesktop: true, showOnMobile: true, order: 5, mobileOrder: 5 },
    { id: 'purchase_journey', label: 'Jornada em 3 Passos', enabled: true, showOnDesktop: true, showOnMobile: true, order: 8, mobileOrder: 8 },
    { id: 'promo_banners', label: 'Banners Promocionais', enabled: true, showOnDesktop: true, showOnMobile: true, order: 10, mobileOrder: 10 },
    { id: 'feature_cards', label: 'Cards de Destaque', enabled: true, showOnDesktop: true, showOnMobile: true, order: 20, mobileOrder: 20 },
    { id: 'visit_planning', label: 'Planeje sua Visita', enabled: true, showOnDesktop: true, showOnMobile: true, order: 30, mobileOrder: 30 },
    { id: 'ticket_comparator', label: 'Comparador de Ingressos', enabled: true, showOnDesktop: true, showOnMobile: true, order: 35, mobileOrder: 35 },
    { id: 'faq', label: 'FAQ', enabled: true, showOnDesktop: true, showOnMobile: true, order: 40, mobileOrder: 40 },
    { id: 'pricing_rules', label: 'Valores e Regras', enabled: true, showOnDesktop: true, showOnMobile: true, order: 50, mobileOrder: 50 },
    { id: 'tickets_grid', label: 'Grade de Ingressos', enabled: true, showOnDesktop: true, showOnMobile: true, order: 60, mobileOrder: 60 },
    { id: 'trust_reviews', label: 'Confiança e Avaliações', enabled: true, showOnDesktop: true, showOnMobile: true, order: 70, mobileOrder: 70 },
    { id: 'mobile_stepper', label: 'Mini Stepper Mobile', enabled: true, showOnDesktop: false, showOnMobile: true, order: 80, mobileOrder: 1 },
  ],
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
  promoBannersMobile: [
    '/branding/promo-meia-geral.png',
    '/branding/promo-meia-jovem.png',
    '/branding/promo-meia-pcd.png',
    '/branding/promo-meia-professores.png',
  ],
  featureCards: [
    {
      title: 'Biodiversidade Marinha',
      description: 'Conheça espécies fascinantes em tanques temáticos e ambientes educativos.',
      imageUrl: '/branding/promo-meia-geral.png',
    },
    {
      title: 'Experiência em Família',
      description: 'Passeio ideal para todas as idades, com estrutura confortavel e visita guiada por circuito.',
      imageUrl: '/branding/promo-meia-jovem.png',
    },
    {
      title: 'Visita Acessível',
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
  premiumHighlights: [
    {
      label: 'Experiências disponíveis',
      value: '10+',
      detail: 'Ingressos e ofertas oficiais online',
    },
    {
      label: 'Categorias de visita',
      value: '3',
      detail: 'Opções para família, meia e grupos',
    },
    {
      label: 'Avaliação média',
      value: '4.8/5',
      detail: 'Baseado em feedback de visitantes',
    },
    {
      label: 'Tradição local',
      value: '28 anos',
      detail: 'Referência em turismo no litoral',
    },
  ],
  purchaseJourney: [
    {
      step: '01',
      title: 'Escolha a data ideal',
      description: 'Defina o melhor dia para a visita e veja disponibilidade em tempo real.',
    },
    {
      step: '02',
      title: 'Monte sua experiência',
      description: 'Selecione os ingressos por perfil e aproveite ofertas oficiais com rapidez.',
    },
    {
      step: '03',
      title: 'Finalize com segurança',
      description: 'Pagamento protegido e confirmação instantânea para entrar sem fila.',
    },
  ],
  ticketComparator: [
    {
      profile: 'Família',
      benefit: 'Melhor custo para passeio em grupo e crianças',
    },
    {
      profile: 'Casal',
      benefit: 'Experiência completa com compra rápida e flexível',
    },
    {
      profile: 'Estudante / Meia',
      benefit: 'Acesso oficial com benefício e validação no local',
    },
  ],
  visitorReviews: [
    {
      name: 'Família Martins',
      text: 'Compra simples, entrada rápida e uma experiência incrível para as crianças.',
      rating: '5.0',
    },
    {
      name: 'Escola Mar Azul',
      text: 'Agendamento de grupo funcionou muito bem. Equipe organizada e atenciosa.',
      rating: '4.9',
    },
    {
      name: 'Casal Andrade',
      text: 'Site claro, pagamento sem atrito e atendimento excelente no dia da visita.',
      rating: '4.8',
    },
  ],
  faqItems: [
    {
      question: 'Quais documentos sao aceitos para meia entrada?',
      answer: 'Apresente documento oficial com foto e comprovante valido da categoria de beneficio no acesso.',
    },
    {
      question: 'Crianças pequenas pagam ingresso?',
      answer: 'Crianças até 3 anos possuem gratuidade, mediante documento comprobatório.',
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
    privacyTitle: 'Política de privacidade',
    privacyText:
      'Os dados pessoais sao utilizados para emissao de ingressos, atendimento ao cliente, comunicacoes operacionais e obrigacoes legais.',
    cancellationTitle: 'Política de cancelamento',
    cancellationText:
      'Cancelamentos podem ser solicitados conforme os prazos e condicoes informados no checkout, observada a legislacao vigente.',
    refundTitle: 'Política de reembolso',
    refundText:
      'Quando aplicavel, o reembolso e realizado pelo mesmo meio de pagamento, conforme prazos do provedor financeiro.',
    usageTitle: 'Regras de uso do ingresso',
    usageText:
      'O ingresso e pessoal e pode exigir comprovacao para meia entrada ou gratuidade. Chegue com antecedencia para melhor fluxo de acesso.',
  },
  buyerScreen: {
    logoUrl: '',
    logoHeight: 44,
    waitingEyebrow: 'Tela do comprador',
    waitingTitle: 'Aguardando',
    waitingHighlight: 'novo pedido.',
    waitingBadge: 'Uma lembrança especial, começando aqui!',
    waitingHeadline: 'Cada passeio em família vira uma lembrança inesquecível.',
    waitingDescription:
      'Quando o caixa enviar a venda, esta tela mostrará a confirmação do próximo momento especial da sua família.',
    waitingSideEyebrow: 'Esperando a próxima história',
    waitingSideTitle: 'Um convite',
    waitingSideHighlight: 'para sonhar.',
    waitingSideDescription:
      'Enquanto a próxima venda não chega, a tela do comprador já prepara o clima do passeio com imagens e vídeos que despertam expectativa, encanto e memória afetiva.',
    mediaItems: [
      {
        type: 'video',
        url: '/customer-screen/hero-1.mp4',
        posterUrl: '/customer-screen/promo-meia-geral.png',
        title: 'Um mundo azul esperando pela próxima família.',
        caption: 'Imagens em movimento para transformar a espera em expectativa.',
      },
      {
        type: 'video',
        url: '/customer-screen/hero-2.mp4',
        posterUrl: '/customer-screen/promo-meia-professores.png',
        title: 'A próxima lembrança começa antes mesmo da compra.',
        caption: 'Luz, profundidade e atmosfera para encantar ainda na tela de espera.',
      },
      {
        type: 'image',
        url: '/customer-screen/promo-meia-geral.png',
        posterUrl: '',
        title: 'Cada detalhe prepara um momento especial.',
        caption: 'A espera também pode emocionar e valorizar a experiência.',
      },
      {
        type: 'image',
        url: '/customer-screen/promo-meia-professores.png',
        posterUrl: '',
        title: 'Um convite visual para viver algo memorável.',
        caption: 'Uma apresentação forte, limpa e pronta para surpreender.',
      },
    ],
  },
};

const THEME_PRESETS: Record<string, Partial<PublicSiteThemeSettings>> = {
  oceanic_luxe: {
    colors: {
      primary: '#06b6d4',
      secondary: '#0ea5e9',
      accent: '#22c55e',
      backgroundFrom: '#eff9ff',
      backgroundTo: '#c8ecff',
      text: '#0f2f49',
      surface: '#ffffff',
      mutedText: '#486a85',
    },
    style: {
      preset: 'oceanic_luxe',
      backgroundPattern: 'aurora',
      surfaceStyle: 'glass',
      radiusStyle: 'rounded',
      motionStyle: 'smooth',
    },
  },
  sunset_vibes: {
    colors: {
      primary: '#f97316',
      secondary: '#f43f5e',
      accent: '#facc15',
      backgroundFrom: '#fff1f2',
      backgroundTo: '#ffe4c7',
      text: '#431407',
      surface: '#fff7ed',
      mutedText: '#7c2d12',
    },
    style: {
      preset: 'sunset_vibes',
      backgroundPattern: 'mesh',
      surfaceStyle: 'elevated',
      radiusStyle: 'soft',
      motionStyle: 'calm',
    },
  },
  rainforest: {
    colors: {
      primary: '#16a34a',
      secondary: '#0f766e',
      accent: '#84cc16',
      backgroundFrom: '#ecfdf5',
      backgroundTo: '#dcfce7',
      text: '#14532d',
      surface: '#f0fdf4',
      mutedText: '#3f6212',
    },
    style: {
      preset: 'rainforest',
      backgroundPattern: 'waves',
      surfaceStyle: 'solid',
      radiusStyle: 'soft',
      motionStyle: 'calm',
    },
  },
  night_club: {
    colors: {
      primary: '#22d3ee',
      secondary: '#a855f7',
      accent: '#f59e0b',
      backgroundFrom: '#0f172a',
      backgroundTo: '#1e1b4b',
      text: '#e2e8f0',
      surface: '#111827',
      mutedText: '#93c5fd',
    },
    style: {
      preset: 'night_club',
      backgroundPattern: 'mesh',
      surfaceStyle: 'glass',
      radiusStyle: 'rounded',
      motionStyle: 'smooth',
    },
  },
  clean_minimal: {
    colors: {
      primary: '#2563eb',
      secondary: '#334155',
      accent: '#14b8a6',
      backgroundFrom: '#f8fafc',
      backgroundTo: '#e2e8f0',
      text: '#0f172a',
      surface: '#ffffff',
      mutedText: '#64748b',
    },
    style: {
      preset: 'clean_minimal',
      backgroundPattern: 'minimal',
      surfaceStyle: 'solid',
      radiusStyle: 'pill',
      motionStyle: 'none',
    },
  },
  coral_opera: {
    colors: {
      primary: '#ef4444',
      secondary: '#fb7185',
      accent: '#f59e0b',
      backgroundFrom: '#fff1f2',
      backgroundTo: '#ffe8d6',
      text: '#4c0519',
      surface: '#fff7ed',
      mutedText: '#9f1239',
    },
    style: {
      preset: 'coral_opera',
      backgroundPattern: 'mesh',
      surfaceStyle: 'elevated',
      radiusStyle: 'rounded',
      motionStyle: 'smooth',
    },
  },
  arctic_glow: {
    colors: {
      primary: '#0ea5e9',
      secondary: '#14b8a6',
      accent: '#84cc16',
      backgroundFrom: '#ecfeff',
      backgroundTo: '#dbeafe',
      text: '#082f49',
      surface: '#f8fafc',
      mutedText: '#155e75',
    },
    style: {
      preset: 'arctic_glow',
      backgroundPattern: 'aurora',
      surfaceStyle: 'glass',
      radiusStyle: 'soft',
      motionStyle: 'calm',
    },
  },
  obsidian_gold: {
    colors: {
      primary: '#eab308',
      secondary: '#f59e0b',
      accent: '#f97316',
      backgroundFrom: '#0a0a0a',
      backgroundTo: '#1f2937',
      text: '#fef3c7',
      surface: '#111827',
      mutedText: '#fbbf24',
    },
    style: {
      preset: 'obsidian_gold',
      backgroundPattern: 'waves',
      surfaceStyle: 'glass',
      radiusStyle: 'pill',
      motionStyle: 'smooth',
    },
  },
  atlantic_depths: {
    colors: {
      primary: '#22d3ee',
      secondary: '#1d4ed8',
      accent: '#14b8a6',
      backgroundFrom: '#e0f2fe',
      backgroundTo: '#1e3a8a',
      text: '#082f49',
      surface: '#f0f9ff',
      mutedText: '#0f766e',
    },
    style: {
      preset: 'atlantic_depths',
      backgroundPattern: 'waves',
      surfaceStyle: 'glass',
      radiusStyle: 'rounded',
      motionStyle: 'smooth',
    },
  },
  tropical_reef: {
    colors: {
      primary: '#06b6d4',
      secondary: '#0284c7',
      accent: '#f59e0b',
      backgroundFrom: '#ecfeff',
      backgroundTo: '#cffafe',
      text: '#164e63',
      surface: '#ffffff',
      mutedText: '#0f766e',
    },
    style: {
      preset: 'tropical_reef',
      backgroundPattern: 'aurora',
      surfaceStyle: 'elevated',
      radiusStyle: 'soft',
      motionStyle: 'calm',
    },
  },
};

const THEME_FILE_PATH = path.join(process.cwd(), 'runtime', 'public-site-theme.json');
const THEME_HISTORY_FILE_PATH = path.join(process.cwd(), 'runtime', 'public-site-theme-history.json');
const THEME_HISTORY_LIMIT = 60;

export class PublicSiteThemeService {
  static getDefaultTheme(): PublicSiteThemeSettings {
    return JSON.parse(JSON.stringify(DEFAULT_THEME));
  }

  static async getTheme(): Promise<PublicSiteThemeSettings> {
    try {
      const raw = await fs.readFile(THEME_FILE_PATH, 'utf8');
      const parsed = JSON.parse(raw) as Partial<PublicSiteThemeSettings>;
      return PublicSiteThemeService.mergeTheme(parsed);
    } catch {
      return PublicSiteThemeService.getDefaultTheme();
    }
  }

  static async saveTheme(input: Partial<PublicSiteThemeSettings>): Promise<PublicSiteThemeSettings> {
    const merged = PublicSiteThemeService.mergeTheme(input);
    await fs.mkdir(path.dirname(THEME_FILE_PATH), { recursive: true });
    await fs.writeFile(THEME_FILE_PATH, JSON.stringify(merged, null, 2), 'utf8');
    await PublicSiteThemeService.appendVersion(merged);
    return merged;
  }

  static async listVersions(limit = 20): Promise<Array<{ id: string; createdAt: string; preset: string; brandName: string }>> {
    try {
      const raw = await fs.readFile(THEME_HISTORY_FILE_PATH, 'utf8');
      const parsed = JSON.parse(raw) as PublicSiteThemeVersion[];
      return parsed
        .slice()
        .reverse()
        .slice(0, Math.max(1, limit))
        .map((item) => ({
          id: item.id,
          createdAt: item.createdAt,
          preset: item.theme.style?.preset || 'custom',
          brandName: item.theme.brandName || 'Sem nome',
        }));
    } catch {
      return [];
    }
  }

  static async restoreVersion(versionId: string): Promise<PublicSiteThemeSettings> {
    const id = String(versionId || '').trim();
    if (!id) throw new Error('VersionId obrigatorio');
    const raw = await fs.readFile(THEME_HISTORY_FILE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as PublicSiteThemeVersion[];
    const found = parsed.find((v) => v.id === id);
    if (!found) throw new Error('Versão não encontrada');
    const merged = PublicSiteThemeService.mergeTheme(found.theme);
    await fs.mkdir(path.dirname(THEME_FILE_PATH), { recursive: true });
    await fs.writeFile(THEME_FILE_PATH, JSON.stringify(merged, null, 2), 'utf8');
    await PublicSiteThemeService.appendVersion(merged);
    return merged;
  }

  private static async appendVersion(theme: PublicSiteThemeSettings): Promise<void> {
    const version: PublicSiteThemeVersion = {
      id: `v_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      createdAt: new Date().toISOString(),
      theme,
    };
    let current: PublicSiteThemeVersion[] = [];
    try {
      const raw = await fs.readFile(THEME_HISTORY_FILE_PATH, 'utf8');
      current = JSON.parse(raw) as PublicSiteThemeVersion[];
      if (!Array.isArray(current)) current = [];
    } catch {
      current = [];
    }
    const next = [...current, version].slice(-THEME_HISTORY_LIMIT);
    await fs.mkdir(path.dirname(THEME_HISTORY_FILE_PATH), { recursive: true });
    await fs.writeFile(THEME_HISTORY_FILE_PATH, JSON.stringify(next, null, 2), 'utf8');
  }

  private static mergeTheme(input?: Partial<PublicSiteThemeSettings>): PublicSiteThemeSettings {
    const base = PublicSiteThemeService.getDefaultTheme();
    const source = input || {};
    const presetKey = String(source.style?.preset || '').trim();
    const presetTheme = THEME_PRESETS[presetKey] || null;
    const workingBase = presetTheme
      ? {
          ...base,
          ...presetTheme,
          colors: { ...base.colors, ...(presetTheme.colors || {}) },
          style: { ...base.style, ...(presetTheme.style || {}) },
        }
      : base;
    const allowedPattern = new Set(['aurora', 'mesh', 'waves', 'minimal']);
    const allowedSurface = new Set(['glass', 'solid', 'elevated']);
    const allowedRadius = new Set(['soft', 'rounded', 'pill']);
    const allowedMotion = new Set(['smooth', 'calm', 'none']);

    const mergedStyle = {
      ...workingBase.style,
      ...(source.style || {}),
    };
    const sanitizeVideoUrl = (value: unknown): string => {
      const raw = String(value || '').trim();
      if (!raw) return '';
      if (/^blob:/i.test(raw)) return '';
      if (/^data:video\//i.test(raw)) return '';
      return raw.slice(0, 2048);
    };
    const sanitizeLinkUrl = (value: unknown): string => {
      const raw = String(value || '').trim();
      if (!raw) return '';
      if (/^javascript:/i.test(raw)) return '';
      return raw.slice(0, 512);
    };
    mergedStyle.backgroundPattern = allowedPattern.has(mergedStyle.backgroundPattern)
      ? mergedStyle.backgroundPattern
      : workingBase.style.backgroundPattern;
    mergedStyle.surfaceStyle = allowedSurface.has(mergedStyle.surfaceStyle)
      ? mergedStyle.surfaceStyle
      : workingBase.style.surfaceStyle;
    mergedStyle.radiusStyle = allowedRadius.has(mergedStyle.radiusStyle)
      ? mergedStyle.radiusStyle
      : workingBase.style.radiusStyle;
    mergedStyle.motionStyle = allowedMotion.has(mergedStyle.motionStyle)
      ? mergedStyle.motionStyle
      : workingBase.style.motionStyle;

    return {
      ...workingBase,
      ...source,
      heroBadgeLabel: String(source.heroBadgeLabel || workingBase.heroBadgeLabel || '').trim().slice(0, 120),
      heroPrimaryCtaLabel: String(source.heroPrimaryCtaLabel || workingBase.heroPrimaryCtaLabel || '').trim(),
      heroSecondaryCtaLabel: String(source.heroSecondaryCtaLabel || workingBase.heroSecondaryCtaLabel || '').trim(),
      heroShowWhatsappButton: Boolean(
        source.heroShowWhatsappButton ?? workingBase.heroShowWhatsappButton ?? true
      ),
      heroInfoLines:
        Array.isArray(source.heroInfoLines) && source.heroInfoLines.length > 0
          ? source.heroInfoLines.map((v) => String(v || '').trim().slice(0, 180)).filter(Boolean).slice(0, 8)
          : workingBase.heroInfoLines,
      heroTrustBadges:
        Array.isArray(source.heroTrustBadges) && source.heroTrustBadges.length > 0
          ? source.heroTrustBadges.map((v) => String(v || '').trim().slice(0, 180)).filter(Boolean).slice(0, 8)
          : workingBase.heroTrustBadges,
      visitStepsTitle: String(source.visitStepsTitle || workingBase.visitStepsTitle || '').trim().slice(0, 120),
      visitSteps:
        Array.isArray(source.visitSteps) && source.visitSteps.length > 0
          ? source.visitSteps
              .map((step) => ({
                title: String(step?.title || '').trim().slice(0, 120),
                description: String(step?.description || '').trim().slice(0, 220),
              }))
              .slice(0, 3)
          : workingBase.visitSteps,
      quickPurchaseTitle: String(source.quickPurchaseTitle || workingBase.quickPurchaseTitle || '').trim().slice(0, 120),
      quickPurchaseSubtitle: String(source.quickPurchaseSubtitle || workingBase.quickPurchaseSubtitle || '').trim().slice(0, 220),
      footerShowContactInfo: Boolean(source.footerShowContactInfo ?? workingBase.footerShowContactInfo ?? true),
      heroVideoUrl: sanitizeVideoUrl(source.heroVideoUrl || workingBase.heroVideoUrl || ''),
      heroVideoUrls:
        Array.isArray(source.heroVideoUrls) && source.heroVideoUrls.length > 0
          ? source.heroVideoUrls
              .map((v) => sanitizeVideoUrl(v))
              .filter(Boolean)
              .slice(0, 8)
          : workingBase.heroVideoUrls,
      heroVideoIntensity: (() => {
        const value = String(source.heroVideoIntensity || workingBase.heroVideoIntensity || 'medium')
          .trim()
          .toLowerCase();
        if (value === 'low' || value === 'high' || value === 'medium') return value;
        return 'medium';
      })(),
      heroVideoFit: (() => {
        const value = String(source.heroVideoFit || workingBase.heroVideoFit || 'cover')
          .trim()
          .toLowerCase();
        if (value === 'contain') return 'contain';
        return 'cover';
      })(),
      heroVideoBlur: (() => {
        const value = Number(source.heroVideoBlur ?? workingBase.heroVideoBlur ?? 0);
        if (!Number.isFinite(value)) return 0;
        return Math.max(0, Math.min(4, value));
      })(),
      heroVideoScale: (() => {
        const value = Number(source.heroVideoScale ?? workingBase.heroVideoScale ?? 1);
        if (!Number.isFinite(value)) return 1;
        return Math.max(0.8, Math.min(1.2, value));
      })(),
      customCss: String(source.customCss ?? workingBase.customCss ?? '').slice(0, 12000),
      googleAds: {
        enabled: Boolean(source.googleAds?.enabled ?? workingBase.googleAds.enabled),
        adsId: String(source.googleAds?.adsId || workingBase.googleAds.adsId || '').trim().slice(0, 64),
        conversionLabelPurchase: String(
          source.googleAds?.conversionLabelPurchase || workingBase.googleAds.conversionLabelPurchase || ''
        )
          .trim()
          .slice(0, 128),
        conversionLabelBeginCheckout: String(
          source.googleAds?.conversionLabelBeginCheckout || workingBase.googleAds.conversionLabelBeginCheckout || ''
        )
          .trim()
          .slice(0, 128),
        debug: Boolean(source.googleAds?.debug ?? workingBase.googleAds.debug),
      },
      socialEnabled: Boolean(source.socialEnabled ?? workingBase.socialEnabled ?? true),
      footerSocialVariant: (() => {
        const value = String(source.footerSocialVariant || workingBase.footerSocialVariant || 'ultra_minimal')
          .trim()
          .toLowerCase();
        return value === 'luxury' ? 'luxury' : 'ultra_minimal';
      })(),
      showSocialIconsFooter: Boolean(source.showSocialIconsFooter ?? workingBase.showSocialIconsFooter ?? true),
      showShortcutLinksFooter: Boolean(source.showShortcutLinksFooter ?? workingBase.showShortcutLinksFooter ?? true),
      showFloatingSocialBar: Boolean(source.showFloatingSocialBar ?? workingBase.showFloatingSocialBar ?? false),
      socialLinks: {
        whatsapp: sanitizeLinkUrl(source.socialLinks?.whatsapp || workingBase.socialLinks?.whatsapp || ''),
        instagram: sanitizeLinkUrl(source.socialLinks?.instagram || workingBase.socialLinks?.instagram || ''),
        facebook: sanitizeLinkUrl(source.socialLinks?.facebook || workingBase.socialLinks?.facebook || ''),
        tiktok: sanitizeLinkUrl(source.socialLinks?.tiktok || workingBase.socialLinks?.tiktok || ''),
        youtube: sanitizeLinkUrl(source.socialLinks?.youtube || workingBase.socialLinks?.youtube || ''),
        linkedin: sanitizeLinkUrl(source.socialLinks?.linkedin || workingBase.socialLinks?.linkedin || ''),
        x: sanitizeLinkUrl(source.socialLinks?.x || workingBase.socialLinks?.x || ''),
      },
      shortcutLinks:
        Array.isArray(source.shortcutLinks) && source.shortcutLinks.length > 0
          ? source.shortcutLinks
              .map((item) => ({
                label: String(item?.label || '').trim().slice(0, 40),
                url: sanitizeLinkUrl(item?.url || ''),
                enabled: Boolean(item?.enabled ?? true),
              }))
              .filter((item) => item.label && item.url)
              .slice(0, 8)
          : workingBase.shortcutLinks,
      experiments: {
        hero: {
          enabled: Boolean(source.experiments?.hero?.enabled ?? workingBase.experiments.hero.enabled),
          variants:
            Array.isArray(source.experiments?.hero?.variants) && source.experiments!.hero!.variants.length > 0
              ? source.experiments!.hero!.variants
                  .map((variant) => ({
                    id: String(variant?.id || '').trim() || `variant_${Math.random().toString(36).slice(2, 8)}`,
                    name: String(variant?.name || '').trim() || 'Variante',
                    weight: Number.isFinite(Number(variant?.weight)) ? Math.max(1, Number(variant?.weight)) : 1,
                    heroTitle: String(variant?.heroTitle || '').trim(),
                    heroSubtitle: String(variant?.heroSubtitle || '').trim(),
                    heroPrimaryCtaLabel: String(variant?.heroPrimaryCtaLabel || '').trim(),
                    heroSecondaryCtaLabel: String(variant?.heroSecondaryCtaLabel || '').trim(),
                  }))
                  .slice(0, 10)
              : workingBase.experiments.hero.variants,
        },
      },
      homeSections: (() => {
        const allowed = new Set([
          'premium_highlights',
          'purchase_journey',
          'promo_banners',
          'feature_cards',
          'visit_planning',
          'ticket_comparator',
          'faq',
          'pricing_rules',
          'tickets_grid',
          'trust_reviews',
          'mobile_stepper',
        ]);
        const baseMap = new Map(workingBase.homeSections.map((section) => [section.id, section]));
        const incoming = Array.isArray(source.homeSections) ? source.homeSections : [];
        for (const item of incoming) {
          const id = String(item?.id || '').trim();
          if (!allowed.has(id)) continue;
          const current = baseMap.get(id as PublicSiteThemeSettings['homeSections'][number]['id']);
          baseMap.set(id as PublicSiteThemeSettings['homeSections'][number]['id'], {
            id: id as PublicSiteThemeSettings['homeSections'][number]['id'],
            label: String(item?.label || current?.label || 'Secao').trim(),
            enabled: item?.enabled !== false,
            showOnDesktop:
              typeof item?.showOnDesktop === 'boolean' ? item.showOnDesktop : current?.showOnDesktop !== false,
            showOnMobile:
              typeof item?.showOnMobile === 'boolean' ? item.showOnMobile : current?.showOnMobile !== false,
            order: Number.isFinite(Number(item?.order)) ? Number(item?.order) : current?.order || 999,
            mobileOrder: Number.isFinite(Number(item?.mobileOrder))
              ? Number(item.mobileOrder)
              : current?.mobileOrder || current?.order || 999,
          });
        }
        return Array.from(baseMap.values()).sort((a, b) => a.order - b.order);
      })(),
      colors: {
        ...workingBase.colors,
        ...(source.colors || {}),
      },
      style: mergedStyle,
      ticketImages: {
        ...workingBase.ticketImages,
        ...(source.ticketImages || {}),
      },
      promoBanners:
        Array.isArray(source.promoBanners) && source.promoBanners.length > 0
          ? source.promoBanners.filter((v) => typeof v === 'string' && v.trim()).map((v) => v.trim())
          : workingBase.promoBanners,
      promoBannersMobile:
        Array.isArray(source.promoBannersMobile) && source.promoBannersMobile.length > 0
          ? source.promoBannersMobile
              .filter((v) => typeof v === 'string' && v.trim())
              .map((v) => v.trim())
          : workingBase.promoBannersMobile,
      featureCards:
        Array.isArray(source.featureCards) && source.featureCards.length > 0
          ? source.featureCards
              .map((card) => ({
                title: String(card?.title || '').trim(),
                description: String(card?.description || '').trim(),
                imageUrl: String(card?.imageUrl || '').trim(),
              }))
              .filter((card) => card.title || card.description || card.imageUrl)
          : workingBase.featureCards,
      visitPlanning:
        Array.isArray(source.visitPlanning) && source.visitPlanning.length > 0
          ? source.visitPlanning
              .map((item) => ({
                title: String(item?.title || '').trim(),
                description: String(item?.description || '').trim(),
              }))
              .filter((item) => item.title || item.description)
          : workingBase.visitPlanning,
      premiumHighlights:
        Array.isArray(source.premiumHighlights) && source.premiumHighlights.length > 0
          ? source.premiumHighlights
              .map((item) => ({
                label: String(item?.label || '').trim().slice(0, 80),
                value: String(item?.value || '').trim().slice(0, 40),
                detail: String(item?.detail || '').trim().slice(0, 140),
              }))
              .filter((item) => item.label || item.value || item.detail)
              .slice(0, 4)
          : workingBase.premiumHighlights,
      purchaseJourney:
        Array.isArray(source.purchaseJourney) && source.purchaseJourney.length > 0
          ? source.purchaseJourney
              .map((item, index) => ({
                step: String(item?.step || `${index + 1}`.padStart(2, '0'))
                  .trim()
                  .slice(0, 8),
                title: String(item?.title || '').trim().slice(0, 100),
                description: String(item?.description || '').trim().slice(0, 220),
              }))
              .filter((item) => item.step || item.title || item.description)
              .slice(0, 3)
          : workingBase.purchaseJourney,
      ticketComparator:
        Array.isArray(source.ticketComparator) && source.ticketComparator.length > 0
          ? source.ticketComparator
              .map((item) => ({
                profile: String(item?.profile || '').trim().slice(0, 80),
                benefit: String(item?.benefit || '').trim().slice(0, 180),
              }))
              .filter((item) => item.profile || item.benefit)
              .slice(0, 3)
          : workingBase.ticketComparator,
      visitorReviews:
        Array.isArray(source.visitorReviews) && source.visitorReviews.length > 0
          ? source.visitorReviews
              .map((item) => ({
                name: String(item?.name || '').trim().slice(0, 80),
                text: String(item?.text || '').trim().slice(0, 260),
                rating: String(item?.rating || '').trim().slice(0, 10),
              }))
              .filter((item) => item.name || item.text || item.rating)
              .slice(0, 3)
          : workingBase.visitorReviews,
      faqItems:
        Array.isArray(source.faqItems) && source.faqItems.length > 0
          ? source.faqItems
              .map((item) => ({
                question: String(item?.question || '').trim(),
                answer: String(item?.answer || '').trim(),
              }))
              .filter((item) => item.question || item.answer)
          : workingBase.faqItems,
      policies: {
        ...workingBase.policies,
        ...(source.policies || {}),
      },
      buyerScreen: {
        logoUrl: sanitizeThemeAssetRef(source.buyerScreen?.logoUrl, workingBase.buyerScreen.logoUrl),
        logoHeight: Math.max(20, Math.min(96, Number(source.buyerScreen?.logoHeight ?? workingBase.buyerScreen.logoHeight ?? 44) || 44)),
        waitingEyebrow: String(source.buyerScreen?.waitingEyebrow || workingBase.buyerScreen.waitingEyebrow || '')
          .trim()
          .slice(0, 80),
        waitingTitle: String(source.buyerScreen?.waitingTitle || workingBase.buyerScreen.waitingTitle || '')
          .trim()
          .slice(0, 80),
        waitingHighlight: String(source.buyerScreen?.waitingHighlight || workingBase.buyerScreen.waitingHighlight || '')
          .trim()
          .slice(0, 120),
        waitingBadge: String(source.buyerScreen?.waitingBadge || workingBase.buyerScreen.waitingBadge || '')
          .trim()
          .slice(0, 180),
        waitingHeadline: String(source.buyerScreen?.waitingHeadline || workingBase.buyerScreen.waitingHeadline || '')
          .trim()
          .slice(0, 220),
        waitingDescription: String(source.buyerScreen?.waitingDescription || workingBase.buyerScreen.waitingDescription || '')
          .trim()
          .slice(0, 400),
        waitingSideEyebrow: String(source.buyerScreen?.waitingSideEyebrow || workingBase.buyerScreen.waitingSideEyebrow || '')
          .trim()
          .slice(0, 120),
        waitingSideTitle: String(source.buyerScreen?.waitingSideTitle || workingBase.buyerScreen.waitingSideTitle || '')
          .trim()
          .slice(0, 120),
        waitingSideHighlight: String(source.buyerScreen?.waitingSideHighlight || workingBase.buyerScreen.waitingSideHighlight || '')
          .trim()
          .slice(0, 180),
        waitingSideDescription: String(source.buyerScreen?.waitingSideDescription || workingBase.buyerScreen.waitingSideDescription || '')
          .trim()
          .slice(0, 500),
        mediaItems:
          Array.isArray(source.buyerScreen?.mediaItems) && source.buyerScreen.mediaItems.length > 0
            ? source.buyerScreen.mediaItems
                .map((item) => ({
                  type: (String(item?.type || '').trim().toLowerCase() === 'image' ? 'image' : 'video') as 'image' | 'video',
                  url: sanitizeThemeAssetRef(item?.url),
                  posterUrl: sanitizeThemeAssetRef(item?.posterUrl),
                  title: String(item?.title || '').trim().slice(0, 140),
                  caption: String(item?.caption || '').trim().slice(0, 220),
                }))
                .filter((item) => item.url)
                .slice(0, 8)
            : workingBase.buyerScreen.mediaItems,
      },
    };
  }
}



