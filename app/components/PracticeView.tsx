import { Fragment, ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import type { RevisionGradingResult, TaskIndexEntry } from '@contract/types';
import { formatPoints } from '@domain/grades';
import { gradePointBlocks } from '@domain/pointBlocks';
import { valkolakkiTaskKey } from '@domain/attempts';
import {
  dayStart,
  masteredTasks,
  newestGrades,
  PRACTICE_RULE,
  PracticeItem,
  PracticeSchedule,
  practiceSchedule,
} from '@domain/practiceQueue';
import { PROGRESS_ROLLING_WINDOW, subjectProgress } from '@domain/progress';
import { skillLabel } from '@domain/skills';
import { useI18n } from '../i18n/I18nProvider';
import { useAnimatedList, useDelayedValue } from '../hooks/useAnimatedList';
import { useMotion } from '../hooks/useMotion';
import { useToday } from '../hooks/useToday';
import { rememberSheet, todaysSheet } from '../lib/dailySheet';
import { landingMode, landingSchedule } from '../lib/motion';
import type { Messages } from '../i18n/fi';
import type { Language } from '../i18n/language';
import { gradeContext, gradeName, shortDate } from '../lib/names';
import { routeHash } from '../router';
import { EmptyState } from './EmptyState';
import { ExternalLink } from './ExternalLink';
import { PointBlocks, ScoreNumber, useLanding } from './PointBlocks';
import { TodayCard } from './TodayCard';
import {
  BADGE,
  BADGE_FILLED,
  BADGE_OUTLINE,
  BUTTON,
  CARD,
  CTA,
  LINK,
  LINK_PLAIN,
  PAGE_LEAD,
  PAGE_TITLE,
  SECTION_TITLE,
} from './ui';

/** How many queue items the home page shows. */
const QUEUE_SIZE = 5;
/** How many rows the side lists show. */
const SIDE_SIZE = 4;
/** After a new grade has landed, the queue waits this long before it moves. */
const QUEUE_PAUSE_MS = 450;
/** The "Just graded" box folds open first; its score lands after this. */
const STRIP_OPEN_MS = 300;
/** The newest grade's date seen on the last visit: anything newer is "just graded". */
const LAST_SEEN_KEY = 'yo-grader.lastSeenGrade';

const VALKOLAKKI_URL = 'https://valkolakki.com';

const score = (grade: RevisionGradingResult) => `${formatPoints(grade.totalScore)} / ${formatPoints(grade.maxScore)} p`;
const time = (iso: string) => {
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : -Infinity;
};

function readLastSeen(): string | null {
  try {
    return window.localStorage.getItem(LAST_SEEN_KEY);
  } catch {
    return null;
  }
}

function writeLastSeen(iso: string): void {
  try {
    window.localStorage.setItem(LAST_SEEN_KEY, iso);
  } catch {
    // Blocked storage: the strip may show again next time.
  }
}

/**
 * The grade that arrived since the last visit, or while this page is open. The first visit ever marks
 * everything as seen, so only grades made after it count.
 */
function useFreshGrade(grades: RevisionGradingResult[]): RevisionGradingResult | undefined {
  const newest = useMemo(() => newestGrades(grades)[0], [grades]);
  const [seenAtMount] = useState(() => readLastSeen() ?? newest?.createdAt ?? '');
  useEffect(() => {
    if (newest && time(newest.createdAt) > time(readLastSeen() ?? '')) writeLastSeen(newest.createdAt);
  }, [newest]);
  return newest && time(newest.createdAt) > time(seenAtMount) ? newest : undefined;
}

/** A box that folds open once it has mounted (index.css `.fold`). */
function FoldIn({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => setOpen(true));
    });
    return () => cancelAnimationFrame(frame);
  }, []);
  return (
    <div className={`fold ${open ? '' : 'fold-shut'}`}>
      <div className="fold-inner">{children}</div>
    </div>
  );
}

/** "Just graded": the newest grade's score lands with the signature motion once its box has opened. */
function JustGraded({ grade }: { grade: RevisionGradingResult }) {
  const { t } = useI18n();
  const { level } = useMotion();
  const layout = useMemo(() => gradePointBlocks(grade), [grade]);
  const landing = useLanding(layout, grade.totalScore, 'signature', level === 'off' ? 0 : STRIP_OPEN_MS);
  return (
    <section className={`${CARD} mb-[18px] flex flex-col gap-3.5 px-7 py-[22px]`} aria-labelledby="just-graded">
      <div className="flex items-start justify-between gap-6">
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="text-[15px] text-muted">{t.practice.justGraded}</span>
          <h2 id="just-graded" className="m-0 text-[21px] leading-[1.3] font-semibold">
            {gradeName(grade, t)}
          </h2>
        </div>
        <ScoreNumber
          landing={landing}
          total={grade.totalScore}
          max={grade.maxScore}
          numberClass="text-[34px] leading-none font-bold"
          maxClass="text-[19px] text-muted"
        />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-6">
        {layout ? <PointBlocks layout={layout} landing={landing} /> : <span />}
        <a href={routeHash({ page: 'grade', id: grade.id })} className={LINK}>
          {t.practice.openGrade}
        </a>
      </div>
    </section>
  );
}

