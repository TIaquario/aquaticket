import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { AuthProvider } from './contexts/AuthContext';
import { getCurrentPublicTheme, loadPublicTheme, type PublicSiteTheme } from './utils/publicTheme';
import { configureGoogleAds, initGoogleAdsTag } from './lib/googleAds';
import './App.css';

const HomePage = lazy(() => import('./pages/HomePage').then((m) => ({ default: m.HomePage })));
const CheckoutPage = lazy(() => import('./pages/CheckoutPage').then((m) => ({ default: m.CheckoutPage })));
const SuccessPage = lazy(() => import('./pages/SuccessPage').then((m) => ({ default: m.SuccessPage })));
const LoginPage = lazy(() => import('./pages/LoginPage').then((m) => ({ default: m.LoginPage })));
const RegisterPage = lazy(() => import('./pages/RegisterPage').then((m) => ({ default: m.RegisterPage })));
const MyAccountPage = lazy(() => import('./pages/MyAccountPage').then((m) => ({ default: m.MyAccountPage })));
const OrderTicketsPage = lazy(() => import('./pages/OrderTicketsPage').then((m) => ({ default: m.OrderTicketsPage })));

export interface Ticket {
  id: string;
  name: string;
  category?: string | null;
  imageUrl?: string | null;
  imageFit?: 'CONTAIN' | 'COVER' | null;
  description: string | null;
  price: number;
  stock: number;
  ticketsPerUnit: number;
  minPerOrder?: number;
  maxPerOrder?: number;
}

export interface CartItem extends Ticket {
  quantity: number;
}

const getTodayLocalDate = () => {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
};

const isIsoDate = (value: string): boolean => /^\d{4}-\d{2}-\d{2}$/.test(value);

const CART_STORAGE_KEY = '@Ticket:public:cart';
const VISIT_DATE_STORAGE_KEY = '@Ticket:public:visitDate';
const BOOT_MIN_MS = 850;
const BOOT_MAX_MS = 9000;

const isHeroVideoSource = (src: string): boolean => {
  const s = String(src || '').trim();
  if (!s || s.startsWith('blob:')) return false;
  if (s.startsWith('/videos/')) return true;
  if (s.startsWith('/uploads/')) return true;
  return /^https?:\/\//i.test(s);
};

const getHeroBootSource = (theme: PublicSiteTheme): string => {
  const playlist = Array.isArray(theme.heroVideoUrls) ? theme.heroVideoUrls : [];
  const firstPlaylist = playlist.map((v) => String(v || '').trim()).find(isHeroVideoSource) || '';
  if (firstPlaylist) return firstPlaylist;
  const fallback = String(theme.heroVideoUrl || '').trim();
  return isHeroVideoSource(fallback) ? fallback : '';
};

const loadStoredCart = (): CartItem[] => {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(CART_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item) => item && typeof item === 'object' && typeof item.id === 'string' && Number(item.quantity) > 0)
      .map((item) => ({ ...item, quantity: Number(item.quantity) })) as CartItem[];
  } catch {
    return [];
  }
};

const loadStoredVisitDate = (): string => {
  if (typeof window === 'undefined') return getTodayLocalDate();
  const today = getTodayLocalDate();
  const raw = String(localStorage.getItem(VISIT_DATE_STORAGE_KEY) || '').trim();
  if (!raw) return today;
  if (!isIsoDate(raw)) return today;
  // Evita carregar data antiga ao abrir o site publico.
  if (raw < today) return today;
  return raw;
};

