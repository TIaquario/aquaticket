import { useState, useEffect, useMemo, useRef } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import type { Ticket, CartItem } from '../App';
import { useAuth } from '../contexts/AuthContext';
import axios from 'axios';
import { API_BASE_URL } from '../lib/apiBase';
import { BRAND_MEMORY_SIGNATURE } from '../lib/brandNarrative';
import { PublicHeader } from '../components/PublicHeader';
import { PublicDatePicker } from '../components/PublicDatePicker';
import { type PublicSiteTheme } from '../utils/publicTheme';
import { usePublicOperationalStatus } from '../hooks/usePublicOperationalStatus';
import type { CSSProperties } from 'react';

interface HomePageProps {
  cart: CartItem[];
  addToCart: (ticket: Ticket) => boolean;
  removeFromCart: (ticketId: string) => void;
  total: number;
  publicTheme: PublicSiteTheme;
  visitDate: string;
  setVisitDate: (value: string) => void;
}

type HomeSectionId =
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
type SocialKey = 'whatsapp' | 'instagram' | 'facebook' | 'tiktok' | 'youtube' | 'linkedin' | 'x';

const SocialIcon = ({ network, className = 'h-4 w-4' }: { network: SocialKey; className?: string }) => {
  if (network === 'whatsapp') {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true" className={className}>
        <path fill="currentColor" d="M20.52 3.48A11.86 11.86 0 0 0 12.06 0C5.51 0 .18 5.33.18 11.88c0 2.1.55 4.14 1.6 5.95L0 24l6.33-1.67a11.8 11.8 0 0 0 5.73 1.47h.01c6.55 0 11.88-5.33 11.88-11.88 0-3.17-1.23-6.15-3.43-8.44ZM12.07 21.8h-.01a9.77 9.77 0 0 1-4.98-1.36l-.36-.22-3.76.99 1-3.67-.24-.38a9.83 9.83 0 0 1-1.5-5.28c0-5.42 4.41-9.83 9.84-9.83 2.63 0 5.1 1.02 6.95 2.88a9.78 9.78 0 0 1 2.88 6.96c0 5.42-4.42 9.83-9.82 9.83Z" />
      </svg>
    );
  }
  if (network === 'instagram') {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true" className={className}>
        <path fill="currentColor" d="M7.8 2h8.4A5.8 5.8 0 0 1 22 7.8v8.4A5.8 5.8 0 0 1 16.2 22H7.8A5.8 5.8 0 0 1 2 16.2V7.8A5.8 5.8 0 0 1 7.8 2Zm0 1.8A4 4 0 0 0 3.8 7.8v8.4A4 4 0 0 0 7.8 20.2h8.4a4 4 0 0 0 4-4V7.8a4 4 0 0 0-4-4H7.8Zm9.5 1.4a1.3 1.3 0 1 1 0 2.6 1.3 1.3 0 0 1 0-2.6ZM12 7a5 5 0 1 1 0 10 5 5 0 0 1 0-10Zm0 1.8a3.2 3.2 0 1 0 0 6.4 3.2 3.2 0 0 0 0-6.4Z" />
      </svg>
    );
  }
  if (network === 'facebook') {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true" className={className}>
        <path fill="currentColor" d="M13.6 22v-8h2.7l.4-3.1h-3.1V9c0-.9.2-1.5 1.5-1.5h1.7V4.7c-.3 0-1.3-.1-2.5-.1-2.5 0-4.1 1.5-4.1 4.3v2.4H8V14h2.2v8h3.4Z" />
      </svg>
    );
  }
  if (network === 'tiktok') {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true" className={className}>
        <path fill="currentColor" d="M14.7 3h2.4c.2 1.7 1.2 3.1 2.9 3.7v2.4a6.3 6.3 0 0 1-3-.8V14a5.3 5.3 0 1 1-5.3-5.3c.3 0 .6 0 .9.1v2.5a2.8 2.8 0 0 0-.9-.1 2.8 2.8 0 1 0 2.8 2.8V3Z" />
      </svg>
    );
  }
  if (network === 'youtube') {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true" className={className}>
        <path fill="currentColor" d="M22 12c0-2.3-.3-3.9-.8-4.7-.6-1-1.7-1.4-3.7-1.5C15.7 5.7 14 5.6 12 5.6c-2 0-3.7.1-5.5.2-2 .1-3.1.5-3.7 1.5C2.3 8.1 2 9.7 2 12s.3 3.9.8 4.7c.6 1 1.7 1.4 3.7 1.5 1.8.1 3.5.2 5.5.2 2 0 3.7-.1 5.5-.2 2-.1 3.1-.5 3.7-1.5.5-.8.8-2.4.8-4.7Zm-12.2 3.3V8.7L15.8 12l-6 3.3Z" />
      </svg>
    );
  }
  if (network === 'linkedin') {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true" className={className}>
        <path fill="currentColor" d="M6.2 8.5a1.8 1.8 0 1 1 0-3.6 1.8 1.8 0 0 1 0 3.6ZM4.7 9.8h3v9.5h-3V9.8Zm5 0h2.9v1.3h.1c.4-.8 1.4-1.6 2.8-1.6 3 0 3.5 2 3.5 4.5v5.3h-3v-4.7c0-1.1 0-2.5-1.5-2.5s-1.7 1.2-1.7 2.4v4.8h-3V9.8Z" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className}>
      <path fill="currentColor" d="M18.7 3h2.8l-6.1 7 7.1 11h-5.6l-4.4-6.8L6.5 21H3.7l6.5-7.4L3.4 3H9l4 6.2L18.7 3Z" />
    </svg>
  );
};

const getTodayLocalDate = () => {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
};

const formatIsoDateToBr = (value: string) => {
  if (!value) return 'não informada';
  const [year, month, day] = value.split('-');
  if (year && month && day) return `${day}/${month}/${year}`;
  return value;
};

