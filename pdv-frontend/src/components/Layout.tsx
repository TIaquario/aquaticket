import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { Sidebar } from './Sidebar';
import '../styles/Layout.css';

interface LayoutProps {
  children: ReactNode;
}

export function Layout({ children }: LayoutProps) {
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(
    () => localStorage.getItem('sidebar-collapsed') === 'true'
  );

  const handleContentClick = () => {
    window.dispatchEvent(new CustomEvent('sidebar:collapse-request'));
  };

  useEffect(() => {
    // Aplicar classe no body para ajustar margem do conteúdo
    if (isSidebarCollapsed) {
      document.body.classList.add('sidebar-collapsed');
    } else {
      document.body.classList.remove('sidebar-collapsed');
    }

    return () => {
      document.body.classList.remove('sidebar-collapsed');
    };
  }, [isSidebarCollapsed]);

  // Monitorar mudanças no localStorage (caso o Sidebar atualize)
  useEffect(() => {
    const handleStorageChange = () => {
      setIsSidebarCollapsed(localStorage.getItem('sidebar-collapsed') === 'true');
    };
    const handleSidebarToggle = () => {
      setIsSidebarCollapsed(localStorage.getItem('sidebar-collapsed') === 'true');
    };

    window.addEventListener('storage', handleStorageChange);
    window.addEventListener('sidebar:toggle', handleSidebarToggle as EventListener);
    return () => {
      window.removeEventListener('storage', handleStorageChange);
      window.removeEventListener('sidebar:toggle', handleSidebarToggle as EventListener);
    };
  }, []);

  return (
    <div className="layout">
      <Sidebar />
      <main className="layout-content" onClick={handleContentClick}>
        {children}
      </main>
    </div>
  );
}
