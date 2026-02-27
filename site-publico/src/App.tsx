import { useEffect, useState } from 'react';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { AuthProvider } from './contexts/AuthContext';
import { HomePage } from './pages/HomePage';
import { CheckoutPage } from './pages/CheckoutPage';
import { SuccessPage } from './pages/SuccessPage';
import { LoginPage } from './pages/LoginPage';
import { RegisterPage } from './pages/RegisterPage';
import { MyAccountPage } from './pages/MyAccountPage';
import { OrderTicketsPage } from './pages/OrderTicketsPage';
import { getCurrentPublicTheme, loadPublicTheme, type PublicSiteTheme } from './utils/publicTheme';
import './App.css';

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

function App() {
  const [cart, setCart] = useState<CartItem[]>([]);
  const [visitDate, setVisitDate] = useState<string>(getTodayLocalDate());
  const [publicTheme, setPublicTheme] = useState<PublicSiteTheme>(getCurrentPublicTheme());

  useEffect(() => {
    let mounted = true;
    loadPublicTheme().then((theme) => {
      if (mounted) setPublicTheme(theme);
    });
    return () => {
      mounted = false;
    };
  }, []);

  const addToCart = (ticket: Ticket): boolean => {
    let added = true;
    setCart((prevCart) => {
      const existing = prevCart.find((item) => item.id === ticket.id);
      const maxPerOrder = typeof ticket.maxPerOrder === 'number' && ticket.maxPerOrder > 0 ? ticket.maxPerOrder : 999999;
      if (existing) {
        if (existing.quantity >= maxPerOrder) {
          added = false;
          return prevCart;
        }
        return prevCart.map((item) =>
          item.id === ticket.id ? { ...item, quantity: item.quantity + 1 } : item
        );
      }
      return [...prevCart, { ...ticket, quantity: 1 }];
    });
    return added;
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
      </BrowserRouter>
    </AuthProvider>
  );
}

export default App;