export function HomePage({ cart, addToCart, removeFromCart, total, publicTheme, visitDate, setVisitDate }: HomePageProps) {
  const navigate = useNavigate();
  const { isAuthenticated, customer, logout } = useAuth();
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [selectedCategory, setSelectedCategory] = useState('TODAS');
  const [loading, setLoading] = useState(true);
  const [imageErrors, setImageErrors] = useState<Record<string, boolean>>({});
  const [bannerIndex, setBannerIndex] = useState(0);
  const [selectedTicket, setSelectedTicket] = useState<Ticket | null>(null);
  const [isTicketModalOpen, setIsTicketModalOpen] = useState(false);
  const [bannerDurationByIndex, setBannerDurationByIndex] = useState<Record<number, number>>({});
  const [heroVideoIndex, setHeroVideoIndex] = useState(0);
  const [heroVideoDurationMs, setHeroVideoDurationMs] = useState(9000);
  const [uiNotice, setUiNotice] = useState<string>('');
  const [isGroupWhatsappModalOpen, setIsGroupWhatsappModalOpen] = useState(false);
  const [groupVisitDate, setGroupVisitDate] = useState<string>('');
  const [isMobileLayout, setIsMobileLayout] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.matchMedia('(max-width: 768px)').matches;
  });
  const ticketSectionRef = useRef<HTMLElement | null>(null);
  const cartAsideRef = useRef<HTMLElement | null>(null);
  const cartPanelRef = useRef<HTMLDivElement | null>(null);
  const bannerVideoRefs = useRef<Array<HTMLVideoElement | null>>([]);
  const { operationalStatus, loadingOperationalStatus } = usePublicOperationalStatus(visitDate);
  const API_KEY = import.meta.env.VITE_API_KEY;
  const customerFirstName = String(customer?.name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean)[0] || 'Conta';

  const trackThemeEvent = (eventType: string) => {
    void fetch(`${API_BASE_URL}/api/public/theme-analytics`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(API_KEY ? { 'x-api-key': API_KEY } : {}),
      },
      body: JSON.stringify({
        eventType,
        variantId: publicTheme.activeExperimentVariantId || 'control',
      }),
    }).catch(() => undefined);
  };

  const promoBanners = useMemo(() => {
    const preferred = isMobileLayout
      ? (publicTheme.promoBannersMobile || []).filter((src) => String(src || '').trim())
      : (publicTheme.promoBanners || []).filter((src) => String(src || '').trim());
    const fallback = (publicTheme.promoBanners || []).filter((src) => String(src || '').trim());
    const sourceList = preferred.length > 0 ? preferred : fallback;
    return sourceList.map((src, index) => ({ src, alt: `Banner promocional ${index + 1}` }));
  }, [publicTheme.promoBanners, publicTheme.promoBannersMobile, isMobileLayout]);
  const isVideoBanner = (src: string) => {
    const normalized = String(src || '').trim().toLowerCase();
    if (normalized.startsWith('data:video/')) return true;
    return /\.(mp4|webm|ogg|mov)(\?|#|$)/i.test(normalized);
  };
  const isHeroVideoSource = (src: string) => {
    const normalized = String(src || '').trim().toLowerCase();
    if (!normalized) return false;
    if (normalized.startsWith('blob:')) return false;
    if (normalized.startsWith('data:image/')) return false;
    if (normalized.startsWith('data:video/')) return true;
    if (/^https?:\/\//.test(normalized)) return /\.(mp4|webm|ogg|mov|m4v)(\?|#|$)/i.test(normalized);
    if (normalized.startsWith('/videos/')) return true;
    return /\.(mp4|webm|ogg|mov|m4v)(\?|#|$)/i.test(normalized);
  };
  const heroVideoPreviewOverride = useMemo(() => {
    if (typeof window === 'undefined') return '';
    try {
      const params = new URLSearchParams(window.location.search);
      return String(params.get('heroVideoTest') || '').trim();
    } catch {
      return '';
    }
  }, []);
  const heroVideoPlaylist = useMemo(() => {
    const fromPlaylist = Array.isArray(publicTheme.heroVideoUrls)
      ? publicTheme.heroVideoUrls.filter((src) => isHeroVideoSource(String(src || '').trim()))
      : [];
    const explicit = String(publicTheme.heroVideoUrl || '').trim();
    const firstVideoBanner = promoBanners.find((banner) => isVideoBanner(banner.src))?.src || '';
    const preview = isHeroVideoSource(heroVideoPreviewOverride) ? heroVideoPreviewOverride : '';
    const merged = [preview, ...fromPlaylist, explicit, firstVideoBanner]
      .map((src) => String(src || '').trim())
      .filter(Boolean);
    return Array.from(new Set(merged));
  }, [publicTheme.heroVideoUrls, publicTheme.heroVideoUrl, promoBanners, heroVideoPreviewOverride]);
  const heroBackgroundVideo = heroVideoPlaylist[heroVideoIndex] || '';
  const heroVideoOpacityClass = 'opacity-90';
  const heroVideoBlurPx = 0;
  const heroVideoScale = 1;
  const heroVideoFitClass = publicTheme.heroVideoFit === 'contain' ? 'object-contain' : 'object-cover';
  const heroBadgeLabel = String(publicTheme.heroBadgeLabel || 'Agendamento de grupos').trim();
  const heroInfoLines = (
    Array.isArray(publicTheme.heroInfoLines) && publicTheme.heroInfoLines.length > 0
      ? publicTheme.heroInfoLines
      : [
          'Rua Guarani, 859 - Itaguá, Ubatuba/SP',
          'Atendimento: 09h às 22h',
          '+55 (12) 3834-1382',
          'contato@aquariodeubatuba.com.br',
        ]
  )
    .map((v) => String(v || '').trim())
    .filter(Boolean)
    .slice(0, 4);
  const heroSupportLabel = 'Agendamento de grupos no WhatsApp';
  const socialItems = useMemo(() => {
    if (publicTheme.socialEnabled === false) return [];
    const links = publicTheme.socialLinks || {};
    const entries: Array<{ key: SocialKey; label: string; url: string }> = [
      { key: 'whatsapp', label: 'WhatsApp', url: links.whatsapp },
      { key: 'instagram', label: 'Instagram', url: links.instagram },
      { key: 'facebook', label: 'Facebook', url: links.facebook },
      { key: 'tiktok', label: 'TikTok', url: links.tiktok },
      { key: 'youtube', label: 'YouTube', url: links.youtube },
      { key: 'linkedin', label: 'LinkedIn', url: links.linkedin },
      { key: 'x', label: 'X', url: links.x },
    ];
    return entries.filter((item) => String(item.url || '').trim());
  }, [publicTheme.socialEnabled, publicTheme.socialLinks]);
  const shortcutItems = useMemo(
    () =>
      (publicTheme.shortcutLinks || [])
        .filter((item) => item && item.enabled !== false && String(item.label || '').trim() && String(item.url || '').trim())
        .slice(0, 8),
    [publicTheme.shortcutLinks]
  );
  const footerContact = useMemo(() => {
    const normalized = heroInfoLines.map((line) => String(line || '').trim()).filter(Boolean);
    const phone =
      normalized.find((line) => /\+?\d[\d\s().-]{7,}/.test(line)) || '+55 (12) 3834-1382';
    const email =
      normalized.find((line) => /@/.test(line)) || 'contato@aquariodeubatuba.com.br';
    const hours =
      normalized.find((line) => /(atendimento|hor[aá]rio|funcionamento)/i.test(line)) || 'Atendimento: 09h às 22h';
    return { phone, email, hours };
  }, [heroInfoLines]);
  const isFooterLuxury = publicTheme.footerSocialVariant === 'luxury';
  const featureCards = useMemo(
    () => (publicTheme.featureCards || []).filter((card) => card.title || card.description || card.imageUrl),
    [publicTheme.featureCards]
  );
  const visitPlanning = useMemo(
    () => (publicTheme.visitPlanning || []).filter((item) => item.title || item.description),
    [publicTheme.visitPlanning]
  );
  const faqItems = useMemo(
    () => (publicTheme.faqItems || []).filter((item) => item.question || item.answer),
    [publicTheme.faqItems]
  );
  const familyPackages = [
    '2 adultos + 1 crianca ou idoso = R$ 150,00',
    '2 adultos + 2 criancas ou idosos = R$ 180,00',
    '2 adultos + 3 criancas ou idosos = R$ 200,00',
    '2 adultos + 4 criancas ou idosos = R$ 220,00',
  ];
  const meiaEntryGroups = [
    'Crianças (4 a 17 anos)',
    'Idosos (acima de 60 anos)',
    'Estudantes',
    'Jovens de baixa renda (ID Jovem)',
    'Professores',
    'PCD e acompanhante quando aplicável',
    'Aniversariantes do dia',
  ];
  const gratuities = [
    'Crianças até 3 anos (RG ou certidão)',
    'Guias turísticos com certificação válida',
  ];
  const visitRules = [
    'Menores de 10 anos apenas com adulto pagante',
    'Não é permitido fumar ou usar flash',
    'Não bater nos vidros dos tanques',
    'Não entrar com animais (exceto cão-guia autorizado)',
    'Não entrar consumindo alimentos ou bebidas',
  ];
  const ticketComparatorCards = useMemo(() => {
    const pickByKeywords = (keywords: string[]) => {
      const lowerKeywords = keywords.map((item) => item.toLowerCase());
      const matches = tickets.filter((ticket) => {
        const source = `${ticket.name} ${ticket.category || ''}`.toLowerCase();
        return lowerKeywords.some((keyword) => source.includes(keyword));
      });
      if (matches.length === 0) return null;
      return matches.sort((a, b) => a.price - b.price)[0];
    };
    const items = [
      {
        profile: String(publicTheme.ticketComparator?.[0]?.profile || 'Família').trim(),
        benefit: String(
          publicTheme.ticketComparator?.[0]?.benefit || 'Melhor custo para passeio em grupo e crianças'
        ).trim(),
        ticket: pickByKeywords(['familia', 'pacote']),
      },
      {
        profile: String(publicTheme.ticketComparator?.[1]?.profile || 'Casal').trim(),
        benefit: String(
          publicTheme.ticketComparator?.[1]?.benefit || 'Experiência completa com compra rápida e flexível'
        ).trim(),
        ticket: pickByKeywords(['inteira', 'adulto']),
      },
      {
        profile: String(publicTheme.ticketComparator?.[2]?.profile || 'Estudante / Meia').trim(),
        benefit: String(
          publicTheme.ticketComparator?.[2]?.benefit || 'Acesso oficial com benefício e validação no local'
        ).trim(),
        ticket: pickByKeywords(['meia', 'estudante', 'jovem', 'idoso', 'pcd']),
      },
    ];
    return items.filter((item) => Boolean(item.ticket));
  }, [tickets, publicTheme.ticketComparator]);
  const premiumHighlights = useMemo(() => {
    const onlineTickets = tickets.length;
    const categoriesCount = Math.max(
      1,
      new Set(
        tickets.map((ticket) => (ticket.category || 'Sem categoria').trim() || 'Sem categoria')
      ).size
    );
    const yearsOpen = 28;
    const fallback = [
      {
        label: 'Experiências disponíveis',
        value: `${onlineTickets}+`,
        detail: 'Ingressos e ofertas oficiais online',
      },
      {
        label: 'Categorias de visita',
        value: `${categoriesCount}`,
        detail: 'Opções para família, meia e grupos',
      },
      {
        label: 'Avaliação média',
        value: '4.8/5',
        detail: 'Baseado em feedback de visitantes',
      },
      {
        label: 'Tradição local',
        value: `${yearsOpen} anos`,
        detail: 'Referência em turismo no litoral',
      },
    ];
    const configured = Array.isArray(publicTheme.premiumHighlights) ? publicTheme.premiumHighlights : [];
    if (configured.length === 0) return fallback;
    return configured
      .map((item) => ({
        label: String(item?.label || '').trim(),
        value: String(item?.value || '').trim(),
        detail: String(item?.detail || '').trim(),
      }))
      .filter((item) => item.label || item.value || item.detail)
      .slice(0, 4);
  }, [tickets, publicTheme.premiumHighlights]);
  const purchaseJourney = useMemo(() => {
    const fallback = [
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
    ];
    const configured = Array.isArray(publicTheme.purchaseJourney) ? publicTheme.purchaseJourney : [];
    if (configured.length === 0) return fallback;
    return configured
      .map((item, index) => ({
        step: String(item?.step || `${index + 1}`.padStart(2, '0')).trim(),
        title: String(item?.title || '').trim(),
        description: String(item?.description || '').trim(),
      }))
      .slice(0, 3);
  }, [publicTheme.purchaseJourney]);
  const visitorReviews = useMemo(() => {
    const fallback = [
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
    ];
    const configured = Array.isArray(publicTheme.visitorReviews) ? publicTheme.visitorReviews : [];
    if (configured.length === 0) return fallback;
    return configured
      .map((item) => ({
        name: String(item?.name || '').trim(),
        text: String(item?.text || '').trim(),
        rating: String(item?.rating || '').trim(),
      }))
      .filter((item) => item.name || item.text || item.rating)
      .slice(0, 3);
  }, [publicTheme.visitorReviews]);
  const homeSectionMap = useMemo(() => {
    const sections = Array.isArray(publicTheme.homeSections) ? publicTheme.homeSections : [];
    return new Map(sections.map((section) => [section.id, section]));
  }, [publicTheme.homeSections]);
  const isHomeSectionEnabled = (id: HomeSectionId) => {
    const section = homeSectionMap.get(id);
    if (!section || section.enabled === false) return false;
    if (isMobileLayout) return section.showOnMobile !== false;
    return section.showOnDesktop !== false;
  };
  const getHomeSectionStyle = (id: HomeSectionId): CSSProperties => ({
    order: isMobileLayout
      ? homeSectionMap.get(id)?.mobileOrder ?? homeSectionMap.get(id)?.order ?? 999
      : homeSectionMap.get(id)?.order ?? 999,
  });

  useEffect(() => {
    loadTickets();
  }, [visitDate]);

  useEffect(() => {
    if (promoBanners.length <= 1) return;
    const currentBanner = promoBanners[bannerIndex];
    const slideDurationMs =
      currentBanner && isVideoBanner(currentBanner.src)
        ? Math.max(4500, Math.min(16000, bannerDurationByIndex[bannerIndex] || 8000))
        : 4500;
    const timer = window.setTimeout(() => {
      setBannerIndex((prev) => (prev + 1) % promoBanners.length);
    }, slideDurationMs);
    return () => window.clearTimeout(timer);
  }, [promoBanners, bannerIndex, bannerDurationByIndex]);

  useEffect(() => {
    if (heroVideoPlaylist.length <= 1) return;
    const timer = window.setTimeout(() => {
      setHeroVideoIndex((prev) => (prev + 1) % heroVideoPlaylist.length);
    }, Math.max(5000, Math.min(20000, heroVideoDurationMs)));
    return () => window.clearTimeout(timer);
  }, [heroVideoPlaylist, heroVideoIndex, heroVideoDurationMs]);

  useEffect(() => {
    if (heroVideoIndex >= heroVideoPlaylist.length) {
      setHeroVideoIndex(0);
    }
  }, [heroVideoPlaylist, heroVideoIndex]);

  useEffect(() => {
    bannerVideoRefs.current.forEach((video, index) => {
      if (!video) return;
      if (index === bannerIndex) {
        video.currentTime = 0;
        video.play().catch(() => undefined);
      } else {
        video.pause();
      }
    });
  }, [bannerIndex]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const media = window.matchMedia('(max-width: 768px)');
    const onChange = (event: MediaQueryListEvent) => setIsMobileLayout(event.matches);
    setIsMobileLayout(media.matches);
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setIsTicketModalOpen(false);
      setIsGroupWhatsappModalOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    if (!isTicketModalOpen && !isGroupWhatsappModalOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [isTicketModalOpen, isGroupWhatsappModalOpen]);

  useEffect(() => {
    if (!uiNotice) return;
    const timer = window.setTimeout(() => setUiNotice(''), 3500);
    return () => window.clearTimeout(timer);
  }, [uiNotice]);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const clearFloating = () => {
      if (!cartPanelRef.current || !cartAsideRef.current) return;
      cartPanelRef.current.style.position = '';
      cartPanelRef.current.style.top = '';
      cartPanelRef.current.style.left = '';
      cartPanelRef.current.style.width = '';
      cartPanelRef.current.style.zIndex = '';
      cartAsideRef.current.style.minHeight = '';
    };

    const updateFloatingCart = () => {
      const section = ticketSectionRef.current;
      const aside = cartAsideRef.current;
      const panel = cartPanelRef.current;
      if (!section || !aside || !panel) return;

      // Only desktop: emulate sticky behavior reliably across browsers.
      if (window.innerWidth < 1024) {
        clearFloating();
        return;
      }

      const scrollY = window.scrollY;
      const sectionRect = section.getBoundingClientRect();
      const asideRect = aside.getBoundingClientRect();
      const sectionTop = scrollY + sectionRect.top;
      const sectionBottom = sectionTop + section.offsetHeight;
      const panelHeight = panel.offsetHeight;
      const stickTop = 112;

      const shouldStick = scrollY + stickTop > sectionTop;
      if (!shouldStick) {
        clearFloating();
        return;
      }

      const maxTop = sectionBottom - panelHeight - scrollY;
      const top = Math.min(stickTop, maxTop);
      if (top < -panelHeight) {
        clearFloating();
        return;
      }

      aside.style.minHeight = `${panelHeight}px`;
      panel.style.position = 'fixed';
      panel.style.top = `${top}px`;
      panel.style.left = `${asideRect.left}px`;
      panel.style.width = `${asideRect.width}px`;
      panel.style.zIndex = '30';
    };

    updateFloatingCart();
    window.addEventListener('scroll', updateFloatingCart, { passive: true });
    window.addEventListener('resize', updateFloatingCart);
    return () => {
      window.removeEventListener('scroll', updateFloatingCart);
      window.removeEventListener('resize', updateFloatingCart);
      clearFloating();
    };
  }, [cart.length, tickets.length]);


  const categories = useMemo(() => {
    const unique = new Set<string>();
    tickets.forEach((ticket) => {
      const category = (ticket.category || 'Sem categoria').trim() || 'Sem categoria';
      unique.add(category);
    });
    return ['TODAS', ...Array.from(unique).sort((a, b) => a.localeCompare(b, 'pt-BR'))];
  }, [tickets]);

  const filteredTickets = useMemo(
    () =>
      tickets.filter((ticket) => {
        if (selectedCategory === 'TODAS') return true;
        const category = (ticket.category || 'Sem categoria').trim() || 'Sem categoria';
        return category === selectedCategory;
      }),
    [tickets, selectedCategory]
  );
  const todayIso = useMemo(() => getTodayLocalDate(), []);
  const visitDateLabel = useMemo(() => {
    if (!visitDate) return 'Selecione a data da visita';
    const [year, month, day] = visitDate.split('-').map((v) => Number(v));
    if (!year || !month || !day) return 'Selecione a data da visita';
    return new Intl.DateTimeFormat('pt-BR', {
      weekday: 'long',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    }).format(new Date(year, month - 1, day, 12, 0, 0));
  }, [visitDate]);
  const cartItemsCount = useMemo(() => cart.reduce((sum, item) => sum + item.quantity, 0), [cart]);
  const currentHour = useMemo(() => new Date().getHours(), []);
  const suggestedVisitPeriod = useMemo(() => {
    if (currentHour < 12) return 'Manhã';
    if (currentHour < 18) return 'Tarde';
    return 'Noite';
  }, [currentHour]);
  const lowStockTicketCount = useMemo(
    () => filteredTickets.filter((ticket) => typeof ticket.stock === 'number' && ticket.stock > 0 && ticket.stock <= 30).length,
    [filteredTickets]
  );
  const checkoutCtaLabel = useMemo(() => {
    if (!operationalStatus.isOpen) return 'Vendas online pausadas';
    if (cartItemsCount === 0) return 'Adicionar ingressos para continuar';
    if (lowStockTicketCount > 0) return `Finalizar compra (${lowStockTicketCount} lote(s) acabando)`;
    return 'Finalizar compra com segurança';
  }, [operationalStatus.isOpen, cartItemsCount, lowStockTicketCount]);
  const purchaseProgress = useMemo(() => {
    const hasDate = Boolean(visitDate);
    const hasCart = cartItemsCount > 0;
    const percent = hasDate ? (hasCart ? 100 : 66) : 33;
    return {
      hasDate,
      hasCart,
      percent,
    };
  }, [visitDate, cartItemsCount]);
  const showPurchaseProgress = publicTheme.showPurchaseProgress !== false;
  const openGroupWhatsappModal = () => {
    setGroupVisitDate(visitDate || todayIso);
    setIsGroupWhatsappModalOpen(true);
  };

  const submitGroupWhatsappScheduling = () => {
    const dateValue = groupVisitDate || visitDate || todayIso;
    const dateBr = formatIsoDateToBr(dateValue);
    const text = encodeURIComponent(
      `Olá! Quero agendar um grupo para visita no Aquário de Ubatuba.\nData desejada: ${dateBr}\nPode me enviar disponibilidade, valores e orientações para grupos?`
    );
    trackThemeEvent('hero_whatsapp_group_schedule');
    window.open(`https://wa.me/551238341382?text=${text}`, '_blank', 'noopener,noreferrer');
    setIsGroupWhatsappModalOpen(false);
  };


  const loadTickets = async () => {
    setLoading(true);
    try {
      const API_KEY = import.meta.env.VITE_API_KEY;

      const response = await axios.get(`${API_BASE_URL}/api/public/tickets`, {
        params: {
          date: visitDate,
          compact: 1,
        },
        headers: {
          ...(API_KEY ? { 'x-api-key': API_KEY } : {}),
        },
      });
      const list = Array.isArray(response.data) ? response.data : [];
      setTickets(list);

      const ids = list.map((ticket: Ticket) => String(ticket.id || '').trim()).filter(Boolean);
      if (ids.length > 0) {
        const cacheKey = `public-ticket-images:${ids.join(',')}`;
        const applyImageMap = (imageMap: Record<string, { imageUrl: string | null; imageFit: 'CONTAIN' | 'COVER' | null }>) => {
          setTickets((prev) =>
            prev.map((ticket) => {
              const match = imageMap[ticket.id];
              if (!match) return ticket;
              return {
                ...ticket,
                imageUrl: match.imageUrl ?? ticket.imageUrl ?? null,
                imageFit: (match.imageFit as 'CONTAIN' | 'COVER' | null) ?? ticket.imageFit ?? null,
              };
            })
          );
        };

        try {
          const cachedRaw = sessionStorage.getItem(cacheKey);
          if (cachedRaw) {
            const cachedParsed = JSON.parse(cachedRaw) as {
              images?: Record<string, { imageUrl: string | null; imageFit: 'CONTAIN' | 'COVER' | null }>;
            };
            if (cachedParsed?.images && typeof cachedParsed.images === 'object') {
              applyImageMap(cachedParsed.images);
            }
          }
        } catch {
          // noop
        }

        const loadImageBatch = async (batchIds: string[]) => {
          if (batchIds.length === 0) return {} as Record<string, { imageUrl: string | null; imageFit: 'CONTAIN' | 'COVER' | null }>;
          const imageRes = await axios.get(`${API_BASE_URL}/api/public/tickets/images`, {
            params: { ids: batchIds.join(',') },
            headers: {
              ...(API_KEY ? { 'x-api-key': API_KEY } : {}),
            },
          });
          const imageMap = (imageRes?.data?.images || {}) as Record<
            string,
            { imageUrl: string | null; imageFit: 'CONTAIN' | 'COVER' | null }
          >;
          return imageMap;
        };

        const firstBatch = ids.slice(0, 6);
        const remainingBatch = ids.slice(6);

        void loadImageBatch(firstBatch)
          .then((firstImageMap) => {
            applyImageMap(firstImageMap);
            if (remainingBatch.length === 0) {
              try {
                sessionStorage.setItem(cacheKey, JSON.stringify({ images: firstImageMap }));
              } catch {
                // noop
              }
              return;
            }
            window.setTimeout(() => {
              void loadImageBatch(remainingBatch)
                .then((remainingImageMap) => {
                  const merged = { ...firstImageMap, ...remainingImageMap };
                  applyImageMap(merged);
                  try {
                    sessionStorage.setItem(cacheKey, JSON.stringify({ images: merged }));
                  } catch {
                    // noop
                  }
                })
                .catch(() => undefined);
            }, 350);
          })
          .catch(() => undefined);
      }
    } catch (error) {
      console.error('Erro ao carregar ingressos:', error);
    } finally {
      setLoading(false);
    }
  };

  const openTicketModal = (ticket: Ticket) => {
    setSelectedTicket(ticket);
    setIsTicketModalOpen(true);
  };

  const closeTicketModal = () => {
    setIsTicketModalOpen(false);
  };

  const quantityInCart = (ticketId: string) => cart.find((item) => item.id === ticketId)?.quantity || 0;

  const handleCheckout = () => {
    if (loadingOperationalStatus) {
      setUiNotice('Validando disponibilidade para a data selecionada...');
      return;
    }
    if (!operationalStatus.isOpen) {
      setUiNotice(operationalStatus.message || 'Vendas online indisponiveis no momento.');
      return;
    }
    if (cart.length === 0) {
      setUiNotice('Adicione ingressos ao carrinho primeiro.');
      return;
    }
    trackThemeEvent('checkout_start');
    navigate('/checkout');
  };

  const handleAddToCart = (ticket: Ticket): boolean => {
    const added = addToCart(ticket);
    if (!added) {
      const maxPerOrder = typeof ticket.maxPerOrder === 'number' && ticket.maxPerOrder > 0 ? ticket.maxPerOrder : null;
      setUiNotice(
        `Limite por pedido atingido para "${ticket.name}" (${maxPerOrder ? `maximo: ${maxPerOrder}` : 'sem limite configurado'}).`
      );
    }
    if (added) {
      trackThemeEvent('ticket_add_to_cart');
    }
    return added;
  };

  return (
    <div className="min-h-screen public-shell text-slate-800">
      {uiNotice && (
        <div className="pointer-events-none fixed inset-0 z-[80] flex items-center justify-center p-4">
          <div className="pointer-events-auto w-full max-w-md rounded-2xl border border-amber-300/70 bg-amber-50/95 px-4 py-3 text-sm font-semibold text-amber-800 shadow-2xl shadow-amber-900/15">
            {uiNotice}
          </div>
        </div>
      )}
      <PublicHeader
        title={publicTheme.brandName || 'Aquário de Ubatuba'}
        subtitle="Bilheteria online oficial"
        operationalNotice={operationalStatus}
        rightContent={
          <>
            {isAuthenticated ? (
              <>
                <Link
                  to="/minha-conta"
                  className="public-top-link rounded-lg border border-cyan-300/50 bg-white/80 px-2 py-1 text-[11px] font-bold text-cyan-900 sm:px-0 sm:py-0 sm:text-sm sm:font-semibold sm:border-0 sm:bg-transparent"
                  title={customer?.name || 'Minha conta'}
                >
                  <span className="sm:hidden">Conta</span>
                  <span className="hidden sm:inline">{customerFirstName}</span>
                </Link>
                <button onClick={logout} className="public-top-link public-top-link--muted text-[11px] sm:text-sm">
                  Sair
                </button>
              </>
            ) : (
              <Link to="/login" className="public-cta-button">
                Entrar
              </Link>
            )}

            {cart.length > 0 && (
              <div className="rounded-lg border border-cyan-300/45 bg-cyan-50/90 px-2 py-1 text-right shadow-md shadow-cyan-900/20 sm:px-3 sm:py-1.5">
                <div className="text-sm font-extrabold leading-tight text-cyan-700 sm:text-base">R$ {total.toFixed(2)}</div>
                <div className="text-[10px] text-cyan-900/70 sm:text-[11px]">{cart.length} item(s)</div>
              </div>
            )}
          </>
        }
      />

      {isHomeSectionEnabled('mobile_stepper') && showPurchaseProgress && (
        <div className="fixed inset-x-0 top-[64px] z-[36] px-3 md:hidden">
          <div className="rounded-xl border border-cyan-300/55 bg-white/95 px-3 py-2 shadow-lg shadow-cyan-900/20 backdrop-blur">
            <div className="mb-1.5 flex items-center justify-between text-[11px] font-bold text-cyan-900">
              <span>Compra guiada</span>
              <span>{purchaseProgress.percent}%</span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-cyan-100">
              <div
                className="progress-glow h-full rounded-full bg-gradient-to-r from-cyan-500 via-sky-500 to-emerald-500 transition-all duration-500"
                style={{ width: `${purchaseProgress.percent}%` }}
              />
            </div>
            <div className="mt-1.5 flex items-center justify-between text-[10px] font-semibold text-cyan-900/80">
              <span>Data</span>
              <span>Ingressos</span>
              <span>Checkout</span>
            </div>
          </div>
        </div>
      )}

      <section className="public-hero relative overflow-visible border-b border-cyan-300/20 bg-gradient-to-r from-cyan-50/20 via-sky-50/15 to-blue-50/20 py-10 sm:py-16">
        {heroBackgroundVideo && (
          <video
            key={heroBackgroundVideo}
            className={`pointer-events-none absolute inset-0 h-full w-full ${heroVideoFitClass} ${heroVideoOpacityClass}`}
            autoPlay
            loop={heroVideoPlaylist.length <= 1}
            muted
            playsInline
            onLoadedMetadata={(event) => {
              const seconds = Number(event.currentTarget.duration);
              if (Number.isFinite(seconds) && seconds > 0) {
                setHeroVideoDurationMs(Math.round(seconds * 1000));
              }
            }}
            onError={() => {
              if (heroVideoPlaylist.length > 1) {
                setHeroVideoIndex((prev) => (prev + 1) % heroVideoPlaylist.length);
              }
            }}
            style={{
              filter: heroVideoBlurPx > 0 ? `blur(${heroVideoBlurPx}px)` : 'none',
              transform: `scale(${publicTheme.heroVideoFit === 'contain' ? 1 : heroVideoScale})`,
              objectPosition: 'top center',
            }}
          >
            <source src={heroBackgroundVideo} />
          </video>
        )}
        <div className="public-hero-readability-layer pointer-events-none absolute inset-0" />
        <div className="pointer-events-none absolute -left-24 -top-20 h-64 w-64 rounded-full bg-cyan-300/10 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 -right-20 h-72 w-72 rounded-full bg-sky-300/10 blur-3xl" />

        <div className="container relative mx-auto px-4">
          <div className="mx-auto max-w-5xl">
            <div className="p-1 sm:p-2 md:p-3">
              <p className="public-hero-badge mb-4 inline-flex items-center rounded-full border border-cyan-200/45 px-4 py-1 text-xs font-extrabold uppercase tracking-[0.18em] text-cyan-100">
                {heroBadgeLabel}
              </p>
              <h2 className="public-hero-title max-w-3xl text-3xl font-black leading-[0.95] text-white sm:text-4xl md:text-6xl">
                {publicTheme.heroTitle}
              </h2>
              <p className="public-hero-subtitle mt-4 max-w-2xl text-base font-medium leading-relaxed text-cyan-50/95 sm:mt-5 sm:text-lg">
                {publicTheme.heroSubtitle}
              </p>
              <p className="mt-4 max-w-2xl text-sm font-semibold leading-relaxed text-cyan-100/90 sm:text-base">
                {BRAND_MEMORY_SIGNATURE}
              </p>

              <p className="mt-4 text-sm font-semibold text-cyan-100/90 sm:text-base">{heroInfoLines[0]}</p>

              <div className="mt-6 flex flex-wrap items-center gap-2 sm:gap-3">
                <span className="inline-flex w-full items-center justify-center rounded-xl border border-cyan-200/50 bg-slate-900/40 px-4 py-3 text-sm font-bold text-cyan-50 sm:w-auto">
                  {footerContact.hours}
                </span>
                <span className="inline-flex w-full items-center justify-center rounded-xl border border-cyan-200/40 bg-slate-900/35 px-4 py-3 text-sm font-bold text-cyan-100 sm:w-auto">
                  Melhor período hoje: {suggestedVisitPeriod}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    trackThemeEvent('hero_cta_primary_click');
                    ticketSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  }}
                  className="public-action w-full rounded-xl bg-cyan-400 px-4 py-3 text-sm font-black text-slate-950 transition hover:-translate-y-0.5 hover:bg-cyan-300 sm:w-auto sm:px-6"
                >
                  {publicTheme.heroPrimaryCtaLabel || 'Ver ingressos'}
                </button>
                {publicTheme.heroShowWhatsappButton !== false && (
                  <button
                    type="button"
                    onClick={openGroupWhatsappModal}
                    className="public-action flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-3 text-sm font-black text-white transition hover:-translate-y-0.5 hover:bg-emerald-400 sm:w-auto sm:px-6"
                  >
                    <svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4 fill-current">
                      <path d="M20.52 3.48A11.86 11.86 0 0 0 12.06 0C5.51 0 .18 5.33.18 11.88c0 2.1.55 4.14 1.6 5.95L0 24l6.33-1.67a11.8 11.8 0 0 0 5.73 1.47h.01c6.55 0 11.88-5.33 11.88-11.88 0-3.17-1.23-6.15-3.43-8.44ZM12.07 21.8h-.01a9.77 9.77 0 0 1-4.98-1.36l-.36-.22-3.76.99 1-3.67-.24-.38a9.83 9.83 0 0 1-1.5-5.28c0-5.42 4.41-9.83 9.84-9.83 2.63 0 5.1 1.02 6.95 2.88a9.78 9.78 0 0 1 2.88 6.96c0 5.42-4.42 9.83-9.82 9.83Zm5.39-7.37c-.3-.15-1.79-.88-2.06-.98-.28-.1-.48-.15-.69.15-.2.3-.79.98-.97 1.18-.18.2-.36.22-.66.07-.3-.15-1.27-.47-2.42-1.5a9 9 0 0 1-1.67-2.06c-.18-.3-.02-.46.13-.61.13-.13.3-.35.45-.52.15-.18.2-.3.3-.5.1-.2.05-.38-.03-.53-.08-.15-.69-1.66-.95-2.27-.25-.6-.5-.52-.69-.53h-.59c-.2 0-.53.08-.8.38-.28.3-1.05 1.03-1.05 2.5s1.07 2.9 1.22 3.1c.15.2 2.1 3.2 5.09 4.48.71.31 1.27.5 1.71.64.72.23 1.37.2 1.88.12.57-.09 1.79-.73 2.04-1.43.25-.7.25-1.3.18-1.43-.07-.13-.27-.2-.57-.35Z" />
                    </svg>
                    {heroSupportLabel}
                  </button>
                )}
              </div>
            </div>

          </div>
        </div>
      </section>

      <div className="flex flex-col">
      {isHomeSectionEnabled('premium_highlights') && (
      <section className="container mx-auto px-4 pt-6" style={getHomeSectionStyle('premium_highlights')}>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {premiumHighlights.map((item) => (
            <article
              key={item.label}
              className="relative overflow-hidden rounded-[1.8rem] border border-cyan-300/35 bg-[linear-gradient(180deg,_rgba(255,255,255,0.94),_rgba(236,254,255,0.88))] px-5 py-5 shadow-[0_20px_60px_rgba(103,232,249,0.18)]"
            >
              <div className="pointer-events-none absolute right-0 top-0 h-24 w-24 rounded-full bg-cyan-300/20 blur-2xl" />
              <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-cyan-700">{item.label}</p>
              <p className="mt-3 text-3xl font-black leading-none text-cyan-950">{item.value}</p>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">{item.detail}</p>
            </article>
          ))}
        </div>
      </section>
      )}

      {isHomeSectionEnabled('purchase_journey') && (
      <section className="container mx-auto px-4 pt-8" style={getHomeSectionStyle('purchase_journey')}>
        <div className="overflow-hidden rounded-[2.2rem] border border-cyan-300/35 bg-[linear-gradient(135deg,_rgba(255,255,255,0.95),_rgba(240,249,255,0.92)_42%,_rgba(236,254,255,0.88))] p-5 shadow-[0_26px_80px_rgba(103,232,249,0.14)] sm:p-6">
          <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.14em] text-cyan-700">Compra guiada premium</p>
              <h3 className="mt-1 text-2xl font-black tracking-tight text-cyan-950">Seu passeio começa aqui, mas a lembrança vai muito além.</h3>
            </div>
            <button
              type="button"
              onClick={() => ticketSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
              className="rounded-2xl bg-gradient-to-r from-cyan-500 to-emerald-400 px-5 py-3 text-sm font-black text-slate-950 transition hover:brightness-105"
            >
              Começar agora
            </button>
          </div>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            {purchaseJourney.map((item) => (
              <article
                key={item.step}
                className="relative overflow-hidden rounded-[1.8rem] border border-cyan-200/65 bg-white/75 p-5 shadow-lg shadow-cyan-100/40"
              >
                <div className="pointer-events-none absolute -right-6 top-3 h-16 w-16 rounded-full bg-cyan-300/20 blur-2xl" />
                <span className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-cyan-400 text-sm font-black text-slate-950">
                  {item.step}
                </span>
                <h4 className="mt-4 text-lg font-black text-cyan-950">{item.title}</h4>
                <p className="mt-2 text-sm leading-relaxed text-slate-700">{item.description}</p>
              </article>
            ))}
          </div>
        </div>
      </section>
      )}

      {isHomeSectionEnabled('promo_banners') && (
      <section className="public-showcase-section public-lazy-section container mx-auto px-4 pt-8" style={getHomeSectionStyle('promo_banners')}>
        <div className="overflow-hidden rounded-3xl border border-cyan-300/40 bg-white/85 p-3 shadow-2xl shadow-cyan-200/50">
          <div className="relative h-[220px] overflow-hidden rounded-2xl bg-[#211d74] sm:h-[280px] md:h-[340px]">
            {promoBanners.map((banner, index) => (
              <div
                key={`${banner.src}-${index}`}
                className={`absolute inset-0 transition-all duration-700 ${
                  index === bannerIndex ? 'scale-100 opacity-100' : 'scale-105 opacity-0'
                }`}
              >
                {isVideoBanner(banner.src) ? (
                  <video
                    ref={(el) => {
                      bannerVideoRefs.current[index] = el;
                    }}
                    className="h-full w-full object-cover"
                    autoPlay={index === bannerIndex}
                    muted
                    loop
                    playsInline
                    preload="metadata"
                    onLoadedMetadata={(event) => {
                      const duration = Number(event.currentTarget.duration || 0);
                      if (duration > 0) {
                        setBannerDurationByIndex((prev) => ({
                          ...prev,
                          [index]: Math.round(duration * 1000),
                        }));
                      }
                    }}
                  >
                    <source src={banner.src} />
                  </video>
                ) : (
                  <img
                    src={banner.src}
                    alt={banner.alt}
                    className="h-full w-full object-cover"
                    loading="lazy"
                    decoding="async"
                    fetchPriority="low"
                  />
                )}
              </div>
            ))}
            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/55 to-transparent p-4">
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-cyan-100/85">Destaques do Aquário</p>
              <p className="text-sm font-semibold text-white/95">Experiência visual, promoções e ingressos especiais.</p>
            </div>
          </div>
          <div className="mt-3 flex items-center justify-center gap-2">
            {promoBanners.map((banner, index) => (
              <button
                key={banner.src}
                type="button"
                aria-label={`Ir para banner ${index + 1}`}
                onClick={() => setBannerIndex(index)}
                className={`h-2.5 rounded-full transition-all ${
                  index === bannerIndex ? 'w-8 bg-cyan-500' : 'w-2.5 bg-cyan-300/70 hover:bg-cyan-400'
                }`}
              />
            ))}
          </div>
        </div>
      </section>
      )}

      {isHomeSectionEnabled('feature_cards') && featureCards.length > 0 && (
        <section className="public-feature-section public-lazy-section container mx-auto px-4 pt-8" style={getHomeSectionStyle('feature_cards')}>
          <div className="mb-4 flex items-end justify-between">
            <h3 className="text-2xl font-black tracking-tight text-cyan-900">Conheça o mundo que espera sua família</h3>
            <span className="text-xs font-bold uppercase tracking-[0.14em] text-cyan-700">Experiências em destaque</span>
          </div>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {featureCards.map((card, index) => (
              <article
                key={`${card.title}-${index}`}
                className="group overflow-hidden rounded-[1.8rem] border border-cyan-300/45 bg-[linear-gradient(180deg,_rgba(255,255,255,0.95),_rgba(240,249,255,0.9))] shadow-[0_24px_80px_rgba(103,232,249,0.14)] transition hover:-translate-y-1 hover:shadow-[0_30px_90px_rgba(34,211,238,0.2)]"
              >
                <div className="relative h-48 overflow-hidden bg-[#1f1a73]">
                  {card.imageUrl ? (
                    <img
                      src={card.imageUrl}
                      alt={card.title || `Destaque ${index + 1}`}
                      className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                      loading="lazy"
                      decoding="async"
                      fetchPriority="low"
                    />
                  ) : null}
                  <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/80 to-transparent p-4">
                    <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-cyan-100/85">Experiência oficial</p>
                  </div>
                </div>
                <div className="space-y-2 p-5">
                  <h4 className="text-xl font-black text-cyan-900">{card.title || `Destaque ${index + 1}`}</h4>
                  <p className="text-sm leading-relaxed text-slate-700">{card.description || 'Descubra mais no roteiro da visita.'}</p>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      {isHomeSectionEnabled('visit_planning') && visitPlanning.length > 0 && (
        <section className="public-lazy-section container mx-auto px-4 pt-8" style={getHomeSectionStyle('visit_planning')}>
          <div className="mb-4 flex items-end justify-between">
            <h3 className="text-2xl font-black tracking-tight text-cyan-900">Planeje sua visita</h3>
            <span className="text-xs font-bold uppercase tracking-[0.14em] text-cyan-700">Informacoes uteis</span>
          </div>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {visitPlanning.map((item, index) => (
              <article
                key={`plan-${index}`}
                className="rounded-2xl border border-cyan-300/45 bg-white/90 p-4 shadow-xl shadow-cyan-200/50"
              >
                <h4 className="text-lg font-black text-cyan-900">{item.title || `Dica ${index + 1}`}</h4>
                <p className="mt-2 text-sm text-slate-700">{item.description || 'Detalhe operacional da visita.'}</p>
              </article>
            ))}
          </div>
        </section>
      )}

      {isHomeSectionEnabled('ticket_comparator') && ticketComparatorCards.length > 0 && (
        <section className="public-lazy-section container mx-auto px-4 pt-8" style={getHomeSectionStyle('ticket_comparator')}>
          <div className="rounded-3xl border border-cyan-300/40 bg-white/90 p-6 shadow-2xl shadow-cyan-200/40">
            <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
              <h3 className="text-2xl font-black tracking-tight text-cyan-900">Comparador rápido de perfis</h3>
              <span className="rounded-full border border-cyan-300/45 bg-cyan-100/75 px-3 py-1 text-xs font-bold uppercase tracking-[0.1em] text-cyan-800">
                Escolha mais inteligente
              </span>
            </div>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              {ticketComparatorCards.map((item) => (
                <article key={item.profile} className="rounded-2xl border border-cyan-300/45 bg-cyan-50/60 p-4">
                  <p className="text-xs font-bold uppercase tracking-[0.12em] text-cyan-700">{item.profile}</p>
                  <h4 className="mt-2 text-lg font-black text-cyan-900">{item.ticket?.name}</h4>
                  <p className="mt-1 text-sm text-slate-700">{item.benefit}</p>
                  <p className="mt-3 text-2xl font-black text-cyan-700">R$ {item.ticket?.price.toFixed(2)}</p>
                </article>
              ))}
            </div>
          </div>
        </section>
      )}

      {isHomeSectionEnabled('faq') && faqItems.length > 0 && (
        <section className="public-lazy-section container mx-auto px-4 pt-8" style={getHomeSectionStyle('faq')}>
          <div className="mb-4 flex items-end justify-between">
            <h3 className="text-2xl font-black tracking-tight text-cyan-900">Perguntas frequentes</h3>
            <span className="text-xs font-bold uppercase tracking-[0.14em] text-cyan-700">FAQ</span>
          </div>
          <div className="space-y-3">
            {faqItems.map((item, index) => (
              <details
                key={`faq-${index}`}
                className="rounded-2xl border border-cyan-300/45 bg-white/90 p-4 shadow-lg shadow-cyan-200/40"
              >
                <summary className="cursor-pointer text-base font-black text-cyan-900">{item.question || `Pergunta ${index + 1}`}</summary>
                <p className="mt-2 text-sm text-slate-700">{item.answer || 'Resposta em atualizacao.'}</p>
              </details>
            ))}
          </div>
        </section>
      )}

      {isHomeSectionEnabled('pricing_rules') && (
      <section className="public-lazy-section container mx-auto px-4 pt-8" style={getHomeSectionStyle('pricing_rules')}>
        <div className="rounded-3xl border border-cyan-300/40 bg-white/90 p-6 shadow-2xl shadow-cyan-200/50">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
            <h3 className="text-2xl font-black tracking-tight text-cyan-900">Valores e Regras da Visita</h3>
            <span className="rounded-full border border-cyan-300/45 bg-cyan-100/70 px-3 py-1 text-xs font-bold uppercase tracking-[0.12em] text-cyan-800">
              Informacoes oficiais
            </span>
          </div>
          <p className="mb-4 text-sm text-slate-700">
            Compra antecipada com agendamento para entrar com mais agilidade e menos fila. A gratuidade e a meia entrada
            dependem de documento valido no acesso.
          </p>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <article className="rounded-2xl border border-emerald-300/50 bg-emerald-50/70 p-4">
              <p className="text-xs font-bold uppercase tracking-[0.12em] text-emerald-700">Meia entrada</p>
              <p className="mt-2 text-3xl font-black text-emerald-800">R$ 35</p>
              <ul className="mt-3 space-y-1 text-sm text-slate-700">
                {meiaEntryGroups.map((item) => (
                  <li key={item}>- {item}</li>
                ))}
              </ul>
            </article>

            <article className="rounded-2xl border border-cyan-300/50 bg-cyan-50/70 p-4">
              <p className="text-xs font-bold uppercase tracking-[0.12em] text-cyan-700">Entrada inteira</p>
              <p className="mt-2 text-3xl font-black text-cyan-800">R$ 70</p>
              <p className="mt-3 text-sm text-slate-700">Adultos de 18 a 59 anos.</p>
              <p className="mt-3 text-xs font-semibold uppercase tracking-[0.1em] text-cyan-700">Gratuidades</p>
              <ul className="mt-1 space-y-1 text-sm text-slate-700">
                {gratuities.map((item) => (
                  <li key={item}>- {item}</li>
                ))}
              </ul>
            </article>

            <article className="rounded-2xl border border-indigo-300/50 bg-indigo-50/70 p-4">
              <p className="text-xs font-bold uppercase tracking-[0.12em] text-indigo-700">Pacote familia</p>
              <p className="mt-2 text-3xl font-black text-indigo-800">R$ 150 a R$ 220</p>
              <ul className="mt-3 space-y-1 text-sm text-slate-700">
                {familyPackages.map((item) => (
                  <li key={item}>- {item}</li>
                ))}
              </ul>
            </article>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
            <article className="rounded-2xl border border-amber-300/50 bg-amber-50/70 p-4">
              <p className="text-xs font-bold uppercase tracking-[0.12em] text-amber-700">Documentacao para beneficios</p>
              <p className="mt-2 text-sm text-slate-700">
                Para meia entrada e gratuidades, e obrigatoria apresentacao de documento comprovatorio valido no acesso.
                Benefícios não são cumulativos com outras promoções.
              </p>
            </article>
            <article className="rounded-2xl border border-rose-300/50 bg-rose-50/70 p-4">
              <p className="text-xs font-bold uppercase tracking-[0.12em] text-rose-700">Regras da visita</p>
              <ul className="mt-2 space-y-1 text-sm text-slate-700">
                {visitRules.map((item) => (
                  <li key={item}>- {item}</li>
                ))}
              </ul>
            </article>
          </div>
        </div>
      </section>
      )}

      {isHomeSectionEnabled('tickets_grid') && (
      <main ref={ticketSectionRef} className="public-ticket-section container mx-auto px-4 py-8 pb-24 sm:py-12 sm:pb-28 lg:pb-12" style={getHomeSectionStyle('tickets_grid')}>
        {showPurchaseProgress && (
        <section className="public-reveal mb-6 overflow-hidden rounded-[2rem] border border-cyan-300/45 bg-[linear-gradient(135deg,_rgba(255,255,255,0.95),_rgba(240,249,255,0.92)_42%,_rgba(236,254,255,0.88))] p-5 shadow-[0_24px_70px_rgba(103,232,249,0.12)]">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-base font-black text-cyan-900">Progresso da compra</h3>
            <span className="rounded-full border border-cyan-300/55 bg-cyan-50 px-3 py-1 text-xs font-bold uppercase tracking-[0.1em] text-cyan-800">
              {purchaseProgress.percent}% pronto
            </span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-cyan-100">
            <div
              className="progress-glow h-full rounded-full bg-gradient-to-r from-cyan-500 via-sky-500 to-emerald-500 transition-all duration-500"
              style={{ width: `${purchaseProgress.percent}%` }}
            />
          </div>
          <div className="mt-3 grid grid-cols-1 gap-2 text-xs sm:grid-cols-3">
            <div className={`rounded-lg border px-2.5 py-2 font-semibold ${purchaseProgress.hasDate ? 'border-emerald-300 bg-emerald-50 text-emerald-800' : 'border-cyan-200 bg-cyan-50 text-cyan-900'}`}>
              1. Data da visita {purchaseProgress.hasDate ? 'ok' : 'pendente'}
            </div>
            <div className={`rounded-lg border px-2.5 py-2 font-semibold ${purchaseProgress.hasCart ? 'border-emerald-300 bg-emerald-50 text-emerald-800' : 'border-cyan-200 bg-cyan-50 text-cyan-900'}`}>
              2. Ingressos no carrinho {purchaseProgress.hasCart ? 'ok' : 'pendente'}
            </div>
            <div className={`rounded-lg border px-2.5 py-2 font-semibold ${purchaseProgress.hasCart ? 'border-emerald-300 bg-emerald-50 text-emerald-800' : 'border-cyan-200 bg-cyan-50 text-cyan-900'}`}>
              3. Checkout seguro {purchaseProgress.hasCart ? 'pronto' : 'aguardando'}
            </div>
          </div>
        </section>
        )}

        <div className="grid grid-cols-1 gap-8 lg:grid-cols-3 lg:items-start">
          <section className="relative z-20 lg:col-span-2">
            <div className="relative z-30 mb-6 flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.18em] text-cyan-700">Curadoria oficial</p>
                <h2 className="text-2xl font-black tracking-tight text-slate-800 sm:text-3xl">Escolha a experiência que sua família vai lembrar por muitos anos.</h2>
              </div>
              <div className="flex w-full flex-wrap items-center gap-3 lg:w-auto">
                <div className="w-full rounded-[1.4rem] border border-cyan-300/50 bg-white/95 px-4 py-3 text-sm text-cyan-900 shadow-[0_20px_60px_rgba(103,232,249,0.12)] sm:min-w-[300px] lg:w-auto">
                  <div className="flex min-w-0 items-center justify-between gap-2">
                    <label className="whitespace-nowrap text-xs font-semibold uppercase tracking-wide text-cyan-800">Data da visita</label>
                    <button
                      type="button"
                      onClick={() => setVisitDate(todayIso)}
                      className="shrink-0 whitespace-nowrap rounded-md border border-cyan-300/50 bg-cyan-50 px-2 py-1 text-[10px] font-bold uppercase tracking-wide text-cyan-800 transition hover:bg-cyan-100"
                    >
                      Hoje
                    </button>
                  </div>
                  <div className="mt-2 truncate text-xs font-semibold text-slate-600">{visitDateLabel}</div>
                  <PublicDatePicker
                    className="mt-2"
                    value={visitDate}
                    onChange={setVisitDate}
                    minDate={operationalStatus.dateConstraints?.minDate || todayIso}
                    maxDate={operationalStatus.dateConstraints?.maxDate || undefined}
                    blockedDates={operationalStatus.dateConstraints?.blockedDates || []}
                    openWeekDays={operationalStatus.dateConstraints?.openWeekDays || [0, 1, 2, 3, 4, 5, 6]}
                    variant="light"
                  />
                </div>
                <select
                  value={selectedCategory}
                  onChange={(e) => setSelectedCategory(e.target.value)}
                  className="w-full rounded-[1.2rem] border border-cyan-300/50 bg-white/90 px-4 py-3 text-sm font-semibold text-cyan-900 shadow-[0_20px_60px_rgba(103,232,249,0.1)] outline-none ring-cyan-300 transition focus:ring sm:w-auto"
                >
                  {categories.map((category) => (
                    <option key={category} value={category}>
                      {category === 'TODAS' ? 'Todas as categorias' : category}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            {lowStockTicketCount > 0 && (
              <div className="public-reveal mb-4 rounded-xl border border-amber-300/65 bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-800">
                Atenção: {lowStockTicketCount} tipo(s) de ingresso estão com últimas unidades para esta data.
              </div>
            )}

            {loading ? (
              <div className="rounded-2xl border border-cyan-300/45 bg-white/90 py-12 text-center">
                <div className="inline-block h-12 w-12 animate-spin rounded-full border-b-2 border-cyan-300" />
                <p className="mt-4 text-cyan-900/80">Carregando ingressos...</p>
              </div>
            ) : filteredTickets.length === 0 ? (
              <div className="rounded-2xl border border-amber-300/30 bg-amber-100/10 p-8 text-center">
                <h3 className="text-xl font-black text-amber-800">Sem ingressos disponíveis</h3>
                <p className="mt-2 text-amber-700">Não há ingressos para a categoria selecionada.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {filteredTickets.map((ticket) => (
                  <article
                    key={ticket.id}
                    className="ticket-card group flex h-full flex-col overflow-hidden rounded-[2rem] border border-cyan-300/40 bg-[linear-gradient(180deg,_rgba(255,255,255,0.95),_rgba(240,249,255,0.88))] p-4 shadow-[0_24px_90px_rgba(103,232,249,0.15)] transition hover:-translate-y-1 hover:border-cyan-200/45 hover:shadow-[0_30px_100px_rgba(34,211,238,0.18)]"
                  >
                    {(() => {
                      const ticketImageUrl = String(ticket.imageUrl || '').trim() || null;
                      const imageFitClass = ticket.imageFit === 'COVER' ? 'object-cover' : 'object-contain';
                      const imagePaddingClass = ticket.imageFit === 'COVER' ? '' : 'p-1.5';
                      return (
                        <>
                    {ticketImageUrl && !imageErrors[ticket.id] && (
                      <button
                        type="button"
                        onClick={() => openTicketModal(ticket)}
                        className="relative mb-4 block w-full overflow-hidden rounded-[1.5rem] border border-cyan-300/45 bg-[radial-gradient(circle_at_top,_rgba(20,184,166,0.24),_rgba(15,23,42,0.96)_60%)] text-left shadow-[0_18px_60px_rgba(15,23,42,0.35)]"
                      >
                        <img
                          src={ticketImageUrl}
                          alt=""
                          aria-hidden="true"
                          className="absolute inset-0 h-full w-full scale-110 object-cover object-center opacity-35 blur-md"
                          loading="lazy"
                          decoding="async"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/55 via-slate-900/15 to-transparent" />
                        <img
                          src={ticketImageUrl}
                          alt={`Imagem promocional ${ticket.name}`}
                          className={`relative z-[1] h-48 w-full ${imageFitClass} ${imagePaddingClass} object-center transition duration-700 group-hover:scale-[1.03]`}
                          loading="lazy"
                          decoding="async"
                          fetchPriority="low"
                          onError={() =>
                            setImageErrors((prev) => ({
                              ...prev,
                              [ticket.id]: true,
                            }))
                          }
                        />
                        <div className="absolute bottom-2 right-2 z-[3] rounded-lg bg-cyan-950/75 px-2 py-1 text-[10px] font-bold uppercase tracking-wide text-cyan-50">
                          Oferta especial
                        </div>
                        <div className="absolute inset-x-0 bottom-0 z-[2] bg-gradient-to-t from-slate-950/75 to-transparent p-4">
                          <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-cyan-100/85">Bilheteria oficial</p>
                        </div>
                      </button>
                    )}
                        </>
                      );
                    })()}
                    <div className="flex flex-1 flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                      <div className="flex-1">
                        <h3 className="text-lg font-black leading-tight text-cyan-900">{ticket.name}</h3>
                        <div className="mt-2">
                          <span className="rounded-full border border-cyan-300/50 bg-cyan-200/10 px-3 py-1 text-xs font-semibold text-cyan-900">
                            {(ticket.category || 'Sem categoria').trim() || 'Sem categoria'}
                          </span>
                          {quantityInCart(ticket.id) > 0 && (
                            <span className="ml-2 rounded-full border border-emerald-300/60 bg-emerald-100/80 px-2 py-1 text-xs font-bold text-emerald-700">
                              No carrinho: {quantityInCart(ticket.id)}
                            </span>
                          )}
                        </div>
                        {ticket.description && <p className="mt-3 min-h-[2.8rem] line-clamp-2 text-sm leading-relaxed text-slate-700">{ticket.description}</p>}
                        <div className="mt-3 flex flex-wrap items-center gap-3 text-sm">
                          <span className="text-emerald-700 font-semibold">Disponivel online</span>
                          {ticket.stock <= 30 && (
                            <span className="rounded-full border border-amber-300/55 bg-amber-100/70 px-3 py-1 text-xs font-semibold text-amber-800">
                              Últimas unidades: {ticket.stock}
                            </span>
                          )}
                          {ticket.ticketsPerUnit > 1 && (
                            <span className="rounded-full border border-sky-300/45 bg-sky-100/70 px-3 py-1 text-xs font-semibold text-sky-700">
                              {ticket.ticketsPerUnit}x entradas
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="mt-auto w-full text-left sm:ml-2 sm:w-auto sm:self-end sm:text-right">
                        <div className="text-2xl font-black text-cyan-700 sm:text-3xl">R$ {ticket.price.toFixed(2)}</div>
                        <p className="mt-1 text-xs font-semibold uppercase tracking-[0.14em] text-cyan-800/65">
                          Passeio oficial
                        </p>
                        <div className="mt-3 flex flex-col gap-2 sm:min-w-[170px]">
                          <button
                            onClick={() => openTicketModal(ticket)}
                            className="w-full rounded-2xl border border-cyan-300/70 bg-white px-4 py-2.5 text-xs font-black uppercase tracking-wide text-cyan-900 transition hover:bg-cyan-50 sm:w-auto"
                          >
                            Ver detalhes
                          </button>
                          <button
                            onClick={() => handleAddToCart(ticket)}
                            disabled={loadingOperationalStatus || !operationalStatus.isOpen}
                            className="public-action w-full rounded-2xl bg-gradient-to-r from-cyan-400 to-emerald-300 px-4 py-3 font-bold text-slate-950 transition hover:brightness-105 disabled:cursor-not-allowed disabled:bg-slate-300 sm:w-auto"
                          >
                            {operationalStatus.isOpen ? '+ Adicionar' : 'Indisponivel'}
                          </button>
                        </div>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>

          <aside ref={cartAsideRef} className="lg:col-span-1">
            <div ref={cartPanelRef} className="public-cart-panel overflow-hidden rounded-[2rem] border border-cyan-300/45 bg-[linear-gradient(180deg,_rgba(255,255,255,0.96),_rgba(240,249,255,0.92))] p-6 shadow-[0_28px_90px_rgba(103,232,249,0.16)] backdrop-blur-sm">
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-cyan-700">Resumo da jornada</p>
              <h3 className="mb-4 text-2xl font-black text-cyan-900">Seu carrinho</h3>
              <p className="mb-4 text-sm leading-relaxed text-slate-700">
                Cada item aqui é um passo a mais para um dia especial em família.
              </p>

              {cart.length === 0 ? (
                <div className="rounded-[1.5rem] border border-dashed border-cyan-200/35 bg-white/65 py-10 text-center text-cyan-900/60">
                  Carrinho vazio
                </div>
              ) : (
                <>
                  <div className="mb-6 max-h-96 space-y-3 overflow-y-auto pr-1">
                    {cart.map((item) => (
                      <div key={item.id} className="rounded-[1.4rem] border border-cyan-200/45 bg-white/75 p-4 shadow-sm shadow-cyan-100/40">
                        <div className="flex items-start justify-between">
                          <div className="flex-1">
                            <div className="font-bold text-cyan-900">{item.name}</div>
                            <div className="text-xs text-cyan-900/55">
                              {(item.category || 'Sem categoria').trim() || 'Sem categoria'}
                            </div>
                            <div className="mt-1 text-sm text-slate-700">
                              R$ {item.price.toFixed(2)} x {item.quantity}
                            </div>
                          </div>
                          <div className="ml-3 flex flex-col items-end gap-2">
                            <div className="font-black text-cyan-700">R$ {(item.price * item.quantity).toFixed(2)}</div>
                            <button
                              onClick={() => removeFromCart(item.id)}
                              className="inline-flex items-center gap-1 rounded-lg border border-rose-300 bg-rose-50 px-2.5 py-1 text-xs font-bold text-rose-700 transition hover:bg-rose-100 hover:text-rose-800"
                              aria-label={`Remover ${item.name}`}
                              title="Remover ingresso"
                            >
                              <span aria-hidden="true">X</span>
                              Remover
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="mb-4 border-t border-cyan-300/45 pt-4">
                    <div className="rounded-[1.5rem] border border-cyan-300/40 bg-[linear-gradient(135deg,_rgba(8,33,59,0.94),_rgba(7,18,34,0.94))] px-5 py-4 shadow-[0_18px_50px_rgba(8,33,59,0.2)]">
                      <div className="flex items-center justify-between text-2xl font-black">
                        <span className="text-cyan-50">Total</span>
                        <span className="text-cyan-200">R$ {total.toFixed(2)}</span>
                      </div>
                      <p className="mt-2 text-xs font-semibold uppercase tracking-[0.18em] text-cyan-100/75">
                        Compra oficial com confirmação imediata
                      </p>
                    </div>
                  </div>

                  <button
                    onClick={handleCheckout}
                    disabled={loadingOperationalStatus || !operationalStatus.isOpen}
                    className="w-full rounded-2xl bg-gradient-to-r from-emerald-400 via-cyan-400 to-sky-400 py-4 text-lg font-black text-slate-950 transition hover:brightness-105"
                  >
                    {checkoutCtaLabel}
                  </button>
                </>
              )}
            </div>
          </aside>
        </div>
      </main>
      )}
      </div>

      {isHomeSectionEnabled('trust_reviews') && (
      <section className="container mx-auto px-4 pt-10" style={getHomeSectionStyle('trust_reviews')}>
        <div className="overflow-hidden rounded-3xl border border-cyan-300/35 bg-white/92 p-5 shadow-2xl shadow-cyan-200/40 sm:p-6">
          <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.14em] text-cyan-700">Confiança e excelência</p>
              <h3 className="mt-1 text-2xl font-black tracking-tight text-cyan-900">Por que comprar no canal oficial</h3>
            </div>
            <span className="rounded-full border border-emerald-300/70 bg-emerald-50 px-3 py-1 text-xs font-bold uppercase tracking-[0.1em] text-emerald-700">
              Checkout seguro e confirmação imediata
            </span>
          </div>

          <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {(publicTheme.heroTrustBadges || [])
              .map((badge) => String(badge || '').trim())
              .filter(Boolean)
              .slice(0, 4)
              .map((badge) => (
                <div
                  key={badge}
                  className="rounded-xl border border-cyan-200/65 bg-cyan-50/70 px-3 py-3 text-sm font-semibold text-cyan-900"
                >
                  {badge}
                </div>
              ))}
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            {visitorReviews.map((review) => (
              <article
                key={review.name}
                className="rounded-2xl border border-cyan-300/45 bg-white p-4 shadow-lg shadow-cyan-100/60"
              >
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-sm font-black text-cyan-900">{review.name}</h4>
                  <span className="rounded-full border border-amber-300/60 bg-amber-50 px-2 py-0.5 text-xs font-bold text-amber-700">
                    {review.rating} ★
                  </span>
                </div>
                <p className="mt-2 text-sm text-slate-700">{review.text}</p>
              </article>
            ))}
          </div>
        </div>
      </section>
      )}

      {cart.length > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-cyan-300/45 bg-white/95 p-3 pb-[calc(env(safe-area-inset-bottom)+0.75rem)] shadow-2xl shadow-cyan-900/25 backdrop-blur md:hidden">
          <button
            type="button"
            onClick={handleCheckout}
            disabled={loadingOperationalStatus || !operationalStatus.isOpen}
            className="flex w-full items-center justify-between rounded-xl bg-cyan-500 px-4 py-3 text-left font-black text-slate-950 transition hover:bg-cyan-400 disabled:cursor-not-allowed disabled:bg-slate-300"
          >
            <span>
              {cartItemsCount} item(s) - R$ {total.toFixed(2)}
            </span>
            <span>{operationalStatus.isOpen ? 'Finalizar' : 'Pausado'}</span>
          </button>
        </div>
      )}

      {isGroupWhatsappModalOpen && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/60 p-3 backdrop-blur-sm sm:p-4"
          onClick={() => setIsGroupWhatsappModalOpen(false)}
          role="presentation"
        >
          <div
            className="w-full max-w-md rounded-2xl border border-cyan-300/45 bg-white p-4 shadow-2xl sm:p-5"
            onClick={(event) => event.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label="Agendamento de grupos no WhatsApp"
          >
            <div className="mb-3 flex items-center justify-between gap-3">
              <h3 className="text-lg font-black text-cyan-900">Agendamento de grupos</h3>
              <button
                type="button"
                onClick={() => setIsGroupWhatsappModalOpen(false)}
                className="rounded-lg border border-cyan-300/60 bg-cyan-50 px-2.5 py-1 text-xs font-black text-cyan-900 transition hover:bg-cyan-100"
              >
                Fechar
              </button>
            </div>

            <p className="mb-3 text-sm text-slate-700">
              Selecione a data desejada e enviaremos sua solicitação de agendamento direto no WhatsApp.
            </p>

            <label className="text-xs font-bold uppercase tracking-wide text-cyan-800">Data desejada</label>
            <PublicDatePicker
              className="mt-2"
              value={groupVisitDate}
              onChange={setGroupVisitDate}
              minDate={operationalStatus.dateConstraints?.minDate || todayIso}
              maxDate={operationalStatus.dateConstraints?.maxDate || undefined}
              blockedDates={operationalStatus.dateConstraints?.blockedDates || []}
              openWeekDays={operationalStatus.dateConstraints?.openWeekDays || [0, 1, 2, 3, 4, 5, 6]}
              variant="light"
            />

            <div className="mt-4 rounded-lg border border-cyan-200/60 bg-cyan-50/70 px-3 py-2 text-sm text-cyan-900">
              Data selecionada: <strong>{formatIsoDateToBr(groupVisitDate || visitDate || todayIso)}</strong>
            </div>

            <button
              type="button"
              onClick={submitGroupWhatsappScheduling}
              className="mt-4 w-full rounded-xl bg-emerald-400 px-4 py-3 font-black text-emerald-950 transition hover:bg-emerald-300"
            >
              Enviar para WhatsApp
            </button>
          </div>
        </div>
      )}

      {publicTheme.socialEnabled !== false && publicTheme.showFloatingSocialBar === true && socialItems.length > 0 && (
        <div className="fixed bottom-24 right-3 z-40 flex flex-col gap-2 sm:right-5">
          {socialItems.map((item) => (
            <a
              key={`floating-social-${item.key}`}
              href={item.url}
              target="_blank"
              rel="noopener noreferrer"
              className="flex h-10 w-10 items-center justify-center rounded-full bg-cyan-500 text-white shadow-lg shadow-cyan-900/30 transition hover:bg-cyan-400"
              aria-label={item.label}
              title={item.label}
            >
              <SocialIcon network={item.key} className="h-5 w-5" />
            </a>
          ))}
        </div>
      )}

      {isTicketModalOpen && selectedTicket && (
        <div
          className="ticket-modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-2 backdrop-blur-sm sm:p-4"
          onClick={closeTicketModal}
          role="presentation"
        >
          <div
            className="ticket-modal-card w-[95vw] max-w-[24rem] max-h-[90vh] overflow-x-hidden overflow-y-auto rounded-2xl border border-cyan-300/45 bg-white shadow-2xl sm:w-full sm:max-w-2xl sm:max-h-[calc(100vh-2rem)]"
            onClick={(event) => event.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label={`Detalhes do ingresso ${selectedTicket.name}`}
          >
              <div className="relative bg-gradient-to-r from-cyan-100 to-sky-100 p-3 sm:p-5">
                <div className="flex items-start justify-between gap-2">
                  <p className="text-xs font-bold uppercase tracking-[0.16em] text-cyan-700">
                    {(selectedTicket.category || 'Ingresso').trim() || 'Ingresso'}
                  </p>
                  <button
                    type="button"
                    onClick={closeTicketModal}
                    className="shrink-0 rounded-lg border border-cyan-300/60 bg-white/95 px-2.5 py-1.5 text-[11px] font-black text-cyan-900 transition hover:bg-white sm:text-xs"
                  >
                    Fechar
                  </button>
                </div>
                <h3 className="mt-2 min-w-0 break-words text-[1.55rem] font-black leading-[1.08] text-cyan-900 sm:text-3xl">
                  {selectedTicket.name}
                </h3>
              </div>

              <div className="grid grid-cols-1 gap-3 p-3 sm:gap-5 sm:p-5 md:grid-cols-[1.1fr_0.9fr]">
                <div className="min-w-0">
                  {String(selectedTicket.imageUrl || '').trim() && !imageErrors[selectedTicket.id] && (
                      <div className="overflow-hidden rounded-xl border border-cyan-200/60 bg-[radial-gradient(circle_at_top,_rgba(20,184,166,0.24),_rgba(15,23,42,0.96)_60%)]">
                        <img
                          src={String(selectedTicket.imageUrl || '').trim()}
                          alt={`Imagem do ingresso ${selectedTicket.name}`}
                          className={`h-36 w-full ${selectedTicket.imageFit === 'COVER' ? 'object-cover' : 'object-contain'} object-center ${
                            selectedTicket.imageFit === 'COVER' ? '' : 'p-1.5'
                          } sm:h-52`}
                          loading="lazy"
                          decoding="async"
                          fetchPriority="low"
                          onError={() =>
                            setImageErrors((prev) => ({
                              ...prev,
                              [selectedTicket.id]: true,
                            }))
                          }
                        />
                      </div>
                    )}
                </div>

                <div className="min-w-0">
                  {(() => {
                    const selectedMaxPerOrder =
                      typeof selectedTicket.maxPerOrder === 'number' && selectedTicket.maxPerOrder > 0
                        ? selectedTicket.maxPerOrder
                        : null;
                    return (
                      <>
                  <p className="text-3xl font-black leading-none text-cyan-700 sm:text-3xl">R$ {selectedTicket.price.toFixed(2)}</p>
                  <p className="mt-2 text-sm leading-snug text-slate-800">
                    {selectedTicket.description || 'Ingresso disponivel para compra online.'}
                  </p>

                  <div className="mt-4 space-y-2 text-xs text-slate-800">
                    <div className="rounded-lg border border-cyan-200/60 bg-cyan-50/95 px-3 py-2">
                      Entradas por unidade: <strong>{selectedTicket.ticketsPerUnit || 1}</strong>
                    </div>
                    <div className="rounded-lg border border-cyan-200/60 bg-cyan-50/95 px-3 py-2">
                      Limite por pedido:{' '}
                      <strong>{selectedMaxPerOrder ?? 'Sem limite'}</strong>
                    </div>
                    {quantityInCart(selectedTicket.id) > 0 && (
                      <div className="rounded-lg border border-emerald-200/70 bg-emerald-50 px-3 py-2 text-emerald-700">
                        Ja no carrinho: <strong>{quantityInCart(selectedTicket.id)}</strong>
                      </div>
                    )}
                  </div>

                  <div className="mt-4 flex flex-col gap-2 sm:flex-row">
                    <button
                      type="button"
                      onClick={() => {
                        handleAddToCart(selectedTicket);
                      }}
                      disabled={loadingOperationalStatus || !operationalStatus.isOpen}
                      className="w-full min-h-11 flex-1 rounded-xl bg-cyan-500 px-4 py-2.5 text-sm font-black text-slate-950 transition hover:bg-cyan-400 disabled:cursor-not-allowed disabled:bg-slate-300"
                    >
                      {operationalStatus.isOpen ? 'Adicionar ao carrinho' : 'Indisponivel'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const added = handleAddToCart(selectedTicket);
                      if (!added) return;
                      closeTicketModal();
                      setTimeout(() => handleCheckout(), 120);
                    }}
                    disabled={loadingOperationalStatus || !operationalStatus.isOpen}
                      className="w-full min-h-11 rounded-xl border border-cyan-300/60 bg-white px-4 py-2.5 text-sm font-black text-cyan-900 transition hover:bg-cyan-50 disabled:cursor-not-allowed disabled:bg-slate-100 sm:w-auto"
                    >
                      Comprar agora
                    </button>
                  </div>
                      </>
                    );
                  })()}
                </div>
              </div>
          </div>
        </div>
      )}

      {(publicTheme.footerShowContactInfo !== false ||
        (publicTheme.socialEnabled !== false &&
          ((publicTheme.showSocialIconsFooter !== false && socialItems.length > 0) ||
            (publicTheme.showShortcutLinksFooter !== false && shortcutItems.length > 0)))) && (
        <section className="mt-8">
          <div className="container mx-auto px-4">
            <div
              className={`relative overflow-hidden rounded-3xl px-4 py-6 sm:px-6 sm:py-7 ${
                isFooterLuxury
                  ? 'border border-slate-200/20 bg-slate-900/65 shadow-2xl shadow-slate-900/30 backdrop-blur-md'
                  : 'border border-cyan-300/30 bg-white/55 shadow-xl shadow-cyan-200/25 backdrop-blur-md'
              }`}
            >
              <div className={`pointer-events-none absolute -left-10 -top-10 h-40 w-40 rounded-full blur-3xl ${isFooterLuxury ? 'bg-cyan-500/15' : 'bg-cyan-200/25'}`} />
              <div className={`pointer-events-none absolute -bottom-10 -right-8 h-40 w-40 rounded-full blur-3xl ${isFooterLuxury ? 'bg-sky-500/15' : 'bg-sky-200/25'}`} />
              {publicTheme.footerShowContactInfo !== false && (
                <div className="relative z-10 mb-5 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                  <p className={`rounded-full px-4 py-2 text-center text-sm font-bold ${isFooterLuxury ? 'border border-cyan-200/25 bg-slate-900/35 text-cyan-50/95' : 'border border-cyan-300/45 bg-white/80 text-cyan-950/90'}`}>
                    {footerContact.phone}
                  </p>
                  <p className={`rounded-full px-4 py-2 text-center text-sm font-bold ${isFooterLuxury ? 'border border-cyan-200/25 bg-slate-900/35 text-cyan-50/95' : 'border border-cyan-300/45 bg-white/80 text-cyan-950/90'}`}>
                    {footerContact.email}
                  </p>
                  <p className={`rounded-full px-4 py-2 text-center text-sm font-bold ${isFooterLuxury ? 'border border-cyan-200/25 bg-slate-900/35 text-cyan-50/95' : 'border border-cyan-300/45 bg-white/80 text-cyan-950/90'}`}>
                    {footerContact.hours}
                  </p>
                </div>
              )}
              {publicTheme.socialEnabled !== false && publicTheme.showSocialIconsFooter !== false && socialItems.length > 0 && (
                <div className="relative z-10 flex flex-wrap items-center justify-center gap-3">
                  {socialItems.map((item) => (
                    <a
                      key={`footer-social-${item.key}`}
                      href={item.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={`flex h-24 w-[106px] flex-col items-center justify-center rounded-xl transition duration-200 hover:-translate-y-1 ${
                        isFooterLuxury
                          ? 'border border-cyan-200/30 bg-slate-900/45 text-cyan-50 hover:border-cyan-200/60 hover:bg-slate-900/60'
                          : 'border border-cyan-300/45 bg-white/82 text-cyan-900 hover:border-cyan-400 hover:bg-white'
                      }`}
                      aria-label={item.label}
                    >
                      <SocialIcon network={item.key} className="h-5 w-5" />
                      <span className={`mt-2 text-[11px] font-bold uppercase tracking-wider ${isFooterLuxury ? 'text-cyan-50/85' : 'text-cyan-900/80'}`}>{item.label}</span>
                    </a>
                  ))}
                </div>
              )}
              {publicTheme.socialEnabled !== false && publicTheme.showShortcutLinksFooter !== false && shortcutItems.length > 0 && (
                <div className="relative z-10 mt-5 flex flex-wrap items-center justify-center gap-2">
                  {shortcutItems.map((item, index) => (
                    <a
                      key={`footer-shortcut-${index}`}
                      href={item.url}
                      target={String(item.url || '').startsWith('#') ? undefined : '_blank'}
                      rel={String(item.url || '').startsWith('#') ? undefined : 'noopener noreferrer'}
                      className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                        isFooterLuxury
                          ? 'border border-cyan-200/35 bg-slate-900/45 text-cyan-50 hover:bg-slate-900/60'
                          : 'border border-cyan-300/55 bg-white/82 text-cyan-900 hover:bg-white'
                      }`}
                    >
                      <span className="inline-flex items-center gap-1.5">
                        {/(como\s+chegar|localiza|mapa)/i.test(String(item.label || '')) ||
                        /maps\.google|google\.com\/maps|waze\.com/i.test(String(item.url || '')) ? (
                          <svg viewBox="0 0 24 24" aria-hidden="true" className="h-3.5 w-3.5">
                            <path
                              fill="currentColor"
                              d="M12 2a7 7 0 0 0-7 7c0 5.4 7 13 7 13s7-7.6 7-13a7 7 0 0 0-7-7Zm0 9.5A2.5 2.5 0 1 1 12 6a2.5 2.5 0 0 1 0 5.5Z"
                            />
                          </svg>
                        ) : null}
                        {item.label}
                      </span>
                    </a>
                  ))}
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      <footer className="public-footer mt-4 border-t border-cyan-500/20 bg-white/70 py-3">
        <div className="container mx-auto px-4">
          <p className="text-center text-sm text-cyan-900/60">© 2026 {publicTheme.brandName || 'Aquário de Ubatuba'}. Todos os direitos reservados.</p>
        </div>
      </footer>
    </div>
  );
}







