/* eslint-disable @typescript-eslint/no-explicit-any */
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { GerenciarIngressos } from './GerenciarIngressos';
import { useAuth } from '../contexts/AuthContext';
import { BrowserRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

vi.mock('../contexts/AuthContext');

const mockedUseAuth = vi.mocked(useAuth);

const mockTickets = [
  { id: '1', name: 'Ingresso Adulto', category: 'Adulto', description: 'Ticket para 1 adulto', price: 50, stock: 100, ticketsPerUnit: 1, createdAt: '', updatedAt: '' },
  { id: '2', name: 'Ingresso Infantil', category: 'Infantil', description: 'Ticket para 1 crianca', price: 25, stock: 50, ticketsPerUnit: 1, createdAt: '', updatedAt: '' },
];

const mockCategories = [
  { id: 'cat-1', name: 'Adulto', isActive: true },
  { id: 'cat-2', name: 'Infantil', isActive: true },
];

const queryClient = new QueryClient();

const renderComponent = () => {
  return render(
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <GerenciarIngressos />
      </BrowserRouter>
    </QueryClientProvider>
  );
};

describe('<GerenciarIngressos />', () => {
  beforeEach(() => {
    mockedUseAuth.mockReturnValue({ token: 'fake-jwt-token' } as any);
    window.alert = vi.fn();
    window.confirm = vi.fn(() => true);
    window.prompt = vi.fn(() => 'Mocked Input');
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('should load and display tickets', async () => {
    const fetchSpy = vi.spyOn(global, 'fetch');
    fetchSpy.mockResolvedValueOnce({ ok: true, json: () => Promise.resolve(mockTickets) } as Response);
    fetchSpy.mockResolvedValueOnce({ ok: true, json: () => Promise.resolve(mockCategories) } as Response);

    renderComponent();
    expect(await screen.findByText('Ingresso Adulto')).toBeInTheDocument();
    expect(screen.getByText('Ingresso Infantil')).toBeInTheDocument();
  });

  it('should open modal to create a new ticket', async () => {
    const fetchSpy = vi.spyOn(global, 'fetch');
    fetchSpy.mockResolvedValueOnce({ ok: true, json: () => Promise.resolve(mockTickets) } as Response);
    fetchSpy.mockResolvedValueOnce({ ok: true, json: () => Promise.resolve(mockCategories) } as Response);

    renderComponent();
    await screen.findByText('Gerenciar Ingressos');

    const newTicketButton = screen.getByRole('button', { name: /novo ingresso/i });
    fireEvent.click(newTicketButton);

    expect(await screen.findByRole('heading', { name: /novo ingresso/i })).toBeInTheDocument();
  });

  it('should create a new ticket on form submission', async () => {
    const fetchSpy = vi.spyOn(global, 'fetch');
    fetchSpy.mockResolvedValueOnce({ ok: true, json: () => Promise.resolve([]) } as Response);
    fetchSpy.mockResolvedValueOnce({ ok: true, json: () => Promise.resolve(mockCategories) } as Response);

    renderComponent();
    await screen.findByText('Nenhum ingresso cadastrado');

    fireEvent.click(screen.getByRole('button', { name: /novo ingresso/i }));

    fetchSpy.mockResolvedValueOnce({ ok: true, json: () => Promise.resolve({ id: '3', name: 'New Ticket' }) } as Response);
    fetchSpy.mockResolvedValueOnce({ ok: true, json: () => Promise.resolve([{ id: '3', name: 'New Ticket', category: 'Adulto', price: 99, stock: 200, ticketsPerUnit: 1 }]) } as Response);
    fetchSpy.mockResolvedValueOnce({ ok: true, json: () => Promise.resolve(mockCategories) } as Response);

    await screen.findByRole('heading', { name: /novo ingresso/i });
    fireEvent.change(screen.getByLabelText(/nome do ingresso/i), { target: { value: 'New Ticket' } });
    fireEvent.change(screen.getByLabelText(/categoria/i), { target: { value: 'Adulto' } });
    fireEvent.change(screen.getByLabelText(/preço|preco/i), { target: { value: '99' } });
    fireEvent.change(screen.getByLabelText(/estoque/i), { target: { value: '200' } });
    fireEvent.click(screen.getByRole('button', { name: 'Criar Ingresso' }));

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        expect.stringContaining('/tickets/config'),
        expect.objectContaining({ method: 'POST' })
      );
    });
    expect(window.alert).toHaveBeenCalledWith('Ingresso criado com sucesso!');
    expect(await screen.findByText('New Ticket')).toBeInTheDocument();
  });

  it('should open modal with data to edit a ticket', async () => {
    const fetchSpy = vi.spyOn(global, 'fetch');
    fetchSpy.mockResolvedValueOnce({ ok: true, json: () => Promise.resolve(mockTickets) } as Response);
    fetchSpy.mockResolvedValueOnce({ ok: true, json: () => Promise.resolve(mockCategories) } as Response);

    renderComponent();
    const editButton = await screen.findAllByRole('button', { name: /editar/i });
    fireEvent.click(editButton[0]);

    expect(await screen.findByRole('heading', { name: /editar ingresso/i })).toBeInTheDocument();
    expect(screen.getByDisplayValue('Ingresso Adulto')).toBeInTheDocument();
    expect(screen.getByDisplayValue('50')).toBeInTheDocument();
  });

  it('should delete a ticket', async () => {
    const fetchSpy = vi.spyOn(global, 'fetch');
    fetchSpy.mockResolvedValueOnce({ ok: true, json: () => Promise.resolve(mockTickets) } as Response);
    fetchSpy.mockResolvedValueOnce({ ok: true, json: () => Promise.resolve(mockCategories) } as Response);

    renderComponent();
    const deleteButton = await screen.findAllByRole('button', { name: /excluir/i });

    fetchSpy.mockResolvedValueOnce({ ok: true, json: () => Promise.resolve({}) } as Response);
    fetchSpy.mockResolvedValueOnce({ ok: true, json: () => Promise.resolve([mockTickets[1]]) } as Response);

    fireEvent.click(deleteButton[0]);

    expect(window.confirm).toHaveBeenCalledWith('Tem certeza que deseja excluir o ingresso "Ingresso Adulto"?');
    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        expect.stringContaining('/tickets/config/1'),
        expect.objectContaining({ method: 'DELETE' })
      );
    });
    expect(window.alert).toHaveBeenCalledWith('Ingresso excluído com sucesso!');
  });
});
