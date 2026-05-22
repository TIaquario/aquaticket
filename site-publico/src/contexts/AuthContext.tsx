import { createContext, useContext, useState, useEffect } from 'react';
import type { ReactNode } from 'react';
import axios from 'axios';
import { API_BASE_URL } from '../lib/apiBase';

interface Customer {
  id: string;
  email: string;
  name: string;
  phone?: string;
  document?: string;
  emailVerified: boolean;
  loyaltyPoints: number;
  totalSpent: number;
}

interface AuthContextData {
  customer: Customer | null;
  token: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (data: RegisterData) => Promise<void>;
  logout: () => void;
  updateProfile: (data: Partial<Customer>) => Promise<void>;
  completeOAuthSession: (token: string, customer: Customer) => void;
}

interface RegisterData {
  email: string;
  password: string;
  name: string;
  phone?: string;
  document?: string;
}

const AuthContext = createContext<AuthContextData | undefined>(undefined);

const API_URL = API_BASE_URL;
const API_KEY = import.meta.env.VITE_API_KEY;

const readStoredToken = (): string | null => {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem('@AquaTicket:token');
};

const readStoredCustomer = (): Customer | null => {
  if (typeof window === 'undefined') return null;
  const raw = localStorage.getItem('@AquaTicket:customer');
  if (!raw) return null;
  try {
    return JSON.parse(raw) as Customer;
  } catch {
    return null;
  }
};

const getAxiosErrorMessage = (error: unknown, fallback: string): string => {
  if (axios.isAxiosError(error)) {
    return String((error.response?.data as { error?: string } | undefined)?.error || fallback);
  }
  return fallback;
};

export function AuthProvider({ children }: { children: ReactNode }) {
  const [customer, setCustomer] = useState<Customer | null>(() => readStoredCustomer());
  const [token, setToken] = useState<string | null>(() => readStoredToken());
  const [isLoading] = useState(false);

  useEffect(() => {
    if (API_KEY) {
      axios.defaults.headers.common['x-api-key'] = API_KEY;
    } else {
      delete axios.defaults.headers.common['x-api-key'];
    }
    if (token) {
      axios.defaults.headers.common['Authorization'] = `Bearer ${token}`;
      return;
    }
    delete axios.defaults.headers.common['Authorization'];
  }, [token]);

  const login = async (email: string, password: string) => {
    try {
      const response = await axios.post(`${API_URL}/api/public/auth/login`, {
        email,
        password,
      }, {
        headers: {
          ...(API_KEY ? { 'x-api-key': API_KEY } : {}),
        }
      });

      const { customer: customerData, token: tokenData } = response.data;

      setCustomer(customerData);
      setToken(tokenData);

      // Salvar no localStorage
      localStorage.setItem('@AquaTicket:token', tokenData);
      localStorage.setItem('@AquaTicket:customer', JSON.stringify(customerData));

      // Configurar axios
      axios.defaults.headers.common['Authorization'] = `Bearer ${tokenData}`;
    } catch (error: unknown) {
      throw new Error(getAxiosErrorMessage(error, 'Erro ao fazer login'));
    }
  };

  const register = async (data: RegisterData) => {
    try {
      const response = await axios.post(`${API_URL}/api/public/auth/register`, data, {
        headers: {
          ...(API_KEY ? { 'x-api-key': API_KEY } : {}),
        }
      });

      const { customer: customerData, token: tokenData } = response.data;

      setCustomer(customerData);
      setToken(tokenData);

      // Salvar no localStorage
      localStorage.setItem('@AquaTicket:token', tokenData);
      localStorage.setItem('@AquaTicket:customer', JSON.stringify(customerData));

      // Configurar axios
      axios.defaults.headers.common['Authorization'] = `Bearer ${tokenData}`;
    } catch (error: unknown) {
      throw new Error(getAxiosErrorMessage(error, 'Erro ao criar conta'));
    }
  };

  const logout = () => {
    setCustomer(null);
    setToken(null);

    localStorage.removeItem('@AquaTicket:token');
    localStorage.removeItem('@AquaTicket:customer');

    delete axios.defaults.headers.common['Authorization'];
  };

  const updateProfile = async (data: Partial<Customer>) => {
    try {
      const response = await axios.put(`${API_URL}/api/public/profile`, data, {
        headers: {
          'Authorization': `Bearer ${token}`,
          ...(API_KEY ? { 'x-api-key': API_KEY } : {}),
        }
      });

      const updatedCustomer = response.data;
      setCustomer(updatedCustomer);

      localStorage.setItem('@AquaTicket:customer', JSON.stringify(updatedCustomer));
    } catch (error: unknown) {
      throw new Error(getAxiosErrorMessage(error, 'Erro ao atualizar perfil'));
    }
  };

  const completeOAuthSession = (tokenData: string, customerData: Customer) => {
    setCustomer(customerData);
    setToken(tokenData);
    localStorage.setItem('@AquaTicket:token', tokenData);
    localStorage.setItem('@AquaTicket:customer', JSON.stringify(customerData));
    axios.defaults.headers.common['Authorization'] = `Bearer ${tokenData}`;
  };

  return (
    <AuthContext.Provider
      value={{
        customer,
        token,
        isAuthenticated: !!customer && !!token,
        isLoading,
        login,
        register,
        logout,
        updateProfile,
        completeOAuthSession,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const context = useContext(AuthContext);

  if (!context) {
    throw new Error('useAuth deve ser usado dentro de um AuthProvider');
  }

  return context;
}

