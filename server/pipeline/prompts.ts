import { LONG_MATH_SYSTEM_INSTRUCTIONS, PHYSICS_SYSTEM_INSTRUCTIONS } from '../gradingPrompts';
import { MATH_SKILLS, PHYSICS_SKILLS } from '../../src/constants/skills';
import { describeExamStructure, ExamSession } from '../../src/utils/examStructure';
import { Subject } from '../../src/types';
import { feedbackLanguage } from './messages';

export { feedbackLanguage } from './messages';

/**
 * Prompts for the structured (JSON) pipeline.
 *
 * The YTL assessment principles are taken from the existing subject instructions so both pipelines
 * grade by the same rules. Sections that only make sense for the old markdown report, or that refer
 * to tools the model does not have (web search, code execution, a re-grading dialogue), are removed.
 */

const DROPPED_SECTIONS = [
  'SOURCE HIERARCHY',
  'EXAMINATION STRUCTURE',
  'AMBIGUOUS OR UNREADABLE WORK',
  'GRADING OUTPUT',
  'FINAL EXAM REPORT',
  'RE-GRADING',
  'WEB SEARCH',
  'CHAIN OF THOUGHT',
];

const SECTION_RULE = '==================================================';

/** Splits a legacy prompt into its preamble and titled sections. */
export function splitPromptSections(prompt: string): { preamble: string; sections: { title: string; body: string }[] } {
  const chunks = prompt.split(SECTION_RULE).map((c) => c.trim());
  const preamble = chunks[0];
  const sections: { title: string; body: string }[] = [];
  for (let i = 1; i + 1 < chunks.length; i += 2) {
    sections.push({ title: chunks[i], body: chunks[i + 1] });
  }
  return { preamble, sections };
}

function assessmentPrinciples(subject: Subject): string {
  const legacy = subject === 'math' ? LONG_MATH_SYSTEM_INSTRUCTIONS : PHYSICS_SYSTEM_INSTRUCTIONS;
  const { preamble, sections } = splitPromptSections(legacy);
  const kept = sections
    .filter((s) => !DROPPED_SECTIONS.some((d) => s.title.startsWith(d)))
    .map((s) => `## ${s.title}\n\n${s.body.replace(/^Use code execution when useful to verify calculations\.\n?/m, '').trim()}`);
  return [preamble, ...kept].join('\n\n');
}


function skillList(subject: Subject): string {
  return (subject === 'math' ? MATH_SKILLS : PHYSICS_SKILLS).join(', ');
}

const SOURCES = `## SOURCES

You are given, as text read from scanned documents:
1. The official YTL assessment criteria for this examination ("Hyvän vastauksen piirteet", HVP). This is the authority for what earns points.
2. The candidate's submission, as a transcription and as the original page images.

The page images are the candidate's actual answer. The transcription is only a reading aid: where the two differ, the image decides. If something in an image cannot be read with confidence, do not guess in the candidate's favour or against them; say so in "confidenceNote" and lower "confidence".

Where the HVP does not settle a question, use the general YTL principles below. Do not let your own preferences override the HVP.`;

const LATEX_RULE =
  'Write all mathematics as LaTeX inside dollar signs ($...$ inline, $$...$$ display). Inside JSON strings every backslash must be doubled (write "\\\\frac", not "\\frac").';

/** System prompt for grading a whole submission into criterion-level JSON. */
export function buildGradingSystemPrompt(subject: Subject, session?: ExamSession): string {
  return `${assessmentPrinciples(subject)}

${SOURCES}

## EXAMINATION STRUCTURE

${describeExamStructure(subject, session)}

## HOW TO GRADE

For each task the candidate answered:
1. Find the task in the HVP and list its scoring items with their points. If the HVP gives points only for the whole task or part, divide them into the natural steps of the solution so that the items add up to the task maximum.
2. Decide for each item what the candidate's work earns, from what is actually written. An alternative correct method earns the corresponding points.
3. Apply rules that concern the task as a whole as "adjustments": general deductions (precision, units, notation) and caps stated in the HVP (for example "at most 7 p if ..."). An adjustment is a signed number of points, negative for a deduction.
4. The task score is the sum of the awarded item points plus the adjustments, never below 0 or above the maximum.

Do not include tasks the candidate did not answer. If the candidate only wrote the task number or a line unrelated to a solution, include the task with "attempted": false and 0 points.
${subject === 'physics' ? 'Task 1 (multiple choice) is scored automatically by the exam system. Include it only if the submission itself states the score it received.\n' : ''}
## OUTPUT

Reply with one JSON object and nothing else, in this shape:

{
  "tasks": [
    {
      "taskId": "2",
      "title": "Short name of the task",
      "attempted": true,
      "skill": "calculus",
      "maxScore": 12,
      "criteria": [
        { "description": "Scoring item from the HVP", "maxPoints": 2, "awardedPoints": 2, "comment": "What in the answer earned or lost these points" }
      ],
      "adjustments": [ { "reason": "Answer given to one significant figure", "points": -1 } ],
      "score": 11,
      "errors": [ { "category": "rounding error", "pointsLost": 1, "description": "What was wrong and why it costs points" } ],
      "summary": "Two or three sentences: what is correct and where the points were lost.",
      "correctApproach": "The correct method in brief. Leave empty when the task earned full marks.",
      "confidence": "high",
      "confidenceNote": ""
    }
  ]
}

Field rules:
- "taskId": the main task number as a string ("2", not "2.1" or "Task 2"). Grade subtasks as criteria of their task.
- "skill": exactly one of: ${skillList(subject)}.
- "maxScore": the task maximum from the HVP. "criteria[].maxPoints" must add up to it. All points are whole numbers.
- "errors": one entry per distinct mistake that cost points; "pointsLost" values add up to maxScore minus score. Empty for full marks.
- "confidence": "high", "medium" or "low". Use "low" when the work is unreadable or the HVP does not cover what the candidate did; explain in "confidenceNote".
- Write every text field ("title", "criteria[].description", "criteria[].comment", "adjustments[].reason", "errors[].category", "errors[].description", "summary", "correctApproach", "confidenceNote") in ${feedbackLanguage()}. "errors[].category" is a short name of the error type in two or three words. Be concise and specific; do not repeat the task statement.
- ${LATEX_RULE}`;
}

