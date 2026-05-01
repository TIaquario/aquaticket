/* eslint-disable @typescript-eslint/no-explicit-any */
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { Users } from './Users';
import { useAuth } from '../contexts/AuthContext';
import { BrowserRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

vi.mock('../contexts/AuthContext');
const mockedUseAuth = vi.mocked(useAuth);

const mockUsers = [
  { id: '1', name: 'Admin User', email: 'admin@test.com', role: 'ADMIN', isActive: true, lastLoginAt: new Date().toISOString(), createdAt: new Date().toISOString() },
  { id: '2', name: 'Cashier User', email: 'cashier@test.com', role: 'CASHIER', isActive: false, lastLoginAt: null, createdAt: new Date().toISOString() },
];

const renderComponent = () => {
  const queryClient = new QueryClient();
  return render(
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <Users />
      </BrowserRouter>
    </QueryClientProvider>
  );
};

describe('<Users />', () => {
  beforeEach(() => {
    mockedUseAuth.mockReturnValue({
      user: { name: 'Current Admin', role: 'ADMIN' },
      token: 'fake-jwt-token',
      loading: false,
      login: vi.fn(),
      logout: vi.fn(),
      setUser: vi.fn(),
    } as any);

    global.alert = vi.fn();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('abre modal de novo usuario', async () => {
    vi.spyOn(global, 'fetch').mockResolvedValue({ ok: true, json: () => Promise.resolve(mockUsers) } as Response);
    renderComponent();

    const newUserButton = await screen.findByRole('button', { name: /novo usu[aá]rio/i });
    fireEvent.click(newUserButton);

    expect(await screen.findByRole('heading', { name: /novo usu[aá]rio/i })).toBeInTheDocument();
  });

  it('cria novo usuario', async () => {
    const fetchSpy = vi.spyOn(global, 'fetch');
    fetchSpy.mockResolvedValueOnce({ ok: true, json: () => Promise.resolve(mockUsers) } as Response);
    fetchSpy.mockResolvedValueOnce({ ok: true, json: () => Promise.resolve({ id: '3', name: 'New User' }) } as Response);
    fetchSpy.mockResolvedValueOnce({ ok: true, json: () => Promise.resolve([...mockUsers, { id: '3', name: 'New User' }]) } as Response);

    renderComponent();

    fireEvent.click(await screen.findByRole('button', { name: /novo usu[aá]rio/i }));
    const createButton = await screen.findByRole('button', { name: /criar usu[aá]rio/i });
    const form = createButton.closest('form') as HTMLFormElement;
    const inputs = form.querySelectorAll('input');
    const passwordInput = form.querySelector('input[type="password"]') as HTMLInputElement;

    fireEvent.change(inputs[0], { target: { value: 'New User' } });
    fireEvent.change(inputs[1], { target: { value: 'new@test.com' } });
    fireEvent.change(passwordInput, { target: { value: 'password123' } });

    fireEvent.click(createButton);

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        expect.stringContaining('/users'),
        expect.objectContaining({ method: 'POST' })
      );
    });
    await waitFor(() => {
      expect(screen.queryByRole('heading', { name: /novo usuario/i })).not.toBeInTheDocument();
    });
  });

  it('altera status do usuario', async () => {
    const fetchSpy = vi.spyOn(global, 'fetch');
    fetchSpy.mockResolvedValueOnce({ ok: true, json: () => Promise.resolve(mockUsers) } as Response);
    fetchSpy.mockResolvedValueOnce({ ok: true, json: () => Promise.resolve({}) } as Response);
    fetchSpy.mockResolvedValueOnce({ ok: true, json: () => Promise.resolve(mockUsers.map(u => u.id === '1' ? { ...u, isActive: false } : u)) } as Response);

    renderComponent();

    const buttons = await screen.findAllByRole('button', { name: /desativar/i });
    fireEvent.click(buttons[0]);

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        expect.stringContaining('/users/1/status'),
        expect.objectContaining({ method: 'PATCH' })
      );
    });
  });
});

