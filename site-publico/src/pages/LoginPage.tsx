import { useState } from 'react';
import type { FormEvent } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { usePublicOperationalStatus } from '../hooks/usePublicOperationalStatus';

export function LoginPage() {
  const navigate = useNavigate();
  const { login } = useAuth();
  const { operationalStatus } = usePublicOperationalStatus();
  const [formData, setFormData] = useState({
    email: '',
    password: '',
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      await login(formData.email, formData.password);
      navigate('/minha-conta');
    } catch (err: any) {
      setError(err.message || 'Erro ao fazer login');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="public-shell flex min-h-screen items-center justify-center px-4 py-12 text-slate-800">
      <div className="w-full max-w-md">
        <div className="mb-8 text-center">
          <Link to="/" className="inline-flex items-center justify-center rounded-xl border border-cyan-300/60 bg-cyan-50 p-3">
            <img src="/branding/logo-aquaticket.png" alt="AquaTicket" className="h-10 w-auto" />
          </Link>
          <h1 className="mt-4 text-3xl font-black text-cyan-900">Bem-vindo de volta</h1>
          <p className="mt-2 text-slate-700">Acesse sua conta para concluir suas compras com rapidez.</p>
        </div>

        <div className="rounded-2xl border border-cyan-300/45 bg-white/90 p-8 shadow-2xl shadow-cyan-200/60">
          {!operationalStatus.isOpen && (
            <div className="mb-5 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-amber-800">
              <p className="text-xs font-bold uppercase tracking-wide">Venda online pausada</p>
              <p className="mt-1 text-sm">{operationalStatus.message}</p>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-5">
            {error && (
              <div className="rounded-xl border border-rose-300/50 bg-rose-50 p-3 text-sm font-semibold text-rose-800">
                {error}
              </div>
            )}

            <div>
              <label className="mb-2 block text-sm font-semibold text-cyan-900">E-mail</label>
              <input
                type="email"
                value={formData.email}
                onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                className="w-full rounded-xl border border-cyan-300/50 bg-white px-4 py-3 text-cyan-900 outline-none ring-cyan-300 transition focus:ring"
                placeholder="seu@email.com"
                required
              />
            </div>

            <div>
              <label className="mb-2 block text-sm font-semibold text-cyan-900">Senha</label>
              <input
                type="password"
                value={formData.password}
                onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                className="w-full rounded-xl border border-cyan-300/50 bg-white px-4 py-3 text-cyan-900 outline-none ring-cyan-300 transition focus:ring"
                placeholder="Digite sua senha"
                required
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-xl bg-cyan-400 py-4 text-lg font-black text-slate-950 transition hover:bg-cyan-300 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loading ? 'Entrando...' : 'Entrar'}
            </button>
          </form>

          <div className="mt-6 text-center text-sm text-slate-600">
            Nao tem uma conta?{' '}
            <Link to="/registrar" className="font-bold text-cyan-700 hover:text-cyan-900">
              Criar conta gratis
            </Link>
          </div>
        </div>

        <div className="mt-6 text-center">
          <Link to="/" className="text-sm font-semibold text-cyan-900/80 hover:text-cyan-900">
            ← Voltar para a loja
          </Link>
        </div>
      </div>
    </div>
  );
}
