import { useState, Fragment } from 'react';
import { GradedExam, RevisionGradingResult, Subject } from '../types';
import { computeSkillStatistics } from '../utils/skillStats';
import { SKILL_LABELS } from '../constants/skills';
import {
  Info,
  HelpCircle,
  Sparkles,
  ChevronDown,
  ChevronUp,
  FileText,
  RotateCcw,
  CheckCircle2,
  AlertTriangle,
  Flame,
  ArrowRight,
} from 'lucide-react';

interface SkillsViewProps {
  exams: GradedExam[];
  revisions?: RevisionGradingResult[];
  onNavigateToRevision?: (skill: string, subject: Subject) => void;
}

export function SkillsView({ exams, revisions = [], onNavigateToRevision }: SkillsViewProps) {
  const [subjectFilter, setSubjectFilter] = useState<Subject | 'all'>('all');
  const [includeRevisions, setIncludeRevisions] = useState<boolean>(true);
  const [filterFocus, setFilterFocus] = useState<'all' | 'needs_work' | 'has_revisions'>('all');
  const [expandedSkill, setExpandedSkill] = useState<string | null>(null);

  const stats = computeSkillStatistics(exams, revisions, subjectFilter, includeRevisions);

  // Apply secondary filter
  const displayedStats = stats.filter((row) => {
    if (filterFocus === 'needs_work') {
      return row.observations > 0 && row.averagePerformance < 65;
    }
    if (filterFocus === 'has_revisions') {
      return (row.revisionObservations || 0) > 0;
    }
    return true;
  });

  // Calculate high-level summary metrics
  const totalExamTasks = exams.reduce(
    (sum, e) => sum + (e.tasks ? e.tasks.filter((t) => t.status !== 'not_attempted' || t.score > 0).length : 0),
    0
  );
  const totalRevisionTasks = revisions.reduce((sum, r) => sum + (r.tasks ? r.tasks.length : 0), 0);
  const totalObservations = stats.reduce((sum, s) => sum + s.observations, 0);
  const masteredCount = stats.filter((s) => s.observations >= 3 && s.averagePerformance >= 70).length;
  const needsWorkCount = stats.filter((s) => s.observations >= 2 && s.averagePerformance < 65).length;
  const revisedSkillsCount = stats.filter((s) => (s.revisionObservations || 0) > 0).length;

  const toggleExpand = (key: string) => {
    setExpandedSkill((prev) => (prev === key ? null : key));
  };

  const getConfidenceBadge = (confidence: 'Low' | 'Medium' | 'High') => {
    switch (confidence) {
      case 'High':
        return (
          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-100 text-emerald-800 border border-emerald-200">
            High (6+ obs)
          </span>
        );
      case 'Medium':
        return (
          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-blue-100 text-blue-800 border border-blue-200">
            Medium (3-5 obs)
          </span>
        );
      case 'Low':
      default:
        return (
          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-zinc-100 text-zinc-600 border border-zinc-200">
            Low (0-2 obs)
          </span>
        );
    }
  };

  const getPerformanceBadge = (perf: number, observations: number) => {
    if (observations === 0) {
      return <span className="text-zinc-400 font-mono text-xs">— (No data)</span>;
    }

    let color = 'text-emerald-700 bg-emerald-50 border-emerald-200';
    if (perf < 50) {
      color = 'text-rose-700 bg-rose-50 border-rose-200';
    } else if (perf < 70) {
      color = 'text-amber-700 bg-amber-50 border-amber-200';
    }

    return (
      <div className="flex items-center gap-2">
        <span className={`px-2.5 py-0.5 rounded font-mono font-bold text-xs border ${color}`}>
          {perf}%
        </span>
        <div className="w-16 bg-zinc-100 rounded-full h-1.5 hidden sm:block overflow-hidden">
          <div
            className={`h-1.5 rounded-full ${
              perf >= 70 ? 'bg-emerald-500' : perf >= 50 ? 'bg-amber-500' : 'bg-rose-500'
            }`}
            style={{ width: `${perf}%` }}
          />
        </div>
      </div>
    );
  };

  const getEvidenceDescription = (
    obs: number,
    statusType: string,
    revisionObs: number = 0
  ) => {
    if (obs === 0) {
      return <span className="text-xs text-zinc-400">0 observations</span>;
    }

    return (
      <div className="flex flex-col gap-1">
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="font-semibold text-zinc-800 text-xs">
            {obs} {obs === 1 ? 'observation' : 'observations'}
          </span>
          {revisionObs > 0 && includeRevisions && (
            <span
              title={`${revisionObs} observation(s) from targeted problem revisions`}
              className="inline-flex items-center gap-1 px-1.5 py-0.2 rounded text-[10px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200"
            >
              <Sparkles className="w-2.5 h-2.5 text-indigo-500" />
              +{revisionObs} revised
            </span>
          )}
        </div>
        <div>
          {statusType === 'insufficient_evidence' && (
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 font-medium">
              Insufficient evidence
            </span>
          )}
          {statusType === 'weak_performance' && (
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-rose-50 text-rose-800 border border-rose-200 font-medium">
              Solid evidence of weakness
            </span>
          )}
          {statusType === 'solid_performance' && obs >= 3 && (
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 font-medium">
              Demonstrated mastery
            </span>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="max-w-5xl mx-auto py-8 px-4 sm:px-6 space-y-6">
      {/* Top Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-2xl font-bold text-zinc-900 tracking-tight">Longitudinal Skills</h2>
            <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-zinc-200 text-zinc-700">
              YTL Matrix
            </span>
          </div>
          <p className="text-sm text-zinc-600 mt-1">
            Aggregated competency statistics computed across{' '}
            <strong className="text-zinc-800 font-semibold">{exams.length} stored exams</strong> and{' '}
            <strong className="text-zinc-800 font-semibold">{revisions.length} problem revisions</strong>.
          </p>
        </div>

        {/* Include Revisions Toggle & Subject Filter */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Include Revisions Toggle */}
          <button
            type="button"
            onClick={() => setIncludeRevisions(!includeRevisions)}
            className={`inline-flex items-center gap-2 px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
              includeRevisions
                ? 'bg-indigo-50 border-indigo-200 text-indigo-800 shadow-xs'
                : 'bg-zinc-100 border-zinc-200 text-zinc-600 hover:text-zinc-900'
            }`}
          >
            <Sparkles
              className={`w-3.5 h-3.5 ${includeRevisions ? 'text-indigo-600' : 'text-zinc-400'}`}
            />
            <span>Include Revisions ({revisions.length})</span>
            <span
              className={`w-2 h-2 rounded-full ${
                includeRevisions ? 'bg-indigo-600' : 'bg-zinc-300'
              }`}
            />
          </button>

          {/* Subject Filter */}
          <div className="flex items-center bg-zinc-100 p-1 rounded-lg">
            <button
              onClick={() => setSubjectFilter('all')}
              className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors ${
                subjectFilter === 'all'
                  ? 'bg-white text-zinc-900 shadow-xs'
                  : 'text-zinc-600 hover:text-zinc-900'
              }`}
            >
              All Subjects
            </button>
            <button
              onClick={() => setSubjectFilter('math')}
              className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors ${
                subjectFilter === 'math'
                  ? 'bg-white text-zinc-900 shadow-xs'
                  : 'text-zinc-600 hover:text-zinc-900'
              }`}
            >
              Long Math
            </button>
            <button
              onClick={() => setSubjectFilter('physics')}
              className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors ${
                subjectFilter === 'physics'
                  ? 'bg-white text-zinc-900 shadow-xs'
                  : 'text-zinc-600 hover:text-zinc-900'
              }`}
            >
              Physics
            </button>
            <button
              onClick={() => setSubjectFilter('chemistry')}
              className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors ${
                subjectFilter === 'chemistry'
                  ? 'bg-white text-zinc-900 shadow-xs'
                  : 'text-zinc-600 hover:text-zinc-900'
              }`}
            >
              Chemistry
            </button>
          </div>
        </div>
      </div>

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-white border border-zinc-200 rounded-xl p-3.5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-zinc-500 uppercase tracking-wider">
              Stored Exams
            </span>
            <FileText className="w-4 h-4 text-zinc-400" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-zinc-900">{exams.length}</span>
            <span className="text-xs text-zinc-500">({totalExamTasks} tasks)</span>
          </div>
        </div>

        <div className="bg-white border border-zinc-200 rounded-xl p-3.5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-indigo-600 uppercase tracking-wider">
              Revisions Added
            </span>
            <RotateCcw className="w-4 h-4 text-indigo-500" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-indigo-900">{revisions.length}</span>
            <span className="text-xs text-indigo-600">
              ({totalRevisionTasks} solved)
            </span>
          </div>
        </div>

        <div className="bg-white border border-zinc-200 rounded-xl p-3.5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-emerald-600 uppercase tracking-wider">
              Mastered Skills
            </span>
            <CheckCircle2 className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-emerald-700">{masteredCount}</span>
            <span className="text-xs text-zinc-500">≥70% with high/med obs</span>
          </div>
        </div>

        <div className="bg-white border border-zinc-200 rounded-xl p-3.5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-rose-600 uppercase tracking-wider">
              Priority Focus
            </span>
            <Flame className="w-4 h-4 text-rose-500" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-rose-700">{needsWorkCount}</span>
            <span className="text-xs text-zinc-500">&lt;65% with solid evidence</span>
          </div>
        </div>
      </div>

      {/* Longitudinal Interpretation Principles & Revision Integration Banner */}
      <div className="bg-zinc-50 border border-zinc-200 rounded-xl p-4 text-xs text-zinc-700 flex items-start gap-3">
        <Info className="w-5 h-5 text-indigo-600 shrink-0 mt-0.5" />
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-bold text-zinc-900">
              Evidence Accumulation & Revision Integration:
            </span>
            {includeRevisions && revisions.length > 0 && (
              <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-indigo-700 bg-indigo-50 border border-indigo-200 px-2 py-0.5 rounded-full">
                <Sparkles className="w-3 h-3 text-indigo-500" />
                Revisions active ({revisedSkillsCount} skills reinforced)
              </span>
            )}
          </div>
          <p className="text-zinc-600 leading-relaxed">
            Every targeted problem revision graded against the official YTL criteria adds direct empirical
            evidence to your competency profile. Low percentages with only 1–2 observations reflect
            <em> insufficient evidence</em> rather than established weakness. Click any skill row below to inspect
            the exact exams and revisions that shaped its rating.
          </p>
        </div>
      </div>

      {/* Focus Filters Sub-bar */}
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-zinc-500">Show:</span>
          <button
            type="button"
            onClick={() => setFilterFocus('all')}
            className={`px-2.5 py-1 text-xs font-medium rounded-lg border transition-colors ${
              filterFocus === 'all'
                ? 'bg-zinc-800 text-white border-zinc-800'
                : 'bg-white text-zinc-600 border-zinc-200 hover:bg-zinc-50'
            }`}
          >
            All Skills ({stats.length})
          </button>
          <button
            type="button"
            onClick={() => setFilterFocus('needs_work')}
            className={`px-2.5 py-1 text-xs font-medium rounded-lg border transition-colors ${
              filterFocus === 'needs_work'
                ? 'bg-rose-600 text-white border-rose-600'
                : 'bg-white text-zinc-600 border-zinc-200 hover:bg-zinc-50'
            }`}
          >
            Needs Revision ({needsWorkCount})
          </button>
          <button
            type="button"
            onClick={() => setFilterFocus('has_revisions')}
            className={`px-2.5 py-1 text-xs font-medium rounded-lg border transition-colors ${
              filterFocus === 'has_revisions'
                ? 'bg-indigo-600 text-white border-indigo-600'
                : 'bg-white text-zinc-600 border-zinc-200 hover:bg-zinc-50'
            }`}
          >
            With Revision History ({revisedSkillsCount})
          </button>
        </div>

        <span className="text-xs text-zinc-500">
          Click any row to reveal tasks & revisions
        </span>
      </div>

      {/* Skills Table */}
      <div className="bg-white border border-zinc-200 rounded-xl overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-zinc-50 border-b border-zinc-200 text-zinc-500 uppercase text-[11px] font-semibold tracking-wider">
                <th className="py-3 px-4">Skill</th>
                <th className="py-3 px-4">Subject</th>
                <th className="py-3 px-4">Performance</th>
                <th className="py-3 px-4">Evidence</th>
                <th className="py-3 px-4">Confidence</th>
                <th className="py-3 px-4 text-right">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200 text-sm">
              {displayedStats.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-zinc-500 text-xs">
                    No skills matched the current filter criteria.
                  </td>
                </tr>
              ) : (
                displayedStats.map((row) => {
                  const rowKey = `${row.subject}-${row.skill}`;
                  const isExpanded = expandedSkill === rowKey;
                  const hasRevisions = (row.revisionObservations || 0) > 0;

                  return (
                    <Fragment key={rowKey}>
                      <tr
                        onClick={() => toggleExpand(rowKey)}
                        className={`cursor-pointer transition-colors ${
                          isExpanded
                            ? 'bg-zinc-50/90'
                            : hasRevisions && includeRevisions
                            ? 'hover:bg-indigo-50/30'
                            : 'hover:bg-zinc-50/70'
                        }`}
                      >
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-2">
                            <div>
                              <div className="font-semibold text-zinc-900 flex items-center gap-2">
                                {SKILL_LABELS[row.skill] || row.skill}
                                {hasRevisions && includeRevisions && (
                                  <span
                                    title="Skill has active revision practice data"
                                    className="w-1.5 h-1.5 rounded-full bg-indigo-600 inline-block"
                                  />
                                )}
                              </div>
                              <div className="text-[11px] text-zinc-400 font-mono mt-0.5">
                                {row.skill}
                              </div>
                            </div>
                          </div>
                        </td>

                        <td className="py-3 px-4">
                          <span className="text-xs px-2 py-0.5 rounded font-medium bg-zinc-100 text-zinc-700">
                            {row.subject === 'math' ? 'Long Math' : row.subject === 'chemistry' ? 'Chemistry' : 'Physics'}
                          </span>
                        </td>

                        <td className="py-3 px-4">
                          {getPerformanceBadge(row.averagePerformance, row.observations)}
                        </td>

                        <td className="py-3 px-4">
                          {getEvidenceDescription(
                            row.observations,
                            row.statusType,
                            row.revisionObservations || 0
                          )}
                        </td>

                        <td className="py-3 px-4">{getConfidenceBadge(row.confidence)}</td>

                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            className="text-zinc-400 hover:text-zinc-700 p-1 rounded-md transition-colors"
                            aria-label="Toggle details"
                          >
                            {isExpanded ? (
                              <ChevronUp className="w-4 h-4 text-zinc-700" />
                            ) : (
                              <ChevronDown className="w-4 h-4" />
                            )}
                          </button>
                        </td>
                      </tr>

                      {/* Expanded Evidence Detail Row */}
                      {isExpanded && (
                        <tr className="bg-zinc-50/80">
                          <td colSpan={6} className="p-4 sm:px-6">
                            <div className="space-y-3">
                              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-zinc-200">
                                <div className="text-xs font-semibold text-zinc-700 flex items-center gap-2">
                                  <span>Evidence Source Breakdown:</span>
                                  <span className="font-normal text-zinc-600">
                                    {row.examObservations || 0} from full exams ·{' '}
                                    {row.revisionObservations || 0} from targeted revisions
                                  </span>
                                </div>

                                {onNavigateToRevision && (
                                  <button
                                    type="button"
                                    onClick={() => onNavigateToRevision(row.skill, row.subject)}
                                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-700 hover:text-indigo-900 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 px-3 py-1 rounded-lg transition-colors self-start sm:self-auto"
                                  >
                                    <RotateCcw className="w-3.5 h-3.5" />
                                    Revise this skill now
                                    <ArrowRight className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>

                              {/* Evidence Items List */}
                              {row.recentEvidences && row.recentEvidences.length > 0 ? (
                                <div className="space-y-2">
                                  {row.recentEvidences.map((ev) => (
                                    <div
                                      key={ev.id}
                                      className="bg-white border border-zinc-200 rounded-lg p-3 text-xs flex flex-col sm:flex-row sm:items-start justify-between gap-3 shadow-2xs"
                                    >
                                      <div className="space-y-1 flex-1">
                                        <div className="flex items-center gap-2 flex-wrap">
                                          {ev.type === 'revision' ? (
                                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-indigo-100 text-indigo-800 border border-indigo-200">
                                              <RotateCcw className="w-2.5 h-2.5" />
                                              Revision Attempt
                                            </span>
                                          ) : (
                                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-zinc-100 text-zinc-700 border border-zinc-200">
                                              <FileText className="w-2.5 h-2.5" />
                                              Full Exam Task
                                            </span>
                                          )}
                                          <span className="font-semibold text-zinc-900">
                                            {ev.sourceTitle}
                                          </span>
                                        </div>

                                        {ev.deltaVerdict && (
                                          <p className="text-indigo-900 bg-indigo-50/80 p-1.5 rounded border border-indigo-100 text-[11px] leading-relaxed">
                                            <strong className="font-semibold">Revision Delta:</strong>{' '}
                                            {ev.deltaVerdict}
                                          </p>
                                        )}

                                        {ev.notes && !ev.deltaVerdict && (
                                          <p className="text-zinc-600 text-[11px] leading-relaxed">
                                            {ev.notes}
                                          </p>
                                        )}
                                      </div>

                                      <div className="text-right shrink-0 flex sm:flex-col items-center sm:items-end justify-between sm:justify-start gap-1">
                                        <div className="font-mono font-bold text-xs text-zinc-800">
                                          {ev.score} / {ev.maxScore} p
                                        </div>
                                        <span
                                          className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border ${
                                            ev.percentage >= 70
                                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                              : ev.percentage >= 50
                                              ? 'bg-amber-50 text-amber-700 border-amber-200'
                                              : 'bg-rose-50 text-rose-700 border-rose-200'
                                          }`}
                                        >
                                          {ev.percentage}%
                                        </span>
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              ) : (
                                <div className="text-zinc-400 text-xs italic py-2">
                                  No individual task observations recorded yet for this skill. Practice an exam or targeted revision to establish evidence.
                                </div>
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
      </div>

      {/* Footer Info */}
      <div className="flex items-center justify-between text-xs text-zinc-500 pt-2 flex-wrap gap-2">
        <span className="flex items-center gap-1">
          <HelpCircle className="w-3.5 h-3.5" />
          Sorted by lowest performance first to highlight study priorities
        </span>
        <span>
          Confidence thresholds: 0-2 obs (Low), 3-5 obs (Medium), 6+ obs (High)
        </span>
      </div>
    </div>
  );
}
