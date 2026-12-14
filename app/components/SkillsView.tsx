import { useMemo, useState, Fragment } from 'react';
import { ConfidenceLevel, RevisionGradingResult, SkillStat, SkillTrend, Subject } from '@contract/types';
import { computeSkillStatistics, SKILL_THRESHOLDS } from '@domain/skillStats';
import { SKILL_LABELS, SUBJECTS } from '@domain/skills';
import { formatPoints } from '@domain/grades';
import { LatexText } from './LatexText';
import { InlineText } from './InlineText';
import { useI18n } from '../i18n/I18nProvider';
import { isMastered, needsWork, SkillStatus, skillStatus } from '../lib/skillStatus';
// TODO(after Round 2): import progressSeries and computeSkillTrends from @domain (T7).
import { computeSkillTrends, progressSeries, PROGRESS_WINDOW } from '../lib/pending-domain';
import { ProgressChart } from './ProgressChart';
import {
  Info,
  HelpCircle,
  ChevronDown,
  CheckCircle2,
  Flame,
  ListChecks,
  TrendingUp,
  TrendingDown,
  MoveRight,
} from 'lucide-react';

interface SkillsViewProps {
  revisions: RevisionGradingResult[];
}

/** Colours for a percentage: green from 70 %, amber from 50 %, red below. */
function percentTone(percent: number): { badge: string; bar: string } {
  if (percent >= 70) return { badge: 'bg-emerald-50 text-emerald-700 border-emerald-200', bar: 'bg-emerald-500' };
  if (percent >= 50) return { badge: 'bg-amber-50 text-amber-700 border-amber-200', bar: 'bg-amber-500' };
  return { badge: 'bg-rose-50 text-rose-700 border-rose-200', bar: 'bg-rose-500' };
}

const STATUS_CLASS: Record<Exclude<SkillStatus, 'no_data'>, string> = {
  insufficient: 'bg-amber-50 text-amber-800 border-amber-200',
  weak: 'bg-rose-50 text-rose-800 border-rose-200',
  fair: 'bg-zinc-50 text-zinc-700 border-zinc-200',
  mastered: 'bg-emerald-50 text-emerald-800 border-emerald-200',
};

const CONFIDENCE_CLASS: Record<ConfidenceLevel, string> = {
  High: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  Medium: 'bg-blue-100 text-blue-800 border-blue-200',
  Low: 'bg-zinc-100 text-zinc-600 border-zinc-200',
};

const rowKeyOf = (row: Pick<SkillStat, 'subject' | 'skill'>) => `${row.subject}-${row.skill}`;

/** T7: an arrow for the way a skill is going; nothing while there are too few grades to tell. */
function TrendArrow({ trend }: { trend?: SkillTrend }) {
  const { t } = useI18n();
  if (!trend || trend.direction === 'insufficient_data') return null;
  const label =
    trend.direction === 'up'
      ? t.skills.trend.up(trend.change)
      : trend.direction === 'down'
        ? t.skills.trend.down(trend.change)
        : t.skills.trend.flat;
  const Icon = trend.direction === 'up' ? TrendingUp : trend.direction === 'down' ? TrendingDown : MoveRight;
  const tone =
    trend.direction === 'up' ? 'text-emerald-600' : trend.direction === 'down' ? 'text-rose-600' : 'text-zinc-400';
  return (
    <span title={label} className={`inline-flex items-center gap-0.5 text-[11px] font-semibold tabular-nums ${tone}`}>
      <Icon className="w-4 h-4" aria-hidden="true" />
      <span className="sr-only">{label}</span>
      {trend.direction !== 'flat' && (
        <span aria-hidden="true">
          {trend.change > 0 ? '+' : '−'}
          {Math.abs(trend.change)}
        </span>
      )}
    </span>
  );
}

