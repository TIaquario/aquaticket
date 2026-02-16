import { useAuth } from '../contexts/AuthContext';
import { useNavigate } from 'react-router-dom';

interface HeaderProps {
  title: string;
  showBackButton?: boolean;
  backTo?: string;
}

export function Header({ title, showBackButton = false, backTo = '/' }: HeaderProps) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const getRoleBadge = (role: string) => {
    const styles = {
      ADMIN: 'bg-purple-600 text-white',
      CASHIER: 'bg-green-600 text-white',
      GATE: 'bg-blue-600 text-white',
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
    <header className="bg-blue-600 text-white p-4 shadow-md flex justify-between items-center">
      <div className="flex items-center gap-4">
        <h1 className="text-2xl font-bold">{title}</h1>
        {showBackButton && (
          <button
            onClick={() => navigate(backTo)}
            className="bg-white text-blue-600 px-4 py-2 rounded hover:bg-gray-100 font-semibold"
          >
            Voltar
          </button>
        )}
      </div>
      
      {user && (
        <div className="flex items-center gap-4">
          <div className="text-right">
            <p className="font-semibold">{user.name}</p>
            {badge && (
              <span className={`text-xs px-2 py-1 rounded ${badge.style}`}>
                {badge.label}
              </span>
            )}
          </div>
          <button
            onClick={handleLogout}
            className="bg-red-500 text-white px-4 py-2 rounded hover:bg-red-600 font-semibold"
          >
            Sair
          </button>
        </div>
      )}
    </header>
  );
}
