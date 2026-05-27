import { useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { API_BASE_URL } from '../../lib/apiBase';
import { saveBrandProfileFromCompany } from '../../constants/brandPrint';
import { CenteredNotice } from '../../components/CenteredNotice';

type TaxRegime = 'SIMPLES_NACIONAL' | 'LUCRO_PRESUMIDO' | 'LUCRO_REAL' | 'MEI';
type FiscalEnv = 'PRODUCAO' | 'HOMOLOGACAO';

type Notice = { type: 'success' | 'error'; text: string } | null;
type GeralTab = 'empresa' | 'fiscal' | 'site';
type SiteSubTab = 'tema' | 'layout' | 'midia' | 'comprador' | 'conteudo' | 'marketing' | 'avancado';
type BannerQualityStatus = 'checking' | 'ok' | 'warn' | 'empty';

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

interface PublicThemeVersionInfo {
  id: string;
  createdAt: string;
  preset: string;
  brandName: string;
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

const themePresets: Array<{
  id: string;
  name: string;
  description: string;
  data: Partial<PublicSiteTheme>;
}> = [
  {
    id: 'oceanic_luxe',
    name: 'Oceanic Luxe',
    description: 'Premium aquatico com glass e transicoes ricas.',
    data: {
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
  },
  {
    id: 'sunset_vibes',
    name: 'Sunset Vibes',
    description: 'Quente e vibrante com destaque comercial.',
    data: {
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
  },
  {
    id: 'rainforest',
    name: 'Rainforest',
    description: 'Natural, acessivel e focado em familia.',
    data: {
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
  },
  {
    id: 'night_club',
    name: 'Night Club',
    description: 'Impactante para campanhas noturnas e eventos.',
    data: {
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
  },
  {
    id: 'clean_minimal',
    name: 'Clean Minimal',
    description: 'Corporativo limpo com foco em conversão.',
    data: {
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
  },
  {
    id: 'coral_opera',
    name: 'Coral Opera',
    description: 'Editorial premium com tons quentes e alto apelo visual.',
    data: {
      fontFamily: 'Fraunces',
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
  },
  {
    id: 'arctic_glow',
    name: 'Arctic Glow',
    description: 'Visual limpo, fresco e confiavel para marca familiar.',
    data: {
      fontFamily: 'Manrope',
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
  },
  {
    id: 'obsidian_gold',
    name: 'Obsidian Gold',
    description: 'Impacto premium de luxo para campanhas de alta conversão.',
    data: {
      fontFamily: 'Sora',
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
  },
  {
    id: 'atlantic_depths',
    name: 'Atlantic Depths',
    description: 'Azul profundo com visual premium e sensação imersiva.',
    data: {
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
    },
  },
  {
    id: 'tropical_reef',
    name: 'Tropical Reef',
    description: 'Leve, vibrante e comercial, ideal para campanhas de família.',
    data: {
      fontFamily: 'Sora',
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
  },
];

const heroExperiencePresets: Array<{
  id: string;
  name: string;
  description: string;
  data: Pick<
    PublicSiteTheme,
    | 'heroBadgeLabel'
    | 'heroTitle'
    | 'heroSubtitle'
    | 'heroPrimaryCtaLabel'
    | 'heroSecondaryCtaLabel'
    | 'heroInfoLines'
    | 'heroTrustBadges'
    | 'visitStepsTitle'
    | 'visitSteps'
    | 'quickPurchaseTitle'
    | 'quickPurchaseSubtitle'
    | 'heroVideoIntensity'
    | 'heroVideoBlur'
    | 'heroVideoScale'
  >;
}> = [
  {
    id: 'luxo',
    name: 'Luxo',
    description: 'Tom premium e institucional, com foco em credibilidade.',
    data: {
      heroBadgeLabel: 'Entrada oficial Aquário de Ubatuba',
      heroTitle: 'Uma experiência oceânica premium começa aqui.',
      heroSubtitle: 'Compre online com segurança, evite filas e tenha acesso rápido na catraca.',
      heroPrimaryCtaLabel: 'Ver ingressos',
      heroSecondaryCtaLabel: 'Ir para pagamento',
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
        { title: 'Escolha a data', description: 'Selecione o dia ideal e confirme disponibilidade em tempo real.' },
        { title: 'Monte seu carrinho', description: 'Adicione ingressos e revise quantidades antes do pagamento.' },
        { title: 'Acesso rápido', description: 'Receba o QR Code e entre com agilidade na portaria.' },
      ],
      quickPurchaseTitle: 'Compra rápida',
      quickPurchaseSubtitle: 'Escolha a data e avance para o melhor ingresso do dia.',
      heroVideoIntensity: 'high',
      heroVideoBlur: 0,
      heroVideoScale: 1,
    },
  },
  {
    id: 'imersivo',
    name: 'Imersivo',
    description: 'Mais impacto visual e linguagem emocional para campanhas.',
    data: {
      heroBadgeLabel: 'Experiência imersiva oficial',
      heroTitle: 'Mergulhe no oceano mais incrível do litoral.',
      heroSubtitle: 'Garanta seu ingresso online e viva uma jornada visual inesquecível no Aquário de Ubatuba.',
      heroPrimaryCtaLabel: 'Explorar ingressos',
      heroSecondaryCtaLabel: 'Comprar agora',
      heroInfoLines: [
        'Aquário de Ubatuba - Bilheteria oficial',
        'Entrada com QR Code digital',
        'Atendimento diário: 09h às 22h',
        'Suporte: +55 (12) 3834-1382',
      ],
      heroTrustBadges: [
        'Experiência digital fluida do início ao fim',
        'Checkout seguro com confirmação automática',
        'Acesso rápido com leitura otimizada',
        'Atendimento humano no WhatsApp',
      ],
      visitStepsTitle: 'Seu mergulho em 3 passos',
      visitSteps: [
        { title: 'Selecione sua data', description: 'Veja disponibilidade e escolha o melhor horário para visitar.' },
        { title: 'Escolha seus ingressos', description: 'Monte o carrinho com praticidade para toda a família.' },
        { title: 'Receba e acesse', description: 'Finalize o pagamento e entre com QR Code digital.' },
      ],
      quickPurchaseTitle: 'Acesso imediato',
      quickPurchaseSubtitle: 'Data escolhida, ingresso emitido, entrada liberada.',
      heroVideoIntensity: 'high',
      heroVideoBlur: 0,
      heroVideoScale: 1,
    },
  },
  {
    id: 'comercial',
    name: 'Comercial',
    description: 'Mensagem direta para conversão rápida e objetiva.',
    data: {
      heroBadgeLabel: 'Bilheteria oficial online',
      heroTitle: 'Compre em minutos e entre sem fila.',
      heroSubtitle: 'Ingressos oficiais com confirmação imediata e atendimento rápido.',
      heroPrimaryCtaLabel: 'Comprar ingressos',
      heroSecondaryCtaLabel: 'Finalizar pagamento',
      heroInfoLines: [
        'Compra 100% online e segura',
        'QR Code enviado na hora',
        'Acesso rápido na catraca',
        'Suporte direto no WhatsApp',
      ],
      heroTrustBadges: [
        'Compra oficial sem intermediários',
        'Confirmação automática de pagamento',
        'Entrada digital com QR Code',
        'Equipe de suporte em horário comercial',
      ],
      visitStepsTitle: 'Compre em 3 passos',
      visitSteps: [
        { title: 'Defina a data', description: 'Escolha o dia da visita e valide disponibilidade.' },
        { title: 'Adicione ao carrinho', description: 'Selecione ingressos e quantidades em poucos cliques.' },
        { title: 'Pague e entre', description: 'Receba o ingresso digital e use na catraca.' },
      ],
      quickPurchaseTitle: 'Compra expressa',
      quickPurchaseSubtitle: 'Escolha, pague e receba seu QR Code em poucos segundos.',
      heroVideoIntensity: 'high',
      heroVideoBlur: 0,
      heroVideoScale: 1,
    },
  },
];

type HomeSectionId = PublicSiteTheme['homeSections'][number]['id'];

const homeLayoutPresets: Array<{
  id: string;
  name: string;
  description: string;
  sections: Array<{ id: HomeSectionId; enabled?: boolean }>;
}> = [
  {
    id: 'disney_style_premium',
    name: 'Disney-style Premium',
    description: 'Impacto visual + prova social + jornada completa antes da compra.',
    sections: [
      { id: 'premium_highlights', enabled: true },
      { id: 'purchase_journey', enabled: true },
      { id: 'promo_banners', enabled: true },
      { id: 'feature_cards', enabled: true },
      { id: 'ticket_comparator', enabled: true },
      { id: 'tickets_grid', enabled: true },
      { id: 'pricing_rules', enabled: true },
      { id: 'faq', enabled: true },
      { id: 'visit_planning', enabled: true },
      { id: 'trust_reviews', enabled: true },
      { id: 'mobile_stepper', enabled: false },
    ],
  },
  {
    id: 'clean_luxury',
    name: 'Clean Luxury',
    description: 'Minimalista premium, foco em clareza visual e confiança.',
    sections: [
      { id: 'premium_highlights', enabled: true },
      { id: 'purchase_journey', enabled: true },
      { id: 'feature_cards', enabled: true },
      { id: 'ticket_comparator', enabled: true },
      { id: 'tickets_grid', enabled: true },
      { id: 'trust_reviews', enabled: true },
      { id: 'pricing_rules', enabled: true },
      { id: 'visit_planning', enabled: false },
      { id: 'promo_banners', enabled: false },
      { id: 'faq', enabled: false },
      { id: 'mobile_stepper', enabled: false },
    ],
  },
  {
    id: 'alta_conversao',
    name: 'Alta Conversão',
    description: 'Fluxo curto para vender rápido com urgência e checkout.',
    sections: [
      { id: 'premium_highlights', enabled: true },
      { id: 'purchase_journey', enabled: true },
      { id: 'ticket_comparator', enabled: true },
      { id: 'tickets_grid', enabled: true },
      { id: 'pricing_rules', enabled: true },
      { id: 'trust_reviews', enabled: true },
      { id: 'promo_banners', enabled: true },
      { id: 'feature_cards', enabled: false },
      { id: 'visit_planning', enabled: false },
      { id: 'faq', enabled: false },
      { id: 'mobile_stepper', enabled: false },
    ],
  },
  {
    id: 'vendas_diretas',
    name: 'Vendas Diretas',
    description: 'Prioriza conversão: ingresso e regra aparecem cedo.',
    sections: [
      { id: 'premium_highlights', enabled: true },
      { id: 'purchase_journey', enabled: true },
      { id: 'promo_banners', enabled: true },
      { id: 'ticket_comparator', enabled: true },
      { id: 'tickets_grid', enabled: true },
      { id: 'pricing_rules', enabled: true },
      { id: 'trust_reviews', enabled: true },
      { id: 'feature_cards', enabled: true },
      { id: 'faq', enabled: true },
      { id: 'visit_planning', enabled: true },
      { id: 'mobile_stepper', enabled: false },
    ],
  },
  {
    id: 'institucional_premium',
    name: 'Institucional Premium',
    description: 'Conta história antes de vender, com jornada editorial.',
    sections: [
      { id: 'premium_highlights', enabled: true },
      { id: 'purchase_journey', enabled: true },
      { id: 'feature_cards', enabled: true },
      { id: 'visit_planning', enabled: true },
      { id: 'promo_banners', enabled: true },
      { id: 'ticket_comparator', enabled: true },
      { id: 'tickets_grid', enabled: true },
      { id: 'faq', enabled: true },
      { id: 'pricing_rules', enabled: true },
      { id: 'trust_reviews', enabled: true },
      { id: 'mobile_stepper', enabled: false },
    ],
  },
  {
    id: 'experiencia_familia',
    name: 'Experiência Família',
    description: 'Foco em visita, conforto e dúvidas antes da compra.',
    sections: [
      { id: 'premium_highlights', enabled: true },
      { id: 'purchase_journey', enabled: true },
      { id: 'visit_planning', enabled: true },
      { id: 'feature_cards', enabled: true },
      { id: 'ticket_comparator', enabled: true },
      { id: 'faq', enabled: true },
      { id: 'promo_banners', enabled: true },
      { id: 'tickets_grid', enabled: true },
      { id: 'pricing_rules', enabled: true },
      { id: 'trust_reviews', enabled: true },
      { id: 'mobile_stepper', enabled: false },
    ],
  },
  {
    id: 'checkout_express',
    name: 'Checkout Express',
    description: 'Fluxo mais curto para campanha de alta conversão.',
    sections: [
      { id: 'premium_highlights', enabled: true },
      { id: 'purchase_journey', enabled: true },
      { id: 'promo_banners', enabled: true },
      { id: 'ticket_comparator', enabled: true },
      { id: 'tickets_grid', enabled: true },
      { id: 'pricing_rules', enabled: true },
      { id: 'trust_reviews', enabled: true },
      { id: 'feature_cards', enabled: true },
      { id: 'visit_planning', enabled: false },
      { id: 'faq', enabled: false },
      { id: 'mobile_stepper', enabled: false },
    ],
  },
];

const homeLayoutMobilePresets: Array<{
  id: string;
  name: string;
  description: string;
  sections: Array<{ id: HomeSectionId; enabled?: boolean }>;
}> = [
  {
    id: 'mobile_disney_style',
    name: 'Mobile Disney-style',
    description: 'Story + prova social com trilha de compra guiada no topo.',
    sections: [
      { id: 'mobile_stepper', enabled: true },
      { id: 'premium_highlights', enabled: true },
      { id: 'purchase_journey', enabled: true },
      { id: 'promo_banners', enabled: true },
      { id: 'ticket_comparator', enabled: true },
      { id: 'tickets_grid', enabled: true },
      { id: 'pricing_rules', enabled: true },
      { id: 'trust_reviews', enabled: true },
      { id: 'feature_cards', enabled: true },
      { id: 'faq', enabled: true },
      { id: 'visit_planning', enabled: false },
    ],
  },
  {
    id: 'mobile_clean_luxury',
    name: 'Mobile Clean Luxury',
    description: 'Leve, elegante e direto no conteúdo essencial.',
    sections: [
      { id: 'mobile_stepper', enabled: true },
      { id: 'premium_highlights', enabled: true },
      { id: 'purchase_journey', enabled: true },
      { id: 'ticket_comparator', enabled: true },
      { id: 'tickets_grid', enabled: true },
      { id: 'trust_reviews', enabled: true },
      { id: 'pricing_rules', enabled: true },
      { id: 'promo_banners', enabled: false },
      { id: 'feature_cards', enabled: false },
      { id: 'faq', enabled: false },
      { id: 'visit_planning', enabled: false },
    ],
  },
  {
    id: 'mobile_alta_conversao',
    name: 'Mobile Alta Conversão',
    description: 'Compra rápida no mobile com urgência e mínimo atrito.',
    sections: [
      { id: 'mobile_stepper', enabled: true },
      { id: 'premium_highlights', enabled: true },
      { id: 'purchase_journey', enabled: true },
      { id: 'ticket_comparator', enabled: true },
      { id: 'tickets_grid', enabled: true },
      { id: 'pricing_rules', enabled: true },
      { id: 'trust_reviews', enabled: true },
      { id: 'promo_banners', enabled: true },
      { id: 'feature_cards', enabled: false },
      { id: 'faq', enabled: false },
      { id: 'visit_planning', enabled: false },
    ],
  },
  {
    id: 'mobile_checkout_first',
    name: 'Mobile Checkout First',
    description: 'Compra no topo para reduzir rolagem e acelerar conversão.',
    sections: [
      { id: 'mobile_stepper', enabled: true },
      { id: 'premium_highlights', enabled: true },
      { id: 'purchase_journey', enabled: true },
      { id: 'ticket_comparator', enabled: true },
      { id: 'tickets_grid', enabled: true },
      { id: 'promo_banners', enabled: true },
      { id: 'pricing_rules', enabled: true },
      { id: 'trust_reviews', enabled: true },
      { id: 'feature_cards', enabled: true },
      { id: 'faq', enabled: false },
      { id: 'visit_planning', enabled: false },
    ],
  },
  {
    id: 'mobile_storytelling',
    name: 'Mobile Storytelling',
    description: 'Narrativa curta antes da grade de ingressos.',
    sections: [
      { id: 'mobile_stepper', enabled: true },
      { id: 'premium_highlights', enabled: true },
      { id: 'purchase_journey', enabled: true },
      { id: 'feature_cards', enabled: true },
      { id: 'promo_banners', enabled: true },
      { id: 'ticket_comparator', enabled: true },
      { id: 'tickets_grid', enabled: true },
      { id: 'trust_reviews', enabled: true },
      { id: 'faq', enabled: true },
      { id: 'visit_planning', enabled: true },
      { id: 'pricing_rules', enabled: true },
    ],
  },
  {
    id: 'mobile_info_first',
    name: 'Mobile Info First',
    description: 'Regras e planejamento antes da decisão de compra.',
    sections: [
      { id: 'mobile_stepper', enabled: true },
      { id: 'premium_highlights', enabled: true },
      { id: 'purchase_journey', enabled: true },
      { id: 'visit_planning', enabled: true },
      { id: 'pricing_rules', enabled: true },
      { id: 'trust_reviews', enabled: true },
      { id: 'faq', enabled: true },
      { id: 'ticket_comparator', enabled: true },
      { id: 'tickets_grid', enabled: true },
      { id: 'promo_banners', enabled: true },
      { id: 'feature_cards', enabled: true },
    ],
  },
];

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
  const [uploadProgressByField, setUploadProgressByField] = useState<Record<string, number>>({});
  const [activeTab, setActiveTab] = useState<GeralTab>('empresa');
  const [activeSiteSubTab, setActiveSiteSubTab] = useState<SiteSubTab>('tema');
  const [company, setCompany] = useState<CompanySettings>(emptyCompany);
  const [fiscal, setFiscal] = useState<FiscalSettings>(emptyFiscal);
  const [publicSiteTheme, setPublicSiteTheme] = useState<PublicSiteTheme>(emptyPublicSiteTheme);
  const [themeVersions, setThemeVersions] = useState<PublicThemeVersionInfo[]>([]);
  const [themeAnalytics, setThemeAnalytics] = useState<Array<{ variantId: string; events: Record<string, number> }>>([]);
  const [restoringVersion, setRestoringVersion] = useState<string | null>(null);
  const [draggingSectionId, setDraggingSectionId] = useState<string | null>(null);
  const [homeEditorMode, setHomeEditorMode] = useState<'desktop' | 'mobile'>('desktop');
  const [simulatedViewportWidth, setSimulatedViewportWidth] = useState<number>(768);
  const [simulatedViewportDraft, setSimulatedViewportDraft] = useState<string>('768');
  const [strictBannerValidation, setStrictBannerValidation] = useState<boolean>(false);
  const [desktopBannerQuality, setDesktopBannerQuality] = useState<Record<number, BannerQualityStatus>>({});
  const [mobileBannerQuality, setMobileBannerQuality] = useState<Record<number, BannerQualityStatus>>({});
  const [notice, setNotice] = useState<Notice>(null);
  const [recommendedThemeFlash, setRecommendedThemeFlash] = useState(false);
  const [siteTabsElevated, setSiteTabsElevated] = useState(false);
  const [activeHeroPresetId, setActiveHeroPresetId] = useState<string | null>(null);
  const recommendedThemeFlashTimeoutRef = useRef<number | null>(null);
  const heroPresetUndoRef = useRef<PublicSiteTheme | null>(null);

  const api = API_BASE_URL;
  const siteSubTabs: Array<{ id: SiteSubTab; label: string }> = [
    { id: 'tema', label: 'Visual' },
    { id: 'layout', label: 'Estrutura' },
    { id: 'midia', label: 'Mídia' },
    { id: 'comprador', label: 'Tela do comprador' },
    { id: 'conteudo', label: 'Textos' },
    { id: 'marketing', label: 'Conversão' },
    { id: 'avancado', label: 'Técnico' },
  ];
  const activeSiteTabMeta: Record<SiteSubTab, { title: string; description: string; tone: string }> = {
    tema: {
      title: 'Visual da marca',
      description: 'Paleta, tipografia, estilo geral, presets e identidade visual da experiência pública.',
      tone: 'border-cyan-200 bg-cyan-50 text-cyan-950',
    },
    layout: {
      title: 'Estrutura da página',
      description: 'Organização das seções, blocos visíveis, ordem da home e comportamento da jornada.',
      tone: 'border-indigo-200 bg-indigo-50 text-indigo-950',
    },
    midia: {
      title: 'Arquivos visuais',
      description: 'Hero, banners promocionais e imagens de apoio. Vídeo fica no Hero; banners usam somente imagem.',
      tone: 'border-fuchsia-200 bg-fuchsia-50 text-fuchsia-950',
    },
    comprador: {
      title: 'Tela do comprador',
      description: 'Mensagens da segunda tela, vitrine de espera com imagens ou vídeos e experiência visual de confirmação no PDV.',
      tone: 'border-teal-200 bg-teal-50 text-teal-950',
    },
    conteudo: {
      title: 'Textos e mensagens',
      description: 'Títulos, descrições, FAQ, comparativos e todo o conteúdo editorial da experiência.',
      tone: 'border-emerald-200 bg-emerald-50 text-emerald-950',
    },
    marketing: {
      title: 'Conversão e canais',
      description: 'CTAs, Google Ads, redes sociais, atalhos, WhatsApp e elementos voltados para aquisição e contato.',
      tone: 'border-amber-200 bg-amber-50 text-amber-950',
    },
    avancado: {
      title: 'Ajustes técnicos',
      description: 'CSS customizado, regras avançadas e parâmetros especiais para personalização fina.',
      tone: 'border-slate-200 bg-slate-50 text-slate-900',
    },
  };
  const publicPreviewUrl = String(import.meta.env.VITE_PUBLIC_SITE_PREVIEW_URL || 'http://localhost:5174').trim();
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

  const openHeroVideoPreview = (preferredUrl?: string) => {
    const preferred = String(preferredUrl || '').trim();
    const firstPlaylistVideo = (publicSiteTheme.heroVideoUrls || [])
      .map((v) => String(v || '').trim())
      .find((v) => !!v);
    const candidate = preferred || firstPlaylistVideo || String(publicSiteTheme.heroVideoUrl || '').trim();
    if (!candidate) {
      notify('error', 'Informe uma URL de video no Hero para testar.');
      return;
    }
    const base = publicPreviewUrl.replace(/\/$/, '');
    const previewUrl = `${base}/?heroVideoTest=${encodeURIComponent(candidate)}&previewTs=${Date.now()}`;
    window.open(previewUrl, '_blank', 'noopener,noreferrer');
  };

  const normalizeHomeSections = (sections: PublicSiteTheme['homeSections'] | unknown): PublicSiteTheme['homeSections'] => {
    if (!Array.isArray(sections) || sections.length === 0) return emptyPublicSiteTheme.homeSections;
    return sections.map((section, index) => {
      const item = section as Partial<PublicSiteTheme['homeSections'][number]>;
      const order = Number.isFinite(Number(item.order)) ? Number(item.order) : (index + 1) * 10;
      return {
        id: item.id || emptyPublicSiteTheme.homeSections[index % emptyPublicSiteTheme.homeSections.length].id,
        label: String(item.label || 'Secao'),
        enabled: item.enabled !== false,
        showOnDesktop: typeof item.showOnDesktop === 'boolean' ? item.showOnDesktop : true,
        showOnMobile: typeof item.showOnMobile === 'boolean' ? item.showOnMobile : true,
        order,
        mobileOrder: Number.isFinite(Number(item.mobileOrder)) ? Number(item.mobileOrder) : order,
      } as PublicSiteTheme['homeSections'][number];
    });
  };

  const applyThemePreset = (presetId: string) => {
    const selected = themePresets.find((preset) => preset.id === presetId);
    if (!selected) return;
    setPublicSiteTheme((prev) => ({
      ...prev,
      ...selected.data,
      colors: { ...prev.colors, ...(selected.data.colors || {}) },
      style: { ...prev.style, ...(selected.data.style || {}) },
    }));
    if (presetId === 'atlantic_depths') {
      setRecommendedThemeFlash(true);
      if (recommendedThemeFlashTimeoutRef.current) {
        window.clearTimeout(recommendedThemeFlashTimeoutRef.current);
      }
      recommendedThemeFlashTimeoutRef.current = window.setTimeout(() => {
        setRecommendedThemeFlash(false);
        recommendedThemeFlashTimeoutRef.current = null;
      }, 3500);
    }
    notify('success', `Preset "${selected.name}" aplicado. Clique em salvar tema do site.`);
  };

  const applyHeroExperiencePreset = (presetId: string) => {
    const selected = heroExperiencePresets.find((preset) => preset.id === presetId);
    if (!selected) return;
    setPublicSiteTheme((prev) => {
      heroPresetUndoRef.current = JSON.parse(JSON.stringify(prev));
      return {
        ...prev,
        ...selected.data,
        heroInfoLines: [...selected.data.heroInfoLines],
        heroTrustBadges: [...selected.data.heroTrustBadges],
        visitSteps: selected.data.visitSteps.map((step) => ({ ...step })),
      };
    });
    setActiveHeroPresetId(selected.id);
    notify('success', `Preset de Hero "${selected.name}" aplicado. Clique em salvar tema do site.`);
  };

  const undoHeroExperiencePreset = () => {
    if (!heroPresetUndoRef.current) {
      notify('error', 'Não há alteração de preset para desfazer.');
      return;
    }
    setPublicSiteTheme(heroPresetUndoRef.current);
    heroPresetUndoRef.current = null;
    setActiveHeroPresetId(null);
    notify('success', 'Último preset de Hero desfeito.');
  };

  useEffect(() => {
    return () => {
      if (recommendedThemeFlashTimeoutRef.current) {
        window.clearTimeout(recommendedThemeFlashTimeoutRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const handleScroll = () => setSiteTabsElevated(window.scrollY > 16);
    handleScroll();
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  const restoreThemeVersion = async (versionId: string) => {
    if (!token) return;
    setRestoringVersion(versionId);
    try {
      const res = await fetch(`${api}/api/settings/public-site-theme/restore`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(authHeaders ?? {}),
        },
        body: JSON.stringify({ versionId }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) throw new Error(json?.error || 'Falha ao restaurar versao');
      setPublicSiteTheme((prev) => ({
        ...prev,
        ...json,
        colors: { ...prev.colors, ...(json.colors || {}) },
        style: { ...prev.style, ...(json.style || {}) },
        customCss: typeof json.customCss === 'string' ? json.customCss : prev.customCss,
        googleAds: {
          ...prev.googleAds,
          ...(json.googleAds || {}),
          enabled: Boolean(json.googleAds?.enabled ?? prev.googleAds.enabled),
        },
        homeSections: normalizeHomeSections(
          Array.isArray(json.homeSections) && json.homeSections.length > 0 ? json.homeSections : prev.homeSections
        ),
        experiments: {
          hero: {
            enabled: Boolean(json.experiments?.hero?.enabled ?? prev.experiments.hero.enabled),
            variants:
              Array.isArray(json.experiments?.hero?.variants) && json.experiments.hero.variants.length > 0
                ? json.experiments.hero.variants
                : prev.experiments.hero.variants,
          },
        },
      }));
      const [historyRes, analyticsRes] = await Promise.all([
        fetch(`${api}/api/settings/public-site-theme/history`, { headers: authHeaders ?? undefined }),
        fetch(`${api}/api/settings/public-site-theme/analytics?days=30`, { headers: authHeaders ?? undefined }),
      ]);
      if (historyRes.ok) {
        const data = await historyRes.json();
        setThemeVersions(Array.isArray(data?.versions) ? data.versions : []);
      }
      if (analyticsRes.ok) {
        const data = await analyticsRes.json();
        setThemeAnalytics(Array.isArray(data?.byVariant) ? data.byVariant : []);
      }
      notify('success', 'Versao do tema restaurada com sucesso.');
    } catch (error: unknown) {
      notify('error', `Erro ao restaurar versao: ${getErrorMessage(error)}`);
    } finally {
      setRestoringVersion(null);
    }
  };

  const reorderHomeSections = (dragId: string, dropId: string, mode: 'desktop' | 'mobile') => {
    if (!dragId || !dropId || dragId === dropId) return;
    setPublicSiteTheme((prev) => {
      const list = [...prev.homeSections].sort((a, b) =>
        mode === 'mobile' ? a.mobileOrder - b.mobileOrder : a.order - b.order
      );
      const from = list.findIndex((item) => item.id === dragId);
      const to = list.findIndex((item) => item.id === dropId);
      if (from < 0 || to < 0) return prev;
      const [moved] = list.splice(from, 1);
      list.splice(to, 0, moved);
      const normalized = list.map((item, index) =>
        mode === 'mobile'
          ? { ...item, mobileOrder: (index + 1) * 10 }
          : { ...item, order: (index + 1) * 10 }
      );
      return { ...prev, homeSections: normalized as PublicSiteTheme['homeSections'] };
    });
  };

  const applyHomeLayoutPreset = (layoutId: string, mode: 'desktop' | 'mobile') => {
    const selected =
      mode === 'mobile'
        ? homeLayoutMobilePresets.find((layout) => layout.id === layoutId)
        : homeLayoutPresets.find((layout) => layout.id === layoutId);
    if (!selected) return;
    setPublicSiteTheme((prev) => {
      const currentById = new Map(prev.homeSections.map((section) => [section.id, section]));
      const nextBase = selected.sections.map((entry, index) => {
        const current = currentById.get(entry.id);
        return {
          id: entry.id,
          label: current?.label || entry.id,
          enabled: entry.enabled ?? current?.enabled ?? true,
          showOnDesktop: current?.showOnDesktop ?? true,
          showOnMobile: current?.showOnMobile ?? true,
          order: mode === 'mobile' ? current?.order ?? (index + 1) * 10 : (index + 1) * 10,
          mobileOrder: mode === 'mobile' ? (index + 1) * 10 : current?.mobileOrder ?? (index + 1) * 10,
        };
      });
      const missing = prev.homeSections
        .filter((section) => !nextBase.some((item) => item.id === section.id))
        .map((section, index) => ({
          ...section,
          order: section.order || (nextBase.length + index + 1) * 10,
          mobileOrder: section.mobileOrder || (nextBase.length + index + 1) * 10,
        }));
      return { ...prev, homeSections: [...nextBase, ...missing] };
    });
    notify('success', `Layout ${mode === 'mobile' ? 'mobile' : 'desktop'} "${selected.name}" aplicado. Clique em salvar tema do site.`);
  };

  const activeHomeLayoutId = useMemo(() => {
    const current = [...publicSiteTheme.homeSections].sort((a, b) => a.order - b.order);
    for (const layout of homeLayoutPresets) {
      if (layout.sections.length !== current.length) continue;
      let matches = true;
      for (let i = 0; i < layout.sections.length; i += 1) {
        if (layout.sections[i].id !== current[i]?.id) {
          matches = false;
          break;
        }
        if (typeof layout.sections[i].enabled === 'boolean' && layout.sections[i].enabled !== current[i]?.enabled) {
          matches = false;
          break;
        }
      }
      if (matches) return layout.id;
    }
    return null;
  }, [publicSiteTheme.homeSections]);

  const activeHomeLayoutMobileId = useMemo(() => {
    const current = [...publicSiteTheme.homeSections].sort((a, b) => a.mobileOrder - b.mobileOrder);
    for (const layout of homeLayoutMobilePresets) {
      if (layout.sections.length !== current.length) continue;
      let matches = true;
      for (let i = 0; i < layout.sections.length; i += 1) {
        if (layout.sections[i].id !== current[i]?.id) {
          matches = false;
          break;
        }
        if (typeof layout.sections[i].enabled === 'boolean' && layout.sections[i].enabled !== current[i]?.enabled) {
          matches = false;
          break;
        }
      }
      if (matches) return layout.id;
    }
    return null;
  }, [publicSiteTheme.homeSections]);

  const desktopPreviewSections = useMemo(
    () => [...publicSiteTheme.homeSections].sort((a, b) => a.order - b.order),
    [publicSiteTheme.homeSections]
  );
  const mobilePreviewSections = useMemo(
    () => [...publicSiteTheme.homeSections].sort((a, b) => a.mobileOrder - b.mobileOrder),
    [publicSiteTheme.homeSections]
  );
  const applySimulatedViewportWidth = (raw: string) => {
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) return;
    const clamped = Math.max(320, Math.min(1920, Math.round(parsed)));
    setSimulatedViewportWidth(clamped);
  };
  const simulatedIsMobile = simulatedViewportWidth <= 768;
  const simulatedPreviewSections = useMemo(
    () =>
      [...publicSiteTheme.homeSections].sort((a, b) =>
        simulatedIsMobile ? a.mobileOrder - b.mobileOrder : a.order - b.order
      ),
    [publicSiteTheme.homeSections, simulatedIsMobile]
  );
  const sectionPreviewMeta: Record<HomeSectionId, { color: string; minHeight: string; tone: string }> = {
    premium_highlights: { color: 'border-sky-300', minHeight: 'min-h-[56px]', tone: 'bg-sky-50' },
    purchase_journey: { color: 'border-blue-300', minHeight: 'min-h-[70px]', tone: 'bg-blue-50' },
    promo_banners: { color: 'border-fuchsia-300', minHeight: 'min-h-[56px]', tone: 'bg-fuchsia-50' },
    feature_cards: { color: 'border-cyan-300', minHeight: 'min-h-[84px]', tone: 'bg-cyan-50' },
    visit_planning: { color: 'border-emerald-300', minHeight: 'min-h-[76px]', tone: 'bg-emerald-50' },
    ticket_comparator: { color: 'border-violet-300', minHeight: 'min-h-[76px]', tone: 'bg-violet-50' },
    faq: { color: 'border-amber-300', minHeight: 'min-h-[72px]', tone: 'bg-amber-50' },
    pricing_rules: { color: 'border-indigo-300', minHeight: 'min-h-[70px]', tone: 'bg-indigo-50' },
    tickets_grid: { color: 'border-rose-300', minHeight: 'min-h-[96px]', tone: 'bg-rose-50' },
    trust_reviews: { color: 'border-teal-300', minHeight: 'min-h-[84px]', tone: 'bg-teal-50' },
    mobile_stepper: { color: 'border-lime-300', minHeight: 'min-h-[56px]', tone: 'bg-lime-50' },
  };
  const homeSectionDisplayName: Record<HomeSectionId, string> = {
    premium_highlights: 'Destaques Premium',
    purchase_journey: 'Compra guiada (Jornada em 3 passos)',
    promo_banners: 'Banners promocionais',
    feature_cards: 'Cards de destaque',
    visit_planning: 'Planeje sua visita',
    ticket_comparator: 'Comparador de ingressos',
    faq: 'FAQ',
    pricing_rules: 'Valores e regras',
    tickets_grid: 'Grade de ingressos (lista + carrinho + progresso)',
    trust_reviews: 'Confianca e avaliacoes',
    mobile_stepper: 'Mini stepper mobile',
  };
  const homeSectionHelpText: Record<HomeSectionId, string> = {
    premium_highlights: 'Bloco com indicadores e numeros de destaque no topo da Home.',
    purchase_journey: 'Mostra o bloco "Sua visita em 3 passos" (compra guiada).',
    promo_banners: 'Faixa de banners promocionais rotativos.',
    feature_cards: 'Cards visuais com os principais atrativos.',
    visit_planning: 'Informações para organizar a visita.',
    ticket_comparator: 'Tabela/comparativo entre tipos de ingresso.',
    faq: 'Perguntas frequentes.',
    pricing_rules: 'Regras de meia entrada, gratuidade e políticas.',
    tickets_grid: 'Área principal de compra. Aqui também aparece o "Progresso da compra".',
    trust_reviews: 'Provas sociais e avaliação de visitantes.',
    mobile_stepper: 'Navegação resumida exibida somente no celular.',
  };

  useEffect(() => {
    setSimulatedViewportDraft(String(simulatedViewportWidth));
  }, [simulatedViewportWidth]);

  const readFileAsDataUrl = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Falha ao ler arquivo de midia.'));
      reader.readAsDataURL(file);
    });

  const compressImageToDataUrl = async (file: File): Promise<string> => {
    if (!file.type.startsWith('image/')) {
      throw new Error('Selecione um arquivo de imagem valido.');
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

  const isLikelyVideoFile = (file: File): boolean => {
    const mime = String(file.type || '').toLowerCase();
    if (mime.startsWith('video/')) return true;
    return /\.(mp4|webm|ogg|mov|m4v)$/i.test(String(file.name || '').trim());
  };

  const isLikelyVideoUrl = (value: string): boolean => {
    const normalized = String(value || '').trim().toLowerCase();
    if (!normalized) return false;
    if (normalized.startsWith('blob:')) return false;
    if (normalized.startsWith('data:video/')) return true;
    return /\.(mp4|webm|ogg|mov|m4v)(\?|#|$)/i.test(normalized);
  };

  const hasBlobVideoReference = (): string | null => {
    const fallback = String(publicSiteTheme.heroVideoUrl || '').trim();
    if (fallback.toLowerCase().startsWith('blob:')) {
      return 'Vídeo principal do Hero (fallback)';
    }
    const playlist = Array.isArray(publicSiteTheme.heroVideoUrls) ? publicSiteTheme.heroVideoUrls : [];
    for (let i = 0; i < playlist.length; i += 1) {
      const item = String(playlist[i] || '').trim();
      if (item.toLowerCase().startsWith('blob:')) {
        return `Playlist de vídeos do Hero (item ${i + 1})`;
      }
    }
    return null;
  };

  const readImageDimensions = (file: File): Promise<{ width: number; height: number }> =>
    new Promise((resolve, reject) => {
      const objectUrl = URL.createObjectURL(file);
      const image = new Image();
      image.onload = () => {
        const width = Number(image.naturalWidth || image.width || 0);
        const height = Number(image.naturalHeight || image.height || 0);
        URL.revokeObjectURL(objectUrl);
        if (!width || !height) {
          reject(new Error('Não foi possível identificar as dimensões da imagem.'));
          return;
        }
        resolve({ width, height });
      };
      image.onerror = () => {
        URL.revokeObjectURL(objectUrl);
        reject(new Error('Não foi possível abrir a imagem para validação.'));
      };
      image.src = objectUrl;
    });

  const buildBannerQualityHint = async (
    file: File,
    mode: 'desktop' | 'mobile'
  ): Promise<string | null> => {
    const { width, height } = await readImageDimensions(file);
    const ratio = width / height;
    const expectedRatio = mode === 'mobile' ? 1080 / 1350 : 1920 / 540;
    const ratioTolerance = mode === 'mobile' ? 0.18 : 0.28;
    const ratioDiff = Math.abs(ratio - expectedRatio) / expectedRatio;
    const sizeKb = Math.round(file.size / 1024);

    const hints: string[] = [];
    if (ratioDiff > ratioTolerance) {
      hints.push(
        mode === 'mobile'
          ? `proporção fora do ideal para mobile (${width}x${height}). Recomendado 1080x1350 (4:5) ou 1080x1200`
          : `proporção fora do ideal para desktop (${width}x${height}). Recomendado 1920x540`
      );
    }
    if (sizeKb > 400) {
      hints.push(`arquivo com ${sizeKb} KB. Ideal até 250 KB (máx. 400 KB)`);
    }

    if (hints.length === 0) return null;
    return `Atenção de qualidade: ${hints.join(' | ')}`;
  };

  const readImageDimensionsFromSource = (src: string): Promise<{ width: number; height: number }> =>
    new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => {
        const width = Number(image.naturalWidth || image.width || 0);
        const height = Number(image.naturalHeight || image.height || 0);
        if (!width || !height) {
          reject(new Error('Sem dimensão válida.'));
          return;
        }
        resolve({ width, height });
      };
      image.onerror = () => reject(new Error('Falha ao abrir imagem.'));
      image.src = src;
    });

  const validateBannerAspectStrict = async (
    src: string,
    mode: 'desktop' | 'mobile'
  ): Promise<string | null> => {
    const clean = String(src || '').trim();
    if (!clean) return null;
    if (isLikelyVideoUrl(clean)) {
      return `${mode === 'mobile' ? 'Banner mobile' : 'Banner desktop'} não pode ser vídeo.`;
    }
    try {
      const { width, height } = await readImageDimensionsFromSource(clean);
      const ratio = width / height;
      const expectedRatio = mode === 'mobile' ? 1080 / 1350 : 1920 / 540;
      const ratioTolerance = mode === 'mobile' ? 0.18 : 0.28;
      const ratioDiff = Math.abs(ratio - expectedRatio) / expectedRatio;
      if (ratioDiff > ratioTolerance) {
        return mode === 'mobile'
          ? `Banner mobile fora do padrão (${width}x${height}). Use 1080x1350 (4:5) ou 1080x1200.`
          : `Banner desktop fora do padrão (${width}x${height}). Use 1920x540 (ou 1536x700 para tablet).`;
      }
      return null;
    } catch {
      return null;
    }
  };

  const runStrictBannerValidation = async (): Promise<string | null> => {
    const desktopBanners = Array.isArray(publicSiteTheme.promoBanners) ? publicSiteTheme.promoBanners : [];
    for (let i = 0; i < desktopBanners.length; i += 1) {
      const error = await validateBannerAspectStrict(desktopBanners[i], 'desktop');
      if (error) return `${error} (slot desktop ${i + 1})`;
    }
    const mobileBanners = Array.isArray(publicSiteTheme.promoBannersMobile) ? publicSiteTheme.promoBannersMobile : [];
    for (let i = 0; i < mobileBanners.length; i += 1) {
      const error = await validateBannerAspectStrict(mobileBanners[i], 'mobile');
      if (error) return `${error} (slot mobile ${i + 1})`;
    }
    return null;
  };

  const estimateDataUrlSizeKb = (value: string): number | null => {
    const raw = String(value || '').trim();
    if (!raw.toLowerCase().startsWith('data:')) return null;
    const commaIndex = raw.indexOf(',');
    if (commaIndex < 0) return null;
    const payload = raw.slice(commaIndex + 1).trim();
    if (!payload) return 0;
    // base64 ocupa ~4/3 do binário.
    const bytes = Math.max(0, Math.floor((payload.length * 3) / 4));
    return Math.round(bytes / 1024);
  };

  const validateThemeMediaWeight = (): string | null => {
    const checks: Array<{ label: string; value: string; maxKb: number }> = [];

    checks.push({ label: 'Logo principal', value: publicSiteTheme.logoUrl, maxKb: 300 });

    (Array.isArray(publicSiteTheme.promoBanners) ? publicSiteTheme.promoBanners : []).forEach((src, index) => {
      checks.push({ label: `Banner desktop ${index + 1}`, value: src, maxKb: 400 });
    });

    (Array.isArray(publicSiteTheme.promoBannersMobile) ? publicSiteTheme.promoBannersMobile : []).forEach(
      (src, index) => {
        checks.push({ label: `Banner mobile ${index + 1}`, value: src, maxKb: 400 });
      }
    );

    (Array.isArray(publicSiteTheme.featureCards) ? publicSiteTheme.featureCards : []).forEach((card, index) => {
      checks.push({ label: `Card de experiência ${index + 1}`, value: String(card?.imageUrl || ''), maxKb: 350 });
    });

    for (const check of checks) {
      const sizeKb = estimateDataUrlSizeKb(check.value);
      if (sizeKb == null) continue;
      if (sizeKb > check.maxKb) {
        return `${check.label} está com ${sizeKb} KB (limite ${check.maxKb} KB). Reduza a imagem para manter carregamento rápido no site público.`;
      }
    }

    return null;
  };

  const resolveBannerQualityStatus = (status: BannerQualityStatus | undefined): BannerQualityStatus => status ?? 'empty';

  const getBannerQualityBadgeMeta = (
    status: BannerQualityStatus
  ): { label: string; className: string; title: string } => {
    if (status === 'ok') {
      return {
        label: 'OK padrão',
        className: 'border-emerald-200 bg-emerald-50 text-emerald-700',
        title: 'Imagem dentro do padrão recomendado.',
      };
    }
    if (status === 'warn') {
      return {
        label: 'Fora do padrão',
        className: 'border-amber-200 bg-amber-50 text-amber-800',
        title: 'Imagem fora da proporção recomendada ou não suportada no modo estrito.',
      };
    }
    if (status === 'checking') {
      return {
        label: 'Validando...',
        className: 'border-slate-200 bg-slate-50 text-slate-600',
        title: 'Analisando proporção da imagem.',
      };
    }
    return {
      label: 'Vazio',
      className: 'border-slate-200 bg-slate-50 text-slate-500',
      title: 'Sem imagem neste slot.',
    };
  };

  const renderBannerQualityBadge = (status: BannerQualityStatus | undefined) => {
    const normalizedStatus = resolveBannerQualityStatus(status);
    const badge = getBannerQualityBadgeMeta(normalizedStatus);
    return (
      <span
        title={badge.title}
        className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold tracking-wide ${badge.className}`}
      >
        {badge.label}
      </span>
    );
  };

  useEffect(() => {
    let cancelled = false;
    const evaluate = async () => {
      const next: Record<number, 'checking' | 'ok' | 'warn' | 'empty'> = {};
      const banners = Array.isArray(publicSiteTheme.promoBanners) ? publicSiteTheme.promoBanners : [];
      for (let i = 0; i < banners.length; i += 1) {
        const src = String(banners[i] || '').trim();
        if (!src) {
          next[i] = 'empty';
          continue;
        }
        next[i] = 'checking';
      }
      if (!cancelled) setDesktopBannerQuality(next);

      for (let i = 0; i < banners.length; i += 1) {
        const src = String(banners[i] || '').trim();
        if (!src) continue;
        const error = await validateBannerAspectStrict(src, 'desktop');
        if (cancelled) return;
        setDesktopBannerQuality((prev) => ({ ...prev, [i]: error ? 'warn' : 'ok' }));
      }
    };
    void evaluate();
    return () => {
      cancelled = true;
    };
  }, [publicSiteTheme.promoBanners]);

  useEffect(() => {
    let cancelled = false;
    const evaluate = async () => {
      const next: Record<number, 'checking' | 'ok' | 'warn' | 'empty'> = {};
      const banners = Array.isArray(publicSiteTheme.promoBannersMobile) ? publicSiteTheme.promoBannersMobile : [];
      for (let i = 0; i < banners.length; i += 1) {
        const src = String(banners[i] || '').trim();
        if (!src) {
          next[i] = 'empty';
          continue;
        }
        next[i] = 'checking';
      }
      if (!cancelled) setMobileBannerQuality(next);

      for (let i = 0; i < banners.length; i += 1) {
        const src = String(banners[i] || '').trim();
        if (!src) continue;
        const error = await validateBannerAspectStrict(src, 'mobile');
        if (cancelled) return;
        setMobileBannerQuality((prev) => ({ ...prev, [i]: error ? 'warn' : 'ok' }));
      }
    };
    void evaluate();
    return () => {
      cancelled = true;
    };
  }, [publicSiteTheme.promoBannersMobile]);

  const toLocalVideoUrl = (fileName: string): string => {
    const cleanName = String(fileName || '')
      .trim()
      .replace(/\\/g, '/')
      .split('/')
      .pop() || 'hero.mp4';
    return `/videos/${encodeURIComponent(cleanName)}`;
  };

  const uploadThemeVideoFile = (file: File, onProgress?: (percent: number) => void): Promise<string> => {
    return new Promise((resolve, reject) => {
      if (!authHeaders?.Authorization) {
        reject(new Error('Sessão expirada. Faça login novamente.'));
        return;
      }

      const xhr = new XMLHttpRequest();
      xhr.open('POST', `${api}/api/settings/public-site-theme/upload-video`, true);
      xhr.setRequestHeader('Authorization', authHeaders.Authorization);

      xhr.upload.onprogress = (event) => {
        if (!event.lengthComputable) return;
        const percent = Math.max(0, Math.min(100, Math.round((event.loaded / event.total) * 100)));
        onProgress?.(percent);
      };

      xhr.onerror = () => reject(new Error('Falha de rede no upload do video.'));
      xhr.onabort = () => reject(new Error('Upload cancelado.'));
      xhr.onload = () => {
        let payload: { error?: string; url?: string } | null = null;
        try {
          payload = xhr.responseText ? JSON.parse(xhr.responseText) : null;
        } catch {
          payload = null;
        }
        if (xhr.status < 200 || xhr.status >= 300) {
          reject(new Error(payload?.error || 'Falha no upload do video.'));
          return;
        }
        const url = String(payload?.url || '').trim();
        if (!url) {
          reject(new Error('Resposta de upload sem URL do video.'));
          return;
        }
        resolve(url);
      };

      const formData = new FormData();
      formData.append('file', file, file.name);
      xhr.send(formData);
    });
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
      if (isLikelyVideoFile(file)) {
        throw new Error('Banner promocional aceita somente imagem. Use JPG, PNG ou WebP.');
      }

      const dataUrl = await compressImageToDataUrl(file);
      setPublicSiteTheme((prev) => {
        const next = [...prev.promoBanners];
        next[index] = dataUrl;
        return { ...prev, promoBanners: next };
      });
      const qualityHint = await buildBannerQualityHint(file, 'desktop').catch(() => null);
      notify(
        'success',
        qualityHint
          ? `Banner carregado. ${qualityHint}. Clique em salvar tema do site.`
          : 'Banner carregado. Agora clique em salvar tema do site.'
      );
    } catch (error: unknown) {
      notify('error', `Falha no upload do banner: ${getErrorMessage(error)}`);
    } finally {
      setUploadingField(null);
    }
  };

  const handlePromoBannerMobileUpload = async (index: number, file: File | null) => {
    if (!file) return;
    setUploadingField(`banner-mobile:${index}`);
    try {
      if (isLikelyVideoFile(file)) {
        throw new Error('Banner mobile aceita somente imagem. Use JPG, PNG ou WebP.');
      }

      const dataUrl = await compressImageToDataUrl(file);
      setPublicSiteTheme((prev) => {
        const next = [...prev.promoBannersMobile];
        next[index] = dataUrl;
        return { ...prev, promoBannersMobile: next };
      });
      const qualityHint = await buildBannerQualityHint(file, 'mobile').catch(() => null);
      notify(
        'success',
        qualityHint
          ? `Banner mobile carregado. ${qualityHint}. Clique em salvar tema do site.`
          : 'Banner mobile carregado. Agora clique em salvar tema do site.'
      );
    } catch (error: unknown) {
      notify('error', `Falha no upload do banner mobile: ${getErrorMessage(error)}`);
    } finally {
      setUploadingField(null);
    }
  };

  const handleHeroVideoUpload = async (index: number, file: File | null) => {
    if (!file) return;
    const fieldKey = `hero-video:${index}`;
    setUploadingField(fieldKey);
    setUploadProgressByField((prev) => ({ ...prev, [fieldKey]: 0 }));
    const previousValue = String(publicSiteTheme.heroVideoUrls?.[index] || '');
    const previousFallback = String(publicSiteTheme.heroVideoUrl || '');
    const localPreviewUrl = URL.createObjectURL(file);
    try {
      if (!isLikelyVideoFile(file)) {
        throw new Error('Selecione um arquivo de video valido.');
      }

      setPublicSiteTheme((prev) => {
        const next = [...(prev.heroVideoUrls || [])];
        next[index] = localPreviewUrl;
        return {
          ...prev,
          heroVideoUrls: next,
          heroVideoUrl: prev.heroVideoUrl?.trim() ? prev.heroVideoUrl : localPreviewUrl,
        };
      });

      const uploadedUrl = await uploadThemeVideoFile(file, (percent) => {
        setUploadProgressByField((prev) => ({ ...prev, [fieldKey]: percent }));
      });
      const localUrl = uploadedUrl || toLocalVideoUrl(file.name);
      setPublicSiteTheme((prev) => {
        const next = [...(prev.heroVideoUrls || [])];
        next[index] = localUrl;
        return {
          ...prev,
          heroVideoUrls: next,
          heroVideoUrl: prev.heroVideoUrl?.trim() ? prev.heroVideoUrl : localUrl,
        };
      });
      notify(
        'success',
        `Video enviado com sucesso. URL aplicada: ${localUrl}. Agora clique em "Salvar tema do site".`
      );
    } catch (error: unknown) {
      setPublicSiteTheme((prev) => {
        const next = [...(prev.heroVideoUrls || [])];
        next[index] = previousValue;
        return {
          ...prev,
          heroVideoUrls: next,
          heroVideoUrl: previousFallback,
        };
      });
      notify('error', `Falha no upload do video de fundo: ${getErrorMessage(error)}`);
    } finally {
      URL.revokeObjectURL(localPreviewUrl);
      setUploadProgressByField((prev) => {
        const next = { ...prev };
        delete next[fieldKey];
        return next;
      });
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

  const handleBuyerScreenMediaUpload = async (index: number, file: File | null) => {
    if (!file) return;
    const fieldKey = `buyer-media:${index}`;
    setUploadingField(fieldKey);
    setUploadProgressByField((prev) => ({ ...prev, [fieldKey]: 0 }));
    try {
      let value = '';
      if (isLikelyVideoFile(file)) {
        value = await uploadThemeVideoFile(file, (percent) => {
          setUploadProgressByField((prev) => ({ ...prev, [fieldKey]: percent }));
        });
      } else {
        value = await compressImageToDataUrl(file);
      }

      setPublicSiteTheme((prev) => {
        const next = [...prev.buyerScreen.mediaItems];
        next[index] = {
          ...next[index],
          type: isLikelyVideoFile(file) ? 'video' : 'image',
          url: value,
        };
        return {
          ...prev,
          buyerScreen: {
            ...prev.buyerScreen,
            mediaItems: next,
          },
        };
      });
      notify('success', 'Mídia da tela do comprador carregada. Agora clique em salvar tema do site.');
    } catch (error: unknown) {
      notify('error', `Falha no upload da mídia da tela do comprador: ${getErrorMessage(error)}`);
    } finally {
      setUploadProgressByField((prev) => {
        const next = { ...prev };
        delete next[fieldKey];
        return next;
      });
      setUploadingField(null);
    }
  };

  const handleBuyerScreenPosterUpload = async (index: number, file: File | null) => {
    if (!file) return;
    const fieldKey = `buyer-poster:${index}`;
    setUploadingField(fieldKey);
    try {
      const dataUrl = await compressImageToDataUrl(file);
      setPublicSiteTheme((prev) => {
        const next = [...prev.buyerScreen.mediaItems];
        next[index] = {
          ...next[index],
          posterUrl: dataUrl,
        };
        return {
          ...prev,
          buyerScreen: {
            ...prev.buyerScreen,
            mediaItems: next,
          },
        };
      });
      notify('success', 'Poster da tela do comprador carregado. Agora clique em salvar tema do site.');
    } catch (error: unknown) {
      notify('error', `Falha no upload do poster: ${getErrorMessage(error)}`);
    } finally {
      setUploadingField(null);
    }
  };

  const handleBuyerScreenLogoUpload = async (file: File | null) => {
    if (!file) return;
    setUploadingField('buyer-logo');
    try {
      const mime = String(file.type || '').toLowerCase();
      const fileName = String(file.name || '').toLowerCase();
      const isSvg = mime === 'image/svg+xml' || fileName.endsWith('.svg');
      const isImage = mime.startsWith('image/') || /\.(png|jpe?g|gif|webp|bmp|svg)$/i.test(fileName);

      if (!isImage) {
        throw new Error('Selecione uma imagem válida para a logo da tela do comprador.');
      }

      const dataUrl = isSvg ? await readFileAsDataUrl(file) : await compressImageToDataUrl(file);

      setPublicSiteTheme((prev) => ({
        ...prev,
        buyerScreen: {
          ...prev.buyerScreen,
          logoUrl: dataUrl,
        },
      }));
      notify('success', 'Logo da tela do comprador carregada. Agora clique em salvar tema do site.');
    } catch (error: unknown) {
      notify('error', `Falha no upload da logo da tela do comprador: ${getErrorMessage(error)}`);
    } finally {
      setUploadingField(null);
    }
  };

  const restorePremiumContentDefaults = () => {
    setPublicSiteTheme((prev) => ({
      ...prev,
      premiumHighlights: emptyPublicSiteTheme.premiumHighlights.map((item) => ({ ...item })),
      purchaseJourney: emptyPublicSiteTheme.purchaseJourney.map((item) => ({ ...item })),
      ticketComparator: emptyPublicSiteTheme.ticketComparator.map((item) => ({ ...item })),
      visitorReviews: emptyPublicSiteTheme.visitorReviews.map((item) => ({ ...item })),
    }));
    notify('success', 'Textos padrão restaurados para Destaques, Jornada, Comparador e Avaliações.');
  };

  useEffect(() => {
    const load = async () => {
      if (!token) return;
      setLoading(true);
      try {
        const [companyRes, fiscalRes, siteRes, historyRes, analyticsRes] = await Promise.all([
          fetch(`${api}/api/settings/company`, { headers: authHeaders ?? undefined }),
          fetch(`${api}/api/settings/fiscal`, { headers: authHeaders ?? undefined }),
          fetch(`${api}/api/settings/public-site-theme`, { headers: authHeaders ?? undefined }),
          fetch(`${api}/api/settings/public-site-theme/history`, { headers: authHeaders ?? undefined }),
          fetch(`${api}/api/settings/public-site-theme/analytics?days=30`, { headers: authHeaders ?? undefined }),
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
            heroBadgeLabel:
              typeof data.heroBadgeLabel === 'string' && data.heroBadgeLabel.trim().length > 0
                ? data.heroBadgeLabel
                : prev.heroBadgeLabel,
            heroInfoLines:
              Array.isArray(data.heroInfoLines) && data.heroInfoLines.length > 0
                ? data.heroInfoLines.map((v: unknown) => String(v || '').trim()).filter(Boolean).slice(0, 8)
                : prev.heroInfoLines,
            heroTrustBadges:
              Array.isArray(data.heroTrustBadges) && data.heroTrustBadges.length > 0
                ? data.heroTrustBadges.map((v: unknown) => String(v || '').trim()).filter(Boolean).slice(0, 8)
                : prev.heroTrustBadges,
            visitStepsTitle:
              typeof data.visitStepsTitle === 'string' && data.visitStepsTitle.trim().length > 0
                ? data.visitStepsTitle
                : prev.visitStepsTitle,
            visitSteps:
              Array.isArray(data.visitSteps) && data.visitSteps.length > 0
                ? data.visitSteps
                    .map((step: unknown) => {
                      const normalized = step && typeof step === 'object' ? (step as Record<string, unknown>) : {};
                      return {
                        title: String(normalized.title || '').trim(),
                        description: String(normalized.description || '').trim(),
                      };
                    })
                    .slice(0, 3)
                : prev.visitSteps,
            quickPurchaseTitle:
              typeof data.quickPurchaseTitle === 'string' && data.quickPurchaseTitle.trim().length > 0
                ? data.quickPurchaseTitle
                : prev.quickPurchaseTitle,
            quickPurchaseSubtitle:
              typeof data.quickPurchaseSubtitle === 'string' && data.quickPurchaseSubtitle.trim().length > 0
                ? data.quickPurchaseSubtitle
                : prev.quickPurchaseSubtitle,
            showPurchaseProgress:
              typeof data.showPurchaseProgress === 'boolean'
                ? data.showPurchaseProgress
                : prev.showPurchaseProgress,
            colors: { ...prev.colors, ...(data.colors || {}) },
            style: { ...prev.style, ...(data.style || {}) },
            customCss: typeof data.customCss === 'string' ? data.customCss : prev.customCss,
            googleAds: {
              ...prev.googleAds,
              ...(data.googleAds || {}),
              enabled: Boolean(data.googleAds?.enabled ?? prev.googleAds.enabled),
            },
            buyerScreen: {
              ...prev.buyerScreen,
              ...(data.buyerScreen || {}),
              mediaItems:
                Array.isArray(data.buyerScreen?.mediaItems) && data.buyerScreen.mediaItems.length > 0
                  ? data.buyerScreen.mediaItems
                      .map((item: unknown) => {
                        const normalized = item && typeof item === 'object' ? (item as Record<string, unknown>) : {};
                        return {
                          type: normalized.type === 'image' ? 'image' : 'video',
                          url: String(normalized.url || '').trim(),
                          posterUrl: String(normalized.posterUrl || '').trim(),
                          title: String(normalized.title || '').trim(),
                          caption: String(normalized.caption || '').trim(),
                        };
                      })
                      .filter((item: { url: string }) => item.url)
                      .slice(0, 8)
                  : prev.buyerScreen.mediaItems,
            },
            homeSections: normalizeHomeSections(
              Array.isArray(data.homeSections) && data.homeSections.length > 0 ? data.homeSections : prev.homeSections
            ),
            experiments: {
              hero: {
                enabled: Boolean(data.experiments?.hero?.enabled ?? prev.experiments.hero.enabled),
                variants:
                  Array.isArray(data.experiments?.hero?.variants) && data.experiments.hero.variants.length > 0
                    ? data.experiments.hero.variants
                    : prev.experiments.hero.variants,
              },
            },
            ticketImages: { ...prev.ticketImages, ...(data.ticketImages || {}) },
            policies: { ...prev.policies, ...(data.policies || {}) },
            promoBanners:
              Array.isArray(data.promoBanners) && data.promoBanners.length > 0
                ? data.promoBanners
                : prev.promoBanners,
            promoBannersMobile:
              Array.isArray(data.promoBannersMobile) && data.promoBannersMobile.length > 0
                ? data.promoBannersMobile
                : prev.promoBannersMobile,
            featureCards:
              Array.isArray(data.featureCards) && data.featureCards.length > 0
                ? data.featureCards
                : prev.featureCards,
            visitPlanning:
              Array.isArray(data.visitPlanning) && data.visitPlanning.length > 0
                ? data.visitPlanning
                : prev.visitPlanning,
            premiumHighlights:
              Array.isArray(data.premiumHighlights) && data.premiumHighlights.length > 0
                ? data.premiumHighlights
                    .map((item: unknown) => {
                      const normalized = item && typeof item === 'object' ? (item as Record<string, unknown>) : {};
                      return {
                        label: String(normalized.label || '').trim(),
                        value: String(normalized.value || '').trim(),
                        detail: String(normalized.detail || '').trim(),
                      };
                    })
                    .slice(0, 4)
                : prev.premiumHighlights,
            purchaseJourney:
              Array.isArray(data.purchaseJourney) && data.purchaseJourney.length > 0
                ? data.purchaseJourney
                    .map((item: unknown, index: number) => {
                      const normalized = item && typeof item === 'object' ? (item as Record<string, unknown>) : {};
                      return {
                        step: String(normalized.step || `${index + 1}`.padStart(2, '0')).trim(),
                        title: String(normalized.title || '').trim(),
                        description: String(normalized.description || '').trim(),
                      };
                    })
                    .slice(0, 3)
                : prev.purchaseJourney,
            ticketComparator:
              Array.isArray(data.ticketComparator) && data.ticketComparator.length > 0
                ? data.ticketComparator
                    .map((item: unknown) => {
                      const normalized = item && typeof item === 'object' ? (item as Record<string, unknown>) : {};
                      return {
                        profile: String(normalized.profile || '').trim(),
                        benefit: String(normalized.benefit || '').trim(),
                      };
                    })
                    .slice(0, 3)
                : prev.ticketComparator,
            visitorReviews:
              Array.isArray(data.visitorReviews) && data.visitorReviews.length > 0
                ? data.visitorReviews
                    .map((item: unknown) => {
                      const normalized = item && typeof item === 'object' ? (item as Record<string, unknown>) : {};
                      return {
                        name: String(normalized.name || '').trim(),
                        text: String(normalized.text || '').trim(),
                        rating: String(normalized.rating || '').trim(),
                      };
                    })
                    .slice(0, 3)
                : prev.visitorReviews,
            faqItems:
              Array.isArray(data.faqItems) && data.faqItems.length > 0
                ? data.faqItems
                : prev.faqItems,
          }));
        }

        if (historyRes.ok) {
          const data = await historyRes.json();
          setThemeVersions(Array.isArray(data?.versions) ? data.versions : []);
        }

        if (analyticsRes.ok) {
          const data = await analyticsRes.json();
          setThemeAnalytics(Array.isArray(data?.byVariant) ? data.byVariant : []);
        }
      } catch (error) {
        console.error('Erro ao carregar configurações:', error);
        notify('error', 'Falha ao carregar configurações.');
      } finally {
        setLoading(false);
      }
    };

    load();
  }, [token, authHeaders, api]);

  const validateCompany = () => {
    const missing = requiredCompanyFields.filter((field) => !company[field]?.toString().trim());
    if (missing.length > 0) {
      return `Preencha os campos obrigatorios: ${missing.join(', ')}`;
    }
    if (!company.email.includes('@')) return 'Email da empresa inválido.';
    return null;
  };

  const savePublicSiteTheme = async (): Promise<boolean> => {
    if (!token) return false;
    setSavingSite(true);
    try {
      const blobField = hasBlobVideoReference();
      if (blobField) {
        throw new Error(
          `${blobField} está com URL temporária (blob:...). Use o botão de upload e salve com URL definitiva (/videos/...) ou informe uma URL HTTPS.`
        );
      }
      if (strictBannerValidation) {
        const strictError = await runStrictBannerValidation();
        if (strictError) {
          throw new Error(`Validação estrita de banners: ${strictError}`);
        }
      }
      const mediaWeightError = validateThemeMediaWeight();
      if (mediaWeightError) {
        throw new Error(`Validação de peso de mídia: ${mediaWeightError}`);
      }
      const payloadText = JSON.stringify(publicSiteTheme);
      const payloadBytes = new Blob([payloadText]).size;
      const maxPayloadBytes = 8 * 1024 * 1024;
      if (payloadBytes > maxPayloadBytes) {
        throw new Error(
          `Tema muito grande para salvar (${(payloadBytes / (1024 * 1024)).toFixed(1)}MB). Use URLs para videos (ex.: /videos/hero-1.mp4), sem base64.`
        );
      }
      const res = await fetch(`${api}/api/settings/public-site-theme`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(authHeaders ?? {}),
        },
        body: payloadText,
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) throw new Error(json?.error || 'Falha ao salvar tema do site público');
      notify('success', 'Tema do site público salvo com sucesso.');
      const historyRes = await fetch(`${api}/api/settings/public-site-theme/history`, { headers: authHeaders ?? undefined });
      if (historyRes.ok) {
        const historyData = await historyRes.json();
        setThemeVersions(Array.isArray(historyData?.versions) ? historyData.versions : []);
      }
      return true;
    } catch (error: unknown) {
      notify('error', `Erro ao salvar tema: ${getErrorMessage(error)}`);
      return false;
    } finally {
      setSavingSite(false);
    }
  };

  const saveAndPublishSiteTheme = async () => {
    const ok = await savePublicSiteTheme();
    if (!ok) return;
    const base = publicPreviewUrl.replace(/\/$/, '');
    const publishUrl = `${base}/?v=${Date.now()}`;
    window.open(publishUrl, '_blank', 'noopener,noreferrer');
    notify('success', 'Tema salvo e prévia publicada em nova aba.');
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
      notify('success', 'Configurações fiscais salvas com sucesso.');
    } catch (error: unknown) {
      notify('error', `Erro ao salvar fiscal: ${getErrorMessage(error)}`);
    } finally {
      setSavingFiscal(false);
    }
  };

  if (loading) {
    return <div className="p-6 text-gray-600">Carregando configurações...</div>;
  }

  return (
    <div className="p-3 sm:p-4 md:p-6 space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-800">Configurações Gerais</h1>
          <p className="text-sm text-gray-500 mt-1">Controle central de dados da empresa, fiscal e visual do site público.</p>
        </div>
      </div>

      <CenteredNotice notice={notice} />

      <section className={card}>
        <div className="overflow-x-auto pb-1">
          <div className="flex w-max min-w-full gap-2">
          {[
            { id: 'empresa', label: 'Dados da Empresa' },
            { id: 'fiscal', label: 'Fiscal / NF-e' },
            { id: 'site', label: 'Site Público' },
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
            <div><label className={label}>Razão social*</label><input className={input} value={company.legalName} onChange={(e) => setCompany({ ...company, legalName: e.target.value })} /></div>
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
            <div><label className={label}>Número*</label><input className={input} value={company.number} onChange={(e) => setCompany({ ...company, number: e.target.value })} /></div>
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
            <h2 className="text-lg font-semibold text-gray-800">Configurações Fiscais</h2>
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
            <label className={label}>Observação fiscal padrão</label>
            <textarea className={`${input} min-h-24`} rows={3} value={fiscal.defaultObservation} onChange={(e) => setFiscal({ ...fiscal, defaultObservation: e.target.value })} />
          </div>
        </section>
      )}

      {activeTab === 'site' && (
        <section className={card}>
          <div className="rounded-2xl border border-slate-200 bg-gradient-to-r from-slate-50 via-white to-cyan-50 p-4 shadow-sm">
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div>
              <h2 className="text-xl font-semibold text-slate-900">Personalização do Site Público</h2>
              <p className="mt-1 text-sm text-slate-600">
                Organize o visual, a narrativa, a mídia e a conversão em um único painel operacional.
              </p>
            </div>
            <div className="flex w-full flex-col gap-2 md:w-auto md:flex-row">
              <button
                type="button"
                onClick={() => applyThemePreset('atlantic_depths')}
                disabled={savingSite}
                className={`px-4 py-2.5 rounded-xl disabled:opacity-60 text-sm font-semibold w-full md:w-auto transition ${
                  recommendedThemeFlash
                    ? 'bg-indigo-700 text-white ring-2 ring-indigo-300 shadow-lg shadow-indigo-200'
                    : 'bg-indigo-600 text-white hover:bg-indigo-700 shadow-sm'
                }`}
              >
                {recommendedThemeFlash ? 'Tema recomendado aplicado' : 'Aplicar tema recomendado'}
              </button>
              <button
                onClick={savePublicSiteTheme}
                disabled={savingSite}
                className="bg-white text-cyan-800 border border-cyan-300 px-4 py-2.5 rounded-xl hover:bg-cyan-50 disabled:opacity-60 text-sm font-semibold w-full md:w-auto shadow-sm"
              >
                {savingSite ? 'Salvando...' : 'Salvar tema do site'}
              </button>
              <button
                type="button"
                onClick={saveAndPublishSiteTheme}
                disabled={savingSite}
                className="bg-emerald-600 text-white px-4 py-2.5 rounded-xl hover:bg-emerald-700 disabled:opacity-60 text-sm font-semibold w-full md:w-auto shadow-sm shadow-emerald-200"
              >
                {savingSite ? 'Publicando...' : 'Salvar e publicar'}
              </button>
            </div>
          </div>
          </div>

          <div
            className={`sticky top-2 z-20 rounded-2xl border border-slate-200 bg-white/95 p-3 backdrop-blur transition-shadow supports-[backdrop-filter]:bg-white/90 ${
              siteTabsElevated ? 'shadow-lg shadow-slate-200/70' : 'shadow-sm'
            }`}
          >
            <div className="mb-2 text-[11px] font-bold uppercase tracking-[0.18em] text-slate-500">
              Áreas da configuração
            </div>
            <div className="flex flex-wrap gap-2">
              {siteSubTabs.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveSiteSubTab(tab.id)}
                  className={`rounded-xl px-3 py-2 text-sm font-semibold transition ${
                    activeSiteSubTab === tab.id
                      ? 'bg-slate-900 text-white shadow-sm'
                      : 'bg-slate-50 text-slate-700 border border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className={`rounded-2xl border p-5 shadow-sm ${activeSiteTabMeta[activeSiteSubTab].tone}`}>
            <div className="flex flex-col gap-2 md:flex-row md:items-start md:justify-between">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-[0.18em] opacity-70">Seção ativa</div>
                <div className="mt-1 text-base font-semibold">{activeSiteTabMeta[activeSiteSubTab].title}</div>
                <p className="mt-1 text-sm opacity-90">{activeSiteTabMeta[activeSiteSubTab].description}</p>
              </div>
              <div className="rounded-full border border-current/15 bg-white/50 px-3 py-1 text-xs font-semibold opacity-80">
                Configuração guiada
              </div>
            </div>
          </div>

          {activeSiteSubTab === 'tema' && (
          <div className="rounded-lg border border-cyan-200 bg-cyan-50 p-4">
            <h3 className="text-sm font-semibold text-cyan-900">Presets premium</h3>
            <p className="mt-1 text-xs text-cyan-800/80">
              Aplique um tema completo em 1 clique e depois ajuste os detalhes finos.
            </p>
            <div className="mt-3 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {themePresets.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => applyThemePreset(preset.id)}
                  className={`rounded-lg border p-3 text-left transition ${
                    publicSiteTheme.style.preset === preset.id
                      ? 'border-cyan-500 bg-cyan-100 shadow-[0_0_0_1px_#06b6d4]'
                      : 'border-cyan-300 bg-white hover:bg-cyan-50'
                  } ${
                    recommendedThemeFlash && preset.id === 'atlantic_depths'
                      ? 'ring-2 ring-indigo-400 animate-pulse'
                      : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-sm font-semibold text-cyan-900">{preset.name}</div>
                    {publicSiteTheme.style.preset === preset.id ? (
                      <span className="rounded-full bg-cyan-700 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
                        Ativo
                      </span>
                    ) : null}
                  </div>
                  <div className="mt-1 text-xs text-slate-600">{preset.description}</div>
                  <div className="mt-3 flex items-center gap-1.5">
                    {[
                      preset.data.colors?.primary,
                      preset.data.colors?.secondary,
                      preset.data.colors?.accent,
                      preset.data.colors?.backgroundFrom,
                      preset.data.colors?.backgroundTo,
                    ]
                      .filter((color): color is string => Boolean(color))
                      .map((color, index) => (
                        <span
                          key={`${preset.id}-color-${index}`}
                          className="h-3.5 w-3.5 rounded-full border border-black/10"
                          style={{ backgroundColor: color }}
                        />
                      ))}
                  </div>
                </button>
              ))}
            </div>
          </div>
          )}

          {activeSiteSubTab === 'layout' && (
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
            <h3 className="text-sm font-semibold text-slate-900">Layouts prontos da Home</h3>
            <p className="mt-1 text-xs text-slate-700">
              Aplica uma estrutura completa de ordem e visibilidade dos blocos.
            </p>
            <div className="mt-3 grid grid-cols-1 gap-2 md:grid-cols-2">
              <label className="flex items-center justify-between gap-3 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800">
                <span>Exibir botão WhatsApp no Hero</span>
                <input
                  type="checkbox"
                  checked={publicSiteTheme.heroShowWhatsappButton !== false}
                  onChange={(e) =>
                    setPublicSiteTheme((prev) => ({
                      ...prev,
                      heroShowWhatsappButton: e.target.checked,
                    }))
                  }
                />
              </label>
              <label className="flex items-center justify-between gap-3 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800">
                <span>Exibir contatos no rodapé</span>
                <input
                  type="checkbox"
                  checked={publicSiteTheme.footerShowContactInfo !== false}
                  onChange={(e) =>
                    setPublicSiteTheme((prev) => ({
                      ...prev,
                      footerShowContactInfo: e.target.checked,
                    }))
                  }
                />
              </label>
            </div>
            <div className="mt-3 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
              {homeLayoutPresets.map((layout) => (
                <button
                  key={layout.id}
                  type="button"
                  onClick={() => applyHomeLayoutPreset(layout.id, 'desktop')}
                  className={`rounded-lg border p-3 text-left transition ${
                    activeHomeLayoutId === layout.id
                      ? 'border-slate-700 bg-slate-100 shadow-[0_0_0_1px_#334155]'
                      : 'border-slate-300 bg-white hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-sm font-semibold text-slate-900">{layout.name}</div>
                    {activeHomeLayoutId === layout.id ? (
                      <span className="rounded-full bg-slate-700 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
                        Ativo
                      </span>
                    ) : null}
                  </div>
                  <div className="mt-1 text-xs text-slate-600">{layout.description}</div>
                </button>
              ))}
            </div>
            <div className="mt-4 border-t border-slate-200 pt-4">
              <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-700">Layouts Mobile</h4>
              <div className="mt-3 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {homeLayoutMobilePresets.map((layout) => (
                  <button
                    key={layout.id}
                    type="button"
                    onClick={() => applyHomeLayoutPreset(layout.id, 'mobile')}
                    className={`rounded-lg border p-3 text-left transition ${
                      activeHomeLayoutMobileId === layout.id
                        ? 'border-indigo-700 bg-indigo-100 shadow-[0_0_0_1px_#4338ca]'
                        : 'border-slate-300 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-sm font-semibold text-slate-900">{layout.name}</div>
                      {activeHomeLayoutMobileId === layout.id ? (
                        <span className="rounded-full bg-indigo-700 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
                          Ativo
                        </span>
                      ) : null}
                    </div>
                    <div className="mt-1 text-xs text-slate-600">{layout.description}</div>
                  </button>
                ))}
              </div>
            </div>
          </div>
          )}

          {activeSiteSubTab === 'layout' && (
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
            <h3 className="text-sm font-semibold text-slate-900">Editor visual da Home (drag-and-drop)</h3>
            <p className="mt-1 text-xs text-slate-700">
              Arraste para reordenar os blocos e marque/desmarque para mostrar ou ocultar no site.
            </p>
            <div className="mt-3 rounded-lg border border-cyan-200 bg-cyan-50 px-3 py-2 text-xs text-cyan-900">
              <p><strong>Compra guiada:</strong> desative a seção <strong>"Compra guiada (Jornada em 3 passos)"</strong>.</p>
              <p className="mt-1"><strong>Progresso da compra:</strong> fica dentro da seção <strong>"Grade de ingressos"</strong>.</p>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() =>
                  setPublicSiteTheme((prev) => ({
                    ...prev,
                    homeSections: prev.homeSections.map((item) =>
                      item.id === 'purchase_journey' ? { ...item, enabled: false } : item
                    ),
                  }))
                }
                className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Desligar compra guiada
              </button>
              <button
                type="button"
                onClick={() =>
                  setPublicSiteTheme((prev) => ({
                    ...prev,
                    showPurchaseProgress: false,
                  }))
                }
                className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Desligar progresso da compra
              </button>
              <button
                type="button"
                onClick={() =>
                  setPublicSiteTheme((prev) => ({
                    ...prev,
                    homeSections: prev.homeSections.map((item) =>
                      item.id === 'purchase_journey' ? { ...item, enabled: false } : item
                    ),
                    showPurchaseProgress: false,
                  }))
                }
                className="rounded-md border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-100"
              >
                Modo clean (sem compra guiada e sem progresso)
              </button>
              <button
                type="button"
                onClick={() =>
                  setPublicSiteTheme((prev) => ({
                    ...prev,
                    homeSections: prev.homeSections.map((item) =>
                      item.id === 'purchase_journey' ? { ...item, enabled: true } : item
                    ),
                    showPurchaseProgress: true,
                  }))
                }
                className="rounded-md border border-cyan-300 bg-cyan-50 px-3 py-1.5 text-xs font-semibold text-cyan-800 hover:bg-cyan-100"
              >
                Restaurar compra guiada + progresso
              </button>
            </div>
            <div className="mt-3 inline-flex overflow-hidden rounded-lg border border-slate-300">
              <button
                type="button"
                className={`px-3 py-1.5 text-xs font-semibold ${
                  homeEditorMode === 'desktop' ? 'bg-slate-700 text-white' : 'bg-white text-slate-700'
                }`}
                onClick={() => setHomeEditorMode('desktop')}
              >
                Ordem Desktop
              </button>
              <button
                type="button"
                className={`px-3 py-1.5 text-xs font-semibold ${
                  homeEditorMode === 'mobile' ? 'bg-slate-700 text-white' : 'bg-white text-slate-700'
                }`}
                onClick={() => setHomeEditorMode('mobile')}
              >
                Ordem Mobile
              </button>
            </div>
            <div className="mt-3 space-y-2">
              {[...publicSiteTheme.homeSections]
                .sort((a, b) =>
                  homeEditorMode === 'mobile' ? a.mobileOrder - b.mobileOrder : a.order - b.order
                )
                .map((section) => (
                  <div
                    key={section.id}
                    draggable
                    onDragStart={() => setDraggingSectionId(section.id)}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={() => {
                      if (draggingSectionId) reorderHomeSections(draggingSectionId, section.id, homeEditorMode);
                      setDraggingSectionId(null);
                    }}
                    className="flex items-start justify-between gap-3 rounded border border-slate-200 bg-white px-3 py-2 cursor-move"
                  >
                    <div className="flex min-w-0 items-start gap-3">
                      <span className="text-xs font-bold text-slate-500">::</span>
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-600">
                        #{homeEditorMode === 'mobile' ? section.mobileOrder : section.order}
                      </span>
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-slate-900">
                          {homeSectionDisplayName[section.id] || section.label}
                        </div>
                        <div className="mt-0.5 text-[11px] text-slate-500">
                          {homeSectionHelpText[section.id]}
                        </div>
                        <div className="mt-1 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                          chave tecnica: {section.id}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-3 text-xs font-semibold text-slate-700">
                      <label className="flex items-center gap-1.5">
                        <input
                          type="checkbox"
                          checked={section.enabled}
                          onChange={(e) =>
                            setPublicSiteTheme((prev) => ({
                              ...prev,
                              homeSections: prev.homeSections.map((item) =>
                                item.id === section.id ? { ...item, enabled: e.target.checked } : item
                              ),
                            }))
                          }
                        />
                        Exibir
                      </label>
                      <label className="flex items-center gap-1.5">
                        <input
                          type="checkbox"
                          checked={section.showOnDesktop !== false}
                          onChange={(e) =>
                            setPublicSiteTheme((prev) => ({
                              ...prev,
                              homeSections: prev.homeSections.map((item) =>
                                item.id === section.id ? { ...item, showOnDesktop: e.target.checked } : item
                              ),
                            }))
                          }
                        />
                        Desktop
                      </label>
                      <label className="flex items-center gap-1.5">
                        <input
                          type="checkbox"
                          checked={section.showOnMobile !== false}
                          onChange={(e) =>
                            setPublicSiteTheme((prev) => ({
                              ...prev,
                              homeSections: prev.homeSections.map((item) =>
                                item.id === section.id ? { ...item, showOnMobile: e.target.checked } : item
                              ),
                            }))
                          }
                        />
                        Mobile
                      </label>
                      {section.id === 'tickets_grid' && (
                        <label className="flex items-center gap-1.5 text-cyan-800">
                          <input
                            type="checkbox"
                            checked={publicSiteTheme.showPurchaseProgress !== false}
                            onChange={(e) =>
                              setPublicSiteTheme((prev) => ({
                                ...prev,
                                showPurchaseProgress: e.target.checked,
                              }))
                            }
                          />
                          Progresso
                        </label>
                      )}
                    </div>
                  </div>
                ))}
            </div>
            <div className="mt-4 border-t border-slate-200 pt-4">
              <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-700">Prévia de ordem e visibilidade</h4>
              <p className="mt-1 text-[11px] text-slate-500">Wireframe visual da Home por dispositivo (ordem real de renderizacao).</p>
              <div className="mt-3 rounded-lg border border-slate-200 bg-white p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold text-slate-700">Simular viewport:</span>
                  {[375, 768, 1024, 1366].map((width) => (
                    <button
                      key={`viewport-${width}`}
                      type="button"
                      onClick={() => setSimulatedViewportWidth(width)}
                      className={`rounded-md border px-2.5 py-1 text-xs font-semibold ${
                        simulatedViewportWidth === width
                          ? 'border-indigo-600 bg-indigo-600 text-white'
                          : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {width}px
                    </button>
                  ))}
                  <div className="flex items-center gap-1">
                    <input
                      type="number"
                      min={320}
                      max={1920}
                      step={1}
                      value={simulatedViewportDraft}
                      onChange={(e) => setSimulatedViewportDraft(e.target.value)}
                      onBlur={() => applySimulatedViewportWidth(simulatedViewportDraft)}
                      className="w-24 rounded-md border border-slate-300 px-2 py-1 text-xs font-semibold text-slate-700 outline-none ring-indigo-300 focus:ring"
                    />
                    <button
                      type="button"
                      onClick={() => applySimulatedViewportWidth(simulatedViewportDraft)}
                      className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      Aplicar
                    </button>
                  </div>
                  <span className="ml-auto rounded bg-slate-100 px-2 py-1 text-[11px] font-semibold text-slate-600">
                    {simulatedIsMobile ? 'Modo Mobile' : 'Modo Desktop'}
                  </span>
                </div>
                <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50 p-2">
                  <div
                    className="mx-auto rounded-md border border-slate-300 bg-white p-2"
                    style={{ width: `${Math.min(simulatedViewportWidth, 420)}px`, maxWidth: '100%' }}
                  >
                    <div className="mb-2 text-[11px] font-bold uppercase tracking-wide text-slate-600">
                      Preview {simulatedViewportWidth}px
                    </div>
                    <div className="space-y-1.5">
                      {simulatedPreviewSections.map((section, index) => (
                        <div
                          key={`sim-preview-${section.id}`}
                          className={`rounded border p-2 text-xs ${sectionPreviewMeta[section.id].color} ${sectionPreviewMeta[section.id].tone} ${sectionPreviewMeta[section.id].minHeight} flex flex-col justify-between`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-slate-700">
                              {index + 1}. {section.label}
                            </span>
                            <span
                              className={`rounded px-2 py-0.5 font-bold ${
                                section.enabled &&
                                (simulatedIsMobile ? section.showOnMobile !== false : section.showOnDesktop !== false)
                                  ? 'bg-emerald-100 text-emerald-700'
                                  : 'bg-rose-100 text-rose-700'
                              }`}
                            >
                              {section.enabled &&
                              (simulatedIsMobile ? section.showOnMobile !== false : section.showOnDesktop !== false)
                                ? 'Visível'
                                : 'Oculto'}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
              <div className="mt-3 grid grid-cols-1 lg:grid-cols-2 gap-3">
                <div className="rounded-lg border border-slate-200 bg-white p-3">
                  <div className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-700">Desktop</div>
                  <div className="space-y-1.5">
                    {desktopPreviewSections.map((section, index) => (
                      <div
                        key={`desk-preview-${section.id}`}
                        className={`rounded border p-2 text-xs ${sectionPreviewMeta[section.id].color} ${sectionPreviewMeta[section.id].tone} ${sectionPreviewMeta[section.id].minHeight} flex flex-col justify-between`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-slate-700">
                            {index + 1}. {section.label}
                          </span>
                          <span
                            className={`rounded px-2 py-0.5 font-bold ${
                              section.enabled && section.showOnDesktop !== false
                                ? 'bg-emerald-100 text-emerald-700'
                                : 'bg-rose-100 text-rose-700'
                            }`}
                          >
                            {section.enabled && section.showOnDesktop !== false ? 'Visível' : 'Oculto'}
                          </span>
                        </div>
                        <div className="mt-2 grid grid-cols-3 gap-1 opacity-60">
                          <div className="h-2 rounded bg-white/80" />
                          <div className="h-2 rounded bg-white/60" />
                          <div className="h-2 rounded bg-white/70" />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
                <div className="rounded-lg border border-slate-200 bg-white p-3">
                  <div className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-700">Mobile</div>
                  <div className="space-y-1.5">
                    {mobilePreviewSections.map((section, index) => (
                      <div
                        key={`mobile-preview-${section.id}`}
                        className={`rounded border p-2 text-xs ${sectionPreviewMeta[section.id].color} ${sectionPreviewMeta[section.id].tone} ${sectionPreviewMeta[section.id].minHeight} flex flex-col justify-between`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-slate-700">
                            {index + 1}. {section.label}
                          </span>
                          <span
                            className={`rounded px-2 py-0.5 font-bold ${
                              section.enabled && section.showOnMobile !== false
                                ? 'bg-emerald-100 text-emerald-700'
                                : 'bg-rose-100 text-rose-700'
                            }`}
                          >
                            {section.enabled && section.showOnMobile !== false ? 'Visível' : 'Oculto'}
                          </span>
                        </div>
                        <div className="mt-2 grid grid-cols-2 gap-1 opacity-60">
                          <div className="h-2 rounded bg-white/80" />
                          <div className="h-2 rounded bg-white/65" />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
          )}

          {activeSiteSubTab === 'tema' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="md:col-span-2 rounded-lg border border-cyan-200 bg-cyan-50 p-4">
              <h3 className="text-sm font-semibold text-cyan-900">Visual da marca</h3>
              <p className="mt-1 text-xs text-cyan-800/80">
                Ajuste aqui apenas a identidade visual do site: marca, tipografia, presets, cores, superfícies, bordas, animações e logo.
              </p>
            </div>
            <div><label className={label}>Nome da marca</label><input className={input} value={publicSiteTheme.brandName} onChange={(e) => setPublicSiteTheme({ ...publicSiteTheme, brandName: e.target.value })} /></div>
            <div><label className={label}>Família da fonte</label><input className={input} value={publicSiteTheme.fontFamily} onChange={(e) => setPublicSiteTheme({ ...publicSiteTheme, fontFamily: e.target.value })} /></div>
            <div>
              <label className={label}>Preset atual</label>
              <select
                className={input}
                value={publicSiteTheme.style.preset}
                onChange={(e) => applyThemePreset(e.target.value)}
              >
                {themePresets.map((preset) => (
                  <option key={preset.id} value={preset.id}>
                    {preset.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={label}>Padrão de fundo</label>
              <select
                className={input}
                value={publicSiteTheme.style.backgroundPattern}
                onChange={(e) =>
                  setPublicSiteTheme({
                    ...publicSiteTheme,
                    style: { ...publicSiteTheme.style, backgroundPattern: e.target.value as PublicSiteTheme['style']['backgroundPattern'] },
                  })
                }
              >
                <option value="aurora">Aurora</option>
                <option value="mesh">Mesh</option>
                <option value="waves">Waves</option>
                <option value="minimal">Minimal</option>
              </select>
            </div>
            <div>
              <label className={label}>Estilo de superfícies</label>
              <select
                className={input}
                value={publicSiteTheme.style.surfaceStyle}
                onChange={(e) =>
                  setPublicSiteTheme({
                    ...publicSiteTheme,
                    style: { ...publicSiteTheme.style, surfaceStyle: e.target.value as PublicSiteTheme['style']['surfaceStyle'] },
                  })
                }
              >
                <option value="glass">Glass</option>
                <option value="solid">Solid</option>
                <option value="elevated">Elevated</option>
              </select>
            </div>
            <div>
              <label className={label}>Bordas e cantos</label>
              <select
                className={input}
                value={publicSiteTheme.style.radiusStyle}
                onChange={(e) =>
                  setPublicSiteTheme({
                    ...publicSiteTheme,
                    style: { ...publicSiteTheme.style, radiusStyle: e.target.value as PublicSiteTheme['style']['radiusStyle'] },
                  })
                }
              >
                <option value="soft">Soft</option>
                <option value="rounded">Rounded</option>
                <option value="pill">Pill</option>
              </select>
            </div>
            <div>
              <label className={label}>Animações</label>
              <select
                className={input}
                value={publicSiteTheme.style.motionStyle}
                onChange={(e) =>
                  setPublicSiteTheme({
                    ...publicSiteTheme,
                    style: { ...publicSiteTheme.style, motionStyle: e.target.value as PublicSiteTheme['style']['motionStyle'] },
                  })
                }
              >
                <option value="smooth">Smooth</option>
                <option value="calm">Calm</option>
                <option value="none">None</option>
              </select>
            </div>
            <div className="md:col-span-2 rounded-lg border border-slate-200 bg-slate-50 p-4">
              <h3 className="text-sm font-semibold text-slate-900">Organização da configuração</h3>
              <p className="mt-1 text-xs text-slate-600">
                Hero, narrativa e conteúdo ficam em <strong>Textos</strong>. Vídeos e banners ficam em <strong>Mídia</strong>.
                Estrutura e progresso da compra ficam em <strong>Estrutura</strong>.
              </p>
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
          )}

          {activeSiteSubTab === 'marketing' && (
          <div className="rounded-lg border border-violet-200 bg-violet-50 p-4 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-sm font-semibold text-violet-900">CTAs e ação principal</h3>
              <span className="text-xs font-semibold text-violet-700">Textos dos botões de conversão</span>
            </div>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <div>
                <label className={label}>CTA principal do Hero</label>
                <input
                  className={input}
                  value={publicSiteTheme.heroPrimaryCtaLabel}
                  onChange={(e) => setPublicSiteTheme({ ...publicSiteTheme, heroPrimaryCtaLabel: e.target.value })}
                />
              </div>
              <div>
                <label className={label}>CTA secundário do Hero</label>
                <input
                  className={input}
                  value={publicSiteTheme.heroSecondaryCtaLabel}
                  onChange={(e) => setPublicSiteTheme({ ...publicSiteTheme, heroSecondaryCtaLabel: e.target.value })}
                />
              </div>
            </div>
          </div>
          )}

          {activeSiteSubTab === 'marketing' && (
          <div className="rounded-lg border border-indigo-200 bg-indigo-50 p-4 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-sm font-semibold text-indigo-900">Experimento A/B (Hero)</h3>
              <label className="flex items-center gap-2 text-xs font-semibold text-indigo-800">
                <input
                  type="checkbox"
                  checked={publicSiteTheme.experiments.hero.enabled}
                  onChange={(e) =>
                    setPublicSiteTheme((prev) => ({
                      ...prev,
                      experiments: {
                        ...prev.experiments,
                        hero: { ...prev.experiments.hero, enabled: e.target.checked },
                      },
                    }))
                  }
                />
                Habilitar A/B
              </label>
            </div>
            <div className="space-y-3">
              {publicSiteTheme.experiments.hero.variants.map((variant, index) => (
                <div key={variant.id || index} className="rounded border border-indigo-200 bg-white p-3 grid grid-cols-1 md:grid-cols-4 gap-2">
                  <input
                    className={input}
                    placeholder="Nome variante"
                    value={variant.name}
                    onChange={(e) =>
                      setPublicSiteTheme((prev) => {
                        const next = [...prev.experiments.hero.variants];
                        next[index] = { ...next[index], name: e.target.value };
                        return { ...prev, experiments: { ...prev.experiments, hero: { ...prev.experiments.hero, variants: next } } };
                      })
                    }
                  />
                  <input
                    className={input}
                    type="number"
                    min={1}
                    placeholder="Peso"
                    value={variant.weight}
                    onChange={(e) =>
                      setPublicSiteTheme((prev) => {
                        const next = [...prev.experiments.hero.variants];
                        next[index] = { ...next[index], weight: Number(e.target.value) || 1 };
                        return { ...prev, experiments: { ...prev.experiments, hero: { ...prev.experiments.hero, variants: next } } };
                      })
                    }
                  />
                  <input
                    className={input}
                    placeholder="CTA principal"
                    value={variant.heroPrimaryCtaLabel}
                    onChange={(e) =>
                      setPublicSiteTheme((prev) => {
                        const next = [...prev.experiments.hero.variants];
                        next[index] = { ...next[index], heroPrimaryCtaLabel: e.target.value };
                        return { ...prev, experiments: { ...prev.experiments, hero: { ...prev.experiments.hero, variants: next } } };
                      })
                    }
                  />
                  <input
                    className={input}
                    placeholder="CTA secundário"
                    value={variant.heroSecondaryCtaLabel}
                    onChange={(e) =>
                      setPublicSiteTheme((prev) => {
                        const next = [...prev.experiments.hero.variants];
                        next[index] = { ...next[index], heroSecondaryCtaLabel: e.target.value };
                        return { ...prev, experiments: { ...prev.experiments, hero: { ...prev.experiments.hero, variants: next } } };
                      })
                    }
                  />
                  <div className="md:col-span-2">
                    <input
                      className={input}
                    placeholder="Título da variante"
                      value={variant.heroTitle}
                      onChange={(e) =>
                        setPublicSiteTheme((prev) => {
                          const next = [...prev.experiments.hero.variants];
                          next[index] = { ...next[index], heroTitle: e.target.value };
                          return { ...prev, experiments: { ...prev.experiments, hero: { ...prev.experiments.hero, variants: next } } };
                        })
                      }
                    />
                  </div>
                  <div className="md:col-span-2">
                    <input
                      className={input}
                    placeholder="Subtítulo da variante"
                      value={variant.heroSubtitle}
                      onChange={(e) =>
                        setPublicSiteTheme((prev) => {
                          const next = [...prev.experiments.hero.variants];
                          next[index] = { ...next[index], heroSubtitle: e.target.value };
                          return { ...prev, experiments: { ...prev.experiments, hero: { ...prev.experiments.hero, variants: next } } };
                        })
                      }
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
          )}

          {activeSiteSubTab === 'tema' && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div><label className={label}>Cor primária</label><input className={input} type="color" value={publicSiteTheme.colors.primary} onChange={(e) => setPublicSiteTheme({ ...publicSiteTheme, colors: { ...publicSiteTheme.colors, primary: e.target.value } })} /></div>
            <div><label className={label}>Cor secundária</label><input className={input} type="color" value={publicSiteTheme.colors.secondary} onChange={(e) => setPublicSiteTheme({ ...publicSiteTheme, colors: { ...publicSiteTheme.colors, secondary: e.target.value } })} /></div>
            <div><label className={label}>Cor destaque</label><input className={input} type="color" value={publicSiteTheme.colors.accent} onChange={(e) => setPublicSiteTheme({ ...publicSiteTheme, colors: { ...publicSiteTheme.colors, accent: e.target.value } })} /></div>
            <div><label className={label}>Fundo início</label><input className={input} type="color" value={publicSiteTheme.colors.backgroundFrom} onChange={(e) => setPublicSiteTheme({ ...publicSiteTheme, colors: { ...publicSiteTheme.colors, backgroundFrom: e.target.value } })} /></div>
            <div><label className={label}>Fundo fim</label><input className={input} type="color" value={publicSiteTheme.colors.backgroundTo} onChange={(e) => setPublicSiteTheme({ ...publicSiteTheme, colors: { ...publicSiteTheme.colors, backgroundTo: e.target.value } })} /></div>
            <div><label className={label}>Cor do texto</label><input className={input} type="color" value={publicSiteTheme.colors.text} onChange={(e) => setPublicSiteTheme({ ...publicSiteTheme, colors: { ...publicSiteTheme.colors, text: e.target.value } })} /></div>
            <div><label className={label}>Cor de superfície</label><input className={input} type="color" value={publicSiteTheme.colors.surface} onChange={(e) => setPublicSiteTheme({ ...publicSiteTheme, colors: { ...publicSiteTheme.colors, surface: e.target.value } })} /></div>
            <div><label className={label}>Cor de texto secundário</label><input className={input} type="color" value={publicSiteTheme.colors.mutedText} onChange={(e) => setPublicSiteTheme({ ...publicSiteTheme, colors: { ...publicSiteTheme.colors, mutedText: e.target.value } })} /></div>
          </div>
          )}

          {activeSiteSubTab === 'marketing' && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-sm font-semibold text-emerald-900">Google Ads (Conversões)</h3>
              <label className="flex items-center gap-2 text-xs font-semibold text-emerald-900">
                <input
                  type="checkbox"
                  checked={publicSiteTheme.googleAds.enabled}
                  onChange={(e) =>
                    setPublicSiteTheme((prev) => ({
                      ...prev,
                      googleAds: { ...prev.googleAds, enabled: e.target.checked },
                    }))
                  }
                />
                Habilitar rastreamento
              </label>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className={label}>Google Ads ID (AW-...)</label>
                <input
                  className={input}
                  placeholder="AW-1234567890"
                  value={publicSiteTheme.googleAds.adsId}
                  onChange={(e) =>
                    setPublicSiteTheme((prev) => ({
                      ...prev,
                      googleAds: { ...prev.googleAds, adsId: e.target.value },
                    }))
                  }
                />
              </div>
              <label className="flex items-center gap-2 pt-6 text-xs font-semibold text-emerald-900">
                <input
                  type="checkbox"
                  checked={publicSiteTheme.googleAds.debug}
                  onChange={(e) =>
                    setPublicSiteTheme((prev) => ({
                      ...prev,
                      googleAds: { ...prev.googleAds, debug: e.target.checked },
                    }))
                  }
                />
                Modo debug (logs no console do navegador)
              </label>
              <div>
                <label className={label}>Label conversão de compra</label>
                <input
                  className={input}
                  placeholder="Ex.: AbCdEfGhIjKlMnOpQrSt"
                  value={publicSiteTheme.googleAds.conversionLabelPurchase}
                  onChange={(e) =>
                    setPublicSiteTheme((prev) => ({
                      ...prev,
                      googleAds: {
                        ...prev.googleAds,
                        conversionLabelPurchase: e.target.value,
                      },
                    }))
                  }
                />
              </div>
              <div>
                <label className={label}>Label conversão begin_checkout (opcional)</label>
                <input
                  className={input}
                  placeholder="Ex.: ZyXwVuTsRqPoNmLkJiHg"
                  value={publicSiteTheme.googleAds.conversionLabelBeginCheckout}
                  onChange={(e) =>
                    setPublicSiteTheme((prev) => ({
                      ...prev,
                      googleAds: {
                        ...prev.googleAds,
                        conversionLabelBeginCheckout: e.target.value,
                      },
                    }))
                  }
                />
              </div>
            </div>
            <p className="text-xs text-emerald-800">
              Configure o mesmo <strong>AW-...</strong> da conta de anuncios e as labels criadas no Google Ads.
              As conversões são disparadas no checkout e na página de sucesso.
            </p>
          </div>
          )}

          {activeSiteSubTab === 'marketing' && (
          <div className="rounded-lg border border-cyan-200 bg-cyan-50 p-4 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-sm font-semibold text-cyan-900">Redes sociais e atalhos</h3>
              <label className="flex items-center gap-2 text-xs font-semibold text-cyan-900">
                <input
                  type="checkbox"
                  checked={publicSiteTheme.socialEnabled !== false}
                  onChange={(e) =>
                    setPublicSiteTheme((prev) => ({
                      ...prev,
                      socialEnabled: e.target.checked,
                    }))
                  }
                />
                Habilitar
              </label>
            </div>

            <div className="grid grid-cols-1 gap-2 md:grid-cols-3">
              <label className="flex items-center gap-2 text-xs font-semibold text-cyan-900">
                <input
                  type="checkbox"
                  checked={publicSiteTheme.showSocialIconsFooter !== false}
                  onChange={(e) =>
                    setPublicSiteTheme((prev) => ({ ...prev, showSocialIconsFooter: e.target.checked }))
                  }
                />
                Ícones no rodapé
              </label>
              <label className="flex items-center gap-2 text-xs font-semibold text-cyan-900">
                <input
                  type="checkbox"
                  checked={publicSiteTheme.showShortcutLinksFooter !== false}
                  onChange={(e) =>
                    setPublicSiteTheme((prev) => ({ ...prev, showShortcutLinksFooter: e.target.checked }))
                  }
                />
                Atalhos no rodapé
              </label>
              <label className="flex items-center gap-2 text-xs font-semibold text-cyan-900">
                <input
                  type="checkbox"
                  checked={publicSiteTheme.showFloatingSocialBar === true}
                  onChange={(e) =>
                    setPublicSiteTheme((prev) => ({ ...prev, showFloatingSocialBar: e.target.checked }))
                  }
                />
                Barra flutuante
              </label>
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <div>
                <label className={label}>Estilo do bloco final</label>
                <select
                  className={input}
                  value={publicSiteTheme.footerSocialVariant || 'ultra_minimal'}
                  onChange={(e) =>
                    setPublicSiteTheme((prev) => ({
                      ...prev,
                      footerSocialVariant: e.target.value === 'luxury' ? 'luxury' : 'ultra_minimal',
                    }))
                  }
                >
                  <option value="ultra_minimal">Ultra minimal</option>
                  <option value="luxury">Luxury</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <div>
                <label className={label}>WhatsApp</label>
                <input className={input} value={publicSiteTheme.socialLinks.whatsapp} onChange={(e) => setPublicSiteTheme((prev) => ({ ...prev, socialLinks: { ...prev.socialLinks, whatsapp: e.target.value } }))} />
              </div>
              <div>
                <label className={label}>Instagram</label>
                <input className={input} value={publicSiteTheme.socialLinks.instagram} onChange={(e) => setPublicSiteTheme((prev) => ({ ...prev, socialLinks: { ...prev.socialLinks, instagram: e.target.value } }))} />
              </div>
              <div>
                <label className={label}>Facebook</label>
                <input className={input} value={publicSiteTheme.socialLinks.facebook} onChange={(e) => setPublicSiteTheme((prev) => ({ ...prev, socialLinks: { ...prev.socialLinks, facebook: e.target.value } }))} />
              </div>
              <div>
                <label className={label}>TikTok</label>
                <input className={input} value={publicSiteTheme.socialLinks.tiktok} onChange={(e) => setPublicSiteTheme((prev) => ({ ...prev, socialLinks: { ...prev.socialLinks, tiktok: e.target.value } }))} />
              </div>
              <div>
                <label className={label}>YouTube</label>
                <input className={input} value={publicSiteTheme.socialLinks.youtube} onChange={(e) => setPublicSiteTheme((prev) => ({ ...prev, socialLinks: { ...prev.socialLinks, youtube: e.target.value } }))} />
              </div>
              <div>
                <label className={label}>LinkedIn</label>
                <input className={input} value={publicSiteTheme.socialLinks.linkedin} onChange={(e) => setPublicSiteTheme((prev) => ({ ...prev, socialLinks: { ...prev.socialLinks, linkedin: e.target.value } }))} />
              </div>
              <div className="md:col-span-2">
                <label className={label}>X (Twitter)</label>
                <input className={input} value={publicSiteTheme.socialLinks.x} onChange={(e) => setPublicSiteTheme((prev) => ({ ...prev, socialLinks: { ...prev.socialLinks, x: e.target.value } }))} />
              </div>
            </div>

            <div className="space-y-2">
              <h4 className="text-xs font-semibold uppercase tracking-wide text-cyan-900">Atalhos rápidos</h4>
              {(publicSiteTheme.shortcutLinks || []).map((shortcut, index) => (
                <div key={`shortcut-${index}`} className="grid grid-cols-1 gap-2 rounded border border-cyan-200 bg-white p-2 md:grid-cols-[140px_1fr_auto]">
                  <input
                    className={input}
                    placeholder="Título"
                    value={shortcut.label}
                    onChange={(e) =>
                      setPublicSiteTheme((prev) => {
                        const next = [...(prev.shortcutLinks || [])];
                        next[index] = { ...next[index], label: e.target.value };
                        return { ...prev, shortcutLinks: next };
                      })
                    }
                  />
                  <input
                    className={input}
                    placeholder="https://..."
                    value={shortcut.url}
                    onChange={(e) =>
                      setPublicSiteTheme((prev) => {
                        const next = [...(prev.shortcutLinks || [])];
                        next[index] = { ...next[index], url: e.target.value };
                        return { ...prev, shortcutLinks: next };
                      })
                    }
                  />
                  <label className="flex items-center justify-end gap-2 text-xs font-semibold text-cyan-900">
                    <input
                      type="checkbox"
                      checked={shortcut.enabled !== false}
                      onChange={(e) =>
                        setPublicSiteTheme((prev) => {
                          const next = [...(prev.shortcutLinks || [])];
                          next[index] = { ...next[index], enabled: e.target.checked };
                          return { ...prev, shortcutLinks: next };
                        })
                      }
                    />
                    Ativo
                  </label>
                </div>
              ))}
            </div>
          </div>
          )}

          {activeSiteSubTab === 'avancado' && (
          <div>
            <label className={label}>CSS customizado (modo avançado)</label>
            <textarea
              className={`${input} min-h-32 font-mono text-xs`}
              rows={8}
              placeholder=".public-shell .ticket-card { border-width: 2px; }"
              value={publicSiteTheme.customCss}
              onChange={(e) => setPublicSiteTheme({ ...publicSiteTheme, customCss: e.target.value })}
            />
            <p className="mt-1 text-xs text-gray-500">
              Use para personalizações extremas. Aplicado em tempo real no site público.
            </p>
          </div>
          )}

          {activeSiteSubTab === 'avancado' && (
          <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
            Imagens de ingressos devem ser gerenciadas em <strong>Configurações &gt; Ingressos</strong>.
            Esta aba de Geral fica focada em identidade visual, banners, cards e políticas do site público.
          </div>
          )}

          {activeSiteSubTab === 'midia' && (
          <div className="space-y-3">
            <div className="rounded-2xl border border-cyan-200 bg-gradient-to-br from-cyan-50 via-white to-sky-50 p-4">
              <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
                <div>
                  <h3 className="text-lg font-semibold text-slate-900">Central de mídia do site público</h3>
                  <p className="text-sm text-slate-600">
                    Hero para impacto, banners para campanha e cards para reforço visual. Tudo organizado por função.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500">
                  <span className="rounded-full border border-cyan-200 bg-white px-3 py-1">Hero: vídeo ou imagem</span>
                  <span className="rounded-full border border-fuchsia-200 bg-white px-3 py-1">Banner: somente imagem</span>
                  <span className="rounded-full border border-emerald-200 bg-white px-3 py-1">Cards: imagem de apoio</span>
                </div>
              </div>
              <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2">
                <label className="flex cursor-pointer items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-amber-900">Validação estrita de banners</p>
                    <p className="text-xs text-amber-800">
                      Quando ativa, bloqueia o salvar tema se algum banner desktop/mobile estiver fora do padrão recomendado.
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={strictBannerValidation}
                    onChange={(e) => setStrictBannerValidation(e.target.checked)}
                    className="h-4 w-4 rounded border-amber-300 text-amber-600 focus:ring-amber-400"
                  />
                </label>
              </div>
            </div>

            <section className="rounded-2xl border border-cyan-200 bg-white p-4 shadow-sm">
              <div className="mb-4 flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
                <div>
                  <h3 className="text-base font-semibold text-cyan-950">Hero de fundo</h3>
                  <p className="text-sm text-slate-600">
                    Área principal de impacto visual. O vídeo do site deve ser configurado aqui.
                  </p>
                </div>
                <button
                  type="button"
                  className="rounded-md border border-indigo-300 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                  onClick={() => openHeroVideoPreview()}
                >
                  Testar Hero agora
                </button>
              </div>

              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <div className="rounded-xl border border-cyan-100 bg-cyan-50/60 p-3">
                  <label className={label}>Vídeo principal do Hero (fallback)</label>
                  <input
                    className={input}
                    placeholder="https://.../video.mp4"
                    value={publicSiteTheme.heroVideoUrl}
                    onChange={(e) => {
                      const value = String(e.target.value || '');
                      if (value.trim().toLowerCase().startsWith('blob:')) {
                        notify('error', 'URL blob: é temporária e não pode ser salva. Use upload para gerar /videos/... ou URL HTTPS.');
                        return;
                      }
                      setPublicSiteTheme({ ...publicSiteTheme, heroVideoUrl: value });
                    }}
                  />
                  <p className="mt-1 text-xs text-slate-500">
                    Usado quando a playlist estiver vazia ou como backup.
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                    <label className={label}>Intensidade</label>
                    <select
                      className={input}
                      value={publicSiteTheme.heroVideoIntensity}
                      onChange={(e) =>
                        setPublicSiteTheme({
                          ...publicSiteTheme,
                          heroVideoIntensity: e.target.value as PublicSiteTheme['heroVideoIntensity'],
                        })
                      }
                    >
                      <option value="low">Fraco</option>
                      <option value="medium">Médio</option>
                      <option value="high">Forte</option>
                    </select>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                    <label className={label}>Ajuste do vídeo</label>
                    <select
                      className={input}
                      value={publicSiteTheme.heroVideoFit || 'cover'}
                      onChange={(e) =>
                        setPublicSiteTheme({
                          ...publicSiteTheme,
                          heroVideoFit: e.target.value as PublicSiteTheme['heroVideoFit'],
                        })
                      }
                    >
                      <option value="cover">Preencher área</option>
                      <option value="contain">Manter proporção</option>
                    </select>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 sm:col-span-2">
                    <label className={label}>Desfoque do vídeo</label>
                    <input
                      className={input}
                      type="range"
                      min={0}
                      max={4}
                      step={0.25}
                      value={publicSiteTheme.heroVideoBlur}
                      onChange={(e) =>
                        setPublicSiteTheme({
                          ...publicSiteTheme,
                          heroVideoBlur: Number(e.target.value) || 0,
                        })
                      }
                    />
                    <p className="mt-1 text-xs text-slate-500">{publicSiteTheme.heroVideoBlur.toFixed(2)} px</p>
                  </div>
                </div>
              </div>

              <div className="mt-4 rounded-xl border border-cyan-100 bg-cyan-50/50 p-3">
                <div className="mb-3 flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
                  <div>
                    <h4 className="text-sm font-semibold text-cyan-950">Playlist de vídeos do Hero</h4>
                    <p className="text-xs text-slate-600">Monte a rotação principal do topo com até 8 vídeos.</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      className="rounded-md border border-cyan-300 bg-cyan-100 px-2.5 py-1 text-xs font-semibold text-cyan-800 hover:bg-cyan-200 disabled:opacity-60"
                      onClick={() =>
                        setPublicSiteTheme((prev) => ({
                          ...prev,
                          heroVideoUrls: [...(prev.heroVideoUrls || []), ''],
                        }))
                      }
                      disabled={(publicSiteTheme.heroVideoUrls || []).length >= 8}
                    >
                      Adicionar vídeo
                    </button>
                    <button
                      type="button"
                      className="rounded-md border border-rose-300 bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-60"
                      onClick={() =>
                        setPublicSiteTheme((prev) => ({
                          ...prev,
                          heroVideoUrls: (prev.heroVideoUrls || []).slice(0, -1),
                        }))
                      }
                      disabled={(publicSiteTheme.heroVideoUrls || []).length === 0}
                    >
                      Remover último
                    </button>
                  </div>
                </div>

                {(publicSiteTheme.heroVideoUrls || []).length === 0 ? (
                  <p className="text-xs text-slate-500">Sem vídeos na playlist. O sistema usa o vídeo principal configurado acima.</p>
                ) : (
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                    {(publicSiteTheme.heroVideoUrls || []).map((video, index) => (
                      <div key={`hero-video-${index}`} className="rounded-lg border border-white bg-white p-3 shadow-sm">
                        <div className="mb-2 flex items-center justify-between">
                          <span className="text-xs font-bold uppercase tracking-wide text-slate-600">Vídeo {index + 1}</span>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              className="rounded border border-indigo-300 bg-indigo-50 px-2 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100"
                              onClick={() => openHeroVideoPreview(video)}
                            >
                              Testar
                            </button>
                            <button
                              type="button"
                              className="rounded border border-rose-300 bg-rose-50 px-2 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100"
                              onClick={() =>
                                setPublicSiteTheme((prev) => ({
                                  ...prev,
                                  heroVideoUrls: (prev.heroVideoUrls || []).filter((_, i) => i !== index),
                                }))
                              }
                            >
                              Remover
                            </button>
                          </div>
                        </div>
                        <TicketImageField
                          title="URL ou upload de vídeo"
                          value={video}
                          uploading={uploadingField === `hero-video:${index}`}
                          progress={uploadProgressByField[`hero-video:${index}`]}
                          accept="video/mp4,video/webm,video/ogg,video/quicktime"
                          allowVideoUpload
                          onChange={(value) =>
                            {
                              const nextValue = String(value || '');
                              if (nextValue.trim().toLowerCase().startsWith('blob:')) {
                                notify('error', 'URL blob: é temporária e não pode ser salva na playlist do Hero.');
                                return;
                              }
                              setPublicSiteTheme((prev) => {
                                const next = [...(prev.heroVideoUrls || [])];
                                next[index] = nextValue;
                                return { ...prev, heroVideoUrls: next };
                              });
                            }
                          }
                          onUpload={(file) => handleHeroVideoUpload(index, file)}
                        />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>

            <section className="rounded-2xl border border-fuchsia-200 bg-white p-4 shadow-sm">
              <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h3 className="text-base font-semibold text-fuchsia-950">Banners promocionais</h3>
                  <p className="text-sm text-slate-600">Use somente imagem. Ideal para campanhas, ofertas e avisos de destaque.</p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    className="rounded-md border border-cyan-300 bg-cyan-50 px-3 py-1.5 text-xs font-semibold text-cyan-800 hover:bg-cyan-100 disabled:opacity-60"
                    onClick={() =>
                      setPublicSiteTheme((prev) => ({
                        ...prev,
                        promoBanners: [...prev.promoBanners, ''],
                      }))
                    }
                    disabled={publicSiteTheme.promoBanners.length >= 10}
                  >
                    Adicionar banner
                  </button>
                  <button
                    type="button"
                    className="rounded-md border border-rose-300 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-60"
                    onClick={() =>
                      setPublicSiteTheme((prev) => ({
                        ...prev,
                        promoBanners:
                          prev.promoBanners.length > 1
                            ? prev.promoBanners.slice(0, -1)
                            : prev.promoBanners,
                      }))
                    }
                    disabled={publicSiteTheme.promoBanners.length <= 1}
                  >
                    Remover último
                  </button>
                </div>
              </div>
              <div className="mb-3 rounded-lg border border-cyan-200 bg-cyan-50/70 px-3 py-2 text-xs text-cyan-900">
                <p className="font-semibold">Padrão recomendado (desktop/tablet):</p>
                <p>Desktop: 1920x540 · Tablet: 1536x700 · Preferir WebP · Ideal até 250 KB (máx. 400 KB).</p>
              </div>
              <p className="mb-3 text-xs text-slate-500">
                Slots atuais: {publicSiteTheme.promoBanners.length} (máximo 10). Recomendado: imagem horizontal leve e objetiva.
              </p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {publicSiteTheme.promoBanners.map((banner, index) => (
                  <div key={`banner-${index}`} className="rounded-lg border border-gray-200 bg-white p-3">
                    <div className="mb-2 flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold uppercase tracking-wide text-slate-600">Banner {index + 1}</span>
                        {renderBannerQualityBadge(desktopBannerQuality[index])}
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          className="rounded border border-slate-300 bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-60"
                          onClick={() =>
                            setPublicSiteTheme((prev) => {
                              if (index === 0) return prev;
                              const next = [...prev.promoBanners];
                              [next[index - 1], next[index]] = [next[index], next[index - 1]];
                              return { ...prev, promoBanners: next };
                            })
                          }
                          disabled={index === 0}
                        >
                          Subir
                        </button>
                        <button
                          type="button"
                          className="rounded border border-slate-300 bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-60"
                          onClick={() =>
                            setPublicSiteTheme((prev) => {
                              if (index >= prev.promoBanners.length - 1) return prev;
                              const next = [...prev.promoBanners];
                              [next[index], next[index + 1]] = [next[index + 1], next[index]];
                              return { ...prev, promoBanners: next };
                            })
                          }
                          disabled={index >= publicSiteTheme.promoBanners.length - 1}
                        >
                          Descer
                        </button>
                        <button
                          type="button"
                          className="rounded border border-rose-300 bg-rose-50 px-2 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-60"
                          onClick={() =>
                            setPublicSiteTheme((prev) => {
                              if (prev.promoBanners.length <= 1) return prev;
                              return {
                                ...prev,
                                promoBanners: prev.promoBanners.filter((_, i) => i !== index),
                              };
                            })
                          }
                          disabled={publicSiteTheme.promoBanners.length <= 1}
                        >
                          Remover
                        </button>
                      </div>
                    </div>
                    <TicketImageField
                      title="Imagem do banner"
                      value={banner}
                      uploading={uploadingField === `banner:${index}`}
                      accept="image/*"
                      onChange={(value) =>
                        setPublicSiteTheme((prev) => {
                          const next = [...prev.promoBanners];
                          next[index] = value;
                          return { ...prev, promoBanners: next };
                        })
                      }
                      onUpload={(file) => handlePromoBannerUpload(index, file)}
                    />
                  </div>
                ))}
              </div>
            </section>

            <section className="rounded-2xl border border-sky-200 bg-white p-4 shadow-sm">
              <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h3 className="text-base font-semibold text-sky-950">Banners promocionais (mobile)</h3>
                  <p className="text-sm text-slate-600">
                    Use imagens específicas para celular (retrato/quadrado), separadas do desktop.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    className="rounded-md border border-cyan-300 bg-cyan-50 px-3 py-1.5 text-xs font-semibold text-cyan-800 hover:bg-cyan-100 disabled:opacity-60"
                    onClick={() =>
                      setPublicSiteTheme((prev) => ({
                        ...prev,
                        promoBannersMobile: [...prev.promoBannersMobile, ''],
                      }))
                    }
                    disabled={publicSiteTheme.promoBannersMobile.length >= 10}
                  >
                    Adicionar banner
                  </button>
                  <button
                    type="button"
                    className="rounded-md border border-rose-300 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-60"
                    onClick={() =>
                      setPublicSiteTheme((prev) => ({
                        ...prev,
                        promoBannersMobile:
                          prev.promoBannersMobile.length > 1
                            ? prev.promoBannersMobile.slice(0, -1)
                            : prev.promoBannersMobile,
                      }))
                    }
                    disabled={publicSiteTheme.promoBannersMobile.length <= 1}
                  >
                    Remover último
                  </button>
                </div>
              </div>
              <div className="mb-3 rounded-lg border border-sky-200 bg-sky-50/70 px-3 py-2 text-xs text-sky-900">
                <p className="font-semibold">Padrão recomendado (mobile):</p>
                <p>1080x1350 (4:5) ou 1080x1200 · Preferir WebP · Ideal até 250 KB (máx. 400 KB).</p>
              </div>
              <p className="mb-3 text-xs text-slate-500">
                Slots atuais: {publicSiteTheme.promoBannersMobile.length} (máximo 10). Recomendado: imagem vertical ou quadrada para melhor leitura em celular.
              </p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {publicSiteTheme.promoBannersMobile.map((banner, index) => (
                  <div key={`banner-mobile-${index}`} className="rounded-lg border border-gray-200 bg-white p-3">
                    <div className="mb-2 flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold uppercase tracking-wide text-slate-600">Banner mobile {index + 1}</span>
                        {renderBannerQualityBadge(mobileBannerQuality[index])}
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          className="rounded border border-slate-300 bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-60"
                          onClick={() =>
                            setPublicSiteTheme((prev) => {
                              if (index === 0) return prev;
                              const next = [...prev.promoBannersMobile];
                              [next[index - 1], next[index]] = [next[index], next[index - 1]];
                              return { ...prev, promoBannersMobile: next };
                            })
                          }
                          disabled={index === 0}
                        >
                          Subir
                        </button>
                        <button
                          type="button"
                          className="rounded border border-slate-300 bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-60"
                          onClick={() =>
                            setPublicSiteTheme((prev) => {
                              if (index >= prev.promoBannersMobile.length - 1) return prev;
                              const next = [...prev.promoBannersMobile];
                              [next[index], next[index + 1]] = [next[index + 1], next[index]];
                              return { ...prev, promoBannersMobile: next };
                            })
                          }
                          disabled={index >= publicSiteTheme.promoBannersMobile.length - 1}
                        >
                          Descer
                        </button>
                        <button
                          type="button"
                          className="rounded border border-rose-300 bg-rose-50 px-2 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-60"
                          onClick={() =>
                            setPublicSiteTheme((prev) => {
                              if (prev.promoBannersMobile.length <= 1) return prev;
                              return {
                                ...prev,
                                promoBannersMobile: prev.promoBannersMobile.filter((_, i) => i !== index),
                              };
                            })
                          }
                          disabled={publicSiteTheme.promoBannersMobile.length <= 1}
                        >
                          Remover
                        </button>
                      </div>
                    </div>
                    <TicketImageField
                      title="Imagem do banner mobile"
                      value={banner}
                      uploading={uploadingField === `banner-mobile:${index}`}
                      accept="image/*"
                      onChange={(value) =>
                        setPublicSiteTheme((prev) => {
                          const next = [...prev.promoBannersMobile];
                          next[index] = value;
                          return { ...prev, promoBannersMobile: next };
                        })
                      }
                      onUpload={(file) => handlePromoBannerMobileUpload(index, file)}
                    />
                  </div>
                ))}
              </div>
            </section>

            <section className="rounded-2xl border border-emerald-200 bg-white p-4 shadow-sm">
              <div className="mb-4">
                <h3 className="text-base font-semibold text-emerald-950">Imagens dos cards de experiência</h3>
                <p className="text-sm text-slate-600">Essas imagens apoiam a conversão. Os textos continuam na aba de conteúdo.</p>
              </div>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                {publicSiteTheme.featureCards.map((cardItem, index) => (
                  <div key={`feature-media-${index}`} className="rounded-lg border border-emerald-100 bg-emerald-50/40 p-3">
                    <div className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-600">
                      Card {index + 1} - {cardItem.title || 'Sem título'}
                    </div>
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
                ))}
              </div>
            </section>
          </div>
          )}

          {activeSiteSubTab === 'comprador' && (
          <div className="space-y-4">
            <section className="rounded-2xl border border-teal-200 bg-white p-4 shadow-sm">
              <div className="mb-4">
                <h3 className="text-base font-semibold text-teal-950">Logo da tela do comprador</h3>
                <p className="text-sm text-slate-600">
                  Essa logo aparece na tela de espera do comprador. Recomendado: arquivo branco, transparente e horizontal.
                </p>
              </div>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="md:col-span-2">
                  <TicketImageField
                    title="Logo da tela do comprador"
                    value={publicSiteTheme.buyerScreen.logoUrl}
                    uploading={uploadingField === 'buyer-logo'}
                    accept="image/*"
                    previewMode="contain"
                    previewFrameClassName="bg-[radial-gradient(circle_at_top,#1e3a5f_0%,#0f172a_58%,#020617_100%)]"
                    previewImageClassName="p-2"
                    onChange={(value) =>
                      setPublicSiteTheme((prev) => ({
                        ...prev,
                        buyerScreen: {
                          ...prev.buyerScreen,
                          logoUrl: value,
                        },
                      }))
                    }
                    onUpload={(file) => handleBuyerScreenLogoUpload(file)}
                    onRemove={() =>
                      setPublicSiteTheme((prev) => ({
                        ...prev,
                        buyerScreen: {
                          ...prev.buyerScreen,
                          logoUrl: '',
                        },
                      }))
                    }
                    removeLabel="Remover logo"
                  />
                </div>
                <div>
                  <label className={label}>Tamanho da logo</label>
                  <input
                    type="range"
                    min={20}
                    max={96}
                    step={2}
                    value={publicSiteTheme.buyerScreen.logoHeight || 44}
                    onChange={(e) =>
                      setPublicSiteTheme((prev) => ({
                        ...prev,
                        buyerScreen: {
                          ...prev.buyerScreen,
                          logoHeight: Number(e.target.value) || 44,
                        },
                      }))
                    }
                    className="w-full accent-cyan-600"
                  />
                  <p className="mt-1 text-xs text-slate-500">
                    Altura atual: {publicSiteTheme.buyerScreen.logoHeight || 44}px
                  </p>
                </div>
              </div>
            </section>

            <section className="rounded-2xl border border-teal-200 bg-teal-50 p-4 shadow-sm">
              <div className="mb-4">
                <h3 className="text-base font-semibold text-teal-950">Mensagens da tela do comprador</h3>
                <p className="text-sm text-slate-600">
                  Ajuste os textos da tela de espera da segunda tela do PDV. Essa configuração controla a experiência enquanto o comprador aguarda o próximo pedido.
                </p>
              </div>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div>
                  <label className={label}>Eyebrow principal</label>
                  <input
                    className={input}
                    value={publicSiteTheme.buyerScreen.waitingEyebrow}
                    onChange={(e) => setPublicSiteTheme((prev) => ({ ...prev, buyerScreen: { ...prev.buyerScreen, waitingEyebrow: e.target.value } }))}
                  />
                </div>
                <div>
                  <label className={label}>Badge emocional</label>
                  <input
                    className={input}
                    value={publicSiteTheme.buyerScreen.waitingBadge}
                    onChange={(e) => setPublicSiteTheme((prev) => ({ ...prev, buyerScreen: { ...prev.buyerScreen, waitingBadge: e.target.value } }))}
                  />
                </div>
                <div>
                  <label className={label}>Título principal</label>
                  <input
                    className={input}
                    value={publicSiteTheme.buyerScreen.waitingTitle}
                    onChange={(e) => setPublicSiteTheme((prev) => ({ ...prev, buyerScreen: { ...prev.buyerScreen, waitingTitle: e.target.value } }))}
                  />
                </div>
                <div>
                  <label className={label}>Destaque do título</label>
                  <input
                    className={input}
                    value={publicSiteTheme.buyerScreen.waitingHighlight}
                    onChange={(e) => setPublicSiteTheme((prev) => ({ ...prev, buyerScreen: { ...prev.buyerScreen, waitingHighlight: e.target.value } }))}
                  />
                </div>
                <div className="md:col-span-2">
                  <label className={label}>Frase principal</label>
                  <input
                    className={input}
                    value={publicSiteTheme.buyerScreen.waitingHeadline}
                    onChange={(e) => setPublicSiteTheme((prev) => ({ ...prev, buyerScreen: { ...prev.buyerScreen, waitingHeadline: e.target.value } }))}
                  />
                </div>
                <div className="md:col-span-2">
                  <label className={label}>Descrição da espera</label>
                  <textarea
                    className={input}
                    rows={3}
                    value={publicSiteTheme.buyerScreen.waitingDescription}
                    onChange={(e) => setPublicSiteTheme((prev) => ({ ...prev, buyerScreen: { ...prev.buyerScreen, waitingDescription: e.target.value } }))}
                  />
                </div>
                <div>
                  <label className={label}>Eyebrow lateral</label>
                  <input
                    className={input}
                    value={publicSiteTheme.buyerScreen.waitingSideEyebrow}
                    onChange={(e) => setPublicSiteTheme((prev) => ({ ...prev, buyerScreen: { ...prev.buyerScreen, waitingSideEyebrow: e.target.value } }))}
                  />
                </div>
                <div>
                  <label className={label}>Título lateral</label>
                  <input
                    className={input}
                    value={publicSiteTheme.buyerScreen.waitingSideTitle}
                    onChange={(e) => setPublicSiteTheme((prev) => ({ ...prev, buyerScreen: { ...prev.buyerScreen, waitingSideTitle: e.target.value } }))}
                  />
                </div>
                <div className="md:col-span-2">
                  <label className={label}>Destaque lateral</label>
                  <input
                    className={input}
                    value={publicSiteTheme.buyerScreen.waitingSideHighlight}
                    onChange={(e) => setPublicSiteTheme((prev) => ({ ...prev, buyerScreen: { ...prev.buyerScreen, waitingSideHighlight: e.target.value } }))}
                  />
                </div>
                <div className="md:col-span-2">
                  <label className={label}>Descrição lateral</label>
                  <textarea
                    className={input}
                    rows={3}
                    value={publicSiteTheme.buyerScreen.waitingSideDescription}
                    onChange={(e) => setPublicSiteTheme((prev) => ({ ...prev, buyerScreen: { ...prev.buyerScreen, waitingSideDescription: e.target.value } }))}
                  />
                </div>
              </div>
            </section>

            <section className="rounded-2xl border border-teal-200 bg-white p-4 shadow-sm">
              <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="text-base font-semibold text-teal-950">Mídias da tela de espera</h3>
                  <p className="text-sm text-slate-600">
                    Cadastre vídeos ou imagens chamativas para a rotação automática. Use URLs como <code>/customer-screen/hero-1.mp4</code> ou arquivos públicos do sistema.
                  </p>
                </div>
                <div className="rounded-full border border-teal-200 bg-teal-50 px-3 py-1 text-xs font-semibold text-teal-800">
                  Até 8 mídias
                </div>
              </div>

              <div className="space-y-4">
                {publicSiteTheme.buyerScreen.mediaItems.map((item, index) => (
                  <div key={`buyer-screen-media-${index}`} className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                    <div className="mb-3 flex items-center justify-between gap-3">
                      <div className="text-sm font-semibold text-slate-900">Mídia {index + 1}</div>
                      <button
                        type="button"
                        onClick={() =>
                          setPublicSiteTheme((prev) => ({
                            ...prev,
                            buyerScreen: {
                              ...prev.buyerScreen,
                              mediaItems: prev.buyerScreen.mediaItems.filter((_, mediaIndex) => mediaIndex !== index),
                            },
                          }))
                        }
                        className="rounded-md border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                      >
                        Remover
                      </button>
                    </div>
                    <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                      <div>
                        <label className={label}>Tipo</label>
                        <select
                          className={input}
                          value={item.type}
                          onChange={(e) =>
                            setPublicSiteTheme((prev) => {
                              const next = [...prev.buyerScreen.mediaItems];
                              next[index] = { ...next[index], type: e.target.value === 'image' ? 'image' : 'video' };
                              return { ...prev, buyerScreen: { ...prev.buyerScreen, mediaItems: next } };
                            })
                          }
                        >
                          <option value="video">Vídeo</option>
                          <option value="image">Imagem</option>
                        </select>
                      </div>
                      <div className="md:col-span-2">
                        <TicketImageField
                          title="Arquivo da mídia"
                          value={item.url}
                          uploading={uploadingField === `buyer-media:${index}`}
                          progress={uploadProgressByField[`buyer-media:${index}`]}
                          accept="image/*,video/*"
                          allowVideoUpload
                          onRemove={() =>
                            setPublicSiteTheme((prev) => {
                              const next = [...prev.buyerScreen.mediaItems];
                              next[index] = { ...next[index], url: '' };
                              return { ...prev, buyerScreen: { ...prev.buyerScreen, mediaItems: next } };
                            })
                          }
                          removeLabel="Remover mídia"
                          onChange={(value) =>
                            setPublicSiteTheme((prev) => {
                              const next = [...prev.buyerScreen.mediaItems];
                              next[index] = { ...next[index], url: value };
                              return { ...prev, buyerScreen: { ...prev.buyerScreen, mediaItems: next } };
                            })
                          }
                          onUpload={(file) => handleBuyerScreenMediaUpload(index, file)}
                        />
                      </div>
                      {item.type === 'video' && (
                      <div className="md:col-span-2">
                        <TicketImageField
                          title="Poster do vídeo"
                          value={item.posterUrl}
                          uploading={uploadingField === `buyer-poster:${index}`}
                          accept="image/*"
                          onRemove={() =>
                            setPublicSiteTheme((prev) => {
                              const next = [...prev.buyerScreen.mediaItems];
                              next[index] = { ...next[index], posterUrl: '' };
                              return { ...prev, buyerScreen: { ...prev.buyerScreen, mediaItems: next } };
                            })
                          }
                          removeLabel="Remover poster"
                          onChange={(value) =>
                            setPublicSiteTheme((prev) => {
                              const next = [...prev.buyerScreen.mediaItems];
                              next[index] = { ...next[index], posterUrl: value };
                              return { ...prev, buyerScreen: { ...prev.buyerScreen, mediaItems: next } };
                            })
                          }
                          onUpload={(file) => handleBuyerScreenPosterUpload(index, file)}
                        />
                      </div>
                      )}
                      <div>
                        <label className={label}>Título da mídia</label>
                        <input
                          className={input}
                          value={item.title}
                          onChange={(e) =>
                            setPublicSiteTheme((prev) => {
                              const next = [...prev.buyerScreen.mediaItems];
                              next[index] = { ...next[index], title: e.target.value };
                              return { ...prev, buyerScreen: { ...prev.buyerScreen, mediaItems: next } };
                            })
                          }
                        />
                      </div>
                      <div className="md:col-span-2">
                        <label className={label}>Legenda</label>
                        <input
                          className={input}
                          value={item.caption}
                          onChange={(e) =>
                            setPublicSiteTheme((prev) => {
                              const next = [...prev.buyerScreen.mediaItems];
                              next[index] = { ...next[index], caption: e.target.value };
                              return { ...prev, buyerScreen: { ...prev.buyerScreen, mediaItems: next } };
                            })
                          }
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              <div className="mt-4 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setPublicSiteTheme((prev) => ({
                      ...prev,
                      buyerScreen: {
                        ...prev.buyerScreen,
                        mediaItems: [
                          ...prev.buyerScreen.mediaItems,
                          { type: 'image' as const, url: '', posterUrl: '', title: '', caption: '' },
                        ].slice(0, 8),
                      },
                    }))
                  }
                  disabled={publicSiteTheme.buyerScreen.mediaItems.length >= 8}
                  className="rounded-md border border-teal-300 bg-teal-50 px-3 py-1.5 text-xs font-semibold text-teal-800 hover:bg-teal-100 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Adicionar mídia
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setPublicSiteTheme((prev) => ({
                      ...prev,
                      buyerScreen: {
                        ...prev.buyerScreen,
                        mediaItems: emptyPublicSiteTheme.buyerScreen.mediaItems.map((item) => ({ ...item })),
                      },
                    }))
                  }
                  className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Restaurar mídias padrão
                </button>
              </div>
            </section>
          </div>
          )}

          {activeSiteSubTab === 'conteudo' && (
          <div className="space-y-4">
            <div className="rounded-lg border border-cyan-200 bg-cyan-50 p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-semibold text-cyan-900">Hero e narrativa principal</h3>
                  <p className="mt-1 text-xs text-cyan-800/80">
                    Aqui ficam os textos principais da vitrine: promessa, subtítulo, selos de confiança, jornada e apoio de conversão.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="rounded-full border border-cyan-300 bg-white px-2 py-1 text-[11px] font-semibold text-cyan-800">
                    {activeHeroPresetId
                      ? `Preset ativo: ${heroExperiencePresets.find((p) => p.id === activeHeroPresetId)?.name || activeHeroPresetId}`
                      : 'Preset ativo: personalizado'}
                  </span>
                  <button
                    type="button"
                    onClick={undoHeroExperiencePreset}
                    disabled={!heroPresetUndoRef.current}
                    className="rounded-md border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800 hover:bg-amber-100 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    Desfazer preset
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                {heroExperiencePresets.map((preset) => (
                  <button
                    key={`content-preset-${preset.id}`}
                    type="button"
                    onClick={() => applyHeroExperiencePreset(preset.id)}
                    className={`rounded-lg border px-3 py-3 text-left transition hover:shadow-sm ${
                      activeHeroPresetId === preset.id
                        ? 'border-cyan-600 bg-cyan-100 shadow-sm'
                        : 'border-cyan-300 bg-white hover:border-cyan-500'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-sm font-bold text-cyan-900">{preset.name}</div>
                      {activeHeroPresetId === preset.id && (
                        <span className="rounded-full bg-cyan-700 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
                          Ativo
                        </span>
                      )}
                    </div>
                    <div className="mt-1 text-xs text-cyan-800/80">{preset.description}</div>
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="md:col-span-2">
                <label className={label}>Título principal</label>
                <input className={input} value={publicSiteTheme.heroTitle} onChange={(e) => setPublicSiteTheme({ ...publicSiteTheme, heroTitle: e.target.value })} />
              </div>
              <div className="md:col-span-2">
                <label className={label}>Subtítulo principal</label>
                <input className={input} value={publicSiteTheme.heroSubtitle} onChange={(e) => setPublicSiteTheme({ ...publicSiteTheme, heroSubtitle: e.target.value })} />
              </div>
              <div className="md:col-span-2">
                <label className={label}>Selo do Hero</label>
                <input className={input} value={publicSiteTheme.heroBadgeLabel} onChange={(e) => setPublicSiteTheme({ ...publicSiteTheme, heroBadgeLabel: e.target.value })} />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 rounded-lg border border-cyan-200 bg-cyan-50 p-3">
              {Array.from({ length: 4 }).map((_, index) => {
                const line = publicSiteTheme.heroInfoLines?.[index] || '';
                return (
                  <div key={`content-hero-info-${index}`}>
                    <label className={label}>Linha de informação {index + 1}</label>
                    <input
                      className={input}
                      value={line}
                      onChange={(e) =>
                        setPublicSiteTheme((prev) => {
                          const next = [...(prev.heroInfoLines || [])];
                          next[index] = e.target.value;
                          return { ...prev, heroInfoLines: next };
                        })
                      }
                    />
                  </div>
                );
              })}
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 rounded-lg border border-cyan-200 bg-cyan-50 p-3">
              {Array.from({ length: 4 }).map((_, index) => {
                const line = publicSiteTheme.heroTrustBadges?.[index] || '';
                return (
                  <div key={`content-hero-badge-${index}`}>
                    <label className={label}>Badge de confiança {index + 1}</label>
                    <input
                      className={input}
                      value={line}
                      onChange={(e) =>
                        setPublicSiteTheme((prev) => {
                          const next = [...(prev.heroTrustBadges || [])];
                          next[index] = e.target.value;
                          return { ...prev, heroTrustBadges: next };
                        })
                      }
                    />
                  </div>
                );
              })}
            </div>

            <div className="rounded-lg border border-cyan-200 bg-cyan-50 p-3">
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <div className="md:col-span-2">
                  <label className={label}>Título do bloco de passos</label>
                  <input
                    className={input}
                    value={publicSiteTheme.visitStepsTitle || ''}
                    onChange={(e) => setPublicSiteTheme((prev) => ({ ...prev, visitStepsTitle: e.target.value }))}
                  />
                </div>
                {Array.from({ length: 3 }).map((_, index) => {
                  const step = publicSiteTheme.visitSteps?.[index] || { title: '', description: '' };
                  return (
                    <div key={`content-visit-step-${index}`} className="rounded-lg border border-cyan-200/70 bg-white/70 p-3">
                      <div className="text-xs font-bold uppercase tracking-wide text-cyan-700">Passo {index + 1}</div>
                      <label className={`${label} mt-2`}>Título</label>
                      <input
                        className={input}
                        value={step.title}
                        onChange={(e) =>
                          setPublicSiteTheme((prev) => {
                            const next = [...(prev.visitSteps || [])];
                            next[index] = { ...(next[index] || { title: '', description: '' }), title: e.target.value };
                            return { ...prev, visitSteps: next };
                          })
                        }
                      />
                      <label className={`${label} mt-2`}>Descrição</label>
                      <textarea
                        className={`${input} min-h-[72px]`}
                        value={step.description}
                        onChange={(e) =>
                          setPublicSiteTheme((prev) => {
                            const next = [...(prev.visitSteps || [])];
                            next[index] = { ...(next[index] || { title: '', description: '' }), description: e.target.value };
                            return { ...prev, visitSteps: next };
                          })
                        }
                      />
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="rounded-lg border border-cyan-200 bg-cyan-50 p-3">
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <div>
                  <label className={label}>Título da compra rápida</label>
                  <input
                    className={input}
                    value={publicSiteTheme.quickPurchaseTitle || ''}
                    onChange={(e) => setPublicSiteTheme((prev) => ({ ...prev, quickPurchaseTitle: e.target.value }))}
                  />
                </div>
                <div>
                  <label className={label}>Subtítulo da compra rápida</label>
                  <input
                    className={input}
                    value={publicSiteTheme.quickPurchaseSubtitle || ''}
                    onChange={(e) => setPublicSiteTheme((prev) => ({ ...prev, quickPurchaseSubtitle: e.target.value }))}
                  />
                </div>
              </div>
            </div>

            <div className="rounded-lg border border-cyan-200 bg-cyan-50 p-3">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="text-sm font-semibold text-cyan-900">Destaques premium da home</div>
                <button
                  type="button"
                  className="rounded-md border border-cyan-300 bg-white px-3 py-1.5 text-xs font-semibold text-cyan-800 hover:bg-cyan-100"
                  onClick={restorePremiumContentDefaults}
                >
                  Restaurar textos padrão
                </button>
              </div>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {Array.from({ length: 4 }).map((_, index) => {
                  const item = publicSiteTheme.premiumHighlights?.[index] || { label: '', value: '', detail: '' };
                  return (
                    <div key={`content-premium-highlight-${index}`} className="rounded-lg border border-cyan-200/70 bg-white/70 p-3">
                      <div className="text-xs font-bold uppercase tracking-wide text-cyan-700">Card {index + 1}</div>
                      <label className={`${label} mt-2`}>Título</label>
                      <input
                        className={input}
                        value={item.label}
                        onChange={(e) =>
                          setPublicSiteTheme((prev) => {
                            const next = [...(prev.premiumHighlights || [])];
                            next[index] = { ...(next[index] || { label: '', value: '', detail: '' }), label: e.target.value };
                            return { ...prev, premiumHighlights: next };
                          })
                        }
                      />
                      <label className={`${label} mt-2`}>Valor</label>
                      <input
                        className={input}
                        value={item.value}
                        onChange={(e) =>
                          setPublicSiteTheme((prev) => {
                            const next = [...(prev.premiumHighlights || [])];
                            next[index] = { ...(next[index] || { label: '', value: '', detail: '' }), value: e.target.value };
                            return { ...prev, premiumHighlights: next };
                          })
                        }
                      />
                      <label className={`${label} mt-2`}>Descrição</label>
                      <input
                        className={input}
                        value={item.detail}
                        onChange={(e) =>
                          setPublicSiteTheme((prev) => {
                            const next = [...(prev.premiumHighlights || [])];
                            next[index] = { ...(next[index] || { label: '', value: '', detail: '' }), detail: e.target.value };
                            return { ...prev, premiumHighlights: next };
                          })
                        }
                      />
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="rounded-lg border border-cyan-200 bg-cyan-50 p-3">
              <div className="mb-2 text-sm font-semibold text-cyan-900">Jornada de compra (3 passos)</div>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                {Array.from({ length: 3 }).map((_, index) => {
                  const item = publicSiteTheme.purchaseJourney?.[index] || { step: `${index + 1}`.padStart(2, '0'), title: '', description: '' };
                  return (
                    <div key={`content-purchase-journey-${index}`} className="rounded-lg border border-cyan-200/70 bg-white/70 p-3">
                      <label className={label}>Passo</label>
                      <input
                        className={input}
                        value={item.step}
                        onChange={(e) =>
                          setPublicSiteTheme((prev) => {
                            const next = [...(prev.purchaseJourney || [])];
                            next[index] = { ...(next[index] || { step: '', title: '', description: '' }), step: e.target.value };
                            return { ...prev, purchaseJourney: next };
                          })
                        }
                      />
                      <label className={`${label} mt-2`}>Título</label>
                      <input
                        className={input}
                        value={item.title}
                        onChange={(e) =>
                          setPublicSiteTheme((prev) => {
                            const next = [...(prev.purchaseJourney || [])];
                            next[index] = { ...(next[index] || { step: '', title: '', description: '' }), title: e.target.value };
                            return { ...prev, purchaseJourney: next };
                          })
                        }
                      />
                      <label className={`${label} mt-2`}>Descrição</label>
                      <textarea
                        className={`${input} min-h-[72px]`}
                        value={item.description}
                        onChange={(e) =>
                          setPublicSiteTheme((prev) => {
                            const next = [...(prev.purchaseJourney || [])];
                            next[index] = { ...(next[index] || { step: '', title: '', description: '' }), description: e.target.value };
                            return { ...prev, purchaseJourney: next };
                          })
                        }
                      />
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
          )}

          {activeSiteSubTab === 'conteudo' && (
          <div className="space-y-3">
            <h3 className="text-base font-semibold text-gray-800">Cards institucionais do aquário</h3>
            <div className="space-y-3">
              {publicSiteTheme.featureCards.map((cardItem, index) => (
                <div key={`feature-${index}`} className="rounded-lg border border-gray-200 bg-gray-50 p-3">
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div>
                      <label className={label}>Título</label>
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
                      <label className={label}>Descrição</label>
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
          )}

          {activeSiteSubTab === 'conteudo' && (
          <div className="space-y-3">
            <h3 className="text-base font-semibold text-gray-800">Informações para planejar a visita</h3>
            <div className="space-y-3">
              {publicSiteTheme.visitPlanning.map((item, index) => (
                <div key={`plan-${index}`} className="rounded-lg border border-gray-200 bg-gray-50 p-3">
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div>
                      <label className={label}>Título</label>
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
                      <label className={label}>Descrição</label>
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
          )}

          {activeSiteSubTab === 'conteudo' && (
          <div className="space-y-3">
            <h3 className="text-base font-semibold text-gray-800">Perguntas frequentes</h3>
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
          )}

          {activeSiteSubTab === 'conteudo' && (
          <div className="space-y-3">
            <h3 className="text-base font-semibold text-gray-800">Políticas do site público</h3>
            <p className="text-xs text-gray-500">
              Esses textos são exibidos no checkout online e servem como base legal e operacional para a compra.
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
                <label className={label}>Título - Termos de uso</label>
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
                <label className={label}>Conteúdo - Termos de uso</label>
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
                <label className={label}>Título - Política de privacidade</label>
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
                <label className={label}>Conteúdo - Política de privacidade</label>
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
                <label className={label}>Título - Política de cancelamento</label>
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
                <label className={label}>Conteúdo - Política de cancelamento</label>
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
                <label className={label}>Título - Política de reembolso</label>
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
                <label className={label}>Conteúdo - Política de reembolso</label>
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
                <label className={label}>Título - Regras de uso</label>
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
                <label className={label}>Conteúdo - Regras de uso</label>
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
          )}

          {activeSiteSubTab === 'layout' && (
          <div className="space-y-3">
            <h3 className="text-base font-semibold text-gray-800">Pré-visualização responsiva</h3>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="rounded-lg border border-gray-200 bg-gray-50 p-3">
                <p className="text-xs font-semibold text-gray-600 mb-2">Desktop</p>
                <iframe
                  title="Preview Site Desktop"
                  src={publicPreviewUrl}
                  className="w-full h-80 rounded border border-gray-200 bg-white"
                />
              </div>
              <div className="rounded-lg border border-gray-200 bg-gray-50 p-3">
                <p className="text-xs font-semibold text-gray-600 mb-2">Mobile</p>
                <iframe
                  title="Preview Site Mobile"
                  src={publicPreviewUrl}
                  className="w-full h-80 rounded border border-gray-200 bg-white"
                  style={{ maxWidth: 420, margin: '0 auto', display: 'block' }}
                />
              </div>
            </div>
          </div>
          )}

          {activeSiteSubTab === 'avancado' && (
          <div className="space-y-3">
            <h3 className="text-base font-semibold text-gray-800">Histórico de versões do tema</h3>
            <div className="rounded-lg border border-gray-200 overflow-hidden">
              <table className="w-full text-sm">
                <thead className="bg-gray-100">
                  <tr>
                    <th className="text-left px-3 py-2">Data</th>
                    <th className="text-left px-3 py-2">Preset</th>
                    <th className="text-left px-3 py-2">Marca</th>
                    <th className="text-right px-3 py-2">Ação</th>
                  </tr>
                </thead>
                <tbody>
                  {themeVersions.length === 0 ? (
                    <tr>
                      <td className="px-3 py-3 text-gray-500" colSpan={4}>Sem versões registradas.</td>
                    </tr>
                  ) : (
                    themeVersions.map((version) => (
                      <tr key={version.id} className="border-t border-gray-100">
                        <td className="px-3 py-2">{new Date(version.createdAt).toLocaleString('pt-BR')}</td>
                        <td className="px-3 py-2">{version.preset}</td>
                        <td className="px-3 py-2">{version.brandName}</td>
                        <td className="px-3 py-2 text-right">
                          <button
                            type="button"
                            className="px-3 py-1 rounded bg-slate-800 text-white text-xs font-semibold hover:bg-slate-900 disabled:opacity-60"
                            onClick={() => restoreThemeVersion(version.id)}
                            disabled={restoringVersion === version.id}
                          >
                            {restoringVersion === version.id ? 'Restaurando...' : 'Restaurar'}
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
          )}

          {activeSiteSubTab === 'marketing' && (
          <div className="space-y-3">
            <h3 className="text-base font-semibold text-gray-800">Desempenho A/B dos CTAs (30 dias)</h3>
            <div className="rounded-lg border border-gray-200 overflow-hidden">
              <table className="w-full text-sm">
                <thead className="bg-gray-100">
                  <tr>
                    <th className="text-left px-3 py-2">Variante</th>
                    <th className="text-right px-3 py-2">Hero CTA 1</th>
                    <th className="text-right px-3 py-2">Hero CTA 2</th>
                    <th className="text-right px-3 py-2">Add Carrinho</th>
                    <th className="text-right px-3 py-2">Checkout</th>
                    <th className="text-right px-3 py-2">Compra</th>
                  </tr>
                </thead>
                <tbody>
                  {themeAnalytics.length === 0 ? (
                    <tr>
                      <td className="px-3 py-3 text-gray-500" colSpan={6}>Sem eventos coletados.</td>
                    </tr>
                  ) : (
                    themeAnalytics.map((item) => (
                      <tr key={item.variantId} className="border-t border-gray-100">
                        <td className="px-3 py-2 font-medium">{item.variantId}</td>
                        <td className="px-3 py-2 text-right">{item.events.hero_cta_primary_click || 0}</td>
                        <td className="px-3 py-2 text-right">{item.events.hero_cta_secondary_click || 0}</td>
                        <td className="px-3 py-2 text-right">{item.events.ticket_add_to_cart || 0}</td>
                        <td className="px-3 py-2 text-right">{item.events.checkout_start || 0}</td>
                        <td className="px-3 py-2 text-right">{item.events.purchase_completed || 0}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
          )}

          <p className="text-xs text-gray-500">Banner promocional: somente imagem. Video de fundo: use os campos de hero video.</p>
        </section>
      )}
    </div>
  );
}

function TicketImageField({
  title,
  value,
  uploading,
  progress,
  accept,
  allowVideoUpload,
  previewMode,
  previewFrameClassName,
  previewImageClassName,
  onRemove,
  removeLabel,
  onChange,
  onUpload,
}: {
  title: string;
  value: string;
  uploading: boolean;
  progress?: number;
  accept?: string;
  allowVideoUpload?: boolean;
  previewMode?: 'cover' | 'contain';
  previewFrameClassName?: string;
  previewImageClassName?: string;
  onRemove?: () => void;
  removeLabel?: string;
  onChange: (value: string) => void;
  onUpload: (file: File | null) => void;
}) {
  const inputClass = 'w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 outline-none';
  const labelClass = 'block text-sm font-medium text-gray-700 mb-1';
  const isVideo =
    allowVideoUpload &&
    (String(value || '').trim().toLowerCase().startsWith('data:video/') ||
      /\.(mp4|webm|ogg|mov)(\?|#|$)/i.test(value || ''));
  const mediaFitClass = previewMode === 'contain' ? 'object-contain' : 'object-cover';
  const frameClassName = previewFrameClassName || 'bg-white';
  const imageExtraClassName = previewImageClassName || '';

  return (
    <div>
      <div className="mb-1 flex items-center justify-between gap-3">
        <label className={`${labelClass} mb-0`}>{title}</label>
        {onRemove ? (
          <button
            type="button"
            onClick={onRemove}
            className="rounded-md border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100"
          >
            {removeLabel || 'Remover'}
          </button>
        ) : null}
      </div>
      <input className={inputClass} value={value} onChange={(e) => onChange(e.target.value)} />
      {allowVideoUpload ? (
        <p className="mt-1 text-xs text-gray-500">
          Pode ser URL de imagem/video ou upload de arquivo (imagem e video).
        </p>
      ) : null}
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <label className="inline-flex cursor-pointer items-center rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">
          Selecionar arquivo
          <input
            type="file"
            accept={accept || 'image/*'}
            className="hidden"
            onChange={(e) => onUpload(e.target.files?.[0] || null)}
          />
        </label>
        {uploading && (
          <span className="text-xs text-cyan-700 font-semibold">
            {typeof progress === 'number' ? `Enviando... ${progress}%` : 'Processando...'}
          </span>
        )}
      </div>
      {uploading && typeof progress === 'number' ? (
        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-cyan-100">
          <div className="h-full rounded-full bg-cyan-500 transition-all" style={{ width: `${Math.max(2, Math.min(100, progress))}%` }} />
        </div>
      ) : null}
      {value &&
        (isVideo ? (
          <div className={`mt-2 flex h-20 w-32 items-center justify-center overflow-hidden rounded border border-gray-200 ${frameClassName}`}>
            <video src={value} className={`h-full w-full ${mediaFitClass}`} muted playsInline />
          </div>
        ) : (
          <div className={`mt-2 flex h-20 w-32 items-center justify-center overflow-hidden rounded border border-gray-200 ${frameClassName}`}>
            <img src={value} alt={title} className={`h-full w-full ${mediaFitClass} ${imageExtraClassName}`.trim()} />
          </div>
        ))}
    </div>
  );
}










