import { useAuth } from '../contexts/AuthContext';
import { useNavigate } from 'react-router-dom';

interface HeaderProps {
  title: string;
  showBackButton?: boolean;
  backTo?: string;
}

export function Header({ title, showBackButton = false, backTo = '/' }: HeaderProps) {
  const { user, logoutWithWarning } = useAuth();
  const navigate = useNavigate();

  const handleLogout = async () => {
    const confirmed = await logoutWithWarning();
    if (!confirmed) return;
    navigate('/login');
  };

  const getRoleBadge = (role: string) => {
    const styles = {
      ADMIN: 'bg-violet-100 text-violet-800 border border-violet-200',
      CASHIER: 'bg-emerald-100 text-emerald-800 border border-emerald-200',
      GATE: 'bg-blue-100 text-blue-800 border border-blue-200',
    };
    const labels = {
      ADMIN: 'Administrador',
      CASHIER: 'Caixa',
      GATE: 'Portaria',
    };

    return { style: styles[role as keyof typeof styles], label: labels[role as keyof typeof labels] };
  };

  const badge = user ? getRoleBadge(user.role) : null;

  return (
    <header className="rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm flex justify-between items-center">
      <div className="flex items-center gap-3">
        <h1 className="text-xl font-bold text-slate-900">{title}</h1>
        {showBackButton && (
          <button
            onClick={() => navigate(backTo)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            Voltar
          </button>
        )}
      </div>

      {user && (
        <div className="flex items-center gap-3">
          <div className="text-right">
            <p className="font-semibold text-slate-800 text-sm">{user.name}</p>
            {badge && <span className={`text-xs px-2 py-1 rounded ${badge.style}`}>{badge.label}</span>}
          </div>
          <button
            onClick={handleLogout}
            className="rounded-lg bg-rose-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-rose-700"
          >
            Sair
          </button>
        </div>
      )}
    </header>
  );
}
