import { useState } from 'react';
import { Bug, ClipboardCopy, Check } from 'lucide-react';
import { RevisionGradingResult } from '@contract/types';
import { formatDebugInfo } from '@domain/debugInfo';
import { useI18n } from '../i18n/I18nProvider';
import { copyText } from '../lib/clipboard';
import { sendBugReport } from '../lib/bugReport';
import { version as APP_VERSION } from '../../package.json';

const BUTTON =
  'inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-zinc-600 hover:text-zinc-900 bg-white border border-zinc-200 rounded-lg';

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
    <button type="button" onClick={copy} title={t.detail.report.copyTitle} className={BUTTON} aria-live="polite">
      {state === 'copied' ? (
        <Check className="w-3.5 h-3.5 text-emerald-600" />
      ) : (
        <ClipboardCopy className="w-3.5 h-3.5" />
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
    <button
      type="button"
      onClick={onClick}
      aria-expanded={open}
      aria-controls="report-problem"
      className={BUTTON.replace('hover:text-zinc-900', 'hover:text-amber-700')}
    >
      <Bug className="w-3.5 h-3.5" />
      {t.detail.report.open}
    </button>
  );
}

type Status =
  | { kind: 'idle' }
  | { kind: 'sending' }
  | { kind: 'done'; message: string }
  | { kind: 'error'; message: string };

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
    <div id="report-problem" className="p-4 bg-amber-50/60 border border-amber-200 rounded-xl space-y-3">
      <label htmlFor="report-note" className="block text-sm font-semibold text-amber-900">
        {t.detail.report.label}
      </label>
      <textarea
        id="report-note"
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder={t.detail.report.placeholder}
        maxLength={5000}
        rows={3}
        className="w-full p-2 text-sm bg-white border border-amber-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-300"
      />
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={send}
          disabled={!note.trim() || status.kind === 'sending'}
          className="px-3 py-1.5 text-xs font-semibold text-white bg-amber-600 rounded-lg hover:bg-amber-700 disabled:opacity-50"
        >
          {status.kind === 'sending' ? t.detail.report.sending : t.detail.report.send}
        </button>
        <button type="button" onClick={onClose} className={BUTTON}>
          {t.detail.report.cancel}
        </button>
        <CopyDebugInfoButton grade={grade} />
      </div>
      {(status.kind === 'done' || status.kind === 'error') && (
        <p role="status" className={`text-xs ${status.kind === 'done' ? 'text-emerald-700' : 'text-rose-700'}`}>
          {status.message}
        </p>
      )}
    </div>
  );
}
