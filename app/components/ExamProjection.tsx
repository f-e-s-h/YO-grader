import { useMemo, useState } from 'react';
import type { RevisionGradingResult, Subject } from '@contract/types';
import {
  averageBoundaries,
  EXAM_SUBJECTS,
  ExamSeason,
  ExamSubject,
  projectExam,
  PROJECTION_MIN_TASKS,
} from '@domain/examBoundaries';
import { useI18n } from '../i18n/I18nProvider';
import { savedSeason, saveSeason } from '../lib/examSeason';
import { CARD, chipClass, HELP, SECTION_TITLE } from './ui';

const inFilter = (subject: ExamSubject, filter: Subject | 'all') =>
  filter === 'all' || subject === filter || (filter === 'math' && subject.startsWith('math'));

interface ExamProjectionProps {
  grades: RevisionGradingResult[];
  subject: Subject | 'all';
}

/** T20: what the graded tasks would give in an exam, per subject. Nothing until a subject has enough graded tasks. */
export function ExamProjection({ grades, subject }: ExamProjectionProps) {
  const { t } = useI18n();
  const [season, setSeason] = useState<ExamSeason>(() => savedSeason(new Date()));
  const rows = useMemo(
    () =>
      EXAM_SUBJECTS.filter((s) => inFilter(s, subject)).flatMap((s) => {
        const boundaries = averageBoundaries(s, season);
        const projection = projectExam(grades, s, boundaries);
        return projection && boundaries ? [{ subject: s, projection, boundaries }] : [];
      }),
    [grades, subject, season]
  );
  if (rows.length === 0) return null;

  const choose = (next: ExamSeason) => {
    setSeason(next);
    saveSeason(next);
  };
  // Every subject has the same sittings, so one line names them for all the cards.
  const sittings = rows[0].boundaries.sittings.map((sitting) =>
    sitting.endsWith('K') ? t.exam.spring(sitting.slice(0, 4)) : t.exam.autumn(sitting.slice(0, 4))
  );

  return (
    <section aria-labelledby="projection-heading" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h2 id="projection-heading" className={SECTION_TITLE}>
          {t.skills.projection.heading}
        </h2>
        <div role="group" aria-label={t.skills.projection.seasonLabel} className="flex items-center gap-2">
          {(['spring', 'fall'] as const).map((s) => (
            <button
              key={s}
              type="button"
              aria-pressed={season === s}
              onClick={() => choose(s)}
              className={chipClass(season === s)}
            >
              {t.skills.projection[s]}
            </button>
          ))}
        </div>
      </div>
      <ul className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(min(18rem,100%),1fr))] gap-4 p-0">
        {rows.map(({ subject: s, projection }) => (
          <li key={s} className={`${CARD} flex items-center gap-5 px-5 py-4`}>
            <span className="w-9 shrink-0 text-center text-5xl font-bold leading-none">{projection.grade}</span>
            <span className="flex min-w-0 flex-col">
              <span className="font-semibold">{t.subjects[s]}</span>
              <span className="tabular">≈ {t.skills.projection.points(projection.points, projection.maxPoints)}</span>
              <span className="text-[15px] text-muted">{t.skills.projection.basedOn(projection.tasks)}</span>
            </span>
          </li>
        ))}
      </ul>
      <p className={`${HELP} max-w-3xl`}>{t.skills.projection.note(sittings, PROJECTION_MIN_TASKS)}</p>
    </section>
  );
}
