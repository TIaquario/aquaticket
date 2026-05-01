/* eslint-disable @typescript-eslint/no-explicit-any */
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { ApiKeysManager } from './ApiKeysManager';
import { useAuth } from '../contexts/AuthContext';
import { BrowserRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

vi.mock('../contexts/AuthContext');
const mockedUseAuth = vi.mocked(useAuth);

const mockApiKeys = [
  { id: '1', name: 'Hotel Paradise', key: 'key_1234567890abcdef1234567890abcdef', isActive: true, rateLimit: 100, description: 'Parceiro', lastUsedAt: new Date().toISOString(), usageCount: 5, createdBy: 'admin', createdAt: '' },
  { id: '2', name: 'Site de Vendas', key: 'key_fedcba0987654321fedcba0987654321', isActive: false, rateLimit: 50, description: 'Revogada', lastUsedAt: null, usageCount: 10, createdBy: 'admin', createdAt: '' },
];

const renderComponent = () => {
  const queryClient = new QueryClient();
  return render(
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <ApiKeysManager />
      </BrowserRouter>
    </QueryClientProvider>
  );
};

describe('<ApiKeysManager />', () => {
  beforeEach(() => {
    mockedUseAuth.mockReturnValue({ token: 'fake-jwt-token' } as any);
    window.confirm = vi.fn(() => true);
    Object.assign(navigator, {
      clipboard: { writeText: vi.fn() },
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('carrega lista de chaves', async () => {
    vi.spyOn(global, 'fetch').mockResolvedValue({ ok: true, json: () => Promise.resolve(mockApiKeys) } as Response);
    renderComponent();

    expect(await screen.findByText('Hotel Paradise')).toBeInTheDocument();
    expect(screen.getByText('Site de Vendas')).toBeInTheDocument();
    expect(screen.getByText('Ativa')).toBeInTheDocument();
    expect(screen.getAllByText('Revogada').length).toBeGreaterThan(0);
  });

  it('cria nova api key e copia', async () => {
    const fetchSpy = vi.spyOn(global, 'fetch');
    fetchSpy.mockResolvedValueOnce({ ok: true, json: () => Promise.resolve([]) } as Response);
    fetchSpy.mockResolvedValueOnce({ ok: true, json: () => Promise.resolve({ key: 'new_super_secret_key_123' }) } as Response);
    fetchSpy.mockResolvedValueOnce({ ok: true, json: () => Promise.resolve(mockApiKeys) } as Response);

    renderComponent();

    fireEvent.click(await screen.findByRole('button', { name: /nova api key/i }));
    fireEvent.change(await screen.findByPlaceholderText(/site oficial/i), { target: { value: 'Novo Parceiro' } });
    fireEvent.click(screen.getByRole('button', { name: /criar chave/i }));

    expect(await screen.findByRole('heading', { name: /api key criada/i })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /copiar chave/i }));
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith('new_super_secret_key_123');
  });

  it('revoga chave ativa', async () => {
    const fetchSpy = vi.spyOn(global, 'fetch');
    fetchSpy.mockResolvedValue({ ok: true, json: () => Promise.resolve(mockApiKeys) } as Response);

    renderComponent();

    fireEvent.click((await screen.findAllByRole('button', { name: /revogar/i }))[0]);

    expect(window.confirm).toHaveBeenCalledWith('Deseja revogar a chave "Hotel Paradise"?');
    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        expect.stringContaining('/api/keys/1/revoke'),
        expect.objectContaining({ method: 'PATCH' })
      );
    });
  });
});

