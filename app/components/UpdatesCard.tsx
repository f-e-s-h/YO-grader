import { CheckCircle2, Download, Loader2, RefreshCw, RotateCcw } from 'lucide-react';
import { useI18n } from '../i18n/I18nProvider';
import { useUpdater } from '../hooks/useUpdater';
import { InlineText } from './InlineText';
import { Notice } from './Notice';
import { BUTTON_SM as SECONDARY, BUTTON_SM_DARK as PRIMARY, FACTS, HELP, LINK } from './ui';

function ErrorBox({ message }: { message: string }) {
  return <Notice kind="error">{message}</Notice>;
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
    if (busy === 'loading') return <p className={HELP}>{t.setup.checking}</p>;
    return <ErrorBox message={error?.httpStatus === 404 ? s.unsupported : s.failed(error?.message ?? '')} />;
  }

  if (status.installKind !== 'portable') {
    return (
      <div className="flex flex-col gap-3">
        <dl className={FACTS}>
          <dt>{s.version}</dt>
          <dd className="font-semibold">{status.current}</dd>
        </dl>
        <p className="m-0 text-ink-2">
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
    <div className="flex flex-col gap-4">
      <dl className={FACTS}>
        <dt>{s.version}</dt>
        <dd className="font-semibold">{status.current}</dd>
        <dt>{s.lastChecked}</dt>
        <dd>{status.lastCheckedAt ? time(status.lastCheckedAt) : s.never}</dd>
      </dl>

      {!status.checkEnabled && (
        <p className={HELP}>
          <InlineText text={s.checkOff} />
        </p>
      )}
      {line && (
        <p className={`m-0 flex items-center gap-2 text-ink ${line.icon === 'new' ? 'font-semibold' : ''}`}>
          {line.icon === 'spin' && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
          {line.icon === 'ok' && <CheckCircle2 className="h-4 w-4" aria-hidden="true" />}
          {line.icon === 'new' && <Download className="h-4 w-4" aria-hidden="true" />}
          {line.text}
        </p>
      )}
      {status.error && <ErrorBox message={s.failed(status.error)} />}

      {latest?.notes && (
        <details className="rounded-[10px] border border-line">
          <summary className="cursor-pointer px-4 py-2.5 font-semibold text-ink">{s.whatsNew(latest.version)}</summary>
          <div className="flex flex-col items-start gap-2 px-4 pb-4">
            <pre className="m-0 whitespace-pre-wrap font-sans text-[15px] text-ink-2">{latest.notes}</pre>
            <a href={latest.url} target="_blank" rel="noreferrer" className={`${LINK} text-[15px]`}>
              {s.releasePage}
            </a>
          </div>
        </details>
      )}

      {phase.kind === 'working' && (
        <p className="m-0 flex items-center gap-2 font-semibold text-ink">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          {phase.action === 'install' ? u.installing(phase.target) : u.goingBack(phase.target)}
        </p>
      )}
      {phase.kind === 'timeout' && (
        <Notice kind="info">
          <InlineText text={u.timeout} />
        </Notice>
      )}
      {error && error.httpStatus !== 404 && <ErrorBox message={u.failed(error.message)} />}

      <div className="flex flex-wrap gap-2.5">
        {latest && (
          <button type="button" disabled={restarting} onClick={install} className={PRIMARY}>
            <Download className="h-4 w-4" aria-hidden="true" />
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
            <RefreshCw className={`h-4 w-4 ${busy === 'checking' ? 'animate-spin' : ''}`} aria-hidden="true" />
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
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            {s.goBack(status.previous)}
          </button>
        )}
      </div>

      <label className="flex cursor-pointer items-start gap-3 text-ink">
        <input
          type="checkbox"
          checked={status.autoInstallFixes}
          disabled={busy === 'settings'}
          onChange={(e) => setAutoInstallFixes(e.target.checked)}
          className="mt-1 h-4 w-4 accent-ink"
        />
        <span>
          <span className="font-semibold">{s.autoFixes}</span>
          <span className="block text-[15px] text-muted">{s.autoFixesHelp}</span>
        </span>
      </label>

      <p className={HELP}>
        <InlineText text={s.safe} />
      </p>
    </div>
  );
}
