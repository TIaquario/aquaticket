import { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import axios from 'axios';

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
}

interface RegisterData {
  email: string;
  password: string;
  name: string;
  phone?: string;
  document?: string;
}

const AuthContext = createContext<AuthContextData>({} as AuthContextData);

const API_URL = 'http://localhost:3000';

export function AuthProvider({ children }: { children: ReactNode }) {
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  // Carregar token do localStorage ao iniciar
  useEffect(() => {
    const storedToken = localStorage.getItem('@AquaTicket:token');
    const storedCustomer = localStorage.getItem('@AquaTicket:customer');

    if (storedToken && storedCustomer) {
      setToken(storedToken);
      setCustomer(JSON.parse(storedCustomer));
      
      // Configurar axios para incluir token
      axios.defaults.headers.common['Authorization'] = `Bearer ${storedToken}`;
    }

    setIsLoading(false);
  }, []);

  const login = async (email: string, password: string) => {
    try {
      const response = await axios.post(`${API_URL}/api/customers/login`, {
        email,
        password,
      });

      const { customer: customerData, token: tokenData } = response.data;

      setCustomer(customerData);
      setToken(tokenData);

      // Salvar no localStorage
      localStorage.setItem('@AquaTicket:token', tokenData);
      localStorage.setItem('@AquaTicket:customer', JSON.stringify(customerData));

      // Configurar axios
      axios.defaults.headers.common['Authorization'] = `Bearer ${tokenData}`;
    } catch (error: any) {
      throw new Error(error.response?.data?.error || 'Erro ao fazer login');
    }
  };

  const register = async (data: RegisterData) => {
    try {
      const response = await axios.post(`${API_URL}/api/customers/register`, data);

      const { customer: customerData, token: tokenData } = response.data;

      setCustomer(customerData);
      setToken(tokenData);

      // Salvar no localStorage
      localStorage.setItem('@AquaTicket:token', tokenData);
      localStorage.setItem('@AquaTicket:customer', JSON.stringify(customerData));

      // Configurar axios
      axios.defaults.headers.common['Authorization'] = `Bearer ${tokenData}`;
    } catch (error: any) {
      throw new Error(error.response?.data?.error || 'Erro ao criar conta');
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
      const response = await axios.put(`${API_URL}/api/customers/profile`, data);

      const updatedCustomer = response.data;
      setCustomer(updatedCustomer);

      localStorage.setItem('@AquaTicket:customer', JSON.stringify(updatedCustomer));
    } catch (error: any) {
      throw new Error(error.response?.data?.error || 'Erro ao atualizar perfil');
    }
  };

  return (
    <AuthContext.Provider
      value={{
        customer,
        token,
        isAuthenticated: !!customer,
        isLoading,
        login,
        register,
        logout,
        updateProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);

  if (!context) {
    throw new Error('useAuth deve ser usado dentro de um AuthProvider');
  }

  return context;
}
