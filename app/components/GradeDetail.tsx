import { useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  AlertTriangle,
  Sparkles,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  ListChecks,
  Trash2,
  Info,
} from 'lucide-react';
import { LatexText } from './LatexText';
import { RevisionGradingResult, RevisionCriterionItem } from '@contract/types';
import { SKILL_LABELS } from '@domain/skills';
import { CRITERION_SYMBOL, criterionStatus, formatPoints, valkolakkiExamUrl } from '@domain/grades';
import { scoreToneClass } from '../utils/scoreTone';
import { useI18n } from '../i18n/I18nProvider';
import { gradeDisplayTitle, gradeSubject } from '../lib/grades';
import { routeHash } from '../router';

interface GradeDetailProps {
  grade: RevisionGradingResult;
  onDelete: () => void;
}

const CONFIDENCE_CLASS: Record<RevisionGradingResult['confidence'], string> = {
  High: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Medium: 'bg-amber-50 text-amber-700 border-amber-200',
  Low: 'bg-rose-50 text-rose-700 border-rose-200',
};

const CRITERION_CLASS: Record<RevisionCriterionItem['status'], string> = {
  passed: 'text-emerald-700',
  partial: 'text-amber-700',
  missed: 'text-rose-700',
};

/** The HVP criteria with points earned, as the extension's panel shows them. */
function CriteriaChecklist({ items }: { items: RevisionCriterionItem[] }) {
  const { t } = useI18n();
  return (
    <div className="p-4 rounded-xl border border-indigo-200 bg-indigo-50/30 space-y-2">
      <div className="flex items-center gap-2 text-xs font-bold text-indigo-900 uppercase tracking-wider">
        <ListChecks className="w-4 h-4 text-indigo-600" />
        <span>{t.detail.criteria}</span>
      </div>
      <ul className="divide-y divide-indigo-100">
        {items.map((item, i) => {
          const status = criterionStatus(item);
          return (
            <li key={i} className="py-2 grid grid-cols-[1.5rem_1fr_auto] gap-x-2 text-sm">
              <span className={`font-bold text-center ${CRITERION_CLASS[status]}`}>
                <span aria-hidden="true">{CRITERION_SYMBOL[status]}</span>
                <span className="sr-only">{t.detail.criterionStatus[status]}</span>
              </span>
              <LatexText content={item.criterion} className="text-zinc-900" as="div" />
              <span className="tabular-nums whitespace-nowrap text-zinc-700">
                {formatPoints(Number(item.pointsEarned) || 0)} / {formatPoints(Number(item.pointsAllocated) || 0)} p
              </span>
              {item.feedback && (
                <LatexText
                  content={item.feedback}
                  className="col-start-2 col-span-2 text-xs text-zinc-600 mt-0.5"
                  as="div"
                />
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function GradeDetail({ grade, onDelete }: GradeDetailProps) {
  const { t } = useI18n();
  const [showRawReport, setShowRawReport] = useState(false);
  const examUrl = valkolakkiExamUrl(grade.examKey);

  return (
    <div className="space-y-6">
      {/* Action bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 p-4 bg-zinc-50 border border-zinc-200 rounded-xl">
        <div className="flex items-center gap-3">
          <a
            href={routeHash({ page: 'answers' })}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-zinc-700 bg-white border border-zinc-300 rounded-lg hover:bg-zinc-100 transition-colors shadow-sm"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            {t.detail.back}
          </a>
          <span className="text-xs text-zinc-600">
            {t.detail.graded(
              new Date(grade.createdAt).toLocaleString(t.locale, { dateStyle: 'medium', timeStyle: 'short' })
            )}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {examUrl && (
            <a
              href={examUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-indigo-700 hover:text-indigo-900 bg-white border border-zinc-200 rounded-lg"
            >
              {t.answers.openOnValkolakki}
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
          {grade.rawReport && (
            <button
              type="button"
              onClick={() => setShowRawReport(!showRawReport)}
              aria-expanded={showRawReport}
              aria-controls="grader-output"
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-zinc-600 hover:text-zinc-900 bg-white border border-zinc-200 rounded-lg"
            >
              {showRawReport ? t.detail.hideRaw : t.detail.showRaw}
              {showRawReport ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>
          )}
          <button
            type="button"
            onClick={onDelete}
            title={t.answers.deleteTitle}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-zinc-600 hover:text-rose-700 bg-white border border-zinc-200 rounded-lg"
          >
            <Trash2 className="w-3.5 h-3.5" />
            {t.detail.delete}
          </button>
        </div>
      </div>

      <div className="bg-white border border-zinc-200 rounded-xl shadow-sm overflow-hidden">
        {/* Score banner */}
        <div className="p-6 border-b border-zinc-200 bg-gradient-to-r from-zinc-50 via-white to-zinc-50 flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2 mb-1">
              <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-zinc-900 text-white uppercase tracking-wider">
                {t.subjects[gradeSubject(grade)]}
              </span>
              {grade.hvpVersion && (
                <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-indigo-50 text-indigo-700 border border-indigo-200">
                  HVP: {grade.hvpVersion}
                </span>
              )}
              <span
                className={`px-2 py-0.5 rounded-full text-[11px] font-medium border ${CONFIDENCE_CLASS[grade.confidence]}`}
              >
                {t.grade.confidence[grade.confidence]}
              </span>
            </div>
            {grade.examTitle && (
              <p className="text-xs font-semibold text-zinc-500 uppercase tracking-wider">{grade.examTitle}</p>
            )}
            <h2 className="text-xl font-bold text-zinc-900">
              {gradeDisplayTitle(grade, t)}
              {grade.tasks.length === 1 && grade.tasks[0].taskTitle && (
                <span className="font-normal text-zinc-500"> · {grade.tasks[0].taskTitle}</span>
              )}
            </h2>
          </div>

          <div className="flex items-baseline gap-2 bg-white px-5 py-3 rounded-xl border border-zinc-200 shadow-sm">
            <div className="text-right">
              <div className="text-xs font-medium text-zinc-500 uppercase tracking-wider">{t.detail.score}</div>
              <div className="text-2xl font-bold text-zinc-900">
                {formatPoints(grade.totalScore)}
                <span className="text-zinc-400 text-lg font-normal"> / {formatPoints(grade.maxScore)} p</span>
              </div>
            </div>
            <div className="ml-2 pl-3 border-l border-zinc-200">
              <span
                className={`inline-block px-2 py-1 rounded-md text-xs font-bold ${scoreToneClass(grade.totalScore, grade.maxScore)}`}
              >
                {Math.round((grade.totalScore / (grade.maxScore || 1)) * 100)}%
              </span>
            </div>
          </div>
        </div>

        <div className="p-6 space-y-6">
          {grade.tasks.map((task, tIdx) => (
            <div key={tIdx} className="space-y-6">
              {grade.tasks.length > 1 && (
                <h3 className="text-sm font-bold text-zinc-900">
                  {t.detail.taskHeading(task.taskId, `${formatPoints(task.score)} / ${formatPoints(task.maxScore)} p`)}
                </h3>
              )}

              {task.criteriaChecklist && task.criteriaChecklist.length > 0 && (
                <CriteriaChecklist items={task.criteriaChecklist} />
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-4 rounded-xl border border-emerald-200 bg-emerald-50/30 space-y-2">
                  <div className="flex items-center gap-2 text-xs font-bold text-emerald-900 uppercase tracking-wider">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    <span>{t.detail.whatIsCorrect}</span>
                  </div>
                  <div className="text-sm text-zinc-800 leading-relaxed">
                    <LatexText content={task.whatIsCorrect} />
                  </div>
                </div>

                <div
                  className={`p-4 rounded-xl border space-y-2 ${
                    task.score === task.maxScore ? 'border-zinc-200 bg-zinc-50/50' : 'border-rose-200 bg-rose-50/30'
                  }`}
                >
                  <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-zinc-900">
                    {task.score === task.maxScore ? (
                      <CheckCircle2 className="w-4 h-4 text-zinc-500" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 text-rose-600" />
                    )}
                    <span>{task.score === task.maxScore ? t.detail.deductions : t.detail.pointsLost}</span>
                  </div>
                  <div className="text-sm text-zinc-800 leading-relaxed">
                    <LatexText
                      content={
                        task.pointsLostExplanation ||
                        (task.score === task.maxScore ? t.detail.noDeductions : t.detail.defaultDeduction)
                      }
                    />
                  </div>
                  {task.errorClassification && task.errorClassification !== 'None' && (
                    <div className="pt-2 border-t border-rose-100 flex items-center gap-2 text-xs">
                      <span className="text-zinc-500">{t.detail.errorType}</span>
                      <span className="font-semibold text-rose-800 bg-rose-100 px-2 py-0.5 rounded">
                        {task.errorClassification}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {task.correctApproach && (
                <div className="p-5 rounded-xl border border-zinc-200 bg-zinc-50 space-y-2">
                  <div className="flex items-center gap-2 text-xs font-bold text-zinc-800 uppercase tracking-wider">
                    <Sparkles className="w-4 h-4 text-indigo-600" />
                    <span>{t.detail.modelApproach}</span>
                  </div>
                  <div className="text-sm text-zinc-800 leading-relaxed overflow-x-auto">
                    <LatexText content={task.correctApproach} />
                  </div>
                  {task.alternativePaths && (
                    <div className="pt-2 border-t border-zinc-200 text-sm text-zinc-700">
                      <span className="text-xs font-semibold text-zinc-500 uppercase tracking-wider">
                        {t.detail.otherMethods}{' '}
                      </span>
                      <LatexText content={task.alternativePaths} />
                    </div>
                  )}
                </div>
              )}

              {task.skills && task.skills.length > 0 && (
                <div className="pt-2 border-t border-zinc-100 flex items-center flex-wrap gap-1.5">
                  <span className="text-[11px] font-medium text-zinc-500 mr-1">{t.detail.skills}</span>
                  {task.skills.map((s, i) => (
                    <span
                      key={i}
                      className="text-[11px] font-medium px-2 py-0.5 rounded-md border bg-zinc-50 text-zinc-700 border-zinc-200"
                    >
                      {SKILL_LABELS[s.skill] || s.skill} · {t.detail.performance[s.performance] ?? s.performance}
                    </span>
                  ))}
                </div>
              )}
            </div>
          ))}

          {grade.confidenceNotes && (
            <div className="flex items-start gap-2 text-xs text-zinc-600">
              <Info className="w-4 h-4 text-zinc-400 shrink-0" />
              <LatexText content={grade.confidenceNotes} />
            </div>
          )}
        </div>

        {showRawReport && grade.rawReport && (
          <div id="grader-output" className="p-6 border-t border-zinc-200 bg-zinc-50/70">
            <h3 className="text-xs font-semibold text-zinc-700 uppercase tracking-wider mb-2">{t.detail.rawHeading}</h3>
            <pre className="text-xs font-mono text-zinc-800 bg-white p-4 rounded-lg border border-zinc-200 overflow-x-auto max-h-96 whitespace-pre-wrap">
              {grade.rawReport}
            </pre>
          </div>
        )}
      </div>
    </div>
  );
}
