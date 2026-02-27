import { createContext, useContext, useState, useEffect } from 'react';
import type { ReactNode } from 'react';
import { setPdvPermissionOverrides } from '../security/pdvPermissions';
import { syncBrandProfileFromApi } from '../constants/brandPrint';
import { API_BASE_URL, apiUrl } from '../lib/apiBase';

interface User {
  id: string;
  email: string;
  name: string;
  role: 'ADMIN' | 'CASHIER' | 'GATE';
}

interface AuthContextType {
  user: User | null;
  token: string | null;
  isLoading: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const hydratePermissions = async (jwtToken: string) => {
    try {
      const response = await fetch(apiUrl('/me/permissions'), {
        headers: { Authorization: `Bearer ${jwtToken}` },
      });
      if (!response.ok) {
        setPdvPermissionOverrides(null);
      } else {
        const data = await response.json();
        const permissions = data?.permissions || {};
        setPdvPermissionOverrides({
          'pdv.sell': permissions?.pdv?.sell === true,
          'pdv.reprint': permissions?.pdv?.reprint === true,
          'pdv.cancel.order': permissions?.pdv?.cancelOrder === true,
          'pdv.cancel.payment': permissions?.pdv?.cancelPayment === true,
          'cash.open': permissions?.cash?.open === true,
          'cash.close': permissions?.cash?.close === true,
          'cash.movement': permissions?.cash?.movement === true,
        });
      }
    } catch {
      setPdvPermissionOverrides(null);
    }
    await syncBrandProfileFromApi(API_BASE_URL, jwtToken);
  };

  useEffect(() => {
    const storedToken = localStorage.getItem('auth_token');
    const storedUser = localStorage.getItem('auth_user');

    if (storedToken && storedUser) {
      try {
        setToken(storedToken);
        setUser(JSON.parse(storedUser));
        hydratePermissions(storedToken).catch(() => undefined);
      } catch (error) {
        console.error('Erro ao carregar sessão:', error);
        localStorage.removeItem('auth_token');
        localStorage.removeItem('auth_user');
      }
    }
    setIsLoading(false);
  }, []);

  const login = async (email: string, password: string) => {
    try {
      const response = await fetch(apiUrl('/login'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || 'Falha ao fazer login');
      }

      const data = await response.json();
      
      setToken(data.token);
      setUser(data.user);
      await hydratePermissions(data.token);
      
      localStorage.setItem('auth_token', data.token);
      localStorage.setItem('auth_user', JSON.stringify(data.user));
    } catch (error: any) {
      throw error;
    }
  };

  const logout = () => {
    setUser(null);
    setToken(null);
    localStorage.removeItem('auth_token');
    localStorage.removeItem('auth_user');
    setPdvPermissionOverrides(null);
  };

  return (
    <AuthContext.Provider value={{ user, token, isLoading, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth deve ser usado dentro de um AuthProvider');
  }
  return context;
}
