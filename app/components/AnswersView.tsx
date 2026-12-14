import { useMemo } from 'react';
import {
  ExternalLink,
  Trash2,
  ChevronRight,
  Puzzle,
  AlertTriangle,
  Search,
  X,
  FilterX,
  Stethoscope,
} from 'lucide-react';
import { RevisionGradingResult, Subject } from '@contract/types';
import { formatPoints, groupByExam } from '@domain/grades';
import { SUBJECTS } from '@domain/skills';
import { scoreToneClass } from '../utils/scoreTone';
import { useI18n } from '../i18n/I18nProvider';
import {
  AnswersFilter,
  EMPTY_FILTER,
  filterGrades,
  gradeDisplayTitle,
  gradeSubject,
  isFilterActive,
} from '../lib/grades';
import { routeHash } from '../router';
import { InlineText } from './InlineText';
import { BackupControls } from './BackupControls';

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

function EmptyState() {
  const { t } = useI18n();
  return (
    <div className="bg-white border border-zinc-200 rounded-xl p-8 shadow-sm max-w-2xl">
      <div className="flex items-center gap-2 text-sm font-semibold text-zinc-900">
        <Puzzle className="w-4 h-4 text-indigo-600" />
        {t.empty.title}
      </div>
      <p className="mt-2 text-sm text-zinc-600">{t.empty.intro}</p>
      <ol className="mt-3 space-y-1.5 text-sm text-zinc-700 list-decimal list-inside">
        {t.empty.steps.map((step, i) => (
          <li key={i}>
            <InlineText text={step} strongClassName="font-semibold" />
          </li>
        ))}
      </ol>
      <p className="mt-3 text-xs text-zinc-500">{t.empty.more}</p>
      <a
        href={routeHash({ page: 'setup' })}
        className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-indigo-700 hover:text-indigo-900"
      >
        <Stethoscope className="w-4 h-4" />
        {t.empty.setupLink}
      </a>
    </div>
  );
}

const chipClass = (active: boolean, tone: 'dark' | 'rose' = 'dark') =>
  `inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-full border transition-colors ${
    active
      ? tone === 'rose'
        ? 'bg-rose-600 text-white border-rose-600'
        : 'bg-zinc-900 text-white border-zinc-900'
      : 'bg-white text-zinc-700 border-zinc-300 hover:bg-zinc-50'
  }`;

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
  const lowCount = grades.filter((g) => g.confidence === 'Low').length;

  return (
    <div role="search" aria-label={t.filters.label} className="flex flex-col gap-3">
      <div className="relative max-w-xl">
        <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="search"
          value={filter.query}
          onChange={(e) => onChange({ ...filter, query: e.target.value })}
          placeholder={t.filters.searchPlaceholder}
          aria-label={t.filters.searchLabel}
          className="w-full pl-9 pr-9 py-2 text-sm bg-white border border-zinc-300 rounded-lg shadow-xs placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/40 focus:border-indigo-500 [&::-webkit-search-cancel-button]:hidden"
        />
        {filter.query && (
          <button
            type="button"
            onClick={() => onChange({ ...filter, query: '' })}
            aria-label={t.filters.clearSearch}
            className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-zinc-400 hover:text-zinc-700 rounded"
          >
            <X className="w-4 h-4" />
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
            <span className="tabular-nums opacity-70">{counts[subject]}</span>
          </button>
        ))}
        <span className="w-px h-5 bg-zinc-300 mx-1" aria-hidden="true" />
        <button
          type="button"
          aria-pressed={filter.lowConfidenceOnly}
          onClick={() => onChange({ ...filter, lowConfidenceOnly: !filter.lowConfidenceOnly })}
          className={chipClass(filter.lowConfidenceOnly, 'rose')}
        >
          <AlertTriangle className="w-3.5 h-3.5" />
          {t.filters.lowOnly}
          <span className="tabular-nums opacity-70">{lowCount}</span>
        </button>
      </div>
    </div>
  );
}

