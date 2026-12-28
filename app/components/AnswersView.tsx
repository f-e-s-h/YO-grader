import { Fragment, useMemo } from 'react';
import { AlertTriangle, ArrowUpRight, Search, Trash2, X } from 'lucide-react';
import { RevisionGradingResult, Subject } from '@contract/types';
import { ExamGroup, formatPoints, groupByExam } from '@domain/grades';
import { gradePointBlocks } from '@domain/pointBlocks';
import { SUBJECTS } from '@domain/skills';
import { useI18n } from '../i18n/I18nProvider';
import type { Messages } from '../i18n/fi';
import {
  AnswersFilter,
  EMPTY_FILTER,
  filterGrades,
  gradeDisplayTitle,
  gradeSubject,
  isFilterActive,
  isUnsure,
} from '../lib/grades';
import { effectiveScore, isCorrected } from '@domain/correction';
import { examPeriod, gradeName, subjectName } from '../lib/names';
import { routeHash } from '../router';
import { InlineText } from './InlineText';
import { BackupControls } from './BackupControls';
import { EmptyState } from './EmptyState';
import { PointBlocks } from './PointBlocks';
import { CARD, INPUT, LINK, PAGE_LEAD, PAGE_TITLE, TAG } from './ui';

interface AnswersViewProps {
  grades: RevisionGradingResult[];
  filter: AnswersFilter;
  onFilterChange: (filter: AnswersFilter) => void;
  onDelete: (grade: RevisionGradingResult) => void;
  /** Reloads the grades (after an import). */
  onReload: () => void;
}

/** groupByExam's key for grades without an exam (not exported by @domain/grades). */
const OTHER_GROUP_KEY = '__other__';

const chipClass = (active: boolean) =>
  `inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-[15px] cursor-pointer ${
    active ? 'border-ink bg-ink text-ground font-semibold' : 'border-line bg-raised text-ink hover:bg-tint'
  }`;

/** "Fysiikka, syksy 2025" when the exam key says the period; else the exam's own title. */
function groupTitle(group: ExamGroup, t: Messages): string {
  if (group.key === OTHER_GROUP_KEY) return t.grade.otherGrades;
  const first = group.grades[0];
  const period = examPeriod(first?.examKey, t);
  return first && period ? `${subjectName(first, t)}, ${period}` : group.title;
}

function FilterBar({
  grades,
  filter,
  onChange,
}: {
  grades: RevisionGradingResult[];
  filter: AnswersFilter;
  onChange: (filter: AnswersFilter) => void;
}) {
  const { t } = useI18n();
  const counts = useMemo(() => {
    const bySubject: Record<Subject | 'all', number> = { all: grades.length, math: 0, physics: 0, chemistry: 0 };
    for (const grade of grades) bySubject[gradeSubject(grade)]++;
    return bySubject;
  }, [grades]);
  const lowCount = grades.filter(isUnsure).length;

  return (
    <div role="search" aria-label={t.filters.label} className="flex flex-col gap-4">
      <div className="relative max-w-xl">
        <Search
          className="pointer-events-none absolute left-3.5 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-muted"
          aria-hidden="true"
        />
        <input
          type="search"
          value={filter.query}
          onChange={(e) => onChange({ ...filter, query: e.target.value })}
          placeholder={t.filters.searchPlaceholder}
          aria-label={t.filters.searchLabel}
          className={`${INPUT} w-full pl-10 pr-10 [&::-webkit-search-cancel-button]:hidden`}
        />
        {filter.query && (
          <button
            type="button"
            onClick={() => onChange({ ...filter, query: '' })}
            aria-label={t.filters.clearSearch}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 cursor-pointer rounded p-1 text-muted hover:text-ink"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {(['all', ...SUBJECTS] as const).map((subject) => (
          <button
            key={subject}
            type="button"
            aria-pressed={filter.subject === subject}
            onClick={() => onChange({ ...filter, subject })}
            className={chipClass(filter.subject === subject)}
          >
            {subject === 'all' ? t.filters.allSubjects : t.subjects[subject]}
            <span className="opacity-75">{counts[subject]}</span>
          </button>
        ))}
        <span className="mx-2 h-6 w-px bg-line" aria-hidden="true" />
        <button
          type="button"
          aria-pressed={filter.lowConfidenceOnly}
          onClick={() => onChange({ ...filter, lowConfidenceOnly: !filter.lowConfidenceOnly })}
          className={chipClass(filter.lowConfidenceOnly)}
        >
          <AlertTriangle className="h-4 w-4" aria-hidden="true" />
          {t.filters.lowOnly}
          <span className="opacity-75">{lowCount}</span>
        </button>
      </div>
    </div>
  );
}

