import { useState, Fragment } from 'react';
import { RevisionGradingResult, Subject } from '../types';
import { computeSkillStatistics } from '../utils/skillStats';
import { SKILL_LABELS } from '../constants/skills';
import { formatPoints, subjectLabel } from '../utils/grades';
import { LatexText } from './LatexText';
import { Info, HelpCircle, ChevronDown, ChevronUp, CheckCircle2, Flame, ListChecks } from 'lucide-react';

interface SkillsViewProps {
  revisions: RevisionGradingResult[];
}

const SUBJECT_FILTERS: { id: Subject | 'all'; label: string }[] = [
  { id: 'all', label: 'All Subjects' },
  { id: 'math', label: 'Math' },
  { id: 'physics', label: 'Physics' },
  { id: 'chemistry', label: 'Chemistry' },
];

export function SkillsView({ revisions }: SkillsViewProps) {
  const [subjectFilter, setSubjectFilter] = useState<Subject | 'all'>('all');
  const [filterFocus, setFilterFocus] = useState<'all' | 'needs_work'>('all');
  const [expandedSkill, setExpandedSkill] = useState<string | null>(null);

  const stats = computeSkillStatistics(revisions, subjectFilter);
  const displayedStats =
    filterFocus === 'needs_work' ? stats.filter((row) => row.observations > 0 && row.averagePerformance < 65) : stats;

  const masteredCount = stats.filter((s) => s.observations >= 3 && s.averagePerformance >= 70).length;
  const needsWorkCount = stats.filter((s) => s.observations >= 2 && s.averagePerformance < 65).length;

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

  const getEvidenceDescription = (obs: number, statusType: string) => {
    if (obs === 0) {
      return <span className="text-xs text-zinc-400">0 observations</span>;
    }

    return (
      <div className="flex flex-col gap-1">
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="font-semibold text-zinc-800 text-xs">
            {obs} {obs === 1 ? 'observation' : 'observations'}
          </span>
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
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-zinc-900 tracking-tight">Skills</h2>
          <p className="text-sm text-zinc-600 mt-1">
            Computed from <strong className="text-zinc-800 font-semibold">{revisions.length} graded answers</strong>.
          </p>
        </div>

        <div className="flex items-center bg-zinc-100 p-1 rounded-lg self-start">
          {SUBJECT_FILTERS.map((f) => (
            <button
              key={f.id}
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
            <span className="text-xs font-semibold text-indigo-600 uppercase tracking-wider">Graded Answers</span>
            <ListChecks className="w-4 h-4 text-indigo-500" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-indigo-900">{revisions.length}</span>
            <span className="text-xs text-indigo-600">from the extension</span>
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

      <div className="bg-zinc-50 border border-zinc-200 rounded-xl p-4 text-xs text-zinc-700 flex items-start gap-3">
        <Info className="w-5 h-5 text-indigo-600 shrink-0 mt-0.5" />
        <p className="text-zinc-600 leading-relaxed">
          Each graded answer adds evidence to the skills its task exercised. A low percentage based on only 1–2 tasks is
          <em> insufficient evidence</em>, not yet a real weakness. Click a skill to see the tasks behind it.
        </p>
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
            Needs Work ({needsWorkCount})
          </button>
        </div>

        <span className="text-xs text-zinc-500">
          Click any row to see its tasks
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

                  return (
                    <Fragment key={rowKey}>
                      <tr
                        onClick={() => toggleExpand(rowKey)}
                        className={`cursor-pointer transition-colors ${isExpanded ? 'bg-zinc-50/90' : 'hover:bg-zinc-50/70'}`}
                      >
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-2">
                            <div>
                              <div className="font-semibold text-zinc-900">{SKILL_LABELS[row.skill] || row.skill}</div>
                              <div className="text-[11px] text-zinc-400 font-mono mt-0.5">
                                {row.skill}
                              </div>
                            </div>
                          </div>
                        </td>

                        <td className="py-3 px-4">
                          <span className="text-xs px-2 py-0.5 rounded font-medium bg-zinc-100 text-zinc-700">
                            {subjectLabel(row.subject)}
                          </span>
                        </td>

                        <td className="py-3 px-4">
                          {getPerformanceBadge(row.averagePerformance, row.observations)}
                        </td>

                        <td className="py-3 px-4">
                          {getEvidenceDescription(row.observations, row.statusType)}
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
                              <div className="text-xs font-semibold text-zinc-700 pb-2 border-b border-zinc-200">
                                Graded tasks for this skill, newest first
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
                                        <div className="font-semibold text-zinc-900">{ev.sourceTitle}</div>

                                        {ev.notes && (
                                          <LatexText as="div" content={ev.notes} className="text-zinc-600 text-[11px] leading-relaxed" />
                                        )}
                                      </div>

                                      <div className="text-right shrink-0 flex sm:flex-col items-center sm:items-end justify-between sm:justify-start gap-1">
                                        <div className="font-mono font-bold text-xs text-zinc-800">
                                          {formatPoints(ev.score)} / {formatPoints(ev.maxScore)} p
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
                                  No graded tasks for this skill yet.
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
