import { Fragment, ReactNode, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowUpRight,
  ChevronDown,
  ClipboardCheck,
  FileText,
  ImageIcon,
  PenLine,
  Trash2,
} from 'lucide-react';
import { LatexText } from './LatexText';
import { Sparkline } from './Sparkline';
import { GraderInfo, RevisionGradingResult, RevisionCriterionItem, RevisionSubmission } from '@contract/types';
import { effectiveScore, isCorrected } from '@domain/correction';
import { formatCost } from '@domain/costs';
import { criterionStatus, formatPoints, valkolakkiExamUrl } from '@domain/grades';
import { criterionBlocks, gradePointBlocks, pointBlockLayout } from '@domain/pointBlocks';
import { useI18n } from '../i18n/I18nProvider';
import { Route, routeHash } from '../router';
import { attemptHistory } from '@domain/attempts';
import { errorClassLabel } from '@domain/errorClasses';
import { skillLabel } from '@domain/skills';
import { gradeContext, gradeName } from '../lib/names';
import { GradeActions } from './GradeActions';
import { CopyDebugInfoButton, ReportProblemButton, ReportProblemForm } from './ReportProblem';
import { TaskPager } from './TaskPager';
import { PointBlocks, ScoreNumber, useLanding } from './PointBlocks';
import { BUTTON_SM, LINK, PAGE_LEAD, PAGE_TITLE, SECTION_TITLE, TAG } from './ui';

interface GradeDetailProps {
  grade: RevisionGradingResult;
  /** U8: the graded tasks before and after it in the same exam. */
  previous?: RevisionGradingResult;
  next?: RevisionGradingResult;
  onDelete: () => void;
  /** The grade changed (T13), or a new one took its place (T17). */
  onSaved: (saved: RevisionGradingResult, replacedId: string) => void;
  /** Where "back" goes: the list page this grade was opened from. */
  back: Extract<Route, { page: 'practice' | 'answers' | 'skills' }>;
}

/** A grade this young lands with the signature motion: it is the one you just made. */
const FRESH_MS = 15 * 60 * 1000;

const points = (earned: number, max: number) => `${formatPoints(earned)} / ${formatPoints(max)} p`;

/** The HVP criteria as a table: what each was worth, what it got (as blocks and points) and the grader's note. */
function CriteriaTable({ items, total, max }: { items: RevisionCriterionItem[]; total: number; max: number }) {
  const { t } = useI18n();
  const c = t.detail.columns;
  return (
    <section className="flex flex-col gap-3">
      <h2 className={SECTION_TITLE}>{t.detail.criteria}</h2>
      <table className="w-full border-separate border-spacing-0 text-left">
        <thead>
          <tr className="text-[15px] text-muted">
            <th scope="col" className="w-[28%] pb-2.5 pr-6 font-semibold">
              {c.criterion}
            </th>
            <th scope="col" className="w-[24%] pb-2.5 pr-6 font-semibold">
              {c.points}
            </th>
            <th scope="col" className="pb-2.5 font-semibold">
              {c.note}
            </th>
          </tr>
        </thead>
        <tbody>
          {items.map((item, i) => {
            const status = criterionStatus(item);
            const earned = Number(item.pointsEarned) || 0;
            const allocated = Number(item.pointsAllocated) || 0;
            const blocks = criterionBlocks(item);
            return (
              <tr key={i} className="align-top">
                <th scope="row" className="border-t border-line py-3.5 pr-6 font-semibold">
                  <LatexText content={item.criterion} as="div" />
                </th>
                <td className="border-t border-line py-3.5 pr-6">
                  <div className="flex items-center gap-3 pt-1">
                    {blocks && <PointBlocks layout={{ groups: [{ blocks }], earned, max: allocated }} size="sm" />}
                    <span className="whitespace-nowrap">{points(earned, allocated)}</span>
                    <span className="sr-only">({t.detail.criterionStatus[status]})</span>
                  </div>
                </td>
                <td className="border-t border-line py-3.5 text-ink-2">
                  {item.feedback ? <LatexText content={item.feedback} as="div" /> : <span aria-hidden="true">–</span>}
                </td>
              </tr>
            );
          })}
        </tbody>
        <tfoot>
          <tr className="font-bold">
            <th scope="row" className="border-t border-ink py-3.5 pr-6">
              {c.total}
            </th>
            <td className="border-t border-ink py-3.5 pr-6">{points(total, max)}</td>
            <td className="border-t border-ink py-3.5" />
          </tr>
        </tfoot>
      </table>
    </section>
  );
}

