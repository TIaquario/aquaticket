import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { usePublicOperationalStatus } from '../hooks/usePublicOperationalStatus';
import { BRAND_MEMORY_SHORT } from '../lib/brandNarrative';
import { API_BASE_URL } from '../lib/apiBase';

type SocialProvider = 'google' | 'facebook' | 'apple';

function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5">
      <path fill="#EA4335" d="M12 10.2v3.9h5.5c-.2 1.3-1.6 3.9-5.5 3.9-3.3 0-6-2.8-6-6.1s2.7-6.1 6-6.1c1.9 0 3.1.8 3.8 1.5l2.6-2.6C16.7 3 14.6 2 12 2 6.9 2 2.8 6.1 2.8 11.2S6.9 20.4 12 20.4c6.9 0 9.2-4.8 9.2-7.3 0-.5 0-.9-.1-1.3H12z" />
      <path fill="#34A853" d="M2.8 11.2c0 1.6.4 3.1 1.1 4.4l3.6-2.8c-.3-.5-.5-1.1-.5-1.8s.2-1.3.5-1.8L3.9 6.8c-.7 1.3-1.1 2.8-1.1 4.4z" />
      <path fill="#FBBC05" d="M12 20.4c2.5 0 4.7-.8 6.2-2.3l-3-2.4c-.8.6-1.8 1-3.2 1-2.5 0-4.6-1.7-5.4-4l-3.7 2.9C4.6 18.6 8 20.4 12 20.4z" />
      <path fill="#4285F4" d="M21.2 11.1H12V15h5.3c-.3 1.2-1.2 2.2-2.2 2.9l3 2.4c1.8-1.6 3.1-4.1 3.1-7.1 0-.7-.1-1.4-.2-2.1z" />
    </svg>
  );
}

function FacebookIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5">
      <path fill="#1877F2" d="M24 12a12 12 0 1 0-13.9 11.9v-8.4H7v-3.5h3.1V9.3c0-3.1 1.9-4.8 4.6-4.8 1.3 0 2.7.2 2.7.2v3h-1.5c-1.5 0-1.9.9-1.9 1.8v2.2h3.3l-.5 3.5h-2.8v8.4A12 12 0 0 0 24 12z" />
      <path fill="#fff" d="M16.8 15.5l.5-3.5H14v-2.2c0-1 .5-1.8 1.9-1.8h1.5v-3s-1.4-.2-2.7-.2c-2.8 0-4.6 1.7-4.6 4.8v2.7H7v3.5h3.1v8.4c.6.1 1.3.2 1.9.2.7 0 1.3-.1 1.9-.2v-8.4h2.9z" />
    </svg>
  );
}

function AppleIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5">
      <path
        fill="currentColor"
        d="M16.9 12.7c0-2 1.7-3 1.8-3.1-1-1.5-2.6-1.7-3.1-1.8-1.3-.1-2.5.8-3.2.8-.6 0-1.7-.8-2.8-.8-1.4 0-2.8.8-3.5 2-.7 1.2-1.5 3.4-.4 5.9.6 1.3 1.3 2.7 2.3 2.7s1.3-.6 2.5-.6 1.5.6 2.5.6c1 0 1.6-1.3 2.2-2.7.7-1.5 1-3 1-3zm-2.3-6.3c.5-.6.8-1.4.7-2.2-.7 0-1.6.4-2.1 1-.5.5-.9 1.3-.8 2.1.8.1 1.6-.3 2.2-.9z"
      />
    </svg>
  );
}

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
  const getPostLoginRedirect = (): string => {
    const params = new URLSearchParams(window.location.search);
    const redirectTo = String(params.get('redirectTo') || '').trim();
    if (redirectTo.startsWith('/')) return redirectTo;
    return '/minha-conta';
  };

  const handleSocialLogin = (provider: SocialProvider) => {
    const postLoginRedirect = encodeURIComponent(getPostLoginRedirect());
    const redirectTo = encodeURIComponent(`/login?redirectTo=${postLoginRedirect}`);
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
      const destination = getPostLoginRedirect();
      window.history.replaceState({}, document.title, destination);
      navigate(destination, { replace: true });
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
      navigate(getPostLoginRedirect(), { replace: true });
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
            <img
              src="/branding/logo-aquaticket.png"
              alt="AquaTicket"
              className="h-10 w-16 shrink-0 object-contain"
              style={{ maxWidth: '64px', maxHeight: '40px' }}
            />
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
              className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-sm font-bold text-slate-900 transition hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-cyan-300"
            >
              <GoogleIcon />
              Entrar com o Google
            </button>
            <button
              type="button"
              onClick={() => handleSocialLogin('facebook')}
              className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl border border-[#1877F2] bg-[#1877F2] px-4 text-sm font-bold text-white transition hover:bg-[#166FE5] focus:outline-none focus:ring-2 focus:ring-cyan-300"
            >
              <FacebookIcon />
              Entrar com o Facebook
            </button>
            <button
              type="button"
              onClick={() => handleSocialLogin('apple')}
              className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl border border-black bg-black px-4 text-sm font-bold text-white transition hover:bg-zinc-900 focus:outline-none focus:ring-2 focus:ring-cyan-300"
            >
              <AppleIcon />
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