function App() {
  const [cart, setCart] = useState<CartItem[]>(() => loadStoredCart());
  const [visitDate, setVisitDate] = useState<string>(() => loadStoredVisitDate());
  const [publicTheme, setPublicTheme] = useState<PublicSiteTheme>(getCurrentPublicTheme());
  const [themeReady, setThemeReady] = useState(false);
  const cartRef = useRef<CartItem[]>([]);

  useEffect(() => {
    cartRef.current = cart;
  }, [cart]);

  useEffect(() => {
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
    } catch {
      // noop
    }
  }, [cart]);

  useEffect(() => {
    try {
      localStorage.setItem(VISIT_DATE_STORAGE_KEY, visitDate);
    } catch {
      // noop
    }
  }, [visitDate]);

  useEffect(() => {
    let mounted = true;
    const bootStart = Date.now();
    let bootWatchdog: number | null = null;

    const releaseBoot = () => {
      if (!mounted) return;
      const elapsed = Date.now() - bootStart;
      const remaining = Math.max(0, BOOT_MIN_MS - elapsed);
      window.setTimeout(() => {
        if (!mounted) return;
        setThemeReady(true);
      }, remaining);
    };

    const preloadHero = (src: string) => {
      if (!src) {
        releaseBoot();
        return;
      }
      try {
        const video = document.createElement('video');
        video.preload = 'auto';
        video.muted = true;
        video.playsInline = true;
        const done = () => {
          video.oncanplaythrough = null;
          video.onloadeddata = null;
          video.onerror = null;
          releaseBoot();
        };
        video.oncanplaythrough = done;
        video.onloadeddata = done;
        video.onerror = done;
        video.src = src;
        video.load();
      } catch {
        releaseBoot();
      }
    };

    bootWatchdog = window.setTimeout(() => {
      releaseBoot();
    }, BOOT_MAX_MS);

    loadPublicTheme()
      .then((theme) => {
        if (!mounted) return;
        setPublicTheme(theme);
        configureGoogleAds({
          enabled: Boolean(theme.googleAds?.enabled),
          adsId: String(theme.googleAds?.adsId || ''),
          conversionLabelPurchase: String(theme.googleAds?.conversionLabelPurchase || ''),
          conversionLabelBeginCheckout: String(theme.googleAds?.conversionLabelBeginCheckout || ''),
          debug: Boolean(theme.googleAds?.debug),
        });
        initGoogleAdsTag();
        preloadHero(getHeroBootSource(theme));
      })
      .catch(() => {
        // Fallback para tema leve em caso de falha no tema completo
        void loadPublicTheme({ lite: true })
          .then((liteTheme) => {
            if (!mounted) return;
            setPublicTheme(liteTheme);
            configureGoogleAds({
              enabled: Boolean(liteTheme.googleAds?.enabled),
              adsId: String(liteTheme.googleAds?.adsId || ''),
              conversionLabelPurchase: String(liteTheme.googleAds?.conversionLabelPurchase || ''),
              conversionLabelBeginCheckout: String(liteTheme.googleAds?.conversionLabelBeginCheckout || ''),
              debug: Boolean(liteTheme.googleAds?.debug),
            });
            initGoogleAdsTag();
            preloadHero(getHeroBootSource(liteTheme));
          })
          .catch(() => {
            releaseBoot();
          });
      });

    return () => {
      mounted = false;
      if (bootWatchdog) window.clearTimeout(bootWatchdog);
    };
  }, []);

  if (!themeReady) {
    return (
      <div className="public-boot-screen">
        <div className="public-boot-glow" />
        <div className="public-boot-card">
          <img
            src="/branding/logo-aquaticket.png"
            alt="Logo Aquario de Ubatuba"
            className="public-boot-logo"
            loading="eager"
            decoding="async"
          />
          <h1 className="public-boot-title">Preparando sua experiência</h1>
          <p className="public-boot-subtitle">Carregando...</p>
          <div className="public-boot-progress">
            <span />
          </div>
        </div>
      </div>
    );
  }

  const addToCart = (ticket: Ticket): boolean => {
    const currentCart = cartRef.current;
    const existing = currentCart.find((item) => item.id === ticket.id);
    const maxPerOrder = typeof ticket.maxPerOrder === 'number' && ticket.maxPerOrder > 0 ? ticket.maxPerOrder : 999999;
    if (existing && existing.quantity >= maxPerOrder) {
      return false;
    }

    setCart((prevCart) => {
      const prevExisting = prevCart.find((item) => item.id === ticket.id);
      if (prevExisting) {
        return prevCart.map((item) => (item.id === ticket.id ? { ...item, quantity: item.quantity + 1 } : item));
      }
      return [...prevCart, { ...ticket, quantity: 1 }];
    });
    return true;
  };

  const removeFromCart = (ticketId: string) => {
    setCart((prevCart) => {
      const existing = prevCart.find((item) => item.id === ticketId);
      if (existing && existing.quantity > 1) {
        return prevCart.map((item) => (item.id === ticketId ? { ...item, quantity: item.quantity - 1 } : item));
      }
      return prevCart.filter((item) => item.id !== ticketId);
    });
  };

  const clearCart = () => {
    setCart([]);
  };

  const total = cart.reduce((sum, item) => sum + item.price * item.quantity, 0);

  return (
    <AuthProvider>
      <BrowserRouter>
        <Suspense
          fallback={
            <div className="public-boot-screen">
              <div className="public-boot-glow" />
              <div className="public-boot-card">
                <img
                  src="/branding/logo-aquaticket.png"
                  alt="Logo Aquario de Ubatuba"
                  className="public-boot-logo"
                  loading="eager"
                  decoding="async"
                />
                <h1 className="public-boot-title">Preparando sua experiência</h1>
                <p className="public-boot-subtitle">Carregando...</p>
                <div className="public-boot-progress">
                  <span />
                </div>
              </div>
            </div>
          }
        >
          <Routes>
            <Route
              path="/"
              element={
                <HomePage
                  cart={cart}
                  addToCart={addToCart}
                  removeFromCart={removeFromCart}
                  total={total}
                  publicTheme={publicTheme}
                  visitDate={visitDate}
                  setVisitDate={setVisitDate}
                />
              }
            />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/registrar" element={<RegisterPage />} />
            <Route path="/minha-conta" element={<MyAccountPage />} />
            <Route path="/pedido/:id" element={<OrderTicketsPage />} />
            <Route
              path="/checkout"
              element={
                <CheckoutPage
                  cart={cart}
                  total={total}
                  clearCart={clearCart}
                  removeFromCart={removeFromCart}
                  visitDate={visitDate}
                />
              }
            />
            <Route path="/sucesso/:orderId" element={<SuccessPage />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
    </AuthProvider>
  );
}

export default App;
