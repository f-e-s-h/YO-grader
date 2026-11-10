import { useState, useMemo, useRef } from 'react';
import { GradedExam, MistakeReviewItem, PostExamActionPlan, TaskResult } from '../types';
import { SKILL_LABELS } from '../constants/skills';
import { groupTasksByYtlSections } from '../utils/ytlSections';
import { getRootProblemNumber } from '../utils/examStructure';
import { LatexText } from './LatexText';
import { PostExamPlanCard } from './PostExamPlanCard';
import {
  CheckCircle,
  AlertTriangle,
  XCircle,
  Clock,
  Sparkles,
  Loader2,
  ChevronDown,
  ChevronUp,
  ArrowLeft,
  BookOpen,
  Info,
  RotateCcw,
  Check,
  Edit3,
  Lightbulb,
} from 'lucide-react';

interface ExamResultViewProps {
  exam: GradedExam;
  onBackToExams: () => void;
  onGradeAnother: () => void;
  onReviseTask?: (
    taskId: string,
    subject: 'math' | 'physics',
    examKey?: string,
    examId?: string,
    examTitle?: string
  ) => void;
  onOpenHints?: (
    taskId: string,
    subject: 'math' | 'physics',
    examKey?: string,
    examId?: string,
    examTitle?: string
  ) => void;
}

