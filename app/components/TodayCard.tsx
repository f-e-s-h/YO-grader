import { Fragment } from 'react';
import { Check } from 'lucide-react';
import { DailySheetItem, sheetMinutes } from '@domain/dailySheet';
import { formatPoints } from '@domain/grades';
import { skillLabel } from '@domain/skills';
import { useI18n } from '../i18n/I18nProvider';
import { gradeContext, gradeName, taskContext } from '../lib/names';
import { routeHash } from '../router';
import { ExternalLink } from './ExternalLink';
import { BADGE, BADGE_FILLED, BADGE_OUTLINE, CARD, CTA, LINK, SECTION_TITLE, TAG } from './ui';

function TodayRow({ item, position, next }: { item: DailySheetItem; position: number; next: boolean }) {
  const { t, language } = useI18n();
  const { grade, done } = item;
  // T28: a new task has no grade yet, so its name is its number, and the line under it only the exam.
  const context = grade ? gradeContext(grade, t) : taskContext({ ...item, taskId: undefined }, t);
  return (
    <li className="grid grid-cols-[36px_minmax(0,1fr)] gap-x-4 border-t border-line py-4">
      <span className={`${BADGE} ${done ? BADGE_FILLED : BADGE_OUTLINE}`}>
        {done ? <Check className="h-4 w-4" aria-label={t.today.done} /> : position}
      </span>
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <div className="flex min-w-0 flex-[1_1_260px] flex-col gap-0.5">
          <h3 className="m-0 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[19px] leading-[1.3] font-semibold">
            {grade ? gradeName(grade, t) : t.grade.task(item.taskId)}
            {!grade && <span className={`${TAG} font-normal`}>{t.today.new}</span>}
          </h3>
          <span className="text-ink-2">
            {context}.{' '}
            {done && grade
              ? `${formatPoints(grade.totalScore)} / ${formatPoints(grade.maxScore)} p.`
              : t.today.points(formatPoints(item.points))}
            {done && item.skill && ` ${skillLabel(item.skill, language)}.`}
          </span>
        </div>
        {done && grade ? (
          <a href={routeHash({ page: 'grade', id: grade.id })} className={LINK}>
            {t.practice.openGrade}
          </a>
        ) : (
          <ExternalLink href={item.url} className={next ? CTA : `${LINK} inline-flex items-center gap-1`}>
            {t.practice.openExam}
          </ExternalLink>
        )}
      </div>
    </li>
  );
}

/**
 * T27: today's sheet at the top of the home page: a few real tasks to do again or, from an exam that has been opened, for the first time (T28), with the page's one coloured button on
 * the next one. A grade made today ticks its task. What a task trains stays hidden until then, since recognising the
 * method is part of the exercise; only the practice queue names skills beforehand.
 */
export function TodayCard({ items }: { items: DailySheetItem[] }) {
  const { t } = useI18n();
  const doneCount = items.filter((i) => i.done).length;
  const total = items.reduce((sum, i) => sum + i.points, 0);
  const next = items.find((i) => !i.done);
  return (
    <section className={`${CARD} mb-9 flex flex-col px-7 pt-6 pb-2`} aria-labelledby="today">
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h2 id="today" className={SECTION_TITLE}>
          {t.today.heading}
        </h2>
        {items.length > 0 && (
          <span className="text-ink-2">
            {next ? t.today.total(formatPoints(total), sheetMinutes(total)) : t.today.allDone}
            {next && doneCount > 0 && ` ${t.today.progress(doneCount, items.length)}`}
          </span>
        )}
      </div>
      {items.length > 0 ? (
        <ol className="m-0 list-none p-0">
          {items.map((item, i) => (
            <Fragment key={item.key}>
              <TodayRow item={item} position={i + 1} next={item === next} />
            </Fragment>
          ))}
        </ol>
      ) : (
        <p className="m-0 mb-4 text-ink-2">{t.today.nothing}</p>
      )}
    </section>
  );
}
