import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  createPdvCustomerBridgeChannel,
  parsePdvCustomerBridgeEnvelope,
  PDV_CUSTOMER_BRIDGE_STORAGE_KEY,
  publishPdvCustomerBridgeEvent,
  type PdvCustomerBridgeEnvelope,
  type PdvCustomerConfirmationSnapshot,
  type PdvCustomerPixMirrorSnapshot,
  type PdvCustomerSuccessSnapshot,
} from '../lib/pdvCustomerScreenBridge';
import { API_BASE_URL, apiUrl } from '../lib/apiBase';

const formatMoney = (value: number) => `R$ ${Number(value || 0).toFixed(2)}`;

const TICKET_ART = [
  'from-sky-500/50 via-cyan-300/20 to-transparent',
  'from-emerald-400/45 via-teal-300/15 to-transparent',
  'from-fuchsia-400/35 via-cyan-300/10 to-transparent',
];

const WAITING_MEDIA = [
  {
    type: 'video' as const,
    src: '/customer-screen/hero-1.mp4',
    poster: '/customer-screen/promo-meia-geral.png',
    title: 'Um mundo azul esperando pela próxima família.',
    caption: 'Imagens em movimento para transformar a espera em expectativa.',
  },
  {
    type: 'video' as const,
    src: '/customer-screen/hero-2.mp4',
    poster: '/customer-screen/promo-meia-professores.png',
    title: 'A próxima lembrança começa antes mesmo da compra.',
    caption: 'Luz, profundidade e atmosfera para encantar ainda na tela de espera.',
  },
  {
    type: 'image' as const,
    src: '/customer-screen/promo-meia-geral.png',
    title: 'Cada detalhe prepara um momento especial.',
    caption: 'A espera também pode emocionar e valorizar a experiência.',
  },
  {
    type: 'image' as const,
    src: '/customer-screen/promo-meia-professores.png',
    title: 'Um convite visual para viver algo memorável.',
    caption: 'Uma apresentação forte, limpa e pronta para surpreender.',
  },
];

type BuyerScreenMediaItem = {
  type: 'video' | 'image';
  src: string;
  poster?: string;
  title: string;
  caption: string;
};

type BuyerScreenSettings = {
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
  mediaItems: BuyerScreenMediaItem[];
};

const DEFAULT_BUYER_SCREEN_SETTINGS: BuyerScreenSettings = {
  logoUrl: '/branding/logo-aquaticket.png',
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
  mediaItems: WAITING_MEDIA.map((item) => ({ ...item })),
};
const BUYER_SCREEN_SETTINGS_CACHE_KEY = 'pdv_customer_screen_theme_v1';

const normalizeBuyerMediaUrl = (value: string): string => {
  const raw = String(value || '').trim();
  if (!raw) return '';
  if (/^(data:|blob:|https?:\/\/|\/\/)/i.test(raw)) return raw;
  if (raw.startsWith('/videos/')) return apiUrl(raw);
  return raw;
};

