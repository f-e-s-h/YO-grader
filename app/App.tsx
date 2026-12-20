import { ReactNode, useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Navigation, PAGE_WIDTH } from './components/Navigation';
import { AnswersView } from './components/AnswersView';
import { GradeDetail } from './components/GradeDetail';
import { SkillsView } from './components/SkillsView';
import { SetupView } from './components/SetupView';
import { LoadError } from './components/LoadError';
import { PageSkeleton } from './components/Skeleton';
import { NotFound } from './components/NotFound';
import { Toasts } from './components/Toasts';
import { UpdateBanner } from './components/UpdateBanner';
import { useGrades } from './hooks/useGrades';
import { usePendingDeletes } from './hooks/usePendingDeletes';
import { useI18n } from './i18n/I18nProvider';
import { AnswersFilter, EMPTY_FILTER, gradeDisplayTitle } from './lib/grades';
import { navigate, Route, useHashRoute } from './router';
import { RevisionGradingResult } from '@contract/types';

/** Keeps the Answers list's scroll position across a visit to a grade, and starts other pages at the top. */
function useScrollRestore(route: Route) {
  const answersScroll = useRef(0);
  const previous = useRef<Route['page']>(route.page);
  useLayoutEffect(() => {
    if (previous.current === route.page) return;
    if (previous.current === 'answers') answersScroll.current = window.scrollY;
    window.scrollTo(0, route.page === 'answers' ? answersScroll.current : 0);
    previous.current = route.page;
  }, [route]);
}

export default function App() {
  const { t } = useI18n();
  const route = useHashRoute();
  const { grades, status, refreshFailed, retrying, retry, removeLocal } = useGrades();
  const { pending, failed, remove, undo, dismissFailure } = usePendingDeletes(removeLocal);
  const [filter, setFilter] = useState<AnswersFilter>(EMPTY_FILTER);
  useScrollRestore(route);

  // A grade waiting for its DELETE is already gone as far as every page is concerned.
  const visibleGrades = useMemo(() => {
    const hidden = new Set(pending.map((p) => p.id));
    return hidden.size ? grades.filter((g) => !hidden.has(g.id)) : grades;
  }, [grades, pending]);

  const deleteGrade = useCallback(
    (grade: RevisionGradingResult) => {
      remove({ id: grade.id, title: gradeDisplayTitle(grade, t) });
      if (route.page === 'grade' && route.id === grade.id) navigate({ page: 'answers' }, { replace: true });
    },
    [remove, route, t]
  );

  let content: ReactNode;
  if (route.page === 'setup') {
    // The setup check doesn't need the grades, and is most useful when they fail to load.
    content = <SetupView onSynced={retry} />;
  } else if (status === 'loading') {
    content = <PageSkeleton />;
  } else if (status === 'error') {
    content = <LoadError retrying={retrying} onRetry={retry} />;
  } else if (route.page === 'grade') {
    const grade = visibleGrades.find((g) => g.id === route.id);
    content = grade ? <GradeDetail grade={grade} onDelete={() => deleteGrade(grade)} /> : <NotFound />;
  } else if (route.page === 'skills') {
    content = <SkillsView revisions={visibleGrades} />;
  } else {
    content = (
      <AnswersView
        grades={visibleGrades}
        filter={filter}
        onFilterChange={setFilter}
        onDelete={deleteGrade}
        onReload={retry}
      />
    );
  }

  return (
    <div className="min-h-screen bg-zinc-100/60 text-zinc-900 flex flex-col font-sans">
      <Navigation
        currentPage={route.page === 'grade' ? 'answers' : route.page}
        answerCount={status === 'ready' ? visibleGrades.length : 0}
      />
      <UpdateBanner />

      <main className="flex-1 pb-24 pt-8">
        <div className={`${PAGE_WIDTH} space-y-6`}>
          {status === 'ready' && refreshFailed && route.page !== 'setup' && (
            <LoadError stale retrying={retrying} onRetry={retry} />
          )}
          {content}
        </div>
      </main>

      <footer className="border-t border-zinc-200 bg-white py-4 text-center text-xs text-zinc-500 px-4">
        <p>{t.app.footer}</p>
      </footer>

      <Toasts pending={pending} failed={failed} onUndo={undo} onDismissFailure={dismissFailure} />
    </div>
  );
}
