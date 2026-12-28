import { useMemo } from 'react';
import type { RevisionGradingResult, Subject } from '@contract/types';
import { errorClassLabel } from '@domain/errorClasses';
import { formatPoints } from '@domain/grades';
import { pointsLostByErrorClass } from '@domain/lostPoints';
import { useI18n } from '../i18n/I18nProvider';
import { CARD, SECTION_TITLE } from './ui';

interface LostPointsCardProps {
  grades: RevisionGradingResult[];
  subject: Subject | 'all';
}

/** T19: which kinds of errors cost the most points. Nothing when no points were lost. */
export function LostPointsCard({ grades, subject }: LostPointsCardProps) {
  const { t, language } = useI18n();
  const rows = useMemo(() => pointsLostByErrorClass(grades, subject), [grades, subject]);
  if (rows.length === 0) return null;

  return (
    <section aria-labelledby="lost-heading" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-4">
        <h2 id="lost-heading" className={SECTION_TITLE}>
          {t.skills.lost.heading}
        </h2>
        <p className="m-0 text-[15px] text-muted">{t.skills.lost.intro}</p>
      </div>
      <ul className={`${CARD} m-0 flex list-none flex-col gap-3 px-5 py-4`}>
        {rows.map((row) => (
          <li key={row.errorClass} className="flex flex-wrap items-center gap-x-5 gap-y-1">
            <span className="w-60 font-semibold">{errorClassLabel(row.errorClass, language)}</span>
            <span className="h-2 min-w-24 flex-1 overflow-hidden rounded-full bg-line" aria-hidden="true">
              <span className="block h-2 rounded-full bg-ink" style={{ width: `${row.percent}%` }} />
            </span>
            <span className="tabular w-14 text-right font-semibold">{row.percent} %</span>
            <span className="w-40 text-[15px] text-muted">
              {t.skills.lost.detail(formatPoints(row.pointsLost), row.tasks)}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
