import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

interface PublicHeaderProps {
  title: string;
  subtitle?: string;
  backTo?: string;
  backLabel?: string;
  rightContent?: ReactNode;
  printHidden?: boolean;
}

export function PublicHeader({
  title,
  subtitle,
  backTo,
  backLabel = 'Voltar',
  rightContent,
  printHidden = false,
}: PublicHeaderProps) {
  return (
    <header className={`bg-white shadow-md border-b border-slate-100 ${printHidden ? 'print:hidden' : ''}`}>
      <div className="container mx-auto px-4 py-5">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            {backTo && (
              <Link
                to={backTo}
                className="text-sm font-semibold text-blue-700 hover:text-blue-900 whitespace-nowrap"
              >
                {`<- ${backLabel}`}
              </Link>
            )}
            <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-blue-600 to-cyan-500 text-white font-bold text-xl flex items-center justify-center shadow">
              AQ
            </div>
            <div className="min-w-0">
              <h1 className="text-xl md:text-2xl font-bold text-slate-900 truncate">{title}</h1>
              {subtitle && <p className="text-sm text-slate-600 truncate">{subtitle}</p>}
            </div>
          </div>
          {rightContent && <div className="flex items-center gap-3 shrink-0">{rightContent}</div>}
        </div>
      </div>
    </header>
  );
}