export function AnswersView({ grades, filter, onFilterChange, onDelete, onReload }: AnswersViewProps) {
  const { t } = useI18n();
  const titleOf = (grade: RevisionGradingResult) => gradeDisplayTitle(grade, t);
  const filtered = filterGrades(grades, filter, titleOf);
  const groups = groupByExam(filtered);
  const filterActive = isFilterActive(filter);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-zinc-900 tracking-tight">{t.answers.heading}</h2>
          <p className="text-sm text-zinc-600 mt-1 max-w-3xl">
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
            <div className="flex flex-wrap items-center gap-3 text-xs text-zinc-600" aria-live="polite">
              <span>{t.filters.showing(filtered.length, grades.length)}</span>
              <button
                type="button"
                onClick={() => onFilterChange(EMPTY_FILTER)}
                className="inline-flex items-center gap-1 font-medium text-indigo-700 hover:text-indigo-900"
              >
                <FilterX className="w-3.5 h-3.5" />
                {t.filters.clear}
              </button>
            </div>
          )}

          {filtered.length === 0 && (
            <div className="bg-white border border-zinc-200 rounded-xl p-6 text-sm text-zinc-600 shadow-sm">
              {t.filters.noMatches}
            </div>
          )}
        </>
      )}

      {groups.map((group) => (
        <section key={group.key} className="bg-white border border-zinc-200 rounded-xl shadow-sm overflow-hidden">
          <header className="px-5 py-4 border-b border-zinc-100 flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h3 className="text-base font-semibold text-zinc-900 truncate">
                  {group.key === OTHER_GROUP_KEY ? t.grade.otherGrades : group.title}
                </h3>
                {group.subject && (
                  <span className="text-[11px] px-2 py-0.5 rounded bg-zinc-100 text-zinc-700 font-medium uppercase">
                    {t.subjects[group.subject]}
                  </span>
                )}
              </div>
              <p className="text-xs text-zinc-500 mt-0.5">
                {t.answers.tasksGraded(group.grades.length)} ·{' '}
                <span className="font-semibold text-zinc-700">
                  {formatPoints(group.totalScore)} / {formatPoints(group.maxScore)} p
                </span>
              </p>
            </div>
            {group.url && (
              <a
                href={group.url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-xs font-medium text-indigo-700 hover:text-indigo-900"
              >
                {t.answers.openOnValkolakki}
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
          </header>

          <ul className="divide-y divide-zinc-100">
            {group.grades.map((grade) => {
              const title = titleOf(grade);
              const taskTitle = grade.tasks.length === 1 ? grade.tasks[0].taskTitle : undefined;
              return (
                <li key={grade.id} className="flex items-center gap-1 pr-2 hover:bg-zinc-50">
                  <a
                    href={routeHash({ page: 'grade', id: grade.id })}
                    className="flex-1 min-w-0 flex items-center justify-between gap-4 px-5 py-3 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-indigo-500"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-zinc-900 truncate">
                        {title}
                        {taskTitle && <span className="font-normal text-zinc-500"> · {taskTitle}</span>}
                      </div>
                      <div className="text-xs text-zinc-500 mt-0.5 flex items-center gap-1.5">
                        {new Date(grade.createdAt).toLocaleDateString(t.locale)}
                        {grade.confidence === 'Low' && (
                          <span className="inline-flex items-center gap-0.5 text-rose-700">
                            <AlertTriangle className="w-3 h-3" /> {t.answers.lowConfidence}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        className={`text-xs font-bold px-2.5 py-1 rounded-md ${scoreToneClass(grade.totalScore, grade.maxScore)}`}
                      >
                        {formatPoints(grade.totalScore)} / {formatPoints(grade.maxScore)} p
                      </span>
                      <ChevronRight className="w-4 h-4 text-zinc-400" />
                    </div>
                  </a>
                  <button
                    type="button"
                    onClick={() => onDelete(grade)}
                    title={t.answers.deleteTitle}
                    aria-label={t.answers.deleteLabel(title)}
                    className="p-2 text-zinc-400 hover:text-rose-600 hover:bg-rose-50 rounded-md focus-visible:outline-2 focus-visible:outline-rose-500"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