/** One collapsible part of what was graded (T1). */
function SubmissionSection({
  icon,
  title,
  meta,
  children,
}: {
  icon: ReactNode;
  title: string;
  meta?: string;
  children: ReactNode;
}) {
  return (
    <details className="group border-t border-line">
      <summary className="flex cursor-pointer list-none items-center gap-3 py-3.5 font-semibold hover:text-strong [&::-webkit-details-marker]:hidden">
        <span className="text-muted">{icon}</span>
        <span>{title}</span>
        {meta && <span className="font-normal text-muted">{meta}</span>}
        <ChevronDown className="ml-auto h-5 w-5 text-muted transition-transform group-open:rotate-180" />
      </summary>
      <div className="overflow-x-auto pb-5 pl-8 leading-relaxed">{children}</div>
    </details>
  );
}

/** T1: the answer, the task and the HVP that were graded. Only on grades made from Round 2 on. */
function SubmissionSections({ submission }: { submission: RevisionSubmission }) {
  const { t } = useI18n();
  const s = t.detail.submission;
  const text = (value: string) =>
    value.trim() ? (
      <LatexText content={value} rich={false} as="div" className="whitespace-pre-wrap" />
    ) : (
      <span className="italic text-muted">{s.empty}</span>
    );
  return (
    <section className="flex flex-col border-b border-line">
      <h2 className={`${SECTION_TITLE} mb-3`}>{t.detail.submissionHeading}</h2>
      <SubmissionSection icon={<PenLine className="h-5 w-5" />} title={s.answer}>
        {text(submission.answerText)}
        {submission.imageCount > 0 && (
          <p className="mt-3 flex items-center gap-1.5 text-[15px] text-muted">
            <ImageIcon className="h-4 w-4" aria-hidden="true" />
            {s.images(submission.imageCount)}
          </p>
        )}
      </SubmissionSection>
      <SubmissionSection icon={<FileText className="h-5 w-5" />} title={s.task}>
        {text(submission.questionText)}
      </SubmissionSection>
      <SubmissionSection icon={<ClipboardCheck className="h-5 w-5" />} title={s.hvp} meta={submission.hvpVersion}>
        {text(submission.hvpText)}
      </SubmissionSection>
    </section>
  );
}

/** T2: "Attempt 3: 4 → 7 → 12 p" with a small line, when the task was graded before. */
function AttemptHistory({ grade }: { grade: RevisionGradingResult }) {
  const { t } = useI18n();
  const history = attemptHistory(grade);
  if (history.length < 2) return null;
  const date = (iso: string) => new Date(iso).toLocaleDateString(t.locale);
  const sameMax = history.every((a) => a.maxScore === history[0].maxScore);
  // T22: attempt i graded the same answer as the one before it.
  const same = (i: number) =>
    i > 0 && history[i - 1].answerChanged === false ? ` (${t.detail.attempts.sameAnswer})` : '';
  const trail = history
    .map((a, i) => {
      const unit = i === history.length - 1 ? ' p' : '';
      return (sameMax ? formatPoints(a.totalScore) + unit : points(a.totalScore, a.maxScore)) + same(i);
    })
    .join(' → ');
  return (
    <div className="flex items-center gap-4 text-ink-2">
      <span title={t.detail.attempts.history}>{t.detail.attempts.line(history.length, trail)}</span>
      <Sparkline
        values={history.map((a) => (a.maxScore > 0 ? (a.totalScore / a.maxScore) * 100 : 0))}
        titles={history.map((a, i) =>
          t.detail.attempts.pointTitle(i + 1, date(a.createdAt), points(a.totalScore, a.maxScore) + same(i))
        )}
        label={t.detail.attempts.chartLabel(trail)}
      />
    </div>
  );
}

