/* eslint-disable @typescript-eslint/no-explicit-any */
import React from 'react';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { Admin } from './Admin';
import { useAuth } from '../contexts/AuthContext';
import { BrowserRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

vi.mock('../components/QueuesMonitor', () => ({
  QueuesMonitor: () => <div data-testid="queues-monitor-mock">Queues Monitor</div>,
}));

vi.mock('recharts', async () => {
  const original = await vi.importActual('recharts');
  return {
    ...original,
    ResponsiveContainer: ({ children }: any) => <div data-testid="recharts-container-mock">{children}</div>,
    BarChart: ({ children }: any) => <div data-testid="bar-chart-mock">{children}</div>,
  };
});

vi.mock('../contexts/AuthContext');
const mockedUseAuth = vi.mocked(useAuth);

const mockMetrics = {
  visitantesAtuais: 50,
  capacidadeMaxima: 100,
  percentualOcupacao: 50,
  vendasHoje: { total: 1500, quantidade: 30 },
  vendasOnline: { total: 500, quantidade: 10 },
  vendasFisica: { total: 1000, quantidade: 20 },
  vendasPorHora: [{ hora: 10, total: 200, quantidade: 4 }],
  vendasPausadas: false,
};

const mockFiscalStatus = {
  summary: { total: 10, enviado: 8, processando: 1, contingencia: 0, falha: 1 },
  movimentacoes: [
    { id: '1', orderId: 'abc', status: 'ENVIADO', contingencia: false, errorLog: null, createdAt: new Date().toISOString(), order: { id: 'abc', total: 50, createdAt: new Date().toISOString() } },
  ],
};

const renderComponent = () => {
  const queryClient = new QueryClient();
  return render(
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <Admin />
      </BrowserRouter>
    </QueryClientProvider>
  );
};

describe('<Admin />', () => {
  beforeEach(() => {
    mockedUseAuth.mockReturnValue({
      user: { name: 'Admin User', role: 'ADMIN' },
      token: 'fake-jwt-token',
      loading: false,
      login: vi.fn(),
      logout: vi.fn(),
      setUser: vi.fn(),
    } as any);

    vi.spyOn(global, 'fetch').mockImplementation((url: any) => {
      if (String(url).includes('/dashboard/metrics')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(mockMetrics) } as Response);
      }
      if (String(url).includes('/fiscal/status')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(mockFiscalStatus) } as Response);
      }
      return Promise.resolve({ ok: false, json: () => Promise.resolve({}) } as Response);
    });

    global.alert = vi.fn();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renderiza dashboard com metricas', async () => {
    renderComponent();

    expect(await screen.findByRole('heading', { name: /dashboard executivo/i })).toBeInTheDocument();
    expect(screen.getByText('50%')).toBeInTheDocument();
    expect(screen.getByText('50 / 100 visitantes')).toBeInTheDocument();
    expect(screen.getAllByText('R$ 1500.00').length).toBeGreaterThan(0);
    expect(screen.getByTestId('queues-monitor-mock')).toBeInTheDocument();
    expect(screen.getAllByTestId('recharts-container-mock').length).toBeGreaterThan(0);

    const fiscalSection = screen.getByText(/status fiscal - sefaz/i).closest('section');
    expect(within(fiscalSection!).getByText('Total')).toBeInTheDocument();
    expect(within(fiscalSection!).getByText('Enviado')).toBeInTheDocument();
  });

  it('permite pausar vendas', async () => {
    renderComponent();
    const toggleButton = await screen.findByRole('button', { name: /pausar vendas/i });
    fireEvent.click(toggleButton);

    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledWith(
        expect.stringContaining('/dashboard/toggle-vendas'),
        expect.objectContaining({ method: 'POST' })
      );
    });
  });
});

