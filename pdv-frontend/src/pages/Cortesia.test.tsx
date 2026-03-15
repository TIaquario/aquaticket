/* eslint-disable @typescript-eslint/no-explicit-any */
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { Cortesia } from './Cortesia';
import { useAuth } from '../contexts/AuthContext';
import { BrowserRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

vi.mock('../contexts/AuthContext');
const mockedUseAuth = vi.mocked(useAuth);

const mockTickets = [
  { id: 'ticket-1', name: 'Ingresso Adulto', price: 50, ticketsPerUnit: 1 },
  { id: 'ticket-2', name: 'Ingresso Crianca', price: 25, ticketsPerUnit: 1 },
];

const mockCortesiaResponse = {
  orderId: 'order-123',
  tickets: [{ name: 'Ingresso Adulto (CORTESIA)', qrToken: 'qr-token-1' }],
  message: 'Cortesias geradas com sucesso.',
};

const renderComponent = () => {
  const queryClient = new QueryClient();
  return render(
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <Cortesia />
      </BrowserRouter>
    </QueryClientProvider>
  );
};

describe('<Cortesia />', () => {
  const spanContainsNormalizedText = (expected: string) => (_: string, node: Element | null) => {
    if (!node || node.tagName !== 'SPAN') return false;
    const normalize = (value: string) =>
      value
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase();
    return normalize(node.textContent || '').includes(normalize(expected));
  };

  beforeEach(() => {
    mockedUseAuth.mockReturnValue({
      user: { name: 'Admin', role: 'ADMIN' },
      token: 'fake-jwt-token',
      loading: false,
      login: vi.fn(),
      logout: vi.fn(),
      setUser: vi.fn(),
    } as any);

    window.print = vi.fn();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('carrega tipos e valida observacao obrigatoria', async () => {
    vi.spyOn(global, 'fetch').mockResolvedValue({ ok: true, json: () => Promise.resolve(mockTickets) } as Response);
    renderComponent();

    expect(await screen.findByRole('heading', { name: /cortesias/i })).toBeInTheDocument();
    const generateButton = screen.getByRole('button', { name: /gerar cortesias/i });
    expect(generateButton).toBeDisabled();
    expect(screen.getByText(spanContainsNormalizedText('informe a observacao obrigatoria para auditoria'))).toBeInTheDocument();
  });

  it('gera cortesias e permite imprimir', async () => {
    const fetchSpy = vi.spyOn(global, 'fetch');
    fetchSpy.mockResolvedValueOnce({ ok: true, json: () => Promise.resolve(mockTickets) } as Response);
    fetchSpy.mockResolvedValueOnce({ ok: true, json: () => Promise.resolve(mockCortesiaResponse) } as Response);

    renderComponent();

    fireEvent.change(await screen.findByPlaceholderText(/motivo da cortesia/i), { target: { value: 'Visita tecnica' } });
    fireEvent.click(screen.getByRole('button', { name: /gerar cortesias/i }));

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        'http://localhost:3000/cortesia',
        expect.objectContaining({ method: 'POST' })
      );
    });

    fireEvent.click(screen.getByRole('button', { name: /resultado/i }));
    expect(await screen.findByRole('heading', { name: /cortesias geradas com sucesso/i })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /imprimir ingressos/i }));
    await waitFor(() => {
      expect(document.getElementById('printWindow')).toBeInTheDocument();
    });
  });
});

