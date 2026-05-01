// src/components/Header.test.tsx
/* eslint-disable @typescript-eslint/no-explicit-any */
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Header } from './Header';
import { useAuth } from '../contexts/AuthContext';
import { useNavigate } from 'react-router-dom';

// Mocking the hooks
vi.mock('../contexts/AuthContext');
vi.mock('react-router-dom', () => ({
  ...vi.importActual('react-router-dom'), // import and retain all actual exports
  useNavigate: vi.fn(), // but mock useNavigate
}));

const mockedUseAuth = vi.mocked(useAuth);
const mockedUseNavigate = vi.mocked(useNavigate);

describe('<Header />', () => {
  const mockNavigate = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    mockedUseNavigate.mockReturnValue(mockNavigate);
  });

  it('should render the title and user information for a logged-in ADMIN user', () => {
    mockedUseAuth.mockReturnValue({
      user: { name: 'Test Admin', role: 'ADMIN' },
      logoutWithWarning: vi.fn(async () => true),
      loading: false,
      login: vi.fn(),
      setUser: vi.fn()
    } as any);

    render(<Header title="Painel Principal" />);

    expect(screen.getByText('Painel Principal')).toBeInTheDocument();
    expect(screen.getByText('Test Admin')).toBeInTheDocument();
    expect(screen.getByText('Administrador')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /sair/i })).toBeInTheDocument();
  });

  it('should call logout and navigate to /login when logout button is clicked', () => {
    const mockLogout = vi.fn(async () => true);
    mockedUseAuth.mockReturnValue({
      user: { name: 'Test User', role: 'CASHIER' },
      logoutWithWarning: mockLogout,
      loading: false,
      login: vi.fn(),
      setUser: vi.fn()
    } as any);

    render(<Header title="PDV" />);
    
    const logoutButton = screen.getByRole('button', { name: /sair/i });
    fireEvent.click(logoutButton);

    return waitFor(() => {
      expect(mockLogout).toHaveBeenCalledTimes(1);
      expect(mockNavigate).toHaveBeenCalledWith('/login');
    });
  });

  it('should render and handle the back button when showBackButton is true', () => {
    mockedUseAuth.mockReturnValue({
      user: { name: 'Test User', role: 'CASHIER' },
      logoutWithWarning: vi.fn(async () => true),
      loading: false,
      login: vi.fn(),
      setUser: vi.fn()
    } as any);

    render(<Header title="Relatórios" showBackButton backTo="/dashboard" />);

    const backButton = screen.getByRole('button', { name: /voltar/i });
    expect(backButton).toBeInTheDocument();

    fireEvent.click(backButton);
    expect(mockNavigate).toHaveBeenCalledWith('/dashboard');
  });

  it('should not render user info or logout button when user is null', () => {
    mockedUseAuth.mockReturnValue({
      user: null,
      logoutWithWarning: vi.fn(async () => true),
      loading: false,
      login: vi.fn(),
      setUser: vi.fn()
    } as any);

    render(<Header title="Bem-vindo" />);

    expect(screen.queryByText(/sair/i)).not.toBeInTheDocument();
    expect(screen.queryByText('Test Admin')).not.toBeInTheDocument();
  });
});