/** System prompt for grading one redone task against the HVP. */
export function buildRevisionSystemPrompt(subject: Subject | undefined, session?: ExamSession): string {
  const principles = subject
    ? assessmentPrinciples(subject)
    : 'You are a strict Finnish Matriculation Examination practice-exam grader for Long Mathematics (MAA) and Physics (FY). Estimate as accurately as possible the score the submitted work would receive under the official YTL assessment principles. Grade what is written, not what was probably intended.';
  const skills = subject
    ? skillList(subject)
    : `for mathematics: ${skillList('math')}; for physics: ${skillList('physics')}`;
  return `${principles}

${SOURCES}

${subject ? `## EXAMINATION STRUCTURE\n\n${describeExamStructure(subject, session)}\n\n` : ''}## TASK

The candidate has redone one task (or one subtask) of a past examination as revision. Grade only that task against its HVP criteria.

## OUTPUT

Reply with one JSON object and nothing else, in this shape:

{
  "subject": "math",
  "taskLabel": "Task 7.2",
  "confidence": "high",
  "confidenceNotes": "",
  "tasks": [
    {
      "taskId": "7.2",
      "taskTitle": "Short name of the task",
      "maxScore": 6,
      "score": 6,
      "skills": [ { "skill": "probability" } ],
      "criteriaChecklist": [
        { "criterion": "Scoring item from the HVP", "pointsAllocated": 2, "pointsEarned": 2, "feedback": "What in the answer earned or lost these points" }
      ],
      "adjustments": [ { "reason": "Answer given to one significant figure", "points": -1 } ],
      "whatIsCorrect": "What the answer gets right.",
      "pointsLostExplanation": "Each deduction with its reason. Empty for full marks.",
      "errorClassification": "none",
      "correctApproach": "The HVP solution in brief.",
      "alternativePaths": "Other methods the HVP accepts, if any."
    }
  ]
}

Field rules:
- "subject": "math" or "physics".
- "maxScore": the points the HVP gives for the graded task or subtask. "criteriaChecklist[].pointsAllocated" must add up to it. All points are whole numbers.
- "adjustments": rules that concern the task as a whole: general deductions (precision, units, notation) and caps stated in the HVP (for example "at most 7 p if ..."), as signed points, negative for a deduction. Empty when none apply.
- "score": the sum of "pointsEarned" plus the adjustments, never below 0 or above "maxScore".
- "skills": one or two of: ${skills}.
- "confidence": "high", "medium" or "low"; explain anything below "high" in "confidenceNotes".
- Write every text field ("taskTitle", "criterion", "feedback", "whatIsCorrect", "pointsLostExplanation", "correctApproach", "alternativePaths", "adjustments[].reason", "confidenceNotes") in ${feedbackLanguage()}. Leave "errorClassification" as a short English error type, or "none".
- ${LATEX_RULE}`;
}

export const CATALOGUE_SYSTEM_PROMPT =
  'You catalogue the tasks of a Finnish matriculation examination paper from its text. You reply with one JSON object and nothing else.';

export function buildCataloguePrompt(subjectHint?: Subject): string {
  return `${subjectHint ? `Subject: ${subjectHint === 'math' ? 'Long Mathematics (Pitkä matematiikka)' : 'Physics (Fysiikka)'}.\n` : ''}List EVERY task of the examination paper above.

Skill keys to use:
- Mathematics: ${skillList('math')}
- Physics: ${skillList('physics')}

Reply with JSON in this shape:
{
  "examSubject": "math",
  "examYear": 2024,
  "examSeason": "spring",
  "examTitle": "Kevät 2024 Pitkä matematiikka",
  "tasks": [
    {
      "taskId": "1",
      "taskTitle": "1. Polynomifunktion nollakohdat",
      "section": "A",
      "maxPoints": 12,
      "skills": ["algebra", "functions"],
      "summary": "One or two sentences in Finnish on what the task tests.",
      "estimatedDifficulty": "standard",
      "taskStatementSnippet": "The main question of the task in one sentence."
    }
  ]
}
"examSubject" is "math" or "physics"; "examSeason" is "spring" or "autumn"; "section" is "A", "B1", "B2" or "general"; "estimatedDifficulty" is "standard", "challenging" or "advanced".`;
}