export function ExamResultView({
  exam,
  onBackToExams,
  onGradeAnother,
  onReviseTask,
  onOpenHints,
}: ExamResultViewProps) {
  const [reviews, setReviews] = useState<MistakeReviewItem[] | null>(exam.reviews || null);
  const [actionPlan, setActionPlan] = useState<PostExamActionPlan | null>(exam.actionPlan || null);
  const [isReviewing, setIsReviewing] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [showDebugJson, setShowDebugJson] = useState(false);
  const [showFullReport, setShowFullReport] = useState(false);

  // Auto-graded Section state (e.g. Physics OSA 1 multiple choice)
  const isPhysics = exam.exam.subject === 'physics';
  const examSession = useMemo(
    () => ({ year: exam.exam.year, season: exam.exam.season }),
    [exam.exam.year, exam.exam.season]
  );
  // Until the user enters the Part 1 score, use what the grading found for task 1 (if anything),
  // so this view and the exam list show the same total.
  const gradedPartOneScore = isPhysics
    ? (exam.tasks || [])
        .filter((t) => getRootProblemNumber(t.taskId) === 1)
        .reduce((sum, t) => sum + (t.score || 0), 0)
    : 0;
  const [autoGradedScore, setAutoGradedScore] = useState<number>(
    exam.autoGradedSection?.score ?? gradedPartOneScore
  );
  const [autoGradedMax, setAutoGradedMax] = useState<number>(
    exam.autoGradedSection?.maxScore ?? (isPhysics ? 20 : 0)
  );
  const [isSavingAutoGrade, setIsSavingAutoGrade] = useState(false);
  const [autoGradeSaveSuccess, setAutoGradeSaveSuccess] = useState(false);
  const saveTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  // Effective pre-graded/auto-graded values
  const effectiveAutoScore = isPhysics || autoGradedMax > 0 ? (Number(autoGradedScore) || 0) : 0;
  const effectiveAutoMax = isPhysics || autoGradedMax > 0 ? (Number(autoGradedMax) || 20) : 0;

  // Group tasks deterministically by official YTL sections (13 tasks for Math, 11 tasks for Physics)
  const ytlSections = useMemo(() => {
    return groupTasksByYtlSections(
      exam.exam.subject,
      exam.tasks || [],
      isPhysics || autoGradedMax > 0
        ? { score: effectiveAutoScore, maxScore: effectiveAutoMax }
        : undefined,
      examSession
    );
  }, [exam.exam.subject, exam.tasks, effectiveAutoScore, effectiveAutoMax, isPhysics, autoGradedMax, examSession]);

  // Total score calculated strictly under official YTL section rules and quotas
  const totalScore = useMemo(() => {
    return ytlSections.reduce((sum, sec) => sum + sec.earnedScore, 0);
  }, [ytlSections]);

  const totalMax = useMemo(() => {
    return ytlSections.reduce((sum, sec) => sum + sec.maxScore, 0);
  }, [ytlSections]);

  const totalPercentage = totalMax > 0 ? Math.round((totalScore / totalMax) * 100) : 0;

  const aiTasksEarned = useMemo(() => {
    return ytlSections
      .filter((s) => !s.isAutoGraded)
      .reduce((sum, s) => sum + s.earnedScore, 0);
  }, [ytlSections]);

  // Persist auto-graded score changes to server
  const handleAutoScoreChange = (newScoreStr: string, newMaxStr: string) => {
    const newScore = Math.max(0, parseInt(newScoreStr, 10) || 0);
    const newMax = Math.max(1, parseInt(newMaxStr, 10) || (isPhysics ? 20 : 20));

    setAutoGradedScore(newScore);
    setAutoGradedMax(newMax);

    if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);
    saveTimeoutRef.current = setTimeout(async () => {
      setIsSavingAutoGrade(true);
      try {
        const sectionsAfterChange = groupTasksByYtlSections(
          exam.exam.subject,
          exam.tasks || [],
          { score: newScore, maxScore: newMax },
          examSession
        );
        const updatedTotal = sectionsAfterChange.reduce((sum, s) => sum + s.earnedScore, 0);
        const updatedMax = sectionsAfterChange.reduce((sum, s) => sum + s.maxScore, 0);
        const updatedPercentage = updatedMax > 0 ? Math.round((updatedTotal / updatedMax) * 100) : 0;

        const payload = {
          autoGradedSection: {
            score: newScore,
            maxScore: newMax,
            title: isPhysics ? 'OSA 1 (Monivalinta & peruskäsitteet)' : 'Monivalinta / Esitarkistettu osio',
          },
          exam: {
            ...exam.exam,
            score: updatedTotal,
            maxScore: updatedMax,
            percentage: updatedPercentage,
          },
        };

        const res = await fetch(`/api/exams/${exam.id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });

        if (res.ok) {
          setAutoGradeSaveSuccess(true);
          setTimeout(() => setAutoGradeSaveSuccess(false), 2500);
        }
      } catch (err) {
        console.error('Failed to update pre-graded points on server:', err);
      } finally {
        setIsSavingAutoGrade(false);
      }
    }, 600);
  };

  const incorrectOrIncompleteTasks = (exam.tasks || []).filter(
    (t) =>
      t.result === 'partially_correct' ||
      t.result === 'incorrect' ||
      t.status === 'incomplete' ||
      (t.errors && t.errors.length > 0)
  );

  const handleReviewMistakes = async () => {
    setIsReviewing(true);
    setReviewError(null);

    try {
      const res = await fetch('/api/review-mistakes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          examId: exam.id,
          incorrectTasks: incorrectOrIncompleteTasks,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to review mistakes.');
      }

      setReviews(data.reviews);
      if (data.actionPlan) {
        setActionPlan(data.actionPlan);
      }
    } catch (err: any) {
      setReviewError(err.message || 'Error occurred while reviewing mistakes.');
    } finally {
      setIsReviewing(false);
    }
  };

  const getResultBadge = (result: TaskResult, status: string) => {
    if (status === 'not_attempted') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-zinc-100 text-zinc-600 border border-zinc-200">
          <Clock className="w-3 h-3" /> Not Attempted
        </span>
      );
    }

    switch (result) {
      case 'correct':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800 border border-emerald-200">
            <CheckCircle className="w-3 h-3 text-emerald-600" /> Correct
          </span>
        );
      case 'partially_correct':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-100 text-amber-800 border border-amber-200">
            <AlertTriangle className="w-3 h-3 text-amber-600" /> Partially Correct
          </span>
        );
      case 'incorrect':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-rose-100 text-rose-800 border border-rose-200">
            <XCircle className="w-3 h-3 text-rose-600" /> Incorrect
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-zinc-100 text-zinc-600">
            {status}
          </span>
        );
    }
  };

  const getSkillPerformanceBadge = (performance: 'strong' | 'adequate' | 'weak') => {
    switch (performance) {
      case 'strong':
        return 'bg-emerald-50 text-emerald-700 border-emerald-200';
      case 'adequate':
        return 'bg-amber-50 text-amber-700 border-amber-200';
      case 'weak':
        return 'bg-rose-50 text-rose-700 border-rose-200';
      default:
        return 'bg-zinc-100 text-zinc-700 border-zinc-200';
    }
  };

  return (
    <div className="max-w-4xl mx-auto py-8 px-4 sm:px-6 space-y-6">
      {/* Back button and header */}
      <div className="flex items-center justify-between">
        <button
          onClick={onBackToExams}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-600 hover:text-zinc-900 transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Back to Exams
        </button>

        <button
          onClick={onGradeAnother}
          className="text-xs font-semibold text-zinc-900 hover:underline"
        >
          + Grade Another Exam
        </button>
      </div>

      {/* Low Confidence warning if applicable */}
      {exam.lowConfidence && (
        <div className="p-4 bg-amber-50 border border-amber-300 rounded-lg text-sm text-amber-900 flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Parts of this result need a manual check</p>
            <p className="text-xs text-amber-800 mt-0.5">
              {exam.lowConfidenceReason ||
                'Portions of the student submission were difficult to read or partially blurry. The grading did not invent missing steps.'}
            </p>
          </div>
        </div>
      )}

      {/* Summary Score Card */}
      <div className="bg-white border border-zinc-200 rounded-xl p-6 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <span className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
              {exam.exam.subject === 'math' ? 'Long Mathematics (Pitkä matematiikka)' : 'Physics (Fysiikka)'}
            </span>
            <h2 className="text-xl font-bold text-zinc-900 capitalize">
              {exam.exam.season} {exam.exam.year} Examination
            </h2>
            <p className="text-xs text-zinc-500 mt-0.5">
              Graded on {new Date(exam.createdAt).toLocaleDateString()} at{' '}
              {new Date(exam.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            </p>
            {exam.grading && (
              <p className="text-[11px] text-zinc-500 mt-0.5">
                {exam.grading.model}
                {exam.grading.runs > 1 ? ` · ${exam.grading.runs} grading runs` : ''} · {exam.grading.durationSeconds} s ·
                about ${exam.grading.estimatedCostUsd.toFixed(3)}
              </p>
            )}
            {(isPhysics || autoGradedMax > 0) && (
              <p className="text-[11px] text-zinc-500 mt-1 font-medium">
                Avoin tekoälytarkistus: <span className="font-semibold text-zinc-800">{aiTasksEarned} p</span> · OSA 1 (monivalinta): <span className="font-semibold text-zinc-800">{effectiveAutoScore} / {effectiveAutoMax} p</span>
              </p>
            )}
          </div>

          <div className="flex items-center gap-6 sm:text-right">
            <div>
              <p className="text-xs font-medium uppercase tracking-wider text-zinc-500">Total Score</p>
              <p className="text-3xl font-extrabold text-zinc-900">
                {totalScore}{' '}
                <span className="text-lg font-medium text-zinc-400">/ {totalMax}</span>
              </p>
            </div>

            <div className="border-l border-zinc-200 pl-6">
              <p className="text-xs font-medium uppercase tracking-wider text-zinc-500">Percentage</p>
              <p
                className={`text-3xl font-extrabold ${
                  totalPercentage >= 80
                    ? 'text-emerald-600'
                    : totalPercentage >= 50
                    ? 'text-amber-600'
                    : 'text-rose-600'
                }`}
              >
                {totalPercentage}%
              </p>
            </div>
          </div>
        </div>

        {/* Progress Bar */}
        <div className="mt-6 w-full bg-zinc-100 rounded-full h-2.5 overflow-hidden">
          <div
            className={`h-2.5 rounded-full transition-all duration-500 ${
              totalPercentage >= 80
                ? 'bg-emerald-500'
                : totalPercentage >= 50
                ? 'bg-amber-500'
                : 'bg-rose-500'
            }`}
            style={{ width: `${Math.min(100, Math.max(0, totalPercentage))}%` }}
          />
        </div>

        {/* Post-Exam Study Action: Review Mistakes */}
        <div className="mt-6 pt-5 border-t border-zinc-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <p className="text-sm font-semibold text-zinc-900">Post-Exam Study Analysis</p>
            <p className="text-xs text-zinc-500">
              Generate detailed step-by-step breakdown of mistakes without changing the official score.
            </p>
          </div>

          <button
            id="btn-review-mistakes"
            onClick={handleReviewMistakes}
            disabled={isReviewing || incorrectOrIncompleteTasks.length === 0}
            className="px-4 py-2 bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-semibold rounded-lg shadow-xs flex items-center gap-1.5 transition-colors disabled:opacity-40 disabled:cursor-not-allowed shrink-0"
          >
            {isReviewing ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Analyzing Mistakes...</span>
              </>
            ) : (
              <>
                <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                <span>Review Mistakes ({incorrectOrIncompleteTasks.length})</span>
              </>
            )}
          </button>
        </div>

        {reviewError && (
          <div className="mt-3 p-3 bg-rose-50 border border-rose-200 rounded-md text-xs text-rose-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
              <span>{reviewError}</span>
            </div>
            <button
              onClick={handleReviewMistakes}
              disabled={isReviewing}
              className="px-2.5 py-1 bg-rose-600 hover:bg-rose-700 text-white rounded font-medium text-xs shrink-0 transition-colors flex items-center gap-1 self-start sm:self-auto cursor-pointer disabled:opacity-50"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Retry</span>
            </button>
          </div>
        )}
      </div>

      {/* Review Mistakes Section */}
      {reviews && reviews.length > 0 && (
        <div className="bg-amber-50/70 border border-amber-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-amber-700" />
            <h3 className="text-sm font-bold text-amber-950 uppercase tracking-wide">
              Mistake Reviews & Takeaways ({reviews.length} tasks analyzed)
            </h3>
          </div>

          <div className="space-y-3">
            {reviews.map((rev, idx) => (
              <div key={idx} className="bg-white border border-amber-200 rounded-lg p-4 space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-zinc-900 text-sm">Task {rev.taskId}</span>
                  <span className="px-2 py-0.5 bg-amber-100 text-amber-800 rounded font-medium">
                    Skill: {rev.underlyingSkill}
                  </span>
                </div>

                <div>
                  <p className="font-semibold text-rose-800">What went wrong / was left incomplete:</p>
                  <LatexText content={rev.studentMistake} className="text-zinc-700 mt-0.5 block leading-relaxed" as="div" />
                </div>

                <div>
                  <p className="font-semibold text-emerald-800">Official Correct Solution:</p>
                  <LatexText content={rev.correctSolution} className="text-zinc-700 mt-0.5 block leading-relaxed" as="div" />
                </div>

                <div className="pt-2 border-t border-zinc-100 flex items-start gap-1.5 text-amber-900 font-medium bg-amber-50/50 p-2 rounded">
                  <Info className="w-3.5 h-3.5 text-amber-700 shrink-0 mt-0.5" />
                  <div className="min-w-0 flex-1">
                    <span className="font-semibold mr-1">Key Takeaway:</span>
                    <LatexText content={rev.conciseTakeaway} className="inline" as="span" />
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* 24-Hour Post-Exam Remediation Protocol */}
          {actionPlan && (
            <div className="pt-2">
              <PostExamPlanCard plan={actionPlan} subject={exam.exam.subject} />
            </div>
          )}
        </div>
      )}

      {/* Graded Tasks List Structured by Official YTL Sections (A, B1, B2 or OSA 1, OSA 2, OSA 3) */}
      <div className="space-y-6">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div>
            <h3 className="text-base font-bold text-zinc-900">
              Exam Sections & Graded Tasks ({exam.tasks?.length || 0})
            </h3>
            <span className="text-xs text-zinc-500">
              Official Finnish YTL matriculation examination structure (120-point scale)
            </span>
          </div>

          {exam.rawReport && (
            <button
              type="button"
              onClick={() => setShowFullReport(!showFullReport)}
              className="text-xs font-semibold px-3 py-1.5 rounded-lg border border-zinc-200 bg-white hover:bg-zinc-50 text-zinc-700 flex items-center gap-1.5 transition-colors shadow-2xs cursor-pointer"
            >
              <BookOpen className="w-3.5 h-3.5 text-zinc-500" />
              <span>{showFullReport ? 'Hide Full Report' : 'View Full Report (Markdown & Math)'}</span>
            </button>
          )}
        </div>

        {/* Full Markdown Report with LaTeX if toggled */}
        {showFullReport && exam.rawReport && (
          <div className="bg-white border border-zinc-200 rounded-xl p-6 shadow-xs text-xs text-zinc-800 leading-relaxed max-h-[500px] overflow-y-auto">
            <LatexText content={exam.rawReport} as="div" className="space-y-2 whitespace-pre-wrap font-sans" />
          </div>
        )}

        {/* YTL Sections Loop */}
        <div className="space-y-8">
          {ytlSections.map((section) => (
            <div key={section.id} id={`section-${section.id}`} className="space-y-3">
              {/* Section Header */}
              <div className="bg-zinc-100/80 border border-zinc-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-2xs">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-extrabold text-zinc-900 text-base tracking-tight">
                      {section.title}
                    </span>
                    <span className="text-xs font-bold px-2 py-0.5 rounded bg-white text-zinc-800 border border-zinc-200 shadow-2xs">
                      {section.rangeText}
                    </span>
                    <span className="text-xs font-semibold text-zinc-600">
                      • {section.subtitle}
                    </span>
                  </div>
                  <p className="text-[11px] text-zinc-500 mt-1">
                    {section.taskQuotaText}
                  </p>
                </div>

                <div className="flex items-center gap-2.5 shrink-0 self-start sm:self-auto">
                  <span className="text-[11px] font-medium px-2.5 py-1 rounded-full bg-white text-zinc-700 border border-zinc-200 shadow-2xs">
                    {section.toolPolicyBadge}
                  </span>
                  <span className="text-xs font-extrabold font-mono px-3 py-1 rounded-lg bg-zinc-900 text-white shadow-2xs">
                    {section.earnedScore} / {section.maxScore} p
                  </span>
                </div>
              </div>

              {/* Surplus Notice if candidate answered more tasks than official quota */}
              {section.surplusNotice && (
                <div className="flex items-start gap-2.5 p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900 shadow-2xs">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <span className="font-medium">{section.surplusNotice}</span>
                </div>
              )}

              {/* Dedicated Auto-Graded / Pre-Graded Interactive Card (e.g. Physics OSA 1) */}
              {section.isAutoGraded ? (
                <div className="bg-white border border-zinc-200 rounded-xl p-5 shadow-xs space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-zinc-900 text-sm">
                          Monivalinta ja peruskäsitteet (Abitti)
                        </span>
                        <span className="text-[10px] font-semibold uppercase px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                          Automaattitarkistus
                        </span>
                      </div>
                      <p className="text-xs text-zinc-500 leading-relaxed max-w-xl">
                        Abitti-koejärjestelmä tarkistaa Osa 1 monivalinnat heti koetilaisuuden päätteeksi. Syötä saavuttamasi pistemäärä tähän, niin se lasketaan automaattisesti mukaan kokeen kokonaispisteisiin (/120 p).
                      </p>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <div className="flex items-center gap-2 bg-zinc-50 border border-zinc-300 rounded-lg p-2 px-3 shadow-2xs">
                        <label htmlFor="input-osa1-score" className="text-xs font-semibold text-zinc-700">
                          Pisteet:
                        </label>
                        <input
                          id="input-osa1-score"
                          type="number"
                          min={0}
                          max={autoGradedMax}
                          value={autoGradedScore}
                          onChange={(e) => handleAutoScoreChange(e.target.value, autoGradedMax.toString())}
                          className="w-14 text-center text-sm font-bold font-mono bg-white border border-zinc-300 rounded px-1.5 py-1 text-zinc-900 focus:outline-none focus:ring-2 focus:ring-zinc-900"
                          title="Syötä Osa 1 pisteesi"
                        />
                        <span className="text-xs font-bold text-zinc-400">/</span>
                        <input
                          id="input-osa1-max"
                          type="number"
                          min={1}
                          max={120}
                          value={autoGradedMax}
                          onChange={(e) => handleAutoScoreChange(autoGradedScore.toString(), e.target.value)}
                          className="w-12 text-center text-xs font-mono bg-transparent border-b border-zinc-300 text-zinc-600 focus:outline-none focus:border-zinc-900"
                          title="Maksimipisteet (oletus 20 p)"
                        />
                        <span className="text-xs font-bold text-zinc-700">p</span>
                      </div>

                      {isSavingAutoGrade ? (
                        <span className="text-[11px] text-zinc-400 flex items-center gap-1">
                          <Loader2 className="w-3.5 h-3.5 animate-spin" /> Tallennetaan...
                        </span>
                      ) : autoGradeSaveSuccess ? (
                        <span className="text-[11px] text-emerald-600 font-semibold flex items-center gap-1">
                          <Check className="w-3.5 h-3.5" /> Tallennettu
                        </span>
                      ) : null}
                    </div>
                  </div>
                </div>
              ) : (
                /* Graded Tasks in this Section */
                <div className="space-y-3">
                  {section.tasks.length === 0 ? (
                    <div className="p-4 rounded-xl border border-dashed border-zinc-200 text-center text-xs text-zinc-400 bg-zinc-50/50">
                      Ei arvioituja tehtäviä tässä osiossa (valinnaiset tehtävät jätetty vastaamatta).
                    </div>
                  ) : (
                    section.tasks.map((task) => (
                      <div
                        key={task.taskId}
                        id={`task-card-${task.taskId}`}
                        className="bg-white border border-zinc-200 rounded-xl p-5 shadow-xs space-y-3"
                      >
                        <div className="flex items-center justify-between flex-wrap gap-2">
                          <div className="flex items-center gap-3">
                            <span className="font-bold text-zinc-900 text-base">
                              Task {task.taskId}
                            </span>
                            {getResultBadge(task.result, task.status)}
                          </div>

                          <div className="flex items-center gap-2 font-mono text-sm font-semibold">
                            <span
                              className={
                                task.score === task.maxScore
                                  ? 'text-emerald-700'
                                  : task.score > 0
                                  ? 'text-amber-700'
                                  : 'text-zinc-500'
                              }
                            >
                              {task.score}
                            </span>
                            <span className="text-zinc-400">/</span>
                            <span className="text-zinc-600">{task.maxScore || 12}</span>
                          </div>
                        </div>

                        {/* Concise Grading Explanation */}
                        {task.gradingExplanation && (
                          <div className="text-xs text-zinc-700 bg-zinc-50 p-3 rounded-md border border-zinc-200/70 leading-relaxed">
                            <span className="font-semibold text-zinc-900 block mb-1">
                              YTL Assessment Criteria & Notes:
                            </span>
                            <LatexText content={task.gradingExplanation} as="div" className="space-y-1" />
                          </div>
                        )}

                        {/* Why this result should be checked by hand */}
                        {task.reviewReasons && task.reviewReasons.length > 0 && (
                          <div className="text-xs bg-amber-50 border border-amber-200 text-amber-900 p-3 rounded-md flex items-start gap-2">
                            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                            <div>
                              <span className="font-semibold block">Check this task by hand</span>
                              <ul className="list-disc list-inside space-y-0.5 mt-0.5">
                                {task.reviewReasons.map((reason, i) => (
                                  <li key={i}>
                                    <LatexText content={reason} as="span" />
                                  </li>
                                ))}
                              </ul>
                            </div>
                          </div>
                        )}

                        {/* Points per scoring item of the official criteria */}
                        {task.criteria && task.criteria.length > 0 && (
                          <div className="space-y-1.5 pt-1">
                            <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-600">
                              Scoring items ({task.criteria.length}):
                            </p>
                            <ul className="space-y-1">
                              {task.criteria.map((c, i) => (
                                <li
                                  key={i}
                                  className="text-xs flex items-start gap-2 border border-zinc-200 bg-white p-2 rounded"
                                >
                                  <span
                                    className={`font-bold font-mono shrink-0 ${
                                      c.awardedPoints === c.maxPoints
                                        ? 'text-emerald-700'
                                        : c.awardedPoints > 0
                                        ? 'text-amber-700'
                                        : 'text-rose-700'
                                    }`}
                                  >
                                    {c.awardedPoints}/{c.maxPoints}
                                  </span>
                                  <div className="min-w-0 flex-1">
                                    <LatexText content={c.description} as="span" className="font-medium text-zinc-900" />
                                    {c.comment && (
                                      <LatexText content={c.comment} as="div" className="text-zinc-600 mt-0.5" />
                                    )}
                                  </div>
                                </li>
                              ))}
                              {(task.adjustments || []).map((a, i) => (
                                <li
                                  key={`adj-${i}`}
                                  className="text-xs flex items-start gap-2 border border-zinc-200 bg-zinc-50 p-2 rounded"
                                >
                                  <span className="font-bold font-mono shrink-0 text-rose-700">
                                    {a.points > 0 ? '+' : ''}
                                    {a.points}
                                  </span>
                                  <LatexText content={a.reason} as="span" className="min-w-0 flex-1 text-zinc-800" />
                                </li>
                              ))}
                            </ul>
                            {task.runScores && task.runScores.length > 1 && (
                              <p className="text-[11px] text-zinc-500">
                                Independent grading runs: {task.runScores.join(', ')} p
                              </p>
                            )}
                          </div>
                        )}

                        {task.correctApproach && (
                          <div className="text-xs text-zinc-700 leading-relaxed">
                            <span className="font-semibold text-zinc-900 block mb-0.5">Correct approach:</span>
                            <LatexText content={task.correctApproach} as="div" />
                          </div>
                        )}

                        {/* Deductions & Errors */}
                        {task.errors && task.errors.length > 0 && (
                          <div className="space-y-1.5 pt-1">
                            <p className="text-[11px] font-semibold uppercase tracking-wider text-rose-700">
                              Deductions & Mistakes ({task.errors.length}):
                            </p>
                            <div className="space-y-1">
                              {task.errors.map((err, i) => (
                                <div
                                  key={i}
                                  className="text-xs flex items-start gap-2 bg-rose-50/80 border border-rose-200 text-rose-900 p-2 rounded"
                                >
                                  <span className="font-bold text-rose-700 shrink-0">
                                    -{err.pointsLost}p
                                  </span>
                                  <div className="min-w-0 flex-1">
                                    <span className="font-medium text-rose-950 uppercase text-[10px] tracking-wide block">
                                      {err.category.replace(/_/g, ' ')}
                                    </span>
                                    <LatexText content={err.description} as="span" />
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* Skill Tags */}
                        {task.skills && task.skills.length > 0 && (
                          <div className="pt-2 border-t border-zinc-100 flex items-center flex-wrap gap-1.5">
                            <span className="text-[11px] font-medium text-zinc-500 mr-1">Skills:</span>
                            {task.skills.map((s, i) => (
                              <span
                                key={i}
                                className={`text-[11px] font-medium px-2 py-0.5 rounded-md border ${getSkillPerformanceBadge(
                                  s.performance
                                )}`}
                                title={`Observed performance: ${s.performance}`}
                              >
                                {SKILL_LABELS[s.skill] || s.skill} ·{' '}
                                <span className="capitalize">{s.performance}</span>
                              </span>
                            ))}
                          </div>
                        )}

                        {task.score < (task.maxScore || 12) && (
                          <div className="pt-2 border-t border-zinc-100 flex items-center justify-end gap-2 flex-wrap">
                            {onOpenHints && (
                              <button
                                type="button"
                                onClick={() =>
                                  onOpenHints(
                                    task.taskId,
                                    exam.exam.subject,
                                    `${exam.exam.subject}_${exam.exam.year}_${exam.exam.season}`,
                                    exam.id,
                                    `${exam.exam.subject === 'math' ? 'Pitkä matematiikka' : 'Fysiikka'} ${exam.exam.year} (${exam.exam.season})`
                                  )
                                }
                                className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 hover:text-emerald-900 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 px-3 py-1.5 rounded-lg transition-colors"
                              >
                                <Lightbulb className="w-3.5 h-3.5 text-emerald-600" />
                                Get Hints (Vinkit)
                              </button>
                            )}
                            {onReviseTask && (
                              <button
                                type="button"
                                onClick={() =>
                                  onReviseTask(
                                    task.taskId,
                                    exam.exam.subject,
                                    `${exam.exam.subject}_${exam.exam.year}_${exam.exam.season}`,
                                    exam.id,
                                    `${exam.exam.subject === 'math' ? 'Pitkä matematiikka' : 'Fysiikka'} ${exam.exam.year} (${exam.exam.season})`
                                  )
                                }
                                className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-700 hover:text-indigo-900 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 px-3 py-1.5 rounded-lg transition-colors"
                              >
                                <Sparkles className="w-3.5 h-3.5 text-indigo-600" />
                                Redo & Grade in Revision Tab
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Debug JSON Accordion (per prompt: "Do not display the raw JSON unless there is a debugging section.") */}
      <div className="pt-4 border-t border-zinc-200">
        <button
          type="button"
          onClick={() => setShowDebugJson(!showDebugJson)}
          className="text-xs text-zinc-500 hover:text-zinc-800 flex items-center gap-1 font-medium transition-colors"
        >
          {showDebugJson ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          <span>{showDebugJson ? 'Hide Debug JSON' : 'Show Debug JSON'}</span>
        </button>

        {showDebugJson && (
          <div className="mt-2 p-4 bg-zinc-900 text-zinc-100 rounded-lg text-xs font-mono overflow-x-auto max-h-96">
            <pre>{JSON.stringify(exam, null, 2)}</pre>
          </div>
        )}
      </div>
    </div>
  );
}
