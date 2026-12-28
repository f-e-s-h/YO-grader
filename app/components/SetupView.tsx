import { ReactNode, useCallback, useEffect, useState } from 'react';
import { CheckCircle2, RefreshCw, Server, KeyRound, Puzzle, Cloud, Download } from 'lucide-react';
import { RevisionGradingResult } from '@contract/types';
import { costSummary, formatCost } from '@domain/costs';
import { dayStart } from '@domain/practiceQueue';
import { useI18n } from '../i18n/I18nProvider';
import { HealthSummary, readHealth } from '../lib/health';
import { rememberInstallKind } from '../lib/installKind';
import { useInstallKind } from '../hooks/useInstallKind';
import { InlineText } from './InlineText';
import { Notice } from './Notice';
import { BUTTON_SM, FACTS, HELP, PAGE_LEAD, PAGE_TITLE, PANEL } from './ui';
import { ApiKeysCard } from './ApiKeysCard';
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

/** T16: what grading has cost today and this month. Nothing until a grading with a known cost exists this month. */
function Spent({ grades }: { grades: RevisionGradingResult[] }) {
  const { t } = useI18n();
  const s = t.setup.cost;
  const now = new Date();
  const month = costSummary(grades, { since: new Date(now.getFullYear(), now.getMonth(), 1).getTime() });
  if (month.count === 0) return null;
  const today = costSummary(grades, { since: dayStart(now.getTime()) });
  return (
    <div className="flex flex-col gap-1 border-t border-line pt-4">
      <p className="m-0 text-ink">
        {s.spent(formatCost(today.costUsd, t.locale), formatCost(month.costUsd, t.locale), month.count)}
      </p>
      <p className={HELP}>
        {s.help} {month.unknown > 0 && s.unknown(month.unknown)}
      </p>
    </div>
  );
}

/**
 * T10: the #/setup "Setup check" page: is the server answering (and which version), updates (T11, `UpdatesCard`),
 * syncing with another computer (0.3.0, `SyncCard`), the DeepSeek key (T12, `ApiKeysCard`) and how to connect the browser extension.
 * Works while the grades fail to load, which is when it is needed most.
 */
export function SetupView({ onSynced, grades }: { onSynced?: () => void; grades?: RevisionGradingResult[] } = {}) {
  const { t } = useI18n();
  const s = t.setup;
  const [check, setCheck] = useState<Check>({ state: 'checking' });

  const run = useCallback(async () => {
    setCheck({ state: 'checking' });
    const health = await fetchHealth();
    if (health) rememberInstallKind(health.installKind);
    setCheck(health ? { state: 'ok', health } : { state: 'down' });
  }, []);

  useEffect(() => {
    run();
  }, [run]);

  const health = check.state === 'ok' ? check.health : null;
  const providers = health?.providers ?? null;
  const install = useInstallKind();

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
              <InlineText text={s.server.down(install)} />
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

        <Card icon={<KeyRound className="h-5 w-5" />} title={s.providers.title}>
          {check.state === 'checking' ? (
            <p className={HELP}>{s.checking}</p>
          ) : providers ? (
            <>
              <ApiKeysCard initiallySet={providers.deepseek} />
              {grades && <Spent grades={grades} />}
            </>
          ) : (
            <p className={HELP}>{s.providers.needsServer}</p>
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

        <Card icon={<Puzzle className="h-5 w-5" />} title={s.extension.title}>
          <ol className="m-0 flex list-none flex-col gap-2.5 p-0">
            {s.extension.steps(install).map((step, i) => (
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
            <InlineText text={s.extension.testNote} />
          </p>
          <p className={HELP}>
            <InlineText text={s.extension.update(install)} />
          </p>
        </Card>
      </div>
    </div>
  );
}