/** The line under a queue item's title: numbers only. */
function itemMeta(item: PracticeItem, t: Messages, language: Language): string {
  const grade = item.grade;
  if (item.kind === 'skill' && item.skill) {
    const subject = t.subjects[item.subject];
    const base = t.practice.skillMeta(subject, item.skill.averagePerformance, item.skill.observations);
    return grade ? `${base} ${t.practice.latest(score(grade))}` : base;
  }
  if (!grade) return '';
  if (item.kind === 'check') return `${gradeContext(grade, t)}. ${score(grade)}, ${t.practice.unsure}.`;
  const skill = item.skill ? ` ${skillLabel(item.skill.skill, language)} ${item.skill.averagePerformance} %.` : '';
  return `${gradeContext(grade, t)}. ${score(grade)}.${skill}`;
}

function itemTitle(item: PracticeItem, t: Messages, language: Language): string {
  if (item.kind === 'skill' && item.skill) return skillLabel(item.skill.skill, language);
  if (!item.grade) return '';
  return item.kind === 'check' ? t.practice.checkTitle(gradeName(item.grade, t)) : gradeName(item.grade, t);
}

/** The link on the right of a queue card that isn't first. */
function QuickAction({ item }: { item: PracticeItem }) {
  const { t } = useI18n();
  const cls = 'inline-flex items-center gap-1 font-semibold whitespace-nowrap text-ink hover:text-strong';
  if (item.kind === 'skill') {
    return (
      <ExternalLink href={VALKOLAKKI_URL} className={cls}>
        {t.practice.pickTaskShort}
      </ExternalLink>
    );
  }
  return item.grade ? (
    <a href={routeHash({ page: 'grade', id: item.grade.id })} className={cls}>
      {t.practice.openGrade}
    </a>
  ) : null;
}

/** The first card's actions: one button (`main`: the page's coloured one, unless today's sheet has it), one link. */
function TopActions({ item, main }: { item: PracticeItem; main: string }) {
  const { t } = useI18n();
  const gradeHref = item.grade ? routeHash({ page: 'grade', id: item.grade.id }) : undefined;
  if (item.kind === 'skill') {
    return (
      <>
        <ExternalLink href={VALKOLAKKI_URL} className={main}>
          {t.practice.pickTask}
        </ExternalLink>
        <a href={routeHash({ page: 'skills' })} className={LINK}>
          {t.practice.openSkills}
        </a>
      </>
    );
  }
  if (item.kind === 'check') {
    return (
      <>
        {gradeHref && (
          <a href={gradeHref} className={main}>
            {t.practice.openGrade}
          </a>
        )}
        {item.url && (
          <ExternalLink href={item.url} className={`${LINK} inline-flex items-center gap-1`}>
            {t.practice.openExam}
          </ExternalLink>
        )}
      </>
    );
  }
  return (
    <>
      {item.url ? (
        <ExternalLink href={item.url} className={main}>
          {t.practice.openExam}
        </ExternalLink>
      ) : (
        gradeHref && (
          <a href={gradeHref} className={main}>
            {t.practice.openGrade}
          </a>
        )
      )}
      {item.url && gradeHref && (
        <a href={gradeHref} className={LINK}>
          {t.practice.previousGrade}
        </a>
      )}
    </>
  );
}

interface QueueCardProps {
  item: PracticeItem;
  position: number;
  top: boolean;
  main: string;
}

