import { AlertTriangle, CheckCircle2, Download, Loader2, RefreshCw, RotateCcw } from 'lucide-react';
import { useI18n } from '../i18n/I18nProvider';
import { useUpdater } from '../hooks/useUpdater';
import { InlineText } from './InlineText';

const BUTTON =
  'inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium rounded-lg border shadow-sm disabled:opacity-60 disabled:cursor-wait';
const PRIMARY = `${BUTTON} bg-indigo-600 border-indigo-600 text-white hover:bg-indigo-700`;
const SECONDARY = `${BUTTON} bg-white border-zinc-300 text-zinc-800 hover:bg-zinc-50`;

function ErrorBox({ message }: { message: string }) {
  return (
    <p
      role="alert"
      className="flex items-start gap-2 text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-lg p-2.5"
    >
      <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600" />
      {message}
    </p>
  );
}

/**
 * T11: the Setup page's Updates card: the version, the last check, Check now, the update that is ready (with its
 * notes), "Install fixes automatically" and Go back. A git checkout only gets the `git pull` hint.
 */
export function UpdatesCard() {
  const { t } = useI18n();
  const s = t.setup.updates;
  const u = t.update;
  const { status, error, busy, phase, check, setAutoInstallFixes, install, rollback } = useUpdater();

  if (!status) {
    if (busy === 'loading') return <p className="text-sm text-zinc-500">{t.setup.checking}</p>;
    return <ErrorBox message={error?.httpStatus === 404 ? s.unsupported : s.failed(error?.message ?? '')} />;
  }

  if (status.installKind !== 'portable') {
    return (
      <div className="space-y-2">
        <dl className="flex items-center gap-2 text-sm">
          <dt className="text-zinc-500">{s.version}</dt>
          <dd className="font-mono font-semibold text-zinc-900">{status.current}</dd>
        </dl>
        <p className="text-sm text-zinc-700">
          <InlineText text={s.source} />
        </p>
      </div>
    );
  }

  const time = (iso: string) => new Date(iso).toLocaleString(t.locale, { dateStyle: 'short', timeStyle: 'short' });
  const { latest, staged } = status;
  const restarting = phase.kind === 'working';

  let line: { text: string; icon: 'spin' | 'ok' | 'new' } | null = null;
  if (status.state === 'checking') line = { text: s.checking, icon: 'spin' };
  else if (status.state === 'downloading' && latest) line = { text: s.downloading(latest.version), icon: 'spin' };
  else if (staged?.kind === 'fix' && staged.appliesOnStart) line = { text: s.fixReady(staged.version), icon: 'new' };
  else if (staged) line = { text: s.readyToInstall(staged.version), icon: 'new' };
  else if (latest) line = { text: s.available(latest.version), icon: 'new' };
  else if (status.lastCheckedAt && status.state !== 'error') line = { text: s.upToDate, icon: 'ok' };

  return (
    <div className="space-y-3">
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
        <dt className="text-zinc-500">{s.version}</dt>
        <dd className="font-mono font-semibold text-zinc-900">{status.current}</dd>
        <dt className="text-zinc-500">{s.lastChecked}</dt>
        <dd className="text-zinc-900">{status.lastCheckedAt ? time(status.lastCheckedAt) : s.never}</dd>
      </dl>

      {!status.checkEnabled && (
        <p className="text-xs text-zinc-600">
          <InlineText text={s.checkOff} />
        </p>
      )}
      {line && (
        <p className="flex items-center gap-2 text-sm text-zinc-800">
          {line.icon === 'spin' && <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />}
          {line.icon === 'ok' && <CheckCircle2 className="w-4 h-4 text-emerald-600" />}
          {line.icon === 'new' && <Download className="w-4 h-4 text-indigo-600" />}
          {line.text}
        </p>
      )}
      {status.error && <ErrorBox message={s.failed(status.error)} />}

      {latest?.notes && (
        <details className="text-sm border border-zinc-200 rounded-lg">
          <summary className="cursor-pointer px-3 py-2 font-medium text-zinc-800">{s.whatsNew(latest.version)}</summary>
          <div className="px-3 pb-3 space-y-2">
            <pre className="whitespace-pre-wrap font-sans text-xs text-zinc-700">{latest.notes}</pre>
            <a
              href={latest.url}
              target="_blank"
              rel="noreferrer"
              className="text-xs text-indigo-700 underline underline-offset-2"
            >
              {s.releasePage}
            </a>
          </div>
        </details>
      )}

      {phase.kind === 'working' && (
        <p className="flex items-center gap-2 text-sm text-indigo-900">
          <Loader2 className="w-4 h-4 animate-spin" />
          {phase.action === 'install' ? u.installing(phase.target) : u.goingBack(phase.target)}
        </p>
      )}
      {phase.kind === 'timeout' && (
        <p className="text-sm text-amber-800">
          <InlineText text={u.timeout} />
        </p>
      )}
      {error && error.httpStatus !== 404 && <ErrorBox message={u.failed(error.message)} />}

      <div className="flex flex-wrap gap-2">
        {latest && (
          <button type="button" disabled={restarting} onClick={install} className={PRIMARY}>
            <Download className="w-4 h-4" />
            {s.installNow(latest.version)}
          </button>
        )}
        {status.checkEnabled && (
          <button
            type="button"
            disabled={busy !== null || restarting || status.state === 'checking'}
            onClick={check}
            className={SECONDARY}
          >
            <RefreshCw className={`w-4 h-4 ${busy === 'checking' ? 'animate-spin' : ''}`} />
            {s.checkNow}
          </button>
        )}
        {status.previous && (
          <button
            type="button"
            disabled={restarting}
            onClick={() => window.confirm(s.confirmGoBack(status.previous!)) && rollback()}
            className={SECONDARY}
          >
            <RotateCcw className="w-4 h-4" />
            {s.goBack(status.previous)}
          </button>
        )}
      </div>

      <label className="flex items-start gap-2 text-sm text-zinc-800">
        <input
          type="checkbox"
          checked={status.autoInstallFixes}
          disabled={busy === 'settings'}
          onChange={(e) => setAutoInstallFixes(e.target.checked)}
          className="mt-0.5 w-4 h-4 accent-indigo-600"
        />
        <span>
          <span className="font-medium">{s.autoFixes}</span>
          <span className="block text-xs text-zinc-500">{s.autoFixesHelp}</span>
        </span>
      </label>

      <p className="text-xs text-zinc-500">
        <InlineText text={s.safe} />
      </p>
    </div>
  );
}
