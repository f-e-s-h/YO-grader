import { ReactNode } from 'react';
import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';

interface NoticeProps {
  kind: 'ok' | 'error' | 'info';
  children: ReactNode;
  /** Shows a close button with this label. */
  dismissLabel?: string;
  onDismiss?: () => void;
  className?: string;
}

/**
 * A short message: a result (saved, failed) or a heads-up (`info`). Graphite only: the icon and the border say
 * which kind it is, so it reads the same without colour. Errors are announced at once (`role="alert"`).
 */
export function Notice({ kind, children, dismissLabel, onDismiss, className = '' }: NoticeProps) {
  const Icon = kind === 'ok' ? CheckCircle2 : kind === 'info' ? Info : AlertTriangle;
  return (
    <div
      role={kind === 'error' ? 'alert' : 'status'}
      className={`flex items-start gap-2.5 rounded-[10px] border px-3.5 py-2.5 text-[15px] ${
        kind === 'error' ? 'border-ink bg-white text-ink' : 'border-line bg-tint text-ink-2'
      } ${className}`}
    >
      <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <span className="min-w-0 flex-1">{children}</span>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label={dismissLabel}
          className="cursor-pointer rounded p-0.5 hover:bg-black/5"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
