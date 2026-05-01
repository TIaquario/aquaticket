/* eslint-disable @typescript-eslint/no-explicit-any */
import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { RelatorioCortesias } from './RelatorioCortesias';
import { useAuth } from '../contexts/AuthContext';
import { BrowserRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

vi.mock('../contexts/AuthContext');
const mockedUseAuth = vi.mocked(useAuth);

const mockRelatorio = {
  total: 2,
  totalIngressos: 3,
  totalUsados: 1,
  totalPendentes: 2,
  cortesias: [
    {
      id: 'ord-1',
      data: new Date().toISOString(),
      items: [{ tipo: 'Adulto', quantidade: 2, ticketsGerados: 2, usado: 0 }],
      observacao: 'Escola ABC',
      status: 'Pendente',
    },
    {
      id: 'ord-2',
      data: new Date().toISOString(),
      items: [{ tipo: 'Crianca', quantidade: 1, ticketsGerados: 1, usado: 1 }],
      observacao: 'Convidado VIP',
      status: 'Usado',
    },
  ],
};

const renderComponent = () => {
  const queryClient = new QueryClient();
  return render(
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <RelatorioCortesias />
      </BrowserRouter>
    </QueryClientProvider>
  );
};

describe('<RelatorioCortesias />', () => {
  beforeEach(() => {
    mockedUseAuth.mockReturnValue({
      user: { name: 'Admin', role: 'ADMIN' },
      token: 'fake-jwt-token',
      loading: false,
      login: vi.fn(),
      logout: vi.fn(),
      setUser: vi.fn(),
    } as any);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renderiza resumo e filtra listagem', async () => {
    vi.spyOn(global, 'fetch').mockResolvedValue({ ok: true, json: () => Promise.resolve(mockRelatorio) } as Response);

    renderComponent();

    expect(await screen.findByRole('heading', { name: /relat[oó]rio de cortesias/i })).toBeInTheDocument();
    expect(screen.getByText('Total de lotes')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /listagem/i }));
    expect(await screen.findByRole('heading', { name: /hist[oó]rico de cortesias/i })).toBeInTheDocument();
    expect(screen.getByText('Escola ABC')).toBeInTheDocument();
    expect(screen.getByText('Convidado VIP')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /pendentes/i }));
    expect(screen.getByText('Escola ABC')).toBeInTheDocument();
    expect(screen.queryByText('Convidado VIP')).not.toBeInTheDocument();
  });
});

