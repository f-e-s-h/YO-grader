import { useMemo, useState, Fragment } from 'react';
import { RevisionGradingResult, SkillStat, Subject } from '@contract/types';
import { computeSkillStatistics, SKILL_THRESHOLDS, skillFreshness } from '@domain/skillStats';
import { skillLabel, SUBJECTS } from '@domain/skills';
import { formatPoints } from '@domain/grades';
import { LatexText } from './LatexText';
import { InlineText } from './InlineText';
import { useI18n } from '../i18n/I18nProvider';
import { gradesInSubject } from '../lib/grades';
import { isMastered, needsWork, SkillStatus, skillStatus } from '../lib/skillStatus';
import { computeSkillTrends, progressSeries, PROGRESS_ROLLING_WINDOW, SkillTrendDetail } from '@domain/progress';
import { evidenceTitle } from '../lib/names';
import { routeHash } from '../router';
import { trendDelta } from '../lib/trend';
import { ProgressChart } from './ProgressChart';
import { ExamProjection } from './ExamProjection';
import { LostPointsCard } from './LostPointsCard';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  Clock,
  Info,
  MoveRight,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { chipClass, LINK, PAGE_LEAD, PAGE_TITLE, SECTION_TITLE } from './ui';

/** A skill's status as words with an icon (never by colour): mastered ✓, weak ⚠, the rest as plain text. */
function StatusLabel({ status, label }: { status: Exclude<SkillStatus, 'no_data'>; label: string }) {
  const Icon = status === 'mastered' ? CheckCircle2 : status === 'weak' ? AlertTriangle : null;
  return (
    <span
      className={`inline-flex items-center gap-1 whitespace-nowrap text-[14px] ${
        status === 'weak' || status === 'mastered' ? 'font-semibold text-ink' : 'text-muted'
      }`}
    >
      {Icon && <Icon className="h-3.5 w-3.5" aria-hidden="true" />}
      {label}
    </span>
  );
}

/** A percentage as a number and a thin bar. */
function PercentBar({ percent }: { percent: number }) {
  return (
    <span className="flex items-center gap-3">
      <span className="w-12 text-right font-semibold">{percent} %</span>
      <span className="h-1.5 w-20 overflow-hidden rounded-full bg-line" aria-hidden="true">
        <span className="block h-1.5 rounded-full bg-ink" style={{ width: `${percent}%` }} />
      </span>
    </span>
  );
}

interface SkillsViewProps {
  revisions: RevisionGradingResult[];
}

const rowKeyOf = (row: Pick<SkillStat, 'subject' | 'skill'>) => `${row.subject}-${row.skill}`;

/** T7: an arrow for the way a skill is going; nothing while there are too few grades to tell. */
function TrendArrow({ trend }: { trend?: SkillTrendDetail }) {
  const { t } = useI18n();
  if (!trend || trend.direction === 'insufficient_data') return null;
  const delta = trendDelta(trend) ?? 0;
  const label =
    trend.direction === 'up'
      ? t.skills.trend.up(delta)
      : trend.direction === 'down'
        ? t.skills.trend.down(delta)
        : t.skills.trend.flat;
  const Icon = trend.direction === 'up' ? TrendingUp : trend.direction === 'down' ? TrendingDown : MoveRight;
  const tone = trend.direction === 'flat' ? 'text-muted' : 'text-ink';
  return (
    <span title={label} className={`inline-flex items-center gap-0.5 text-[14px] font-semibold ${tone}`}>
      <Icon className="h-4 w-4" aria-hidden="true" />
      <span className="sr-only">{label}</span>
      {trend.direction !== 'flat' && (
        <span aria-hidden="true">
          {delta > 0 ? '+' : '−'}
          {Math.abs(delta)}
        </span>
      )}
    </span>
  );
}

