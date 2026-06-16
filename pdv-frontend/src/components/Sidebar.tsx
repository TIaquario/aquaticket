import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import '../styles/Sidebar.css';

interface MenuItem {
  path: string;
  icon: IconKey;
  label: string;
  roles: string[];
  description?: string;
  children?: MenuItem[];
}

type IconKey =
  | 'operacao'
  | 'pdv'
  | 'agendamentos'
  | 'gate'
  | 'caixa'
  | 'estornos'
  | 'catraca'
  | 'ingressos'
  | 'cortesia'
  | 'financeiro'
  | 'dre'
  | 'tef'
  | 'inteligencia'
  | 'modulos'
  | 'relatorios'
  | 'relatorio-cortesias'
  | 'administracao'
  | 'dashboard'
  | 'usuarios'
  | 'api'
  | 'auditoria'
  | 'configuracoes'
  | 'geral'
  | 'operacional'
  | 'pagamentos';

const menuItems: MenuItem[] = [
  {
    path: '/menu/operacao',
    icon: 'operacao',
    label: 'Operação',
    description: 'Bilheteria, portaria e atendimento',
    roles: ['CASHIER', 'GATE', 'ADMIN'],
    children: [
      { path: '/', icon: 'pdv', label: 'PDV Bilheteria', roles: ['CASHIER', 'ADMIN'] },
      { path: '/operacao/agendamentos', icon: 'agendamentos', label: 'Agendamentos', roles: ['CASHIER', 'ADMIN'] },
      { path: '/operacao/remarcacoes', icon: 'agendamentos', label: 'Remarcação E-commerce', roles: ['ADMIN'] },
      { path: '/portaria', icon: 'gate', label: 'Portaria', roles: ['GATE', 'ADMIN'] },
      { path: '/fechamento-caixa', icon: 'caixa', label: 'Caixa', roles: ['CASHIER', 'ADMIN'] },
      { path: '/operacao/estornos', icon: 'estornos', label: 'Estornos', roles: ['CASHIER', 'ADMIN'] },
      { path: '/operacao/catraca-leituras', icon: 'catraca', label: 'Leituras Catraca', roles: ['GATE', 'ADMIN'] },
      { path: '/operacao/catraca', icon: 'catraca', label: 'Comunicação Catraca', roles: ['GATE', 'ADMIN'] },
    ],
  },
  {
    path: '/menu/fiscal',
    icon: 'relatorios',
    label: 'Fiscal',
    description: 'NFS-e e documentos fiscais',
    roles: ['ADMIN'],
    children: [
      { path: '/operacao/nfse-manual', icon: 'relatorios', label: 'Emissão NFS-e', roles: ['ADMIN'] },
      { path: '/operacao/nfse-cancelamento', icon: 'estornos', label: 'Cancelamento NFS-e', roles: ['ADMIN'] },
      { path: '/operacao/nfse-emitidas', icon: 'auditoria', label: 'Notas emitidas NFS-e', roles: ['ADMIN'] },
      { path: '/operacao/nfse-diagnostico', icon: 'auditoria', label: 'Diagnóstico NFS-e', roles: ['ADMIN'] },
      { path: '/configuracoes/nfse', icon: 'operacional', label: 'Configuração NFS-e', roles: ['ADMIN'] },
    ],
  },
  {
    path: '/menu/financeiro',
    icon: 'financeiro',
    label: 'Financeiro',
    description: 'Conciliação, TEF e fechamento',
    roles: ['ADMIN'],
    children: [
      { path: '/financeiro/conciliacao', icon: 'dre', label: 'Consolidado', roles: ['ADMIN'] },
      { path: '/financeiro/contas/receber', icon: 'caixa', label: 'Contas a Receber', roles: ['ADMIN'] },
      { path: '/financeiro/contas/pagar', icon: 'caixa', label: 'Contas a Pagar', roles: ['ADMIN'] },
      { path: '/financeiro/contas/fluxo', icon: 'financeiro', label: 'Fluxo de Caixa', roles: ['ADMIN'] },
      { path: '/financeiro/contas/estrutura', icon: 'configuracoes', label: 'Estrutura Financeira', roles: ['ADMIN'] },
      { path: '/admin-tef', icon: 'tef', label: 'TEF', roles: ['ADMIN'] },
    ],
  },
  {
    path: '/menu/inteligencia',
    icon: 'inteligencia',
    label: 'Inteligência',
    description: 'Relatórios e visão executiva',
    roles: ['ADMIN'],
    children: [
      { path: '/admin', icon: 'dashboard', label: 'Painel Executivo', roles: ['ADMIN'] },
      { path: '/gestao/modulos', icon: 'modulos', label: 'Módulos', roles: ['ADMIN'] },
      { path: '/inteligencia/visitantes-tempo-real', icon: 'dashboard', label: 'Visitantes Tempo Real', roles: ['ADMIN'] },
      { path: '/inteligencia/relatorio-diario', icon: 'relatorios', label: 'Relatório Diário', roles: ['ADMIN'] },
      { path: '/cortesia', icon: 'cortesia', label: 'Cortesias', roles: ['ADMIN'] },
      { path: '/relatorios', icon: 'relatorios', label: 'Relatórios', roles: ['ADMIN'] },
      { path: '/relatorio/cortesias', icon: 'relatorio-cortesias', label: 'Cortesias', roles: ['ADMIN'] },
    ],
  },
  {
    path: '/menu/administracao',
    icon: 'administracao',
    label: 'Administração',
    description: 'Controle do sistema e acessos',
    roles: ['ADMIN'],
    children: [
      { path: '/users', icon: 'usuarios', label: 'Usuários', roles: ['ADMIN'] },
      { path: '/api-keys', icon: 'api', label: 'API Keys', roles: ['ADMIN'] },
      { path: '/auditoria/sistema', icon: 'auditoria', label: 'Auditoria', roles: ['ADMIN'] },
    ],
  },
  {
    path: '/configuracoes',
    icon: 'configuracoes',
    label: 'Configurações',
    description: 'Parâmetros globais da plataforma',
    roles: ['ADMIN'],
    children: [
      { path: '/configuracoes/geral', icon: 'geral', label: 'Geral', roles: ['ADMIN'] },
      { path: '/configuracoes/operacional', icon: 'operacional', label: 'Operacional', roles: ['ADMIN'] },
      { path: '/configuracoes/ingressos', icon: 'ingressos', label: 'Ingressos', roles: ['ADMIN'] },
      { path: '/gerenciar-ingressos', icon: 'ingressos', label: 'Gerenciar Ingressos', roles: ['ADMIN'] },
      { path: '/configuracoes/pagamentos', icon: 'pagamentos', label: 'Pagamentos', roles: ['ADMIN'] },
      { path: '/configuracoes/nfse', icon: 'operacional', label: 'NFS-e', roles: ['ADMIN'] },
    ],
  },
];

