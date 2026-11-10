import React, { useState, useEffect, useRef } from 'react';
import {
  Lightbulb,
  Compass,
  CheckCircle2,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Lock,
  Unlock,
  Eye,
  ArrowRight,
  RotateCcw,
  Sparkles,
  HelpCircle,
  Copy,
  Check,
  ShieldAlert,
  FileText,
  Edit3,
} from 'lucide-react';
import { FileUploadBox } from './FileUploadBox';
import { LatexText } from './LatexText';
import { HintLadderResult, Subject } from '../types';

interface HintLadderViewProps {
  initialTaskHint?: string;
  initialSubject?: Subject;
  initialExamKey?: string;
  initialExamId?: string;
  initialExamTitle?: string;
}

export function HintLadderView({
  initialTaskHint,
  initialSubject,
  initialExamKey,
  initialExamId,
  initialExamTitle,
}: HintLadderViewProps) {
  // Input state
  const [subject, setSubject] = useState<Subject>(initialSubject || 'math');
  const [taskLabel, setTaskLabel] = useState(initialTaskHint || '');
  const [stuckContext, setStuckContext] = useState('');
  const [hvpFile, setHvpFile] = useState<File | null>(null);
  const [studentFile, setStudentFile] = useState<File | null>(null);
  const [studentText, setStudentText] = useState('');
  const [inputMode, setInputMode] = useState<'file' | 'text'>('file');

  // Pre-warmed / Cached reference criteria state
  const [hasCachedReference, setHasCachedReference] = useState<boolean>(false);
  const [cachedExamTitle, setCachedExamTitle] = useState<string | null>(initialExamTitle || null);

  // Async job & hint ladder state
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [jobStage, setJobStage] = useState('');
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [hintResult, setHintResult] = useState<HintLadderResult | null>(null);

  // Progressive ladder revelation states
  // Tier 1 is unlocked by default once hints load.
  const [unlockedTiers, setUnlockedTiers] = useState<Record<number, boolean>>({
    1: true,
    2: false,
    3: false,
    4: false,
    5: false, // 5 = Emergency Full Solution
  });

  // Accordion expanded state (which revealed tiers are actively unfolded)
  const [expandedTiers, setExpandedTiers] = useState<Record<number, boolean>>({
    1: true,
    2: true,
    3: true,
    4: true,
    5: false,
  });

  // Emergency full solution confirmation prompt state
  const [showFullSolutionConfirm, setShowFullSolutionConfirm] = useState(false);
  const [copiedFormula, setCopiedFormula] = useState(false);

  const activePollingRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (activePollingRef.current) {
        window.clearTimeout(activePollingRef.current);
      }
    };
  }, []);

  // Check if authoritative YTL criteria is pre-warmed / cached for this exam/subject
  useEffect(() => {
    const checkCache = async () => {
      try {
        const query = new URLSearchParams();
        if (initialExamKey) query.set('examKey', initialExamKey);
        if (initialExamId) query.set('examId', initialExamId);
        query.set('subject', subject);

        const res = await fetch(`/api/reference-status?${query.toString()}`);
        const data = await res.json();
        if (data.success && data.hasCachedReference) {
          setHasCachedReference(true);
          if (initialExamTitle) setCachedExamTitle(initialExamTitle);
        }
      } catch (err) {
        console.warn('Failed to check reference status in HintLadderView:', err);
      }
    };
    checkCache();
  }, [initialExamKey, initialExamId, subject, initialExamTitle]);

  const handleUnlockTier = (tier: number) => {
    setUnlockedTiers((prev) => ({ ...prev, [tier]: true }));
    setExpandedTiers((prev) => ({ ...prev, [tier]: true }));
  };

  const toggleExpand = (tier: number) => {
    if (!unlockedTiers[tier]) return;
    setExpandedTiers((prev) => ({ ...prev, [tier]: !prev[tier] }));
  };

  const pollJobStatus = async (jobId: string) => {
    try {
      const res = await fetch(`/api/hints/status/${jobId}`);
      if (res.status === 404) {
        // Job registry is in server memory; a restart loses the job.
        setIsSubmitting(false);
        setErrorMessage('The hint job was lost because the server restarted. Please submit again.');
        return;
      }
      const data = await res.json();

      if (data.status === 'completed' && data.result) {
        setIsSubmitting(false);
        setHintResult(data.result);
        setUnlockedTiers({ 1: true, 2: false, 3: false, 4: false, 5: false });
        setExpandedTiers({ 1: true, 2: true, 3: true, 4: true, 5: false });
        setShowFullSolutionConfirm(false);
        return;
      }

      if (data.status === 'failed') {
        setIsSubmitting(false);
        setErrorMessage(data.error || 'Hint generation failed. Please try again.');
        return;
      }

      // Still processing
      setJobStage(data.stage || 'Analyzing task & calibrating anti-spoiler tiers...');
      setElapsedSeconds(data.elapsedSeconds || 0);
      activePollingRef.current = window.setTimeout(() => pollJobStatus(jobId), 1500);
    } catch (err: any) {
      console.error('Polling error:', err);
      setIsSubmitting(false);
      setErrorMessage('Network error while checking hint generation progress.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!hvpFile && !hasCachedReference) {
      setErrorMessage(
        'Please upload the official YTL "Hyvän vastauksen piirteet" (HVP) PDF, or select an exam with pre-warmed criteria.'
      );
      return;
    }

    if (inputMode === 'file' && !studentFile && !stuckContext.trim()) {
      setErrorMessage('Please upload a photo/PDF of your partial work or explain where you are stuck.');
      return;
    }

    if (inputMode === 'text' && !studentText.trim() && !stuckContext.trim()) {
      setErrorMessage('Please type in your draft steps or explain where you are stuck.');
      return;
    }

    setIsSubmitting(true);
    setJobStage(
      hasCachedReference && !hvpFile
        ? 'Reusing pre-warmed YTL criteria context cache & analyzing prompt...'
        : 'Initiating progressive hint scaffolding engine...'
    );
    setElapsedSeconds(0);

    try {
      const formData = new FormData();
      if (hvpFile) {
        formData.append('hvpPdf', hvpFile);
      }
      if (initialExamKey) {
        formData.append('examKey', initialExamKey);
      }
      if (initialExamId) {
        formData.append('examId', initialExamId);
      }
      if (inputMode === 'file' && studentFile) {
        formData.append('studentFile', studentFile);
      }
      if (inputMode === 'text' && studentText.trim()) {
        formData.append('studentText', studentText.trim());
      }
      formData.append('subject', subject);
      if (taskLabel.trim()) formData.append('taskLabel', taskLabel.trim());
      if (stuckContext.trim()) formData.append('stuckContext', stuckContext.trim());

      const res = await fetch('/api/hints', {
        method: 'POST',
        body: formData,
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to start hint generation.');
      }

      if (data.jobId) {
        pollJobStatus(data.jobId);
      } else {
        throw new Error('No job ID returned by server.');
      }
    } catch (err: any) {
      console.error('Submit error:', err);
      setIsSubmitting(false);
      setErrorMessage(err.message || 'An unexpected error occurred.');
    }
  };

  const handleLoadDemo = async (demoSubject: Subject) => {
    setIsSubmitting(true);
    setErrorMessage(null);
    setJobStage('Loading sample YTL task and calibrating hint ladder...');

    try {
      const res = await fetch('/api/hints-demo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subject: demoSubject,
          taskLabel: demoSubject === 'math' ? 'Task 4b' : 'Task 3.2',
        }),
      });
      const data = await res.json();
      if (data.success && data.result) {
        setSubject(demoSubject);
        setTaskLabel(data.result.taskLabel);
        setStuckContext(data.result.userStuckContext || '');
        setHintResult(data.result);
        setUnlockedTiers({ 1: true, 2: false, 3: false, 4: false, 5: false });
        setExpandedTiers({ 1: true, 2: true, 3: true, 4: true, 5: false });
        setShowFullSolutionConfirm(false);
      } else {
        throw new Error(data.error || 'Failed to load demo hint ladder.');
      }
    } catch (err: any) {
      setErrorMessage(err.message || 'Failed to load demo.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleReset = () => {
    setHintResult(null);
    setUnlockedTiers({ 1: true, 2: false, 3: false, 4: false, 5: false });
    setExpandedTiers({ 1: true, 2: true, 3: true, 4: true, 5: false });
    setShowFullSolutionConfirm(false);
    setErrorMessage(null);
  };

  const handleCopyFormula = (formulaText: string) => {
    navigator.clipboard.writeText(formulaText);
    setCopiedFormula(true);
    setTimeout(() => setCopiedFormula(false), 2000);
  };

  const highestUnlocked = Math.max(
    1,
    ...Object.entries(unlockedTiers)
      .filter(([_, unlocked]) => unlocked)
      .map(([tier]) => Number(tier))
  );

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8">
      {/* Header Banner */}
      <div className="mb-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200 mb-2">
              <Compass className="w-3.5 h-3.5 text-emerald-600" />
              <span>Progressive Scaffolding · Anti-Spoiler</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-zinc-900">
              Hint Ladder (Vinkkiportaat)
            </h1>
            <p className="text-sm text-zinc-600 mt-1 max-w-2xl">
              Stuck on a problem during revision? Instead of giving away the entire solution, get
              calibrated hints in 4 strict stages so you can finish the problem yourself and build
              real exam intuition.
            </p>
          </div>

          {!hintResult && (
            <div className="flex items-center gap-2">
              <span className="text-xs text-zinc-500 font-medium hidden sm:inline">Try instant demo:</span>
              <button
                type="button"
                id="btn-demo-math"
                onClick={() => handleLoadDemo('math')}
                disabled={isSubmitting}
                className="px-2.5 py-1.5 text-xs font-medium text-zinc-700 bg-white border border-zinc-300 rounded-md hover:bg-zinc-50 transition-colors shadow-xs"
              >
                Math Demo
              </button>
              <button
                type="button"
                id="btn-demo-physics"
                onClick={() => handleLoadDemo('physics')}
                disabled={isSubmitting}
                className="px-2.5 py-1.5 text-xs font-medium text-zinc-700 bg-white border border-zinc-300 rounded-md hover:bg-zinc-50 transition-colors shadow-xs"
              >
                Physics Demo
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Error Alert */}
      {errorMessage && (
        <div className="mb-6 p-4 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-sm flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
          <div className="flex-1">
            <p className="font-semibold">Unable to generate hints</p>
            <p className="mt-0.5 text-rose-700">{errorMessage}</p>
          </div>
        </div>
      )}

      {/* VIEW 1: Input Form (when no hint result is active) */}
      {!hintResult && (
        <form onSubmit={handleSubmit} className="space-y-6 bg-white p-6 sm:p-8 rounded-xl border border-zinc-200 shadow-xs">
          {/* Subject & Task Selection */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <div>
              <label className="block text-sm font-medium text-zinc-800 mb-1.5">Examination Subject</label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  id="btn-subject-math"
                  onClick={() => setSubject('math')}
                  className={`py-2 px-3 text-sm font-medium rounded-lg border transition-all text-center ${
                    subject === 'math'
                      ? 'bg-zinc-900 text-white border-zinc-900 shadow-xs'
                      : 'bg-white text-zinc-700 border-zinc-200 hover:bg-zinc-50'
                  }`}
                >
                  Long Math (MAA)
                </button>
                <button
                  type="button"
                  id="btn-subject-physics"
                  onClick={() => setSubject('physics')}
                  className={`py-2 px-3 text-sm font-medium rounded-lg border transition-all text-center ${
                    subject === 'physics'
                      ? 'bg-zinc-900 text-white border-zinc-900 shadow-xs'
                      : 'bg-white text-zinc-700 border-zinc-200 hover:bg-zinc-50'
                  }`}
                >
                  Physics (FY)
                </button>
              </div>
            </div>

            <div>
              <label htmlFor="task-label-input" className="block text-sm font-medium text-zinc-800 mb-1.5">
                Task Number or Section (Optional)
              </label>
              <input
                id="task-label-input"
                type="text"
                value={taskLabel}
                onChange={(e) => setTaskLabel(e.target.value)}
                placeholder="e.g. Task 4b, Problem 7.2, or S2023 Task 3"
                className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-300 focus:outline-none focus:ring-2 focus:ring-zinc-900 focus:border-zinc-900 bg-white"
              />
            </div>
          </div>

          {/* Where are you stuck? Context input */}
          <div>
            <label htmlFor="stuck-context-input" className="block text-sm font-medium text-zinc-800 mb-1">
              Where are you stuck? (Optional but recommended)
            </label>
            <p className="text-xs text-zinc-500 mb-2">
              Tell the tutor what you tried or where you got blocked (e.g. &quot;I differentiated the equation but don&apos;t know how to find the bounds&quot;).
            </p>
            <textarea
              id="stuck-context-input"
              rows={2}
              value={stuckContext}
              onChange={(e) => setStuckContext(e.target.value)}
              placeholder="e.g. I set up Newton's II law along the plane, but I'm unsure what normal force condition determines separation..."
              className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-300 focus:outline-none focus:ring-2 focus:ring-zinc-900 focus:border-zinc-900 bg-white"
            />
          </div>

          {/* Dual Input: HVP Upload + Student Attempt */}
          <div className="pt-2 border-t border-zinc-100 grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Official Criteria HVP Document */}
            <div>
              {hasCachedReference && !hvpFile && (
                <div className="mb-2 p-2.5 bg-emerald-50 border border-emerald-200 rounded-lg flex items-center justify-between text-xs text-emerald-900 shadow-2xs">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <div>
                      <p className="font-semibold text-emerald-950">Pre-Warmed YTL Criteria Ready</p>
                      <p className="text-[11px] text-emerald-800 mt-0.5">
                        Criteria from <span className="font-semibold">{cachedExamTitle || 'your active exam'}</span> is active in memory. Uploading is optional!
                      </p>
                    </div>
                  </div>
                </div>
              )}
              <FileUploadBox
                id="hvp-pdf-upload"
                label={hasCachedReference ? "Official Criteria (HVP) PDF (Optional - Cached)" : "Official Criteria (HVP) or Solution PDF"}
                sublabel={
                  hasCachedReference
                    ? "Pre-warmed criteria active. Upload only if switching exams or replacing criteria."
                    : "Official YTL Hyvän vastauksen piirteet or model answer"
                }
                accept=".pdf,application/pdf"
                file={hvpFile}
                onFileSelect={setHvpFile}
              />
              <p className="text-[11px] text-zinc-500 mt-1">
                The AI reads the official YTL criteria so hints match the exact scoring rubrics.
              </p>
            </div>

            {/* Student's Draft Work: File Upload OR Text Input */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-sm font-medium text-zinc-800">Your Draft / Work So Far</span>
                <div className="flex items-center gap-1 bg-zinc-100 p-0.5 rounded-md text-xs">
                  <button
                    type="button"
                    onClick={() => setInputMode('file')}
                    className={`px-2 py-0.5 rounded transition-colors ${
                      inputMode === 'file' ? 'bg-white font-medium text-zinc-900 shadow-xs' : 'text-zinc-600'
                    }`}
                  >
                    File / Photo
                  </button>
                  <button
                    type="button"
                    onClick={() => setInputMode('text')}
                    className={`px-2 py-0.5 rounded transition-colors ${
                      inputMode === 'text' ? 'bg-white font-medium text-zinc-900 shadow-xs' : 'text-zinc-600'
                    }`}
                  >
                    Type Draft
                  </button>
                </div>
              </div>

              {inputMode === 'file' ? (
                <>
                  <FileUploadBox
                    id="student-draft-upload"
                    label="Upload Incomplete Draft"
                    sublabel="PDF or photo of your handwritten or typed solution"
                    accept=".pdf,image/*,application/pdf"
                    file={studentFile}
                    onFileSelect={setStudentFile}
                  />
                  <p className="text-[11px] text-zinc-500 mt-1">
                    Upload your handwritten calculation or Abitti screenshot up to where you stopped.
                  </p>
                </>
              ) : (
                <div className="space-y-1.5">
                  <textarea
                    id="student-draft-text"
                    rows={4}
                    value={studentText}
                    onChange={(e) => setStudentText(e.target.value)}
                    placeholder="Type or paste your formulas/working so far (e.g. f'(x) = 3x^2 - 6x = 0 => x=0 or x=2...)"
                    className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-zinc-300 focus:outline-none focus:ring-2 focus:ring-zinc-900 focus:border-zinc-900 bg-white"
                  />
                  <p className="text-[11px] text-zinc-500">
                    You can type standard math or LaTeX expressions ($...$).
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* Submit Action */}
          <div className="pt-4 border-t border-zinc-100 flex flex-col sm:flex-row items-center justify-between gap-3">
            <div className="text-xs text-zinc-500 flex items-center gap-1.5">
              <Lightbulb className="w-4 h-4 text-amber-500 shrink-0" />
              <span>Tier 1 (Nudge) will open first. Higher tiers stay hidden until you reveal them.</span>
            </div>

            <button
              type="submit"
              id="btn-generate-hints"
              disabled={isSubmitting}
              className={`w-full sm:w-auto px-6 py-2.5 rounded-lg text-sm font-medium text-white transition-all flex items-center justify-center gap-2 shadow-xs ${
                isSubmitting ? 'bg-zinc-400 cursor-not-allowed' : 'bg-zinc-900 hover:bg-zinc-800'
              }`}
            >
              {isSubmitting ? (
                <>
                  <RotateCcw className="w-4 h-4 animate-spin" />
                  <span>Calibrating Hints ({elapsedSeconds}s)...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4 text-amber-300" />
                  <span>Generate Hint Ladder</span>
                </>
              )}
            </button>
          </div>

          {/* Loading Stage Indicator */}
          {isSubmitting && (
            <div className="p-4 rounded-lg bg-zinc-50 border border-zinc-200 animate-pulse">
              <div className="flex items-center justify-between text-xs text-zinc-600 mb-2">
                <span className="font-semibold text-zinc-900">{jobStage}</span>
                <span>{elapsedSeconds}s elapsed</span>
              </div>
              <div className="w-full h-1.5 bg-zinc-200 rounded-full overflow-hidden">
                <div className="h-full bg-zinc-800 rounded-full animate-indeterminate" />
              </div>
            </div>
          )}
        </form>
      )}

      {/* VIEW 2: The Progressive Hint Ladder (Accordion Spoiler UI) */}
      {hintResult && (
        <div className="space-y-6">
          {/* Top Control Bar with Task Context & Reset */}
          <div className="bg-white p-4 sm:p-5 rounded-xl border border-zinc-200 shadow-xs flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-zinc-100 text-zinc-700 border border-zinc-200">
                  {hintResult.subject === 'physics' ? 'Physics (FY)' : 'Long Math (MAA)'}
                </span>
                <h2 className="text-base sm:text-lg font-bold text-zinc-900">
                  {hintResult.taskLabel}
                </h2>
              </div>
              {hintResult.userStuckContext && (
                <p className="text-xs text-zinc-600 italic">
                  &quot;{hintResult.userStuckContext}&quot;
                </p>
              )}
            </div>

            <div className="flex items-center gap-3">
              <div className="text-xs text-zinc-500 font-medium">
                Revealed <span className="font-bold text-zinc-900">{highestUnlocked}</span> of 4 hint levels
              </div>
              <button
                type="button"
                id="btn-restart-hint"
                onClick={handleReset}
                className="px-3 py-1.5 text-xs font-medium text-zinc-700 bg-zinc-100 hover:bg-zinc-200 rounded-md transition-colors flex items-center gap-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>New Problem</span>
              </button>
            </div>
          </div>

          {/* The 4 Tiers Container */}
          <div className="space-y-4">
            {/* ============================================================ */}
            {/* TIER 1: GENTLE NUDGE (Always unlocked by default) */}
            {/* ============================================================ */}
            <div className="rounded-xl border border-emerald-200 bg-white overflow-hidden shadow-xs transition-all">
              <div
                onClick={() => toggleExpand(1)}
                className="cursor-pointer p-4 sm:p-5 bg-gradient-to-r from-emerald-50/70 to-white flex items-center justify-between border-b border-emerald-100"
              >
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-lg bg-emerald-600 text-white flex items-center justify-center font-bold text-sm shadow-xs">
                    1
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-sm sm:text-base font-semibold text-zinc-900">
                        {hintResult.tier1.title}
                      </h3>
                      <span className="text-[11px] font-semibold uppercase px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                        No Spoilers
                      </span>
                    </div>
                    <p className="text-xs text-zinc-500 mt-0.5">
                      Core Concept: <span className="font-medium text-emerald-900">{hintResult.tier1.concept}</span>
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 text-zinc-400">
                  {expandedTiers[1] ? <ChevronUp className="w-5 h-5" /> : <ChevronDown className="w-5 h-5" />}
                </div>
              </div>

              {expandedTiers[1] && (
                <div className="p-4 sm:p-5 text-sm text-zinc-800 leading-relaxed bg-white">
                  <div className="p-3.5 rounded-lg bg-emerald-50/50 border border-emerald-100 mb-3">
                    <LatexText content={hintResult.tier1.nudge} />
                  </div>

                  {!unlockedTiers[2] && (
                    <div className="mt-4 pt-4 border-t border-zinc-100 flex flex-col sm:flex-row items-center justify-between gap-3">
                      <p className="text-xs text-zinc-500">
                        Take a minute to see if this concept sparks your solution direction!
                      </p>
                      <button
                        type="button"
                        id="btn-reveal-tier-2"
                        onClick={() => handleUnlockTier(2)}
                        className="w-full sm:w-auto px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold transition-all flex items-center justify-center gap-2 shadow-xs"
                      >
                        <Unlock className="w-3.5 h-3.5" />
                        <span>Still stuck? Reveal Tier 2 (Sanity Check)</span>
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* ============================================================ */}
            {/* TIER 2: SANITY CHECK (Luonnoksen tarkistus) */}
            {/* ============================================================ */}
            <div className="rounded-xl border border-zinc-200 bg-white overflow-hidden shadow-xs transition-all">
              <div
                onClick={() => toggleExpand(2)}
                className={`p-4 sm:p-5 flex items-center justify-between border-b transition-colors ${
                  unlockedTiers[2]
                    ? 'cursor-pointer bg-gradient-to-r from-amber-50/60 to-white border-amber-100'
                    : 'bg-zinc-50/80 border-zinc-200 cursor-not-allowed'
                }`}
              >
                <div className="flex items-center gap-3">
                  <div
                    className={`w-8 h-8 rounded-lg flex items-center justify-center font-bold text-sm shadow-xs ${
                      unlockedTiers[2] ? 'bg-amber-600 text-white' : 'bg-zinc-200 text-zinc-500'
                    }`}
                  >
                    2
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-sm sm:text-base font-semibold text-zinc-900">
                        {hintResult.tier2.title}
                      </h3>
                      {unlockedTiers[2] ? (
                        <span
                          className={`text-[11px] font-semibold uppercase px-2 py-0.5 rounded-full ${
                            hintResult.tier2.hasSlip
                              ? 'bg-rose-100 text-rose-800'
                              : 'bg-emerald-100 text-emerald-800'
                          }`}
                        >
                          {hintResult.tier2.hasSlip ? 'Slip Detected' : 'Work is Valid'}
                        </span>
                      ) : (
                        <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-zinc-200 text-zinc-600">
                          Hidden
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-zinc-500 mt-0.5">
                      Checks whether your draft so far is mathematically sound or if an earlier slip is blocking you.
                    </p>
                  </div>
                </div>

                <div>
                  {unlockedTiers[2] ? (
                    expandedTiers[2] ? (
                      <ChevronUp className="w-5 h-5 text-zinc-400" />
                    ) : (
                      <ChevronDown className="w-5 h-5 text-zinc-400" />
                    )
                  ) : (
                    <Lock className="w-4 h-4 text-zinc-400" />
                  )}
                </div>
              </div>

              {unlockedTiers[2] ? (
                expandedTiers[2] && (
                  <div className="p-4 sm:p-5 text-sm text-zinc-800 leading-relaxed bg-white">
                    <div
                      className={`p-3.5 rounded-lg border mb-3 ${
                        hintResult.tier2.hasSlip
                          ? 'bg-rose-50/70 border-rose-200 text-rose-900'
                          : 'bg-emerald-50/70 border-emerald-200 text-emerald-900'
                      }`}
                    >
                      <div className="flex items-start gap-2.5">
                        {hintResult.tier2.hasSlip ? (
                          <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                        ) : (
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                        )}
                        <div className="flex-1">
                          <LatexText content={hintResult.tier2.draftAnalysis} />
                        </div>
                      </div>
                    </div>

                    {!unlockedTiers[3] && (
                      <div className="mt-4 pt-4 border-t border-zinc-100 flex flex-col sm:flex-row items-center justify-between gap-3">
                        <p className="text-xs text-zinc-500">
                          Check your calculations against this feedback before revealing the next prompt.
                        </p>
                        <button
                          type="button"
                          id="btn-reveal-tier-3"
                          onClick={() => handleUnlockTier(3)}
                          className="w-full sm:w-auto px-4 py-2 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold transition-all flex items-center justify-center gap-2 shadow-xs"
                        >
                          <Unlock className="w-3.5 h-3.5" />
                          <span>Still blocked? Reveal Tier 3 (Guiding Question)</span>
                        </button>
                      </div>
                    )}
                  </div>
                )
              ) : (
                <div className="p-4 bg-zinc-50 text-center">
                  <button
                    type="button"
                    onClick={() => handleUnlockTier(2)}
                    className="text-xs font-semibold text-zinc-700 hover:text-zinc-900 inline-flex items-center gap-1.5"
                  >
                    <Unlock className="w-3.5 h-3.5" />
                    <span>Click to reveal Tier 2</span>
                  </button>
                </div>
              )}
            </div>

            {/* ============================================================ */}
            {/* TIER 3: GUIDING QUESTION (Sokraattinen vinkki) */}
            {/* ============================================================ */}
            <div className="rounded-xl border border-zinc-200 bg-white overflow-hidden shadow-xs transition-all">
              <div
                onClick={() => toggleExpand(3)}
                className={`p-4 sm:p-5 flex items-center justify-between border-b transition-colors ${
                  unlockedTiers[3]
                    ? 'cursor-pointer bg-gradient-to-r from-orange-50/60 to-white border-orange-100'
                    : 'bg-zinc-50/80 border-zinc-200 cursor-not-allowed'
                }`}
              >
                <div className="flex items-center gap-3">
                  <div
                    className={`w-8 h-8 rounded-lg flex items-center justify-center font-bold text-sm shadow-xs ${
                      unlockedTiers[3] ? 'bg-orange-600 text-white' : 'bg-zinc-200 text-zinc-500'
                    }`}
                  >
                    3
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-sm sm:text-base font-semibold text-zinc-900">
                        {hintResult.tier3.title}
                      </h3>
                      {unlockedTiers[3] ? (
                        <span className="text-[11px] font-semibold uppercase px-2 py-0.5 rounded-full bg-orange-100 text-orange-800">
                          Targeted Prompt
                        </span>
                      ) : (
                        <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-zinc-200 text-zinc-600">
                          Hidden
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-zinc-500 mt-0.5">
                      Directs your attention to the immediate next hurdle without doing the calculation for you.
                    </p>
                  </div>
                </div>

                <div>
                  {unlockedTiers[3] ? (
                    expandedTiers[3] ? (
                      <ChevronUp className="w-5 h-5 text-zinc-400" />
                    ) : (
                      <ChevronDown className="w-5 h-5 text-zinc-400" />
                    )
                  ) : (
                    <Lock className="w-4 h-4 text-zinc-400" />
                  )}
                </div>
              </div>

              {unlockedTiers[3] ? (
                expandedTiers[3] && (
                  <div className="p-4 sm:p-5 text-sm text-zinc-800 leading-relaxed bg-white">
                    <div className="p-3.5 rounded-lg bg-orange-50/50 border border-orange-200 space-y-2 mb-3">
                      <div className="font-semibold text-orange-950 flex items-start gap-2">
                        <HelpCircle className="w-4 h-4 text-orange-600 shrink-0 mt-0.5" />
                        <LatexText content={hintResult.tier3.guidingQuestion} />
                      </div>
                      {hintResult.tier3.thinkingFocus && (
                        <div className="text-xs text-orange-800 pl-6 border-t border-orange-100 pt-2">
                          <span className="font-medium">Focus on: </span>
                          <LatexText content={hintResult.tier3.thinkingFocus} />
                        </div>
                      )}
                    </div>

                    {!unlockedTiers[4] && (
                      <div className="mt-4 pt-4 border-t border-zinc-100 flex flex-col sm:flex-row items-center justify-between gap-3">
                        <p className="text-xs text-zinc-500">
                          Answer this question on your paper and see if you can take the next step!
                        </p>
                        <button
                          type="button"
                          id="btn-reveal-tier-4"
                          onClick={() => handleUnlockTier(4)}
                          className="w-full sm:w-auto px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold transition-all flex items-center justify-center gap-2 shadow-xs"
                        >
                          <Unlock className="w-3.5 h-3.5" />
                          <span>Need the algebraic line? Reveal Tier 4</span>
                        </button>
                      </div>
                    )}
                  </div>
                )
              ) : (
                <div className="p-4 bg-zinc-50 text-center">
                  <button
                    type="button"
                    onClick={() => handleUnlockTier(3)}
                    className="text-xs font-semibold text-zinc-700 hover:text-zinc-900 inline-flex items-center gap-1.5"
                  >
                    <Unlock className="w-3.5 h-3.5" />
                    <span>Click to reveal Tier 3</span>
                  </button>
                </div>
              )}
            </div>

            {/* ============================================================ */}
            {/* TIER 4: NEXT STEP ONLY (Seuraava välivaihe) */}
            {/* ============================================================ */}
            <div className="rounded-xl border border-zinc-200 bg-white overflow-hidden shadow-xs transition-all">
              <div
                onClick={() => toggleExpand(4)}
                className={`p-4 sm:p-5 flex items-center justify-between border-b transition-colors ${
                  unlockedTiers[4]
                    ? 'cursor-pointer bg-gradient-to-r from-rose-50/60 to-white border-rose-100'
                    : 'bg-zinc-50/80 border-zinc-200 cursor-not-allowed'
                }`}
              >
                <div className="flex items-center gap-3">
                  <div
                    className={`w-8 h-8 rounded-lg flex items-center justify-center font-bold text-sm shadow-xs ${
                      unlockedTiers[4] ? 'bg-rose-600 text-white' : 'bg-zinc-200 text-zinc-500'
                    }`}
                  >
                    4
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-sm sm:text-base font-semibold text-zinc-900">
                        {hintResult.tier4.title}
                      </h3>
                      {unlockedTiers[4] ? (
                        <span className="text-[11px] font-semibold uppercase px-2 py-0.5 rounded-full bg-rose-100 text-rose-800">
                          Intermediate Line
                        </span>
                      ) : (
                        <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-zinc-200 text-zinc-600">
                          Hidden
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-zinc-500 mt-0.5">
                      Shows only the single immediate next algebraic setup line, stopping before the final answer.
                    </p>
                  </div>
                </div>

                <div>
                  {unlockedTiers[4] ? (
                    expandedTiers[4] ? (
                      <ChevronUp className="w-5 h-5 text-zinc-400" />
                    ) : (
                      <ChevronDown className="w-5 h-5 text-zinc-400" />
                    )
                  ) : (
                    <Lock className="w-4 h-4 text-zinc-400" />
                  )}
                </div>
              </div>

              {unlockedTiers[4] ? (
                expandedTiers[4] && (
                  <div className="p-4 sm:p-5 text-sm text-zinc-800 leading-relaxed bg-white space-y-4">
                    <div className="p-4 rounded-lg bg-rose-50/60 border border-rose-200 space-y-3">
                      <div className="text-xs font-semibold text-rose-900 uppercase tracking-wider">
                        Next Action:
                      </div>
                      <p className="font-medium text-zinc-900">
                        <LatexText content={hintResult.tier4.nextStepAction} />
                      </p>

                      {hintResult.tier4.nextStepFormula && (
                        <div className="p-3 bg-white rounded-md border border-rose-100 overflow-x-auto relative">
                          <LatexText content={hintResult.tier4.nextStepFormula} />
                          <button
                            type="button"
                            onClick={() => handleCopyFormula(hintResult.tier4.nextStepFormula)}
                            className="absolute top-2 right-2 p-1.5 rounded bg-zinc-100 hover:bg-zinc-200 text-zinc-600 text-xs transition-colors"
                            title="Copy formula"
                          >
                            {copiedFormula ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                          </button>
                        </div>
                      )}

                      <div className="text-xs text-rose-800 flex items-center gap-1.5 pt-1">
                        <Sparkles className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                        <span>{hintResult.tier4.encouragement}</span>
                      </div>
                    </div>
                  </div>
                )
              ) : (
                <div className="p-4 bg-zinc-50 text-center">
                  <button
                    type="button"
                    onClick={() => handleUnlockTier(4)}
                    className="text-xs font-semibold text-zinc-700 hover:text-zinc-900 inline-flex items-center gap-1.5"
                  >
                    <Unlock className="w-3.5 h-3.5" />
                    <span>Click to reveal Tier 4</span>
                  </button>
                </div>
              )}
            </div>

            {/* ============================================================ */}
            {/* EMERGENCY SURRENDER: FULL HVP SOLUTION (Guarded with Warning) */}
            {/* ============================================================ */}
            {hintResult.fullSolution && (
              <div className="mt-8 pt-6 border-t border-zinc-200">
                {!unlockedTiers[5] ? (
                  <div className="p-4 rounded-xl bg-zinc-50 border border-zinc-200 flex flex-col sm:flex-row items-center justify-between gap-3">
                    <div className="flex items-center gap-2 text-zinc-600 text-xs">
                      <ShieldAlert className="w-4 h-4 text-zinc-500" />
                      <span>Exhausted all hints and ready to review the full YTL solution?</span>
                    </div>

                    {!showFullSolutionConfirm ? (
                      <button
                        type="button"
                        id="btn-request-full-solution"
                        onClick={() => setShowFullSolutionConfirm(true)}
                        className="px-3 py-1.5 text-xs font-medium text-zinc-600 hover:text-zinc-900 bg-white border border-zinc-300 rounded-md hover:bg-zinc-50 transition-colors shadow-xs"
                      >
                        Surrender & Reveal Full HVP Solution
                      </button>
                    ) : (
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-rose-700 font-semibold">Are you sure?</span>
                        <button
                          type="button"
                          id="btn-confirm-full-solution"
                          onClick={() => {
                            handleUnlockTier(5);
                            setShowFullSolutionConfirm(false);
                          }}
                          className="px-3 py-1.5 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-md transition-colors"
                        >
                          Yes, Reveal
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowFullSolutionConfirm(false)}
                          className="px-3 py-1.5 text-xs font-medium text-zinc-700 bg-zinc-200 hover:bg-zinc-300 rounded-md transition-colors"
                        >
                          Cancel
                        </button>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="rounded-xl border border-zinc-300 bg-white overflow-hidden shadow-xs">
                    <div
                      onClick={() => toggleExpand(5)}
                      className="cursor-pointer p-4 bg-zinc-100 flex items-center justify-between border-b border-zinc-200"
                    >
                      <div className="flex items-center gap-2">
                        <CheckCircle2 className="w-5 h-5 text-zinc-700" />
                        <h4 className="text-sm font-bold text-zinc-900">Official HVP Model Solution</h4>
                      </div>
                      {expandedTiers[5] ? <ChevronUp className="w-5 h-5 text-zinc-500" /> : <ChevronDown className="w-5 h-5 text-zinc-500" />}
                    </div>

                    {expandedTiers[5] && (
                      <div className="p-5 space-y-4 text-sm bg-white">
                        <div>
                          <span className="text-xs font-bold uppercase tracking-wider text-zinc-500">
                            Final Answer:
                          </span>
                          <div className="p-3 mt-1 bg-zinc-50 rounded-lg border border-zinc-200 font-semibold text-zinc-900">
                            <LatexText content={hintResult.fullSolution.finalAnswer} />
                          </div>
                        </div>

                        <div>
                          <span className="text-xs font-bold uppercase tracking-wider text-zinc-500">
                            Key Derivation Steps:
                          </span>
                          <div className="p-3.5 mt-1 bg-zinc-50 rounded-lg border border-zinc-200 text-zinc-800 whitespace-pre-line leading-relaxed">
                            <LatexText content={hintResult.fullSolution.keyDerivation} />
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
