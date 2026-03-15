import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

interface PublicDatePickerProps {
  value: string;
  onChange: (value: string) => void;
  minDate?: string;
  maxDate?: string;
  blockedDates?: string[];
  openWeekDays?: number[];
  variant?: 'light' | 'dark';
  className?: string;
}

const weekDays = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];
const monthNames = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
];

const toIsoDate = (date: Date) => {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
};

const fromIsoDate = (iso: string) => {
  const [y, m, d] = String(iso || '')
    .split('-')
    .map((v) => Number(v));
  if (!y || !m || !d) return null;
  return new Date(y, m - 1, d, 12, 0, 0);
};

const toSafeDate = (date: Date) =>
  toIsoDate(new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12, 0, 0));

export function PublicDatePicker({
  value,
  onChange,
  minDate,
  maxDate,
  blockedDates = [],
  openWeekDays,
  variant = 'light',
  className = '',
}: PublicDatePickerProps) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  const [open, setOpen] = useState(false);
  const [popoverStyle, setPopoverStyle] = useState({ top: 0, left: 0, width: 280 });

  const selectedDate = fromIsoDate(value);
  const minDateObj = fromIsoDate(minDate || '');
  const maxDateObj = fromIsoDate(maxDate || '');

  const [monthCursor, setMonthCursor] = useState<Date>(() => {
    const base = selectedDate || minDateObj || new Date();
    return new Date(base.getFullYear(), base.getMonth(), 1, 12, 0, 0);
  });

  const syncCursorToValue = () => {
    const parsed = fromIsoDate(value);
    if (!parsed) return;
    setMonthCursor((prev) => {
      if (prev.getFullYear() === parsed.getFullYear() && prev.getMonth() === parsed.getMonth()) {
        return prev;
      }
      return new Date(parsed.getFullYear(), parsed.getMonth(), 1, 12, 0, 0);
    });
  };

  useEffect(() => {
    const onDocClick = (event: MouseEvent) => {
      if (!rootRef.current) return;
      if (rootRef.current.contains(event.target as Node)) return;
      if (popoverRef.current?.contains(event.target as Node)) return;
      setOpen(false);
    };

    const onEsc = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };

    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onEsc);
    };
  }, []);

  useEffect(() => {
    if (!open) return;

    const updatePopoverPosition = () => {
      if (!triggerRef.current) return;
      const rect = triggerRef.current.getBoundingClientRect();
      const viewportWidth = window.innerWidth;
      const viewportHeight = window.innerHeight;
      const isMobile = viewportWidth < 640;
      const width = isMobile
        ? Math.min(Math.max(300, rect.width), viewportWidth - 12)
        : Math.min(Math.max(rect.width, 280), Math.max(280, viewportWidth - 16));

      let left = rect.left;
      if (left + width > viewportWidth - 8) left = viewportWidth - width - 8;
      if (left < 8) left = 8;

      const estimatedHeight = isMobile ? 560 : 520;
      let top = rect.bottom + 8;
      if (top + estimatedHeight > viewportHeight - 8) {
        top = Math.max(8, rect.top - estimatedHeight - 8);
      }

      setPopoverStyle({ top, left, width });
    };

    updatePopoverPosition();
    window.addEventListener('resize', updatePopoverPosition);
    window.addEventListener('scroll', updatePopoverPosition, true);
    return () => {
      window.removeEventListener('resize', updatePopoverPosition);
      window.removeEventListener('scroll', updatePopoverPosition, true);
    };
  }, [open]);

  const displayLabel = useMemo(() => {
    const date = fromIsoDate(value);
    if (!date) return 'Selecionar data';
    return new Intl.DateTimeFormat('pt-BR', {
      weekday: 'short',
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    }).format(date);
  }, [value]);

  const monthLabel = useMemo(
    () =>
      new Intl.DateTimeFormat('pt-BR', {
        month: 'long',
      }).format(monthCursor),
    [monthCursor],
  );

  const yearOptions = useMemo(() => {
    const now = new Date().getFullYear();
    const minYear = minDateObj ? minDateObj.getFullYear() : now - 4;
    const maxYear = maxDateObj ? maxDateObj.getFullYear() : now + 4;
    return Array.from({ length: maxYear - minYear + 1 }, (_, idx) => minYear + idx);
  }, [minDateObj, maxDateObj]);

  const daysGrid = useMemo(() => {
    const year = monthCursor.getFullYear();
    const month = monthCursor.getMonth();
    const firstDay = new Date(year, month, 1, 12, 0, 0);
    const startOffset = (firstDay.getDay() + 6) % 7;
    const monthDays = new Date(year, month + 1, 0, 12, 0, 0).getDate();
    const totalCells = Math.ceil((startOffset + monthDays) / 7) * 7;

    return Array.from({ length: totalCells }, (_, idx) => {
      const day = idx - startOffset + 1;
      const isCurrentMonth = day >= 1 && day <= monthDays;
      if (!isCurrentMonth) {
        return { day: '', iso: '', date: null, isCurrentMonth: false, key: `empty-${year}-${month}-${idx}` };
      }
      const date = new Date(year, month, day, 12, 0, 0);
      return {
        day,
        date,
        iso: toSafeDate(date),
        isCurrentMonth,
        key: `${year}-${month + 1}-${day}`,
      };
    });
  }, [monthCursor]);

  const todayIso = toSafeDate(new Date());

  const isOutsideRange = (iso: string) => {
    if (!iso) return true;
    if (minDateObj && iso < toSafeDate(minDateObj)) return true;
    if (maxDateObj && iso > toSafeDate(maxDateObj)) return true;
    if (blockedDates.includes(iso)) return true;
    if (Array.isArray(openWeekDays) && openWeekDays.length > 0) {
      const date = fromIsoDate(iso);
      if (!date) return true;
      if (!openWeekDays.includes(date.getDay())) return true;
    }
    return false;
  };

  const isMonthSelectable = (month: number) => {
    if (!minDateObj && !maxDateObj) return true;
    const firstDay = new Date(monthCursor.getFullYear(), month, 1, 12, 0, 0);
    const lastDay = new Date(monthCursor.getFullYear(), month + 1, 0, 12, 0, 0);
    const firstSafe = toSafeDate(firstDay);
    const lastSafe = toSafeDate(lastDay);
    if (minDateObj && lastSafe < toSafeDate(minDateObj)) return false;
    if (maxDateObj && firstSafe > toSafeDate(maxDateObj)) return false;
    return true;
  };

  const isDark = variant === 'dark';
  const colors = isDark
    ? {
        trigger: 'border-cyan-200/70 bg-white text-slate-900 hover:bg-cyan-50',
        panel: 'border-white/25 bg-slate-900/96 text-slate-100 shadow-2xl shadow-slate-950/40',
        day: 'text-slate-100 hover:bg-cyan-500/25',
        muted: 'text-slate-400',
        disabled: 'text-slate-500',
        selected:
          'bg-cyan-300 text-slate-950 border-cyan-100 shadow-[0_0_0_2px_rgba(103,232,249,0.35),0_8px_20px_rgba(34,211,238,0.28)]',
        today: 'border-cyan-300/65',
        quick: 'border-cyan-300/45 bg-cyan-500/12 text-cyan-100 hover:bg-cyan-500/22',
        nav: 'border-white/25 bg-white/8 text-slate-100 hover:bg-white/14',
        weekend: 'text-cyan-200',
        focus: 'focus-visible:ring-2 focus-visible:ring-cyan-300 focus-visible:outline-none',
        header: 'bg-white/5',
        chip: 'border-cyan-200/50 bg-cyan-500/15 text-cyan-50 hover:bg-cyan-500/25',
        unavailable: 'line-through decoration-cyan-200/60',
      }
    : {
        trigger: 'border-cyan-500 bg-white text-slate-900 hover:bg-cyan-50',
        panel: 'border-cyan-500 bg-cyan-50/95 text-slate-900 shadow-2xl shadow-cyan-500/35',
        day: 'text-slate-800 hover:bg-cyan-100',
        muted: 'text-slate-600',
        disabled: 'text-slate-400',
        selected:
          'bg-cyan-600 text-white border-cyan-700 shadow-[0_0_0_2px_rgba(14,165,233,0.35),0_8px_20px_rgba(8,145,178,0.35)]',
        today: 'border-cyan-600',
        quick: 'border-cyan-500 bg-cyan-100 text-cyan-950 hover:bg-cyan-200',
        nav: 'border-cyan-500 bg-white text-cyan-900 hover:bg-cyan-100',
        weekend: 'text-cyan-900',
        focus: 'focus-visible:ring-2 focus-visible:ring-cyan-500 focus-visible:outline-none',
        header: 'bg-cyan-100/80',
        chip: 'border-cyan-500 bg-cyan-100 text-cyan-950 hover:bg-cyan-200',
        unavailable: 'line-through decoration-slate-300/80',
      };

  const selectDate = (iso: string) => {
    if (isOutsideRange(iso)) return;
    onChange(iso);
    setOpen(false);
  };

  const selectToday = () => selectDate(todayIso);
  const selectTomorrow = () => selectDate(toSafeDate(new Date(Date.now() + 86400000)));
  const selectWeekend = () => {
    const base = fromIsoDate(value) || new Date();
    const currentDay = base.getDay();
    const saturday = new Date(base);
    saturday.setDate(base.getDate() + ((6 - currentDay + 7) % 7));

    const saturdayIso = toSafeDate(saturday);
    if (!isOutsideRange(saturdayIso)) {
      selectDate(saturdayIso);
      return;
    }

    const sunday = new Date(saturday);
    sunday.setDate(saturday.getDate() + 1);
    const sundayIso = toSafeDate(sunday);
    if (!isOutsideRange(sundayIso)) selectDate(sundayIso);
  };

  const selectNextWeek = () => {
    const base = fromIsoDate(value) || new Date();
    selectDate(toSafeDate(new Date(base.getTime() + 7 * 86400000)));
  };

  const setByMonth = (month: number) => {
    setMonthCursor((prev) => new Date(prev.getFullYear(), month, 1, 12, 0, 0));
  };

  const setByYear = (year: number) => {
    setMonthCursor((prev) => new Date(year, prev.getMonth(), 1, 12, 0, 0));
  };

  const popover = (
    <div
      ref={popoverRef}
      className={`calendar-popover fixed z-[9999] min-w-[280px] max-h-[calc(100vh-16px)] overflow-y-auto rounded-2xl border p-3 sm:p-4 ${colors.panel}`}
      role="dialog"
      aria-label="Calendário de data"
      style={{ top: popoverStyle.top, left: popoverStyle.left, width: popoverStyle.width }}
    >
      <div className={`mb-2 rounded-lg px-2 py-2 ${colors.header} flex items-center justify-between gap-2`}>
        <button
          type="button"
          onClick={() => setMonthCursor((prev) => new Date(prev.getFullYear(), prev.getMonth() - 1, 1, 12, 0, 0))}
          aria-label="Mês anterior"
          className={`public-action rounded-md border px-3 py-2 text-xs font-bold ${colors.nav} ${colors.focus}`}
        >
          {'<'}
        </button>
        <div className={`flex flex-1 items-center justify-center gap-2 px-2 ${colors.muted}`}>
          <p className="text-sm font-black capitalize">{monthLabel}</p>
          <span className="text-[10px] uppercase tracking-wider text-slate-500">{monthCursor.getFullYear()}</span>
        </div>
        <button
          type="button"
          onClick={() => setMonthCursor((prev) => new Date(prev.getFullYear(), prev.getMonth() + 1, 1, 12, 0, 0))}
          aria-label="Próximo mês"
          className={`public-action rounded-md border px-3 py-2 text-xs font-bold ${colors.nav} ${colors.focus}`}
        >
          {'>'}
        </button>
      </div>

      <div className="mb-2 flex items-center gap-2">
        <select
          value={monthCursor.getMonth()}
          onChange={(event) => setByMonth(Number(event.target.value))}
          aria-label="Selecionar mês"
          className={`public-action flex-1 rounded-md border px-2 py-1.5 text-xs font-bold ${colors.nav} ${colors.focus}`}
        >
          {monthNames.map((monthName, index) => (
            <option key={monthName} value={index} disabled={!isMonthSelectable(index)}>
              {monthName}
            </option>
          ))}
        </select>
        <select
          value={monthCursor.getFullYear()}
          onChange={(event) => setByYear(Number(event.target.value))}
          aria-label="Selecionar ano"
          className={`public-action flex-1 rounded-md border px-2 py-1.5 text-xs font-bold ${colors.nav} ${colors.focus}`}
        >
          {yearOptions.map((year) => (
            <option key={year} value={year}>
              {year}
            </option>
          ))}
        </select>
      </div>

      <div className="grid grid-cols-7 gap-1.5 rounded-lg p-1 sm:gap-1">
        {weekDays.map((day) => (
          <div key={day} className={`pb-1 text-center text-[11px] font-bold uppercase ${colors.muted}`}>
            {day}
          </div>
        ))}

        {daysGrid.map(({ day, iso, date, isCurrentMonth, key }) => {
          if (!isCurrentMonth || !date) return <div key={key} className="h-9" />;

          const isDisabled = isOutsideRange(iso);
          const isSelected = iso === value;
          const isToday = iso === todayIso;
          const isWeekend = date.getDay() === 0 || date.getDay() === 6;

          return (
            <button
              key={key}
              type="button"
              disabled={isDisabled}
              onClick={() => selectDate(iso)}
              aria-label={`Selecionar ${iso.split('-').reverse().join('/')}`}
              className={`h-9 rounded-md border text-xs font-bold transition ${
                isSelected
                  ? `${colors.selected} border-transparent`
                  : isDisabled
                    ? `${colors.disabled} ${colors.unavailable} border-transparent`
                    : `${colors.day} ${isToday ? colors.today : 'border-transparent'} ${isWeekend ? colors.weekend : ''}`
              }`}
            >
              <span className="inline-flex h-full w-full items-center justify-center">{day}</span>
            </button>
          );
        })}
      </div>

      <p className="mt-2 text-[11px] text-[color:rgba(30,41,59,0.8)]">
        <span className="mr-1 inline-block h-2 w-2 rounded-full bg-cyan-400" /> Sábados e domingos em destaque
        <span className="ml-2 mr-1 inline-block h-2 w-2 rounded-full border border-current text-cyan-300" /> Hoje
        <span className="ml-2 text-cyan-600">*</span> Datas fora do período de venda ficam bloqueadas
      </p>

      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
        <button
          type="button"
          onClick={selectToday}
          className={`public-action rounded-md border px-2 py-2 text-xs font-bold ${colors.quick} ${colors.focus}`}
        >
          Hoje
        </button>
        <button
          type="button"
          onClick={selectTomorrow}
          className={`public-action rounded-md border px-2 py-2 text-xs font-bold ${colors.quick} ${colors.focus}`}
        >
          Amanhã
        </button>
        <button
          type="button"
          onClick={selectWeekend}
          className={`public-action col-span-2 rounded-md border px-2 py-2 text-xs font-bold sm:col-span-1 ${colors.quick} ${colors.focus}`}
        >
          Fim de semana
        </button>
      </div>

      <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
        <button
          type="button"
          onClick={selectNextWeek}
          className={`public-action rounded-md border px-2 py-2 text-xs font-bold ${colors.quick} ${colors.focus}`}
        >
          +7 dias
        </button>
        <button
          type="button"
          onClick={() => setMonthCursor(new Date(new Date().getFullYear(), new Date().getMonth(), 1, 12, 0, 0))}
          className={`public-action rounded-md border px-2 py-2 text-xs font-bold ${colors.quick} ${colors.focus}`}
        >
          Este mês
        </button>
        <button
          type="button"
          onClick={() => {
            if (selectedDate) {
              setMonthCursor(new Date(selectedDate.getFullYear(), selectedDate.getMonth(), 1, 12, 0, 0));
            } else {
              setMonthCursor(new Date(new Date().getFullYear(), new Date().getMonth(), 1, 12, 0, 0));
            }
          }}
          className={`public-action col-span-2 rounded-md border px-2 py-2 text-xs font-bold sm:col-span-1 ${colors.chip} ${colors.focus}`}
        >
          Data selecionada
        </button>
      </div>
    </div>
  );

  return (
    <div ref={rootRef} className={`relative ${className}`}>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => {
          syncCursorToValue();
          setOpen((prev) => !prev);
        }}
        aria-label={`Selecionar data - atual ${displayLabel}`}
        className={`public-action flex w-full items-center justify-between rounded-lg border px-3 py-2 text-left text-sm font-bold capitalize transition ${colors.trigger}`}
      >
        <span className="min-w-0 flex-1 truncate pr-2">{displayLabel}</span>
        <span className="shrink-0 text-xs opacity-80">v</span>
      </button>

      {open && typeof document !== 'undefined' ? createPortal(popover, document.body) : null}
    </div>
  );
}