const filterMenuByRole = (items: MenuItem[], role: string): MenuItem[] => {
  return items
    .map((item) => {
      const children = item.children ? filterMenuByRole(item.children, role) : undefined;
      const hasDirectAccess = item.roles.includes(role);
      const hasChildAccess = !!children && children.length > 0;

      if (!hasDirectAccess && !hasChildAccess) return null;
      return {
        ...item,
        children,
      } as MenuItem;
    })
    .filter((item): item is MenuItem => !!item);
};

const findActiveParentPath = (items: MenuItem[], pathname: string): string | null => {
  const activeParent = items.find((item) =>
    item.children?.some((child) => pathname === child.path || pathname.startsWith(`${child.path}/`))
  );
  return activeParent?.path || null;
};

const iconPaths: Record<IconKey, string> = {
  operacao: 'M3 12h18M6 7h12M8 17h8',
  pdv: 'M4 6h16v12H4zM4 10h16',
  agendamentos: 'M7 3v3M17 3v3M4 8h16M5 6h14a1 1 0 0 1 1 1v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a1 1 0 0 1 1-1zM9 13h6M9 17h4',
  gate: 'M5 3h10v18H5zM15 12h4',
  caixa: 'M3 7h18v10H3zM7 12h10',
  estornos: 'M5 12h14M12 5l7 7-7 7',
  catraca: 'M4 7h16v10H4zM8 7V5h8v2M8 17v2h8v-2M12 9v6',
  ingressos: 'M4 8h16v8H4zM8 8v8M16 8v8',
  cortesia: 'M12 4l2.5 4.5L20 9l-4 3.5 1 5L12 15l-5 2.5 1-5L4 9l5.5-.5z',
  financeiro: 'M4 16l4-4 3 3 5-6 4 2',
  dre: 'M5 18h14M8 14V9M12 14V6M16 14v-3',
  tef: 'M4 7h16v10H4zM8 13h2',
  inteligencia: 'M12 3a5 5 0 0 1 5 5c0 2-1 3-2 4v2H9v-2c-1-1-2-2-2-4a5 5 0 0 1 5-5zM10 19h4',
  modulos: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  relatorios: 'M5 19V5M5 19h14M9 16v-4M13 16V8M17 16v-6',
  'relatorio-cortesias': 'M4 5h12l4 4v10H4zM16 5v4h4',
  administracao: 'M4 12h16M12 4v16M6 6l12 12M18 6 6 18',
  dashboard: 'M4 4h7v7H4zM13 4h7v4h-7zM13 10h7v11h-7zM4 13h7v8H4z',
  usuarios: 'M12 11a3 3 0 1 0-3-3 3 3 0 0 0 3 3zM5 20a7 7 0 0 1 14 0',
  api: 'M8 6h8v12H8zM3 10h5M16 10h5M3 14h5M16 14h5',
  auditoria: 'M12 3l7 4v5c0 5-3.5 8.5-7 9-3.5-.5-7-4-7-9V7l7-4zM9 12l2 2 4-4',
  configuracoes: 'M12 8a4 4 0 1 0 4 4 4 4 0 0 0-4-4zM12 3v3M12 18v3M3 12h3M18 12h3M5.5 5.5l2 2M16.5 16.5l2 2M18.5 5.5l-2 2M7.5 16.5l-2 2',
  geral: 'M12 3v18M3 12h18',
  operacional: 'M4 14l5-5 4 4 7-7M20 10v3h-3',
  pagamentos: 'M12 3v18M8 7h6a3 3 0 1 1 0 6H10a3 3 0 1 0 0 6h6',
};

