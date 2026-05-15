import { useMutation } from '@tanstack/react-query';
import axios from 'axios';
import { apiUrl } from '../lib/apiBase';

// --- Tipos de Dados ---
// Define a estrutura do que enviamos para a API
interface OrderItemRequest {
  ticketId: string;
  quantity: number;
}
interface CreateOrderPayload {
  items: OrderItemRequest[];
  userId: string;
  paymentMethod: string;
  transactionId?: string;
  splitPayments?: Array<{
    paymentMethod: string;
    amount: number;
    transactionId?: string;
  }>;
  token?: string;
}

// Define a estrutura da resposta da API em caso de sucesso
export interface GeneratedTicket {
  name: string;
  qrToken: string;
  maxUses?: number;
  unitPrice?: number;
  price?: number;
}
interface CreateOrderResponse {
  orderId: string;
  tickets: GeneratedTicket[];
}

// URL da nossa API backend
const API_URL = apiUrl('/orders');

// --- Lógica da API ---
const createOrder = async (payload: CreateOrderPayload): Promise<CreateOrderResponse> => {
  const { token, ...orderData } = payload;
  const { data } = await axios.post(API_URL, orderData, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  return data;
};

// --- Hook Customizado ---
export const useCreateOrder = () => {
  return useMutation<CreateOrderResponse, Error, CreateOrderPayload>({
    mutationFn: createOrder,
    // Por padrão, o React Query já faz 3 tentativas em caso de falha de rede.
    // Podemos configurar mais se necessário.
    retry: (failureCount, error) => {
      if (axios.isAxiosError(error)) {
        const status = error.response?.status;
        if (status && status >= 400 && status < 500) return false;
      }
      return failureCount < 2;
    },
    retryDelay: (attemptIndex) => Math.min(1000 * 2 ** attemptIndex, 30000), // Backoff exponencial
  });
};
