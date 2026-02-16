import { useQuery } from '@tanstack/react-query';
import axios from 'axios';

export interface Ticket {
  id: string;
  name: string;
  description: string | null;
  price: number;
  stock: number;
  ticketsPerUnit: number;
  createdAt: string;
  updatedAt: string;
}

const API_URL = 'http://localhost:3000/ticket-categories';

const getTickets = async (token?: string): Promise<Ticket[]> => {
  const { data } = await axios.get(API_URL, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  return data;
};

export const useGetTickets = (token?: string) => {
  return useQuery<Ticket[], Error>({
    queryKey: ['ticket-categories', token],
    queryFn: () => getTickets(token),
    enabled: !!token,
  });
};
