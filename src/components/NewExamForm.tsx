import React, { useState, useEffect, useRef } from 'react';
import { FileUploadBox } from './FileUploadBox';
import { GradedExam, Subject, Season } from '../types';
import { AlertCircle, ArrowRight, Loader2, Sparkles, Clock, Zap } from 'lucide-react';

interface NewExamFormProps {
  onExamGraded: (exam: GradedExam) => void;
}

export function NewExamForm({ onExamGraded }: NewExamFormProps) {
  const [subject, setSubject] = useState<Subject>('math');
  const [year, setYear] = useState<number>(new Date().getFullYear());
  const [season, setSeason] = useState<Season>('spring');

  const [examPdf, setExamPdf] = useState<File | null>(null);
  const [ytlPdf, setYtlPdf] = useState<File | null>(null);
  const [solutionPdf, setSolutionPdf] = useState<File | null>(null);
  const [studentFile, setStudentFile] = useState<File | null>(null);

  const [missingErrors, setMissingErrors] = useState<string[]>([]);
  const [generalError, setGeneralError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [loadingStep, setLoadingStep] = useState<string>('');
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(0);

  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const pollTimerRef = useRef<NodeJS.Timeout | null>(null);
  const isPollingRef = useRef<boolean>(false);

  // Clear timers on unmount
  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      if (pollTimerRef.current) clearTimeout(pollTimerRef.current);
      isPollingRef.current = false;
    };
  }, []);

  const formatTimer = (totalSeconds: number) => {
    const mins = Math.floor(totalSeconds / 60);
    const secs = totalSeconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  // Optimization 1: Lean ingestion model.
  // Candidate work and at least one official reference (YTL HVP recommended) are required.
  const validateFiles = () => {
    const missing: string[] = [];
    if (!studentFile) {
      missing.push('Student submission (PDF or image)');
    }
    if (!ytlPdf && !solutionPdf && !examPdf) {
      missing.push('Official assessment instructions ("Hyvän vastauksen piirteet" / HVP) or solution guide');
    }
    return missing;
  };

  const handleGradeExam = async (e: React.FormEvent) => {
    e.preventDefault();
    setGeneralError(null);

    const missing = validateFiles();
    if (missing.length > 0) {
      setMissingErrors(missing);
      return;
    }
    setMissingErrors([]);

    // Check total upload size to prevent exceeding the proxy upload limit (32MB)
    const totalBytes =
      (examPdf?.size || 0) +
      (ytlPdf?.size || 0) +
      (solutionPdf?.size || 0) +
      (studentFile?.size || 0);
    const totalMB = totalBytes / (1024 * 1024);
    if (totalMB > 28) {
      setGeneralError(
        `Total file size is ${totalMB.toFixed(1)} MB, which exceeds the 28 MB limit. Please compress or optimize your PDF/image files before uploading.`
      );
      return;
    }

    setIsLoading(true);
    setElapsedSeconds(0);
    setLoadingStep('Uploading documents to server...');

    // Start UI elapsed timer
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);

    try {
      const formData = new FormData();
      formData.append('subject', subject);
      formData.append('year', year.toString());
      formData.append('season', season);
      if (examPdf) formData.append('examPdf', examPdf);
      if (ytlPdf) formData.append('ytlInstructionsPdf', ytlPdf);
      if (solutionPdf) formData.append('solutionPdf', solutionPdf);
      if (studentFile) formData.append('studentSubmissionFile', studentFile);

      const res = await fetch('/api/grade', {
        method: 'POST',
        body: formData,
      });

      // Defensive response parsing: prevent raw HTML/gateway text dumps
      const contentType = res.headers.get('content-type') || '';
      let data: any = null;
      if (contentType.includes('application/json')) {
        data = await res.json();
      } else {
        const text = await res.text();
        if (res.status === 504 || text.toLowerCase().includes('upstream request timeout') || text.toLowerCase().includes('gateway timeout')) {
          throw new Error('Upload timed out at upstream proxy. Please check your network and verify your files are compressed.');
        }
        if (res.status === 413 || text.toLowerCase().includes('payload too large') || text.toLowerCase().includes('too large')) {
          throw new Error('Uploaded files exceed the server size limit. Please ensure combined file size is under 28 MB.');
        }
        if (text.includes('<!doctype html') || text.includes('<html')) {
          if (text.includes('Starting Server') || text.includes('warmup')) {
            throw new Error('The server was temporarily restarting or warming up. Please wait 5 seconds and click "Grade Exam" again.');
          }
          throw new Error('The application session refreshed or the server was reconnecting. Please click "Grade Exam" again now.');
        }
        throw new Error(`Server returned HTTP ${res.status}: ${text.slice(0, 160)}`);
      }

      if (!res.ok && res.status !== 202) {
        throw new Error(data.error || 'Failed to submit grading job.');
      }

      // If server returned synchronous exam result directly (fallback)
      if (data.exam) {
        if (timerRef.current) clearInterval(timerRef.current);
        onExamGraded(data.exam);
        return;
      }

      // Asynchronous Job Polling Pattern
      const jobId = data.jobId;
      if (!jobId) {
        throw new Error('Server did not provide a valid grading job ID.');
      }

      setLoadingStep('Analyzing 40–80 pages of official criteria and student work with Gemini...');
      isPollingRef.current = true;

      // Start resilient polling loop
      let consecutiveErrors = 0;
      const pollJobStatus = async () => {
        if (!isPollingRef.current) return;

        try {
          const statusRes = await fetch(`/api/grade/status/${jobId}`);
          const statusContentType = statusRes.headers.get('content-type') || '';

          // The job registry lives in server memory, so a restart loses the job. Stop instead of polling forever.
          if (statusRes.status === 404) {
            isPollingRef.current = false;
            if (timerRef.current) clearInterval(timerRef.current);
            setIsLoading(false);
            setGeneralError('The grading job was lost because the server restarted. Please submit the exam again.');
            return;
          }

          if (statusContentType.includes('application/json')) {
            const statusData = await statusRes.json();
            consecutiveErrors = 0;

            if (statusData.stage) {
              setLoadingStep(statusData.stage);
            }

            if (statusData.status === 'completed' && statusData.exam) {
              isPollingRef.current = false;
              if (timerRef.current) clearInterval(timerRef.current);
              setIsLoading(false);
              onExamGraded(statusData.exam);
              return;
            }

            if (statusData.status === 'failed') {
              isPollingRef.current = false;
              if (timerRef.current) clearInterval(timerRef.current);
              setIsLoading(false);
              setGeneralError(statusData.error || 'Grading failed. Please check your uploaded files and try again.');
              return;
            }
          } else {
            consecutiveErrors++;
          }
        } catch (pollErr) {
          console.warn('[Polling warning]:', pollErr);
          consecutiveErrors++;
        }

        // Counts both failed requests and non-JSON replies (e.g. a proxy error page).
        if (consecutiveErrors > 15) {
          isPollingRef.current = false;
          if (timerRef.current) clearInterval(timerRef.current);
          setIsLoading(false);
          setGeneralError('Lost connection to grading service. Please check your internet connection and try again.');
          return;
        }

        // Schedule next poll in 2.5 seconds
        if (isPollingRef.current) {
          pollTimerRef.current = setTimeout(pollJobStatus, 2500);
        }
      };

      // Kick off initial poll after 2 seconds
      pollTimerRef.current = setTimeout(pollJobStatus, 2000);
    } catch (err: any) {
      if (timerRef.current) clearInterval(timerRef.current);
      if (pollTimerRef.current) clearTimeout(pollTimerRef.current);
      isPollingRef.current = false;
      setIsLoading(false);
      setLoadingStep('');
      setGeneralError(err.message || 'An unexpected error occurred during grading.');
    }
  };

  const handleLoadDemoExam = async (demoSubject: Subject) => {
    setIsLoading(true);
    setGeneralError(null);
    setMissingErrors([]);
    setLoadingStep(`Generating YTL ${demoSubject === 'math' ? 'Long Mathematics' : 'Physics'} benchmark grading...`);

    try {
      const res = await fetch('/api/grade-demo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ subject: demoSubject }),
      });
      const contentType = res.headers.get('content-type') || '';
      let data: any = null;
      if (contentType.includes('application/json')) {
        data = await res.json();
      } else {
        throw new Error(`Server returned unexpected response (${res.status}). Please try again.`);
      }
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to load demo exam.');
      }
      onExamGraded(data.exam);
    } catch (err: any) {
      setGeneralError(err.message || 'Could not load benchmark exam.');
    } finally {
      setIsLoading(false);
      setLoadingStep('');
    }
  };

  return (
    <div className="max-w-3xl mx-auto py-8 px-4 sm:px-6">
      <div className="mb-6">
        <h2 className="text-2xl font-bold text-zinc-900 tracking-tight">Grade Practice Exam</h2>
        <p className="text-sm text-zinc-600 mt-1">
          Upload official Finnish Matriculation Examination (YTL) documents and student submission for rigorous, criteria-based evaluation.
        </p>
      </div>

      {/* Quick Benchmark Demo Helper for immediate verification */}
      <div className="mb-6 p-4 bg-zinc-50 border border-zinc-200 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
        <div>
          <p className="font-semibold text-zinc-900 flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-zinc-700" />
            Quick Test / Benchmark Exam:
          </p>
          <p className="text-zinc-500 mt-0.5">
            Test the full grading, mistake review, and longitudinal skills pipeline immediately.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => handleLoadDemoExam('math')}
            disabled={isLoading}
            className="px-3 py-1.5 bg-white border border-zinc-300 hover:border-zinc-400 font-medium text-zinc-800 rounded shadow-xs hover:bg-zinc-50 transition-colors disabled:opacity-50"
          >
            Load Long Math Demo
          </button>
          <button
            type="button"
            onClick={() => handleLoadDemoExam('physics')}
            disabled={isLoading}
            className="px-3 py-1.5 bg-white border border-zinc-300 hover:border-zinc-400 font-medium text-zinc-800 rounded shadow-xs hover:bg-zinc-50 transition-colors disabled:opacity-50"
          >
            Load Physics Demo
          </button>
        </div>
      </div>

      {missingErrors.length > 0 && (
        <div className="mb-6 p-4 bg-rose-50 border border-rose-200 rounded-lg flex items-start gap-3 text-sm text-rose-800">
          <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Required files missing:</p>
            <ul className="list-disc list-inside mt-1 space-y-0.5 text-xs text-rose-700">
              {missingErrors.map((err, i) => (
                <li key={i}>{err}</li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {generalError && (
        <div className="mb-6 p-4 bg-rose-50 border border-rose-200 rounded-lg flex items-start gap-3 text-sm text-rose-800">
          <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Grading Error</p>
            <p className="text-xs text-rose-700 mt-0.5">{generalError}</p>
          </div>
        </div>
      )}

      <form onSubmit={handleGradeExam} className="bg-white border border-zinc-200 rounded-xl p-6 shadow-xs space-y-6">
        {/* Form Controls: Subject, Year, Season */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label htmlFor="subject-select" className="block text-xs font-semibold uppercase tracking-wider text-zinc-700 mb-1.5">
              Subject
            </label>
            <select
              id="subject-select"
              value={subject}
              onChange={(e) => setSubject(e.target.value as Subject)}
              className="w-full px-3 py-2 border border-zinc-300 rounded-md text-sm font-medium text-zinc-900 bg-white focus:outline-none focus:ring-2 focus:ring-zinc-900"
            >
              <option value="math">Long Mathematics</option>
              <option value="physics">Physics</option>
            </select>
          </div>

          <div>
            <label htmlFor="year-input" className="block text-xs font-semibold uppercase tracking-wider text-zinc-700 mb-1.5">
              Year
            </label>
            <input
              id="year-input"
              type="number"
              min={1990}
              max={2030}
              value={year}
              onChange={(e) => setYear(parseInt(e.target.value, 10) || year)}
              className="w-full px-3 py-2 border border-zinc-300 rounded-md text-sm font-medium text-zinc-900 bg-white focus:outline-none focus:ring-2 focus:ring-zinc-900"
              required
            />
          </div>

          <div>
            <label htmlFor="season-select" className="block text-xs font-semibold uppercase tracking-wider text-zinc-700 mb-1.5">
              Season
            </label>
            <select
              id="season-select"
              value={season}
              onChange={(e) => setSeason(e.target.value as Season)}
              className="w-full px-3 py-2 border border-zinc-300 rounded-md text-sm font-medium text-zinc-900 bg-white focus:outline-none focus:ring-2 focus:ring-zinc-900"
            >
              <option value="spring">Spring (Kevät)</option>
              <option value="autumn">Autumn (Syksy)</option>
            </select>
          </div>
        </div>

        <hr className="border-zinc-200" />

        {/* Token Optimization Notice */}
        <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-900 flex items-start gap-3">
          <Zap className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            <p className="font-semibold text-emerald-950">
              Lean 2-File Submission Enabled (Token-Optimized)
            </p>
            <p className="text-[11px] text-emerald-800 leading-relaxed">
              Only the <strong>YTL Assessment Instructions (HVP)</strong> and your <strong>Student Submission</strong> are required! The HVP already contains complete problem texts, point rubrics, and model answers. Skipping redundant 60-page solution guides saves &gt;70% token overhead and avoids API rate limits.
            </p>
          </div>
        </div>

        {/* File Uploads Section */}
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <FileUploadBox
              id="file-ytl-pdf"
              label="1. YTL Assessment Instructions (HVP) [Recommended]"
              sublabel="Hyvän vastauksen piirteet & point allocations (.pdf) — primary rubric"
              accept=".pdf,application/pdf"
              file={ytlPdf}
              onFileSelect={setYtlPdf}
              isMissing={missingErrors.includes('Official assessment instructions ("Hyvän vastauksen piirteet" / HVP) or solution guide')}
            />

            <FileUploadBox
              id="file-student-file"
              label="2. Student Submission [Required]"
              sublabel="Handwritten or typed student calculations (.pdf, .png, .jpg)"
              accept=".pdf,image/png,image/jpeg,image/webp"
              file={studentFile}
              onFileSelect={setStudentFile}
              isMissing={missingErrors.includes('Student submission (PDF or image)')}
            />

            <FileUploadBox
              id="file-exam-pdf"
              label="3. Official Exam PDF [Optional]"
              sublabel="Task questions document (.pdf) — optional supplement"
              accept=".pdf,application/pdf"
              file={examPdf}
              onFileSelect={setExamPdf}
            />

            <FileUploadBox
              id="file-solution-pdf"
              label="4. Official Solution / Model Answer [Optional]"
              sublabel="External model answer (e.g. Mafynetti) — optional supplement"
              accept=".pdf,application/pdf"
              file={solutionPdf}
              onFileSelect={setSolutionPdf}
            />
          </div>
        </div>

        {/* Active Async Grading Progress Display */}
        {isLoading && (
          <div
            id="grading-progress-banner"
            className="p-4 bg-zinc-50 border border-zinc-200 rounded-lg space-y-2 text-xs"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-semibold text-zinc-900">
                <Loader2 className="w-4 h-4 animate-spin text-zinc-700 shrink-0" />
                <span>{loadingStep || 'Evaluating Examination...'}</span>
              </div>
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-white border border-zinc-200 font-mono font-medium text-zinc-700 shrink-0">
                <Clock className="w-3.5 h-3.5 text-zinc-400" />
                <span>{formatTimer(elapsedSeconds)}</span>
              </div>
            </div>
            <p className="text-[11px] text-zinc-500 leading-relaxed">
              Evaluating official assessment criteria and student calculations with mixed-resolution multimodal ingestion and context caching. Your connection is protected from gateway timeouts.
            </p>
          </div>
        )}

        {/* Submit Button */}
        <div className="pt-2">
          <button
            id="btn-grade-exam"
            type="submit"
            disabled={isLoading}
            className="w-full py-3 px-6 bg-zinc-900 hover:bg-zinc-800 text-white font-semibold rounded-lg shadow-sm flex items-center justify-center gap-2 transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer text-sm"
          >
            {isLoading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin text-zinc-300" />
                <span>Evaluating Examination ({formatTimer(elapsedSeconds)})...</span>
              </>
            ) : (
              <>
                <span>Grade Exam</span>
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>
        </div>
      </form>
    </div>
  );
}
