import React, { useState, useEffect, useRef } from 'react';
import {
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  HelpCircle,
  Clock,
  RotateCcw,
  BookOpen,
  ArrowRight,
  Trash2,
  ExternalLink,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { FileUploadBox } from './FileUploadBox';
import { LatexText } from './LatexText';
import { RevisionGradingResult, GradedRevisionTask, RevisionCriterionItem } from '../types';

interface RevisionGraderProps {
  onGradingComplete?: (result: RevisionGradingResult) => void;
  onRevisionDeleted?: (id: string) => void;
  initialTaskHint?: string;
  initialSubject?: 'math' | 'physics';
  initialExamKey?: string;
  initialExamId?: string;
  initialExamTitle?: string;
}

const MAX_FILE_SIZE_BYTES = 28 * 1024 * 1024; // 28MB

export function RevisionGrader({
  onGradingComplete,
  onRevisionDeleted,
  initialTaskHint,
  initialSubject,
  initialExamKey,
  initialExamId,
  initialExamTitle,
}: RevisionGraderProps) {
  // Form inputs
  const [studentFile, setStudentFile] = useState<File | null>(null);
  const [hvpFile, setHvpFile] = useState<File | null>(null);
  const [taskNumberHint, setTaskNumberHint] = useState<string>(initialTaskHint || '');
  const [subject, setSubject] = useState<'auto' | 'math' | 'physics'>(initialSubject || 'auto');

  // Pre-warmed / Cached reference criteria state
  const [hasCachedReference, setHasCachedReference] = useState<boolean>(false);
  const [cachedExamTitle, setCachedExamTitle] = useState<string | null>(initialExamTitle || null);

  // Job & UI state
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [jobId, setJobId] = useState<string | null>(null);
  const [jobStage, setJobStage] = useState<string>('');
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [validationErrors, setValidationErrors] = useState<Record<string, string>>({});

  // Active result & past history
  const [currentResult, setCurrentResult] = useState<RevisionGradingResult | null>(null);
  const [pastRevisions, setPastRevisions] = useState<RevisionGradingResult[]>([]);
  const [isLoadingPast, setIsLoadingPast] = useState(false);
  const [showRawReport, setShowRawReport] = useState(false);

  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const pollIntervalRef = useRef<NodeJS.Timeout | null>(null);

  // Load past revisions on mount
  useEffect(() => {
    fetchPastRevisions();
  }, []);

  // Check if authoritative YTL criteria is pre-warmed / cached for this exam/subject
  useEffect(() => {
    const checkCache = async () => {
      try {
        const query = new URLSearchParams();
        if (initialExamKey) query.set('examKey', initialExamKey);
        if (initialExamId) query.set('examId', initialExamId);
        if (subject !== 'auto') query.set('subject', subject);

        const res = await fetch(`/api/reference-status?${query.toString()}`);
        const data = await res.json();
        if (data.success && data.hasCachedReference) {
          setHasCachedReference(true);
          if (initialExamTitle) setCachedExamTitle(initialExamTitle);
        }
      } catch (err) {
        console.warn('Failed to check reference status:', err);
      }
    };
    checkCache();
  }, [initialExamKey, initialExamId, subject, initialExamTitle]);

  const fetchPastRevisions = async () => {
    try {
      setIsLoadingPast(true);
      const res = await fetch('/api/revisions');
      const data = await res.json();
      if (data.success && Array.isArray(data.revisions)) {
        setPastRevisions(data.revisions);
      }
    } catch (err) {
      console.error('Failed to fetch past revisions:', err);
    } finally {
      setIsLoadingPast(false);
    }
  };

  // Timer effect for job polling
  useEffect(() => {
    if (isSubmitting) {
      timerRef.current = setInterval(() => {
        setElapsedSeconds((prev) => prev + 1);
      }, 1000);
    } else {
      if (timerRef.current) clearInterval(timerRef.current);
    }
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [isSubmitting]);

  // Poller effect for active jobId
  useEffect(() => {
    if (!jobId || !isSubmitting) return;

    pollIntervalRef.current = setInterval(async () => {
      try {
        const res = await fetch(`/api/grade-revision/status/${jobId}`);
        if (res.status === 404) {
          // Job registry is in server memory; a restart loses the job.
          if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);
          setIsSubmitting(false);
          setJobId(null);
          setErrorMessage('The grading job was lost because the server restarted. Please submit again.');
          return;
        }
        const data = await res.json();

        if (data.stage) {
          setJobStage(data.stage);
        }

        if (data.status === 'completed' && data.revision) {
          if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);
          setIsSubmitting(false);
          setJobId(null);
          setCurrentResult(data.revision);
          fetchPastRevisions();
          if (onGradingComplete) {
            onGradingComplete(data.revision);
          }
        } else if (data.status === 'failed') {
          if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);
          setIsSubmitting(false);
          setJobId(null);
          setErrorMessage(data.error || 'Revision grading failed. Please try again.');
        }
      } catch (err) {
        console.warn('Polling error:', err);
      }
    }, 2000);

    return () => {
      if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);
    };
  }, [jobId, isSubmitting, onGradingComplete]);

  // Validate form
  const validateForm = () => {
    const errors: Record<string, string> = {};

    if (!studentFile) {
      errors.studentFile = "Please upload the student's redone solution (PDF or image).";
    } else if (studentFile.size > MAX_FILE_SIZE_BYTES) {
      errors.studentFile = `File size exceeds 28MB limit (${(studentFile.size / (1024 * 1024)).toFixed(1)}MB). Please compress before uploading.`;
    }

    if (!hvpFile && !hasCachedReference) {
      errors.hvpFile = 'Please upload the official YTL HVP (Hyvän vastauksen piirteet) PDF, or select an exam with pre-warmed criteria.';
    } else if (hvpFile && hvpFile.size > MAX_FILE_SIZE_BYTES) {
      errors.hvpFile = `File size exceeds 28MB limit (${(hvpFile.size / (1024 * 1024)).toFixed(1)}MB). Please compress before uploading.`;
    }

    setValidationErrors(errors);
    return Object.keys(errors).length === 0;
  };

  // Submit grading job
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateForm()) return;

    setIsSubmitting(true);
    setErrorMessage(null);
    setElapsedSeconds(0);
    setJobStage(
      hasCachedReference && !hvpFile
        ? 'Using the stored assessment criteria...'
        : 'Preparing the documents...'
    );

    const formData = new FormData();
    formData.append('studentSubmissionFile', studentFile!);
    if (hvpFile) {
      formData.append('hvpPdf', hvpFile);
    }
    if (initialExamKey) {
      formData.append('examKey', initialExamKey);
    }
    if (initialExamId) {
      formData.append('examId', initialExamId);
    }
    if (taskNumberHint.trim()) {
      formData.append('taskNumberHint', taskNumberHint.trim());
    }
    if (subject !== 'auto') {
      formData.append('subject', subject);
    }

    try {
      const response = await fetch('/api/grade-revision', {
        method: 'POST',
        body: formData,
      });

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.error || 'Failed to submit revision grading job.');
      }

      setJobId(data.jobId);
    } catch (err: any) {
      setIsSubmitting(false);
      setErrorMessage(err.message || 'An error occurred during submission.');
    }
  };

  // Load sample demo revision
  const handleLoadDemo = async (demoSubject: 'math' | 'physics', taskNum: string) => {
    setIsSubmitting(true);
    setErrorMessage(null);
    setElapsedSeconds(0);
    setJobStage('Loading verified YTL revision criteria and sample solution...');

    try {
      const response = await fetch('/api/grade-revision-demo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ subject: demoSubject, taskNumber: taskNum }),
      });

      const data = await response.json();
      if (!response.ok || !data.success) {
        throw new Error(data.error || 'Failed to load demo revision.');
      }

      setTimeout(() => {
        setIsSubmitting(false);
        setCurrentResult(data.revision);
        fetchPastRevisions();
        if (onGradingComplete) {
          onGradingComplete(data.revision);
        }
      }, 900);
    } catch (err: any) {
      setIsSubmitting(false);
      setErrorMessage(err.message || 'Failed to load demo revision.');
    }
  };

  const handleDeleteRevision = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      const res = await fetch(`/api/revisions/${id}`, { method: 'DELETE' });
      if (res.ok) {
        setPastRevisions((prev) => prev.filter((r) => r.id !== id));
        if (currentResult?.id === id) {
          setCurrentResult(null);
        }
        if (onRevisionDeleted) {
          onRevisionDeleted(id);
        }
      }
    } catch (err) {
      console.error('Failed to delete revision:', err);
    }
  };

  const resetForm = () => {
    setStudentFile(null);
    setHvpFile(null);
    setTaskNumberHint('');
    setSubject('auto');
    setCurrentResult(null);
    setErrorMessage(null);
    setValidationErrors({});
  };

  return (
    <div className="max-w-5xl mx-auto space-y-8">
      {/* Header */}
      <div>
        <div className="flex items-center gap-2 text-xs font-semibold text-indigo-700 uppercase tracking-wider mb-1">
          <Sparkles className="w-3.5 h-3.5" />
          <span>Formative Practice & Drill</span>
        </div>
        <h2 className="text-2xl font-bold text-zinc-900 tracking-tight">
          Problem Revision Grader
        </h2>
        <p className="text-sm text-zinc-600 mt-1 max-w-3xl">
          Got a problem wrong and redid it? Grade singular or batch revision tasks directly against the
          official YTL <span className="font-semibold text-zinc-800">Hyvän vastauksen piirteet (HVP)</span> assessment
          rubric without needing a full 120-point exam submission.
        </p>
      </div>

      {/* If result is ready, show active result */}
      {currentResult ? (
        <div className="space-y-6">
          {/* Back/Action Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 p-4 bg-zinc-50 border border-zinc-200 rounded-xl">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={resetForm}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-zinc-700 bg-white border border-zinc-300 rounded-lg hover:bg-zinc-100 transition-colors shadow-sm"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Grade Another Revision
              </button>
              <span className="text-xs text-zinc-400">|</span>
              <span className="text-xs text-zinc-600">
                Graded at {new Date(currentResult.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowRawReport(!showRawReport)}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-zinc-600 hover:text-zinc-900 bg-white border border-zinc-200 rounded-lg"
              >
                {showRawReport ? 'Hide Detailed Assessor Notes' : 'Show Detailed Assessor Notes'}
                {showRawReport ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>

          {/* Revision Result Card */}
          <div className="bg-white border border-zinc-200 rounded-xl shadow-sm overflow-hidden">
            {/* Top Score Banner */}
            <div className="p-6 border-b border-zinc-200 bg-gradient-to-r from-zinc-50 via-white to-zinc-50 flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-zinc-900 text-white uppercase tracking-wider">
                    {currentResult.subject === 'physics' ? 'Physics' : 'Long Math'}
                  </span>
                  <span className="text-xs font-semibold text-zinc-500 uppercase tracking-wider">
                    {currentResult.taskLabel || 'Revision Task'}
                  </span>
                  <span
                    className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium ${
                      currentResult.confidence === 'High'
                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                        : currentResult.confidence === 'Medium'
                        ? 'bg-amber-50 text-amber-700 border border-amber-200'
                        : 'bg-rose-50 text-rose-700 border border-rose-200'
                    }`}
                  >
                    {currentResult.confidence} Confidence
                  </span>
                </div>
                <h3 className="text-xl font-bold text-zinc-900">
                  {currentResult.tasks[0]?.taskTitle || currentResult.taskLabel || 'Revision Evaluation'}
                </h3>
              </div>

              {/* Big Score Box */}
              <div className="flex items-baseline gap-2 bg-white px-5 py-3 rounded-xl border border-zinc-200 shadow-sm">
                <div className="text-right">
                  <div className="text-xs font-medium text-zinc-500 uppercase tracking-wider">Score Awarded</div>
                  <div className="text-2xl font-bold text-zinc-900">
                    <span className={currentResult.totalScore === currentResult.maxScore ? 'text-emerald-700' : 'text-zinc-900'}>
                      {currentResult.totalScore}
                    </span>
                    <span className="text-zinc-400 text-lg font-normal"> / {currentResult.maxScore} p</span>
                  </div>
                </div>
                <div className="ml-2 pl-3 border-l border-zinc-200">
                  <span
                    className={`inline-block px-2 py-1 rounded-md text-xs font-bold ${
                      currentResult.totalScore === currentResult.maxScore
                        ? 'bg-emerald-100 text-emerald-800'
                        : currentResult.totalScore >= currentResult.maxScore * 0.5
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-rose-100 text-rose-800'
                    }`}
                  >
                    {Math.round((currentResult.totalScore / (currentResult.maxScore || 1)) * 100)}%
                  </span>
                </div>
              </div>
            </div>

            {/* Task Details & Diagnostic Feedback */}
            <div className="p-6 space-y-6">
              {currentResult.tasks.map((task, tIdx) => (
                <div key={tIdx} className="space-y-6">
                  {/* Two-Column Diagnostic: What is correct & Deductions */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {/* What is correct */}
                    <div className="p-4 rounded-xl border border-emerald-200 bg-emerald-50/30 space-y-2">
                      <div className="flex items-center gap-2 text-xs font-bold text-emerald-900 uppercase tracking-wider">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                        <span>What Is Correct & Verified</span>
                      </div>
                      <div className="text-sm text-zinc-800 leading-relaxed">
                        <LatexText content={task.whatIsCorrect} />
                      </div>
                    </div>

                    {/* Points Lost / Deductions */}
                    <div
                      className={`p-4 rounded-xl border space-y-2 ${
                        task.score === task.maxScore
                          ? 'border-zinc-200 bg-zinc-50/50'
                          : 'border-rose-200 bg-rose-50/30'
                      }`}
                    >
                      <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-zinc-900">
                        {task.score === task.maxScore ? (
                          <CheckCircle2 className="w-4 h-4 text-zinc-500" />
                        ) : (
                          <AlertTriangle className="w-4 h-4 text-rose-600" />
                        )}
                        <span>
                          {task.score === task.maxScore ? 'Deductions' : 'Points Lost & Why'}
                        </span>
                      </div>
                      <div className="text-sm text-zinc-800 leading-relaxed">
                        <LatexText
                          content={
                            task.pointsLostExplanation ||
                            (task.score === task.maxScore
                              ? 'Zero deductions. All steps meet the official YTL criteria.'
                              : 'Deduction applied per YTL assessment rubrics.')
                          }
                        />
                      </div>
                      {task.errorClassification && task.errorClassification !== 'None' && (
                        <div className="pt-2 border-t border-rose-100 flex items-center gap-2 text-xs">
                          <span className="text-zinc-500">Classification:</span>
                          <span className="font-semibold text-rose-800 bg-rose-100 px-2 py-0.5 rounded">
                            {task.errorClassification}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Points per scoring item, with whole-task deductions and caps */}
                  {task.criteriaChecklist && task.criteriaChecklist.length > 0 && (
                    <div className="p-5 rounded-xl border border-zinc-200 bg-white space-y-2">
                      <p className="text-xs font-bold uppercase tracking-wider text-zinc-900">
                        Scoring items ({task.criteriaChecklist.length})
                      </p>
                      <ul className="space-y-1">
                        {task.criteriaChecklist.map((c, i) => (
                          <li key={i} className="text-sm flex items-start gap-2 border border-zinc-200 p-2 rounded">
                            <span
                              className={`font-bold font-mono shrink-0 ${
                                c.pointsEarned === c.pointsAllocated
                                  ? 'text-emerald-700'
                                  : c.pointsEarned > 0
                                  ? 'text-amber-700'
                                  : 'text-rose-700'
                              }`}
                            >
                              {c.pointsEarned}/{c.pointsAllocated}
                            </span>
                            <div className="min-w-0 flex-1">
                              <LatexText content={c.criterion} />
                              {c.feedback && (
                                <div className="text-zinc-600 text-xs mt-0.5">
                                  <LatexText content={c.feedback} />
                                </div>
                              )}
                            </div>
                          </li>
                        ))}
                        {(task.adjustments || []).map((a, i) => (
                          <li
                            key={`adj-${i}`}
                            className="text-sm flex items-start gap-2 border border-zinc-200 bg-zinc-50 p-2 rounded"
                          >
                            <span className="font-bold font-mono shrink-0 text-rose-700">
                              {a.points > 0 ? '+' : ''}
                              {a.points}
                            </span>
                            <div className="min-w-0 flex-1">
                              <LatexText content={a.reason} />
                            </div>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {/* Official Model Approach */}
                  {task.correctApproach && (
                    <div className="p-5 rounded-xl border border-zinc-200 bg-zinc-50 space-y-2">
                      <div className="flex items-center gap-2 text-xs font-bold text-zinc-800 uppercase tracking-wider">
                        <Sparkles className="w-4 h-4 text-indigo-600" />
                        <span>Official Model Solution & Approach (HVP Reference)</span>
                      </div>
                      <div className="text-sm text-zinc-800 leading-relaxed overflow-x-auto">
                        <LatexText content={task.correctApproach} />
                      </div>
                    </div>
                  )}

                  {/* Skills Observed */}
                  {task.skills && task.skills.length > 0 && (
                    <div className="pt-2 border-t border-zinc-100 flex items-center flex-wrap gap-1.5">
                      <span className="text-[11px] font-medium text-zinc-500 mr-1">Skills:</span>
                      {task.skills.map((s, i) => (
                        <span
                          key={i}
                          className="text-[11px] font-medium px-2 py-0.5 rounded-md border bg-zinc-50 text-zinc-700 border-zinc-200"
                        >
                          {s.skill} · <span className="capitalize">{s.performance}</span>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>

            {/* Collapsible raw report */}
            {showRawReport && currentResult.rawReport && (
              <div className="p-6 border-t border-zinc-200 bg-zinc-50/70">
                <h5 className="text-xs font-semibold text-zinc-700 uppercase tracking-wider mb-2">
                  Complete Assessor Raw Output
                </h5>
                <pre className="text-xs font-mono text-zinc-800 bg-white p-4 rounded-lg border border-zinc-200 overflow-x-auto max-h-96 whitespace-pre-wrap">
                  {currentResult.rawReport}
                </pre>
              </div>
            )}
          </div>
        </div>
      ) : (
        /* Upload & Configuration Form */
        <div className="space-y-6">
          {/* Important Format Guidance Banner */}
          <div className="p-4 sm:p-5 bg-amber-50/70 border border-amber-200 rounded-xl space-y-3">
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <h3 className="text-sm font-bold text-amber-900">
                  Required Format & Task Marking
                </h3>
                <p className="text-xs text-amber-800 leading-relaxed">
                  To ensure 100% accurate grading against the official rubric, make sure your work complies with these simple directives:
                </p>
                <ul className="text-xs text-amber-900 space-y-1 pt-1 list-disc list-inside">
                  <li>
                    <span className="font-semibold">Mark the task clearly:</span> Write the task or subtask number (e.g.{' '}
                    <span className="font-mono font-bold bg-amber-100 px-1 py-0.5 rounded">Tehtävä 7.2</span> or{' '}
                    <span className="font-mono font-bold bg-amber-100 px-1 py-0.5 rounded">12</span>) at the very top of your redone page, or enter it in the input field below.
                  </li>
                  <li>
                    <span className="font-semibold">Authoritative HVP:</span> Provide the official YTL{' '}
                    <span className="italic">Hyvän vastauksen piirteet</span> PDF. No questions or extra solution files are needed.
                  </li>
                  <li>
                    <span className="font-semibold">Revision Focus:</span> The AI Senior Censor will match your algebraic steps line-by-line against the specific point thresholds in that problem's HVP.
                  </li>
                </ul>
              </div>
            </div>
          </div>

          {/* Form Card */}
          <form onSubmit={handleSubmit} className="bg-white border border-zinc-200 rounded-xl p-6 shadow-sm space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* File 1: Student Redone Solution */}
              <div>
                <FileUploadBox
                  id="revision-student-file"
                  label="1. Student's Redone Solution"
                  sublabel="PDF or photo of your handwritten or Abitti redone work"
                  accept=".pdf,image/*"
                  file={studentFile}
                  onFileSelect={(file) => {
                    setStudentFile(file);
                    setValidationErrors((prev) => ({ ...prev, studentFile: '' }));
                  }}
                  isMissing={!!validationErrors.studentFile}
                />
                {validationErrors.studentFile && (
                  <p className="text-xs text-rose-600 mt-1">{validationErrors.studentFile}</p>
                )}
              </div>

              {/* File 2: Official YTL HVP PDF */}
              <div>
                {hasCachedReference && !hvpFile && (
                  <div className="mb-2 p-2.5 bg-emerald-50 border border-emerald-200 rounded-lg flex items-center justify-between text-xs text-emerald-900 shadow-2xs">
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                      <div>
                        <p className="font-semibold text-emerald-950">Pre-Warmed YTL Criteria Ready</p>
                        <p className="text-[11px] text-emerald-800 mt-0.5">
                          Criteria from <span className="font-semibold">{cachedExamTitle || 'your active exam'}</span> is cached in memory. Uploading is optional!
                        </p>
                      </div>
                    </div>
                  </div>
                )}
                <FileUploadBox
                  id="revision-hvp-file"
                  label={hasCachedReference ? "2. Official YTL HVP PDF (Optional - Cached)" : "2. Official YTL HVP PDF (Hyvän vastauksen piirteet)"}
                  sublabel={
                    hasCachedReference
                      ? "Pre-warmed criteria active. Upload only if switching exams or replacing criteria."
                      : "The official YTL assessment instructions PDF"
                  }
                  accept=".pdf"
                  file={hvpFile}
                  onFileSelect={(file) => {
                    setHvpFile(file);
                    setValidationErrors((prev) => ({ ...prev, hvpFile: '' }));
                  }}
                  isMissing={!!validationErrors.hvpFile}
                />
                {validationErrors.hvpFile && (
                  <p className="text-xs text-rose-600 mt-1">{validationErrors.hvpFile}</p>
                )}
              </div>
            </div>

            {/* Optional Task Identifier & Subject */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-4 border-t border-zinc-100">
              {/* Task number hint */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label htmlFor="task-hint-input" className="text-xs font-semibold text-zinc-800 uppercase tracking-wider">
                    Task / Subtask Number (Optional)
                  </label>
                  <span className="text-[11px] text-zinc-400">Optional if on page</span>
                </div>
                <input
                  id="task-hint-input"
                  type="text"
                  value={taskNumberHint}
                  onChange={(e) => setTaskNumberHint(e.target.value)}
                  placeholder="e.g. 7.2, 12, or 4.1"
                  className="w-full px-3.5 py-2 text-sm border border-zinc-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-zinc-900 focus:border-zinc-900"
                />
                <p className="text-[11px] text-zinc-500">
                  If left blank, the grader identifies the task number written on your solution page.
                </p>
              </div>

              {/* Subject pill selector */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-zinc-800 uppercase tracking-wider block">
                  Subject Mode
                </label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSubject('auto')}
                    className={`flex-1 py-2 px-3 text-xs font-medium rounded-lg border transition-colors ${
                      subject === 'auto'
                        ? 'bg-zinc-900 text-white border-zinc-900'
                        : 'bg-white text-zinc-700 border-zinc-300 hover:bg-zinc-50'
                    }`}
                  >
                    Auto-detect
                  </button>
                  <button
                    type="button"
                    onClick={() => setSubject('math')}
                    className={`flex-1 py-2 px-3 text-xs font-medium rounded-lg border transition-colors ${
                      subject === 'math'
                        ? 'bg-zinc-900 text-white border-zinc-900'
                        : 'bg-white text-zinc-700 border-zinc-300 hover:bg-zinc-50'
                    }`}
                  >
                    Long Math
                  </button>
                  <button
                    type="button"
                    onClick={() => setSubject('physics')}
                    className={`flex-1 py-2 px-3 text-xs font-medium rounded-lg border transition-colors ${
                      subject === 'physics'
                        ? 'bg-zinc-900 text-white border-zinc-900'
                        : 'bg-white text-zinc-700 border-zinc-300 hover:bg-zinc-50'
                    }`}
                  >
                    Physics
                  </button>
                </div>
                <p className="text-[11px] text-zinc-500">
                  Auto-detect reads whether the HVP belongs to Pitkä matematiikka or Fysiikka.
                </p>
              </div>
            </div>

            {/* Error banner */}
            {errorMessage && (
              <div className="p-4 bg-rose-50 border border-rose-200 rounded-lg flex items-start gap-3 text-sm text-rose-800">
                <XCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="font-semibold">Grading Failed</p>
                  <p className="text-xs text-rose-700">{errorMessage}</p>
                </div>
              </div>
            )}

            {/* Progress / Loading Indicator */}
            {isSubmitting && (
              <div className="p-4 bg-zinc-50 border border-zinc-200 rounded-xl space-y-3">
                <div className="flex items-center justify-between text-xs font-medium text-zinc-700">
                  <span className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-indigo-600 animate-ping" />
                    Senior Assessor Evaluation in Progress
                  </span>
                  <span className="font-mono text-zinc-500">{elapsedSeconds}s elapsed</span>
                </div>
                <div className="w-full bg-zinc-200 rounded-full h-1.5 overflow-hidden">
                  <div className="bg-zinc-900 h-1.5 rounded-full animate-pulse w-3/4" />
                </div>
                <p className="text-xs text-zinc-600 italic">{jobStage}</p>
              </div>
            )}

            {/* Submit & Demo Buttons */}
            <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-2">
              <div className="flex items-center gap-2 w-full sm:w-auto">
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-2.5 text-sm font-semibold rounded-lg bg-zinc-900 text-white hover:bg-zinc-800 disabled:opacity-50 disabled:cursor-not-allowed transition-colors shadow-sm"
                >
                  <Sparkles className="w-4 h-4" />
                  {isSubmitting ? 'Evaluating Problem...' : 'Grade Revision Problem'}
                </button>
              </div>

              {/* Instant Demo Drills */}
              <div className="flex items-center gap-2 text-xs text-zinc-500 w-full sm:w-auto justify-end">
                <span>Or try demo drill:</span>
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => handleLoadDemo('math', '7.2')}
                  className="px-2.5 py-1.5 text-xs font-medium bg-zinc-100 hover:bg-zinc-200 text-zinc-800 rounded-md transition-colors"
                >
                  Math 7.2 (Probability)
                </button>
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => handleLoadDemo('physics', '4')}
                  className="px-2.5 py-1.5 text-xs font-medium bg-zinc-100 hover:bg-zinc-200 text-zinc-800 rounded-md transition-colors"
                >
                  Physics 4 (Mechanics)
                </button>
              </div>
            </div>
          </form>

          {/* Past Revision Drills Drawer */}
          {pastRevisions.length > 0 && (
            <div className="bg-white border border-zinc-200 rounded-xl p-6 shadow-sm space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-zinc-900 uppercase tracking-wider flex items-center gap-2">
                  <Clock className="w-4 h-4 text-zinc-500" />
                  Past Revision Drills ({pastRevisions.length})
                </h3>
                <span className="text-xs text-zinc-500">Click to view rubric feedback</span>
              </div>

              <div className="divide-y divide-zinc-100">
                {pastRevisions.map((rev) => (
                  <div
                    key={rev.id}
                    onClick={() => setCurrentResult(rev)}
                    className="py-3 px-2 -mx-2 hover:bg-zinc-50 rounded-lg cursor-pointer transition-colors flex items-center justify-between gap-4 group"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-zinc-900 truncate">
                          {rev.taskLabel || 'Revision Task'}
                        </span>
                        <span className="text-[11px] px-2 py-0.2 rounded bg-zinc-100 text-zinc-700 font-medium uppercase">
                          {rev.subject === 'physics' ? 'Physics' : 'Math'}
                        </span>
                      </div>
                      <p className="text-xs text-zinc-500 mt-0.5">
                        {new Date(rev.createdAt).toLocaleDateString()} • {rev.tasks[0]?.taskTitle || 'Redone solution'}
                      </p>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <span
                        className={`text-xs font-bold px-2.5 py-1 rounded-md ${
                          rev.totalScore === rev.maxScore
                            ? 'bg-emerald-100 text-emerald-800'
                            : rev.totalScore >= rev.maxScore * 0.5
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-rose-100 text-rose-800'
                        }`}
                      >
                        {rev.totalScore} / {rev.maxScore} p
                      </span>
                      <button
                        type="button"
                        onClick={(e) => handleDeleteRevision(rev.id, e)}
                        title="Delete revision"
                        className="p-1 text-zinc-400 hover:text-rose-600 rounded opacity-0 group-hover:opacity-100 transition-opacity"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
