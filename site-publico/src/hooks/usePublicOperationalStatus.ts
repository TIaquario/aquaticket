import { useEffect, useState } from 'react';
import axios from 'axios';
import { API_BASE_URL } from '../lib/apiBase';

const getTodayLocalIso = () => {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
};

export interface PublicOperationalStatus {
  isOpen: boolean;
  message: string;
  sitePaymentMethodsEnabled?: Array<'PIX' | 'CREDITO' | 'DEBITO'>;
  cardGatewayPublicKey?: string;
  debit3dsEnabled?: boolean;
  dateConstraints?: {
    minDate: string;
    maxDate: string | null;
    openWeekDays: number[];
    blockedDates: string[];
  };
}

const defaultStatus: PublicOperationalStatus = {
  isOpen: false,
  message: 'Validando disponibilidade de venda online...',
  sitePaymentMethodsEnabled: ['PIX', 'CREDITO', 'DEBITO'],
  cardGatewayPublicKey: '',
  debit3dsEnabled: false,
  dateConstraints: {
    minDate: getTodayLocalIso(),
    maxDate: null,
    openWeekDays: [0, 1, 2, 3, 4, 5, 6],
    blockedDates: [],
  },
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
          headers: {
            ...(API_KEY ? { 'x-api-key': API_KEY } : {}),
          },
        });

        if (!mounted) return;
        setOperationalStatus({
          isOpen: !!response.data?.isOpen,
          message: response.data?.message || 'Status operacional indisponivel.',
          sitePaymentMethodsEnabled: Array.isArray(response.data?.sitePaymentMethodsEnabled)
            ? response.data.sitePaymentMethodsEnabled
            : ['PIX', 'CREDITO', 'DEBITO'],
          cardGatewayPublicKey: String(response.data?.cardGatewayPublicKey || ''),
          debit3dsEnabled: !!response.data?.debit3dsEnabled,
          dateConstraints: response.data?.dateConstraints && typeof response.data.dateConstraints === 'object'
            ? {
                minDate: String(response.data.dateConstraints.minDate || getTodayLocalIso()),
                maxDate: response.data.dateConstraints.maxDate ? String(response.data.dateConstraints.maxDate) : null,
                openWeekDays: Array.isArray(response.data.dateConstraints.openWeekDays)
                  ? response.data.dateConstraints.openWeekDays
                  : [0, 1, 2, 3, 4, 5, 6],
                blockedDates: Array.isArray(response.data.dateConstraints.blockedDates)
                  ? response.data.dateConstraints.blockedDates
                  : [],
              }
            : {
                minDate: getTodayLocalIso(),
                maxDate: null,
                openWeekDays: [0, 1, 2, 3, 4, 5, 6],
                blockedDates: [],
              },
        });
      } catch {
        if (!mounted) return;
        setOperationalStatus({
          isOpen: false,
          message: 'Nao foi possivel validar disponibilidade de venda online.',
          sitePaymentMethodsEnabled: ['PIX', 'CREDITO', 'DEBITO'],
          cardGatewayPublicKey: '',
          debit3dsEnabled: false,
          dateConstraints: {
            minDate: getTodayLocalIso(),
            maxDate: null,
            openWeekDays: [0, 1, 2, 3, 4, 5, 6],
            blockedDates: [],
          },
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
        .get(`${API_BASE_URL}/api/public/operational-status`, {
          params,
          headers: {
            ...(API_KEY ? { 'x-api-key': API_KEY } : {}),
          },
        })
        .then((response) => {
          setOperationalStatus({
            isOpen: !!response.data?.isOpen,
            message: response.data?.message || 'Status operacional indisponivel.',
            sitePaymentMethodsEnabled: Array.isArray(response.data?.sitePaymentMethodsEnabled)
              ? response.data.sitePaymentMethodsEnabled
              : ['PIX', 'CREDITO', 'DEBITO'],
            cardGatewayPublicKey: String(response.data?.cardGatewayPublicKey || ''),
            debit3dsEnabled: !!response.data?.debit3dsEnabled,
            dateConstraints: response.data?.dateConstraints && typeof response.data.dateConstraints === 'object'
              ? {
                  minDate: String(response.data.dateConstraints.minDate || getTodayLocalIso()),
                  maxDate: response.data.dateConstraints.maxDate ? String(response.data.dateConstraints.maxDate) : null,
                  openWeekDays: Array.isArray(response.data.dateConstraints.openWeekDays)
                    ? response.data.dateConstraints.openWeekDays
                    : [0, 1, 2, 3, 4, 5, 6],
                  blockedDates: Array.isArray(response.data.dateConstraints.blockedDates)
                    ? response.data.dateConstraints.blockedDates
                    : [],
                }
              : {
                  minDate: getTodayLocalIso(),
                  maxDate: null,
                  openWeekDays: [0, 1, 2, 3, 4, 5, 6],
                  blockedDates: [],
                },
          });
        })
        .catch(() => {
          setOperationalStatus({
            isOpen: false,
            message: 'Nao foi possivel validar disponibilidade de venda online.',
            sitePaymentMethodsEnabled: ['PIX', 'CREDITO', 'DEBITO'],
            cardGatewayPublicKey: '',
            debit3dsEnabled: false,
            dateConstraints: {
              minDate: getTodayLocalIso(),
              maxDate: null,
              openWeekDays: [0, 1, 2, 3, 4, 5, 6],
              blockedDates: [],
            },
          });
        })
        .finally(() => setLoadingOperationalStatus(false));
    },
  };
}
