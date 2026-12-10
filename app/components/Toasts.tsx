import { AlertTriangle, Trash2, Undo2, X } from 'lucide-react';
import { useI18n } from '../i18n/I18nProvider';
import { FailedDelete, PendingDelete, UNDO_DELAY_MS } from '../hooks/usePendingDeletes';

interface ToastsProps {
  pending: PendingDelete[];
  failed: FailedDelete[];
  onUndo: (id: string) => void;
  onDismissFailure: (key: number) => void;
}

/** Bottom-of-page toasts: "Grade deleted · Undo" while a delete waits, and failed deletes. */
export function Toasts({ pending, failed, onUndo, onDismissFailure }: ToastsProps) {
  const { t } = useI18n();
  return (
    <div
      aria-live="polite"
      className="fixed inset-x-0 bottom-4 z-40 flex flex-col items-center gap-2 px-4 pointer-events-none"
    >
      {failed.map((item) => (
        <div
          key={`failed-${item.key}`}
          role="alert"
          className="pointer-events-auto w-full max-w-md flex items-center gap-3 rounded-xl bg-rose-700 text-white shadow-lg px-4 py-3 text-sm"
        >
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span className="flex-1">{t.toast.deleteFailed(item.title)}</span>
          <button
            type="button"
            onClick={() => onDismissFailure(item.key)}
            aria-label={t.toast.dismiss}
            className="p-1 rounded hover:bg-rose-600"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      ))}
      {pending.map((item) => (
        <div
          key={item.id}
          role="status"
          className="pointer-events-auto relative w-full max-w-md overflow-hidden flex items-center gap-3 rounded-xl bg-zinc-900 text-white shadow-lg px-4 py-3 text-sm"
        >
          <Trash2 className="w-4 h-4 shrink-0 text-zinc-400" />
          <span className="flex-1">{t.toast.deleted(item.title)}</span>
          <button
            type="button"
            onClick={() => onUndo(item.id)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-semibold text-amber-300 hover:bg-zinc-800 focus-visible:outline-2 focus-visible:outline-amber-300"
          >
            <Undo2 className="w-4 h-4" />
            {t.toast.undo}
          </button>
          <div
            aria-hidden="true"
            className="absolute left-0 bottom-0 h-0.5 bg-amber-300 toast-countdown"
            style={{ animationDuration: `${UNDO_DELAY_MS}ms` }}
          />
        </div>
      ))}
    </div>
  );
}
