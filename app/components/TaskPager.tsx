import { useEffect } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { RevisionGradingResult } from '@contract/types';
import { useI18n } from '../i18n/I18nProvider';
import { gradeDisplayTitle } from '../lib/grades';
import { navigate, routeHash } from '../router';
import { BUTTON_SM } from './ui';

/** Keys belong to a field, a choice or a slider while the focus is in one. */
const usesArrows = (target: EventTarget | null) =>
  target instanceof HTMLElement && (target.isContentEditable || !!target.closest('input, textarea, select'));

interface TaskPagerProps {
  previous?: RevisionGradingResult;
  next?: RevisionGradingResult;
}

/** U8: the previous and next graded task of the same exam, also with ← and →. */
export function TaskPager({ previous, next }: TaskPagerProps) {
  const { t } = useI18n();
  const previousId = previous?.id;
  const nextId = next?.id;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || usesArrows(e.target)) return;
      const id = e.key === 'ArrowLeft' ? previousId : e.key === 'ArrowRight' ? nextId : undefined;
      if (id) navigate({ page: 'grade', id });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [previousId, nextId]);

  if (!previous && !next) return null;
  return (
    <nav aria-label={t.detail.pager.label} className="flex shrink-0 items-center gap-2">
      {previous && (
        <a
          href={routeHash({ page: 'grade', id: previous.id })}
          title={t.detail.pager.previous}
          aria-keyshortcuts="ArrowLeft"
          className={BUTTON_SM}
        >
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          <span className="sr-only">{t.detail.pager.previous}: </span>
          {gradeDisplayTitle(previous, t)}
        </a>
      )}
      {next && (
        <a
          href={routeHash({ page: 'grade', id: next.id })}
          title={t.detail.pager.next}
          aria-keyshortcuts="ArrowRight"
          className={BUTTON_SM}
        >
          <span className="sr-only">{t.detail.pager.next}: </span>
          {gradeDisplayTitle(next, t)}
          <ChevronRight className="h-4 w-4" aria-hidden="true" />
        </a>
      )}
    </nav>
  );
}
