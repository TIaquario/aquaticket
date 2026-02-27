import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { getCurrentPublicTheme } from '../utils/publicTheme';

interface PublicHeaderProps {
  title: string;
  subtitle?: string;
  backTo?: string;
  backLabel?: string;
  rightContent?: ReactNode;
  printHidden?: boolean;
  operationalNotice?: {
    isOpen: boolean;
    message: string;
  } | null;
}

export function PublicHeader({
  title,
  subtitle,
  backTo,
  backLabel = 'Voltar',
  rightContent,
  printHidden = false,
  operationalNotice = null,
}: PublicHeaderProps) {
  const logoUrl = getCurrentPublicTheme().logoUrl || '/branding/logo-aquaticket.png';

  return (
    <header className={`public-header sticky top-0 z-50 ${printHidden ? 'print:hidden' : ''}`}>
      <div className="container mx-auto px-3 py-3 sm:px-4 sm:py-4">
        <div className="flex flex-wrap items-center justify-between gap-3 sm:flex-nowrap sm:gap-4">
          <div className="flex min-w-0 items-center gap-2.5 sm:gap-4">
            {backTo && (
              <Link to={backTo} className="public-top-link whitespace-nowrap text-xs sm:text-sm">
                {`<- ${backLabel}`}
              </Link>
            )}
            <img
              src={logoUrl}
              alt="Logo AquaTicket"
              className="h-9 w-auto rounded-md border border-cyan-300/60 bg-white/90 p-1 sm:h-10"
            />
            <div className="min-w-0">
              <h1 className="truncate text-lg font-black text-cyan-900 sm:text-xl md:text-2xl">{title}</h1>
              {subtitle && <p className="truncate text-xs text-cyan-900/80 sm:text-sm">{subtitle}</p>}
            </div>
          </div>
          {rightContent && (
            <div className="flex w-full flex-wrap items-center justify-end gap-2 sm:w-auto sm:shrink-0 sm:gap-3">
              {rightContent}
            </div>
          )}
        </div>
        {operationalNotice && !operationalNotice.isOpen && (
          <div className="mt-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-amber-800">
            <p className="text-xs font-bold uppercase tracking-wide">Venda online pausada</p>
            <p className="mt-1 text-sm">{operationalNotice.message}</p>
          </div>
        )}
      </div>
    </header>
  );
}
