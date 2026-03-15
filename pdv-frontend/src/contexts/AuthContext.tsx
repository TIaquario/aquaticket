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

const getErrorMessage = (error: unknown, fallback: string): string => {
  if (error && typeof error === 'object' && 'message' in error) {
    const maybeMessage = (error as { message?: unknown }).message;
    if (typeof maybeMessage === 'string' && maybeMessage.trim()) return maybeMessage;
  }
  return fallback;
};

const readStoredToken = (): string | null => {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem('auth_token');
};

const readStoredUser = (): User | null => {
  if (typeof window === 'undefined') return null;
  const raw = localStorage.getItem('auth_user');
  if (!raw) return null;
  try {
    return JSON.parse(raw) as User;
  } catch {
    return null;
  }
};

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(() => readStoredUser());
  const [token, setToken] = useState<string | null>(() => readStoredToken());
  const [isLoading] = useState(false);

  const clearAuthSession = () => {
    setUser(null);
    setToken(null);
    localStorage.removeItem('auth_token');
    localStorage.removeItem('auth_user');
    setPdvPermissionOverrides(null);
  };

  const hydratePermissions = async (jwtToken: string) => {
    try {
      const response = await fetch(apiUrl('/me/permissions'), {
        headers: { Authorization: `Bearer ${jwtToken}` },
      });
      if (!response.ok) {
        if (response.status === 401 || response.status === 403) {
          clearAuthSession();
          return;
        }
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
    if (!token) return;
    hydratePermissions(token).catch(() => undefined);
  }, [token]);

  const login = async (email: string, password: string) => {
    const response = await fetch(apiUrl('/login'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });

    if (!response.ok) {
      const errorData = (await response.json().catch(() => null)) as { error?: string } | null;
      throw new Error(errorData?.error || 'Falha ao fazer login');
    }

    const data = (await response.json()) as { token: string; user: User };

    setToken(data.token);
    setUser(data.user);
    await hydratePermissions(data.token);

    localStorage.setItem('auth_token', data.token);
    localStorage.setItem('auth_user', JSON.stringify(data.user));
  };

  const logout = () => {
    clearAuthSession();
  };

  return (
    <AuthContext.Provider value={{ user, token, isLoading, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error(getErrorMessage(undefined, 'useAuth deve ser usado dentro de um AuthProvider'));
  }
  return context;
}
