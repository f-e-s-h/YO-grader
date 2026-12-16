import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Cloud, Laptop, RefreshCw, AlertTriangle, Info } from 'lucide-react';
import { SyncStatus } from '@contract/types';
import { useI18n } from '../i18n/I18nProvider';
import { callSync, sortDevices } from '../lib/sync';
import { InlineText } from './InlineText';

const BUTTON =
  'inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium rounded-lg border shadow-sm disabled:opacity-60 disabled:cursor-wait';
const PRIMARY = `${BUTTON} bg-indigo-600 border-indigo-600 text-white hover:bg-indigo-700`;
const SECONDARY = `${BUTTON} bg-white border-zinc-300 text-zinc-800 hover:bg-zinc-50`;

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

  const errorBox = (message: string) => (
    <p
      role="alert"
      className="flex items-start gap-2 text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-lg p-2.5"
    >
      <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600" />
      {message}
    </p>
  );

  if (!status) {
    return (
      <div className="space-y-2">
        <p className="text-sm text-zinc-500">{t.setup.checking}</p>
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
        <label className="flex-1 min-w-56 text-xs font-medium text-zinc-600">
          {s.pathLabel}
          <input
            value={path}
            onChange={(e) => setPath(e.target.value)}
            placeholder={s.pathPlaceholder}
            className="mt-1 w-full px-2.5 py-1.5 text-sm font-mono bg-white border border-zinc-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-300"
          />
        </label>
        <button type="submit" disabled={!path.trim() || busy !== null} className={SECONDARY}>
          {busy === 'enabling' ? s.enabling : s.useThisFolder}
        </button>
      </form>
    );
    return (
      <div className="space-y-3">
        <p className="text-sm text-zinc-700">{s.intro}</p>
        {status.candidates.length > 0 ? (
          <div className="flex flex-wrap gap-2">
            {status.candidates.map((c) => (
              <button
                key={c.path}
                type="button"
                disabled={busy !== null}
                onClick={() => run('enabling', 'enable', c.path)}
                className={PRIMARY}
              >
                <Cloud className="w-4 h-4" />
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
          <p className="text-xs text-zinc-600">{s.noneFound}</p>
        )}
        {(status.candidates.length === 0 || showPath) && pathForm}
        {error && errorBox(s.failed(error))}
        <p className="text-xs text-zinc-500">
          <InlineText text={s.notSynced} />
        </p>
      </div>
    );
  }

  const devices = sortDevices(status);
  const others = devices.filter((d) => !d.current);
  const r = status.lastResult;
  return (
    <div className="space-y-3">
      <p className="flex items-center gap-2 text-sm text-emerald-800">
        <CheckCircle2 className="w-4 h-4 text-emerald-600" />
        <span className="font-semibold">{s.on}</span>
        <span className="text-zinc-600">
          · {status.lastSyncAt ? s.lastSync(time(status.lastSyncAt)) : s.neverSynced}
          {r && ` ${s.changes(r.added, r.updated, r.removed)}`}
        </span>
      </p>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
        <dt className="text-zinc-500">{s.folder}</dt>
        <dd className="font-mono text-xs text-zinc-900 break-all self-center">{status.folder}</dd>
        <dt className="text-zinc-500">{s.thisComputer}</dt>
        <dd className="text-zinc-900">{status.deviceName}</dd>
      </dl>
      {devices.length > 0 && (
        <div>
          <h4 className="text-xs font-semibold text-zinc-500 uppercase tracking-wider mb-1">{s.computers}</h4>
          <ul className="divide-y divide-zinc-100 border border-zinc-200 rounded-lg">
            {devices.map((d) => (
              <li key={`${d.name}|${d.current}`} className="flex flex-wrap items-center gap-x-2 px-3 py-2 text-sm">
                <Laptop className="w-4 h-4 text-zinc-400" />
                <span className="font-medium text-zinc-800">{d.name}</span>
                {d.current && <span className="text-xs text-indigo-700">({s.current})</span>}
                <span className="ml-auto text-xs text-zinc-600">
                  {s.grades(d.revisionCount)} · {s.updated(time(d.updatedAt))}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {others.length === 0 && (
        <p className="flex items-start gap-2 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-2.5">
          <Info className="w-4 h-4 shrink-0 text-amber-600" />
          {s.waiting}
        </p>
      )}
      {status.error && errorBox(status.error)}
      {status.warnings?.map((w) => (
        <p key={w} className="text-xs text-amber-800">
          {w}
        </p>
      ))}
      {error && errorBox(s.failed(error))}
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={busy !== null} onClick={() => run('syncing', 'now')} className={PRIMARY}>
          <RefreshCw className={`w-4 h-4 ${busy === 'syncing' ? 'animate-spin' : ''}`} />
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
      <p className="text-xs text-zinc-500">{s.tip}</p>
      <p className="text-xs text-zinc-500">
        <InlineText text={s.notSynced} />
      </p>
    </div>
  );
}
