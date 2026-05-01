/* eslint-disable @typescript-eslint/no-explicit-any */
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { AdminTef } from './AdminTef';
import { useAuth } from '../contexts/AuthContext';
import { BrowserRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

vi.mock('../contexts/AuthContext');
const mockedUseAuth = vi.mocked(useAuth);

const mockPendingTransactions = [
  { transactionId: 'TXN123', status: 'PENDING', message: 'Aguardando confirmacao' },
  { transactionId: 'TXN456', status: 'CONFIRMED', message: 'Aprovada' },
];

const renderComponent = () => {
  const queryClient = new QueryClient();
  return render(
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <AdminTef />
      </BrowserRouter>
    </QueryClientProvider>
  );
};

describe('<AdminTef />', () => {
  beforeEach(() => {
    mockedUseAuth.mockReturnValue({ token: 'fake-jwt-token' } as any);
    window.confirm = vi.fn(() => true);
    window.alert = vi.fn();
    window.open = vi.fn(() => ({ document: { write: vi.fn(), close: vi.fn() }, print: vi.fn() })) as any;
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('fecha lote tef', async () => {
    const fetchSpy = vi.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ success: true, message: 'Lote fechado' }),
    } as Response);

    renderComponent();
    fireEvent.click(screen.getByRole('button', { name: /fechar lote tef/i }));

    expect(window.confirm).toHaveBeenCalledWith('Deseja realmente fechar o lote TEF?');
    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        expect.stringContaining('/payment/tef/close-batch'),
        expect.objectContaining({ method: 'POST' })
      );
    });

    expect(await screen.findByText('Lote fechado')).toBeInTheDocument();
  });

  it('consulta pendentes e faz cancelamento administrativo', async () => {
    const fetchSpy = vi.spyOn(global, 'fetch');
    fetchSpy.mockResolvedValueOnce({ ok: true, json: () => Promise.resolve({ transactions: mockPendingTransactions }) } as Response);
    fetchSpy.mockResolvedValueOnce({ ok: true, json: () => Promise.resolve({ success: true, message: 'Cancelamento solicitado' }) } as Response);
    fetchSpy.mockResolvedValueOnce({ ok: true, json: () => Promise.resolve({ transactions: [] }) } as Response);

    renderComponent();
    fireEvent.click(screen.getByRole('button', { name: /consultar pendentes/i }));

    expect(await screen.findByText('TXN123')).toBeInTheDocument();
    fireEvent.click((await screen.findAllByTitle('Cancelar'))[0]);

    expect(await screen.findByRole('heading', { name: /cancelamento administrativo/i })).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText(/senha gerencial/i), { target: { value: '123' } });
    fireEvent.click(screen.getByRole('button', { name: /confirmar/i }));

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        expect.stringContaining('/payment/tef/admin-cancel'),
        expect.objectContaining({ method: 'POST' })
      );
    });
  });
});

