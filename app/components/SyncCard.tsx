import { Fragment, useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Cloud, Laptop, RefreshCw } from 'lucide-react';
import { SyncStatus } from '@contract/types';
import { useI18n } from '../i18n/I18nProvider';
import { callSync, sortDevices } from '../lib/sync';
import { InlineText } from './InlineText';
import { Notice } from './Notice';
import { BUTTON, BUTTON_SM as SECONDARY, BUTTON_SM_DARK as PRIMARY, FACTS, HELP, INPUT } from './ui';

type Busy = null | 'loading' | 'enabling' | 'syncing' | 'disabling';

/**
 * 0.3.0: the Setup page's sync card. Off: one button per Google Drive folder the server found (or a path field).
 * On: the folder, the computers in it with their grade counts, the last sync, Sync now and Turn off.
 */
export function SyncCard({ onSynced }: { onSynced?: () => void }) {
  const { t } = useI18n();
  const s = t.setup.sync;
  const [status, setStatus] = useState<SyncStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<Busy>('loading');
  const [path, setPath] = useState('');
  const [showPath, setShowPath] = useState(false);

  const run = useCallback(
    async (step: Exclude<Busy, null>, route: 'status' | 'enable' | 'now' | 'disable', folder?: string) => {
      setBusy(step);
      const result = await callSync(route, folder !== undefined ? { folder } : undefined);
      setBusy(null);
      if (result.ok === false) {
        setError(result.error);
        return;
      }
      setError(null);
      setStatus(result.status);
      if (route !== 'status') onSynced?.();
    },
    [onSynced]
  );

  useEffect(() => {
    run('loading', 'status');
  }, [run]);

  const time = (iso: string) => new Date(iso).toLocaleString(t.locale, { dateStyle: 'short', timeStyle: 'short' });

  const errorBox = (message: string) => <Notice kind="error">{message}</Notice>;

  if (!status) {
    return (
      <div className="flex flex-col gap-3">
        <p className={HELP}>{t.setup.checking}</p>
        {error && errorBox(s.failed(error))}
      </div>
    );
  }

  if (!status.enabled) {
    const pathForm = (
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (path.trim()) run('enabling', 'enable', path.trim());
        }}
      >
        <label className="flex min-w-56 flex-1 flex-col gap-1.5 text-[15px] font-semibold text-ink-2">
          {s.pathLabel}
          <input
            value={path}
            onChange={(e) => setPath(e.target.value)}
            placeholder={s.pathPlaceholder}
            className={`${INPUT} w-full font-mono text-[15px] font-normal`}
          />
        </label>
        <button type="submit" disabled={!path.trim() || busy !== null} className={BUTTON}>
          {busy === 'enabling' ? s.enabling : s.useThisFolder}
        </button>
      </form>
    );
    return (
      <div className="flex flex-col gap-4">
        <p className="m-0 text-ink-2">{s.intro}</p>
        {status.candidates.length > 0 ? (
          <div className="flex flex-wrap gap-2.5">
            {status.candidates.map((c) => (
              <button
                key={c.path}
                type="button"
                disabled={busy !== null}
                onClick={() => run('enabling', 'enable', c.path)}
                className={PRIMARY}
              >
                <Cloud className="h-4 w-4" aria-hidden="true" />
                {busy === 'enabling' ? s.enabling : s.useFolder(c.path)}
              </button>
            ))}
            {!showPath && (
              <button type="button" onClick={() => setShowPath(true)} className={SECONDARY}>
                {s.otherFolder}
              </button>
            )}
          </div>
        ) : (
          <p className={HELP}>{s.noneFound}</p>
        )}
        {(status.candidates.length === 0 || showPath) && pathForm}
        {error && errorBox(s.failed(error))}
        <p className={HELP}>
          <InlineText text={s.notSynced} />
        </p>
      </div>
    );
  }

  const devices = sortDevices(status);
  const others = devices.filter((d) => !d.current);
  const r = status.lastResult;
  return (
    <div className="flex flex-col gap-4">
      <p className="m-0 flex flex-wrap items-center gap-x-2 gap-y-1">
        <CheckCircle2 className="h-4 w-4 text-ink" aria-hidden="true" />
        <span className="font-semibold text-ink">{s.on}</span>
        <span className="text-muted">
          {status.lastSyncAt ? s.lastSync(time(status.lastSyncAt)) : s.neverSynced}
          {r && ` ${s.changes(r.added, r.updated, r.removed)}`}
        </span>
      </p>
      <dl className={FACTS}>
        <dt>{s.folder}</dt>
        <dd className="self-center break-all font-mono text-[14px]">{status.folder}</dd>
        <dt>{s.thisComputer}</dt>
        <dd>{status.deviceName}</dd>
      </dl>
      {devices.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <h3 className="m-0 text-[15px] font-semibold text-ink-2">{s.computers}</h3>
          <ul className="m-0 flex list-none flex-col p-0">
            {devices.map((d) => (
              <li
                key={`${d.name}|${d.current}`}
                className="flex flex-wrap items-center gap-x-2.5 border-b border-line py-2.5 first:border-t"
              >
                <Laptop className="h-4 w-4 text-muted" aria-hidden="true" />
                <span className="font-semibold text-ink">{d.name}</span>
                {d.current && <span className="text-[15px] text-muted">({s.current})</span>}
                <span className="ml-auto text-[15px] text-muted">
                  {s.grades(d.revisionCount)}, {s.updated(time(d.updatedAt))}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {others.length === 0 && <Notice kind="info">{s.waiting}</Notice>}
      {status.error && errorBox(status.error)}
      {status.warnings?.map((w) => (
        <Fragment key={w}>
          <Notice kind="info">{w}</Notice>
        </Fragment>
      ))}
      {error && errorBox(s.failed(error))}
      <div className="flex flex-wrap gap-2.5">
        <button type="button" disabled={busy !== null} onClick={() => run('syncing', 'now')} className={PRIMARY}>
          <RefreshCw className={`h-4 w-4 ${busy === 'syncing' ? 'animate-spin' : ''}`} aria-hidden="true" />
          {busy === 'syncing' ? s.syncing : s.syncNow}
        </button>
        <button
          type="button"
          disabled={busy !== null}
          onClick={() => run('disabling', 'disable')}
          className={SECONDARY}
        >
          {s.disable}
        </button>
      </div>
      <p className={HELP}>{s.tip}</p>
      <p className={HELP}>
        <InlineText text={s.notSynced} />
      </p>
    </div>
  );
}
