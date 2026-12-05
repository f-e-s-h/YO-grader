import { useCallback, useEffect, useState } from 'react';
import { Navigation, NavigationPage } from './components/Navigation';
import { AnswersView } from './components/AnswersView';
import { SkillsView } from './components/SkillsView';
import { RevisionGradingResult } from './types';

export default function App() {
  const [currentPage, setCurrentPage] = useState<NavigationPage>('answers');
  const [grades, setGrades] = useState<RevisionGradingResult[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const fetchGrades = useCallback(async () => {
    try {
      const res = await fetch('/api/revisions');
      const data = await res.json();
      if (data.success && Array.isArray(data.revisions)) setGrades(data.revisions);
    } catch (err) {
      console.error('Failed to load grades:', err);
    } finally {
      setIsLoading(false);
    }
  }, []);

  // Grades arrive from the extension while this tab is in the background, so refresh on return.
  useEffect(() => {
    fetchGrades();
    const onVisible = () => {
      if (document.visibilityState === 'visible') fetchGrades();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
    };
  }, [fetchGrades]);

  const handleDelete = async (id: string) => {
    try {
      const res = await fetch(`/api/revisions/${encodeURIComponent(id)}`, { method: 'DELETE' });
      const data = await res.json();
      if (data.success) setGrades((prev) => prev.filter((g) => g.id !== id));
    } catch (err) {
      console.error('Failed to delete grade:', err);
    }
  };

  return (
    <div className="min-h-screen bg-zinc-100/60 text-zinc-900 flex flex-col font-sans">
      <Navigation
        currentPage={currentPage}
        onNavigate={(page) => {
          setCurrentPage(page);
          fetchGrades();
        }}
        answerCount={grades.length}
      />

      <main className="flex-1 pb-16 pt-8 px-4 sm:px-6">
        <div className="max-w-5xl mx-auto">
          {currentPage === 'answers' && <AnswersView grades={grades} isLoading={isLoading} onDelete={handleDelete} />}
          {currentPage === 'skills' && <SkillsView revisions={grades} />}
        </div>
      </main>

      <footer className="border-t border-zinc-200 bg-white py-4 text-center text-xs text-zinc-500">
        <p>YO Grader · Practice grading for the Finnish matriculation exam · Estimates, not official grades</p>
      </footer>
    </div>
  );
}
