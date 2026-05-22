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
    <>
      <header className={`public-header fixed inset-x-0 top-0 z-50 ${printHidden ? 'print:hidden' : ''}`}>
        <div className="container mx-auto px-3 py-2 sm:px-4 sm:py-2.5">
          <div className="flex flex-wrap items-start justify-between gap-2 sm:flex-nowrap sm:items-center sm:gap-4">
            <div className="flex min-w-0 flex-1 items-center gap-2.5 sm:gap-4">
              {backTo && (
                <Link to={backTo} className="public-top-link whitespace-nowrap text-xs sm:text-sm">
                  {`<- ${backLabel}`}
                </Link>
              )}
              <img
                src={logoUrl}
                alt="Logo AquaTicket"
                className="h-8 w-16 shrink-0 rounded-md border border-cyan-300/60 bg-white/90 p-1 object-contain sm:h-9 sm:w-[4.5rem]"
              />
              <div className="min-w-0">
                <h1 className="text-base font-black leading-tight text-cyan-900 sm:text-lg md:text-xl sm:truncate">{title}</h1>
                {subtitle && <p className="text-[11px] leading-tight text-cyan-900/80 sm:text-xs sm:truncate">{subtitle}</p>}
              </div>
            </div>
            {rightContent && (
              <div className="flex w-full shrink-0 basis-full items-center justify-end gap-2 sm:w-auto sm:basis-auto sm:gap-3">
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
      <div className={`${printHidden ? 'print:hidden' : ''} h-24 sm:h-[68px]`} />
    </>
  );
}