function GradeRow({ grade, onDelete }: { grade: RevisionGradingResult; onDelete: () => void }) {
  const { t } = useI18n();
  const name = gradeName(grade, t);
  const numbered = gradeDisplayTitle(grade, t);
  const layout = useMemo(() => gradePointBlocks(grade), [grade]);
  const date = new Date(grade.createdAt).toLocaleDateString(t.locale);
  return (
    <li className="flex items-center gap-2 border-t border-line first:border-t-0">
      <a
        href={routeHash({ page: 'grade', id: grade.id })}
        className="flex min-w-0 flex-1 items-center justify-between gap-6 rounded-[10px] px-4 py-3.5 text-ink no-underline hover:bg-tint"
      >
        <span className="flex min-w-0 flex-col">
          <span className="truncate text-[19px] font-semibold">{name}</span>
          <span className="flex items-center gap-2 text-[15px] text-muted">
            {name !== numbered ? `${numbered}, ${date}` : date}
            {isCorrected(grade) && <span className={TAG}>{t.grade.corrected}</span>}
            {isUnsure(grade) && (
              <span className="inline-flex items-center gap-1 font-semibold text-ink">
                <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                {t.answers.lowConfidence}
              </span>
            )}
          </span>
        </span>
        <span className="flex shrink-0 items-center gap-4">
          {layout && <PointBlocks layout={layout} size="sm" />}
          <span className="min-w-[88px] whitespace-nowrap text-right font-semibold">
            {formatPoints(effectiveScore(grade))} / {formatPoints(grade.maxScore)} p
          </span>
        </span>
      </a>
      <button
        type="button"
        onClick={onDelete}
        title={t.answers.deleteTitle}
        aria-label={t.answers.deleteLabel(gradeDisplayTitle(grade, t))}
        className="cursor-pointer rounded-lg p-2 text-muted hover:bg-tint hover:text-ink"
      >
        <Trash2 className="h-[18px] w-[18px]" aria-hidden="true" />
      </button>
    </li>
  );
}

export function AnswersView({ grades, filter, onFilterChange, onDelete, onReload }: AnswersViewProps) {
  const { t } = useI18n();
  const titleOf = (grade: RevisionGradingResult) => gradeDisplayTitle(grade, t);
  const filtered = filterGrades(grades, filter, titleOf);
  const groups = groupByExam(filtered);
  const filterActive = isFilterActive(filter);

  return (
    <div className="flex flex-col gap-8">
      <div className="flex items-start justify-between gap-8">
        <div className="flex max-w-3xl flex-col gap-2">
          <h1 className={PAGE_TITLE}>{t.answers.heading}</h1>
          <p className={PAGE_LEAD}>
            <InlineText text={t.answers.intro} />
          </p>
        </div>
        <BackupControls canExport={grades.length > 0} onImported={onReload} />
      </div>

      {grades.length === 0 ? (
        <EmptyState />
      ) : (
        <>
          <FilterBar grades={grades} filter={filter} onChange={onFilterChange} />

          {filterActive && (
            <div className="flex flex-wrap items-center gap-4 text-[15px] text-ink-2" aria-live="polite">
              <span>{t.filters.showing(filtered.length, grades.length)}</span>
              <button type="button" onClick={() => onFilterChange(EMPTY_FILTER)} className={LINK}>
                {t.filters.clear}
              </button>
            </div>
          )}

          {filtered.length === 0 && <div className={`${CARD} px-7 py-6 text-ink-2`}>{t.filters.noMatches}</div>}
        </>
      )}

      {groups.map((group) => (
        <section key={group.key} className="flex flex-col gap-2">
          <header className="flex flex-wrap items-end justify-between gap-4 border-b border-ink pb-3">
            <div className="flex min-w-0 flex-col gap-0.5">
              <h2 className="m-0 truncate text-[24px] font-bold">{groupTitle(group, t)}</h2>
              <p className="m-0 text-[15px] text-muted">
                {t.answers.tasksGraded(group.grades.length)}, {formatPoints(group.totalScore)} /{' '}
                {formatPoints(group.maxScore)} p
              </p>
            </div>
            {group.url && (
              <a
                href={group.url}
                target="_blank"
                rel="noopener noreferrer"
                className={`${LINK} inline-flex items-center gap-1`}
              >
                {t.answers.openOnValkolakki}
                <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                <span className="sr-only">{t.practice.external}</span>
              </a>
            )}
          </header>

          <ul className="m-0 list-none p-0">
            {group.grades.map((grade) => (
              <Fragment key={grade.id}>
                <GradeRow grade={grade} onDelete={() => onDelete(grade)} />
              </Fragment>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
