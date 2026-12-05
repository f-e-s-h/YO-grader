import express from 'express';
import path from 'path';
import dotenv from 'dotenv';
import { createServer as createViteServer } from 'vite';
import {
  gradeTypedAnswer,
  GradeTypedAnswerParams,
  TypedAnswerImage,
  formatFriendlyErrorMessage,
} from './server/geminiService';
import { getRevisions, getRevisionById, saveRevision, deleteRevision } from './server/storage';
import { RevisionGradingResult } from './src/types';

dotenv.config();

const app = express();
const PORT = 3000;

/**
 * Only this computer's YO Grader page and the browser extension may use the API. Browsers send
 * an Origin header with cross-site requests, so another website gets a 403 instead of grading on
 * your Gemini key. Requests without an Origin (page loads, curl) are allowed; the server also
 * listens on 127.0.0.1 only, so other devices on the network can't reach it at all.
 */
const ALLOWED_PAGE_ORIGINS = new Set([`http://localhost:${PORT}`, `http://127.0.0.1:${PORT}`]);
app.use('/api', (req, res, next) => {
  const origin = req.get('origin');
  if (!origin || ALLOWED_PAGE_ORIGINS.has(origin) || origin.startsWith('chrome-extension://')) return next();
  res.status(403).json({ success: false, error: 'Requests from other websites are not allowed.' });
});

// JSON only: answers with pasted screenshots can be several MB.
app.use(express.json({ limit: '20mb' }));

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// In-memory registry of grading jobs; finished jobs expire after 2 hours.
interface TypedAnswerJob {
  id: string;
  status: 'processing' | 'completed' | 'failed';
  stage: string;
  createdAt: number;
  updatedAt: number;
  revision?: RevisionGradingResult;
  error?: string;
}

const JOB_TTL_MS = 2 * 60 * 60 * 1000;
const typedAnswerJobs = new Map<string, TypedAnswerJob>();

setInterval(() => {
  const now = Date.now();
  for (const [id, job] of typedAnswerJobs.entries()) {
    if (now - job.createdAt > JOB_TTL_MS) typedAnswerJobs.delete(id);
  }
}, 10 * 60 * 1000);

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

// API errors (e.g. malformed JSON) always come back as JSON, never as HTML.
app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
  if (!req.path.startsWith('/api')) return next(err);
  console.error('API Error:', err);
  res.status(err.status || 500).json({
    success: false,
    error: err.message || 'An unexpected error occurred while processing the request.',
  });
});

// Unknown /api/* routes get a JSON 404 instead of falling through to the SPA's index.html.
app.all('/api/*', (req, res) => {
  res.status(404).json({
    success: false,
    error: `API endpoint not found: ${req.method} ${req.path}`,
  });
});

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

  app.listen(PORT, '127.0.0.1', () => {
    console.log(`YO Grader server running on http://localhost:${PORT}`);
  });
}

startServer();
