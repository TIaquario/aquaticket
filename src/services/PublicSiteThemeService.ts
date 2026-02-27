import fs from 'fs/promises';
import path from 'path';

export interface PublicSiteThemeSettings {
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

const DEFAULT_THEME: PublicSiteThemeSettings = {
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

const THEME_FILE_PATH = path.join(process.cwd(), 'runtime', 'public-site-theme.json');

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
    return merged;
  }

  private static mergeTheme(input?: Partial<PublicSiteThemeSettings>): PublicSiteThemeSettings {
    const base = PublicSiteThemeService.getDefaultTheme();
    const source = input || {};

    return {
      ...base,
      ...source,
      heroVideoUrl: String(source.heroVideoUrl || base.heroVideoUrl || '').trim(),
      colors: {
        ...base.colors,
        ...(source.colors || {}),
      },
      ticketImages: {
        ...base.ticketImages,
        ...(source.ticketImages || {}),
      },
      promoBanners:
        Array.isArray(source.promoBanners) && source.promoBanners.length > 0
          ? source.promoBanners.filter((v) => typeof v === 'string' && v.trim()).map((v) => v.trim())
          : base.promoBanners,
      featureCards:
        Array.isArray(source.featureCards) && source.featureCards.length > 0
          ? source.featureCards
              .map((card) => ({
                title: String(card?.title || '').trim(),
                description: String(card?.description || '').trim(),
                imageUrl: String(card?.imageUrl || '').trim(),
              }))
              .filter((card) => card.title || card.description || card.imageUrl)
          : base.featureCards,
      visitPlanning:
        Array.isArray(source.visitPlanning) && source.visitPlanning.length > 0
          ? source.visitPlanning
              .map((item) => ({
                title: String(item?.title || '').trim(),
                description: String(item?.description || '').trim(),
              }))
              .filter((item) => item.title || item.description)
          : base.visitPlanning,
      faqItems:
        Array.isArray(source.faqItems) && source.faqItems.length > 0
          ? source.faqItems
              .map((item) => ({
                question: String(item?.question || '').trim(),
                answer: String(item?.answer || '').trim(),
              }))
              .filter((item) => item.question || item.answer)
          : base.faqItems,
      policies: {
        ...base.policies,
        ...(source.policies || {}),
      },
    };
  }
}
