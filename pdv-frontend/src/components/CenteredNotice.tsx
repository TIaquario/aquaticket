type CenteredNoticeProps = {
  notice: {
    type: 'success' | 'error' | 'info';
    text: string;
  } | null;
};

const noticeStyles: Record<NonNullable<CenteredNoticeProps['notice']>['type'], string> = {
  success: 'border-emerald-300 bg-emerald-50/95 text-emerald-950',
  error: 'border-rose-300 bg-rose-50/95 text-rose-950',
  info: 'border-cyan-300 bg-cyan-50/95 text-cyan-950',
};

const noticeTitles: Record<NonNullable<CenteredNoticeProps['notice']>['type'], string> = {
  success: 'Concluído',
  error: 'Atenção',
  info: 'Informação',
};

export function CenteredNotice({ notice }: CenteredNoticeProps) {
  if (!notice) return null;

  const type = notice.type in noticeStyles ? notice.type : 'info';

  return (
    <div className="pointer-events-none fixed inset-0 z-[140] flex items-center justify-center p-4 sm:p-6">
      <div
        className={`pointer-events-auto w-full max-w-xl rounded-2xl border px-5 py-4 shadow-2xl backdrop-blur-md ${noticeStyles[type]}`}
        role="alert"
        aria-live="assertive"
      >
        <p className="text-xs font-black uppercase tracking-[0.22em] opacity-75">
          {noticeTitles[type]}
        </p>
        <p className="mt-2 text-sm font-semibold leading-6 sm:text-base">
          {notice.text}
        </p>
      </div>
    </div>
  );
}

