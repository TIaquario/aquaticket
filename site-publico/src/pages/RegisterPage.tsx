import { useState } from 'react';
import type { FormEvent } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { usePublicOperationalStatus } from '../hooks/usePublicOperationalStatus';
import { BRAND_MEMORY_SHORT } from '../lib/brandNarrative';

export function RegisterPage() {
  const navigate = useNavigate();
  const { register } = useAuth();
  const { operationalStatus } = usePublicOperationalStatus();
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    password: '',
    confirmPassword: '',
    phone: '',
    document: '',
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');

    if (formData.password !== formData.confirmPassword) {
      setError('As senhas não conferem.');
      return;
    }

    if (formData.password.length < 6) {
      setError('A senha deve ter no minimo 6 caracteres.');
      return;
    }

    setLoading(true);

    try {
      await register({
        name: formData.name,
        email: formData.email,
        password: formData.password,
        phone: formData.phone || undefined,
        document: formData.document || undefined,
      });
      navigate('/minha-conta');
    } catch (err: unknown) {
      setError((err as { message?: string })?.message || 'Erro ao criar conta');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="public-shell flex min-h-screen items-center justify-center px-4 py-12 text-slate-800">
      <div className="w-full max-w-lg">
        <div className="mb-8 text-center">
          <Link to="/" className="inline-flex items-center justify-center rounded-xl border border-cyan-300/60 bg-cyan-50 p-3">
            <img
              src="/branding/logo-aquaticket.png"
              alt="AquaTicket"
              className="h-10 w-16 shrink-0 object-contain"
              style={{ maxWidth: '64px', maxHeight: '40px' }}
            />
          </Link>
          <h1 className="mt-4 text-3xl font-black text-cyan-900">Criar conta</h1>
          <p className="mt-2 text-slate-700">Cadastre-se para comprar rápido e guardar com facilidade os ingressos dos seus próximos momentos em família.</p>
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

          <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
              <div className="rounded-xl border border-rose-300/50 bg-rose-50 p-3 text-sm font-semibold text-rose-800">
                {error}
              </div>
            )}

            <div>
              <label className="mb-2 block text-sm font-semibold text-cyan-900">Nome completo *</label>
              <input
                type="text"
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                className="public-input w-full rounded-xl border border-cyan-300/50 bg-white px-4 py-3 text-cyan-900 outline-none ring-cyan-300 transition focus:ring"
                placeholder="Nome e sobrenome"
                required
              />
            </div>

            <div>
              <label className="mb-2 block text-sm font-semibold text-cyan-900">E-mail *</label>
              <input
                type="email"
                value={formData.email}
                onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                className="public-input w-full rounded-xl border border-cyan-300/50 bg-white px-4 py-3 text-cyan-900 outline-none ring-cyan-300 transition focus:ring"
                placeholder="seu@email.com"
                required
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="mb-2 block text-sm font-semibold text-cyan-900">Telefone</label>
                <input
                  type="tel"
                  value={formData.phone}
                  onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                  className="public-input w-full rounded-xl border border-cyan-300/50 bg-white px-4 py-3 text-cyan-900 outline-none ring-cyan-300 transition focus:ring"
                  placeholder="(11) 99999-9999"
                />
              </div>
              <div>
                <label className="mb-2 block text-sm font-semibold text-cyan-900">CPF</label>
                <input
                  type="text"
                  value={formData.document}
                  onChange={(e) => setFormData({ ...formData, document: e.target.value })}
                  className="public-input w-full rounded-xl border border-cyan-300/50 bg-white px-4 py-3 text-cyan-900 outline-none ring-cyan-300 transition focus:ring"
                  placeholder="000.000.000-00"
                  maxLength={14}
                />
              </div>
            </div>

            <div>
              <label className="mb-2 block text-sm font-semibold text-cyan-900">Senha *</label>
              <input
                type="password"
                value={formData.password}
                onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                className="public-input w-full rounded-xl border border-cyan-300/50 bg-white px-4 py-3 text-cyan-900 outline-none ring-cyan-300 transition focus:ring"
                placeholder="Mínimo de 6 caracteres"
                minLength={6}
                required
              />
            </div>

            <div>
              <label className="mb-2 block text-sm font-semibold text-cyan-900">Confirmar senha *</label>
              <input
                type="password"
                value={formData.confirmPassword}
                onChange={(e) => setFormData({ ...formData, confirmPassword: e.target.value })}
                className="public-input w-full rounded-xl border border-cyan-300/50 bg-white px-4 py-3 text-cyan-900 outline-none ring-cyan-300 transition focus:ring"
                placeholder="Repita a senha"
                required
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="public-action mt-2 w-full rounded-xl bg-cyan-400 py-4 text-lg font-black text-slate-950 transition hover:bg-cyan-300 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loading ? 'Criando conta...' : 'Criar conta gratis'}
            </button>
          </form>

          <div className="mt-6 text-center text-sm text-slate-600">
            Já tem uma conta?{' '}
            <Link to="/login" className="font-bold text-cyan-700 hover:text-cyan-900">
              Fazer login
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

