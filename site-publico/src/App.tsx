import { useState } from 'react';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { AuthProvider } from './contexts/AuthContext';
import { HomePage } from './pages/HomePage';
import { CheckoutPage } from './pages/CheckoutPage';
import { SuccessPage } from './pages/SuccessPage';
import { LoginPage } from './pages/LoginPage';
import { RegisterPage } from './pages/RegisterPage';
import { MyAccountPage } from './pages/MyAccountPage';
import { OrderTicketsPage } from './pages/OrderTicketsPage';
import './App.css';

export interface Ticket {
  id: string;
  name: string;
  category?: string | null;
  description: string | null;
  price: number;
  stock: number;
  ticketsPerUnit: number;
}

export interface CartItem extends Ticket {
  quantity: number;
}

function App() {
  const [cart, setCart] = useState<CartItem[]>([]);

  const addToCart = (ticket: Ticket) => {
    setCart((prevCart) => {
      const existing = prevCart.find((item) => item.id === ticket.id);
      if (existing) {
        return prevCart.map((item) =>
          item.id === ticket.id ? { ...item, quantity: item.quantity + 1 } : item
        );
      }
      return [...prevCart, { ...ticket, quantity: 1 }];
    });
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
            element={<HomePage cart={cart} addToCart={addToCart} removeFromCart={removeFromCart} total={total} />}
          />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/registrar" element={<RegisterPage />} />
          <Route path="/minha-conta" element={<MyAccountPage />} />
          <Route path="/pedido/:id" element={<OrderTicketsPage />} />
          <Route
            path="/checkout"
            element={<CheckoutPage cart={cart} total={total} clearCart={clearCart} />}
          />
          <Route path="/sucesso/:orderId" element={<SuccessPage />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}

export default App;
