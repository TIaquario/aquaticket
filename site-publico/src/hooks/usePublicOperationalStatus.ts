import { useEffect, useState } from 'react';
import axios from 'axios';
import { API_BASE_URL } from '../lib/apiBase';

export interface PublicOperationalStatus {
  isOpen: boolean;
  message: string;
}

const defaultStatus: PublicOperationalStatus = {
  isOpen: true,
  message: 'Vendas online disponiveis.',
};

export function usePublicOperationalStatus(targetDate?: string | null) {
  const [operationalStatus, setOperationalStatus] = useState<PublicOperationalStatus>(defaultStatus);
  const [loadingOperationalStatus, setLoadingOperationalStatus] = useState(true);

  useEffect(() => {
    let mounted = true;

    const loadOperationalStatus = async () => {
      try {
        const API_KEY = import.meta.env.VITE_API_KEY;
        const params = targetDate ? { date: targetDate } : undefined;
        const response = await axios.get(`${API_BASE_URL}/api/public/operational-status`, {
          params,
          headers: { 'x-api-key': API_KEY },
        });

        if (!mounted) return;
        setOperationalStatus({
          isOpen: !!response.data?.isOpen,
          message: response.data?.message || 'Status operacional indisponivel.',
        });
      } catch {
        if (!mounted) return;
        setOperationalStatus({
          isOpen: false,
          message: 'Nao foi possivel validar disponibilidade de venda online.',
        });
      } finally {
        if (mounted) setLoadingOperationalStatus(false);
      }
    };

    loadOperationalStatus();
    return () => {
      mounted = false;
    };
  }, [targetDate]);

  return {
    operationalStatus,
    loadingOperationalStatus,
    reloadOperationalStatus: () => {
      setLoadingOperationalStatus(true);
      const API_KEY = import.meta.env.VITE_API_KEY;
      const params = targetDate ? { date: targetDate } : undefined;
      return axios
        .get(`${API_BASE_URL}/api/public/operational-status`, { params, headers: { 'x-api-key': API_KEY } })
        .then((response) => {
          setOperationalStatus({
            isOpen: !!response.data?.isOpen,
            message: response.data?.message || 'Status operacional indisponivel.',
          });
        })
        .catch(() => {
          setOperationalStatus({
            isOpen: false,
            message: 'Nao foi possivel validar disponibilidade de venda online.',
          });
        })
        .finally(() => setLoadingOperationalStatus(false));
    },
  };
}
