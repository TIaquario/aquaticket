import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import '../styles/Sidebar.css';

interface MenuItem {
  path: string;
  icon: string;
  label: string;
  roles: string[];
}

const menuItems: MenuItem[] = [
  { path: '/', icon: '🏪', label: 'PDV', roles: ['CASHIER', 'ADMIN'] },
  { path: '/portaria', icon: '🚪', label: 'Portaria', roles: ['GATE', 'ADMIN'] },
  { path: '/fechamento-caixa', icon: '💰', label: 'Fechar Caixa', roles: ['CASHIER', 'ADMIN'] },
  { path: '/cortesia', icon: '🎫', label: 'Cortesias', roles: ['ADMIN'] },
  { path: '/relatorio/cortesias', icon: '📋', label: 'Relatório Cortesias', roles: ['ADMIN'] },
  { path: '/relatorios', icon: '📊', label: 'Relatórios', roles: ['ADMIN'] },
  { path: '/gerenciar-ingressos', icon: '🎟️', label: 'Gerenciar Ingressos', roles: ['ADMIN'] },
  { path: '/api-keys', icon: '🔑', label: 'API Keys E-commerce', roles: ['ADMIN'] },
  { path: '/admin-tef', icon: '🏦', label: 'Admin TEF', roles: ['ADMIN'] },
  { path: '/admin', icon: '📈', label: 'Dashboard', roles: ['ADMIN'] },
  { path: '/users', icon: '👥', label: 'Usuários', roles: ['ADMIN'] },
];

export function Sidebar() {
  const { user, logout } = useAuth();
  const location = useLocation();
  const [isCollapsed, setIsCollapsed] = useState(() => {
    const saved = localStorage.getItem('sidebar-collapsed');
    return saved === 'true';
  });

  if (!user) return null;

  const handleToggle = () => {
    const newState = !isCollapsed;
    setIsCollapsed(newState);
    localStorage.setItem('sidebar-collapsed', String(newState));
  };

  const filteredItems = menuItems.filter((item) =>
    item.roles.includes(user.role)
  );

  const getRoleBadge = (role: string) => {
    const badges: Record<string, { label: string; color: string }> = {
      ADMIN: { label: 'Admin', color: 'bg-purple-500' },
      CASHIER: { label: 'Caixa', color: 'bg-blue-500' },
      GATE: { label: 'Portaria', color: 'bg-green-500' },
    };
    return badges[role] || { label: role, color: 'bg-gray-500' };
  };

  const badge = getRoleBadge(user.role);

  return (
    <>
      {/* Botão toggle para mobile */}
      <button
        className="sidebar-toggle-mobile"
        onClick={handleToggle}
      >
        {isCollapsed ? '☰' : '✕'}
      </button>

      <aside className={`sidebar ${isCollapsed ? 'collapsed' : ''}`}>
        {/* Header do sidebar */}
        <div className="sidebar-header">
          <div className="sidebar-logo">
            <span className="logo-icon">🐠</span>
            {!isCollapsed && <span className="logo-text">AquaTicket</span>}
          </div>
          
          {/* Botão toggle para desktop */}
          <button
            className="sidebar-toggle"
            onClick={handleToggle}
            title={isCollapsed ? 'Expandir' : 'Recolher'}
          >
            {isCollapsed ? '→' : '←'}
          </button>
        </div>

        {/* Informações do usuário */}
        {!isCollapsed && (
          <div className="sidebar-user">
            <div className="user-avatar">
              {user.name.charAt(0).toUpperCase()}
            </div>
            <div className="user-info">
              <div className="user-name">{user.name}</div>
              <div className="user-email">{user.email}</div>
              <span className={`user-badge ${badge.color}`}>
                {badge.label}
              </span>
            </div>
          </div>
        )}

        {isCollapsed && (
          <div className="sidebar-user-collapsed">
            <div className="user-avatar-small">
              {user.name.charAt(0).toUpperCase()}
            </div>
          </div>
        )}

        {/* Menu de navegação */}
        <nav className="sidebar-nav">
          {filteredItems.map((item) => {
            const isActive = location.pathname === item.path;
            return (
              <Link
                key={item.path}
                to={item.path}
                className={`nav-item ${isActive ? 'active' : ''}`}
                title={isCollapsed ? item.label : ''}
              >
                <span className="nav-icon">{item.icon}</span>
                {!isCollapsed && <span className="nav-label">{item.label}</span>}
                {isActive && <span className="nav-indicator" />}
              </Link>
            );
          })}
        </nav>

        {/* Botão de logout */}
        <div className="sidebar-footer">
          <button
            onClick={logout}
            className="logout-btn"
            title={isCollapsed ? 'Sair' : ''}
          >
            <span className="nav-icon">🚪</span>
            {!isCollapsed && <span>Sair</span>}
          </button>
        </div>
      </aside>

      {/* Overlay para mobile */}
      {!isCollapsed && (
        <div 
          className="sidebar-overlay"
          onClick={handleToggle}
        />
      )}
    </>
  );
}
