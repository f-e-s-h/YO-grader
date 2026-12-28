import { ReactNode, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Navigation, PAGE_WIDTH } from './components/Navigation';
import { AnswersView } from './components/AnswersView';
import { PracticeView } from './components/PracticeView';
import { GradeDetail } from './components/GradeDetail';
import { SkillsView } from './components/SkillsView';
import { SetupView } from './components/SetupView';
import { LoadError } from './components/LoadError';
import { PageSkeleton } from './components/Skeleton';
import { NotFound } from './components/NotFound';
import { Toasts } from './components/Toasts';
import { UpdateBanner } from './components/UpdateBanner';
import { AppearancePanel } from './components/AppearancePanel';
import { useGrades } from './hooks/useGrades';
import { useTaskIndex } from './hooks/useTaskIndex';
import { usePendingDeletes } from './hooks/usePendingDeletes';
import { useI18n } from './i18n/I18nProvider';
import { AnswersFilter, filterFromQuery, filterToQuery, gradeDisplayTitle, neighbours } from './lib/grades';
import { navigate, parseHash, Route, routeHash, useHashRoute } from './router';
import { RevisionGradingResult } from '@contract/types';
import { valkolakkiTaskKey } from '@domain/attempts';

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

type ListRoute = Extract<Route, { page: 'practice' | 'answers' | 'skills' }>;

/** The last list page visited (home, Answers or Skills): where a grade's back link goes. */
function useListRoute(route: Route): ListRoute {
  const [list, setList] = useState<ListRoute>({ page: 'answers' });
  useLayoutEffect(() => {
    if (route.page === 'practice' || route.page === 'answers' || route.page === 'skills') setList(route);
  }, [route]);
  return list;
}

/**
 * U8: the Answers filters, kept in that page's address. The state changes first and the address follows without a new
 * history entry, so typing in the search box stays smooth; Back, a bookmark or an edited address sets the state.
 */
function useAnswersFilter(route: Route): [AnswersFilter, (filter: AnswersFilter) => void] {
  const [filter, setFilter] = useState(() => filterFromQuery(route.page === 'answers' ? route.query : ''));
  useLayoutEffect(() => {
    if (route.page === 'answers') setFilter(filterFromQuery(route.query));
  }, [route]);
  const change = useCallback((next: AnswersFilter) => {
    setFilter(next);
    window.history.replaceState(null, '', routeHash({ page: 'answers', query: filterToQuery(next) }));
  }, []);
  return [filter, change];
}

/**
 * A regrade replaces a grade by one with a new id, and T21 brings it to the open page at once. An open grade that was
 * replaced gives way to the new one. Returns true while that is about to happen.
 */
function useFollowRegrade(route: Route, grades: RevisionGradingResult[]): boolean {
  const taskKeys = useRef(new Map<string, string>());
  for (const grade of grades) {
    const key = valkolakkiTaskKey(grade);
    if (key) taskKeys.current.set(grade.id, key);
  }
  const openId = route.page === 'grade' ? route.id : undefined;
  const key = openId !== undefined && !grades.some((g) => g.id === openId) ? taskKeys.current.get(openId) : undefined;
  const newId = key && grades.find((g) => valkolakkiTaskKey(g) === key)?.id;
  useEffect(() => {
    if (newId) navigate({ page: 'grade', id: newId }, { replace: true });
  }, [newId]);
  return !!newId;
}

