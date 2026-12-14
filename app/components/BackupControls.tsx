import { useRef, useState } from 'react';
import { CheckCircle2, AlertTriangle, Download, Upload, X } from 'lucide-react';
import { useI18n } from '../i18n/I18nProvider';
import { backupFileName, readBackupFile, readImportResponse } from '../lib/backup';
import { InlineText } from './InlineText';

interface BackupControlsProps {
  /** Whether there is anything to export. */
  canExport: boolean;
  /** Called after an import so the list reloads. */
  onImported: () => void;
}

type Busy = 'export' | 'import' | null;
type Notice = { kind: 'ok' | 'error'; text: string } | null;

const buttonClass =
  'inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-zinc-700 bg-white border border-zinc-300 rounded-lg shadow-xs hover:bg-zinc-50 disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-indigo-500';

/** T9: Export (GET /api/export, saved as a file) and Import (POST /api/import) on the Answers page. */
export function BackupControls({ canExport, onImported }: BackupControlsProps) {
  const { t } = useI18n();
  const b = t.backup;
  const [busy, setBusy] = useState<Busy>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const exportAll = async () => {
    setBusy('export');
    setNotice(null);
    try {
      const res = await fetch('/api/export');
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(typeof body?.error === 'string' ? body.error : `HTTP ${res.status}`);
      }
      const blob = new Blob([await res.text()], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = backupFileName(new Date());
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 0);
    } catch (err) {
      setNotice({ kind: 'error', text: b.exportFailed(err instanceof Error ? err.message : String(err)) });
    } finally {
      setBusy(null);
    }
  };

  const importFile = async (file: File) => {
    setBusy('import');
    setNotice(null);
    try {
      const read = readBackupFile(await file.text());
      if ('error' in read) {
        setNotice({ kind: 'error', text: b.importFailed(b.readError[read.error]) });
        return;
      }
      const res = await fetch('/api/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(read.file),
      });
      const result = readImportResponse(res.status, await res.json().catch(() => null));
      if ('error' in result) {
        setNotice({ kind: 'error', text: b.importFailed(result.error) });
      } else {
        setNotice({ kind: 'ok', text: b.importDone(result.added, result.replaced, result.kept) });
        onImported();
      }
    } catch (err) {
      setNotice({ kind: 'error', text: b.importFailed(err instanceof Error ? err.message : String(err)) });
    } finally {
      setBusy(null);
      if (fileInput.current) fileInput.current.value = '';
    }
  };

  return (
    <div className="flex flex-col items-start sm:items-end gap-2">
      <div role="group" aria-label={b.label} className="flex items-center gap-2">
        <button
          type="button"
          onClick={exportAll}
          disabled={!canExport || busy !== null}
          title={b.exportTitle}
          className={buttonClass}
        >
          <Download className="w-3.5 h-3.5" />
          {busy === 'export' ? b.exporting : b.export}
        </button>
        <button
          type="button"
          onClick={() => fileInput.current?.click()}
          disabled={busy !== null}
          title={b.importTitle}
          className={buttonClass}
        >
          <Upload className="w-3.5 h-3.5" />
          {busy === 'import' ? b.importing : b.import}
        </button>
        <input
          ref={fileInput}
          type="file"
          accept="application/json,.json"
          className="hidden"
          aria-hidden="true"
          tabIndex={-1}
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) importFile(file);
          }}
        />
      </div>

      {notice && (
        <div
          role={notice.kind === 'error' ? 'alert' : 'status'}
          className={`flex items-start gap-2 max-w-md rounded-lg border px-3 py-2 text-xs ${
            notice.kind === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-rose-200 bg-rose-50 text-rose-900'
          }`}
        >
          {notice.kind === 'ok' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
          ) : (
            <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600" />
          )}
          <span className="flex-1">
            <InlineText text={notice.text} strongClassName="font-semibold" />
          </span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            aria-label={b.dismiss}
            className="p-0.5 rounded hover:bg-black/5"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
