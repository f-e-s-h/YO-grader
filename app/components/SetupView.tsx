import { ReactNode, useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  XCircle,
  HelpCircle,
  RefreshCw,
  Server,
  KeyRound,
  Puzzle,
  Info,
  Cloud,
  Download,
} from 'lucide-react';
import { useI18n } from '../i18n/I18nProvider';
import { HealthSummary, readHealth } from '../lib/health';
import { InlineText } from './InlineText';
import { SyncCard } from './SyncCard';
import { UpdatesCard } from './UpdatesCard';

type Check = { state: 'checking' } | { state: 'down' } | { state: 'ok'; health: HealthSummary };

async function fetchHealth(): Promise<HealthSummary | null> {
  try {
    const res = await fetch('/api/health', { cache: 'no-store' });
    if (!res.ok) return null;
    return readHealth(await res.json());
  } catch {
    return null;
  }
}

function Card({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <section className="bg-white border border-zinc-200 rounded-xl p-5 shadow-xs space-y-3">
      <h3 className="flex items-center gap-2 text-sm font-semibold text-zinc-900">
        {icon}
        {title}
      </h3>
      {children}
    </section>
  );
}

/** yes / no / unknown, with an icon and a word so it never depends on colour alone. */
function KeyStatus({ value }: { value: boolean | null }) {
  const { t } = useI18n();
  const p = t.setup.providers;
  if (value === null)
    return (
      <span className="inline-flex items-center gap-1 text-xs font-semibold text-zinc-500">
        <HelpCircle className="w-4 h-4" />
        {p.unknown}
      </span>
    );
  return value ? (
    <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
      <CheckCircle2 className="w-4 h-4" />
      {p.yes}
    </span>
  ) : (
    <span className="inline-flex items-center gap-1 text-xs font-semibold text-zinc-600">
      <XCircle className="w-4 h-4 text-zinc-400" />
      {p.no}
    </span>
  );
}

/**
 * T10: the #/setup "Setup check" page: is the server answering (and which version), which providers have an API
 * key (yes / no only, from GET /api/health), updates (T11, `UpdatesCard`), syncing with another computer (0.3.0,
 * `SyncCard`), and how to connect
 * the browser extension. Works while the grades fail
 * to load, which is when it is needed most.
 */
export function SetupView({ onSynced }: { onSynced?: () => void } = {}) {
  const { t } = useI18n();
  const s = t.setup;
  const [check, setCheck] = useState<Check>({ state: 'checking' });

  const run = useCallback(async () => {
    setCheck({ state: 'checking' });
    const health = await fetchHealth();
    setCheck(health ? { state: 'ok', health } : { state: 'down' });
  }, []);

  useEffect(() => {
    run();
  }, [run]);

  const health = check.state === 'ok' ? check.health : null;
  const providers = health?.providers ?? null;
  const providerRows: { name: string; value: boolean | null }[] = [
    { name: 'DeepSeek', value: providers ? providers.deepseek : null },
    { name: 'Gemini', value: providers ? providers.gemini : null },
  ];

  let providerNote: string | null = null;
  if (providers) {
    if (!providers.deepseek && !providers.gemini) providerNote = s.providers.none;
    else if (providers.deepseek && providers.gemini) providerNote = s.providers.both;
    else providerNote = s.providers.one(providers.deepseek ? 'DeepSeek' : 'Gemini');
  }

  return (
    <div className="space-y-6 max-w-3xl">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-zinc-900 tracking-tight">{s.heading}</h2>
          <p className="text-sm text-zinc-600 mt-1">{s.intro}</p>
        </div>
        <button
          type="button"
          onClick={run}
          disabled={check.state === 'checking'}
          className="self-start shrink-0 whitespace-nowrap inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium rounded-lg bg-white border border-zinc-300 text-zinc-800 shadow-sm hover:bg-zinc-50 disabled:opacity-60 disabled:cursor-wait"
        >
          <RefreshCw className={`w-4 h-4 ${check.state === 'checking' ? 'animate-spin' : ''}`} />
          {check.state === 'checking' ? s.checking : s.recheck}
        </button>
      </div>

      <div aria-live="polite" aria-busy={check.state === 'checking'} className="space-y-4">
        <Card icon={<Server className="w-4 h-4 text-indigo-600" />} title={s.server.title}>
          {check.state === 'checking' ? (
            <p className="text-sm text-zinc-500">{s.checking}</p>
          ) : check.state === 'down' ? (
            <p className="flex items-start gap-2 text-sm text-rose-800">
              <XCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
              <span>
                <InlineText text={s.server.down} />
              </span>
            </p>
          ) : (
            <div className="space-y-2">
              <p className="flex items-center gap-2 text-sm text-emerald-800">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                {s.server.ok}
              </p>
              <dl className="flex items-center gap-2 text-sm">
                <dt className="text-zinc-500">{s.server.version}</dt>
                <dd className="font-mono font-semibold text-zinc-900">{health?.version ?? s.server.unknownVersion}</dd>
              </dl>
              {!providers && (
                <p className="flex items-start gap-2 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-2.5">
                  <Info className="w-4 h-4 shrink-0 text-amber-600" />
                  {s.server.oldServer}
                </p>
              )}
            </div>
          )}
        </Card>

        {check.state === 'ok' && (
          <Card icon={<Download className="w-4 h-4 text-indigo-600" />} title={s.updates.title}>
            <UpdatesCard />
          </Card>
        )}

        {check.state === 'ok' && (
          <Card icon={<Cloud className="w-4 h-4 text-indigo-600" />} title={s.sync.title}>
            <SyncCard onSynced={onSynced} />
          </Card>
        )}

        <Card icon={<KeyRound className="w-4 h-4 text-indigo-600" />} title={s.providers.title}>
          <p className="text-xs text-zinc-500">{s.providers.intro}</p>
          <ul className="divide-y divide-zinc-100 border border-zinc-200 rounded-lg">
            {providerRows.map((row) => (
              <li key={row.name} className="flex items-center justify-between px-3 py-2 text-sm">
                <span className="font-medium text-zinc-800">{row.name}</span>
                {check.state === 'ok' ? (
                  <KeyStatus value={row.value} />
                ) : (
                  <span className="text-xs text-zinc-400">—</span>
                )}
              </li>
            ))}
          </ul>
          {providerNote && (
            <p
              className={`text-xs ${providers && !providers.deepseek && !providers.gemini ? 'text-rose-800' : 'text-zinc-600'}`}
            >
              <InlineText text={providerNote} />
            </p>
          )}
        </Card>

        <Card icon={<Puzzle className="w-4 h-4 text-indigo-600" />} title={s.extension.title}>
          <ol className="space-y-1.5 text-sm text-zinc-700 list-decimal list-inside">
            {s.extension.steps.map((step, i) => (
              <li key={i}>
                <InlineText text={step} strongClassName="font-semibold" />
              </li>
            ))}
          </ol>
          <p className="text-xs text-zinc-600">
            <InlineText text={s.extension.idNote} />
          </p>
          <p className="text-xs text-zinc-500">
            <InlineText text={s.extension.rebuild} />
          </p>
        </Card>
      </div>
    </div>
  );
}