function QueueCard({ item, position, top, main }: QueueCardProps) {
  const { t, language } = useI18n();
  const layout = useMemo(() => (item.grade ? gradePointBlocks(item.grade) : null), [item.grade]);
  return (
    <div
      className={`queue-card grid grid-cols-[36px_minmax(0,1fr)] gap-x-4 rounded-[14px] border ${
        top ? 'border-tint bg-tint px-7 py-[26px]' : 'border-line bg-raised px-7 py-5'
      }`}
    >
      <span className={`queue-badge ${BADGE} ${top ? BADGE_FILLED : BADGE_OUTLINE}`}>{position}</span>
      <div className="flex min-w-0 flex-col gap-1">
        <div className="flex items-baseline justify-between gap-4">
          <h2
            className={`queue-title m-0 leading-[1.3] ${top ? 'text-[28px] font-bold' : 'text-[21px] font-semibold'}`}
          >
            {itemTitle(item, t, language)}
          </h2>
          {!top && <QuickAction item={item} />}
        </div>
        <div className="text-ink-2">{itemMeta(item, t, language)}</div>
        <div className={`fold ${top ? '' : 'fold-shut'}`}>
          <div className="fold-inner">
            <div className="flex flex-col gap-[18px] pt-3.5">
              {layout && <PointBlocks layout={layout} />}
              <div className="flex flex-wrap items-center gap-5">
                <TopActions item={item} main={main} />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function Queue({ items, main }: { items: PracticeItem[]; main: string }) {
  const { t } = useI18n();
  const shown = useMemo(() => items.slice(0, QUEUE_SIZE), [items]);
  const rows = useAnimatedList<PracticeItem>(shown, (item) => item.id);
  return (
    <>
      <ol aria-label={t.practice.queueLabel} className="m-0 list-none p-0">
        {rows.map((row) => (
          <li
            key={row.key}
            className={`fold ${row.state === 'shown' ? '' : 'fold-shut'} ${row.state === 'leave' ? 'fold-leave' : ''}`}
            aria-hidden={row.state === 'leave' ? true : undefined}
          >
            <div className="fold-inner">
              <div className="pb-3.5">
                <QueueCard item={row.item} position={row.index + 1} top={row.index === 0} main={main} />
              </div>
            </div>
          </li>
        ))}
      </ol>
      {items.length > QUEUE_SIZE && (
        <p className="m-0 text-[15px] text-muted">{t.practice.more(items.length - QUEUE_SIZE)}</p>
      )}
    </>
  );
}

/** T18: how many tasks still rest before it is worth doing them again, and when the next one is due. */
function Waiting({ schedule, today }: { schedule: PracticeSchedule; today: number }) {
  const { t } = useI18n();
  if (schedule.nextDueAt === undefined) return null;
  const tomorrow = schedule.nextDueAt === dayStart(today, 1);
  const when = tomorrow ? t.practice.tomorrow : shortDate(new Date(schedule.nextDueAt).toISOString(), t);
  return <p className="m-0 mt-3 text-[15px] text-muted">{t.practice.waiting(schedule.waiting.length, when)}</p>;
}

function SideRow({ href, label, value }: { href: string; label: string; value?: string }) {
  return (
    <a
      href={href}
      className="flex justify-between gap-3 border-b border-line pb-2 text-ink no-underline hover:text-strong"
    >
      <span className="min-w-0 truncate">{label}</span>
      {value && <span className="whitespace-nowrap font-semibold">{value}</span>}
    </a>
  );
}

function Mastered({ grades }: { grades: RevisionGradingResult[] }) {
  const { t } = useI18n();
  const mastered = useMemo(() => masteredTasks(grades).slice(0, SIDE_SIZE), [grades]);
  if (mastered.length === 0) return null;
  return (
    <section className="flex flex-col gap-2.5">
      <h2 className={SECTION_TITLE}>{t.practice.mastered}</h2>
      {mastered.map((grade) => (
        <Fragment key={grade.id}>
          <SideRow href={routeHash({ page: 'grade', id: grade.id })} label={gradeName(grade, t)} value={score(grade)} />
        </Fragment>
      ))}
    </section>
  );
}

function BySubject({ grades }: { grades: RevisionGradingResult[] }) {
  const { t } = useI18n();
  const subjects = useMemo(
    () =>
      subjectProgress(grades)
        .filter((s) => s.points.length > 0)
        .map((s) => ({ subject: s.subject, percent: Math.round(s.points[s.points.length - 1].rollingAverage) })),
    [grades]
  );
  if (subjects.length === 0) return null;
  return (
    <section className="flex flex-col gap-2.5">
      <h2 className={SECTION_TITLE}>{t.practice.bySubject}</h2>
      {subjects.map(({ subject, percent }) => (
        <div key={subject} className="flex flex-col gap-1">
          <div className="flex justify-between">
            <span>{t.subjects[subject]}</span>
            <span className="font-semibold">{percent} %</span>
          </div>
          <div className="h-1.5 rounded-full bg-line">
            <div className="bar-fill h-1.5 rounded-full bg-ink" style={{ width: `${percent}%` }} />
          </div>
        </div>
      ))}
      <p className="m-0 text-[14px] text-muted">{t.practice.bySubjectNote(PROGRESS_ROLLING_WINDOW)}</p>
    </section>
  );
}

function Recent({ grades }: { grades: RevisionGradingResult[] }) {
  const { t } = useI18n();
  const recent = useMemo(() => newestGrades(grades).slice(0, SIDE_SIZE), [grades]);
  const rows = useAnimatedList<RevisionGradingResult>(recent, (g) => g.id);
  // Rows that arrive while the page is open flash once.
  const atMount = useRef(new Set(recent.map((g) => g.id)));
  const today = new Date().toDateString();
  return (
    <section className="flex flex-col">
      <h2 className={`${SECTION_TITLE} mb-1.5`}>{t.practice.recent}</h2>
      {rows.map((row) => {
        const date = new Date(row.item.createdAt);
        const when = date.toDateString() === today ? t.practice.today : shortDate(row.item.createdAt, t);
        return (
          <div
            key={row.key}
            className={`fold ${row.state === 'shown' ? '' : 'fold-shut'}`}
            aria-hidden={row.state === 'leave' ? true : undefined}
          >
            <div className="fold-inner">
              <div className={`rounded-md py-[5px] ${atMount.current.has(row.key) ? '' : 'flash'}`}>
                <a href={routeHash({ page: 'grade', id: row.item.id })} className={LINK_PLAIN}>
                  {gradeName(row.item, t)}, {when}
                </a>
              </div>
            </div>
          </div>
        );
      })}
    </section>
  );
}

/** The home page: what to practise next, most needed first, with a short summary on the side. */
export function PracticeView({ grades, index }: { grades: RevisionGradingResult[]; index: TaskIndexEntry[] }) {
  const { t } = useI18n();
  const { level } = useMotion();
  const fresh = useFreshGrade(grades);

  // While a new grade lands, the queue and the side column wait, then move.
  const pause = useMemo(() => {
    if (!fresh || level === 'off') return 0;
    const layout = gradePointBlocks(fresh);
    const mode = landingMode('signature', level);
    return STRIP_OPEN_MS + (layout ? landingSchedule(layout, mode).end : 0) + QUEUE_PAUSE_MS;
  }, [fresh, level]);
  const settled = useDelayedValue(grades, pause);
  const today = useToday();
  const sheet = useMemo(() => todaysSheet(settled, index, new Date(today)), [settled, index, today]);
  useEffect(() => rememberSheet(sheet, new Date(today)), [sheet, today]);
  const schedule = useMemo(() => practiceSchedule(settled, new Date(today)), [settled, today]);
  // A task on today's sheet isn't listed twice.
  const queue = useMemo(() => {
    const onSheet = new Set(sheet.map((i) => i.key));
    return schedule.due.filter((i) => i.kind !== 'retry' || !i.grade || !onSheet.has(valkolakkiTaskKey(i.grade) ?? ''));
  }, [schedule, sheet]);
  const sheetOpen = sheet.some((i) => !i.done);

  if (grades.length === 0) {
    return (
      <div className="flex flex-col gap-7">
        <h1 className={PAGE_TITLE}>{t.practice.heading}</h1>
        <EmptyState />
      </div>
    );
  }

  return (
    <div className="flex flex-wrap gap-16">
      <div className="flex min-w-0 flex-[999_1_560px] flex-col">
        <div className="mb-7 flex flex-col gap-2">
          <h1 className={PAGE_TITLE}>{t.practice.heading}</h1>
          <p className={PAGE_LEAD}>{t.practice.count(settled.length)}</p>
        </div>

        {fresh && (
          <Fragment key={fresh.id}>
            <FoldIn>
              <JustGraded grade={fresh} />
            </FoldIn>
          </Fragment>
        )}

        {(sheet.length > 0 || queue.length > 0) && <TodayCard items={sheet} />}

        {queue.length > 0 ? (
          <>
            <h2 className={`${SECTION_TITLE} mb-3.5`}>{t.practice.queueLabel}</h2>
            <Queue items={queue} main={sheetOpen ? BUTTON : CTA} />
          </>
        ) : sheetOpen ? null : (
          <section className={`${CARD} flex flex-col items-start gap-4 px-7 py-6`}>
            <p className="m-0 text-[21px] font-semibold">
              {schedule.waiting.length > 0 ? t.practice.allResting : t.practice.empty(PRACTICE_RULE.retryBelow)}
            </p>
            <ExternalLink href={VALKOLAKKI_URL} className={CTA}>
              {t.practice.newTask}
            </ExternalLink>
          </section>
        )}
        <Waiting schedule={schedule} today={today} />
      </div>

      <aside className="flex min-w-0 flex-[1_1_260px] flex-col gap-8 pt-3">
        <Mastered grades={settled} />
        <BySubject grades={settled} />
        <Recent grades={settled} />
      </aside>
    </div>
  );
}