export function SkillsView({ revisions }: SkillsViewProps) {
  const { t, language } = useI18n();
  const [subjectFilter, setSubjectFilter] = useState<Subject | 'all'>('all');
  const [filterFocus, setFilterFocus] = useState<'all' | 'needs_work'>('all');
  const [showWithoutData, setShowWithoutData] = useState(false);
  const [expandedSkill, setExpandedSkill] = useState<string | null>(null);

  // U7: the count of graded answers follows the subject filter, like everything else on the page.
  const gradedCount = useMemo(() => gradesInSubject(revisions, subjectFilter).length, [revisions, subjectFilter]);
  const stats = useMemo(() => computeSkillStatistics(revisions, subjectFilter), [revisions, subjectFilter]);
  const trends = useMemo(() => {
    const byKey = new Map<string, SkillTrendDetail>();
    for (const trend of computeSkillTrends(revisions, subjectFilter)) byKey.set(rowKeyOf(trend), trend);
    return byKey;
  }, [revisions, subjectFilter]);
  const progress = useMemo(
    () =>
      (subjectFilter === 'all' ? SUBJECTS : [subjectFilter])
        .map((subject) => ({ subject, points: progressSeries(revisions, subject) }))
        // With every subject shown, only those that have grades; a chosen subject is always shown.
        .filter((series) => subjectFilter !== 'all' || series.points.length > 0),
    [revisions, subjectFilter]
  );

  // Every count and filter goes through skillStatus (row.statusType), so they can't disagree with the row badges.
  const masteredCount = stats.filter(isMastered).length;
  const needsWorkCount = stats.filter(needsWork).length;
  const focused = filterFocus === 'needs_work' ? stats.filter(needsWork) : stats;
  const withData = focused.filter((row) => row.observations > 0);
  const withoutData = focused.filter((row) => row.observations === 0);
  const displayedStats = showWithoutData ? [...withData, ...withoutData] : withData;

  const subjectFilters: { id: Subject | 'all'; label: string }[] = [
    { id: 'all', label: t.skills.allSubjects },
    ...SUBJECTS.map((id) => ({ id, label: t.subjects[id] })),
  ];

  const toggleExpand = (key: string) => setExpandedSkill((prev) => (prev === key ? null : key));

  const performance = (row: SkillStat) => {
    if (row.observations === 0) return <span className="text-muted">–</span>;
    return (
      <div className="flex items-center gap-3">
        <PercentBar percent={row.averagePerformance} />
        <TrendArrow trend={trends.get(rowKeyOf(row))} />
      </div>
    );
  };

  const evidence = (row: SkillStat) => {
    const status = skillStatus(row);
    if (status === 'no_data') return <span className="text-muted">{t.skills.tasks(0)}</span>;
    const freshness = skillFreshness(row, new Date());
    return (
      <div className="flex flex-col items-start gap-0.5">
        <span>{t.skills.tasks(row.observations)}</span>
        <StatusLabel status={status} label={t.skills.status[status]} />
        {freshness?.stale && (
          <span className="inline-flex items-center gap-1 text-[14px] text-ink-2">
            <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            {t.skills.stale(freshness.days)}
          </span>
        )}
      </div>
    );
  };

  const kpis = [
    { value: gradedCount, label: t.skills.kpiGraded, caption: t.skills.kpiGradedCaption },
    {
      value: masteredCount,
      label: t.skills.kpiMastered,
      caption: t.skills.kpiMasteredCaption(SKILL_THRESHOLDS.masteredFrom, SKILL_THRESHOLDS.minEvidence),
    },
    {
      value: needsWorkCount,
      label: t.skills.kpiNeedsWork,
      caption: t.skills.kpiNeedsWorkCaption(SKILL_THRESHOLDS.weakBelow, SKILL_THRESHOLDS.minEvidence),
    },
  ];

  return (
    <div className="flex flex-col gap-10">
      <div className="flex items-end justify-between gap-8">
        <div className="flex flex-col gap-2">
          <h1 className={PAGE_TITLE}>{t.skills.heading}</h1>
          <p className={PAGE_LEAD}>
            <InlineText text={t.skills.computedFrom(gradedCount)} />
          </p>
        </div>
        <div role="group" aria-label={t.skills.subjectFilterLabel} className="flex flex-wrap items-center gap-2">
          {subjectFilters.map((f) => (
            <button
              key={f.id}
              type="button"
              aria-pressed={subjectFilter === f.id}
              onClick={() => setSubjectFilter(f.id)}
              className={chipClass(subjectFilter === f.id)}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      <dl className="m-0 grid grid-cols-3 border-y border-line">
        {kpis.map((kpi, i) => (
          <div key={kpi.label} className={`flex flex-col gap-1 px-7 py-5 ${i > 0 ? 'border-l border-line' : 'pl-0'}`}>
            <dt className="order-2 font-semibold">{kpi.label}</dt>
            <dd className="order-1 m-0 text-5xl font-bold leading-none">{kpi.value}</dd>
            <dd className="order-3 m-0 text-[15px] text-muted">{kpi.caption}</dd>
          </div>
        ))}
      </dl>

      <ExamProjection grades={revisions} subject={subjectFilter} />

      {/* T7: progress over time, one chart per subject */}
      {revisions.length > 0 && (
        <section aria-labelledby="progress-heading" className="flex flex-col gap-3">
          <div className="flex flex-wrap items-baseline justify-between gap-4">
            <h2 id="progress-heading" className={SECTION_TITLE}>
              {t.skills.progress.heading}
            </h2>
            <p className="m-0 text-[15px] text-muted">{t.skills.progress.intro(PROGRESS_ROLLING_WINDOW)}</p>
          </div>
          <div className={`grid gap-4 ${progress.length > 1 ? 'grid-cols-3' : 'max-w-2xl grid-cols-1'}`}>
            {progress.map((series) => (
              <Fragment key={series.subject}>
                <ProgressChart subject={series.subject} points={series.points} />
              </Fragment>
            ))}
          </div>
        </section>
      )}

      <LostPointsCard grades={revisions} subject={subjectFilter} />

      <section className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="mr-1 text-[15px] text-muted">{t.skills.show}</span>
            <button
              type="button"
              aria-pressed={filterFocus === 'all'}
              onClick={() => setFilterFocus('all')}
              className={chipClass(filterFocus === 'all')}
            >
              {t.skills.allSkills(stats.length)}
            </button>
            <button
              type="button"
              aria-pressed={filterFocus === 'needs_work'}
              onClick={() => setFilterFocus('needs_work')}
              className={chipClass(filterFocus === 'needs_work')}
            >
              {t.skills.needsWork(needsWorkCount)}
            </button>
          </div>
          <span className="text-[15px] text-muted">{t.skills.rowHint}</span>
        </div>

        <p className="m-0 flex max-w-3xl items-start gap-3 text-[15px] text-ink-2">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-muted" aria-hidden="true" />
          <span>
            <InlineText text={t.skills.info} />
          </span>
        </p>

        <table className="w-full border-separate border-spacing-0 text-left">
          <thead>
            <tr className="text-[15px] text-muted">
              <th className="border-b border-ink pb-2.5 pr-4 font-semibold">{t.skills.columns.skill}</th>
              <th className="border-b border-ink pb-2.5 pr-4 font-semibold">{t.skills.columns.subject}</th>
              <th className="border-b border-ink pb-2.5 pr-4 font-semibold">{t.skills.columns.performance}</th>
              <th className="border-b border-ink pb-2.5 pr-4 font-semibold">{t.skills.columns.evidence}</th>
              <th className="border-b border-ink pb-2.5 pr-4 font-semibold">{t.skills.columns.confidence}</th>
              <th className="border-b border-ink pb-2.5 text-right font-semibold">
                <span className="sr-only">{t.skills.columns.details}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {displayedStats.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-8 text-center text-muted">
                  {withoutData.length > 0 ? t.skills.noData : t.skills.noMatches}
                </td>
              </tr>
            ) : (
              displayedStats.map((row) => {
                const rowKey = rowKeyOf(row);
                const isExpanded = expandedSkill === rowKey;
                const label = skillLabel(row.skill, language);
                const detailsId = `skill-details-${rowKey}`;
                const cell = `border-b border-line py-3.5 pr-4 align-middle ${isExpanded ? 'bg-tint' : ''}`;

                return (
                  <Fragment key={rowKey}>
                    <tr
                      onClick={() => toggleExpand(rowKey)}
                      aria-expanded={isExpanded}
                      className="cursor-pointer hover:[&>td]:bg-tint"
                    >
                      <td className={`${cell} pl-3 font-semibold`}>{label}</td>
                      <td className={`${cell} whitespace-nowrap text-ink-2`}>{t.subjects[row.subject]}</td>
                      <td className={cell}>{performance(row)}</td>
                      <td className={cell}>{evidence(row)}</td>
                      <td className={`${cell} text-[15px] text-ink-2`}>{t.skills.confidence[row.confidence]}</td>
                      <td className={`${cell} pr-2 text-right`}>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleExpand(rowKey);
                          }}
                          aria-expanded={isExpanded}
                          aria-controls={isExpanded ? detailsId : undefined}
                          aria-label={t.skills.toggle(label)}
                          className="cursor-pointer rounded-md p-1 text-muted hover:text-ink"
                        >
                          <ChevronDown
                            className={`h-5 w-5 transition-transform ${isExpanded ? 'rotate-180 text-ink' : ''}`}
                            aria-hidden="true"
                          />
                        </button>
                      </td>
                    </tr>

                    {isExpanded && (
                      <tr id={detailsId}>
                        <td colSpan={6} className="border-b border-line bg-tint px-3 pb-5 pt-1">
                          <div className="flex flex-col gap-2">
                            <div className="text-[15px] font-semibold text-ink-2">{t.skills.evidenceHeading}</div>
                            {row.recentEvidences.length > 0 ? (
                              row.recentEvidences.map((ev) => (
                                <div
                                  key={ev.id}
                                  className="flex items-start justify-between gap-6 rounded-[10px] border border-line bg-raised px-4 py-3"
                                >
                                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                                    {ev.revisionId ? (
                                      <a
                                        href={routeHash({ page: 'grade', id: ev.revisionId })}
                                        className={`${LINK} self-start`}
                                      >
                                        {evidenceTitle(ev, row.subject, revisions, t)}
                                      </a>
                                    ) : (
                                      <div className="font-semibold">{ev.sourceTitle}</div>
                                    )}
                                    {ev.notes && (
                                      <LatexText as="div" content={ev.notes} className="text-[15px] text-ink-2" />
                                    )}
                                  </div>
                                  <div className="flex shrink-0 flex-col items-end gap-0.5">
                                    <span className="whitespace-nowrap font-semibold">
                                      {formatPoints(ev.score)} / {formatPoints(ev.maxScore)} p
                                    </span>
                                    <span className="text-[15px] text-muted">{ev.percentage} %</span>
                                  </div>
                                </div>
                              ))
                            ) : (
                              <div className="py-2 italic text-muted">{t.skills.noEvidence}</div>
                            )}
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })
            )}
          </tbody>
        </table>

        {withoutData.length > 0 && (
          <button
            type="button"
            aria-expanded={showWithoutData}
            onClick={() => setShowWithoutData((v) => !v)}
            className={`${LINK} inline-flex items-center gap-1.5 self-start`}
          >
            <ChevronDown
              className={`h-4 w-4 transition-transform ${showWithoutData ? 'rotate-180' : ''}`}
              aria-hidden="true"
            />
            {showWithoutData ? t.skills.hideWithoutData : t.skills.showWithoutData(withoutData.length)}
          </button>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 text-[14px] text-muted">
          <span>{t.skills.footerSort}</span>
          <span>{t.skills.footerConfidence}</span>
        </div>
      </section>
    </div>
  );
}
