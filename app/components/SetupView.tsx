import { ReactNode, useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  XCircle,
  HelpCircle,
  RefreshCw,
  Server,
  KeyRound,
  Puzzle,
  Cloud,
  Download,
  Sparkles,
} from 'lucide-react';
import { useI18n } from '../i18n/I18nProvider';
import { useMotion } from '../hooks/useMotion';
import { HealthSummary, readHealth } from '../lib/health';
import { MOTION_LEVELS } from '../lib/motion';
import { InlineText } from './InlineText';
import { Notice } from './Notice';
import { BUTTON_SM, FACTS, HELP, PAGE_LEAD, PAGE_TITLE, PANEL } from './ui';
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
    <section className={PANEL}>
      <h2 className="m-0 flex items-center gap-2.5 text-xl font-semibold text-ink">
        <span className="text-muted" aria-hidden="true">
          {icon}
        </span>
        {title}
      </h2>
      {children}
    </section>
  );
}

/** yes / no / unknown, with an icon and a word so it never depends on colour alone. */
function KeyStatus({ value }: { value: boolean | null }) {
  const { t } = useI18n();
  const p = t.setup.providers;
  const [Icon, label, strong] =
    value === null ? [HelpCircle, p.unknown, false] : value ? [CheckCircle2, p.yes, true] : [XCircle, p.no, false];
  return (
    <span className={`inline-flex items-center gap-1.5 ${strong ? 'font-semibold text-ink' : 'text-muted'}`}>
      <Icon className="h-4 w-4" aria-hidden="true" />
      {label}
    </span>
  );
}

/** The motion setting: three choices, saved in this browser. The system's Reduce motion setting wins. */
function MotionCard() {
  const { t } = useI18n();
  const m = t.setup.motion;
  const { saved, systemReduce, setMotion } = useMotion();
  return (
    <Card icon={<Sparkles className="h-5 w-5" />} title={m.title}>
      <p className="m-0 text-ink-2">{m.intro}</p>
      <div role="radiogroup" aria-label={m.title} className="grid grid-cols-3 gap-3">
        {MOTION_LEVELS.map((level) => {
          const on = saved === level;
          return (
            <button
              key={level}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => setMotion(level)}
              className={`flex cursor-pointer flex-col items-start gap-1 rounded-[10px] border px-4 py-3 text-left ${
                on ? 'border-ink bg-tint' : 'border-line bg-white hover:bg-tint'
              }`}
            >
              <span className="flex items-center gap-2 font-semibold text-ink">
                <span
                  className={`flex h-4 w-4 items-center justify-center rounded-full border-[1.5px] ${
                    on ? 'border-ink' : 'border-faint'
                  }`}
                  aria-hidden="true"
                >
                  {on && <span className="h-2 w-2 rounded-full bg-ink" />}
                </span>
                {m.levels[level]}
              </span>
              <span className="text-[15px] text-muted">{m.help[level]}</span>
            </button>
          );
        })}
      </div>
      {systemReduce && (
        <Notice kind="info">
          <InlineText text={m.system} />
        </Notice>
      )}
    </Card>
  );
}

/**
 * T10: the #/setup "Setup check" page: is the server answering (and which version), which providers have an API
 * key (yes / no only, from GET /api/health), updates (T11, `UpdatesCard`), syncing with another computer (0.3.0,
 * `SyncCard`), how to connect the browser extension, and the motion setting. Works while the grades fail to load,
 * which is when it is needed most.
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
    <div className="flex max-w-[820px] flex-col gap-10">
      <div className="flex items-start justify-between gap-8">
        <div className="flex flex-col gap-2">
          <h1 className={PAGE_TITLE}>{s.heading}</h1>
          <p className={PAGE_LEAD}>{s.intro}</p>
        </div>
        <button
          type="button"
          onClick={run}
          disabled={check.state === 'checking'}
          className={`${BUTTON_SM} mt-2 shrink-0 whitespace-nowrap`}
        >
          <RefreshCw className={`h-4 w-4 ${check.state === 'checking' ? 'animate-spin' : ''}`} aria-hidden="true" />
          {check.state === 'checking' ? s.checking : s.recheck}
        </button>
      </div>

      <div aria-live="polite" aria-busy={check.state === 'checking'} className="flex flex-col gap-5">
        <Card icon={<Server className="h-5 w-5" />} title={s.server.title}>
          {check.state === 'checking' ? (
            <p className={HELP}>{s.checking}</p>
          ) : check.state === 'down' ? (
            <Notice kind="error">
              <InlineText text={s.server.down} />
            </Notice>
          ) : (
            <div className="flex flex-col gap-3">
              <p className="m-0 flex items-center gap-2 font-semibold text-ink">
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                {s.server.ok}
              </p>
              <dl className={FACTS}>
                <dt>{s.server.version}</dt>
                <dd className="font-semibold">{health?.version ?? s.server.unknownVersion}</dd>
              </dl>
              {!providers && <Notice kind="info">{s.server.oldServer}</Notice>}
            </div>
          )}
        </Card>

        {check.state === 'ok' && (
          <Card icon={<Download className="h-5 w-5" />} title={s.updates.title}>
            <UpdatesCard />
          </Card>
        )}

        {check.state === 'ok' && (
          <Card icon={<Cloud className="h-5 w-5" />} title={s.sync.title}>
            <SyncCard onSynced={onSynced} />
          </Card>
        )}

        <Card icon={<KeyRound className="h-5 w-5" />} title={s.providers.title}>
          <p className={HELP}>{s.providers.intro}</p>
          <ul className="m-0 flex list-none flex-col p-0">
            {providerRows.map((row) => (
              <li
                key={row.name}
                className="flex items-center justify-between border-b border-line py-2.5 first:border-t"
              >
                <span className="font-semibold text-ink">{row.name}</span>
                {check.state === 'ok' ? <KeyStatus value={row.value} /> : <span className="text-faint">–</span>}
              </li>
            ))}
          </ul>
          {providerNote &&
            (providers && !providers.deepseek && !providers.gemini ? (
              <Notice kind="error">
                <InlineText text={providerNote} />
              </Notice>
            ) : (
              <p className={HELP}>
                <InlineText text={providerNote} />
              </p>
            ))}
        </Card>

        <Card icon={<Puzzle className="h-5 w-5" />} title={s.extension.title}>
          <ol className="m-0 flex list-none flex-col gap-2.5 p-0">
            {s.extension.steps.map((step, i) => (
              <li key={i} className="flex items-start gap-3 text-ink-2">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-[1.5px] border-ink text-[14px] font-bold text-ink">
                  {i + 1}
                </span>
                <span className="pt-px">
                  <InlineText text={step} strongClassName="font-semibold text-ink" />
                </span>
              </li>
            ))}
          </ol>
          <p className={HELP}>
            <InlineText text={s.extension.idNote} />
          </p>
          <p className={HELP}>
            <InlineText text={s.extension.rebuild} />
          </p>
        </Card>

        <MotionCard />
      </div>
    </div>
  );
}
