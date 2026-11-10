import fs from 'fs';
import path from 'path';
import { GradedExam, RevisionGradingResult } from '../src/types';
import { canonicalizeSkill } from '../src/utils/skillMapping';

// DATA_DIR lets tests and the evaluation run against a separate folder.
const DATA_DIR = process.env.DATA_DIR || path.join(process.cwd(), 'data');
const EXAMS_FILE = path.join(DATA_DIR, 'exams.json');
const REVISIONS_FILE = path.join(DATA_DIR, 'revisions.json');

// Ensure data directory exists
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

// Ensure exams file exists
if (!fs.existsSync(EXAMS_FILE)) {
  fs.writeFileSync(EXAMS_FILE, JSON.stringify([], null, 2), 'utf8');
}

// Ensure revisions file exists
if (!fs.existsSync(REVISIONS_FILE)) {
  fs.writeFileSync(REVISIONS_FILE, JSON.stringify([], null, 2), 'utf8');
}

export async function getExams(): Promise<GradedExam[]> {
  try {
    if (!fs.existsSync(EXAMS_FILE)) {
      return [];
    }
    const content = fs.readFileSync(EXAMS_FILE, 'utf8');
    const exams: GradedExam[] = JSON.parse(content || '[]');
    // Sort descending by createdAt
    return exams.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  } catch (error) {
    console.error('Error reading exams file:', error);
    return [];
  }
}

export async function getExamById(id: string): Promise<GradedExam | null> {
  const exams = await getExams();
  return exams.find((e) => e.id === id) || null;
}

export async function saveExam(exam: GradedExam): Promise<GradedExam> {
  try {
    const exams = await getExams();
    const existingIndex = exams.findIndex((e) => e.id === exam.id);
    if (existingIndex >= 0) {
      exams[existingIndex] = exam;
    } else {
      exams.unshift(exam);
    }
    fs.writeFileSync(EXAMS_FILE, JSON.stringify(exams, null, 2), 'utf8');
    return exam;
  } catch (error) {
    console.error('Error saving exam to storage:', error);
    throw new Error('Failed to save exam to storage');
  }
}

export async function deleteExam(id: string): Promise<boolean> {
  try {
    const exams = await getExams();
    const filtered = exams.filter((e) => e.id !== id);
    if (filtered.length === exams.length) {
      return false;
    }
    fs.writeFileSync(EXAMS_FILE, JSON.stringify(filtered, null, 2), 'utf8');
    return true;
  } catch (error) {
    console.error('Error deleting exam:', error);
    return false;
  }
}

function normalizeRevisionSkills(revisions: RevisionGradingResult[]): RevisionGradingResult[] {
  return revisions.map((rev) => {
    const subject = rev.subject || 'math';
    const tasks = (rev.tasks || []).map((t) => {
      let skills = t.skills || [];
      if (Array.isArray(skills)) {
        skills = skills.map((s: any) => {
          const raw = typeof s === 'string' ? s : s?.skill;
          const canonical = canonicalizeSkill(raw, subject) || raw;
          return {
            skill: canonical,
            performance: s?.performance || 'strong',
          };
        });
      }
      return { ...t, skills };
    });
    return { ...rev, tasks };
  });
}

export async function getRevisions(): Promise<RevisionGradingResult[]> {
  try {
    if (!fs.existsSync(REVISIONS_FILE)) {
      return [];
    }
    const content = fs.readFileSync(REVISIONS_FILE, 'utf8');
    const rawRevisions: RevisionGradingResult[] = JSON.parse(content || '[]');
    const revisions = normalizeRevisionSkills(rawRevisions);
    return revisions.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  } catch (error) {
    console.error('Error reading revisions file:', error);
    return [];
  }
}

export async function getRevisionById(id: string): Promise<RevisionGradingResult | null> {
  const revisions = await getRevisions();
  return revisions.find((r) => r.id === id) || null;
}

export async function saveRevision(revision: RevisionGradingResult): Promise<RevisionGradingResult> {
  try {
    const revisions = await getRevisions();
    const existingIndex = revisions.findIndex((r) => r.id === revision.id);
    if (existingIndex >= 0) {
      revisions[existingIndex] = revision;
    } else {
      revisions.unshift(revision);
    }
    fs.writeFileSync(REVISIONS_FILE, JSON.stringify(revisions, null, 2), 'utf8');
    return revision;
  } catch (error) {
    console.error('Error saving revision to storage:', error);
    throw new Error('Failed to save revision to storage');
  }
}

export async function deleteRevision(id: string): Promise<boolean> {
  try {
    const revisions = await getRevisions();
    const filtered = revisions.filter((r) => r.id !== id);
    if (filtered.length === revisions.length) {
      return false;
    }
    fs.writeFileSync(REVISIONS_FILE, JSON.stringify(filtered, null, 2), 'utf8');
    return true;
  } catch (error) {
    console.error('Error deleting revision:', error);
    return false;
  }
}

