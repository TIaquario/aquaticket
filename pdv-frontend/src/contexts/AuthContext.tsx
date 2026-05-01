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

interface OpenCashSummary {
  openCount: number;
  currentUserHasOpen: boolean;
  openCashiers: Array<{
    caixaId: string;
    userId: string;
    operatorName: string;
    operatorEmail: string;
    openedAt: string;
  }>;
}

interface AuthContextType {
  user: User | null;
  token: string | null;
  isLoading: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => void;
  logoutWithWarning: () => Promise<boolean>;
  openCashSummary: OpenCashSummary | null;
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
  const [openCashSummary, setOpenCashSummary] = useState<OpenCashSummary | null>(null);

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
        if (response.status === 401) {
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
    // eslint-disable-next-line react-hooks/set-state-in-effect
    hydratePermissions(token).catch(() => undefined);
  }, [token]);

  useEffect(() => {
    if (!token || !user || (user.role !== 'ADMIN' && user.role !== 'CASHIER')) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setOpenCashSummary(null);
      return;
    }

    let cancelled = false;

    const loadOpenCashSummary = async () => {
      try {
        const response = await fetch(apiUrl('/caixa/abertos/resumo'), {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!response.ok) return;
        const data = (await response.json()) as OpenCashSummary;
        if (!cancelled) {
          setOpenCashSummary(data);
        }
      } catch {
        // ignore background warning fetch
      }
    };

    loadOpenCashSummary().catch(() => undefined);
    const interval = window.setInterval(() => {
      loadOpenCashSummary().catch(() => undefined);
    }, 30000);

    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, [token, user]);

  useEffect(() => {
    if (!user || (user.role !== 'ADMIN' && user.role !== 'CASHIER')) return;

    const shouldWarn = Boolean(openCashSummary && openCashSummary.openCount > 0);
    if (!shouldWarn) return;

    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [openCashSummary, user]);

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

  const logoutWithWarning = async () => {
    const shouldWarn =
      user &&
      (user.role === 'ADMIN' || user.role === 'CASHIER') &&
      openCashSummary &&
      openCashSummary.openCount > 0;

    if (shouldWarn) {
      const primary =
        openCashSummary.currentUserHasOpen
          ? 'Ainda existe um caixa aberto na sua sessão.'
          : 'Ainda existe caixa aberto no sistema.';
      const operatorList = openCashSummary.openCashiers
        .slice(0, 3)
        .map((cashier) => cashier.operatorName)
        .join(', ');
      const detail = operatorList ? ` Operador(es): ${operatorList}.` : '';
      const confirmed = window.confirm(`${primary}${detail} Se sair agora, a operação continuará aberta. Deseja mesmo sair?`);
      if (!confirmed) return false;
    }

    clearAuthSession();
    return true;
  };

  return (
    <AuthContext.Provider value={{ user, token, isLoading, login, logout, logoutWithWarning, openCashSummary }}>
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