/** T3, T16: which model graded and what it cost, e.g. "DeepSeek, deepseek-v4-pro, 14,2 s, 1,3 ¢". */
function graderLine(grader: GraderInfo, t: ReturnType<typeof useI18n>['t']): string {
  const seconds = Number.isFinite(grader.durationMs) && grader.durationMs > 0 ? grader.durationMs / 1000 : null;
  return [
    grader.provider,
    grader.model,
    seconds !== null ? t.detail.grader.seconds(seconds.toLocaleString(t.locale, { maximumFractionDigits: 1 })) : '',
    grader.usage?.costUsd !== undefined ? formatCost(grader.usage.costUsd, t.locale) : '',
  ]
    .filter(Boolean)
    .join(', ');
}

/** The big score: the number counts up while the blocks land. */
function ScoreHero({ grade }: { grade: RevisionGradingResult }) {
  const { t } = useI18n();
  const layout = useMemo(() => gradePointBlocks(grade), [grade]);
  const fresh = Date.now() - Date.parse(grade.createdAt) < FRESH_MS;
  const score = effectiveScore(grade);
  const landing = useLanding(layout, score, fresh ? 'signature' : 'subtle');
  const corrected = isCorrected(grade);
  const low = grade.confidence === 'Low' && !corrected;
  return (
    <div className="flex flex-wrap items-center gap-10 rounded-2xl bg-tint px-8 py-7">
      <ScoreNumber
        landing={landing}
        total={score}
        max={grade.maxScore}
        numberClass="text-[72px] leading-none font-bold"
        maxClass="text-[28px] text-muted"
      />
      {layout && <PointBlocks layout={layout} size="lg" landing={landing} />}
      <div className="ml-auto flex flex-col items-end gap-1 text-[15px] text-ink-2">
        <span className={`inline-flex items-center gap-1.5 ${low ? 'font-semibold text-ink' : ''}`}>
          {low && <AlertTriangle className="h-4 w-4" aria-hidden="true" />}
          {corrected ? <span className={TAG}>{t.grade.corrected}</span> : t.grade.confidence[grade.confidence]}
        </span>
        {grade.grader && (
          <span title={t.detail.grader.label}>
            <span className="sr-only">{t.detail.grader.label}: </span>
            {graderLine(grade.grader, t)}
          </span>
        )}
      </div>
    </div>
  );
}

/** A heading and model feedback, as one block of the feedback grid. */
function FeedbackBlock({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2 border-t border-line pt-4">
      <h2 className={SECTION_TITLE}>{title}</h2>
      <div className="leading-relaxed">{children}</div>
    </section>
  );
}

/** T13: that the points are the student's own, what the model gave, and why. */
function CorrectionNote({ grade }: { grade: RevisionGradingResult }) {
  const { t } = useI18n();
  if (!isCorrected(grade)) return null;
  const date = new Date(grade.correction!.correctedAt).toLocaleDateString(t.locale);
  return (
    <p className="m-0 text-ink-2">
      {t.detail.correction.shown(date, points(grade.totalScore, grade.maxScore))}
      {grade.correction!.note && ` ${grade.correction!.note}`}
    </p>
  );
}

