import { AlertTriangle, RefreshCw } from 'lucide-react';
import { useI18n } from '../i18n/I18nProvider';
import { useInstallKind } from '../hooks/useInstallKind';
import { InlineText } from './InlineText';
import { routeHash } from '../router';
import { BUTTON_SM, LINK } from './ui';

interface LoadErrorProps {
  /** stale: grades were loaded before and are still shown; only the latest refresh failed. */
  stale?: boolean;
  retrying: boolean;
  onRetry: () => void;
}

/**
 * The banner shown when GET /api/revisions fails (server stopped, network error, bad response). Graphite: a failed
 * first load gets the dark border, a failed refresh (grades still shown) the quiet tinted one.
 */
export function LoadError({ stale = false, retrying, onRetry }: LoadErrorProps) {
  const { t } = useI18n();
  const install = useInstallKind();
  return (
    <div
      role="alert"
      className={`flex flex-wrap items-start gap-4 rounded-[14px] px-5 py-4 ${
        stale ? 'border border-line bg-tint' : 'border-[1.5px] border-ink bg-raised'
      }`}
    >
      <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-ink" aria-hidden="true" />
      <div className="flex min-w-[12rem] flex-1 flex-col items-start gap-1.5">
        {!stale && <p className="m-0 font-semibold text-ink">{t.load.errorTitle}</p>}
        <p className="m-0 text-ink-2">
          <InlineText text={stale ? t.load.staleBody : t.load.errorBody(install)} />
        </p>
        {!stale && (
          <a href={routeHash({ page: 'setup' })} className={LINK}>
            {t.load.setupLink}
          </a>
        )}
      </div>
      <button type="button" onClick={onRetry} disabled={retrying} className={BUTTON_SM}>
        <RefreshCw className={`h-4 w-4 ${retrying ? 'animate-spin' : ''}`} aria-hidden="true" />
        {retrying ? t.load.retrying : t.load.retry}
      </button>
    </div>
  );
}
