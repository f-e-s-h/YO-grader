import { useI18n } from '../i18n/I18nProvider';

function Bar({ className }: { className: string }) {
  return <div className={`rounded bg-zinc-200/80 ${className}`} />;
}

/** Placeholder shown while the first load runs. */
export function PageSkeleton({ rows = 4 }: { rows?: number }) {
  const { t } = useI18n();
  return (
    <div role="status" aria-live="polite" className="space-y-6">
      <span className="sr-only">{t.load.loading}</span>
      <div aria-hidden="true" className="space-y-6 animate-pulse">
        <div className="space-y-2">
          <Bar className="h-7 w-40" />
          <Bar className="h-4 w-full max-w-xl" />
        </div>
        {[0, 1].map((section) => (
          <div key={section} className="bg-white border border-zinc-200 rounded-xl shadow-sm overflow-hidden">
            <div className="px-5 py-4 border-b border-zinc-100 space-y-2">
              <Bar className="h-5 w-64" />
              <Bar className="h-3 w-32" />
            </div>
            <div className="divide-y divide-zinc-100">
              {Array.from({ length: rows }, (_, i) => (
                <div key={i} className="flex items-center justify-between gap-4 px-5 py-3.5">
                  <div className="space-y-2">
                    <Bar className="h-4 w-28" />
                    <Bar className="h-3 w-20" />
                  </div>
                  <Bar className="h-6 w-16" />
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
