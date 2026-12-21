import { useRef, useState } from 'react';
import { Download, Upload } from 'lucide-react';
import { useI18n } from '../i18n/I18nProvider';
import { backupFileName, readBackupFile, readImportResponse } from '../lib/backup';
import { InlineText } from './InlineText';
import { Notice } from './Notice';
import { BUTTON_SM } from './ui';

interface BackupControlsProps {
  /** Whether there is anything to export. */
  canExport: boolean;
  /** Called after an import so the list reloads. */
  onImported: () => void;
}

type Busy = 'export' | 'import' | null;
type Notice = { kind: 'ok' | 'error'; text: string } | null;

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
    <div className="flex flex-col items-end gap-2">
      <div role="group" aria-label={b.label} className="flex items-center gap-2">
        <button
          type="button"
          onClick={exportAll}
          disabled={!canExport || busy !== null}
          title={b.exportTitle}
          className={BUTTON_SM}
        >
          <Download className="h-4 w-4" aria-hidden="true" />
          {busy === 'export' ? b.exporting : b.export}
        </button>
        <button
          type="button"
          onClick={() => fileInput.current?.click()}
          disabled={busy !== null}
          title={b.importTitle}
          className={BUTTON_SM}
        >
          <Upload className="h-4 w-4" aria-hidden="true" />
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
        <Notice kind={notice.kind} dismissLabel={b.dismiss} onDismiss={() => setNotice(null)} className="max-w-md">
          <InlineText text={notice.text} strongClassName="font-semibold" />
        </Notice>
      )}
    </div>
  );
}
