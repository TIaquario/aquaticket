import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { usePublicOperationalStatus } from '../hooks/usePublicOperationalStatus';
import { BRAND_MEMORY_SHORT } from '../lib/brandNarrative';
import { API_BASE_URL } from '../lib/apiBase';

type SocialProvider = 'google' | 'facebook' | 'apple';

export function LoginPage() {
  const navigate = useNavigate();
  const { login, completeOAuthSession } = useAuth();
  const { operationalStatus } = usePublicOperationalStatus();
  const [formData, setFormData] = useState({
    email: '',
    password: '',
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSocialLogin = (provider: SocialProvider) => {
    const redirectTo = encodeURIComponent('/login');
    window.location.href = `${API_BASE_URL}/api/public/auth/oauth/${provider}/start?redirectTo=${redirectTo}`;
  };

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const oauth = params.get('oauth');
    if (!oauth) return;

    if (oauth === 'error') {
      setError(params.get('message') || 'Falha no login social');
      window.history.replaceState({}, document.title, '/login');
      return;
    }

    const token = params.get('token') || '';
    const customerEncoded = params.get('customer') || '';
    if (!token || !customerEncoded) {
      setError('Retorno OAuth invalido.');
      window.history.replaceState({}, document.title, '/login');
      return;
    }

    try {
      const json = atob(customerEncoded.replace(/-/g, '+').replace(/_/g, '/'));
      const customer = JSON.parse(json);
      completeOAuthSession(token, customer);
      window.history.replaceState({}, document.title, '/login');
      navigate('/minha-conta');
    } catch {
      setError('Nao foi possivel concluir o login social.');
      window.history.replaceState({}, document.title, '/login');
    }
  }, [completeOAuthSession, navigate]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      await login(formData.email, formData.password);
      navigate('/minha-conta');
    } catch (err: unknown) {
      setError((err as { message?: string })?.message || 'Erro ao fazer login');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="public-shell flex min-h-screen items-center justify-center px-4 py-12 text-slate-900">
      <div className="w-full max-w-md">
        <div className="mb-8 text-center">
          <Link to="/" className="inline-flex items-center justify-center rounded-xl border border-cyan-300/60 bg-cyan-50 p-3">
            <img src="/branding/logo-aquaticket.png" alt="AquaTicket" className="h-10 w-auto" />
          </Link>
          <h1 className="mt-4 text-3xl font-black text-slate-950">Bem-vindo de volta</h1>
          <p className="mt-2 text-slate-900">Acesse sua conta para continuar a planejar momentos que podem virar lembranças para a vida toda.</p>
          <p className="mt-3 text-xs font-semibold uppercase tracking-[0.18em] text-cyan-700">
            {BRAND_MEMORY_SHORT}
          </p>
        </div>

        <div className="public-panel rounded-2xl border border-cyan-300/45 bg-white/90 p-8 shadow-2xl shadow-cyan-200/60">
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
              <label className="mb-2 block text-sm font-semibold text-slate-950">E-mail</label>
              <input
                type="email"
                value={formData.email}
                onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                className="public-input w-full rounded-xl border border-cyan-300/50 bg-white px-4 py-3 text-slate-950 placeholder:text-slate-500 outline-none ring-cyan-300 transition focus:ring"
                placeholder="seu@email.com"
                required
              />
            </div>

            <div>
              <label className="mb-2 block text-sm font-semibold text-slate-950">Senha</label>
              <input
                type="password"
                value={formData.password}
                onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                className="public-input w-full rounded-xl border border-cyan-300/50 bg-white px-4 py-3 text-slate-950 placeholder:text-slate-500 outline-none ring-cyan-300 transition focus:ring"
                placeholder="Digite sua senha"
                required
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="public-action w-full rounded-xl bg-cyan-400 py-4 text-lg font-black text-slate-950 transition hover:bg-cyan-300 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loading ? 'Entrando...' : 'Entrar'}
            </button>
          </form>

          <div className="my-5 flex items-center gap-3">
            <div className="h-px flex-1 bg-cyan-200" />
            <span className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">ou</span>
            <div className="h-px flex-1 bg-cyan-200" />
          </div>

          <div className="space-y-3">
            <button
              type="button"
              onClick={() => handleSocialLogin('google')}
              className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-bold text-slate-900 transition hover:bg-slate-50"
            >
              Entrar com o Google
            </button>
            <button
              type="button"
              onClick={() => handleSocialLogin('facebook')}
              className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-bold text-slate-900 transition hover:bg-slate-50"
            >
              Entrar com o Facebook
            </button>
            <button
              type="button"
              onClick={() => handleSocialLogin('apple')}
              className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-bold text-slate-900 transition hover:bg-slate-50"
            >
              Entrar com o Apple ID
            </button>
          </div>

          <div className="mt-6 text-center text-sm text-slate-800">
            Não tem uma conta?{' '}
            <Link to="/registrar" className="font-bold text-slate-950 hover:text-slate-700">
              Criar conta grátis
            </Link>
          </div>
        </div>

        <div className="mt-6 text-center">
          <Link to="/" className="text-sm font-semibold text-slate-900 hover:text-slate-700">
            ← Voltar para a loja
          </Link>
        </div>
      </div>
    </div>
  );
}