export function CustomerConfirmationScreen() {
  const api = API_BASE_URL;
  const [snapshot, setSnapshot] = useState<PdvCustomerConfirmationSnapshot | null>(null);
  const [pixSnapshot, setPixSnapshot] = useState<PdvCustomerPixMirrorSnapshot | null>(null);
  const [successSnapshot, setSuccessSnapshot] = useState<PdvCustomerSuccessSnapshot | null>(null);
  const [waitingMediaIndex, setWaitingMediaIndex] = useState(0);
  const [buyerScreenSettings, setBuyerScreenSettings] = useState<BuyerScreenSettings>(DEFAULT_BUYER_SCREEN_SETTINGS);
  const [viewport, setViewport] = useState(() => ({
    width: typeof window !== 'undefined' ? window.innerWidth : 1440,
    height: typeof window !== 'undefined' ? window.innerHeight : 900,
  }));
  const [confirmationSubmitting, setConfirmationSubmitting] = useState(false);
  const bridgeRef = useRef<BroadcastChannel | null>(null);
  const seenEventsRef = useRef<Set<string>>(new Set());
  const confirmationShellRef = useRef<HTMLDivElement | null>(null);
  const confirmationContentRef = useRef<HTMLDivElement | null>(null);
  const successShellRef = useRef<HTMLDivElement | null>(null);
  const successContentRef = useRef<HTMLDivElement | null>(null);
  const [confirmationScale, setConfirmationScale] = useState(1);
  const [successScale, setSuccessScale] = useState(1);
  const [allowWaitingVideoPlayback, setAllowWaitingVideoPlayback] = useState(false);
  const [forceStaticWaitingFallback, setForceStaticWaitingFallback] = useState(false);
  const [waitingVideoRenderToken, setWaitingVideoRenderToken] = useState(0);
  const waitingVideoRef = useRef<HTMLVideoElement | null>(null);
  const waitingVideoLastTimeRef = useRef(0);
  const waitingVideoStallCountRef = useRef(0);
  const waitingVideoRecoveryAttemptsRef = useRef(0);

  const consumeEnvelope = useCallback((envelope: PdvCustomerBridgeEnvelope | null) => {
    if (!envelope || seenEventsRef.current.has(envelope.eventId)) return;
    seenEventsRef.current.add(envelope.eventId);

    if (envelope.payload.type === 'REQUEST_CONFIRMATION') {
      setConfirmationSubmitting(false);
      setPixSnapshot(null);
      setSuccessSnapshot(null);
      setSnapshot(envelope.payload.snapshot);
      return;
    }

    if (envelope.payload.type === 'SHOW_PIX') {
      setConfirmationSubmitting(false);
      setSuccessSnapshot(null);
      setPixSnapshot(envelope.payload.snapshot);
      return;
    }

    if (envelope.payload.type === 'SHOW_SUCCESS') {
      setConfirmationSubmitting(false);
      setSnapshot(null);
      setPixSnapshot(null);
      setSuccessSnapshot(envelope.payload.snapshot);
      return;
    }

    if (envelope.payload.type === 'CLEAR_CONFIRMATION') {
      setConfirmationSubmitting(false);
      setSnapshot(null);
      setPixSnapshot(null);
      setSuccessSnapshot(null);
      return;
    }

    if (envelope.payload.type === 'CLEAR_PIX') {
      setPixSnapshot(null);
    }
  }, []);

  const parseBuyerScreenSettingsCache = useCallback((raw: string | null): BuyerScreenSettings | null => {
    if (!raw) return null;
    try {
      const data = JSON.parse(raw) as Partial<BuyerScreenSettings>;
      const mediaItems = Array.isArray(data?.mediaItems)
        ? data.mediaItems
            .map((item) => {
              const media = item && typeof item === 'object' ? (item as Record<string, unknown>) : {};
              return {
                type: media.type === 'image' ? 'image' : 'video',
                src: String(media.src || '').trim(),
                poster: String(media.poster || '').trim(),
                title: String(media.title || '').trim(),
                caption: String(media.caption || '').trim(),
              } as BuyerScreenMediaItem;
            })
            .filter((item) => item.src)
        : [];
      if (!mediaItems.length) return null;
      return {
        ...DEFAULT_BUYER_SCREEN_SETTINGS,
        ...data,
        mediaItems,
        logoHeight: Math.max(20, Math.min(96, Number(data.logoHeight || DEFAULT_BUYER_SCREEN_SETTINGS.logoHeight))),
      };
    } catch {
      return null;
    }
  }, []);

  useEffect(() => {
    const cached = parseBuyerScreenSettingsCache(localStorage.getItem(BUYER_SCREEN_SETTINGS_CACHE_KEY));
    if (cached) {
      setBuyerScreenSettings(cached);
    }

    const loadBuyerScreenSettings = async () => {
      try {
        const res = await fetch(`${api}/api/settings/public-site-theme/public`);
        if (!res.ok) return;
        const data = await res.json();
        const mediaItems = Array.isArray(data?.buyerScreen?.mediaItems)
          ? data.buyerScreen.mediaItems
              .map((item: unknown) => {
                const media = item && typeof item === 'object' ? (item as Record<string, unknown>) : {};
                return ({
                type: media.type === 'image' ? 'image' : 'video',
                src: normalizeBuyerMediaUrl(String(media.url || '').trim()),
                poster: normalizeBuyerMediaUrl(String(media.posterUrl || '').trim()),
                title: String(media.title || '').trim(),
                caption: String(media.caption || '').trim(),
              });
            })
              .filter((item: BuyerScreenMediaItem) => item.src)
          : DEFAULT_BUYER_SCREEN_SETTINGS.mediaItems;

        const nextSettings: BuyerScreenSettings = {
          waitingEyebrow: String(data?.buyerScreen?.waitingEyebrow || DEFAULT_BUYER_SCREEN_SETTINGS.waitingEyebrow),
          logoUrl: String(data?.buyerScreen?.logoUrl || DEFAULT_BUYER_SCREEN_SETTINGS.logoUrl),
          logoHeight: Math.max(20, Math.min(96, Number(data?.buyerScreen?.logoHeight ?? DEFAULT_BUYER_SCREEN_SETTINGS.logoHeight) || DEFAULT_BUYER_SCREEN_SETTINGS.logoHeight)),
          waitingTitle: String(data?.buyerScreen?.waitingTitle || DEFAULT_BUYER_SCREEN_SETTINGS.waitingTitle),
          waitingHighlight: String(data?.buyerScreen?.waitingHighlight || DEFAULT_BUYER_SCREEN_SETTINGS.waitingHighlight),
          waitingBadge: String(data?.buyerScreen?.waitingBadge || DEFAULT_BUYER_SCREEN_SETTINGS.waitingBadge),
          waitingHeadline: String(data?.buyerScreen?.waitingHeadline || DEFAULT_BUYER_SCREEN_SETTINGS.waitingHeadline),
          waitingDescription: String(data?.buyerScreen?.waitingDescription || DEFAULT_BUYER_SCREEN_SETTINGS.waitingDescription),
          waitingSideEyebrow: String(data?.buyerScreen?.waitingSideEyebrow || DEFAULT_BUYER_SCREEN_SETTINGS.waitingSideEyebrow),
          waitingSideTitle: String(data?.buyerScreen?.waitingSideTitle || DEFAULT_BUYER_SCREEN_SETTINGS.waitingSideTitle),
          waitingSideHighlight: String(data?.buyerScreen?.waitingSideHighlight || DEFAULT_BUYER_SCREEN_SETTINGS.waitingSideHighlight),
          waitingSideDescription: String(data?.buyerScreen?.waitingSideDescription || DEFAULT_BUYER_SCREEN_SETTINGS.waitingSideDescription),
          mediaItems: mediaItems.length > 0 ? mediaItems : DEFAULT_BUYER_SCREEN_SETTINGS.mediaItems,
        };
        setBuyerScreenSettings(nextSettings);
        try {
          localStorage.setItem(BUYER_SCREEN_SETTINGS_CACHE_KEY, JSON.stringify(nextSettings));
        } catch {
          // no-op
        }
      } catch {
        // Mantém o último cache válido em vez de voltar para padrão antigo.
      }
    };

    loadBuyerScreenSettings();
  }, [api, parseBuyerScreenSettingsCache]);

  useEffect(() => {
    const channel = createPdvCustomerBridgeChannel();
    bridgeRef.current = channel;

    const onChannelMessage = (event: MessageEvent) => {
      consumeEnvelope(event.data as PdvCustomerBridgeEnvelope);
    };
    channel?.addEventListener('message', onChannelMessage as EventListener);

    const onStorage = (event: StorageEvent) => {
      if (event.key !== PDV_CUSTOMER_BRIDGE_STORAGE_KEY) return;
      consumeEnvelope(parsePdvCustomerBridgeEnvelope(event.newValue));
    };
    window.addEventListener('storage', onStorage);

    const sendReady = () =>
      publishPdvCustomerBridgeEvent(channel, {
        type: 'CUSTOMER_SCREEN_READY',
        ts: Date.now(),
      });

    sendReady();
    const heartbeat = window.setInterval(sendReady, 2000);

    return () => {
      window.clearInterval(heartbeat);
      window.removeEventListener('storage', onStorage);
      channel?.removeEventListener('message', onChannelMessage as EventListener);
      channel?.close();
      bridgeRef.current = null;
    };
  }, [consumeEnvelope]);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const syncViewport = () =>
      setViewport({
        width: window.innerWidth,
        height: window.innerHeight,
      });

    syncViewport();
    window.addEventListener('resize', syncViewport);
    return () => window.removeEventListener('resize', syncViewport);
  }, []);

  useEffect(() => {
    const currentLength = buyerScreenSettings.mediaItems.length > 0
      ? buyerScreenSettings.mediaItems.length
      : DEFAULT_BUYER_SCREEN_SETTINGS.mediaItems.length;
    if (waitingMediaIndex < currentLength) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setWaitingMediaIndex(0);
  }, [waitingMediaIndex, buyerScreenSettings.mediaItems.length]);

  useEffect(() => {
    if (snapshot || pixSnapshot || successSnapshot) return;
    const currentMediaItems = buyerScreenSettings.mediaItems.length > 0
      ? buyerScreenSettings.mediaItems
      : DEFAULT_BUYER_SCREEN_SETTINGS.mediaItems;
    const current = currentMediaItems[waitingMediaIndex % currentMediaItems.length];
    const interval = window.setInterval(() => {
      setWaitingMediaIndex((prev) => (prev + 1) % currentMediaItems.length);
    }, current?.type === 'video' ? 12000 : 8000);

    return () => window.clearInterval(interval);
  }, [snapshot, pixSnapshot, successSnapshot, waitingMediaIndex, buyerScreenSettings.mediaItems]);

  const focusOperatorWindow = useCallback((reason: 'confirm' | 'cancel') => {
    publishPdvCustomerBridgeEvent(bridgeRef.current, {
      type: 'FOCUS_OPERATOR_WINDOW',
      reason,
    });

    const openerWindow = window.opener as Window | null;
    if (!openerWindow || openerWindow.closed) return;

    const focusOpener = () => {
      try {
        openerWindow.focus();
        window.blur();
      } catch {
        // Alguns navegadores restringem foco entre janelas; o PDV tambem recebe o evento pelo bridge.
      }
    };

    focusOpener();
    window.setTimeout(focusOpener, 80);
    window.setTimeout(focusOpener, 220);
  }, []);

  const cancelOrder = useCallback(() => {
    if (!snapshot) return;
    const sessionId = snapshot.sessionId;
    setConfirmationSubmitting(true);
    focusOperatorWindow('cancel');
    publishPdvCustomerBridgeEvent(bridgeRef.current, {
      type: 'CUSTOMER_CONFIRM_RESPONSE',
      sessionId,
      action: 'cancel',
    });
  }, [focusOperatorWindow, snapshot]);

  const confirmOrder = useCallback(() => {
    if (!snapshot) return;
    const sessionId = snapshot.sessionId;
    setConfirmationSubmitting(true);
    focusOperatorWindow('confirm');
    publishPdvCustomerBridgeEvent(bridgeRef.current, {
      type: 'CUSTOMER_CONFIRM_RESPONSE',
      sessionId,
      action: 'confirm',
    });
  }, [focusOperatorWindow, snapshot]);

  const entriesCount = useMemo(
    () => (snapshot?.items || []).reduce((acc, item) => acc + Number(item.entriesTotal || item.quantity || 0), 0),
    [snapshot]
  );

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  };

  const pixApproved = ['APPROVED', 'PAID', 'AUTHORIZED'].includes(String(pixSnapshot?.status || '').toUpperCase());
  const pixAwaitingFinalization = pixApproved && Boolean(pixSnapshot?.awaitingFinalization);
  const pixApprovedTitle = pixAwaitingFinalization ? 'PIX confirmado' : 'Pagamento confirmado';
  const pixApprovedHeadline = pixAwaitingFinalization ? 'Aguardando finalização' : 'Compra aprovada';
  const pixApprovedDescription = pixAwaitingFinalization
    ? (pixSnapshot?.finalizationHint?.trim() || 'O PIX foi aprovado. Aguarde o operador concluir a etapa final da venda.')
    : 'Seu pedido foi aprovado. Aguarde a liberação final da compra.';
  const activePixSnapshot = pixSnapshot as PdvCustomerPixMirrorSnapshot;
  const waitingMediaItems = buyerScreenSettings.mediaItems.length > 0
    ? buyerScreenSettings.mediaItems
    : DEFAULT_BUYER_SCREEN_SETTINGS.mediaItems;
  const activeWaitingMedia = waitingMediaItems[waitingMediaIndex % waitingMediaItems.length];
  const buyerScreenLogo = String(buyerScreenSettings.logoUrl || '').trim() || DEFAULT_BUYER_SCREEN_SETTINGS.logoUrl;
  const galleryItems = snapshot?.items || [];
  const successGalleryItems = successSnapshot?.items || [];
  const successCompactGalleryMode = successGalleryItems.length >= 5;
  const successUltraCompactGalleryMode = successGalleryItems.length >= 7;
  const successSingleItemMode = successGalleryItems.length === 1;
  const compactGalleryMode = galleryItems.length >= 5;
  const ultraCompactGalleryMode = galleryItems.length >= 7;
  const compactSummaryMode = galleryItems.length >= 4;
  const summaryVisibleCount = galleryItems.length >= 6 ? 2 : compactSummaryMode ? 3 : galleryItems.length;
  const summaryItems = compactSummaryMode ? galleryItems.slice(0, summaryVisibleCount) : galleryItems;
  const hiddenSummaryItemsCount = compactSummaryMode ? Math.max(0, galleryItems.length - summaryItems.length) : 0;
  const singleItemMode = galleryItems.length === 1;
  const lowViewportHeight = viewport.height < 840;
  const ultraLowViewportHeight = viewport.height < 740;
  const portraitViewport = viewport.height > viewport.width;
  const touchVerticalViewport = portraitViewport && viewport.width <= 1200;
  const smallTabletViewport = viewport.width <= 1280 || viewport.height <= 800;
  const microTabletViewport = viewport.width <= 1100 || viewport.height <= 700;
  const minimalConfirmationMode = smallTabletViewport || lowViewportHeight;
  const notebookViewport = viewport.width <= 1366;
  const fullHdViewport = viewport.width >= 1800 && viewport.height >= 960;
  const compactActionLayout = viewport.width < 1560 || lowViewportHeight || smallTabletViewport;
  const compactIntroCopy = ultraLowViewportHeight || touchVerticalViewport || smallTabletViewport;
  const compactKpiCards = ultraLowViewportHeight || notebookViewport || smallTabletViewport;
  const forceSingleColumnSummary = touchVerticalViewport || ultraLowViewportHeight || smallTabletViewport;
  const successCompactMode = lowViewportHeight || notebookViewport || smallTabletViewport;
  const successUltraCompactMode = ultraLowViewportHeight || microTabletViewport || (notebookViewport && lowViewportHeight);
  const successDenseMode = viewport.height < 920 || viewport.width < 1500 || smallTabletViewport;
  const waitingCompactMode = touchVerticalViewport || smallTabletViewport;
  const waitingUltraCompactMode = microTabletViewport || ultraLowViewportHeight;
  const pixCompactMode = touchVerticalViewport || smallTabletViewport;
  const compactSectionPadding = ultraLowViewportHeight ? 'lg:p-4 xl:p-4' : 'lg:p-5 xl:p-5';
  const compactAsidePadding = ultraLowViewportHeight ? 'xl:p-3 2xl:p-4' : 'xl:p-4 2xl:p-5';
  const galleryGapClass = ultraCompactGalleryMode ? 'gap-2' : compactGalleryMode ? 'gap-2.5' : 'gap-3';
  const introSpacingClass = compactIntroCopy ? 'mt-2' : 'mt-3';
  const singleCardShellClass = fullHdViewport
    ? 'mx-auto grid-cols-1 w-full max-w-4xl content-center'
    : 'mx-auto grid-cols-1 w-full max-w-3xl content-center';
  const singleCardTitleClass = fullHdViewport
    ? 'line-clamp-2 text-xl sm:text-3xl lg:text-[2rem] xl:text-[2.2rem]'
    : 'line-clamp-2 text-lg sm:text-2xl lg:text-[1.8rem] xl:text-[2rem]';
  const singleCardPriceClass = fullHdViewport
    ? 'px-3 py-1.5 text-base sm:px-4 sm:text-xl lg:text-2xl'
    : 'px-3 py-1.5 text-sm sm:px-4 sm:text-lg lg:text-xl';
  const summaryCardPaddingClass = ultraLowViewportHeight ? 'p-3' : 'p-3.5';
  const actionButtonPaddingClass = ultraLowViewportHeight ? 'px-5 py-2.5 sm:px-6 sm:py-3' : 'px-5 py-3 sm:px-6 sm:py-3.5';
  const oneItemPreviewHeight = ultraLowViewportHeight
    ? 'h-[clamp(13rem,32vh,18rem)]'
    : lowViewportHeight
      ? 'h-[clamp(14rem,36vh,22rem)]'
      : fullHdViewport
        ? 'h-[clamp(20rem,48vh,32rem)]'
        : 'h-[clamp(16rem,44vh,29rem)]';
  const compactOneItemPreviewHeight = microTabletViewport
    ? 'h-[7.25rem]'
    : smallTabletViewport
      ? 'h-[8.25rem]'
      : oneItemPreviewHeight;
  const waitingMinimalTextMode = waitingUltraCompactMode || viewport.height < 760;
  const waitingScreenActive = !snapshot && !pixSnapshot && !successSnapshot;
  const shouldUseStaticWaitingMedia = !allowWaitingVideoPlayback || forceStaticWaitingFallback;
  const confirmationDenseMode = minimalConfirmationMode || microTabletViewport || confirmationScale < 0.9;
  const successMinimalTextMode = successUltraCompactMode || successScale < 0.9;

  useLayoutEffect(() => {
    const shell = confirmationShellRef.current;
    const content = confirmationContentRef.current;
    if (!snapshot || !shell || !content) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setConfirmationScale(1);
      return;
    }

    const recalculate = () => {
      const availableHeight = Math.max(shell.clientHeight - 4, 0);
      const contentHeight = content.scrollHeight;
      if (!availableHeight || !contentHeight) {
        setConfirmationScale(1);
        return;
      }

      const nextScale = contentHeight > availableHeight
        ? Math.max(0.58, Math.min(1, availableHeight / contentHeight))
        : 1;
      setConfirmationScale((current) => (Math.abs(current - nextScale) > 0.01 ? nextScale : current));
    };

    recalculate();
    const raf = window.requestAnimationFrame(recalculate);
    window.addEventListener('resize', recalculate);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener('resize', recalculate);
    };
  }, [snapshot, viewport.width, viewport.height, entriesCount, galleryItems.length, minimalConfirmationMode]);

  useLayoutEffect(() => {
    const shell = successShellRef.current;
    const content = successContentRef.current;
    if (!successSnapshot || !shell || !content) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setSuccessScale(1);
      return;
    }

    const recalculate = () => {
      const availableHeight = Math.max(shell.clientHeight - 4, 0);
      const contentHeight = content.scrollHeight;
      if (!availableHeight || !contentHeight) {
        setSuccessScale(1);
        return;
      }

      const nextScale = contentHeight > availableHeight
        ? Math.max(0.58, Math.min(1, availableHeight / contentHeight))
        : 1;
      setSuccessScale((current) => (Math.abs(current - nextScale) > 0.01 ? nextScale : current));
    };

    recalculate();
    const raf = window.requestAnimationFrame(recalculate);
    window.addEventListener('resize', recalculate);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener('resize', recalculate);
    };
  }, [successSnapshot, viewport.width, viewport.height, successGalleryItems.length, successDenseMode, successUltraCompactMode]);

  useEffect(() => {
    if (!waitingScreenActive) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setAllowWaitingVideoPlayback(false);
      return;
    }

    // Ao voltar para a tela de espera (inclusive entre impressões),
    // libera o vídeo imediatamente para evitar ficar preso em imagem estática.
    setAllowWaitingVideoPlayback(true);
    setForceStaticWaitingFallback(false);
    waitingVideoRecoveryAttemptsRef.current = 0;
    setWaitingVideoRenderToken((prev) => prev + 1);
  }, [waitingScreenActive]);

  useEffect(() => {
    if (!waitingScreenActive || shouldUseStaticWaitingMedia) return;
    if (activeWaitingMedia?.type !== 'video') return;
    const video = waitingVideoRef.current;
    if (!video) return;

    const tryPlay = () => {
      video.muted = true;
      const playAttempt = video.play();
      if (playAttempt && typeof playAttempt.catch === 'function') {
        playAttempt.catch(() => {
          // Força remount para recuperar ciclos em que o autoplay falha silenciosamente.
          setWaitingVideoRenderToken((prev) => prev + 1);
        });
      }
    };

    tryPlay();
    const retry = window.setTimeout(tryPlay, 250);
    return () => window.clearTimeout(retry);
  }, [waitingScreenActive, shouldUseStaticWaitingMedia, activeWaitingMedia, waitingMediaIndex]);

  useEffect(() => {
    if (!waitingScreenActive || shouldUseStaticWaitingMedia) return;
    if (activeWaitingMedia?.type !== 'video') return;

    waitingVideoLastTimeRef.current = 0;
    waitingVideoStallCountRef.current = 0;

    const watchdog = window.setInterval(() => {
      const video = waitingVideoRef.current;
      if (!video) return;
      if (video.paused || video.ended || video.readyState < 2) return;

      const current = Number(video.currentTime || 0);
      const last = waitingVideoLastTimeRef.current;

      if (Math.abs(current - last) < 0.02) {
        waitingVideoStallCountRef.current += 1;
      } else {
        waitingVideoStallCountRef.current = 0;
      }
      waitingVideoLastTimeRef.current = current;

      // ~6s sem avançar (8 checks de 750ms): força recuperação.
      if (waitingVideoStallCountRef.current >= 8) {
        waitingVideoStallCountRef.current = 0;
        waitingVideoRecoveryAttemptsRef.current += 1;
        if (waitingVideoRecoveryAttemptsRef.current >= 3) {
          setForceStaticWaitingFallback(true);
          return;
        }
        try {
          video.pause();
          video.currentTime = 0;
          video.load();
          const attempt = video.play();
          if (attempt && typeof attempt.catch === 'function') {
            attempt.catch(() => {
              setWaitingVideoRenderToken((prev) => prev + 1);
            });
          }
        } catch {
          setWaitingVideoRenderToken((prev) => prev + 1);
        }
      }
    }, 750);

    return () => window.clearInterval(watchdog);
  }, [waitingScreenActive, shouldUseStaticWaitingMedia, activeWaitingMedia, waitingMediaIndex]);

  return (
    <div className="relative min-h-screen overflow-x-hidden bg-[#020816] text-white lg:h-screen lg:overflow-hidden">
      <div className="pointer-events-none absolute inset-0">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_20%_18%,rgba(34,211,238,0.18),transparent_28%),radial-gradient(circle_at_82%_22%,rgba(59,130,246,0.22),transparent_24%),radial-gradient(circle_at_50%_78%,rgba(16,185,129,0.12),transparent_22%),linear-gradient(135deg,#02101f_0%,#051a2f_36%,#020816_100%)]" />
        <div className="absolute inset-y-0 left-[8%] w-px bg-white/10" />
        <div className="absolute inset-y-0 right-[11%] w-px bg-white/10" />
        <div className="absolute left-[-12rem] top-[8%] h-80 w-80 rounded-full bg-cyan-400/20 blur-3xl" />
        <div className="absolute right-[-8rem] top-[18%] h-96 w-96 rounded-full bg-blue-500/20 blur-3xl" />
        <div className="absolute bottom-[-10rem] left-1/3 h-96 w-96 rounded-full bg-emerald-400/10 blur-3xl" />
      </div>

      <div className="relative flex min-h-screen w-full items-stretch p-3 sm:p-4 lg:h-full lg:min-h-0 lg:p-6">
        {successSnapshot ? (
            <div ref={successShellRef} className="flex min-h-[calc(100vh-24px)] w-full overflow-hidden rounded-[28px] border border-white/10 bg-white/[0.04] shadow-[0_30px_120px_rgba(2,6,23,0.55)] backdrop-blur-2xl sm:min-h-[calc(100vh-32px)] lg:h-full lg:min-h-0 lg:rounded-[36px]">
              <div
                ref={successContentRef}
                className={`grid h-full w-full animate-[fadeIn_0.26s_ease-out] ${
                  successUltraCompactMode ? 'gap-3 px-2 py-2 sm:px-3 sm:py-3' : 'gap-3 px-2 py-2 sm:px-3 sm:py-3 lg:px-3 lg:py-3'
                } ${portraitViewport ? 'lg:grid-cols-1' : 'lg:grid-cols-[1.18fr_0.82fr] lg:items-stretch'} lg:gap-3`}
                style={{
                  transform: `scale(${successScale})`,
                  transformOrigin: 'top left',
                  width: successScale < 1 ? `${100 / successScale}%` : '100%',
                }}
              >
                <section className={`relative flex min-h-0 flex-col overflow-hidden rounded-[28px] border border-white/10 bg-white/[0.05] shadow-[0_30px_120px_rgba(2,6,23,0.55)] backdrop-blur-2xl ${successUltraCompactMode ? 'p-4 sm:p-5 lg:rounded-[32px] lg:p-4' : successDenseMode ? 'p-4 sm:p-5 lg:rounded-[36px] lg:p-4' : 'p-4 sm:p-5 lg:rounded-[36px] lg:p-5'}`}>
                  <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top_left,rgba(34,211,238,0.16),transparent_28%),radial-gradient(circle_at_bottom_right,rgba(59,130,246,0.12),transparent_24%)]" />
                  <div className="relative inline-flex w-fit items-center gap-2 rounded-full border border-cyan-300/20 bg-white/8 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-cyan-100 backdrop-blur-md">
                    <span className="inline-flex h-2 w-2 rounded-full bg-emerald-300 shadow-[0_0_12px_rgba(110,231,183,0.9)]" />
                    Compra concluída
                  </div>
                  <h1
                    className={`relative max-w-[16ch] font-black leading-[0.92] text-white ${successUltraCompactMode ? 'mt-2 text-[clamp(1.7rem,3vw,2.5rem)]' : successDenseMode ? 'mt-3 text-[clamp(1.72rem,3.15vw,2.6rem)]' : successCompactMode ? 'mt-3 text-[clamp(1.85rem,3.4vw,2.9rem)]' : 'mt-3 text-[clamp(2rem,4vw,3.3rem)]'}`}
                    style={{ textWrap: 'balance' }}
                  >
                    Tudo certo,
                    <span className="bg-gradient-to-r from-emerald-200 via-cyan-100 to-white bg-clip-text text-transparent">
                      {' '}sua compra foi aprovada.
                    </span>
                  </h1>
                  <p className={`relative max-w-[42rem] leading-relaxed text-slate-300 ${successMinimalTextMode ? 'hidden' : successUltraCompactMode ? 'mt-2 line-clamp-3 text-[0.82rem]' : successDenseMode ? 'mt-2 line-clamp-2 text-[0.86rem]' : successCompactMode ? 'mt-3 line-clamp-3 text-[0.88rem]' : compactIntroCopy ? 'mt-3 text-[0.94rem]' : 'mt-4 text-[clamp(0.92rem,1.1vw,1rem)]'}`}>
                    Pagamento aprovado, ingressos liberados e comprovantes em preparação. Falta só um instante para voltarmos à tela inicial.
                  </p>

                  <div className={`relative ${successUltraCompactMode ? 'mt-3 gap-2.5' : successDenseMode ? 'mt-3 gap-2.5' : 'mt-4 gap-3'} grid ${compactKpiCards ? 'sm:grid-cols-1' : 'sm:grid-cols-2'}`}>
                    <div className={`rounded-[22px] border border-white/10 bg-[linear-gradient(135deg,rgba(255,255,255,0.08),rgba(255,255,255,0.03))] shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] backdrop-blur-md ${successUltraCompactMode ? 'px-3.5 py-2.5' : successDenseMode ? 'px-3.5 py-2.5' : 'px-4 py-3'}`}>
                      <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-400">Entradas liberadas</p>
                      <p className={`mt-1.5 font-black text-white ${successUltraCompactMode ? 'text-[1.9rem]' : 'text-2xl sm:text-3xl'}`}>{successSnapshot.entriesCount}</p>
                    </div>
                    <div className={`rounded-[22px] border border-emerald-300/20 bg-[linear-gradient(135deg,rgba(16,185,129,0.16),rgba(34,211,238,0.10))] shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] backdrop-blur-md ${successUltraCompactMode ? 'px-3.5 py-2.5' : successDenseMode ? 'px-3.5 py-2.5' : 'px-4 py-3'}`}>
                      <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-emerald-100/80">Pagamento aprovado</p>
                      <p className={`mt-1.5 font-black text-emerald-50 ${successUltraCompactMode ? 'text-[1.45rem]' : 'text-xl sm:text-2xl'}`}>{successSnapshot.paymentMethodLabel}</p>
                    </div>
                  </div>

                  <div className={`relative ${successUltraCompactMode ? 'mt-3' : successDenseMode ? 'mt-3' : 'mt-4'} flex-1 min-h-0 overflow-hidden rounded-[26px] border border-white/10 bg-slate-950/40 shadow-[0_24px_80px_rgba(2,6,23,0.34)]`}>
                    <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_left,rgba(34,211,238,0.16),transparent_28%),radial-gradient(circle_at_bottom_right,rgba(59,130,246,0.10),transparent_24%)]" />
                    <div className="relative flex h-full min-h-0 flex-col p-3 sm:p-4">
                      <div
                        className={`grid min-h-0 ${successUltraCompactGalleryMode ? 'gap-2' : successCompactGalleryMode ? 'gap-2.5' : 'gap-3'} ${
                          successSingleItemMode ? singleCardShellClass : ''
                        } ${successCompactGalleryMode || lowViewportHeight ? 'overflow-y-auto pr-1' : 'xl:overflow-y-auto xl:pr-1'}`}
                        style={
                          successSingleItemMode
                            ? undefined
                            : {
                                gridTemplateColumns: `repeat(auto-fit, minmax(${successUltraCompactGalleryMode || lowViewportHeight ? '152px' : '168px'}, 1fr))`,
                              }
                        }
                      >
                        {successGalleryItems.map((item, index) => (
                          <div
                            key={`${item.name}-success-thumb-${index}`}
                            className={`relative overflow-hidden rounded-[20px] border border-white/10 bg-slate-950/35 p-2 text-left shadow-[0_16px_38px_rgba(2,6,23,0.22)] ${
                              successSingleItemMode ? 'sm:p-3 lg:p-4' : ''
                            } ${successSingleItemMode && fullHdViewport ? 'shadow-[0_24px_64px_rgba(2,6,23,0.28)]' : ''}`}
                          >
                            <div className="relative overflow-hidden rounded-[16px] border border-white/10 bg-slate-950/55">
                              {item.imageUrl ? (
                                <img
                                  src={item.imageUrl}
                                  alt={item.name}
                                  className={`${
                                    successSingleItemMode
                                      ? oneItemPreviewHeight
                                      : successUltraCompactGalleryMode
                                        ? 'h-[4.5rem] sm:h-20 xl:h-[4.4rem] 2xl:h-[4.8rem]'
                                        : successCompactGalleryMode
                                          ? 'h-20 sm:h-24 xl:h-20 2xl:h-24'
                                          : 'h-24 sm:h-28 xl:h-24 2xl:h-32'
                                  } w-full ${(item.imageFit || 'CONTAIN') === 'COVER' ? 'object-cover' : 'object-contain'} object-center bg-slate-950/45`}
                                />
                              ) : (
                                <div
                                  className={`flex ${
                                    successSingleItemMode
                                      ? oneItemPreviewHeight
                                      : successUltraCompactGalleryMode
                                        ? 'h-[4.5rem] sm:h-20 xl:h-[4.4rem] 2xl:h-[4.8rem]'
                                        : successCompactGalleryMode
                                          ? 'h-20 sm:h-24 xl:h-20 2xl:h-24'
                                          : 'h-24 sm:h-28 xl:h-24 2xl:h-32'
                                  } w-full items-end bg-gradient-to-br ${TICKET_ART[index % TICKET_ART.length]} ${successSingleItemMode ? 'p-5 sm:p-6' : 'p-3'}`}
                                >
                                  <p className={`${successSingleItemMode ? 'text-sm sm:text-base tracking-[0.18em]' : 'text-[10px] sm:text-[11px] tracking-[0.08em]'} font-black uppercase text-white/90`}>
                                    Aquário
                                  </p>
                                </div>
                              )}
                              <div className={`absolute right-2 top-2 rounded-full border border-cyan-300/20 bg-slate-950/75 text-[10px] font-black uppercase tracking-[0.08em] text-cyan-100 backdrop-blur-sm ${successSingleItemMode ? 'px-3 py-2 text-xs sm:right-3 sm:top-3 sm:px-4 sm:py-2.5 sm:text-sm' : 'px-2 py-1'}`}>
                                {item.entriesTotal}
                              </div>
                            </div>
                            <div className={`mt-2 px-1 pb-1 ${successSingleItemMode ? 'sm:px-2 sm:pb-2' : ''}`}>
                              <p className={`${successSingleItemMode ? singleCardTitleClass : successUltraCompactGalleryMode ? 'line-clamp-2 text-[11px] sm:text-xs xl:text-[11px]' : successCompactGalleryMode ? 'line-clamp-1 text-xs sm:text-sm' : 'line-clamp-2 text-sm sm:text-sm xl:text-sm 2xl:text-base'} font-black leading-tight text-white`}>
                                {item.name}
                              </p>
                              <div className="mt-1.5">
                                <span className={`${successSingleItemMode ? singleCardPriceClass : successUltraCompactGalleryMode ? 'px-2 py-0.5 text-[10px]' : 'px-2.5 py-1 text-[11px] sm:text-sm'} inline-flex rounded-full border border-emerald-300/20 bg-[linear-gradient(135deg,rgba(16,185,129,0.18),rgba(34,211,238,0.14))] font-black text-emerald-100 shadow-[0_10px_24px_rgba(16,185,129,0.12)]`}>
                                  {formatMoney(item.subtotal)}
                                </span>
                              </div>
                              <div className={`mt-2 flex flex-wrap gap-1.5 ${successSingleItemMode ? 'sm:mt-3 sm:gap-2' : ''}`}>
                                <span className={`rounded-full border border-white/10 bg-white/[0.06] font-semibold uppercase tracking-[0.08em] text-slate-200 ${successSingleItemMode ? 'px-3 py-1 text-xs sm:px-4 sm:py-1.5 sm:text-sm' : successUltraCompactGalleryMode ? 'px-2 py-0.5 text-[9px]' : 'px-2 py-0.5 text-[10px]'}`}>
                                  {item.quantity} un.
                                </span>
                                <span className={`rounded-full border border-cyan-300/20 bg-[linear-gradient(135deg,rgba(34,211,238,0.18),rgba(59,130,246,0.14))] font-black uppercase tracking-[0.08em] text-cyan-50 shadow-[0_10px_24px_rgba(34,211,238,0.12)] ${successSingleItemMode ? 'px-3 py-1 text-xs sm:px-4 sm:py-1.5 sm:text-sm' : successUltraCompactGalleryMode ? 'px-2 py-0.5 text-[9px]' : 'px-2 py-0.5 text-[10px]'}`}>
                                  {item.entriesTotal} entr.
                                </span>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </section>

                <aside className={`flex min-h-0 flex-col overflow-hidden rounded-[28px] border border-white/10 bg-[linear-gradient(180deg,rgba(255,255,255,0.08),rgba(255,255,255,0.03))] shadow-[0_30px_120px_rgba(2,6,23,0.55)] backdrop-blur-2xl ${successUltraCompactMode ? 'p-4 sm:p-5 lg:rounded-[32px] lg:p-4' : successDenseMode ? 'p-4 sm:p-5 lg:rounded-[36px] lg:p-3.5' : 'p-4 sm:p-5 lg:rounded-[36px] lg:p-4'}`}>
                  <div className="inline-flex w-fit items-center gap-2 rounded-full border border-emerald-300/20 bg-emerald-400/10 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-emerald-100">
                    <span className="inline-flex h-2 w-2 rounded-full bg-emerald-300 shadow-[0_0_12px_rgba(110,231,183,0.9)]" />
                    Aprovação final
                  </div>
                  <h2 className={`font-black leading-[0.95] text-white ${successUltraCompactMode ? 'mt-2 text-[clamp(1.55rem,2.8vw,2.35rem)]' : successDenseMode ? 'mt-2 text-[clamp(1.7rem,3vw,2.6rem)]' : successCompactMode ? 'mt-3 text-[clamp(1.9rem,3.5vw,3.1rem)]' : 'mt-3 text-[clamp(2.05rem,3.9vw,3.8rem)]'}`}>
                    Pedido confirmado.
                  </h2>
                  <p className={`max-w-xl leading-relaxed text-slate-300 ${successUltraCompactMode ? 'mt-2 line-clamp-2 text-[0.8rem]' : successDenseMode ? 'mt-2 line-clamp-2 text-[0.84rem]' : successCompactMode ? 'mt-3 line-clamp-3 text-[0.9rem]' : 'mt-3 text-[clamp(0.9rem,1.1vw,0.98rem)]'}`}>
                    O caixa já encerrou a venda. Agora estamos só concluindo a emissão dos ingressos e comprovantes.
                  </p>

                  <div className={`rounded-[24px] border border-emerald-300/25 bg-[linear-gradient(180deg,rgba(16,185,129,0.18),rgba(6,78,59,0.18))] px-4 text-center shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] sm:rounded-[30px] ${successUltraCompactMode ? 'mt-2.5 py-2.5 sm:px-4 sm:py-3' : successDenseMode ? 'mt-3 py-2.5 sm:px-4 sm:py-3' : successCompactMode ? 'mt-3 py-3 sm:px-5 sm:py-3.5' : 'mt-4 py-4 sm:px-6 sm:py-5'}`}>
                    <p className="text-xs font-semibold uppercase tracking-[0.24em] text-emerald-100 sm:tracking-[0.3em]">Total aprovado</p>
                    <p className={`font-black leading-none text-white ${successUltraCompactMode ? 'mt-2 text-[clamp(2rem,3.2vw,2.7rem)]' : successDenseMode ? 'mt-2 text-[clamp(2.15rem,3.5vw,3rem)]' : successCompactMode ? 'mt-3 text-[clamp(2.45rem,3.8vw,3.4rem)]' : 'mt-3 text-[clamp(2.8rem,4.5vw,4.2rem)]'}`}>
                      {formatMoney(successSnapshot.total)}
                    </p>
                  </div>

                  {successDenseMode ? (
                    <>
                      <div className="mt-3 grid gap-2.5 sm:grid-cols-[1fr_auto]">
                        <div className="rounded-[22px] border border-white/10 bg-white/[0.05] px-3.5 py-3">
                          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-slate-400">Pagamento</p>
                          <p className="mt-1 font-black text-cyan-100 text-[1.35rem]">{successSnapshot.paymentMethodLabel}</p>
                        </div>
                        <div className="rounded-[22px] border border-white/10 bg-white/[0.05] px-3.5 py-3 min-w-[7rem]">
                          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-slate-400">Entradas</p>
                          <p className="mt-1 font-black text-white text-[1.35rem]">{successSnapshot.entriesCount}</p>
                        </div>
                      </div>

                      <div className="mt-2.5 rounded-[22px] border border-white/10 bg-white/[0.04] px-3.5 py-3">
                        <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-slate-400">Resumo final</p>
                        <p className="mt-1.5 text-[0.88rem] leading-relaxed text-slate-200 line-clamp-2">
                          {successSnapshot.itemName}. Ingressos e comprovantes estão sendo liberados para finalizar a operação.
                        </p>
                      </div>
                    </>
                  ) : (
                    <>
                      <div className={`grid gap-3 sm:grid-cols-2 ${successUltraCompactMode ? 'mt-3' : successCompactMode ? 'mt-3' : 'mt-4'}`}>
                        <div className={`rounded-[24px] border border-white/10 bg-white/[0.05] ${successUltraCompactMode ? 'p-3' : successCompactMode ? 'p-3.5' : 'p-4'}`}>
                          <p className="text-xs font-semibold uppercase tracking-[0.22em] text-slate-400">Forma de pagamento</p>
                          <p className={`mt-2 font-black text-cyan-100 ${successUltraCompactMode ? 'text-[1.45rem]' : successCompactMode ? 'text-[1.65rem]' : 'text-xl sm:text-2xl'}`}>{successSnapshot.paymentMethodLabel}</p>
                        </div>
                        <div className={`rounded-[24px] border border-white/10 bg-white/[0.05] ${successUltraCompactMode ? 'p-3' : successCompactMode ? 'p-3.5' : 'p-4'}`}>
                          <p className="text-xs font-semibold uppercase tracking-[0.22em] text-slate-400">Entradas</p>
                          <p className={`mt-2 font-black text-white ${successUltraCompactMode ? 'text-[1.45rem]' : successCompactMode ? 'text-[1.65rem]' : 'text-xl sm:text-2xl'}`}>{successSnapshot.entriesCount}</p>
                        </div>
                      </div>

                      <div className={`rounded-[24px] border border-white/10 bg-white/[0.04] ${successUltraCompactMode ? 'mt-3 p-3' : successCompactMode ? 'mt-3 p-3' : 'mt-4 p-4'}`}>
                        <p className="text-xs font-semibold uppercase tracking-[0.22em] text-slate-400">Próximo passo</p>
                        <p className={`mt-2 leading-relaxed text-slate-300 ${successUltraCompactMode ? 'text-[0.9rem]' : 'text-sm'}`}>
                          Aguarde só um instante. Em seguida, a tela será atualizada para receber o próximo pedido.
                        </p>
                      </div>

                      <div className={`rounded-[24px] border border-white/10 bg-white/[0.05] ${successUltraCompactMode ? 'mt-3 p-3' : successCompactMode ? 'mt-3 p-3' : 'mt-4 p-4'}`}>
                        <p className="text-xs font-semibold uppercase tracking-[0.22em] text-slate-400">Ingresso em destaque</p>
                        <p className={`mt-2 line-clamp-2 font-black leading-tight text-white ${successUltraCompactMode ? 'text-[0.98rem]' : successCompactMode ? 'text-[1.05rem]' : 'text-lg'}`}>
                          {successSnapshot.itemName}
                        </p>
                      </div>
                    </>
                  )}

                  <div className={`flex items-center gap-3 rounded-[24px] border border-emerald-300/20 bg-emerald-400/10 ${successUltraCompactMode ? 'mt-2.5 p-3' : successDenseMode ? 'mt-2.5 p-3' : successCompactMode ? 'mt-3 p-3' : 'mt-4 p-4'}`}>
                    <div className={`${successDenseMode ? 'h-10 w-10 text-xl' : 'h-12 w-12 text-2xl'} flex shrink-0 items-center justify-center rounded-full border border-emerald-200/25 bg-white/10 font-black text-emerald-100`}>
                      ✓
                    </div>
                    <div>
                      <p className="text-sm font-bold text-white">Compra liberada</p>
                      <p className={`${successDenseMode ? 'mt-0.5 text-[0.84rem]' : 'mt-1 text-sm'} leading-relaxed text-emerald-50/90`}>
                        Tudo certo. Em instantes, a tela será atualizada para o próximo pedido.
                      </p>
                    </div>
                  </div>
                </aside>
              </div>
            </div>
        ) : pixSnapshot ? (
          <div className={`flex w-full flex-col gap-3 lg:h-full ${pixCompactMode ? 'lg:gap-3' : 'lg:flex-row lg:items-stretch lg:gap-6'}`}>
            <section className={`relative flex min-h-[28rem] flex-col overflow-hidden rounded-[28px] border border-white/10 bg-white/[0.05] p-4 shadow-[0_30px_120px_rgba(2,6,23,0.55)] backdrop-blur-2xl transition-all duration-500 animate-[fadeIn_0.32s_cubic-bezier(0.22,1,0.36,1)] sm:p-6 lg:min-h-0 lg:rounded-[36px] ${pixCompactMode ? 'lg:p-5' : 'lg:h-full lg:flex-[1.08] lg:p-8'}`}>
              <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top_left,rgba(34,211,238,0.16),transparent_26%),radial-gradient(circle_at_bottom_right,rgba(59,130,246,0.16),transparent_22%)]" />
              <div className="pointer-events-none absolute left-[-6rem] top-10 h-40 w-40 rounded-full bg-cyan-300/10 blur-3xl" />
              <div className="pointer-events-none absolute bottom-[-5rem] right-[-4rem] h-52 w-52 rounded-full bg-blue-400/10 blur-3xl" />
              <div className="relative">
                <p className="text-xs font-semibold uppercase tracking-[0.26em] text-cyan-200 sm:text-sm sm:tracking-[0.34em]">Pagamento instantâneo</p>
                <h1 className={`mt-3 font-black leading-[0.9] text-white sm:mt-4 ${pixCompactMode ? 'text-3xl sm:text-4xl xl:text-5xl' : 'text-3xl sm:text-5xl xl:text-7xl'}`}>
                  Escaneie o PIX
                  <span className="block bg-gradient-to-r from-cyan-200 via-sky-100 to-white bg-clip-text text-transparent">
                    e finalize em segundos.
                  </span>
                </h1>
                <p className={`mt-4 max-w-xl leading-relaxed text-slate-300 sm:mt-5 ${pixCompactMode ? 'text-sm sm:text-base xl:text-lg' : 'text-sm sm:text-lg xl:text-xl'}`}>
                  Escaneie o QR Code e conclua o pagamento em segundos.
                </p>
              </div>

              <div className="relative mt-5 flex flex-1 items-center justify-center sm:mt-8">
                <div className={`rounded-[24px] border border-cyan-300/20 bg-white/[0.08] p-3 shadow-[0_24px_80px_rgba(2,6,23,0.32)] transition-all duration-500 sm:rounded-[34px] sm:p-6 ${pixApproved ? 'scale-[0.98] opacity-70' : 'animate-[pulse_3.6s_ease-in-out_infinite]'}`}>
                  {activePixSnapshot.qrCodeBase64 ? (
                    <img
                      src={activePixSnapshot.qrCodeBase64}
                      alt="QR Code PIX"
                      className={`${pixCompactMode ? 'h-[14rem] w-[14rem] sm:h-[18rem] sm:w-[18rem] xl:h-[20rem] xl:w-[20rem]' : 'h-[16rem] w-[16rem] sm:h-[24rem] sm:w-[24rem]'} rounded-[20px] border border-white/10 bg-white p-3 shadow-[0_16px_40px_rgba(6,182,212,0.12)] sm:rounded-[28px] sm:p-4 ${pixApproved ? 'scale-[0.98] opacity-60 transition duration-300' : ''}`}
                    />
                  ) : (
                    <div className={`flex items-center justify-center rounded-[20px] border border-white/10 bg-white text-base font-semibold text-cyan-900 sm:rounded-[28px] ${pixCompactMode ? 'h-[14rem] w-[14rem] sm:h-[18rem] sm:w-[18rem] sm:text-base xl:h-[20rem] xl:w-[20rem]' : 'h-[16rem] w-[16rem] sm:h-[24rem] sm:w-[24rem] sm:text-lg'}`}>
                      Gerando QR Code...
                    </div>
                  )}
                </div>

                {pixApproved ? (
                  <div className="absolute inset-0 flex items-center justify-center">
                    <div className="rounded-[24px] border border-emerald-300/30 bg-[linear-gradient(180deg,rgba(16,185,129,0.94),rgba(5,150,105,0.92))] px-6 py-6 text-center text-white shadow-[0_30px_80px_rgba(16,185,129,0.28)] animate-[fadeIn_0.35s_ease-out] sm:rounded-[30px] sm:px-10 sm:py-8">
                      <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full border border-white/20 bg-white/15 text-3xl font-black sm:h-20 sm:w-20 sm:text-5xl">
                        ✓
                      </div>
                      <p className="mt-4 text-xs font-semibold uppercase tracking-[0.22em] text-emerald-50 sm:mt-5 sm:text-sm sm:tracking-[0.28em]">
                        {pixApprovedTitle}
                      </p>
                      <p className="mt-3 text-2xl font-black leading-none sm:text-4xl">
                        {pixApprovedHeadline}
                      </p>
                      <p className="mt-3 text-sm text-emerald-50/90 sm:text-base">
                        {pixApprovedDescription}
                      </p>
                    </div>
                  </div>
                ) : null}
              </div>
            </section>

            <aside className={`flex flex-col overflow-hidden rounded-[28px] border border-white/10 bg-[linear-gradient(180deg,rgba(255,255,255,0.08),rgba(255,255,255,0.03))] p-4 shadow-[0_30px_120px_rgba(2,6,23,0.55)] backdrop-blur-2xl transition-all duration-500 sm:p-6 lg:min-h-0 lg:rounded-[36px] ${pixCompactMode ? 'lg:p-5' : 'lg:h-full lg:flex-[0.92]'}`}>
              <div className="inline-flex w-fit items-center gap-2 rounded-full border border-cyan-300/20 bg-cyan-400/10 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-cyan-100">
                <span className="inline-flex h-2 w-2 rounded-full bg-cyan-300 shadow-[0_0_12px_rgba(103,232,249,0.85)]" />
                Pagamento PIX
              </div>
              <h2 className={`mt-3 font-black leading-[0.95] text-white ${pixCompactMode ? 'text-2xl sm:text-3xl xl:text-4xl' : 'text-2xl sm:text-4xl xl:text-5xl'}`}>
                Pagamento ao vivo.
              </h2>
              <p className={`mt-3 max-w-xl leading-relaxed text-slate-300 ${pixCompactMode ? 'text-[0.92rem]' : 'text-sm sm:text-base'}`}>
                Assim que o banco confirmar, a compra avança automaticamente.
              </p>

              <div className="mt-5 rounded-[24px] border border-emerald-300/25 bg-[linear-gradient(180deg,rgba(16,185,129,0.18),rgba(6,78,59,0.18))] px-4 py-5 text-center shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] sm:mt-6 sm:rounded-[30px] sm:px-6 sm:py-7">
                <p className="text-xs font-semibold uppercase tracking-[0.24em] text-emerald-100 sm:tracking-[0.3em]">Total a pagar</p>
                <p className={`mt-3 font-black leading-none text-white sm:mt-4 ${pixCompactMode ? 'text-4xl sm:text-5xl xl:text-6xl' : 'text-4xl sm:text-6xl xl:text-7xl'}`}>{formatMoney(activePixSnapshot.amount)}</p>
              </div>

              <div className={`mt-5 grid ${pixCompactMode ? 'gap-2.5' : 'gap-3'}`}>
                <div className="rounded-[24px] border border-white/10 bg-white/[0.05] p-4">
                  <p className="text-xs font-semibold uppercase tracking-[0.22em] text-slate-400">Titular do pedido</p>
                  <p className="mt-2 text-2xl font-black text-white">Pagamento em andamento</p>
                  <p className="mt-2 text-sm text-slate-300">
                    O QR Code aparece aqui e no caixa ao mesmo tempo.
                  </p>
                </div>
                {snapshot ? (
                  <div className="rounded-[24px] border border-white/10 bg-white/[0.05] p-4">
                    <p className="text-xs font-semibold uppercase tracking-[0.22em] text-slate-400">Resumo do pedido</p>
                    <div className="mt-3 space-y-2">
                      {snapshot.items.slice(0, 3).map((item) => (
                        <div key={`${item.name}-${item.quantity}-${item.subtotal}`} className="flex items-center justify-between gap-3 text-sm">
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-white">{item.name}</p>
                            <p className="text-slate-400">
                              {item.quantity} unidade(s)
                              {item.ticketsPerUnit > 1 ? ` • ${item.entriesTotal} entradas` : ` • ${item.quantity} entrada(s)`}
                            </p>
                          </div>
                          <p className="shrink-0 font-black text-cyan-100">{formatMoney(item.subtotal)}</p>
                        </div>
                      ))}
                      {snapshot.items.length > 3 ? (
                        <p className="pt-1 text-xs font-semibold uppercase tracking-[0.18em] text-cyan-100">
                          +{snapshot.items.length - 3} item(ns) no resumo completo
                        </p>
                      ) : null}
                    </div>
                  </div>
                ) : null}
                <div className="rounded-[24px] border border-white/10 bg-white/[0.05] p-4">
                  <p className="text-xs font-semibold uppercase tracking-[0.22em] text-slate-400">Tempo restante</p>
                  <p className="mt-2 text-3xl font-black text-cyan-100">{formatTime(activePixSnapshot.timeRemaining)}</p>
                </div>
                {activePixSnapshot.qrCodeText ? (
                  <div className="rounded-[24px] border border-white/10 bg-white/[0.05] p-4">
                    <p className="text-xs font-semibold uppercase tracking-[0.22em] text-slate-400">Código PIX</p>
                    <p className="mt-2 break-all font-mono text-sm leading-relaxed text-slate-200">{activePixSnapshot.qrCodeText}</p>
                  </div>
                ) : null}
                <div className="rounded-[24px] border border-cyan-300/20 bg-cyan-400/10 p-4">
                  <p className="text-xs font-semibold uppercase tracking-[0.22em] text-cyan-100">Status</p>
                  <p className="mt-2 text-base font-bold leading-relaxed text-cyan-50">{activePixSnapshot.message}</p>
                </div>
              </div>

              <div className="mt-4 rounded-[24px] border border-white/10 bg-white/[0.05] p-4 lg:mt-auto">
                <p className="text-xs font-semibold uppercase tracking-[0.22em] text-slate-400">Próximo passo</p>
                <p className="mt-2 text-base leading-relaxed text-slate-300">
                  Abra o aplicativo do banco, escaneie o QR Code e aguarde. A tela avançará sozinha quando o pagamento for confirmado.
                </p>
              </div>
            </aside>
          </div>
        ) : confirmationSubmitting && snapshot ? (
          <div className="flex min-h-[calc(100vh-24px)] w-full rounded-[28px] border border-white/10 bg-white/[0.04] shadow-[0_30px_120px_rgba(2,6,23,0.55)] backdrop-blur-2xl sm:min-h-[calc(100vh-32px)] lg:h-full lg:min-h-0 lg:rounded-[36px]">
            <div className="grid h-full w-full animate-[fadeIn_0.24s_ease-out] gap-3 p-3 sm:p-4 lg:grid-cols-[1.02fr_0.98fr] lg:gap-4 lg:p-5">
              <section className="relative overflow-hidden rounded-[28px] border border-white/10 bg-[linear-gradient(160deg,rgba(6,23,44,0.92),rgba(7,16,30,0.82))] shadow-[0_30px_120px_rgba(2,6,23,0.4)] backdrop-blur-2xl">
                {snapshot.items[0]?.imageUrl ? (
                  <img
                    src={snapshot.items[0].imageUrl}
                    alt={snapshot.items[0].name}
                    className="absolute inset-0 h-full w-full object-cover object-center opacity-70"
                  />
                ) : null}
                <div className="absolute inset-0 bg-[linear-gradient(120deg,rgba(2,8,22,0.9)_0%,rgba(2,8,22,0.66)_45%,rgba(2,8,22,0.82)_100%)]" />
                <div className="absolute left-[-5rem] top-[-4rem] h-40 w-40 rounded-full bg-cyan-400/20 blur-3xl" />
                <div className="absolute bottom-[-6rem] right-[-4rem] h-56 w-56 rounded-full bg-emerald-400/12 blur-3xl" />
                <div className="relative flex h-full min-h-[20rem] flex-col justify-between p-5 sm:p-7">
                  <div>
                    <div className="inline-flex items-center gap-2 rounded-full border border-cyan-300/20 bg-white/8 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-cyan-100 backdrop-blur-md">
                      <span className="inline-flex h-2 w-2 rounded-full bg-emerald-300 shadow-[0_0_12px_rgba(110,231,183,0.9)]" />
                      Pedido confirmado
                    </div>
                    <h1 className="mt-4 text-[clamp(2.2rem,4vw,4.4rem)] font-black leading-[0.92] text-white">
                      Estamos
                      <span className="block bg-gradient-to-r from-white via-cyan-100 to-emerald-100 bg-clip-text text-transparent">
                        finalizando sua compra.
                      </span>
                    </h1>
                    <p className="mt-4 max-w-xl text-sm leading-relaxed text-slate-200 sm:text-base">
                      Recebemos a confirmação e já estamos preparando os ingressos, comprovantes e a próxima etapa da experiência.
                    </p>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-[1.1fr_0.9fr]">
                    <div className="rounded-[24px] border border-white/10 bg-slate-950/35 p-4 backdrop-blur-md">
                      <div className="flex items-center gap-3">
                        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-cyan-300/25 bg-cyan-400/12">
                          <div className="h-5 w-5 animate-spin rounded-full border-2 border-cyan-100/40 border-t-cyan-100" />
                        </div>
                        <div>
                          <p className="text-sm font-black text-white">Processando pedido</p>
                          <p className="mt-1 text-sm text-slate-300">
                            Em instantes, esta tela seguirá automaticamente para a próxima etapa.
                          </p>
                        </div>
                      </div>
                    </div>
                    <div className="rounded-[24px] border border-emerald-300/20 bg-[linear-gradient(180deg,rgba(16,185,129,0.18),rgba(6,78,59,0.14))] p-4">
                      <p className="text-xs font-semibold uppercase tracking-[0.22em] text-emerald-100">Próximo passo</p>
                      <p className="mt-2 text-sm font-semibold leading-relaxed text-emerald-50">
                        {snapshot.paymentMethodLabel.toUpperCase().includes('PIX')
                          ? 'Vamos exibir o pagamento PIX para concluir a compra.'
                          : 'Vamos liberar a tela final de compra concluída.'}
                      </p>
                    </div>
                  </div>
                </div>
              </section>

              <aside className="flex min-h-0 flex-col gap-3 rounded-[28px] border border-white/10 bg-[linear-gradient(180deg,rgba(255,255,255,0.08),rgba(255,255,255,0.03))] p-4 shadow-[0_30px_120px_rgba(2,6,23,0.55)] backdrop-blur-2xl lg:rounded-[36px]">
                <div className="rounded-[24px] border border-emerald-300/25 bg-[linear-gradient(180deg,rgba(16,185,129,0.18),rgba(6,78,59,0.18))] px-4 py-5 text-center">
                  <p className="text-xs font-semibold uppercase tracking-[0.24em] text-emerald-100">Total confirmado</p>
                  <p className="mt-3 text-[clamp(2.5rem,4vw,4.4rem)] font-black leading-none text-white">{formatMoney(snapshot.total)}</p>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="rounded-[24px] border border-white/10 bg-white/[0.05] p-4">
                    <p className="text-xs font-semibold uppercase tracking-[0.22em] text-slate-400">Pagamento</p>
                    <p className="mt-2 text-xl font-black text-cyan-100">{snapshot.paymentMethodLabel}</p>
                  </div>
                  <div className="rounded-[24px] border border-white/10 bg-white/[0.05] p-4">
                    <p className="text-xs font-semibold uppercase tracking-[0.22em] text-slate-400">Entradas</p>
                    <p className="mt-2 text-xl font-black text-white">{entriesCount}</p>
                  </div>
                </div>

                <div className="rounded-[24px] border border-white/10 bg-white/[0.05] p-4">
                  <p className="text-xs font-semibold uppercase tracking-[0.22em] text-slate-400">Resumo do pedido</p>
                  <p className="mt-2 text-sm font-semibold leading-relaxed text-slate-100">
                    {snapshot.items[0]?.name}
                    {snapshot.items.length > 1 ? ` +${snapshot.items.length - 1} tipo(s)` : ''}
                  </p>
                </div>

                <div className="rounded-[24px] border border-cyan-300/20 bg-cyan-400/10 p-4">
                  <p className="text-xs font-semibold uppercase tracking-[0.22em] text-cyan-100">Status</p>
                  <p className="mt-2 text-sm leading-relaxed text-cyan-50">
                    Tudo está seguindo normalmente. Esta etapa dura só alguns instantes.
                  </p>
                </div>
              </aside>
            </div>
          </div>
        ) : !snapshot ? (
          <div className="flex min-h-[calc(100vh-24px)] w-full rounded-[28px] border border-white/10 bg-white/[0.04] shadow-[0_30px_120px_rgba(2,6,23,0.55)] backdrop-blur-2xl sm:min-h-[calc(100vh-32px)] lg:h-full lg:min-h-0 lg:rounded-[36px]">
            <div className="grid h-full w-full animate-[fadeIn_0.3s_ease-out] p-3 sm:p-4 lg:p-3">
              <section className={`relative overflow-hidden rounded-[28px] border border-white/10 bg-slate-950/40 shadow-[0_30px_120px_rgba(2,6,23,0.42)] backdrop-blur-2xl lg:h-full lg:min-h-0 lg:rounded-[36px] ${waitingUltraCompactMode ? 'min-h-[15rem]' : waitingCompactMode ? 'min-h-[18rem]' : 'min-h-[24rem]'}`}>
                <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_left,rgba(34,211,238,0.16),transparent_22%),radial-gradient(circle_at_bottom_right,rgba(16,185,129,0.12),transparent_24%),linear-gradient(180deg,rgba(2,8,22,0.08),rgba(2,8,22,0.48))]" />
                {activeWaitingMedia?.type === 'video' && !shouldUseStaticWaitingMedia ? (
                  <video
                    key={`${activeWaitingMedia.src}_${waitingMediaIndex}_${waitingVideoRenderToken}`}
                    ref={waitingVideoRef}
                    className="absolute inset-0 h-full w-full object-cover object-center"
                    autoPlay
                    muted
                    loop
                    playsInline
                    preload="auto"
                    poster={activeWaitingMedia.poster}
                    onError={() => {
                      if (waitingMediaItems.length > 1) {
                        setWaitingMediaIndex((prev) => (prev + 1) % waitingMediaItems.length);
                        setWaitingVideoRenderToken((prev) => prev + 1);
                        return;
                      }
                      setForceStaticWaitingFallback(true);
                    }}
                    onStalled={() => {
                      setWaitingVideoRenderToken((prev) => prev + 1);
                    }}
                    onWaiting={() => {
                      const video = waitingVideoRef.current;
                      if (!video) return;
                      if (video.readyState >= 2) {
                        const attempt = video.play();
                        if (attempt && typeof attempt.catch === 'function') {
                          attempt.catch(() => undefined);
                        }
                      }
                    }}
                  >
                    <source src={activeWaitingMedia.src} type="video/mp4" />
                  </video>
                ) : (
                  <img
                    src={activeWaitingMedia?.type === 'video' ? (activeWaitingMedia.poster || activeWaitingMedia.src) : activeWaitingMedia.src}
                    alt={activeWaitingMedia.title}
                    className="absolute inset-0 h-full w-full object-cover object-center"
                  />
                )}
                <div className="absolute inset-0 bg-[linear-gradient(90deg,rgba(2,8,22,0.88)_0%,rgba(2,8,22,0.62)_34%,rgba(2,8,22,0.28)_62%,rgba(2,8,22,0.76)_100%)]" />
                <div className={`relative flex h-full flex-col justify-between ${waitingUltraCompactMode ? 'p-3 sm:p-4 lg:p-4' : waitingCompactMode ? 'p-4 sm:p-5 lg:p-5' : 'p-5 sm:p-7 lg:p-8'}`}>
                  <div className={`${waitingCompactMode ? 'max-w-[21rem]' : 'max-w-[34rem]'}`}>
                    <img
                      src={buyerScreenLogo}
                      alt="Aquário de Ubatuba"
                      style={{ height: `${Math.max(18, Math.min(buyerScreenSettings.logoHeight || DEFAULT_BUYER_SCREEN_SETTINGS.logoHeight, waitingUltraCompactMode ? 32 : waitingCompactMode ? 40 : 72))}px` }}
                      className={`w-auto opacity-90 drop-shadow-[0_8px_20px_rgba(2,8,22,0.35)] ${waitingCompactMode ? 'mb-2.5' : 'mb-4 sm:mb-5'}`}
                    />
                    <p className={`font-semibold uppercase text-cyan-200 ${waitingCompactMode ? 'text-[10px] tracking-[0.22em] sm:text-[11px] sm:tracking-[0.28em]' : 'text-xs tracking-[0.32em] sm:text-sm sm:tracking-[0.38em]'}`}>
                      {buyerScreenSettings.waitingEyebrow}
                    </p>
                    <h1 className={`mt-4 font-black leading-[0.92] text-white ${waitingCompactMode ? 'text-[clamp(1.9rem,4vw,3.2rem)]' : 'text-[clamp(2.2rem,5vw,5rem)]'}`}>
                      {buyerScreenSettings.waitingTitle}
                      <span className="block bg-gradient-to-r from-white via-cyan-100 to-emerald-100 bg-clip-text text-transparent">
                        {buyerScreenSettings.waitingHighlight}
                      </span>
                    </h1>
                    <div className={`inline-flex rounded-full border border-cyan-300/20 bg-white/8 font-semibold uppercase tracking-[0.18em] text-cyan-100 backdrop-blur-md ${waitingCompactMode ? 'mt-3 px-3 py-1.5 text-[9px] sm:text-[10px]' : 'mt-5 px-4 py-2 text-[11px] sm:text-xs'}`}>
                      {buyerScreenSettings.waitingBadge}
                    </div>
                    <p className={`max-w-2xl font-black leading-[1.05] text-white drop-shadow-[0_10px_40px_rgba(34,211,238,0.12)] ${waitingCompactMode ? 'mt-3 text-[clamp(0.9rem,1.5vw,1.15rem)]' : 'mt-5 text-[clamp(1.15rem,2vw,2rem)]'}`}>
                      {buyerScreenSettings.waitingHeadline}
                    </p>
                    <p className={`max-w-xl leading-relaxed text-slate-200 ${waitingMinimalTextMode || shouldUseStaticWaitingMedia ? 'hidden' : waitingUltraCompactMode ? 'mt-2 line-clamp-2 text-[0.72rem] sm:text-xs' : waitingCompactMode ? 'mt-2.5 line-clamp-2 text-[0.8rem] sm:text-[0.86rem]' : 'mt-4 text-sm sm:text-base xl:text-lg'}`}>
                      {buyerScreenSettings.waitingDescription}
                    </p>
                  </div>
                  <div className={`mt-3 rounded-[24px] border border-white/10 bg-slate-950/38 backdrop-blur-md ${waitingUltraCompactMode ? 'p-2.5' : waitingCompactMode ? 'p-3' : 'p-4'}`}>
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className={`font-semibold uppercase tracking-[0.2em] text-cyan-200 ${waitingCompactMode ? 'text-[10px]' : 'text-[11px]'}`}>
                          {buyerScreenSettings.waitingSideEyebrow}
                        </p>
                        <p className={`mt-1 font-black text-white ${waitingCompactMode ? 'line-clamp-1 text-sm' : 'text-base'}`}>
                          {activeWaitingMedia.title}
                        </p>
                      </div>
                      <div className="shrink-0 rounded-full border border-cyan-300/20 bg-cyan-400/10 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-cyan-100">
                        {waitingMediaIndex + 1}/{waitingMediaItems.length}
                      </div>
                    </div>
                    <p className={`leading-relaxed text-slate-300 ${waitingMinimalTextMode || shouldUseStaticWaitingMedia ? 'hidden' : waitingUltraCompactMode ? 'mt-1.5 line-clamp-1 text-[0.7rem]' : waitingCompactMode ? 'mt-1.5 line-clamp-2 text-[0.78rem]' : 'mt-2 text-sm'}`}>
                      {activeWaitingMedia.caption || buyerScreenSettings.waitingSideDescription}
                    </p>

                    <div className={`mt-3 grid ${waitingCompactMode ? 'grid-cols-2 gap-2' : 'grid-cols-1 gap-3 sm:grid-cols-2'}`}>
                      {waitingMediaItems.slice(0, waitingMinimalTextMode ? 3 : waitingCompactMode ? 4 : waitingMediaItems.length).map((media, index) => (
                        <button
                          key={media.src}
                          type="button"
                          onClick={() => setWaitingMediaIndex(index)}
                          className={`flex items-center gap-2 rounded-[18px] border text-left transition ${waitingCompactMode ? 'px-2 py-2' : 'px-3 py-3'} ${
                            waitingMediaIndex === index
                              ? 'border-cyan-300/30 bg-cyan-400/12 shadow-[0_18px_40px_rgba(34,211,238,0.12)]'
                              : 'border-white/10 bg-white/[0.05] hover:bg-white/[0.08]'
                          }`}
                        >
                          <div className={`${waitingCompactMode ? 'h-9 w-12' : 'h-12 w-16'} shrink-0 overflow-hidden rounded-[12px] border border-white/10 bg-slate-950/40`}>
                            {media.type === 'image' || shouldUseStaticWaitingMedia ? (
                              <img src={media.type === 'video' ? (media.poster || media.src) : media.src} alt={media.title} className="h-full w-full object-cover object-center" />
                            ) : (
                              <video className="h-full w-full object-cover object-center" muted playsInline preload="metadata" poster={media.poster}>
                                <source src={media.src} type="video/mp4" />
                              </video>
                            )}
                          </div>
                          <div className="min-w-0">
                            <p className={`font-semibold uppercase tracking-[0.14em] text-cyan-200 ${waitingCompactMode ? 'text-[9px]' : 'text-[11px]'}`}>
                              {media.type === 'video' ? 'Vídeo' : 'Imagem'}
                            </p>
                            <p className={`mt-0.5 line-clamp-2 font-bold text-white ${waitingCompactMode ? 'text-[11px]' : 'text-sm'}`}>{media.title}</p>
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </section>
            </div>
          </div>
        ) : confirmationSubmitting && snapshot ? (
          <div className="flex min-h-[calc(100vh-24px)] w-full rounded-[28px] border border-white/10 bg-white/[0.04] shadow-[0_30px_120px_rgba(2,6,23,0.55)] backdrop-blur-2xl sm:min-h-[calc(100vh-32px)] lg:h-full lg:min-h-0 lg:rounded-[36px]">
            <div className="grid h-full w-full animate-[fadeIn_0.24s_ease-out] gap-3 p-3 sm:p-4 lg:grid-cols-[1.02fr_0.98fr] lg:gap-4 lg:p-5">
              <section className="relative overflow-hidden rounded-[28px] border border-white/10 bg-[linear-gradient(160deg,rgba(6,23,44,0.92),rgba(7,16,30,0.82))] shadow-[0_30px_120px_rgba(2,6,23,0.4)] backdrop-blur-2xl">
                {snapshot.items[0]?.imageUrl ? (
                  <img
                    src={snapshot.items[0].imageUrl}
                    alt={snapshot.items[0].name}
                    className="absolute inset-0 h-full w-full object-cover object-center opacity-70"
                  />
                ) : null}
                <div className="absolute inset-0 bg-[linear-gradient(120deg,rgba(2,8,22,0.9)_0%,rgba(2,8,22,0.66)_45%,rgba(2,8,22,0.82)_100%)]" />
                <div className="absolute left-[-5rem] top-[-4rem] h-40 w-40 rounded-full bg-cyan-400/20 blur-3xl" />
                <div className="absolute bottom-[-6rem] right-[-4rem] h-56 w-56 rounded-full bg-emerald-400/12 blur-3xl" />
                <div className="relative flex h-full min-h-[20rem] flex-col justify-between p-5 sm:p-7">
                  <div>
                    <div className="inline-flex items-center gap-2 rounded-full border border-cyan-300/20 bg-white/8 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-cyan-100 backdrop-blur-md">
                      <span className="inline-flex h-2 w-2 rounded-full bg-emerald-300 shadow-[0_0_12px_rgba(110,231,183,0.9)]" />
                      Pedido confirmado
                    </div>
                    <h1 className="mt-4 text-[clamp(2.2rem,4vw,4.4rem)] font-black leading-[0.92] text-white">
                      Estamos
                      <span className="block bg-gradient-to-r from-white via-cyan-100 to-emerald-100 bg-clip-text text-transparent">
                        finalizando sua compra.
                      </span>
                    </h1>
                    <p className="mt-4 max-w-xl text-sm leading-relaxed text-slate-200 sm:text-base">
                      Recebemos a confirmação e já estamos preparando os ingressos, comprovantes e a próxima etapa da experiência.
                    </p>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-[1.1fr_0.9fr]">
                    <div className="rounded-[24px] border border-white/10 bg-slate-950/35 p-4 backdrop-blur-md">
                      <div className="flex items-center gap-3">
                        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-cyan-300/25 bg-cyan-400/12">
                          <div className="h-5 w-5 animate-spin rounded-full border-2 border-cyan-100/40 border-t-cyan-100" />
                        </div>
                        <div>
                          <p className="text-sm font-black text-white">Processando pedido</p>
                          <p className="mt-1 text-sm text-slate-300">
                            Em instantes, esta tela seguirá automaticamente para a próxima etapa.
                          </p>
                        </div>
                      </div>
                    </div>
                    <div className="rounded-[24px] border border-emerald-300/20 bg-[linear-gradient(180deg,rgba(16,185,129,0.18),rgba(6,78,59,0.14))] p-4">
                      <p className="text-xs font-semibold uppercase tracking-[0.22em] text-emerald-100">Próximo passo</p>
                      <p className="mt-2 text-sm font-semibold leading-relaxed text-emerald-50">
                        {snapshot.paymentMethodLabel.toUpperCase().includes('PIX')
                          ? 'Vamos exibir o pagamento PIX para concluir a compra.'
                          : 'Vamos liberar a tela final de compra concluída.'}
                      </p>
                    </div>
                  </div>
                </div>
              </section>

              <aside className="flex min-h-0 flex-col gap-3 rounded-[28px] border border-white/10 bg-[linear-gradient(180deg,rgba(255,255,255,0.08),rgba(255,255,255,0.03))] p-4 shadow-[0_30px_120px_rgba(2,6,23,0.55)] backdrop-blur-2xl lg:rounded-[36px]">
                <div className="rounded-[24px] border border-emerald-300/25 bg-[linear-gradient(180deg,rgba(16,185,129,0.18),rgba(6,78,59,0.18))] px-4 py-5 text-center">
                  <p className="text-xs font-semibold uppercase tracking-[0.24em] text-emerald-100">Total confirmado</p>
                  <p className="mt-3 text-[clamp(2.5rem,4vw,4.4rem)] font-black leading-none text-white">{formatMoney(snapshot.total)}</p>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="rounded-[24px] border border-white/10 bg-white/[0.05] p-4">
                    <p className="text-xs font-semibold uppercase tracking-[0.22em] text-slate-400">Pagamento</p>
                    <p className="mt-2 text-xl font-black text-cyan-100">{snapshot.paymentMethodLabel}</p>
                  </div>
                  <div className="rounded-[24px] border border-white/10 bg-white/[0.05] p-4">
                    <p className="text-xs font-semibold uppercase tracking-[0.22em] text-slate-400">Entradas</p>
                    <p className="mt-2 text-xl font-black text-white">{entriesCount}</p>
                  </div>
                </div>

                <div className="rounded-[24px] border border-white/10 bg-white/[0.05] p-4">
                  <p className="text-xs font-semibold uppercase tracking-[0.22em] text-slate-400">Resumo do pedido</p>
                  <p className="mt-2 text-sm font-semibold leading-relaxed text-slate-100">
                    {snapshot.items[0]?.name}
                    {snapshot.items.length > 1 ? ` +${snapshot.items.length - 1} tipo(s)` : ''}
                  </p>
                </div>

                <div className="rounded-[24px] border border-cyan-300/20 bg-cyan-400/10 p-4">
                  <p className="text-xs font-semibold uppercase tracking-[0.22em] text-cyan-100">Status</p>
                  <p className="mt-2 text-sm leading-relaxed text-cyan-50">
                    Tudo está seguindo normalmente. Esta etapa dura só alguns instantes.
                  </p>
                </div>
              </aside>
            </div>
          </div>
        ) : pixSnapshot ? (
          <div className={`flex w-full flex-col gap-3 lg:h-full ${pixCompactMode ? 'lg:gap-3' : 'lg:flex-row lg:items-stretch lg:gap-6'}`}>
            <section className={`relative flex min-h-[28rem] flex-col overflow-hidden rounded-[28px] border border-white/10 bg-white/[0.05] p-4 shadow-[0_30px_120px_rgba(2,6,23,0.55)] backdrop-blur-2xl transition-all duration-500 animate-[fadeIn_0.32s_cubic-bezier(0.22,1,0.36,1)] sm:p-6 lg:min-h-0 lg:rounded-[36px] ${pixCompactMode ? 'lg:p-5' : 'lg:h-full lg:flex-[1.08] lg:p-8'}`}>
              <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top_left,rgba(34,211,238,0.16),transparent_26%),radial-gradient(circle_at_bottom_right,rgba(59,130,246,0.16),transparent_22%)]" />
              <div className="pointer-events-none absolute left-[-6rem] top-10 h-40 w-40 rounded-full bg-cyan-300/10 blur-3xl" />
              <div className="pointer-events-none absolute bottom-[-5rem] right-[-4rem] h-52 w-52 rounded-full bg-blue-400/10 blur-3xl" />
              <div className="relative">
                <p className="text-xs font-semibold uppercase tracking-[0.26em] text-cyan-200 sm:text-sm sm:tracking-[0.34em]">Pagamento instantâneo</p>
                <h1 className={`mt-3 font-black leading-[0.9] text-white sm:mt-4 ${pixCompactMode ? 'text-3xl sm:text-4xl xl:text-5xl' : 'text-3xl sm:text-5xl xl:text-7xl'}`}>
                  Escaneie o PIX
                  <span className="block bg-gradient-to-r from-cyan-200 via-sky-100 to-white bg-clip-text text-transparent">
                    e finalize em segundos.
                  </span>
                </h1>
                <p className={`mt-4 max-w-xl leading-relaxed text-slate-300 sm:mt-5 ${pixCompactMode ? 'text-sm sm:text-base xl:text-lg' : 'text-sm sm:text-lg xl:text-xl'}`}>
                  Escaneie o QR Code e conclua o pagamento em segundos.
                </p>
              </div>

              <div className="relative mt-5 flex flex-1 items-center justify-center sm:mt-8">
                <div className={`rounded-[24px] border border-cyan-300/20 bg-white/[0.08] p-3 shadow-[0_24px_80px_rgba(2,6,23,0.32)] transition-all duration-500 sm:rounded-[34px] sm:p-6 ${pixApproved ? 'scale-[0.98] opacity-70' : 'animate-[pulse_3.6s_ease-in-out_infinite]'}`}>
                  {activePixSnapshot.qrCodeBase64 ? (
                    <img
                      src={activePixSnapshot.qrCodeBase64}
                      alt="QR Code PIX"
                      className={`${pixCompactMode ? 'h-[14rem] w-[14rem] sm:h-[18rem] sm:w-[18rem] xl:h-[20rem] xl:w-[20rem]' : 'h-[16rem] w-[16rem] sm:h-[24rem] sm:w-[24rem]'} rounded-[20px] border border-white/10 bg-white p-3 shadow-[0_16px_40px_rgba(6,182,212,0.12)] sm:rounded-[28px] sm:p-4 ${pixApproved ? 'scale-[0.98] opacity-60 transition duration-300' : ''}`}
                    />
                  ) : (
                    <div className={`flex items-center justify-center rounded-[20px] border border-white/10 bg-white text-base font-semibold text-cyan-900 sm:rounded-[28px] ${pixCompactMode ? 'h-[14rem] w-[14rem] sm:h-[18rem] sm:w-[18rem] sm:text-base xl:h-[20rem] xl:w-[20rem]' : 'h-[16rem] w-[16rem] sm:h-[24rem] sm:w-[24rem] sm:text-lg'}`}>
                      Gerando QR Code...
                    </div>
                  )}
                </div>

                {pixApproved ? (
                  <div className="absolute inset-0 flex items-center justify-center">
                    <div className="rounded-[24px] border border-emerald-300/30 bg-[linear-gradient(180deg,rgba(16,185,129,0.94),rgba(5,150,105,0.92))] px-6 py-6 text-center text-white shadow-[0_30px_80px_rgba(16,185,129,0.28)] animate-[fadeIn_0.35s_ease-out] sm:rounded-[30px] sm:px-10 sm:py-8">
                      <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full border border-white/20 bg-white/15 text-3xl font-black sm:h-20 sm:w-20 sm:text-5xl">
                        ✓
                      </div>
                      <p className="mt-4 text-xs font-semibold uppercase tracking-[0.22em] text-emerald-50 sm:mt-5 sm:text-sm sm:tracking-[0.28em]">
                        {pixApprovedTitle}
                      </p>
                      <p className="mt-3 text-2xl font-black leading-none sm:text-4xl">
                        {pixApprovedHeadline}
                      </p>
                      <p className="mt-3 text-sm text-emerald-50/90 sm:text-base">
                        {pixApprovedDescription}
                      </p>
                    </div>
                  </div>
                ) : null}
              </div>
            </section>

            <aside className={`flex flex-col overflow-hidden rounded-[28px] border border-white/10 bg-[linear-gradient(180deg,rgba(255,255,255,0.08),rgba(255,255,255,0.03))] p-4 shadow-[0_30px_120px_rgba(2,6,23,0.55)] backdrop-blur-2xl transition-all duration-500 sm:p-6 lg:min-h-0 lg:rounded-[36px] ${pixCompactMode ? 'lg:p-5' : 'lg:h-full lg:flex-[0.92]'}`}>
              <div className="inline-flex w-fit items-center gap-2 rounded-full border border-cyan-300/20 bg-cyan-400/10 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-cyan-100">
                <span className="inline-flex h-2 w-2 rounded-full bg-cyan-300 shadow-[0_0_12px_rgba(103,232,249,0.85)]" />
                Pagamento PIX
              </div>
              <h2 className={`mt-3 font-black leading-[0.95] text-white ${pixCompactMode ? 'text-2xl sm:text-3xl xl:text-4xl' : 'text-2xl sm:text-4xl xl:text-5xl'}`}>
                Pagamento ao vivo.
              </h2>
              <p className={`mt-3 max-w-xl leading-relaxed text-slate-300 ${pixCompactMode ? 'text-[0.92rem]' : 'text-sm sm:text-base'}`}>
                Assim que o banco confirmar, a compra avança automaticamente.
              </p>

              <div className="mt-5 rounded-[24px] border border-emerald-300/25 bg-[linear-gradient(180deg,rgba(16,185,129,0.18),rgba(6,78,59,0.18))] px-4 py-5 text-center shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] sm:mt-6 sm:rounded-[30px] sm:px-6 sm:py-7">
                <p className="text-xs font-semibold uppercase tracking-[0.24em] text-emerald-100 sm:tracking-[0.3em]">Total a pagar</p>
                <p className={`mt-3 font-black leading-none text-white sm:mt-4 ${pixCompactMode ? 'text-4xl sm:text-5xl xl:text-6xl' : 'text-4xl sm:text-6xl xl:text-7xl'}`}>{formatMoney(activePixSnapshot.amount)}</p>
              </div>

              <div className={`mt-5 grid ${pixCompactMode ? 'gap-2.5' : 'gap-3'}`}>
                <div className="rounded-[24px] border border-white/10 bg-white/[0.05] p-4">
                  <p className="text-xs font-semibold uppercase tracking-[0.22em] text-slate-400">Titular do pedido</p>
                  <p className="mt-2 text-2xl font-black text-white">Pagamento em andamento</p>
                  <p className="mt-2 text-sm text-slate-300">
                    O QR Code aparece aqui e no caixa ao mesmo tempo.
                  </p>
                </div>
                {snapshot ? (
                  <div className="rounded-[24px] border border-white/10 bg-white/[0.05] p-4">
                    <p className="text-xs font-semibold uppercase tracking-[0.22em] text-slate-400">Resumo do pedido</p>
                    <div className="mt-3 space-y-2">
                      {snapshot.items.slice(0, 3).map((item) => (
                        <div key={`${item.name}-${item.quantity}-${item.subtotal}`} className="flex items-center justify-between gap-3 text-sm">
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-white">{item.name}</p>
                            <p className="text-slate-400">
                              {item.quantity} unidade(s)
                              {item.ticketsPerUnit > 1 ? ` • ${item.entriesTotal} entradas` : ` • ${item.quantity} entrada(s)`}
                            </p>
                          </div>
                          <p className="shrink-0 font-black text-cyan-100">{formatMoney(item.subtotal)}</p>
                        </div>
                      ))}
                      {snapshot.items.length > 3 ? (
                        <p className="pt-1 text-xs font-semibold uppercase tracking-[0.18em] text-cyan-100">
                          +{snapshot.items.length - 3} item(ns) no resumo completo
                        </p>
                      ) : null}
                    </div>
                  </div>
                ) : null}
                <div className="rounded-[24px] border border-white/10 bg-white/[0.05] p-4">
                  <p className="text-xs font-semibold uppercase tracking-[0.22em] text-slate-400">Tempo restante</p>
                  <p className="mt-2 text-3xl font-black text-cyan-100">{formatTime(activePixSnapshot.timeRemaining)}</p>
                </div>
                {activePixSnapshot.qrCodeText ? (
                  <div className="rounded-[24px] border border-white/10 bg-white/[0.05] p-4">
                    <p className="text-xs font-semibold uppercase tracking-[0.22em] text-slate-400">Código PIX</p>
                    <p className="mt-2 break-all font-mono text-sm leading-relaxed text-slate-200">{activePixSnapshot.qrCodeText}</p>
                  </div>
                ) : null}
                <div className="rounded-[24px] border border-cyan-300/20 bg-cyan-400/10 p-4">
                  <p className="text-xs font-semibold uppercase tracking-[0.22em] text-cyan-100">Status</p>
                  <p className="mt-2 text-base font-bold leading-relaxed text-cyan-50">{activePixSnapshot.message}</p>
                </div>
              </div>

              <div className="mt-4 rounded-[24px] border border-white/10 bg-white/[0.05] p-4 lg:mt-auto">
                <p className="text-xs font-semibold uppercase tracking-[0.22em] text-slate-400">Próximo passo</p>
                <p className="mt-2 text-base leading-relaxed text-slate-300">
                  Abra o aplicativo do banco, escaneie o QR Code e aguarde. A tela avançará sozinha quando o pagamento for confirmado.
                </p>
              </div>
            </aside>
          </div>
        ) : (
          <div ref={confirmationShellRef} className="w-full overflow-hidden xl:h-full xl:min-h-0">
            <div
              ref={confirmationContentRef}
              className={`grid w-full gap-3 xl:h-full xl:min-h-0 animate-[fadeIn_0.24s_ease-out] ${(portraitViewport || smallTabletViewport) ? 'xl:grid-cols-1' : 'xl:grid-cols-[1.08fr_0.92fr] 2xl:grid-cols-[1.16fr_0.84fr]'} ${minimalConfirmationMode ? 'xl:gap-2' : 'xl:gap-4 2xl:gap-5'}`}
              style={{
                transform: `scale(${confirmationScale})`,
                transformOrigin: 'top left',
                width: confirmationScale < 1 ? `${100 / confirmationScale}%` : '100%',
              }}
            >
            <section className={`relative flex min-h-[26rem] flex-col overflow-hidden rounded-[28px] border border-white/10 bg-white/[0.05] shadow-[0_30px_120px_rgba(2,6,23,0.55)] backdrop-blur-2xl lg:h-full lg:min-h-0 lg:rounded-[36px] ${minimalConfirmationMode ? 'p-3 sm:p-3.5 lg:p-3' : `p-4 sm:p-6 ${compactSectionPadding}`}`}>
              {!minimalConfirmationMode ? (
                <div className="flex items-start justify-between gap-4 sm:gap-6">
                  <div className="max-w-3xl">
                    <p className="text-xs font-semibold uppercase tracking-[0.26em] text-cyan-200 sm:text-sm sm:tracking-[0.34em]">
                      AquaTicket
                    </p>
                    <h1 className={`${introSpacingClass} ${smallTabletViewport ? 'text-[clamp(2rem,4.2vw,3.4rem)]' : 'text-[clamp(2.5rem,5vw,5rem)]'} font-black leading-[0.92] text-white`}>
                      Seus ingressos
                    </h1>
                    <p className={`${compactIntroCopy ? 'mt-2.5' : 'mt-3'} max-w-lg leading-relaxed text-slate-300 ${smallTabletViewport ? 'text-[0.92rem]' : compactIntroCopy ? 'text-[0.98rem]' : 'text-[clamp(0.98rem,1.3vw,1.12rem)]'}`}>
                      Confira todos os ingressos do pedido, as quantidades e as entradas antes de confirmar este momento especial em família.
                    </p>
                  </div>

                  <div className="rounded-[20px] border border-white/10 bg-slate-950/40 px-3 py-3 text-right shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] sm:rounded-[28px] sm:px-4 sm:py-3 lg:px-4 lg:py-3 xl:px-5 xl:py-4">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-cyan-200 sm:text-xs sm:tracking-[0.26em]">Entradas</p>
                    <p className="mt-1 text-[clamp(2.4rem,4vw,4.2rem)] font-black text-white">{entriesCount}</p>
                  </div>
                </div>
              ) : (
                <div className="mb-3 flex items-center justify-between gap-3">
                  <p className="text-xs font-semibold uppercase tracking-[0.22em] text-cyan-200">Ingressos do pedido</p>
                  <div className="rounded-full border border-cyan-300/20 bg-slate-950/40 px-3 py-1 text-[11px] font-black uppercase tracking-[0.16em] text-cyan-100">
                    {entriesCount} entr.
                  </div>
                </div>
              )}

              <div className={`${minimalConfirmationMode ? 'mt-0' : 'mt-4 sm:mt-5'} flex flex-1 min-h-0`}>
                <div className={`relative flex w-full min-h-0 flex-col overflow-hidden rounded-[24px] border border-white/10 bg-[linear-gradient(160deg,rgba(6,23,44,0.92),rgba(7,16,30,0.82))] shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] sm:rounded-[32px] ${minimalConfirmationMode ? 'p-2.5 sm:p-3' : 'p-3 sm:p-4 lg:p-3 xl:p-4'}`}>
                  <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_left,rgba(34,211,238,0.16),transparent_28%),radial-gradient(circle_at_bottom_right,rgba(59,130,246,0.10),transparent_24%)]" />
                  <div className="relative flex h-full min-h-0 flex-col gap-3 lg:gap-4">
                    <div
                      className={`grid min-h-0 ${galleryGapClass} ${singleItemMode ? (minimalConfirmationMode ? 'mx-auto grid-cols-1 w-full max-w-xl content-start' : singleCardShellClass) : ''} ${compactGalleryMode || lowViewportHeight || smallTabletViewport ? 'overflow-y-auto pr-1' : 'xl:overflow-y-auto xl:pr-1'}`}
                      style={
                        singleItemMode
                          ? undefined
                          : { gridTemplateColumns: `repeat(auto-fit, minmax(${ultraCompactGalleryMode || lowViewportHeight || smallTabletViewport ? '142px' : '168px'}, 1fr))` }
                      }
                    >
                      {galleryItems.map((item, index) => (
                        <div
                          key={`${item.name}-thumb-${index}`}
                          className={`relative overflow-hidden rounded-[20px] border border-white/10 bg-slate-950/35 p-2 text-left shadow-[0_16px_38px_rgba(2,6,23,0.22)] ${singleItemMode ? (minimalConfirmationMode ? 'sm:p-2.5 lg:p-3' : 'sm:p-3 lg:p-4') : ''} ${singleItemMode && fullHdViewport ? 'shadow-[0_24px_64px_rgba(2,6,23,0.28)]' : ''}`}
                        >
                          <div className="relative overflow-hidden rounded-[16px] border border-white/10 bg-slate-950/55">
                            {item.imageUrl ? (
                              <img
                                src={item.imageUrl}
                                alt={item.name}
                                className={`${singleItemMode ? (minimalConfirmationMode ? compactOneItemPreviewHeight : oneItemPreviewHeight) : ultraCompactGalleryMode ? 'h-[4.5rem] sm:h-20 xl:h-[4.4rem] 2xl:h-[4.8rem]' : compactGalleryMode ? 'h-20 sm:h-24 xl:h-20 2xl:h-24' : 'h-24 sm:h-28 xl:h-24 2xl:h-32'} w-full ${(item.imageFit || 'CONTAIN') === 'COVER' ? 'object-cover' : 'object-contain'} object-center bg-slate-950/45`}
                              />
                            ) : (
                              <div className={`flex ${singleItemMode ? (minimalConfirmationMode ? compactOneItemPreviewHeight : oneItemPreviewHeight) : ultraCompactGalleryMode ? 'h-[4.5rem] sm:h-20 xl:h-[4.4rem] 2xl:h-[4.8rem]' : compactGalleryMode ? 'h-20 sm:h-24 xl:h-20 2xl:h-24' : 'h-24 sm:h-28 xl:h-24 2xl:h-32'} w-full items-end bg-gradient-to-br ${TICKET_ART[index % TICKET_ART.length]} ${singleItemMode ? 'p-5 sm:p-6' : 'p-3'}`}>
                                <p className={`${singleItemMode ? 'text-sm sm:text-base tracking-[0.18em]' : 'text-[10px] sm:text-[11px] tracking-[0.08em]'} font-black uppercase text-white/90`}>
                                  Aquário
                                </p>
                              </div>
                            )}
                            <div className={`absolute right-2 top-2 rounded-full border border-cyan-300/20 bg-slate-950/75 text-[10px] font-black uppercase tracking-[0.08em] text-cyan-100 backdrop-blur-sm ${singleItemMode ? (minimalConfirmationMode ? 'px-2.5 py-1.5 text-[11px] sm:right-3 sm:top-3 sm:px-3 sm:py-2 sm:text-xs' : 'px-3 py-2 text-xs sm:right-3 sm:top-3 sm:px-4 sm:py-2.5 sm:text-sm') : 'px-2 py-1'}`}>
                              {item.entriesTotal}
                            </div>
                          </div>
                          <div className={`mt-2 px-1 pb-1 ${singleItemMode ? 'sm:px-2 sm:pb-2' : ''}`}>
                            <p className={`${singleItemMode ? (minimalConfirmationMode ? 'line-clamp-2 text-base sm:text-lg' : singleCardTitleClass) : ultraCompactGalleryMode ? 'line-clamp-2 text-[11px] sm:text-xs xl:text-[11px]' : compactGalleryMode ? 'line-clamp-1 text-xs sm:text-sm' : 'line-clamp-2 text-sm sm:text-sm xl:text-sm 2xl:text-base'} font-black leading-tight text-white`}>
                              {item.name}
                            </p>
                            <div className="mt-1.5">
                              <span className={`${singleItemMode ? (minimalConfirmationMode ? 'px-3 py-1 text-sm sm:text-base' : singleCardPriceClass) : ultraCompactGalleryMode ? 'px-2 py-0.5 text-[10px]' : 'px-2.5 py-1 text-[11px] sm:text-sm'} inline-flex rounded-full border border-emerald-300/20 bg-[linear-gradient(135deg,rgba(16,185,129,0.18),rgba(34,211,238,0.14))] font-black text-emerald-100 shadow-[0_10px_24px_rgba(16,185,129,0.12)]`}>
                                {formatMoney(item.subtotal)}
                              </span>
                            </div>
                            <div className={`mt-2 flex flex-wrap gap-1.5 ${singleItemMode ? 'sm:mt-3 sm:gap-2' : ''}`}>
                              <span className={`rounded-full border border-white/10 bg-white/[0.06] font-semibold uppercase tracking-[0.08em] text-slate-200 ${singleItemMode ? 'px-3 py-1 text-xs sm:px-4 sm:py-1.5 sm:text-sm' : ultraCompactGalleryMode ? 'px-2 py-0.5 text-[9px]' : 'px-2 py-0.5 text-[10px]'}`}>
                                {item.quantity} un.
                              </span>
                              <span className={`rounded-full border border-cyan-300/20 bg-[linear-gradient(135deg,rgba(34,211,238,0.18),rgba(59,130,246,0.14))] font-black uppercase tracking-[0.08em] text-cyan-50 shadow-[0_10px_24px_rgba(34,211,238,0.12)] ${singleItemMode ? 'px-3 py-1 text-xs sm:px-4 sm:py-1.5 sm:text-sm' : ultraCompactGalleryMode ? 'px-2 py-0.5 text-[9px]' : 'px-2 py-0.5 text-[10px]'}`}>
                                {item.entriesTotal} entr.
                              </span>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </section>

            <aside className={`flex min-h-0 flex-col overflow-hidden rounded-[28px] border border-white/10 bg-[linear-gradient(180deg,rgba(255,255,255,0.08),rgba(255,255,255,0.03))] shadow-[0_30px_120px_rgba(2,6,23,0.55)] backdrop-blur-2xl xl:h-full xl:min-h-0 xl:rounded-[36px] ${minimalConfirmationMode ? 'p-3 sm:p-3.5' : `p-4 sm:p-5 ${compactAsidePadding}`}`}>
              {!minimalConfirmationMode ? (
                <>
                  <p className="text-xs font-semibold uppercase tracking-[0.26em] text-cyan-200 sm:text-sm sm:tracking-[0.34em]">Confirmação final</p>
                  <h2 className={`mt-2 font-black leading-[0.95] text-white ${smallTabletViewport ? 'text-[clamp(1.8rem,3.6vw,2.8rem)]' : 'text-[clamp(2.1rem,4vw,4rem)]'}`}>
                    Valor e confirmação.
                  </h2>
                </>
              ) : (
                <p className="text-xs font-semibold uppercase tracking-[0.22em] text-cyan-200">Valores e confirmação</p>
              )}

              <div className={`${confirmationDenseMode ? 'mt-2 rounded-[18px] px-3 py-2.5' : minimalConfirmationMode ? 'mt-2 rounded-[20px] px-3 py-2.5' : 'mt-3 rounded-[24px] px-4 py-3.5 sm:mt-4 sm:rounded-[30px] sm:px-5 sm:py-4 lg:px-4 lg:py-3.5 xl:px-4 xl:py-3.5 2xl:px-6 2xl:py-5'} border border-emerald-300/30 bg-[linear-gradient(180deg,rgba(16,185,129,0.22),rgba(6,78,59,0.2))] text-center shadow-[0_20px_60px_rgba(16,185,129,0.14),inset_0_1px_0_rgba(255,255,255,0.05)]`}>
                <p className="text-xs font-semibold uppercase tracking-[0.24em] text-emerald-100 sm:tracking-[0.3em]">Total do pedido</p>
                <p className={`mt-2 font-black leading-none text-white ${minimalConfirmationMode ? 'text-[clamp(2rem,3.8vw,2.7rem)]' : smallTabletViewport ? 'text-[clamp(2.4rem,4vw,3.6rem)]' : 'text-[clamp(3rem,5vw,4.8rem)]'}`}>{formatMoney(snapshot.total)}</p>
              </div>

              <div className={`mt-3 grid gap-2 ${snapshot.splitInfo ? 'xl:gap-2' : ''}`}>
                {!minimalConfirmationMode ? (
                  <div className={`rounded-[24px] border border-white/10 bg-white/[0.05] ${summaryCardPaddingClass}`}>
                    <div className="flex items-center justify-between gap-3">
                      <p className="text-xs font-semibold uppercase tracking-[0.22em] text-slate-400">Ingressos do pedido</p>
                      <span className="rounded-full border border-cyan-300/20 bg-cyan-400/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-cyan-100">
                        {snapshot.items.length} tipo(s)
                      </span>
                    </div>
                    <div className="mt-2.5 space-y-1.5">
                      {summaryItems.map((item, index) => (
                        <div
                          key={`${item.name}-${index}`}
                          className="flex items-center justify-between gap-3 rounded-[18px] border border-white/10 bg-slate-950/35 px-3 py-2"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-black text-white sm:text-[0.92rem]">{item.name}</p>
                            <div className="mt-1 flex flex-wrap gap-1.5">
                              <span className="rounded-full border border-white/10 bg-white/[0.06] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-slate-200">
                                {item.quantity} un.
                              </span>
                              <span className="rounded-full border border-cyan-300/20 bg-cyan-400/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-cyan-100">
                                {item.entriesTotal} entr.
                              </span>
                            </div>
                          </div>
                          <div className="shrink-0 text-right">
                            <p className="text-[1.05rem] font-black text-white sm:text-[1.15rem]">{formatMoney(item.subtotal)}</p>
                          </div>
                        </div>
                      ))}
                      {hiddenSummaryItemsCount > 0 ? (
                        <div className="rounded-[18px] border border-dashed border-cyan-300/20 bg-cyan-400/10 px-3 py-2 text-center">
                          <p className="text-xs font-bold uppercase tracking-[0.12em] text-cyan-100">
                            +{hiddenSummaryItemsCount} tipo(s) já conferidos nas miniaturas ao lado
                          </p>
                        </div>
                      ) : null}
                    </div>
                  </div>
                ) : null}

                <div className={`grid gap-2 ${(forceSingleColumnSummary || minimalConfirmationMode || confirmationDenseMode) ? 'xl:grid-cols-1' : 'xl:grid-cols-2'}`}>
                  <div className={`rounded-[24px] border border-white/10 bg-white/[0.05] ${minimalConfirmationMode ? 'p-3' : summaryCardPaddingClass}`}>
                    <p className="text-xs font-semibold uppercase tracking-[0.22em] text-slate-400">Forma de pagamento</p>
                    <p className={`${minimalConfirmationMode ? 'mt-1 text-base' : 'mt-1.5 text-lg xl:text-[1.3rem]'} font-black text-cyan-100`}>{snapshot.paymentMethodLabel}</p>
                  </div>
                  <div className={`rounded-[24px] border border-white/10 bg-white/[0.05] ${minimalConfirmationMode ? 'p-3' : summaryCardPaddingClass}`}>
                    <p className="text-xs font-semibold uppercase tracking-[0.22em] text-slate-400">Resumo</p>
                    <p className={`${minimalConfirmationMode ? 'mt-1 text-[0.92rem]' : 'mt-1.5 text-sm xl:text-[0.95rem]'} font-black text-white`}>
                      {snapshot.items.length} tipo(s) • {entriesCount} entrada(s)
                    </p>
                  </div>
                </div>
                {snapshot.splitInfo && !confirmationDenseMode ? (
                  <div className={`rounded-[24px] border border-cyan-300/20 bg-cyan-400/10 ${minimalConfirmationMode ? 'p-3' : summaryCardPaddingClass}`}>
                    <p className="text-xs font-semibold uppercase tracking-[0.22em] text-cyan-100">Pagamento dividido</p>
                    <p className={`${minimalConfirmationMode ? 'mt-1 text-[0.85rem]' : 'mt-1.5 text-sm'} leading-relaxed text-cyan-50`}>{snapshot.splitInfo}</p>
                  </div>
                ) : null}
              </div>

              <div className={`mt-2.5 grid gap-2 pt-1 ${(smallTabletViewport || compactActionLayout || confirmationDenseMode) ? '2xl:grid-cols-1' : 'lg:mt-auto lg:pt-2 2xl:grid-cols-2'}`}>
                <button
                  type="button"
                  onClick={confirmOrder}
                  disabled={confirmationSubmitting}
                  className={`rounded-[20px] bg-[linear-gradient(135deg,#10b981,#22d3ee)] ${minimalConfirmationMode ? 'px-4 py-3 text-base sm:px-5 sm:py-3.5 sm:text-lg' : actionButtonPaddingClass} font-black text-slate-950 shadow-[0_26px_60px_rgba(34,211,238,0.34)] ring-1 ring-cyan-100/20 transition hover:-translate-y-0.5 hover:brightness-110 sm:rounded-[24px] xl:py-3`}
                >
                  {confirmationSubmitting ? 'Processando pedido...' : 'Confirmar pedido'}
                </button>
                <button
                  type="button"
                  onClick={cancelOrder}
                  disabled={confirmationSubmitting}
                  className={`rounded-[20px] border border-cyan-200/20 bg-white/[0.12] ${minimalConfirmationMode ? 'px-4 py-3 text-base sm:px-5 sm:py-3.5 sm:text-lg' : actionButtonPaddingClass} font-black text-white shadow-[0_12px_28px_rgba(2,8,22,0.18)] transition hover:bg-white/[0.18] sm:rounded-[24px] xl:py-3`}
                >
                  Corrigir pedido
                </button>
              </div>

              {confirmationSubmitting ? (
                <div className="mt-2 rounded-[18px] border border-cyan-300/20 bg-cyan-400/10 px-3 py-2.5 text-center">
                  <p className="text-xs font-semibold uppercase tracking-[0.18em] text-cyan-100">Pedido confirmado</p>
                  <p className="mt-1 text-sm text-slate-100">
                    Aguarde um instante enquanto finalizamos o pagamento e preparamos os ingressos.
                  </p>
                </div>
              ) : null}
            </aside>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}


