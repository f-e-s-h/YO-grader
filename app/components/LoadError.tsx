import { AlertTriangle, RefreshCw } from 'lucide-react';
import { useI18n } from '../i18n/I18nProvider';
import { InlineText } from './InlineText';
import { routeHash } from '../router';

interface LoadErrorProps {
  /** stale: grades were loaded before and are still shown; only the latest refresh failed. */
  stale?: boolean;
  retrying: boolean;
  onRetry: () => void;
}

/** The banner shown when GET /api/revisions fails (server stopped, network error, bad response). */
export function LoadError({ stale = false, retrying, onRetry }: LoadErrorProps) {
  const { t } = useI18n();
  return (
    <div
      role="alert"
      className={`flex flex-wrap items-start gap-3 rounded-xl border p-4 ${
        stale ? 'border-amber-200 bg-amber-50 text-amber-900' : 'border-rose-200 bg-rose-50 text-rose-900'
      }`}
    >
      <AlertTriangle className={`w-5 h-5 shrink-0 mt-0.5 ${stale ? 'text-amber-600' : 'text-rose-600'}`} />
      <div className="flex-1 min-w-[12rem]">
        {!stale && <p className="text-sm font-semibold">{t.load.errorTitle}</p>}
        <p className={`text-sm ${stale ? '' : 'mt-1'}`}>
          <InlineText text={stale ? t.load.staleBody : t.load.errorBody} />
        </p>
        {!stale && (
          <a
            href={routeHash({ page: 'setup' })}
            className="mt-2 inline-block text-sm font-medium underline underline-offset-2 hover:no-underline"
          >
            {t.load.setupLink}
          </a>
        )}
      </div>
      <button
        type="button"
        onClick={onRetry}
        disabled={retrying}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium rounded-lg bg-white border border-zinc-300 text-zinc-800 shadow-sm hover:bg-zinc-50 disabled:opacity-60 disabled:cursor-wait"
      >
        <RefreshCw className={`w-4 h-4 ${retrying ? 'animate-spin' : ''}`} />
        {retrying ? t.load.retrying : t.load.retry}
      </button>
    </div>
  );
}
