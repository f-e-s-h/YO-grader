import { AlertTriangle, Trash2, Undo2, X } from 'lucide-react';
import { useI18n } from '../i18n/I18nProvider';
import { FailedDelete, PendingDelete, UNDO_DELAY_MS } from '../hooks/usePendingDeletes';

interface ToastsProps {
  pending: PendingDelete[];
  failed: FailedDelete[];
  onUndo: (id: string) => void;
  onDismissFailure: (key: number) => void;
}

/** Bottom-of-page toasts: "Grade deleted, Undo" while a delete waits, and failed deletes. */
export function Toasts({ pending, failed, onUndo, onDismissFailure }: ToastsProps) {
  const { t } = useI18n();
  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 bottom-6 z-40 flex flex-col items-center gap-2 px-4"
    >
      {failed.map((item) => (
        <div
          key={`failed-${item.key}`}
          role="alert"
          className="toast-in pointer-events-auto flex w-full max-w-md items-center gap-3 rounded-xl border-[1.5px] border-ink bg-raised px-4 py-3 text-[15px] font-semibold text-ink shadow-[0_8px_24px_var(--color-shade)]"
        >
          <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="flex-1">{t.toast.deleteFailed(item.title)}</span>
          <button
            type="button"
            onClick={() => onDismissFailure(item.key)}
            aria-label={t.toast.dismiss}
            className="cursor-pointer rounded p-1 hover:bg-tint"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      ))}
      {pending.map((item) => (
        <div
          key={item.id}
          role="status"
          className="toast-in pointer-events-auto relative flex w-full max-w-md items-center gap-3 overflow-hidden rounded-xl bg-ink px-4 py-3 text-[15px] text-ground shadow-[0_8px_24px_var(--color-shade)]"
        >
          <Trash2 className="h-4 w-4 shrink-0 text-faint" aria-hidden="true" />
          <span className="flex-1">{t.toast.deleted(item.title)}</span>
          <button
            type="button"
            onClick={() => onUndo(item.id)}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-md px-2.5 py-1 font-semibold text-ground underline underline-offset-[3px] hover:bg-ground/10 focus-visible:outline-2 focus-visible:outline-ground"
          >
            <Undo2 className="h-4 w-4" aria-hidden="true" />
            {t.toast.undo}
          </button>
          <div
            aria-hidden="true"
            className="toast-countdown absolute bottom-0 left-0 h-0.5 bg-ground/60"
            style={{ animationDuration: `${UNDO_DELAY_MS}ms` }}
          />
        </div>
      ))}
    </div>
  );
}
