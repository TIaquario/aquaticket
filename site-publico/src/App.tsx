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

const CART_STORAGE_KEY = '@Ticket:public:cart';
const VISIT_DATE_STORAGE_KEY = '@Ticket:public:visitDate';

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
  const raw = String(localStorage.getItem(VISIT_DATE_STORAGE_KEY) || '').trim();
  if (!raw) return getTodayLocalDate();
  return raw;
};

function App() {
  const [cart, setCart] = useState<CartItem[]>(() => loadStoredCart());
  const [visitDate, setVisitDate] = useState<string>(() => loadStoredVisitDate());
  const [publicTheme, setPublicTheme] = useState<PublicSiteTheme>(getCurrentPublicTheme());
  const themeReady = true;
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
    let deferredTimer: number | null = null;
    loadPublicTheme({ lite: true })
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

        // Carregamento completo do tema fica em segundo plano para
        // priorizar o primeiro render e reduzir lentidão percebida.
        deferredTimer = window.setTimeout(() => {
          if (document.visibilityState === 'hidden') return;
          void loadPublicTheme()
            .then((fullTheme) => {
              if (!mounted || !fullTheme) return;
              setPublicTheme(fullTheme);
              configureGoogleAds({
                enabled: Boolean(fullTheme.googleAds?.enabled),
                adsId: String(fullTheme.googleAds?.adsId || ''),
                conversionLabelPurchase: String(fullTheme.googleAds?.conversionLabelPurchase || ''),
                conversionLabelBeginCheckout: String(fullTheme.googleAds?.conversionLabelBeginCheckout || ''),
                debug: Boolean(fullTheme.googleAds?.debug),
              });
            })
            .catch(() => undefined);
        }, 3500);
      })
      .catch(() => undefined);
    return () => {
      mounted = false;
      if (deferredTimer) window.clearTimeout(deferredTimer);
    };
  }, []);

  if (!themeReady) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-white text-slate-700">
        <img
          src="/branding/logo-aquaticket.png"
          alt="Logomarca do Aquário de Ubatuba"
          className="h-14 w-auto"
          loading="eager"
          decoding="async"
        />
        <span>Carregando...</span>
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
        return prevCart.map((item) =>
          item.id === ticket.id ? { ...item, quantity: item.quantity + 1 } : item
        );
      }
      return [...prevCart, { ...ticket, quantity: 1 }];
    });
    return true;
  };

  const removeFromCart = (ticketId: string) => {
    setCart((prevCart) => {
      const existing = prevCart.find((item) => item.id === ticketId);
      if (existing && existing.quantity > 1) {
        return prevCart.map((item) =>
          item.id === ticketId ? { ...item, quantity: item.quantity - 1 } : item
        );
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
            <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-white text-slate-700">
              <img
                src="/branding/logo-aquaticket.png"
                alt="Logomarca do Aquário de Ubatuba"
                className="h-14 w-auto"
                loading="eager"
                decoding="async"
              />
              <span>Carregando...</span>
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
