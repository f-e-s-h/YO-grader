import { useState } from 'react';
import { Bug, ClipboardCopy, Check } from 'lucide-react';
import { RevisionGradingResult } from '@contract/types';
import { formatDebugInfo } from '@domain/debugInfo';
import { useI18n } from '../i18n/I18nProvider';
import { copyText } from '../lib/clipboard';
import { sendBugReport } from '../lib/bugReport';
import { version as APP_VERSION } from '../../package.json';
import { BUTTON, BUTTON_SM, CARD, INPUT } from './ui';

/** "Copy debug info": everything about one grade as text (`formatDebugInfo`), to paste to Claude. */
export function CopyDebugInfoButton({ grade }: { grade: RevisionGradingResult }) {
  const { t, language } = useI18n();
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');

  async function copy() {
    const ok = await copyText(formatDebugInfo(grade, { appVersion: APP_VERSION, context: { uiLanguage: language } }));
    setState(ok ? 'copied' : 'failed');
    setTimeout(() => setState('idle'), 2500);
  }

  return (
    <button type="button" onClick={copy} title={t.detail.report.copyTitle} className={BUTTON_SM} aria-live="polite">
      {state === 'copied' ? (
        <Check className="h-4 w-4" aria-hidden="true" />
      ) : (
        <ClipboardCopy className="h-4 w-4" aria-hidden="true" />
      )}
      {state === 'copied'
        ? t.detail.report.copied
        : state === 'failed'
          ? t.detail.report.copyFailed
          : t.detail.report.copy}
    </button>
  );
}

/** Opens the "Report a problem" box. */
export function ReportProblemButton({ onClick, open }: { onClick: () => void; open: boolean }) {
  const { t } = useI18n();
  return (
    <button type="button" onClick={onClick} aria-expanded={open} aria-controls="report-problem" className={BUTTON_SM}>
      <Bug className="h-4 w-4" aria-hidden="true" />
      {t.detail.report.open}
    </button>
  );
}

type Status =
  { kind: 'idle' } | { kind: 'sending' } | { kind: 'done'; message: string } | { kind: 'error'; message: string };

/**
 * The "Report a problem" box: a note, then Save and copy. The server appends the note and the grade's debug info to
 * `data/bug-reports.txt` and returns the text, which is copied. On failure the note stays, to try again.
 */
export function ReportProblemForm({ grade, onClose }: { grade: RevisionGradingResult; onClose: () => void }) {
  const { t, language } = useI18n();
  const [note, setNote] = useState('');
  const [status, setStatus] = useState<Status>({ kind: 'idle' });

  async function send() {
    if (!note.trim()) return;
    setStatus({ kind: 'sending' });
    const result = await sendBugReport({
      note,
      source: 'app',
      revisionId: grade.id,
      context: { uiLanguage: language },
    });
    if (result.ok === false) {
      setStatus({ kind: 'error', message: t.detail.report.failed(result.error) });
      return;
    }
    const copied = await copyText(result.reportText);
    setNote('');
    setStatus({
      kind: 'done',
      message: copied ? t.detail.report.saved(result.file) : t.detail.report.savedNotCopied(result.file),
    });
  }

  return (
    <div id="report-problem" className={`${CARD} flex flex-col gap-3 px-7 py-5`}>
      <label htmlFor="report-note" className="font-semibold">
        {t.detail.report.label}
      </label>
      <textarea
        id="report-note"
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder={t.detail.report.placeholder}
        maxLength={5000}
        rows={3}
        className={`${INPUT} w-full`}
      />
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={send}
          disabled={!note.trim() || status.kind === 'sending'}
          className={`${BUTTON} border-ink bg-ink text-white hover:bg-black`}
        >
          {status.kind === 'sending' ? t.detail.report.sending : t.detail.report.send}
        </button>
        <button type="button" onClick={onClose} className={BUTTON}>
          {t.detail.report.cancel}
        </button>
        <CopyDebugInfoButton grade={grade} />
      </div>
      {(status.kind === 'done' || status.kind === 'error') && (
        <p
          role="status"
          className={`m-0 text-[15px] ${status.kind === 'done' ? 'text-ink-2' : 'font-semibold text-ink'}`}
        >
          {status.message}
        </p>
      )}
    </div>
  );
}
