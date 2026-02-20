import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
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

    const newUserButton = await screen.findByRole('button', { name: /novo usuario/i });
    fireEvent.click(newUserButton);

    expect(await screen.findByRole('heading', { name: /novo usuario/i })).toBeInTheDocument();
  });

  it('cria novo usuario', async () => {
    const fetchSpy = vi.spyOn(global, 'fetch');
    fetchSpy.mockResolvedValueOnce({ ok: true, json: () => Promise.resolve(mockUsers) } as Response);
    fetchSpy.mockResolvedValueOnce({ ok: true, json: () => Promise.resolve({ id: '3', name: 'New User' }) } as Response);
    fetchSpy.mockResolvedValueOnce({ ok: true, json: () => Promise.resolve([...mockUsers, { id: '3', name: 'New User' }]) } as Response);

    renderComponent();

    fireEvent.click(await screen.findByRole('button', { name: /novo usuario/i }));
    fireEvent.change(screen.getByPlaceholderText('Joao Silva'), { target: { value: 'New User' } });
    fireEvent.change(screen.getByPlaceholderText('joao@aquario.com'), { target: { value: 'new@test.com' } });
    fireEvent.change(screen.getByPlaceholderText('********'), { target: { value: 'password123' } });

    fireEvent.click(screen.getByRole('button', { name: /criar usuario/i }));

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        'http://localhost:3000/users',
        expect.objectContaining({ method: 'POST' })
      );
    });

    expect(global.alert).toHaveBeenCalledWith('Usuario criado com sucesso!');
  });

  it('altera status do usuario', async () => {
    const fetchSpy = vi.spyOn(global, 'fetch');
    fetchSpy.mockResolvedValueOnce({ ok: true, json: () => Promise.resolve(mockUsers) } as Response);
    fetchSpy.mockResolvedValueOnce({ ok: true, json: () => Promise.resolve({}) } as Response);
    fetchSpy.mockResolvedValueOnce({ ok: true, json: () => Promise.resolve(mockUsers.map(u => u.id === '1' ? { ...u, isActive: false } : u)) } as Response);

    renderComponent();

    const row = await screen.findByText('Admin User').then((node) => node.closest('tr'));
    fireEvent.click(within(row!).getByRole('button', { name: /desativar/i }));

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        'http://localhost:3000/users/1/status',
        expect.objectContaining({ method: 'PATCH' })
      );
    });
  });
});
