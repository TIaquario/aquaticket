import { useEffect, useState } from 'react';
import type { FormEvent, KeyboardEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';

export function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [capsLockOn, setCapsLockOn] = useState(false);

  const { login, user } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (!user) return;
    if (user.role === 'ADMIN') navigate('/admin');
    else if (user.role === 'CASHIER') navigate('/');
    else if (user.role === 'GATE') navigate('/portaria');
  }, [user, navigate]);

  const updateCapsLockState = (event: KeyboardEvent<HTMLInputElement>) => {
    setCapsLockOn(Boolean(event.getModifierState?.('CapsLock')));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setIsLoading(true);

    try {
      await login(email, password);
    } catch (err: unknown) {
      const message =
        err && typeof err === 'object' && 'message' in err && typeof (err as { message?: unknown }).message === 'string'
          ? ((err as { message?: string }).message || 'Erro ao fazer login')
          : 'Erro ao fazer login';
      setError(message);
      setIsLoading(false);
    }
  };

  if (user) return null;

  return (
    <div className="min-h-screen bg-[radial-gradient(circle_at_top,#eff6ff_0%,#e2e8f0_42%,#cbd5e1_100%)] px-4 py-6 sm:px-6 lg:px-8">
      <div className="mx-auto grid min-h-[calc(100vh-3rem)] w-full max-w-5xl overflow-hidden rounded-[28px] border border-slate-200/80 bg-white/92 shadow-[0_20px_60px_rgba(15,23,42,0.14)] lg:grid-cols-[1fr_minmax(360px,420px)]">
        <section className="relative flex min-h-[240px] flex-col justify-between overflow-hidden bg-[linear-gradient(145deg,#082f49_0%,#0f172a_58%,#1d4ed8_100%)] p-6 text-white sm:p-8 lg:min-h-full lg:p-10">
          <div className="absolute inset-0 opacity-70">
            <div className="absolute left-[-10%] top-[-8%] h-44 w-44 rounded-full bg-cyan-300/20 blur-3xl sm:h-56 sm:w-56" />
            <div className="absolute bottom-[-10%] right-[-6%] h-48 w-48 rounded-full bg-emerald-300/16 blur-3xl sm:h-60 sm:w-60" />
          </div>

          <div className="relative z-10">
            <img src="/branding/logo-aquaticket.png" alt="AquaTicket" className="h-10 w-auto rounded-md bg-white/10 p-1.5 sm:h-11" />
            <p className="mt-6 text-[11px] font-semibold uppercase tracking-[0.34em] text-cyan-200 sm:mt-8">PDV Bilheteria</p>
            <h1 className="mt-3 max-w-lg text-[clamp(2.4rem,5vw,4.4rem)] font-black leading-[0.94]">
              Acesso simples
              <span className="block bg-gradient-to-r from-white via-cyan-100 to-emerald-100 bg-clip-text text-transparent">
                para operar.
              </span>
            </h1>
            <p className="mt-4 max-w-xl text-sm leading-relaxed text-slate-200 sm:text-base">
              Entre no sistema para continuar a venda, o caixa e a operação do atendimento com clareza e rapidez.
            </p>
          </div>

          <div className="relative z-10 mt-8 rounded-2xl border border-white/10 bg-white/8 p-4 backdrop-blur lg:mt-10">
            <p className="text-[11px] font-semibold uppercase tracking-[0.28em] text-cyan-200">Acesso seguro</p>
            <p className="mt-2 text-sm text-slate-100">Aviso de Caps Lock e visualização da senha para reduzir erros de digitação.</p>
          </div>
        </section>

        <section className="flex items-center justify-center p-6 sm:p-8 lg:p-10">
          <div className="w-full max-w-sm">
            <p className="text-[11px] font-semibold uppercase tracking-[0.32em] text-cyan-700">Login</p>
            <h2 className="mt-3 text-3xl font-black leading-tight text-slate-900 sm:text-4xl">Entrar no sistema</h2>
            <p className="mt-3 text-sm leading-relaxed text-slate-600">
              Use seu e-mail e senha para acessar o ambiente interno.
            </p>

            <form onSubmit={handleSubmit} className="mt-8 space-y-5">
              <div>
                <label htmlFor="email" className="mb-1.5 block text-sm font-semibold text-slate-700">
                  E-mail
                </label>
                <input
                  id="email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  autoComplete="username"
                  disabled={isLoading}
                  placeholder="seu@email.com"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-3 text-sm outline-none transition focus:border-cyan-500 focus:ring-2 focus:ring-cyan-500/25"
                />
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between gap-3">
                  <label htmlFor="password" className="block text-sm font-semibold text-slate-700">
                    Senha
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowPassword((value) => !value)}
                    className="text-xs font-semibold text-cyan-700 hover:text-cyan-800"
                  >
                    {showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                  </button>
                </div>

                <div className="relative">
                  <input
                    id="password"
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    onKeyDown={updateCapsLockState}
                    onKeyUp={updateCapsLockState}
                    onBlur={() => setCapsLockOn(false)}
                    required
                    autoComplete="current-password"
                    disabled={isLoading}
                    placeholder="Digite sua senha"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-3 pr-24 text-sm outline-none transition focus:border-cyan-500 focus:ring-2 focus:ring-cyan-500/25"
                  />
                  <div className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-400">
                    {showPassword ? 'Visível' : 'Oculta'}
                  </div>
                </div>

                {capsLockOn && (
                  <div className="mt-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-800">
                    Caps Lock ligado. Verifique a digitação da senha.
                  </div>
                )}
              </div>

              {error && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-700">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={isLoading}
                className="w-full rounded-xl bg-[linear-gradient(90deg,#0f172a_0%,#0f766e_48%,#06b6d4_100%)] py-3 text-sm font-bold text-white shadow-[0_14px_30px_rgba(6,182,212,0.18)] transition hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isLoading ? 'Entrando...' : 'Entrar'}
              </button>
            </form>

            <div className="mt-6 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs leading-relaxed text-slate-500">
              Aquário de Ubatuba • sistema interno de bilheteria e operação.
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