function MenuIcon({ icon }: { icon: IconKey }) {
  return (
    <svg className="menu-glyph" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
      <path d={iconPaths[icon]} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function Sidebar() {
  const { user, logoutWithWarning } = useAuth();
  const location = useLocation();
  const [menuSearch, setMenuSearch] = useState('');
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth <= 768 : false
  );
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  const [isCollapsed, setIsCollapsed] = useState(() => {
    const saved = localStorage.getItem('sidebar-collapsed');
    return saved === 'true';
  });

  useEffect(() => {
    const onResize = () => {
      const mobileNow = window.innerWidth <= 768;
      setIsMobile(mobileNow);
      if (!mobileNow) {
        setIsMobileMenuOpen(false);
      }
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    document.body.classList.toggle('sidebar-mobile-open', isMobile && isMobileMenuOpen);
    return () => {
      document.body.classList.remove('sidebar-mobile-open');
    };
  }, [isMobile, isMobileMenuOpen]);

  useEffect(() => {
    const handleCollapseRequest = () => {
      if (isMobile) {
        setIsMobileMenuOpen(false);
        return;
      }

      if (!isCollapsed) {
        setIsCollapsed(true);
        localStorage.setItem('sidebar-collapsed', 'true');
        window.dispatchEvent(new CustomEvent('sidebar:toggle', { detail: { collapsed: true } }));
      }
    };

    window.addEventListener('sidebar:collapse-request', handleCollapseRequest as EventListener);
    return () => {
      window.removeEventListener('sidebar:collapse-request', handleCollapseRequest as EventListener);
    };
  }, [isMobile, isCollapsed]);

  const filteredItems = useMemo(() => {
    if (!user) return [];
    return filterMenuByRole(menuItems, user.role);
  }, [user]);

  const visibleItems = useMemo(() => {
    const query = menuSearch
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim();

    if (!query) return filteredItems;

    const match = (text: string) =>
      text
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .includes(query);

    const applySearch = (items: MenuItem[]): MenuItem[] =>
      items
        .map((item) => {
          const labelMatch = match(item.label);
          const searchedChildren = item.children ? applySearch(item.children) : undefined;
          const hasChildAccess = !!searchedChildren && searchedChildren.length > 0;

          if (!labelMatch && !hasChildAccess) return null;

          return {
            ...item,
            children: item.children ? (labelMatch ? item.children : searchedChildren) : undefined,
          } as MenuItem;
        })
        .filter((item): item is MenuItem => !!item);

    return applySearch(filteredItems);
  }, [filteredItems, menuSearch]);

  const [openSubmenu, setOpenSubmenu] = useState<string | null>(() => null);
  const effectiveOpenSubmenu = useMemo(() => {
    if (!user || (!isMobile && isCollapsed)) return null;
    if (openSubmenu) return openSubmenu;
    return findActiveParentPath(filteredItems, location.pathname);
  }, [user, isMobile, isCollapsed, openSubmenu, filteredItems, location.pathname]);

  if (!user) return null;

  const handleToggle = () => {
    if (isMobile) {
      setIsMobileMenuOpen((prev) => !prev);
      return;
    }
    const next = !isCollapsed;
    setIsCollapsed(next);
    localStorage.setItem('sidebar-collapsed', String(next));
    window.dispatchEvent(new CustomEvent('sidebar:toggle', { detail: { collapsed: next } }));
  };

  const handleSubmenuToggle = (path: string) => {
    if (!isMobile && isCollapsed) {
      setIsCollapsed(false);
      localStorage.setItem('sidebar-collapsed', 'false');
      window.dispatchEvent(new CustomEvent('sidebar:toggle', { detail: { collapsed: false } }));
      setOpenSubmenu(path);
      return;
    }
    setOpenSubmenu((prev) => (prev === path ? null : path));
  };

  const getRoleBadge = (role: string) => {
    const badges: Record<string, { label: string; color: string }> = {
      ADMIN: { label: 'Admin', color: 'bg-purple-500' },
      CASHIER: { label: 'Caixa', color: 'bg-blue-500' },
      GATE: { label: 'Portaria', color: 'bg-green-500' },
    };
    return badges[role] || { label: role, color: 'bg-gray-500' };
  };

  const badge = getRoleBadge(user.role);
  const showCollapsed = !isMobile && isCollapsed;

  const handleLogout = async () => {
    const confirmed = await logoutWithWarning();
    if (!confirmed) return;
    window.location.assign('/login');
  };

  const renderNavItems = (items: MenuItem[]) => {
    return items.map((item) => {
      const isSubmenuOpen = effectiveOpenSubmenu === item.path;
      const isParentActive = item.children?.some(
        (child) => location.pathname === child.path || location.pathname.startsWith(`${child.path}/`)
      );

      if (item.children && item.children.length > 0) {
        return (
          <div key={item.path} className="nav-item-container">
            <button
              onClick={() => handleSubmenuToggle(item.path)}
              className={`nav-item ${isParentActive ? 'active-parent' : ''}`}
              title={showCollapsed ? item.label : ''}
            >
              <span className="nav-icon nav-icon-badge"><MenuIcon icon={item.icon} /></span>
              {!showCollapsed && <span className="nav-label">{item.label}</span>}
              {!showCollapsed && <span className={`submenu-arrow ${isSubmenuOpen ? 'open' : ''}`}>{'>'}</span>}
            </button>

            {!showCollapsed && isSubmenuOpen && (
              <div className="submenu">
                {item.children.map((child) => {
                  const isChildActive =
                    location.pathname === child.path || location.pathname.startsWith(`${child.path}/`);
                  return (
                    <Link
                      key={child.path}
                      to={child.path}
                      className={`nav-item submenu-item ${isChildActive ? 'active' : ''}`}
                      onClick={() => {
                        if (isMobile) setIsMobileMenuOpen(false);
                      }}
                    >
                      <span className="nav-icon submenu-icon nav-icon-badge"><MenuIcon icon={child.icon} /></span>
                      <span className="nav-label">{child.label}</span>
                      {isChildActive && <span className="nav-indicator" />}
                    </Link>
                  );
                })}
              </div>
            )}
          </div>
        );
      }

      const isActive = location.pathname === item.path || location.pathname.startsWith(`${item.path}/`);
      return (
        <Link
          key={item.path}
          to={item.path}
          className={`nav-item ${isActive ? 'active' : ''}`}
          title={showCollapsed ? item.label : ''}
          onClick={() => {
            if (isMobile) setIsMobileMenuOpen(false);
          }}
        >
          <span className="nav-icon nav-icon-badge"><MenuIcon icon={item.icon} /></span>
          {!isCollapsed && <span className="nav-label">{item.label}</span>}
          {isActive && <span className="nav-indicator" />}
        </Link>
      );
    });
  };

  return (
    <>
      <button className="sidebar-toggle-mobile" onClick={handleToggle}>
        {isMobileMenuOpen ? '\u2715' : '\u2630'}
      </button>

      <aside className={`sidebar ${showCollapsed ? 'collapsed' : ''} ${isMobileMenuOpen ? 'mobile-open' : ''}`}>
        <div className="sidebar-header">
          <div className="sidebar-logo">
            <img className="logo-icon-img" src="/branding/logo-aquaticket.png" alt="Logo AquaTicket" />
            {!isCollapsed && <span className="logo-text">AquaTicket</span>}
          </div>
          <button
            className="sidebar-toggle"
            onClick={handleToggle}
            title={isCollapsed ? 'Expandir' : 'Recolher'}
          >
            {isCollapsed ? '\u203A' : '\u2039'}
          </button>
        </div>

        {!showCollapsed && (
          <div className="sidebar-user">
            <div className="user-avatar">{user.name.charAt(0).toUpperCase()}</div>
            <div className="user-info">
              <div className="user-name">{user.name}</div>
              <div className="user-email">{user.email}</div>
              <span className={`user-badge ${badge.color}`}>{badge.label}</span>
            </div>
          </div>
        )}

        {showCollapsed && (
          <div className="sidebar-user-collapsed">
            <div className="user-avatar-small">{user.name.charAt(0).toUpperCase()}</div>
          </div>
        )}

        <nav className="sidebar-nav">
          {!showCollapsed && (
            <div className="sidebar-search-wrap">
              <input
                type="text"
                value={menuSearch}
                onChange={(e) => setMenuSearch(e.target.value)}
                className="sidebar-search-input"
                placeholder="Buscar no menu..."
                aria-label="Buscar no menu"
              />
            </div>
          )}

          {!showCollapsed && <div className="nav-section-title">Menu</div>}
          {renderNavItems(visibleItems)}
        </nav>

        <div className="sidebar-footer">
          <button onClick={handleLogout} className="logout-btn" title={isCollapsed ? 'Sair' : ''}>
            <span className="nav-icon">{'\u23FB'}</span>
            {!showCollapsed && <span>Sair</span>}
          </button>
        </div>
      </aside>

      <div className={`sidebar-overlay ${isMobile && isMobileMenuOpen ? 'active' : ''}`} onClick={handleToggle} />
    </>
  );
}


