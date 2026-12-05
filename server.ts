import express from 'express';
import path from 'path';
import multer from 'multer';
import dotenv from 'dotenv';
import { createServer as createViteServer } from 'vite';
import {
  gradeExam,
  reviewMistakes,
  gradeRevisionProblem,
  gradeTypedAnswer,
  GradeTypedAnswerParams,
  TypedAnswerImage,
  generateHintLadder,
  parseExamPdfWithGemini,
  UploadedFilePart,
  formatFriendlyErrorMessage,
  checkHasReference,
} from './server/geminiService';
import {
  getExams,
  getExamById,
  saveExam,
  deleteExam,
  getRevisions,
  getRevisionById,
  saveRevision,
  deleteRevision,
} from './server/storage';
import { GradedExam, RevisionGradingResult, HintLadderResult } from './src/types';

dotenv.config();

const app = express();
const PORT = 3000;

// Body parsers with generous limits for JSON
app.use(express.json({ limit: '20mb' }));
app.use(express.urlencoded({ extended: true, limit: '20mb' }));

// Multer memory storage (up to 50MB per file)
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024 },
});

// API Routes FIRST
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Get all saved exams
app.get('/api/exams', async (req, res) => {
  try {
    const exams = await getExams();
    res.json({ success: true, exams });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// Get a single exam by ID
app.get('/api/exams/:id', async (req, res) => {
  try {
    const exam = await getExamById(req.params.id);
    if (!exam) {
      return res.status(404).json({ success: false, error: 'Exam not found' });
    }
    res.json({ success: true, exam });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// Delete an exam
app.delete('/api/exams/:id', async (req, res) => {
  try {
    const deleted = await deleteExam(req.params.id);
    if (!deleted) {
      return res.status(404).json({ success: false, error: 'Exam not found or already deleted' });
    }
    res.json({ success: true, message: 'Exam deleted successfully' });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// Update an exam (e.g. to persist user auto-graded Osa 1 score)
app.put('/api/exams/:id', async (req, res) => {
  try {
    const existing = await getExamById(req.params.id);
    if (!existing) {
      return res.status(404).json({ success: false, error: 'Exam not found' });
    }
    const updatedExam: GradedExam = {
      ...existing,
      ...req.body,
      id: existing.id,
    };
    await saveExam(updatedExam);
    res.json({ success: true, exam: updatedExam });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// In-memory grading job registry with automatic expiration
interface GradingJob {
  id: string;
  status: 'processing' | 'completed' | 'failed';
  stage: string;
  createdAt: number;
  updatedAt: number;
  exam?: GradedExam;
  error?: string;
}

interface RevisionJob {
  id: string;
  status: 'processing' | 'completed' | 'failed';
  stage: string;
  createdAt: number;
  updatedAt: number;
  revision?: RevisionGradingResult;
  error?: string;
}

interface HintJob {
  id: string;
  status: 'processing' | 'completed' | 'failed';
  stage: string;
  createdAt: number;
  updatedAt: number;
  result?: HintLadderResult;
  error?: string;
}

const gradingJobs = new Map<string, GradingJob>();
const revisionJobs = new Map<string, RevisionJob>();
const hintJobs = new Map<string, HintJob>();
const typedAnswerJobs = new Map<string, RevisionJob>();

// Cleanup jobs older than 2 hours periodically
setInterval(() => {
  const now = Date.now();
  for (const [id, job] of gradingJobs.entries()) {
    if (now - job.createdAt > 2 * 60 * 60 * 1000) {
      gradingJobs.delete(id);
    }
  }
  for (const [id, job] of revisionJobs.entries()) {
    if (now - job.createdAt > 2 * 60 * 60 * 1000) {
      revisionJobs.delete(id);
    }
  }
  for (const [id, job] of hintJobs.entries()) {
    if (now - job.createdAt > 2 * 60 * 60 * 1000) {
      hintJobs.delete(id);
    }
  }
  for (const [id, job] of typedAnswerJobs.entries()) {
    if (now - job.createdAt > 2 * 60 * 60 * 1000) {
      typedAnswerJobs.delete(id);
    }
  }
}, 10 * 60 * 1000);

// Grade exam endpoint with 4 uploaded files (Asynchronous Job Pattern)
// Immediately returns 202 Accepted with a jobId to prevent 504 Gateway Timeouts
app.post(
  '/api/grade',
  upload.fields([
    { name: 'examPdf', maxCount: 1 },
    { name: 'ytlInstructionsPdf', maxCount: 1 },
    { name: 'solutionPdf', maxCount: 1 },
    { name: 'studentSubmissionFile', maxCount: 1 },
  ]),
  async (req, res) => {
    try {
      const { subject, year, season } = req.body;

      // Subject validation
      if (!subject || (subject !== 'math' && subject !== 'physics')) {
        return res.status(400).json({
          success: false,
          error: 'Please select a valid subject: Long Mathematics or Physics.',
        });
      }

      const parsedYear = parseInt(year, 10);
      if (!parsedYear || isNaN(parsedYear) || parsedYear < 1900 || parsedYear > 2100) {
        return res.status(400).json({
          success: false,
          error: 'Please enter a valid numeric year (e.g. 2023).',
        });
      }

      if (!season || (season !== 'spring' && season !== 'autumn')) {
        return res.status(400).json({
          success: false,
          error: 'Please select a valid season: Spring or Autumn.',
        });
      }

      // Optimization 1: Lean ingestion model.
      // Candidate work and at least one official reference (YTL HVP, solution, or exam) are required.
      const files = req.files as { [fieldname: string]: Express.Multer.File[] } | undefined;
      const missingFiles: string[] = [];

      const hasStudentSubmission = !!files?.studentSubmissionFile?.[0];
      const hasReference = !!(files?.ytlInstructionsPdf?.[0] || files?.solutionPdf?.[0] || files?.examPdf?.[0]);

      if (!hasStudentSubmission) {
        missingFiles.push('Student submission (PDF or image)');
      }
      if (!hasReference) {
        missingFiles.push('Official assessment instructions ("Hyvän vastauksen piirteet" / HVP) or official solution guide');
      }

      if (missingFiles.length > 0) {
        return res.status(400).json({
          success: false,
          error: `Missing required file(s): ${missingFiles.join(', ')}. Please upload your student submission and at least one official reference document (YTL HVP is recommended).`,
          missingFiles,
        });
      }

      const examFile: UploadedFilePart | undefined = files?.examPdf?.[0]
        ? {
            fieldname: 'examPdf',
            originalname: files.examPdf[0].originalname,
            mimetype: files.examPdf[0].mimetype,
            buffer: files.examPdf[0].buffer,
          }
        : undefined;

      const ytlFile: UploadedFilePart | undefined = files?.ytlInstructionsPdf?.[0]
        ? {
            fieldname: 'ytlInstructionsPdf',
            originalname: files.ytlInstructionsPdf[0].originalname,
            mimetype: files.ytlInstructionsPdf[0].mimetype,
            buffer: files.ytlInstructionsPdf[0].buffer,
          }
        : undefined;

      const solutionFile: UploadedFilePart | undefined = files?.solutionPdf?.[0]
        ? {
            fieldname: 'solutionPdf',
            originalname: files.solutionPdf[0].originalname,
            mimetype: files.solutionPdf[0].mimetype,
            buffer: files.solutionPdf[0].buffer,
          }
        : undefined;

      const studentFile: UploadedFilePart = {
        fieldname: 'studentSubmissionFile',
        originalname: files!.studentSubmissionFile[0].originalname,
        mimetype: files!.studentSubmissionFile[0].mimetype,
        buffer: files!.studentSubmissionFile[0].buffer,
      };

      // Create unique Job ID
      const jobId = 'job_' + Date.now() + '_' + Math.random().toString(36).substring(2, 8);

      gradingJobs.set(jobId, {
        id: jobId,
        status: 'processing',
        stage: 'Ingesting lean reference documents & initiating Gemini grading engine...',
        createdAt: Date.now(),
        updatedAt: Date.now(),
      });

      // Respond immediately with 202 Accepted in < 500ms
      res.status(202).json({
        success: true,
        jobId,
        status: 'processing',
        message: 'Grading job accepted and started in background.',
      });

      // Execute grading asynchronously in background event loop
      (async () => {
        try {
          console.log(`[GradingJob ${jobId}] Starting background evaluation for ${subject} ${parsedYear} (${season})...`);
          const job = gradingJobs.get(jobId);
          if (job) {
            job.stage = 'Analyzing official scoring rubrics & student calculations...';
            job.updatedAt = Date.now();
          }

          const gradedExam = await gradeExam({
            subject,
            year: parsedYear,
            season,
            examFile,
            ytlFile,
            solutionFile,
            studentFile,
          });

          await saveExam(gradedExam);

          const currentJob = gradingJobs.get(jobId);
          if (currentJob) {
            currentJob.status = 'completed';
            currentJob.stage = 'Grading completed successfully.';
            currentJob.exam = gradedExam;
            currentJob.updatedAt = Date.now();
          }
          console.log(`[GradingJob ${jobId}] Finished successfully.`);
        } catch (error: any) {
          console.error(`[GradingJob ${jobId}] Failed:`, error);
          const currentJob = gradingJobs.get(jobId);
          if (currentJob) {
            currentJob.status = 'failed';
            currentJob.stage = 'Grading failed.';
            currentJob.error = formatFriendlyErrorMessage(error);
            currentJob.updatedAt = Date.now();
          }
        }
      })();
    } catch (error: any) {
      console.error('Grading setup error:', error);
      res.status(500).json({
        success: false,
        error: formatFriendlyErrorMessage(error),
      });
    }
  }
);

// Poll status of a background grading job
app.get('/api/grade/status/:jobId', (req, res) => {
  const job = gradingJobs.get(req.params.jobId);
  if (!job) {
    return res.status(404).json({
      success: false,
      error: 'Grading job not found or has expired.',
    });
  }

  const elapsedSeconds = Math.floor((Date.now() - job.createdAt) / 1000);

  if (job.status === 'completed') {
    return res.json({
      success: true,
      status: 'completed',
      stage: job.stage,
      elapsedSeconds,
      exam: job.exam,
    });
  }

  if (job.status === 'failed') {
    return res.json({
      success: false,
      status: 'failed',
      stage: job.stage,
      elapsedSeconds,
      error: job.error || 'Grading failed.',
    });
  }

  return res.json({
    success: true,
    status: 'processing',
    stage: job.stage,
    elapsedSeconds,
  });
});

// Endpoint to check whether active reference criteria is pre-warmed / cached
app.get('/api/reference-status', (req, res) => {
  const sha256 = typeof req.query.sha256 === 'string' ? req.query.sha256 : undefined;
  const examKey = typeof req.query.examKey === 'string' ? req.query.examKey : undefined;
  const examId = typeof req.query.examId === 'string' ? req.query.examId : undefined;
  const subject = typeof req.query.subject === 'string' ? req.query.subject : undefined;
  const year = req.query.year ? Number(req.query.year) : undefined;
  const season = typeof req.query.season === 'string' ? req.query.season : undefined;

  const derivedExamKey = examKey || (subject && year && season ? `${subject}_${year}_${season}` : undefined);

  const status = checkHasReference({
    sha256,
    examKey: derivedExamKey,
    examId,
  });

  res.json({
    success: true,
    hasCachedReference: status.hasReference,
    examKey: status.examKey || derivedExamKey,
    sha256: status.sha256,
    expiresAt: status.expiresAt,
  });
});

// Revision Problem Grader endpoint (Dual-PDF or Cached Context: Student redone work + official HVP)
// Uses asynchronous background job pattern to prevent any gateway timeout
app.post(
  '/api/grade-revision',
  upload.fields([
    { name: 'studentSubmissionFile', maxCount: 1 },
    { name: 'hvpPdf', maxCount: 1 },
  ]),
  async (req, res) => {
    try {
      const files = req.files as { [fieldname: string]: Express.Multer.File[] } | undefined;

      if (!files?.studentSubmissionFile?.[0]) {
        return res.status(400).json({
          success: false,
          error: "Please upload the student's redone solution file (PDF or image).",
        });
      }

      const examKey = (req.body.examKey || '').trim() || (req.body.subject && req.body.year && req.body.season ? `${req.body.subject}_${req.body.year}_${req.body.season}` : undefined);
      const examId = (req.body.examId || '').trim() || undefined;

      const hasCached = checkHasReference({ examKey, examId }).hasReference;

      if (!files?.hvpPdf?.[0] && !hasCached) {
        return res.status(400).json({
          success: false,
          error: "Please upload the official YTL Hyvän vastauksen piirteet (HVP) assessment criteria PDF, or select a graded exam with pre-warmed criteria.",
        });
      }

      const studentFile: UploadedFilePart = {
        fieldname: 'studentSubmissionFile',
        originalname: files.studentSubmissionFile[0].originalname,
        mimetype: files.studentSubmissionFile[0].mimetype,
        buffer: files.studentSubmissionFile[0].buffer,
      };

      const hvpFile: UploadedFilePart | undefined = files?.hvpPdf?.[0]
        ? {
            fieldname: 'hvpPdf',
            originalname: files.hvpPdf[0].originalname,
            mimetype: files.hvpPdf[0].mimetype,
            buffer: files.hvpPdf[0].buffer,
          }
        : undefined;

      const taskNumberHint = (req.body.taskNumberHint || '').trim() || undefined;
      const subject = req.body.subject === 'physics' ? 'physics' : req.body.subject === 'math' ? 'math' : undefined;

      const jobId = 'revjob_' + Date.now() + '_' + Math.random().toString(36).substring(2, 8);

      revisionJobs.set(jobId, {
        id: jobId,
        status: 'processing',
        stage: hasCached && !hvpFile
          ? 'Reusing pre-warmed YTL criteria context cache & evaluating revision...'
          : 'Ingesting student solution & official HVP rubric into Gemini reasoning engine...',
        createdAt: Date.now(),
        updatedAt: Date.now(),
      });

      // Respond immediately with 202 Accepted
      res.status(202).json({
        success: true,
        jobId,
        status: 'processing',
        message: 'Revision grading job accepted and started in background.',
      });

      // Execute grading in background
      (async () => {
        try {
          console.log(`[RevisionJob ${jobId}] Evaluating revision problem (task hint: "${taskNumberHint || 'auto-detect'}", examKey: ${examKey || 'none'})...`);
          const job = revisionJobs.get(jobId);
          if (job) {
            job.stage = 'Matching student reasoning steps line-by-line against official HVP criteria...';
            job.updatedAt = Date.now();
          }

          const revisionResult = await gradeRevisionProblem({
            studentFile,
            hvpFile,
            examKey,
            examId,
            taskNumberHint,
            subject,
          });

          await saveRevision(revisionResult);

          const currentJob = revisionJobs.get(jobId);
          if (currentJob) {
            currentJob.status = 'completed';
            currentJob.stage = 'Revision grading completed successfully.';
            currentJob.revision = revisionResult;
            currentJob.updatedAt = Date.now();
          }
          console.log(`[RevisionJob ${jobId}] Finished successfully.`);
        } catch (error: any) {
          console.error(`[RevisionJob ${jobId}] Failed:`, error);
          const currentJob = revisionJobs.get(jobId);
          if (currentJob) {
            currentJob.status = 'failed';
            currentJob.stage = 'Revision grading failed.';
            currentJob.error = formatFriendlyErrorMessage(error);
            currentJob.updatedAt = Date.now();
          }
        }
      })();
    } catch (error: any) {
      console.error('Revision grading setup error:', error);
      res.status(500).json({
        success: false,
        error: formatFriendlyErrorMessage(error),
      });
    }
  }
);

// Poll status of a revision grading job
app.get('/api/grade-revision/status/:jobId', (req, res) => {
  const job = revisionJobs.get(req.params.jobId);
  if (!job) {
    return res.status(404).json({
      success: false,
      error: 'Revision job not found or has expired.',
    });
  }

  const elapsedSeconds = Math.floor((Date.now() - job.createdAt) / 1000);

  if (job.status === 'completed') {
    return res.json({
      success: true,
      status: 'completed',
      stage: job.stage,
      elapsedSeconds,
      revision: job.revision,
    });
  }

  if (job.status === 'failed') {
    return res.json({
      success: false,
      status: 'failed',
      stage: job.stage,
      elapsedSeconds,
      error: job.error || 'Revision grading failed.',
    });
  }

  return res.json({
    success: true,
    status: 'processing',
    stage: job.stage,
    elapsedSeconds,
  });
});

// Typed-answer grader: ONE answer typed in a browser exam (e.g. the Valkolakki.com extension)
// graded against that task's HVP text. JSON body; same async job pattern as /api/grade-revision.
const TYPED_ANSWER_SUBJECTS = ['math', 'physics', 'chemistry'] as const;
const MAX_TYPED_ANSWER_IMAGES = 8;

function asTrimmedString(value: unknown, maxLength: number): string {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : '';
}

/** Validates the request body; returns the grading params or an error message for a 400. */
function parseTypedAnswerBody(body: any): GradeTypedAnswerParams | string {
  if (!body || typeof body !== 'object') return 'Request body must be JSON.';

  const subject = body.subject;
  if (!TYPED_ANSWER_SUBJECTS.includes(subject)) {
    return `Unsupported subject "${subject}". Supported: ${TYPED_ANSWER_SUBJECTS.join(', ')}.`;
  }

  const answerText = asTrimmedString(body.answerText, 50_000);
  const hvpText = asTrimmedString(body.hvpText, 50_000);
  const questionId = asTrimmedString(body.questionId, 40);
  const questionText = asTrimmedString(body.questionText, 30_000);

  const rawImages: unknown[] = Array.isArray(body.answerImages) ? body.answerImages : [];
  if (rawImages.length > MAX_TYPED_ANSWER_IMAGES) {
    return `Too many images (${rawImages.length}); at most ${MAX_TYPED_ANSWER_IMAGES} are graded.`;
  }
  const answerImages: TypedAnswerImage[] = [];
  for (const img of rawImages as any[]) {
    if (!img || typeof img.dataBase64 !== 'string' || !/^image\/(png|jpeg|webp|gif)$/.test(img.mimeType)) {
      return 'Each answer image needs a mimeType (png, jpeg, webp or gif) and dataBase64.';
    }
    answerImages.push({ mimeType: img.mimeType, dataBase64: img.dataBase64 });
  }

  if (!hvpText) return 'hvpText is required: open the task\'s "Hyvän vastauksen piirteet" first.';
  if (!questionId) return 'questionId is required.';
  if (!answerText && answerImages.length === 0) return 'The answer is empty: nothing to grade.';

  const maxScore = Number(body.maxScore);
  return {
    subject,
    mathLevel: body.mathLevel === 'lyhyt' ? 'lyhyt' : body.mathLevel === 'pitka' ? 'pitka' : undefined,
    language: body.language === 'en' ? 'en' : 'fi',
    source: body.source === 'valkolakki' ? 'valkolakki' : undefined,
    examKey: asTrimmedString(body.examKey, 200) || undefined,
    examTitle: asTrimmedString(body.examTitle, 200) || undefined,
    questionId,
    questionText,
    maxScore: Number.isFinite(maxScore) && maxScore > 0 ? maxScore : undefined,
    answerText,
    answerImages,
    hvpText,
    hvpVersion: asTrimmedString(body.hvpVersion, 40) || undefined,
  };
}

app.post('/api/grade-answer', (req, res) => {
  const params = parseTypedAnswerBody(req.body);
  if (typeof params === 'string') {
    return res.status(400).json({ success: false, error: params });
  }

  const jobId = 'ans_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7);
  typedAnswerJobs.set(jobId, {
    id: jobId,
    status: 'processing',
    stage: `Grading task ${params.questionId} against the HVP...`,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  });
  res.status(202).json({ success: true, jobId });

  (async () => {
    const job = typedAnswerJobs.get(jobId);
    try {
      const revision = await gradeTypedAnswer(params);
      await saveRevision(revision);
      if (job) {
        job.status = 'completed';
        job.stage = 'Grading completed.';
        job.revision = revision;
        job.updatedAt = Date.now();
      }
      console.log(`[TypedAnswerJob ${jobId}] ${params.subject} ${params.questionId}: ${revision.totalScore}/${revision.maxScore}`);
    } catch (error: any) {
      console.error(`[TypedAnswerJob ${jobId}] Failed:`, error);
      if (job) {
        job.status = 'failed';
        job.stage = 'Grading failed.';
        job.error = formatFriendlyErrorMessage(error);
        job.updatedAt = Date.now();
      }
    }
  })();
});

app.get('/api/grade-answer/status/:jobId', (req, res) => {
  const job = typedAnswerJobs.get(req.params.jobId);
  if (!job) {
    return res.status(404).json({ success: false, error: 'Grading job not found or has expired.' });
  }
  const elapsedSeconds = Math.floor((Date.now() - job.createdAt) / 1000);
  if (job.status === 'completed') {
    return res.json({ success: true, status: 'completed', stage: job.stage, elapsedSeconds, revision: job.revision });
  }
  if (job.status === 'failed') {
    return res.json({ success: false, status: 'failed', stage: job.stage, elapsedSeconds, error: job.error || 'Grading failed.' });
  }
  return res.json({ success: true, status: 'processing', stage: job.stage, elapsedSeconds });
});

// Get all saved revisions
app.get('/api/revisions', async (req, res) => {
  try {
    const revisions = await getRevisions();
    res.json({ success: true, revisions });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// Get a single revision by ID
app.get('/api/revisions/:id', async (req, res) => {
  try {
    const revision = await getRevisionById(req.params.id);
    if (!revision) {
      return res.status(404).json({ success: false, error: 'Revision not found' });
    }
    res.json({ success: true, revision });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// Delete a revision
app.delete('/api/revisions/:id', async (req, res) => {
  try {
    const deleted = await deleteRevision(req.params.id);
    if (!deleted) {
      return res.status(404).json({ success: false, error: 'Revision not found' });
    }
    res.json({ success: true, message: 'Revision deleted successfully' });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// Hint Ladder endpoint (Asynchronous Background Job)
app.post(
  '/api/hints',
  upload.fields([
    { name: 'studentFile', maxCount: 1 },
    { name: 'hvpPdf', maxCount: 1 },
    { name: 'hvpFile', maxCount: 1 },
  ]),
  async (req, res) => {
    try {
      const files = req.files as { [fieldname: string]: Express.Multer.File[] } | undefined;
      const hvpUpload = files?.hvpPdf?.[0] || files?.hvpFile?.[0];

      const examKey = (req.body.examKey || '').trim() || (req.body.subject && req.body.year && req.body.season ? `${req.body.subject}_${req.body.year}_${req.body.season}` : undefined);
      const examId = (req.body.examId || '').trim() || undefined;

      const hasCached = checkHasReference({ examKey, examId }).hasReference;

      if (!hvpUpload && !hasCached) {
        return res.status(400).json({
          success: false,
          error:
            'Please upload the official YTL "Hyvän vastauksen piirteet" (HVP) assessment criteria PDF, or select an exam with pre-warmed criteria.',
        });
      }

      const hvpFile: UploadedFilePart | undefined = hvpUpload
        ? {
            fieldname: 'hvpPdf',
            originalname: hvpUpload.originalname,
            mimetype: hvpUpload.mimetype,
            buffer: hvpUpload.buffer,
          }
        : undefined;

      let studentFile: UploadedFilePart | undefined;
      if (files?.studentFile?.[0]) {
        studentFile = {
          fieldname: 'studentFile',
          originalname: files.studentFile[0].originalname,
          mimetype: files.studentFile[0].mimetype,
          buffer: files.studentFile[0].buffer,
        };
      }

      const studentText = (req.body.studentText || '').trim() || undefined;
      const taskLabel = (req.body.taskLabel || '').trim() || undefined;
      const stuckContext = (req.body.stuckContext || '').trim() || undefined;
      const subject = req.body.subject === 'physics' ? 'physics' : 'math';

      const jobId = 'hintjob_' + Date.now() + '_' + Math.random().toString(36).substring(2, 8);

      hintJobs.set(jobId, {
        id: jobId,
        status: 'processing',
        stage: hasCached && !hvpFile
          ? 'Reusing pre-warmed YTL criteria context cache & analyzing prompt...'
          : 'Ingesting HVP criteria & your partial work into Gemini reasoning model...',
        createdAt: Date.now(),
        updatedAt: Date.now(),
      });

      // Return 202 Accepted immediately
      res.status(202).json({
        success: true,
        jobId,
        status: 'processing',
        message: 'Hint ladder generation started in background.',
      });

      // Background processing
      (async () => {
        try {
          console.log(`[HintJob ${jobId}] Starting progressive hint generation for ${taskLabel || 'task'} (${subject}, examKey: ${examKey || 'none'})...`);
          const job = hintJobs.get(jobId);
          if (job) {
            job.stage = 'Analyzing mathematical foundation & calibrating anti-spoiler tiers...';
            job.updatedAt = Date.now();
          }

          const result = await generateHintLadder({
            studentFile,
            studentText,
            hvpFile,
            examKey,
            examId,
            taskLabel,
            stuckContext,
            subject,
          });

          const currentJob = hintJobs.get(jobId);
          if (currentJob) {
            currentJob.status = 'completed';
            currentJob.stage = 'Progressive hint ladder generated successfully.';
            currentJob.result = result;
            currentJob.updatedAt = Date.now();
          }
          console.log(`[HintJob ${jobId}] Completed successfully.`);
        } catch (error: any) {
          console.error(`[HintJob ${jobId}] Failed:`, error);
          const currentJob = hintJobs.get(jobId);
          if (currentJob) {
            currentJob.status = 'failed';
            currentJob.stage = 'Failed to generate hints.';
            currentJob.error = formatFriendlyErrorMessage(error);
            currentJob.updatedAt = Date.now();
          }
        }
      })();
    } catch (error: any) {
      console.error('Hint ladder setup error:', error);
      res.status(500).json({
        success: false,
        error: formatFriendlyErrorMessage(error),
      });
    }
  }
);

// Poll status of a hint job
app.get('/api/hints/status/:jobId', (req, res) => {
  const job = hintJobs.get(req.params.jobId);
  if (!job) {
    return res.status(404).json({
      success: false,
      error: 'Hint job not found or has expired.',
    });
  }

  const elapsedSeconds = Math.floor((Date.now() - job.createdAt) / 1000);

  if (job.status === 'completed') {
    return res.json({
      success: true,
      status: 'completed',
      stage: job.stage,
      elapsedSeconds,
      result: job.result,
    });
  }

  if (job.status === 'failed') {
    return res.json({
      success: false,
      status: 'failed',
      stage: job.stage,
      elapsedSeconds,
      error: job.error || 'Hint generation failed.',
    });
  }

  return res.json({
    success: true,
    status: 'processing',
    stage: job.stage,
    elapsedSeconds,
  });
});

// Demo Hint Ladder endpoint for instant demonstration without uploading files
app.post('/api/hints-demo', async (req, res) => {
  try {
    const { subject = 'math', taskLabel = 'Task 4b' } = req.body;
    const isMath = subject === 'math';

    const demoResult: HintLadderResult = isMath
      ? {
          id: 'hint_demo_' + Date.now(),
          createdAt: new Date().toISOString(),
          taskLabel: taskLabel || 'Tehtävä 4b (Pitkä matematiikka K2023)',
          subject: 'math',
          userStuckContext: 'Olen derivoinut funktion ja löytänyt derivaatan nollakohdan, mutta en ole varma miten saan suljetulla välillä suurimman ja pienimmän arvon.',
          tier1: {
            title: 'Gentle Nudge (Suunta / Teoria)',
            concept: 'Jatkuvan funktion ääriarvolause suljetulla välillä',
            nudge:
              'Muista Weierstrassin lause: suljetulla välillä $[a, b]$ jatkuva funktio saavuttaa aina suurimman ja pienimmän arvonsa. Nämä ääriarvot voivat sijaita vain kahdessa paikassa: välin sisällä olevissa derivaatan nollakohdissa tai välin päätepisteissä.',
          },
          tier2: {
            title: 'Sanity Check (Oman luonnoksen tarkistus)',
            isWorkCorrectSoFar: true,
            hasSlip: false,
            draftAnalysis:
              'Derivaattasi $f\'(x) = 3x^2 - 6x$ ja sen nollakohdat $x = 0$ ja $x = 2$ on laskettu täysin oikein. Pohjatyösi on virheetön ja noudattaa YTL-kriteerejä.',
          },
          tier3: {
            title: 'Guiding Question (Sokraattinen vinkki)',
            guidingQuestion:
              'Mitä arvoja funktio $f(x)$ saa tarkasteltavan välin $[-1, 3]$ päätepisteissä verrattuna derivaatan nollakohtiin?',
            thinkingFocus:
              'Laske funktion alkuperäiset arvot (ei derivaatan arvoja!) pisteissä $x = -1$, $x = 0$, $x = 2$ ja $x = 3$.',
          },
          tier4: {
            title: 'Next Step Only (Seuraava välivaihe)',
            nextStepAction: 'Muodosta arvojen vertailutaulukko tai luettele funktioarvot kriittisissä pisteissä.',
            nextStepFormula:
              '$$f(-1) = (-1)^3 - 3(-1)^2 + 2 = -2, \\quad f(0) = 2, \\quad f(2) = -2, \\quad f(3) = 2$$',
            encouragement:
              'Nyt vertaa näitä neljää saatua arvoa toisiinsa ja nimeä selkeästi suurin ja pienin arvo vastausriville.',
          },
          fullSolution: {
            finalAnswer: 'Suurin arvo on $2$ (pisteissä $x = 0$ ja $x = 3$) ja pienin arvo on $-2$ (pisteissä $x = -1$ ja $x = 2$).',
            keyDerivation:
              '1. Derivointi $f\'(x) = 3x^2 - 6x = 3x(x - 2)$.\n2. Nollakohdat $x = 0 \\in [-1, 3]$ ja $x = 2 \\in [-1, 3]$.\n3. Funktion arvojen laskenta nollakohdissa ja päätepisteissä.\n4. Arvojen vertailu ja johtopäätös suurimmasta ja pienimmästä arvosta (12/12 p).',
          },
        }
      : {
          id: 'hint_demo_' + Date.now(),
          createdAt: new Date().toISOString(),
          taskLabel: taskLabel || 'Tehtävä 3.2 (Fysiikka S2023)',
          subject: 'physics',
          userStuckContext: 'Sain laskettua kappaleen nopeuden mäen alla, mutta en tiedä miten selvittää milloin se irtoaa kaarevasta pinnasta.',
          tier1: {
            title: 'Gentle Nudge (Suunta / Teoria)',
            concept: 'Newtonin II laki ympyräliikkeessä & irtoamisehto',
            nudge:
              'Tarkastele kappaletta kaarevalla radalla radiaalisuunnassa (radan keskipistettä kohti). Mitkä voimat vaikuttavat tähän suuntaan, ja mitä tukivoimalle $N$ tapahtuu täsmälleen sillä hetkellä, kun kappale irtoaa alustasta?',
          },
          tier2: {
            title: 'Sanity Check (Oman luonnoksen tarkistus)',
            isWorkCorrectSoFar: true,
            hasSlip: false,
            draftAnalysis:
              'Energiaperiaatteen soveltaminen nopeuden lausekkeelle $v(\\theta) = \\sqrt{2gR(1 - \\cos\\theta)}$ on täysin oikein johdettu.',
          },
          tier3: {
            title: 'Guiding Question (Sokraattinen vinkki)',
            guidingQuestion:
              'Kun kirjoitat radiaalisen liikeyhtälön $\\sum F_r = m a_n$, mikä arvo normaalivoimalla $N$ on irtoamishetkellä?',
            thinkingFocus:
              'Muista, että normaali tukivoima mittaa kosketusta pintaan: irtoamishetkellä $N = 0$. Yhdistä tämä ja normaalikiihtyvyys $a_n = \\frac{v^2}{R}$.',
          },
          tier4: {
            title: 'Next Step Only (Seuraava välivaihe)',
            nextStepAction: 'Aseta radiaalisuunnan liikeyhtälöön $N = 0$ ja sijoita aiemmin johtamasi $v^2$.',
            nextStepFormula:
              '$$m g \\cos\\theta - N = m \\frac{v^2}{R} \\xrightarrow{N=0} g \\cos\\theta = \\frac{2gR(1 - \\cos\\theta)}{R}$$',
            encouragement:
              'Nyt jaa $g$:llä, supista $R$ ja ratkaise irtoamiskulma $\\cos\\theta$!',
          },
          fullSolution: {
            finalAnswer: 'Kappale irtoaa kulmassa $\\cos\\theta = \\frac{2}{3} \\implies \\theta \\approx 48^\\circ$.',
            keyDerivation:
              '1. Energiansäilyminen: $m g h = m g R(1 - \\cos\\theta) = \\frac{1}{2} m v^2 \\implies v^2 = 2gR(1 - \\cos\\theta)$.\n2. Radiaalinen dynamiikka: $m g \\cos\\theta - N = m \\frac{v^2}{R}$.\n3. Irtoamisehto: $N = 0 \\implies g \\cos\\theta = 2g(1 - \\cos\\theta)$.\n4. Ratkaisu: $3 \\cos\\theta = 2 \\implies \\cos\\theta = \\frac{2}{3} \\implies \\theta = \\arccos(2/3) \\approx 48{,}2^\\circ$ (15/15 p).',
          },
        };

    res.json({ success: true, result: demoResult });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});


// Demo revision endpoint for instant testing without uploading files
app.post('/api/grade-revision-demo', async (req, res) => {
  try {
    const { subject = 'math', taskNumber = '7.2' } = req.body;
    const isMath = subject === 'math';

    const demoRevision: RevisionGradingResult = isMath
      ? {
          id: 'rev_demo_' + Date.now(),
          createdAt: new Date().toISOString(),
          subject: 'math',
          taskLabel: `Tehtävä ${taskNumber} (Pitkä matematiikka K2022)`,
          totalScore: 6,
          maxScore: 6,
          confidence: 'High',
          confidenceNotes: 'Student solution cleanly matched to HVP criterion lines.',
          tasks: [
            {
              taskId: String(taskNumber),
              taskTitle: 'Karkkipussin todennäköisyys komplementilla',
              score: 6,
              maxScore: 6,
              status: 'completed',
              result: 'correct',
              skills: [{ skill: 'probability', performance: 'strong' }],
              deltaVerdict: 'Uusintayritys korjasi aiemman virheen (yksittäisten karkkien poiminnan toiston puuttuminen). Ratkaisu noudattaa täydellisesti YTL:n pisteytysmallia ja komplementtiperiaatetta.',
              criteriaChecklist: [
                {
                  criterion: 'Komplementtitapahtuman valinta: $P = 1 - P(\\text{kaikki hedelmä tai kaikki salmiakki})$',
                  pointsAllocated: 2,
                  pointsEarned: 2,
                  status: 'passed',
                  feedback: 'Komplementtiperiaate tunnistettu ja sovellettu oikein.',
                },
                {
                  criterion: 'Kombinaatioiden asettaminen oikeilla karkkiluokkien lukumäärillä $\\binom{16}{5}$ ja $\\binom{22}{5}$ jaettuna $\\binom{38}{5}$',
                  pointsAllocated: 2,
                  pointsEarned: 2,
                  status: 'passed',
                  feedback: 'Suotuisien ja kaikkien alkeistapausten kombinatoriikka täsmällinen.',
                },
                {
                  criterion: 'Tarkka murtolukumuotoinen laskenta ja desimaalipyöristys $\\frac{660}{703} \\approx 0{,}9388 \\approx 94\\,\\%$',
                  pointsAllocated: 2,
                  pointsEarned: 2,
                  status: 'passed',
                  feedback: 'Laskut suoritettu virheettömästi ja vastaus annettu vaaditussa tarkkuudessa.',
                },
              ],
              whatIsCorrect: 'Redone ratkaisu korjasi aiemman virheen. Kaikki YTL-arvostelukriteerit täytetty.',
              pointsLostExplanation: 'Ei pistevähennyksiä. Täydet 6/6 pistettä.',
              errorClassification: 'None',
              correctApproach:
                'Valitaan komplementtitapahtuma $A^c$: poimitaan vain salmiakkikarkkeja tai vain hedelmäkarkkeja. ' +
                '$$P(A) = 1 - \\frac{\\binom{22}{5} + \\binom{16}{5}}{\\binom{38}{5}} = 1 - \\frac{26334 + 4368}{501942} = 1 - \\frac{43}{703} = \\frac{660}{703} \\approx 94\\,\\%$$',
              alternativePaths: 'YTL hyväksyy myös suoran summan laskemisen luokittain ilman komplementtia: $P = \\sum_{k=1}^4 \\frac{\\binom{22}{k}\\binom{16}{5-k}}{\\binom{38}{5}}$, josta saadaan sama tulos.',
            },
          ],
        }
      : {
          id: 'rev_demo_' + Date.now(),
          createdAt: new Date().toISOString(),
          subject: 'physics',
          taskLabel: `Tehtävä ${taskNumber} (Fysiikka K2023)`,
          totalScore: 15,
          maxScore: 15,
          confidence: 'High',
          confidenceNotes: 'Physics law formulation, free body diagram references, and numerical precision verified.',
          tasks: [
            {
              taskId: String(taskNumber),
              taskTitle: 'Kappaleen liike kitkallisella kaltevalla tasolla',
              score: 15,
              maxScore: 15,
              status: 'completed',
              result: 'correct',
              skills: [{ skill: 'mechanics', performance: 'strong' }],
              deltaVerdict: 'Uusintayritys korjasi aiemman virheen (kitkavoiman suunnan ja normaalivoiman väärän komponentin). Voimakuvio ja liikeyhtälö ovat nyt täsmälliset.',
              criteriaChecklist: [
                {
                  criterion: 'Voimakuvio tai voimien komponenttien esitys tason suuntaan ja kohtisuoraan',
                  pointsAllocated: 4,
                  pointsEarned: 4,
                  status: 'passed',
                  feedback: 'Voimakomponentit esitetty selkeästi ja tasapainoehto kohtisuorassa suunnassa $N = mg\\cos\\alpha$ johdettu oikein.',
                },
                {
                  criterion: 'Newtonin II lain soveltaminen tason suunnassa: $mg\\sin\\alpha - \\mu N = ma$',
                  pointsAllocated: 5,
                  pointsEarned: 5,
                  status: 'passed',
                  feedback: 'Liikeyhtälö muodostettu oikein ja kiihtyvyyden lauseke ratkaistu symbolisesti.',
                },
                {
                  criterion: 'Kinematiikan yhtälöiden käyttö loppunopeuden ratkaisemiseksi sekä SI-yksiköt ja merkitsevät numerot',
                  pointsAllocated: 6,
                  pointsEarned: 6,
                  status: 'passed',
                  feedback: 'Loppunopeus laskettu oikein kaavalla $v = \\sqrt{2as}$ ja vastaus annettu kahden merkitsevän numeron tarkkuudella yksiköineen.',
                },
              ],
              whatIsCorrect: 'Kaikki voimat, yhtälöt ja yksiköt ovat oikein. Aiempi kitkavoiman suunnan virhe on korjattu virheettömästi.',
              pointsLostExplanation: 'Ei pistevähennyksiä. Täydet 15/15 pistettä.',
              errorClassification: 'None',
              correctApproach:
                'Newtonin II laki tason suunnassa: $$mg\\sin\\alpha - \\mu mg\\cos\\alpha = ma \\implies a = g(\\sin\\alpha - \\mu\\cos\\alpha)$$ ' +
                'Kinematiikka: $$v = \\sqrt{2as} = \\sqrt{2 \\cdot 9{,}81\\,\\text{m/s}^2 \\cdot (\\sin 30^\\circ - 0{,}15\\cos 30^\\circ) \\cdot 2{,}5\\,\\text{m}} \\approx 4{,}3\\,\\text{m/s}$$',
              alternativePaths: 'YTL hyväksyy myös energiaperiaatteen käytön: $\\Delta E_k + \\Delta E_p + W_{\\mu} = 0 \\implies \\frac{1}{2}mv^2 - mgh + \\mu N s = 0$, josta saadaan sama nopeus $v$.',
            },
          ],
        };

    await saveRevision(demoRevision);
    res.json({ success: true, revision: demoRevision });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});


// Demo Sample Exam endpoint to facilitate instant evaluation without needing external PDFs
app.post('/api/grade-demo', async (req, res) => {
  try {
    const { subject = 'math' } = req.body;
    const isMath = subject === 'math';

    const demoExam: GradedExam = isMath
      ? {
          id: 'exam_demo_' + Date.now(),
          exam: {
            subject: 'math',
            year: 2023,
            season: 'spring',
            score: 84,
            maxScore: 120,
            percentage: 70,
          },
          createdAt: new Date().toISOString(),
          tasks: [
            {
              taskId: '1',
              score: 12,
              maxScore: 12,
              status: 'completed',
              result: 'correct',
              errors: [],
              skills: [{ skill: 'algebra', performance: 'strong' }],
              gradingExplanation: 'All sub-questions 1.1-1.3 solved with flawless algebraic steps and exact fractional forms according to YTL criteria.',
            },
            {
              taskId: '2',
              score: 9,
              maxScore: 12,
              status: 'completed',
              result: 'partially_correct',
              errors: [
                {
                  category: 'algebraic_error',
                  pointsLost: 3,
                  description: 'Failed to verify root condition under the radical √(x - 3) ≥ 0, omitting extraneous solution x = 1.',
                },
              ],
              skills: [
                { skill: 'functions', performance: 'adequate' },
                { skill: 'algebra', performance: 'adequate' },
              ],
              gradingExplanation: 'Substituted correctly and squared both sides, but failed to discard extraneous root outside function domain. -3 points per YTL deduction guidelines.',
            },
            {
              taskId: '3',
              score: 12,
              maxScore: 12,
              status: 'completed',
              result: 'correct',
              errors: [],
              skills: [{ skill: 'calculus', performance: 'strong' }],
              gradingExplanation: 'Calculated derivative f\'(x) accurately, determined critical points, and verified local maximum with sign table.',
            },
            {
              taskId: '4',
              score: 7,
              maxScore: 12,
              status: 'completed',
              result: 'partially_correct',
              errors: [
                {
                  category: 'missing_reasoning',
                  pointsLost: 5,
                  description: 'Did not justify similarity of triangles; assumed angle bisector theorem without proof.',
                },
              ],
              skills: [{ skill: 'geometry', performance: 'adequate' }],
              gradingExplanation: 'Geometric sketch and final length calculation correct, but deduction for missing formal geometric justification.',
            },
            {
              taskId: '5',
              score: 11,
              maxScore: 12,
              status: 'completed',
              result: 'correct',
              errors: [
                {
                  category: 'calculation_slip',
                  pointsLost: 1,
                  description: 'Minor arithmetic slip in scalar projection dot product.',
                },
              ],
              skills: [{ skill: 'vectors', performance: 'strong' }],
              gradingExplanation: 'Vector equations formulated impeccably. Single 1-point arithmetic slip in final addition.',
            },
            {
              taskId: '6',
              score: 10,
              maxScore: 12,
              status: 'completed',
              result: 'partially_correct',
              errors: [
                {
                  category: 'unit_period_error',
                  pointsLost: 2,
                  description: 'Omitted general solution periodic term + n·2π for cos(x) = -1/2.',
                },
              ],
              skills: [{ skill: 'trigonometry', performance: 'adequate' }],
              gradingExplanation: 'Principal angles correctly found in [0, 2π], but question required general solution for real numbers.',
            },
            {
              taskId: '7',
              score: 12,
              maxScore: 12,
              status: 'completed',
              result: 'correct',
              errors: [],
              skills: [{ skill: 'probability', performance: 'strong' }],
              gradingExplanation: 'Binomial distribution parameters identified and calculated with exact fractions.',
            },
            {
              taskId: '8',
              score: 5,
              maxScore: 12,
              status: 'incomplete',
              result: 'partially_correct',
              errors: [
                {
                  category: 'incomplete_proof',
                  pointsLost: 7,
                  description: 'Induction base case verified for n=1, but induction step n -> n+1 was unfinished.',
                },
              ],
              skills: [{ skill: 'induction', performance: 'weak' }],
              gradingExplanation: 'Base step verified (+2p) and induction hypothesis stated (+3p). Inductive algebraic transformation was left unfinished.',
            },
            {
              taskId: '9',
              score: 6,
              maxScore: 12,
              status: 'incomplete',
              result: 'partially_correct',
              errors: [
                {
                  category: 'approximation_error',
                  pointsLost: 6,
                  description: 'Newton-Raphson iteration stopped after 1 step instead of requested tolerance 10⁻⁴.',
                },
              ],
              skills: [{ skill: 'numerical_methods', performance: 'adequate' }],
              gradingExplanation: 'First iteration formula set up properly (+6p), second iteration omitted.',
            },
            {
              taskId: '10',
              score: 0,
              maxScore: 12,
              status: 'not_attempted',
              result: null,
              errors: [],
              skills: [{ skill: 'proof_and_reasoning', performance: 'weak' }],
              gradingExplanation: 'Task not attempted by student.',
            },
          ],
        }
      : {
          id: 'exam_demo_' + Date.now(),
          exam: {
            subject: 'physics',
            year: 2023,
            season: 'autumn',
            score: 78,
            maxScore: 120,
            percentage: 65,
          },
          createdAt: new Date().toISOString(),
          tasks: [
            {
              taskId: '1',
              score: 12,
              maxScore: 12,
              status: 'completed',
              result: 'correct',
              errors: [],
              skills: [{ skill: 'mechanics', performance: 'strong' }],
              gradingExplanation: 'Newton\'s second law stated algebraically, free body diagram fully labeled, kinematics solved accurately.',
            },
            {
              taskId: '2',
              score: 8,
              maxScore: 12,
              status: 'completed',
              result: 'partially_correct',
              errors: [
                {
                  category: 'unit_error',
                  pointsLost: 2,
                  description: 'Missing SI unit in final kinetic energy result.',
                },
                {
                  category: 'rounding_error',
                  pointsLost: 2,
                  description: 'Significant figures: used 5 digits when input data had only 2 significant figures.',
                },
              ],
              skills: [{ skill: 'energy', performance: 'adequate' }],
              gradingExplanation: 'Conservation of mechanical energy applied correctly. Points deducted for missing unit [J] and incorrect significant figures.',
            },
            {
              taskId: '3',
              score: 10,
              maxScore: 12,
              status: 'completed',
              result: 'partially_correct',
              errors: [
                {
                  category: 'vector_direction',
                  pointsLost: 2,
                  description: 'Did not specify direction of the magnetic Lorentz force vector in 3D.',
                },
              ],
              skills: [{ skill: 'magnetism', performance: 'strong' }],
              gradingExplanation: 'Magnitude F = qvB sin(θ) calculated accurately; right-hand rule explanation omitted.',
            },
            {
              taskId: '4',
              score: 12,
              maxScore: 12,
              status: 'completed',
              result: 'correct',
              errors: [],
              skills: [{ skill: 'electricity', performance: 'strong' }],
              gradingExplanation: 'Kirchhoff\'s loop and junction laws applied seamlessly. Equivalent resistance and branch currents verified.',
            },
            {
              taskId: '5',
              score: 7,
              maxScore: 12,
              status: 'completed',
              result: 'partially_correct',
              errors: [
                {
                  category: 'model_simplification',
                  pointsLost: 5,
                  description: 'Treated real gas as ideal without stating assumptions; ignored heat exchange with container walls.',
                },
              ],
              skills: [{ skill: 'thermodynamics', performance: 'adequate' }],
              gradingExplanation: 'Ideal gas law applied (+7p), but heat capacity analysis was incomplete.',
            },
            {
              taskId: '6',
              score: 11,
              maxScore: 12,
              status: 'completed',
              result: 'correct',
              errors: [
                {
                  category: 'decimal_precision',
                  pointsLost: 1,
                  description: 'Minor rounding slip in photon de Broglie wavelength.',
                },
              ],
              skills: [{ skill: 'modern_physics', performance: 'strong' }],
              gradingExplanation: 'Photoelectric effect threshold frequency and kinetic energy correctly derived.',
            },
            {
              taskId: '7',
              score: 6,
              maxScore: 12,
              status: 'incomplete',
              result: 'partially_correct',
              errors: [
                {
                  category: 'linear_fit_omission',
                  pointsLost: 6,
                  description: 'Did not plot linear regression line or calculate slope for spring constant k from (F, Δx) data.',
                },
              ],
              skills: [
                { skill: 'data_analysis', performance: 'weak' },
                { skill: 'experimental_methods', performance: 'adequate' },
              ],
              gradingExplanation: 'Data plotted on graph (+6p), but slope k = ΔF/Δx was not computed.',
            },
            {
              taskId: '8',
              score: 12,
              maxScore: 12,
              status: 'completed',
              result: 'correct',
              errors: [],
              skills: [{ skill: 'waves', performance: 'strong' }],
              gradingExplanation: 'Standing wave harmonic frequencies and wave speed v = f·λ calculated correctly.',
            },
            {
              taskId: '9',
              score: 0,
              maxScore: 12,
              status: 'not_attempted',
              result: null,
              errors: [],
              skills: [{ skill: 'optics', performance: 'weak' }],
              gradingExplanation: 'Task not attempted.',
            },
          ],
        };

    await saveExam(demoExam);
    res.json({ success: true, exam: demoExam });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// Post-exam study feature: Review Mistakes
app.post('/api/review-mistakes', async (req, res) => {
  try {
    const { examId, incorrectTasks } = req.body;
    if (!examId) {
      return res.status(400).json({ success: false, error: 'Exam ID is required.' });
    }

    const exam = await getExamById(examId);
    if (!exam) {
      return res.status(404).json({ success: false, error: 'Exam not found.' });
    }

    // Filter tasks that had errors or incomplete if not passed directly
    const tasksToReview =
      incorrectTasks && incorrectTasks.length > 0
        ? incorrectTasks
        : exam.tasks.filter((t) => t.result === 'partially_correct' || t.result === 'incorrect' || (t.errors && t.errors.length > 0));

    if (tasksToReview.length === 0) {
      return res.json({
        success: true,
        reviews: [],
        message: 'No mistakes found to review! All answered tasks received full credit.',
      });
    }

    const { reviews, actionPlan } = await reviewMistakes(exam, tasksToReview);

    // Persist reviews and action plan on the exam object for future visits
    exam.reviews = reviews;
    exam.actionPlan = actionPlan;
    await saveExam(exam);

    res.json({ success: true, reviews, actionPlan });
  } catch (error: any) {
    console.error('Mistake review error:', error);
    res.status(500).json({
      success: false,
      error: formatFriendlyErrorMessage(error),
    });
  }
});

// Parse an uploaded YO Exam PDF for the problem recommender
app.post('/api/exam-recommender/parse', upload.single('examPdf'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({
        success: false,
        error: 'Please upload an examination PDF (examPdf) to parse.',
      });
    }

    const subjectHint = req.body.subject === 'physics' ? 'physics' : req.body.subject === 'math' ? 'math' : undefined;
    console.log(`[POST /api/exam-recommender/parse] Parsing PDF: ${req.file.originalname} (${req.file.size} bytes), hint: ${subjectHint || 'none'}`);

    const parsedExam = await parseExamPdfWithGemini(
      req.file.buffer,
      req.file.mimetype || 'application/pdf',
      subjectHint
    );

    res.json({
      success: true,
      exam: parsedExam,
    });
  } catch (error: any) {
    console.error('Exam recommender parsing error:', error);
    res.status(500).json({
      success: false,
      error: formatFriendlyErrorMessage(error),
    });
  }
});

// API Error Handler - ensures any Multer or parsing errors return clean JSON, never HTML
app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
  if (req.path.startsWith('/api')) {
    console.error('API Error:', err);
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(413).json({
          success: false,
          error: 'Uploaded file exceeds the size limit. Please ensure each file is under 30MB.',
        });
      }
      return res.status(400).json({
        success: false,
        error: `File upload error: ${err.message}`,
      });
    }
    return res.status(err.status || 500).json({
      success: false,
      error: err.message || 'An unexpected error occurred while processing the request.',
    });
  }
  next(err);
});

// Explicit 404 for all unhandled /api/* routes so they never fall through to Vite SPA html fallback
app.all('/api/*', (req, res) => {
  res.status(404).json({
    success: false,
    error: `API endpoint not found: ${req.method} ${req.path}`,
  });
});

// Vite middleware setup
async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`YO Grader server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
