import { API_BASE_URL } from '../lib/apiBase';

export interface PublicSiteTheme {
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
  showPurchaseProgress: boolean;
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
  activeExperimentVariantId?: string;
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
}

const defaultTheme: PublicSiteTheme = {
  brandName: 'Aquário de Ubatuba',
  heroBadgeLabel: 'Agendamento de grupos',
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
    'Agendamento de grupos no WhatsApp',
  ],
  visitStepsTitle: 'Sua visita em 3 passos',
  visitSteps: [
    { title: 'Escolha a data', description: 'Selecione o dia da visita e veja disponibilidade.' },
    { title: 'Monte seu carrinho', description: 'Adicione ingressos e revise quantidades.' },
    { title: 'Acesso rapido', description: 'Pague e receba seu ingresso digital na hora.' },
  ],
  quickPurchaseTitle: 'Compra rápida',
  quickPurchaseSubtitle: 'Escolha a data e avance para a melhor oferta do dia.',
  showPurchaseProgress: true,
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
};

const themePresets: Record<string, Partial<PublicSiteTheme>> = {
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

let activeTheme: PublicSiteTheme = { ...defaultTheme };

const mergeTheme = (incoming?: Partial<PublicSiteTheme>): PublicSiteTheme => ({
  ...defaultTheme,
  ...((() => {
    const preset = String(incoming?.style?.preset || '').trim();
    const presetTheme = themePresets[preset] || null;
    if (!presetTheme) return {};
    return {
      ...presetTheme,
      colors: { ...(presetTheme.colors || {}) },
      style: { ...(presetTheme.style || {}) },
    };
  })()),
  ...(incoming || {}),
  heroVideoUrl: String(incoming?.heroVideoUrl || defaultTheme.heroVideoUrl || '').trim(),
  heroVideoUrls:
    Array.isArray(incoming?.heroVideoUrls) && incoming.heroVideoUrls.length > 0
      ? incoming.heroVideoUrls
          .filter((v) => typeof v === 'string' && v.trim())
          .map((v) => v.trim())
          .slice(0, 8)
      : defaultTheme.heroVideoUrls,
  heroVideoIntensity: (() => {
    const value = String(incoming?.heroVideoIntensity || defaultTheme.heroVideoIntensity || 'medium').trim().toLowerCase();
    if (value === 'low' || value === 'high' || value === 'medium') return value;
    return 'medium';
  })(),
  heroVideoFit: (() => {
    const value = String(incoming?.heroVideoFit || defaultTheme.heroVideoFit || 'cover').trim().toLowerCase();
    if (value === 'contain') return 'contain';
    return 'cover';
  })(),
  heroVideoBlur: (() => {
    const value = Number(incoming?.heroVideoBlur ?? defaultTheme.heroVideoBlur ?? 0);
    if (!Number.isFinite(value)) return 0;
    return Math.max(0, Math.min(4, value));
  })(),
  heroVideoScale: (() => {
    const value = Number(incoming?.heroVideoScale ?? defaultTheme.heroVideoScale ?? 1);
    if (!Number.isFinite(value)) return 1;
    return Math.max(0.8, Math.min(1.2, value));
  })(),
  heroPrimaryCtaLabel: String(incoming?.heroPrimaryCtaLabel || defaultTheme.heroPrimaryCtaLabel || '').trim(),
  heroSecondaryCtaLabel: String(incoming?.heroSecondaryCtaLabel || defaultTheme.heroSecondaryCtaLabel || '').trim(),
  heroShowWhatsappButton: Boolean(incoming?.heroShowWhatsappButton ?? defaultTheme.heroShowWhatsappButton ?? true),
  footerShowContactInfo: Boolean(incoming?.footerShowContactInfo ?? defaultTheme.footerShowContactInfo ?? true),
  socialEnabled: Boolean(incoming?.socialEnabled ?? defaultTheme.socialEnabled ?? true),
  footerSocialVariant:
    String(incoming?.footerSocialVariant || defaultTheme.footerSocialVariant || 'ultra_minimal')
      .toLowerCase()
      .trim() === 'luxury'
      ? 'luxury'
      : 'ultra_minimal',
  showSocialIconsFooter: Boolean(incoming?.showSocialIconsFooter ?? defaultTheme.showSocialIconsFooter ?? true),
  showShortcutLinksFooter: Boolean(incoming?.showShortcutLinksFooter ?? defaultTheme.showShortcutLinksFooter ?? true),
  showFloatingSocialBar: Boolean(incoming?.showFloatingSocialBar ?? defaultTheme.showFloatingSocialBar ?? false),
  socialLinks: {
    whatsapp: String(incoming?.socialLinks?.whatsapp || defaultTheme.socialLinks.whatsapp || '').trim().slice(0, 512),
    instagram: String(incoming?.socialLinks?.instagram || defaultTheme.socialLinks.instagram || '').trim().slice(0, 512),
    facebook: String(incoming?.socialLinks?.facebook || defaultTheme.socialLinks.facebook || '').trim().slice(0, 512),
    tiktok: String(incoming?.socialLinks?.tiktok || defaultTheme.socialLinks.tiktok || '').trim().slice(0, 512),
    youtube: String(incoming?.socialLinks?.youtube || defaultTheme.socialLinks.youtube || '').trim().slice(0, 512),
    linkedin: String(incoming?.socialLinks?.linkedin || defaultTheme.socialLinks.linkedin || '').trim().slice(0, 512),
    x: String(incoming?.socialLinks?.x || defaultTheme.socialLinks.x || '').trim().slice(0, 512),
  },
  shortcutLinks:
    Array.isArray(incoming?.shortcutLinks) && incoming!.shortcutLinks!.length > 0
      ? incoming!.shortcutLinks!
          .map((item) => ({
            label: String(item?.label || '').trim().slice(0, 40),
            url: String(item?.url || '').trim().slice(0, 512),
            enabled: Boolean(item?.enabled ?? true),
          }))
          .filter((item) => item.label && item.url)
          .slice(0, 8)
      : defaultTheme.shortcutLinks,
  customCss: String(incoming?.customCss ?? defaultTheme.customCss ?? '').slice(0, 12000),
  googleAds: {
    enabled: Boolean(incoming?.googleAds?.enabled ?? defaultTheme.googleAds.enabled),
    adsId: String(incoming?.googleAds?.adsId || defaultTheme.googleAds.adsId || '').trim(),
    conversionLabelPurchase: String(
      incoming?.googleAds?.conversionLabelPurchase || defaultTheme.googleAds.conversionLabelPurchase || ''
    ).trim(),
    conversionLabelBeginCheckout: String(
      incoming?.googleAds?.conversionLabelBeginCheckout || defaultTheme.googleAds.conversionLabelBeginCheckout || ''
    ).trim(),
    debug: Boolean(incoming?.googleAds?.debug ?? defaultTheme.googleAds.debug),
  },
  colors: {
    ...defaultTheme.colors,
    ...(incoming?.colors || {}),
  },
  style: {
    ...defaultTheme.style,
    ...(incoming?.style || {}),
  },
  experiments: {
    hero: {
      enabled: Boolean(incoming?.experiments?.hero?.enabled ?? defaultTheme.experiments.hero.enabled),
      variants:
        Array.isArray(incoming?.experiments?.hero?.variants) && incoming!.experiments!.hero!.variants.length > 0
          ? incoming!.experiments!.hero!.variants.map((variant) => ({
              id: String(variant?.id || '').trim() || `variant_${Math.random().toString(36).slice(2, 8)}`,
              name: String(variant?.name || '').trim() || 'Variante',
              weight: Number.isFinite(Number(variant?.weight)) ? Math.max(1, Number(variant?.weight)) : 1,
              heroTitle: String(variant?.heroTitle || '').trim(),
              heroSubtitle: String(variant?.heroSubtitle || '').trim(),
              heroPrimaryCtaLabel: String(variant?.heroPrimaryCtaLabel || '').trim(),
              heroSecondaryCtaLabel: String(variant?.heroSecondaryCtaLabel || '').trim(),
            }))
          : defaultTheme.experiments.hero.variants,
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
    const baseMap = new Map(defaultTheme.homeSections.map((section) => [section.id, section]));
    const incomingSections = Array.isArray(incoming?.homeSections) ? incoming.homeSections : [];
    for (const item of incomingSections) {
      const id = String(item?.id || '').trim();
      if (!allowed.has(id)) continue;
      const current = baseMap.get(id as PublicSiteTheme['homeSections'][number]['id']);
      baseMap.set(id as PublicSiteTheme['homeSections'][number]['id'], {
        id: id as PublicSiteTheme['homeSections'][number]['id'],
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
  heroBadgeLabel: String(incoming?.heroBadgeLabel || defaultTheme.heroBadgeLabel || '').trim(),
  heroInfoLines:
    Array.isArray(incoming?.heroInfoLines) && incoming.heroInfoLines.length > 0
      ? incoming.heroInfoLines.map((v) => String(v || '').trim()).filter(Boolean).slice(0, 8)
      : defaultTheme.heroInfoLines,
  heroTrustBadges:
    Array.isArray(incoming?.heroTrustBadges) && incoming.heroTrustBadges.length > 0
      ? incoming.heroTrustBadges.map((v) => String(v || '').trim()).filter(Boolean).slice(0, 8)
      : defaultTheme.heroTrustBadges,
  visitStepsTitle: String(incoming?.visitStepsTitle || defaultTheme.visitStepsTitle || '').trim(),
  visitSteps:
    Array.isArray(incoming?.visitSteps) && incoming.visitSteps.length > 0
      ? incoming.visitSteps
          .map((step) => ({
            title: String(step?.title || '').trim(),
            description: String(step?.description || '').trim(),
          }))
          .slice(0, 3)
      : defaultTheme.visitSteps,
  quickPurchaseTitle: String(incoming?.quickPurchaseTitle || defaultTheme.quickPurchaseTitle || '').trim(),
  quickPurchaseSubtitle: String(incoming?.quickPurchaseSubtitle || defaultTheme.quickPurchaseSubtitle || '').trim(),
  showPurchaseProgress:
    typeof incoming?.showPurchaseProgress === 'boolean'
      ? incoming.showPurchaseProgress
      : defaultTheme.showPurchaseProgress,
  ticketImages: {
    ...defaultTheme.ticketImages,
    ...(incoming?.ticketImages || {}),
  },
  promoBanners:
    Array.isArray(incoming?.promoBanners) && incoming.promoBanners.length > 0
      ? incoming.promoBanners.filter((v) => typeof v === 'string' && v.trim()).map((v) => v.trim())
      : defaultTheme.promoBanners,
  promoBannersMobile:
    Array.isArray(incoming?.promoBannersMobile) && incoming.promoBannersMobile.length > 0
      ? incoming.promoBannersMobile.filter((v) => typeof v === 'string' && v.trim()).map((v) => v.trim())
      : defaultTheme.promoBannersMobile,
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
  premiumHighlights:
    Array.isArray(incoming?.premiumHighlights) && incoming.premiumHighlights.length > 0
      ? incoming.premiumHighlights
          .map((item) => ({
            label: String(item?.label || '').trim().slice(0, 80),
            value: String(item?.value || '').trim().slice(0, 40),
            detail: String(item?.detail || '').trim().slice(0, 140),
          }))
          .filter((item) => item.label || item.value || item.detail)
          .slice(0, 4)
      : defaultTheme.premiumHighlights,
  purchaseJourney:
    Array.isArray(incoming?.purchaseJourney) && incoming.purchaseJourney.length > 0
      ? incoming.purchaseJourney
          .map((item, index) => ({
            step: String(item?.step || `${index + 1}`.padStart(2, '0'))
              .trim()
              .slice(0, 8),
            title: String(item?.title || '').trim().slice(0, 100),
            description: String(item?.description || '').trim().slice(0, 220),
          }))
          .filter((item) => item.step || item.title || item.description)
          .slice(0, 3)
      : defaultTheme.purchaseJourney,
  ticketComparator:
    Array.isArray(incoming?.ticketComparator) && incoming.ticketComparator.length > 0
      ? incoming.ticketComparator
          .map((item) => ({
            profile: String(item?.profile || '').trim().slice(0, 80),
            benefit: String(item?.benefit || '').trim().slice(0, 180),
          }))
          .filter((item) => item.profile || item.benefit)
          .slice(0, 3)
      : defaultTheme.ticketComparator,
  visitorReviews:
    Array.isArray(incoming?.visitorReviews) && incoming.visitorReviews.length > 0
      ? incoming.visitorReviews
          .map((item) => ({
            name: String(item?.name || '').trim().slice(0, 80),
            text: String(item?.text || '').trim().slice(0, 260),
            rating: String(item?.rating || '').trim().slice(0, 10),
          }))
          .filter((item) => item.name || item.text || item.rating)
          .slice(0, 3)
      : defaultTheme.visitorReviews,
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
  root.style.setProperty('--public-surface', activeTheme.colors.surface);
  root.style.setProperty('--public-muted-text', activeTheme.colors.mutedText);
  root.style.setProperty('--public-font-family', activeTheme.fontFamily || 'Sora');
  root.setAttribute('data-public-pattern', activeTheme.style.backgroundPattern || 'aurora');
  root.setAttribute('data-public-surface', activeTheme.style.surfaceStyle || 'glass');
  root.setAttribute('data-public-radius', activeTheme.style.radiusStyle || 'rounded');
  root.setAttribute('data-public-motion', activeTheme.style.motionStyle || 'smooth');

  const customStyleId = 'public-theme-custom-css';
  let styleEl = document.getElementById(customStyleId) as HTMLStyleElement | null;
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = customStyleId;
    document.head.appendChild(styleEl);
  }
  styleEl.textContent = activeTheme.customCss || '';
  return activeTheme;
};

export const loadPublicTheme = async (options?: { lite?: boolean }): Promise<PublicSiteTheme> => {
  const api = API_BASE_URL;
  const apiKey = import.meta.env.VITE_API_KEY;
  try {
    const liteQuery = options?.lite ? '?lite=1' : '';
    const res = await fetch(`${api}/api/public/site-theme${liteQuery}`, {
      cache: 'default',
      headers: apiKey ? { 'x-api-key': apiKey } : undefined,
    });
    if (!res.ok) return applyPublicTheme();
    const data = (await res.json()) as Partial<PublicSiteTheme>;
    const applied = applyPublicTheme(data);
    return applyHeroExperiment(applied);
  } catch {
    const applied = applyPublicTheme();
    return applyHeroExperiment(applied);
  }
};

const pickWeightedVariant = (theme: PublicSiteTheme): PublicSiteTheme['experiments']['hero']['variants'][number] | null => {
  const variants = theme.experiments?.hero?.variants || [];
  if (!theme.experiments?.hero?.enabled || variants.length === 0) return null;
  const total = variants.reduce((sum, v) => sum + Math.max(1, Number(v.weight || 1)), 0);
  let cursor = Math.random() * total;
  for (const variant of variants) {
    cursor -= Math.max(1, Number(variant.weight || 1));
    if (cursor <= 0) return variant;
  }
  return variants[variants.length - 1] || null;
};

const applyHeroExperiment = (theme: PublicSiteTheme): PublicSiteTheme => {
  const chosen = pickWeightedVariant(theme);
  if (!chosen) return theme;
  return {
    ...theme,
    activeExperimentVariantId: chosen.id,
    heroTitle: chosen.heroTitle || theme.heroTitle,
    heroSubtitle: chosen.heroSubtitle || theme.heroSubtitle,
    heroPrimaryCtaLabel: chosen.heroPrimaryCtaLabel || theme.heroPrimaryCtaLabel,
    heroSecondaryCtaLabel: chosen.heroSecondaryCtaLabel || theme.heroSecondaryCtaLabel,
  };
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

