import { useI18n } from '../i18n/I18nProvider';

function Bar({ className }: { className: string }) {
  return <div className={`rounded-md bg-line ${className}`} />;
}

/** Placeholder shown while the first load runs: a title, a lead and a list, in the pages' own proportions. */
export function PageSkeleton({ rows = 4 }: { rows?: number }) {
  const { t } = useI18n();
  return (
    <div role="status" aria-live="polite" className="flex flex-col gap-10">
      <span className="sr-only">{t.load.loading}</span>
      <div aria-hidden="true" className="flex animate-pulse flex-col gap-10">
        <div className="flex flex-col gap-3">
          <Bar className="h-12 w-72" />
          <Bar className="h-5 w-full max-w-lg" />
        </div>
        <div className="flex flex-col gap-3">
          {Array.from({ length: rows }, (_, i) => (
            <div
              key={i}
              className={`flex items-center gap-5 rounded-[14px] px-6 py-5 ${i === 0 ? 'bg-tint' : 'border border-line'}`}
            >
              <div className="h-8 w-8 shrink-0 rounded-full bg-line" />
              <div className="flex flex-1 flex-col gap-2">
                <Bar className="h-5 w-64" />
                <Bar className="h-4 w-40" />
              </div>
              <Bar className="h-3.5 w-40" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
