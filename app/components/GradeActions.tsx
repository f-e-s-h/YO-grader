import { FormEvent, useState } from 'react';
import { PenLine, RefreshCw } from 'lucide-react';
import { RevisionGradingResult } from '@contract/types';
import { effectiveScore, isCorrected } from '@domain/correction';
import { formatPoints } from '@domain/grades';
import { useI18n } from '../i18n/I18nProvider';
import { canCorrect, canRegrade, parsePoints, regrade, saveCorrection } from '../lib/gradeActions';
import { Notice } from './Notice';
import { BUTTON, BUTTON_DARK, BUTTON_SM, CARD, HELP, INPUT, LINK } from './ui';

interface GradeActionsProps {
  grade: RevisionGradingResult;
  /** A changed grade, or the new one that took the place of `grade`. */
  onSaved: (saved: RevisionGradingResult, replacedId: string) => void;
}

/** T13: the right points and, if wanted, why. Saving them back to the model's removes the correction. */
function CorrectionForm({ grade, onSaved, onClose }: GradeActionsProps & { onClose: () => void }) {
  const { t } = useI18n();
  const c = t.detail.correction;
  const [text, setText] = useState(formatPoints(effectiveScore(grade)));
  const [note, setNote] = useState(grade.correction?.note ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const points = parsePoints(text, grade.maxScore);

  async function save(correction: { totalScore: number; note?: string } | null) {
    setSaving(true);
    setError('');
    const result = await saveCorrection(grade.id, correction);
    setSaving(false);
    if (result.ok === false) {
      setError(c.failed(result.error));
      return;
    }
    onSaved(result.grade, grade.id);
    onClose();
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    if (points !== null && !saving) save({ totalScore: points, note: note.trim() || undefined });
  }

  return (
    <form id="correct-points" onSubmit={submit} className={`${CARD} flex flex-col gap-4 px-7 py-5`}>
      <div className="flex flex-wrap items-start gap-x-6 gap-y-4">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="correct-score" className="font-semibold">
            {c.points}
          </label>
          <span className="flex items-center gap-2">
            <input
              id="correct-score"
              type="text"
              inputMode="decimal"
              autoComplete="off"
              autoFocus
              value={text}
              onChange={(e) => setText(e.target.value)}
              aria-invalid={points === null}
              aria-describedby="correct-range"
              className={`${INPUT} w-24`}
            />
            <span className="whitespace-nowrap text-ink-2">/ {formatPoints(grade.maxScore)} p</span>
          </span>
        </div>
        <div className="flex min-w-0 flex-[1_1_280px] flex-col gap-1.5">
          <label htmlFor="correct-note" className="font-semibold">
            {c.note}
          </label>
          <input
            id="correct-note"
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={c.notePlaceholder}
            maxLength={1000}
            className={`${INPUT} w-full`}
          />
        </div>
      </div>
      <p id="correct-range" className={HELP}>
        {points === null ? c.range(formatPoints(grade.maxScore)) : c.help}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <button type="submit" disabled={points === null || saving} className={BUTTON_DARK}>
          {saving ? c.saving : c.save}
        </button>
        <button type="button" onClick={onClose} className={BUTTON}>
          {c.cancel}
        </button>
        {isCorrected(grade) && (
          <button type="button" onClick={() => save(null)} disabled={saving} className={`${LINK} ml-2`}>
            {c.undo(formatPoints(grade.totalScore))}
          </button>
        )}
      </div>
      {error && <Notice kind="error">{error}</Notice>}
    </form>
  );
}

/** What to do about a grade that looks wrong: grade the same answer again (T17), or correct the points (T13). */
export function GradeActions({ grade, onSaved }: GradeActionsProps) {
  const { t } = useI18n();
  const [correcting, setCorrecting] = useState(false);
  const [regrading, setRegrading] = useState(false);
  const [error, setError] = useState('');

  async function gradeAgain() {
    if (isCorrected(grade) && !window.confirm(t.detail.regrade.confirmCorrected)) return;
    setRegrading(true);
    setError('');
    const result = await regrade(grade.id);
    setRegrading(false);
    // Also when the student has left this page: the list then has the new grade.
    if (result.ok === false) setError(t.detail.regrade.failed(result.error));
    else onSaved(result.grade, grade.id);
  }

  if (!canCorrect(grade) && !canRegrade(grade)) return null;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        {canRegrade(grade) && (
          <button
            type="button"
            onClick={gradeAgain}
            disabled={regrading}
            title={t.detail.regrade.title}
            className={BUTTON_SM}
          >
            <RefreshCw className={`h-4 w-4 ${regrading ? 'animate-spin' : ''}`} aria-hidden="true" />
            {regrading ? t.detail.regrade.running : t.detail.regrade.start}
          </button>
        )}
        {canCorrect(grade) && (
          <button
            type="button"
            onClick={() => setCorrecting(!correcting)}
            disabled={regrading}
            aria-expanded={correcting}
            aria-controls="correct-points"
            className={BUTTON_SM}
          >
            <PenLine className="h-4 w-4" aria-hidden="true" />
            {t.detail.correction.open}
          </button>
        )}
        <span role="status" className="text-[15px] text-muted">
          {regrading ? t.detail.regrade.wait : ''}
        </span>
      </div>
      {error && <Notice kind="error">{error}</Notice>}
      {correcting && !regrading && (
        <CorrectionForm grade={grade} onSaved={onSaved} onClose={() => setCorrecting(false)} />
      )}
    </div>
  );
}