export function GradeDetail({ grade, previous, next, onDelete, onSaved, back }: GradeDetailProps) {
  const { t, language } = useI18n();
  const [showRawReport, setShowRawReport] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const examUrl = valkolakkiExamUrl(grade.examKey);
  const graded = new Date(grade.createdAt).toLocaleString(t.locale, { dateStyle: 'medium', timeStyle: 'short' });

  return (
    <div className="flex flex-col gap-7">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <a href={routeHash(back)} className={`${LINK} inline-flex items-center gap-2 no-underline`}>
          <ArrowLeft className="h-[18px] w-[18px]" aria-hidden="true" />
          {t.nav[back.page]}
        </a>
        <div className="flex flex-wrap items-center gap-2">
          {examUrl && (
            <a href={examUrl} target="_blank" rel="noopener noreferrer" className={BUTTON_SM}>
              {t.practice.openExam}
              <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
              <span className="sr-only">{t.practice.external}</span>
            </a>
          )}
          <ReportProblemButton open={reportOpen} onClick={() => setReportOpen(!reportOpen)} />
          <CopyDebugInfoButton grade={grade} />
          <button type="button" onClick={onDelete} title={t.answers.deleteTitle} className={BUTTON_SM}>
            <Trash2 className="h-4 w-4" aria-hidden="true" />
            {t.detail.delete}
          </button>
        </div>
      </div>

      {reportOpen && <ReportProblemForm grade={grade} onClose={() => setReportOpen(false)} />}

      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
        <div className="flex min-w-0 flex-col gap-2">
          <h1 className={PAGE_TITLE}>{gradeName(grade, t)}</h1>
          <p className={PAGE_LEAD}>
            {gradeContext(grade, t)}. {t.detail.graded(graded)}.
          </p>
        </div>
        <TaskPager previous={previous} next={next} />
      </div>

      <ScoreHero grade={grade} />
      <CorrectionNote grade={grade} />
      <GradeActions grade={grade} onSaved={onSaved} />
      <AttemptHistory grade={grade} />

      {grade.confidenceNotes && (
        <div className="flex items-start gap-3 text-ink-2">
          <AlertTriangle className="mt-1 h-4 w-4 shrink-0 text-muted" aria-hidden="true" />
          <LatexText content={grade.confidenceNotes} />
        </div>
      )}

      {grade.tasks.map((task, tIdx) => {
        const criteria = task.criteriaChecklist ?? [];
        const full = task.score === task.maxScore;
        return (
          <div key={tIdx} className="flex flex-col gap-8">
            {grade.tasks.length > 1 && (
              <div className="flex flex-wrap items-center gap-4">
                <h2 className="m-0 text-[28px] font-bold">{t.grade.task(task.taskId)}</h2>
                <span className="text-[19px] text-ink-2">{points(task.score, task.maxScore)}</span>
                {(() => {
                  const layout = pointBlockLayout(task.score, task.maxScore, criteria);
                  return layout ? <PointBlocks layout={layout} /> : null;
                })()}
              </div>
            )}

            {criteria.length > 0 && <CriteriaTable items={criteria} total={task.score} max={task.maxScore} />}

            <div className="grid grid-cols-2 gap-x-12 gap-y-8">
              <FeedbackBlock title={t.detail.whatIsCorrect}>
                <LatexText content={task.whatIsCorrect} />
              </FeedbackBlock>
              <FeedbackBlock title={full ? t.detail.deductions : t.detail.pointsLost}>
                <LatexText
                  content={task.pointsLostExplanation || (full ? t.detail.noDeductions : t.detail.defaultDeduction)}
                />
                {task.errorClassification && task.errorClassification !== 'None' && (
                  <p className="m-0 mt-3 flex items-center gap-2 text-[15px] text-muted">
                    {t.detail.errorType}
                    <span className={TAG}>{errorClassLabel(task.errorClassification, language)}</span>
                  </p>
                )}
              </FeedbackBlock>
            </div>

            {task.correctApproach && (
              <section className="flex flex-col gap-3">
                <h2 className={SECTION_TITLE}>{t.detail.modelApproach}</h2>
                <div className="overflow-x-auto rounded-[14px] border border-line px-7 py-5 leading-relaxed">
                  <LatexText content={task.correctApproach} />
                  {task.alternativePaths && (
                    <div className="mt-4 border-t border-line pt-4 text-ink-2">
                      <span className="font-semibold text-ink">{t.detail.otherMethods} </span>
                      <LatexText content={task.alternativePaths} />
                    </div>
                  )}
                </div>
              </section>
            )}

            {task.skills && task.skills.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <span className="mr-1 text-[15px] text-muted">{t.detail.skills}</span>
                {task.skills.map((s, i) => (
                  <Fragment key={i}>
                    <span className={TAG}>
                      {skillLabel(s.skill, language)}, {t.detail.performance[s.performance] ?? s.performance}
                    </span>
                  </Fragment>
                ))}
              </div>
            )}
          </div>
        );
      })}

      {grade.submission && <SubmissionSections submission={grade.submission} />}

      {grade.rawReport && (
        <div className="flex flex-col gap-3">
          <button
            type="button"
            onClick={() => setShowRawReport(!showRawReport)}
            aria-expanded={showRawReport}
            aria-controls="grader-output"
            className={`${LINK} self-start`}
          >
            {showRawReport ? t.detail.hideRaw : t.detail.showRaw}
          </button>
          {showRawReport && (
            <div id="grader-output">
              <h2 className="sr-only">{t.detail.rawHeading}</h2>
              <pre className="max-h-96 overflow-x-auto whitespace-pre-wrap rounded-[10px] border border-line bg-tint p-4 font-mono text-[13px]">
                {grade.rawReport}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
