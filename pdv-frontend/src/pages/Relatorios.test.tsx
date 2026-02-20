import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { Relatorios } from './Relatorios';
import { useAuth } from '../contexts/AuthContext';
import { BrowserRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

vi.mock('../contexts/AuthContext');
const mockedUseAuth = vi.mocked(useAuth);

const mockVendasData = [
  {
    periodo: '2023-10-26T00:00:00.000Z',
    totalVendido: 1000,
    quantidadeVendas: 10,
    quantidadeIngressos: 20,
    ticketMedio: 100,
    porFormaPagamento: { dinheiro: 200, pix: 300, debito: 250, credito: 250 },
    totalCancelado: 50,
  },
];

const renderComponent = () => {
  const queryClient = new QueryClient();
  return render(
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <Relatorios />
      </BrowserRouter>
    </QueryClientProvider>
  );
};

describe('<Relatorios />', () => {
  beforeEach(() => {
    mockedUseAuth.mockReturnValue({ token: 'fake-jwt-token' } as any);
    window.URL.createObjectURL = vi.fn(() => 'blob:http://localhost/mock-url');
    window.URL.revokeObjectURL = vi.fn();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('exige datas antes de gerar', async () => {
    renderComponent();
    expect(screen.getByRole('heading', { name: /relatorios erp/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /gerar relatorio/i }));
    expect(await screen.findByText(/selecione as datas de inicio e fim/i)).toBeInTheDocument();
  });

  it('gera relatorio de vendas e exporta csv/pdf', async () => {
    const fetchSpy = vi.spyOn(global, 'fetch');
    fetchSpy.mockResolvedValueOnce({ ok: true, json: () => Promise.resolve(mockVendasData) } as Response);
    fetchSpy.mockResolvedValueOnce({ ok: true, blob: () => Promise.resolve(new Blob(['csv'])) } as Response);
    fetchSpy.mockResolvedValueOnce({ ok: true, blob: () => Promise.resolve(new Blob(['pdf'])) } as Response);

    renderComponent();

    fireEvent.change(screen.getByLabelText(/data inicio/i), { target: { value: '2023-10-26' } });
    fireEvent.change(screen.getByLabelText(/data fim/i), { target: { value: '2023-10-27' } });
    fireEvent.click(screen.getByRole('button', { name: /gerar relatorio/i }));

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        'http://localhost:3000/relatorios/vendas?startDate=2023-10-26&endDate=2023-10-27&agruparPor=dia',
        expect.any(Object)
      );
    });

    fireEvent.click(await screen.findByRole('button', { name: /exportar csv/i }));
    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        'http://localhost:3000/relatorios/vendas?startDate=2023-10-26&endDate=2023-10-27&agruparPor=dia&format=csv',
        expect.any(Object)
      );
    });

    fireEvent.click(screen.getByRole('button', { name: /exportar pdf/i }));
    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        'http://localhost:3000/reports/advanced/sales?startDate=2023-10-26&endDate=2023-10-27&format=pdf',
        expect.any(Object)
      );
    });
  });
});
