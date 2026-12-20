import { ReactNode, useState } from 'react';
import { AlertTriangle, CheckCircle2, Download, Loader2, Sparkles, X } from 'lucide-react';
import { useI18n } from '../i18n/I18nProvider';
import { useUpdater } from '../hooks/useUpdater';
import { bannerFor, shortNotes } from '../lib/update';
import { InlineText } from './InlineText';
import { PAGE_WIDTH } from './Navigation';

const DISMISSED_KEY = 'yo-grader-update-dismissed';

function readDismissed(): Set<string> {
  try {
    return new Set(JSON.parse(sessionStorage.getItem(DISMISSED_KEY) || '[]'));
  } catch {
    return new Set();
  }
}

const TONES = {
  info: 'bg-indigo-50 border-indigo-200 text-indigo-950',
  success: 'bg-emerald-50 border-emerald-200 text-emerald-950',
  warning: 'bg-amber-50 border-amber-200 text-amber-950',
};

const BUTTON = 'inline-flex items-center gap-1.5 px-3 py-1 text-sm font-medium rounded-lg border shadow-sm';
const PRIMARY = `${BUTTON} bg-indigo-600 border-indigo-600 text-white hover:bg-indigo-700`;
const SECONDARY = `${BUTTON} bg-white border-zinc-300 text-zinc-800 hover:bg-zinc-50`;

function Bar({
  tone,
  icon,
  children,
  onClose,
  closeLabel,
}: {
  tone: keyof typeof TONES;
  icon: ReactNode;
  children: ReactNode;
  onClose?: () => void;
  closeLabel?: string;
}) {
  return (
    <div role="status" className={`border-b ${TONES[tone]}`}>
      <div className={`${PAGE_WIDTH} py-2 flex items-center gap-3 text-sm`}>
        <span className="shrink-0">{icon}</span>
        <div className="flex-1 min-w-0 flex flex-wrap items-center gap-x-3 gap-y-1.5">{children}</div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label={closeLabel}
            title={closeLabel}
            className="shrink-0 p-1 rounded-md text-zinc-500 hover:text-zinc-900 hover:bg-white/70"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>
    </div>
  );
}

/**
 * T11: the bar under the header. A feature update (or a fix with auto-install off): Update now. A downloaded fix:
 * it installs at the next start, or Restart now. After an update: "Updated to x". After a rollback: "x didn't start,
 * went back to y". Nothing for a git checkout or when the newest version runs.
 */
export function UpdateBanner() {
  const { t } = useI18n();
  const u = t.update;
  const { status, error, phase, install, acknowledge } = useUpdater({ poll: true });
  const [dismissed, setDismissed] = useState(readDismissed);

  const dismiss = (version: string) => {
    const next = new Set(dismissed).add(version);
    setDismissed(next);
    try {
      sessionStorage.setItem(DISMISSED_KEY, JSON.stringify([...next]));
    } catch {
      // Private mode: hidden until the page reloads.
    }
  };

  if (phase.kind === 'working') {
    return (
      <Bar tone="info" icon={<Loader2 className="w-4 h-4 animate-spin text-indigo-600" />}>
        <span>{phase.action === 'install' ? u.installing(phase.target) : u.goingBack(phase.target)}</span>
      </Bar>
    );
  }
  if (phase.kind === 'timeout') {
    return (
      <Bar tone="warning" icon={<AlertTriangle className="w-4 h-4 text-amber-600" />}>
        <span>
          <InlineText text={u.timeout} />
        </span>
      </Bar>
    );
  }

  const banner = bannerFor(status, dismissed);
  // Errors of the status poll (an older server, a restart) aren't worth a bar; errors of Update now are.
  const actionError = error && status && error.httpStatus !== 404 ? u.failed(error.message) : null;
  const errorLine = actionError && <span className="text-rose-700 font-medium">{actionError}</span>;
  const whatsNew = (url?: string) =>
    url && (
      <a href={url} target="_blank" rel="noreferrer" className="underline underline-offset-2 hover:no-underline">
        {u.whatsNew}
      </a>
    );

  switch (banner.kind) {
    case 'available': {
      const note = shortNotes(banner.notes, 1)[0];
      return (
        <Bar
          tone="info"
          icon={<Download className="w-4 h-4 text-indigo-600" />}
          onClose={() => dismiss(banner.version)}
          closeLabel={u.dismiss}
        >
          <span className="font-semibold">
            {banner.updateKind === 'feature' ? u.available(banner.version) : u.fixAvailable(banner.version)}
          </span>
          {note && <span className="text-indigo-900/70 truncate max-w-md">{note}</span>}
          {whatsNew(banner.url)}
          <button type="button" onClick={install} className={PRIMARY}>
            {u.updateNow}
          </button>
          {errorLine}
        </Bar>
      );
    }
    case 'fixReady':
      return (
        <Bar
          tone="info"
          icon={<Sparkles className="w-4 h-4 text-indigo-600" />}
          onClose={() => dismiss(banner.version)}
          closeLabel={u.dismiss}
        >
          <span>{u.fixReady(banner.version)}</span>
          {whatsNew(banner.url)}
          <button type="button" onClick={install} className={SECONDARY}>
            {u.restartNow}
          </button>
          {errorLine}
        </Bar>
      );
    case 'justUpdated':
      return (
        <Bar
          tone="success"
          icon={<CheckCircle2 className="w-4 h-4 text-emerald-600" />}
          onClose={acknowledge}
          closeLabel={u.dismiss}
        >
          <span className="font-semibold">{u.updated(banner.to)}</span>
          {whatsNew(banner.url)}
        </Bar>
      );
    case 'rolledBack':
      return (
        <Bar
          tone="warning"
          icon={<AlertTriangle className="w-4 h-4 text-amber-600" />}
          onClose={acknowledge}
          closeLabel={u.dismiss}
        >
          <span>{u.rolledBack(banner.from, banner.to)}</span>
        </Bar>
      );
    default:
      return null;
  }
}