export default function App() {
  const { t } = useI18n();
  const route = useHashRoute();
  const { grades, status, refreshFailed, retrying, retry, removeLocal, replaceLocal } = useGrades();
  const taskIndex = useTaskIndex();
  const { pending, failed, remove, undo, dismissFailure } = usePendingDeletes(removeLocal);
  const [filter, setFilter] = useAnswersFilter(route);
  const [appearanceOpen, setAppearanceOpen] = useState(false);
  const appearanceButton = useRef<HTMLButtonElement>(null);
  const closeAppearance = useCallback(() => setAppearanceOpen(false), []);
  useScrollRestore(route);
  const answersRoute = { page: 'answers' as const, query: filterToQuery(filter) };
  const lastList = useListRoute(route);
  const listRoute = lastList.page === 'answers' ? answersRoute : lastList;

  // A grade waiting for its DELETE is already gone as far as every page is concerned.
  const visibleGrades = useMemo(() => {
    const hidden = new Set(pending.map((p) => p.id));
    return hidden.size ? grades.filter((g) => !hidden.has(g.id)) : grades;
  }, [grades, pending]);

  const replaced = useFollowRegrade(route, visibleGrades);

  const deleteGrade = useCallback(
    (grade: RevisionGradingResult) => {
      remove({ id: grade.id, title: gradeDisplayTitle(grade, t) });
      if (route.page === 'grade' && route.id === grade.id) navigate({ page: 'answers' }, { replace: true });
    },
    [remove, route, t]
  );

  const saveGrade = useCallback(
    (saved: RevisionGradingResult, replacedId: string) => {
      replaceLocal(saved, replacedId);
      // Only when the old grade is still open: a grading can end after the student has gone to another page.
      const open = parseHash(window.location.hash);
      if (saved.id !== replacedId && open?.page === 'grade' && open.id === replacedId) {
        navigate({ page: 'grade', id: saved.id }, { replace: true });
      }
    },
    [replaceLocal]
  );

  let content: ReactNode;
  if (route.page === 'setup') {
    // The setup check doesn't need the grades, and is most useful when they fail to load.
    content = <SetupView onSynced={retry} grades={status === 'ready' ? grades : undefined} />;
  } else if (status === 'loading') {
    content = <PageSkeleton />;
  } else if (status === 'error') {
    content = <LoadError retrying={retrying} onRetry={retry} />;
  } else if (route.page === 'grade') {
    const grade = visibleGrades.find((g) => g.id === route.id);
    content = grade ? (
      <GradeDetail
        grade={grade}
        {...neighbours(visibleGrades, grade)}
        onDelete={() => deleteGrade(grade)}
        onSaved={saveGrade}
        back={listRoute}
      />
    ) : replaced ? (
      <PageSkeleton />
    ) : (
      <NotFound />
    );
  } else if (route.page === 'skills') {
    content = <SkillsView revisions={visibleGrades} />;
  } else if (route.page === 'practice') {
    content = taskIndex ? <PracticeView grades={visibleGrades} index={taskIndex} /> : <PageSkeleton />;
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

  // The page rises in when the route changes (index.css `.page-view`); a different grade counts as a new page.
  const pageKey = route.page === 'grade' ? `grade:${route.id}` : route.page;

  return (
    <div className="relative min-h-screen bg-ground text-ink flex flex-col font-sans">
      <div className="ambient" aria-hidden="true">
        <div className="ambient-dots" />
        <div className="ambient-veil" />
      </div>
      <Navigation
        currentPage={route.page === 'grade' ? 'answers' : route.page}
        answers={answersRoute}
        appearanceOpen={appearanceOpen}
        onToggleAppearance={() => setAppearanceOpen((open) => !open)}
        appearanceButton={appearanceButton}
      />
      <AppearancePanel open={appearanceOpen} onClose={closeAppearance} buttonRef={appearanceButton} />
      <div className={`side-panel-page flex flex-1 flex-col ${appearanceOpen ? 'side-panel-room' : ''}`}>
        <UpdateBanner />

        <main className="relative z-[1] flex-1 pb-24 pt-12">
          <div className={`${PAGE_WIDTH} flex flex-col gap-7`}>
            {status === 'ready' && refreshFailed && route.page !== 'setup' && (
              <LoadError stale retrying={retrying} onRetry={retry} />
            )}
            <div key={pageKey} className="page-view">
              {content}
            </div>
          </div>
        </main>

        <footer className="relative z-[1] border-t border-line py-5 px-10 text-center text-[14px] text-muted">
          <p className="m-0">{t.app.footer}</p>
        </footer>
      </div>

      <Toasts pending={pending} failed={failed} onUndo={undo} onDismissFailure={dismissFailure} />
    </div>
  );
}