export function SkillsView({ revisions }: SkillsViewProps) {
  const { t } = useI18n();
  const [subjectFilter, setSubjectFilter] = useState<Subject | 'all'>('all');
  const [filterFocus, setFilterFocus] = useState<'all' | 'needs_work'>('all');
  const [showWithoutData, setShowWithoutData] = useState(false);
  const [expandedSkill, setExpandedSkill] = useState<string | null>(null);

  const stats = useMemo(() => computeSkillStatistics(revisions, subjectFilter), [revisions, subjectFilter]);
  const trends = useMemo(() => {
    const byKey = new Map<string, SkillTrend>();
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

  const performanceBadge = (row: SkillStat) => {
    if (row.observations === 0) return <span className="text-zinc-400 text-xs">—</span>;
    const perf = row.averagePerformance;
    const tone = percentTone(perf);
    return (
      <div className="flex items-center gap-2">
        <span className={`px-2.5 py-0.5 rounded font-mono font-bold text-xs border ${tone.badge}`}>{perf}%</span>
        <div className="w-16 bg-zinc-100 rounded-full h-1.5 hidden sm:block overflow-hidden" aria-hidden="true">
          <div className={`h-1.5 rounded-full ${tone.bar}`} style={{ width: `${perf}%` }} />
        </div>
        <TrendArrow trend={trends.get(rowKeyOf(row))} />
      </div>
    );
  };

  const evidenceDescription = (row: SkillStat) => {
    const status = skillStatus(row);
    if (status === 'no_data') return <span className="text-xs text-zinc-400">{t.skills.tasks(0)}</span>;
    return (
      <div className="flex flex-col items-start gap-1">
        <span className="font-semibold text-zinc-800 text-xs">{t.skills.tasks(row.observations)}</span>
        <span
          className={`text-[10px] px-1.5 py-0.5 rounded border font-medium whitespace-nowrap ${STATUS_CLASS[status]}`}
        >
          {t.skills.status[status]}
        </span>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-zinc-900 tracking-tight">{t.skills.heading}</h2>
          <p className="text-sm text-zinc-600 mt-1">
            <InlineText text={t.skills.computedFrom(revisions.length)} />
          </p>
        </div>

        <div
          role="group"
          aria-label={t.skills.subjectFilterLabel}
          className="flex flex-wrap items-center bg-zinc-100 p-1 rounded-lg self-start"
        >
          {subjectFilters.map((f) => (
            <button
              key={f.id}
              type="button"
              aria-pressed={subjectFilter === f.id}
              onClick={() => setSubjectFilter(f.id)}
              className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors ${
                subjectFilter === f.id ? 'bg-white text-zinc-900 shadow-xs' : 'text-zinc-600 hover:text-zinc-900'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="bg-white border border-zinc-200 rounded-xl p-3.5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-indigo-600 uppercase tracking-wider">{t.skills.kpiGraded}</span>
            <ListChecks className="w-4 h-4 text-indigo-500" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-indigo-900">{revisions.length}</span>
            <span className="text-xs text-indigo-600">{t.skills.kpiGradedCaption}</span>
          </div>
        </div>

        <div className="bg-white border border-zinc-200 rounded-xl p-3.5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-emerald-600 uppercase tracking-wider">
              {t.skills.kpiMastered}
            </span>
            <CheckCircle2 className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-emerald-700">{masteredCount}</span>
            <span className="text-xs text-zinc-500">
              {t.skills.kpiMasteredCaption(SKILL_THRESHOLDS.masteredFrom, SKILL_THRESHOLDS.minEvidence)}
            </span>
          </div>
        </div>

        <div className="bg-white border border-zinc-200 rounded-xl p-3.5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-rose-600 uppercase tracking-wider">
              {t.skills.kpiNeedsWork}
            </span>
            <Flame className="w-4 h-4 text-rose-500" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-rose-700">{needsWorkCount}</span>
            <span className="text-xs text-zinc-500">
              {t.skills.kpiNeedsWorkCaption(SKILL_THRESHOLDS.weakBelow, SKILL_THRESHOLDS.minEvidence)}
            </span>
          </div>
        </div>
      </div>

      {/* T7: progress over time, one chart per subject */}
      {revisions.length > 0 && (
        <section aria-labelledby="progress-heading" className="space-y-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 id="progress-heading" className="text-base font-semibold text-zinc-900">
              {t.skills.progress.heading}
            </h3>
            <p className="text-xs text-zinc-500">{t.skills.progress.intro(PROGRESS_WINDOW)}</p>
          </div>
          <div
            className={`grid gap-3 ${progress.length > 1 ? 'grid-cols-1 md:grid-cols-2 lg:grid-cols-3' : 'grid-cols-1 max-w-2xl'}`}
          >
            {progress.map((series) => (
              <Fragment key={series.subject}>
                <ProgressChart subject={series.subject} points={series.points} />
              </Fragment>
            ))}
          </div>
        </section>
      )}

      <div className="bg-zinc-50 border border-zinc-200 rounded-xl p-4 text-xs text-zinc-700 flex items-start gap-3">
        <Info className="w-5 h-5 text-indigo-600 shrink-0 mt-0.5" />
        <p className="text-zinc-600 leading-relaxed">
          <InlineText text={t.skills.info} />
        </p>
      </div>

      {/* Focus Filters Sub-bar */}
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-zinc-500">{t.skills.show}</span>
          <button
            type="button"
            aria-pressed={filterFocus === 'all'}
            onClick={() => setFilterFocus('all')}
            className={`px-2.5 py-1 text-xs font-medium rounded-lg border transition-colors ${
              filterFocus === 'all'
                ? 'bg-zinc-800 text-white border-zinc-800'
                : 'bg-white text-zinc-600 border-zinc-200 hover:bg-zinc-50'
            }`}
          >
            {t.skills.allSkills(stats.length)}
          </button>
          <button
            type="button"
            aria-pressed={filterFocus === 'needs_work'}
            onClick={() => setFilterFocus('needs_work')}
            className={`px-2.5 py-1 text-xs font-medium rounded-lg border transition-colors ${
              filterFocus === 'needs_work'
                ? 'bg-rose-600 text-white border-rose-600'
                : 'bg-white text-zinc-600 border-zinc-200 hover:bg-zinc-50'
            }`}
          >
            {t.skills.needsWork(needsWorkCount)}
          </button>
        </div>

        <span className="text-xs text-zinc-500">{t.skills.rowHint}</span>
      </div>

      {/* Skills Table */}
      <div className="bg-white border border-zinc-200 rounded-xl overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-zinc-50 border-b border-zinc-200 text-zinc-500 uppercase text-[11px] font-semibold tracking-wider">
                <th className="py-3 px-4">{t.skills.columns.skill}</th>
                <th className="py-3 px-4">{t.skills.columns.subject}</th>
                <th className="py-3 px-4">{t.skills.columns.performance}</th>
                <th className="py-3 px-4">{t.skills.columns.evidence}</th>
                <th className="py-3 px-4">{t.skills.columns.confidence}</th>
                <th className="py-3 px-4 text-right">{t.skills.columns.details}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200 text-sm">
              {displayedStats.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-zinc-500 text-xs">
                    {withoutData.length > 0 ? t.skills.noData : t.skills.noMatches}
                  </td>
                </tr>
              ) : (
                displayedStats.map((row) => {
                  const rowKey = rowKeyOf(row);
                  const isExpanded = expandedSkill === rowKey;
                  const label = SKILL_LABELS[row.skill] || row.skill;
                  const detailsId = `skill-details-${rowKey}`;

                  return (
                    <Fragment key={rowKey}>
                      <tr
                        onClick={() => toggleExpand(rowKey)}
                        aria-expanded={isExpanded}
                        className={`cursor-pointer transition-colors ${isExpanded ? 'bg-zinc-50/90' : 'hover:bg-zinc-50/70'}`}
                      >
                        <td className="py-3 px-4">
                          <div className="font-semibold text-zinc-900">{label}</div>
                        </td>

                        <td className="py-3 px-4">
                          <span className="text-xs px-2 py-0.5 rounded font-medium bg-zinc-100 text-zinc-700 whitespace-nowrap">
                            {t.subjects[row.subject]}
                          </span>
                        </td>

                        <td className="py-3 px-4">{performanceBadge(row)}</td>

                        <td className="py-3 px-4">{evidenceDescription(row)}</td>

                        <td className="py-3 px-4">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border whitespace-nowrap ${CONFIDENCE_CLASS[row.confidence]}`}
                          >
                            {t.skills.confidence[row.confidence]}
                          </span>
                        </td>

                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleExpand(rowKey);
                            }}
                            aria-expanded={isExpanded}
                            aria-controls={isExpanded ? detailsId : undefined}
                            aria-label={t.skills.toggle(label)}
                            className="text-zinc-400 hover:text-zinc-700 p-1 rounded-md transition-colors focus-visible:outline-2 focus-visible:outline-indigo-500"
                          >
                            <ChevronDown
                              className={`w-4 h-4 transition-transform ${isExpanded ? 'rotate-180 text-zinc-700' : ''}`}
                            />
                          </button>
                        </td>
                      </tr>

                      {/* Expanded Evidence Detail Row */}
                      {isExpanded && (
                        <tr id={detailsId} className="bg-zinc-50/80">
                          <td colSpan={6} className="p-4 sm:px-6">
                            <div className="space-y-3">
                              <div className="text-xs font-semibold text-zinc-700 pb-2 border-b border-zinc-200">
                                {t.skills.evidenceHeading}
                              </div>

                              {row.recentEvidences.length > 0 ? (
                                <div className="space-y-2">
                                  {row.recentEvidences.map((ev) => (
                                    <div
                                      key={ev.id}
                                      className="bg-white border border-zinc-200 rounded-lg p-3 text-xs flex flex-col sm:flex-row sm:items-start justify-between gap-3 shadow-2xs"
                                    >
                                      <div className="space-y-1 flex-1">
                                        <div className="font-semibold text-zinc-900">{ev.sourceTitle}</div>

                                        {ev.notes && (
                                          <LatexText
                                            as="div"
                                            content={ev.notes}
                                            className="text-zinc-600 text-[11px] leading-relaxed"
                                          />
                                        )}
                                      </div>

                                      <div className="text-right shrink-0 flex sm:flex-col items-center sm:items-end justify-between sm:justify-start gap-1">
                                        <div className="font-mono font-bold text-xs text-zinc-800">
                                          {formatPoints(ev.score)} / {formatPoints(ev.maxScore)} p
                                        </div>
                                        <span
                                          className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border ${percentTone(ev.percentage).badge}`}
                                        >
                                          {ev.percentage}%
                                        </span>
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              ) : (
                                <div className="text-zinc-400 text-xs italic py-2">{t.skills.noEvidence}</div>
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
        </div>

        {withoutData.length > 0 && (
          <div className="border-t border-zinc-200 px-4 py-2.5 bg-zinc-50/60">
            <button
              type="button"
              aria-expanded={showWithoutData}
              onClick={() => setShowWithoutData((v) => !v)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-700 hover:text-indigo-900"
            >
              <ChevronDown className={`w-3.5 h-3.5 transition-transform ${showWithoutData ? 'rotate-180' : ''}`} />
              {showWithoutData ? t.skills.hideWithoutData : t.skills.showWithoutData(withoutData.length)}
            </button>
          </div>
        )}
      </div>

      {/* Footer Info */}
      <div className="flex items-center justify-between text-xs text-zinc-500 pt-2 flex-wrap gap-2">
        <span className="flex items-center gap-1">
          <HelpCircle className="w-3.5 h-3.5" />
          {t.skills.footerSort}
        </span>
        <span>{t.skills.footerConfidence}</span>
      </div>
    </div>
  );
}
