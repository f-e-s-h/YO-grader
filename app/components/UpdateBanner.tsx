import { ReactNode, useState } from 'react';
import { AlertTriangle, CheckCircle2, Download, Loader2, Sparkles, X } from 'lucide-react';
import { useI18n } from '../i18n/I18nProvider';
import { useUpdater } from '../hooks/useUpdater';
import { bannerFor, shortNotes } from '../lib/update';
import { InlineText } from './InlineText';
import { PAGE_WIDTH } from './Navigation';
import { BUTTON_SM as SECONDARY, BUTTON_SM_DARK as PRIMARY, LINK_PLAIN } from './ui';

const DISMISSED_KEY = 'yo-grader-update-dismissed';

function readDismissed(): Set<string> {
  try {
    return new Set(JSON.parse(sessionStorage.getItem(DISMISSED_KEY) || '[]'));
  } catch {
    return new Set();
  }
}

/** Graphite only: the icon says which kind of bar it is; a warning gets the dark rule under it. */
const TONES = {
  info: 'bg-tint border-line text-ink',
  success: 'bg-tint border-line text-ink',
  warning: 'bg-raised border-ink text-ink',
};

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
      <div className={`${PAGE_WIDTH} flex items-center gap-3 py-2.5 text-[15px]`}>
        <span className="shrink-0" aria-hidden="true">
          {icon}
        </span>
        <div className="flex-1 min-w-0 flex flex-wrap items-center gap-x-3 gap-y-1.5">{children}</div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label={closeLabel}
            title={closeLabel}
            className="shrink-0 cursor-pointer rounded-md p-1 text-muted hover:bg-ink/10 hover:text-ink"
          >
            <X className="h-4 w-4" aria-hidden="true" />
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
      <Bar tone="info" icon={<Loader2 className="h-4 w-4 animate-spin" />}>
        <span>{phase.action === 'install' ? u.installing(phase.target) : u.goingBack(phase.target)}</span>
      </Bar>
    );
  }
  if (phase.kind === 'timeout') {
    return (
      <Bar tone="warning" icon={<AlertTriangle className="h-4 w-4" />}>
        <span>
          <InlineText text={u.timeout} />
        </span>
      </Bar>
    );
  }

  const banner = bannerFor(status, dismissed);
  // Errors of the status poll (an older server, a restart) aren't worth a bar; errors of Update now are.
  const actionError = error && status && error.httpStatus !== 404 ? u.failed(error.message) : null;
  const errorLine = actionError && (
    <span className="inline-flex items-center gap-1.5 font-semibold">
      <AlertTriangle className="h-4 w-4" aria-hidden="true" />
      {actionError}
    </span>
  );
  const whatsNew = (url?: string) =>
    url && (
      <a href={url} target="_blank" rel="noreferrer" className={LINK_PLAIN}>
        {u.whatsNew}
      </a>
    );

  switch (banner.kind) {
    case 'available': {
      const note = shortNotes(banner.notes, 1)[0];
      return (
        <Bar
          tone="info"
          icon={<Download className="h-4 w-4" />}
          onClose={() => dismiss(banner.version)}
          closeLabel={u.dismiss}
        >
          <span className="font-semibold">
            {banner.updateKind === 'feature' ? u.available(banner.version) : u.fixAvailable(banner.version)}
          </span>
          {note && <span className="max-w-md truncate text-muted">{note}</span>}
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
          icon={<Sparkles className="h-4 w-4" />}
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
        <Bar tone="success" icon={<CheckCircle2 className="h-4 w-4" />} onClose={acknowledge} closeLabel={u.dismiss}>
          <span className="font-semibold">{u.updated(banner.to)}</span>
          {whatsNew(banner.url)}
        </Bar>
      );
    case 'rolledBack':
      return (
        <Bar tone="warning" icon={<AlertTriangle className="h-4 w-4" />} onClose={acknowledge} closeLabel={u.dismiss}>
          <span>{u.rolledBack(banner.from, banner.to)}</span>
        </Bar>
      );
    default:
      return null;
  }
}
