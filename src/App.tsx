import { useEffect, useState } from 'react';
import { Navigation, NavigationPage } from './components/Navigation';
import { NewExamForm } from './components/NewExamForm';
import { ExamResultView } from './components/ExamResultView';
import { ExamsList } from './components/ExamsList';
import { SkillsView } from './components/SkillsView';
import { RevisionGrader } from './components/RevisionGrader';
import { HintLadderView } from './components/HintLadderView';
import { ExamRecommenderView } from './components/ExamRecommenderView';
import { computeSkillStatistics } from './utils/skillStats';
import { GradedExam, RevisionGradingResult } from './types';

export default function App() {
  const [currentPage, setCurrentPage] = useState<NavigationPage>('new-exam');
  const [exams, setExams] = useState<GradedExam[]>([]);
  const [selectedExam, setSelectedExam] = useState<GradedExam | null>(null);
  const [isLoadingExams, setIsLoadingExams] = useState(true);
  const [revisions, setRevisions] = useState<RevisionGradingResult[]>([]);
  const [revisionCount, setRevisionCount] = useState<number>(0);
  const [revisionPreset, setRevisionPreset] = useState<{
    taskHint?: string;
    subject?: 'math' | 'physics';
    examKey?: string;
    examId?: string;
    examTitle?: string;
  } | null>(null);
  const [hintPreset, setHintPreset] = useState<{
    taskHint?: string;
    subject?: 'math' | 'physics';
    examKey?: string;
    examId?: string;
    examTitle?: string;
  } | null>(null);

  // Fetch stored exams on mount
  const fetchExams = async () => {
    try {
      setIsLoadingExams(true);
      const res = await fetch('/api/exams');
      const data = await res.json();
      if (data.success && Array.isArray(data.exams)) {
        setExams(data.exams);
      }
    } catch (err) {
      console.error('Failed to load exams:', err);
    } finally {
      setIsLoadingExams(false);
    }
  };

  // Fetch stored revisions
  const fetchRevisions = async () => {
    try {
      const res = await fetch('/api/revisions');
      const data = await res.json();
      if (data.success && Array.isArray(data.revisions)) {
        setRevisions(data.revisions);
        setRevisionCount(data.revisions.length);
      }
    } catch (err) {
      console.error('Failed to load revisions:', err);
    }
  };

  useEffect(() => {
    fetchExams();
    fetchRevisions();
  }, []);

  const handleExamGraded = (gradedExam: GradedExam) => {
    setExams((prev) => [gradedExam, ...prev.filter((e) => e.id !== gradedExam.id)]);
    setSelectedExam(gradedExam);
    setCurrentPage('exam-result');
  };

  const handleDeleteExam = async (id: string) => {
    try {
      const res = await fetch(`/api/exams/${id}`, { method: 'DELETE' });
      const data = await res.json();
      if (data.success) {
        setExams((prev) => prev.filter((e) => e.id !== id));
        if (selectedExam?.id === id) {
          setSelectedExam(null);
          setCurrentPage('exams');
        }
      }
    } catch (err) {
      console.error('Failed to delete exam:', err);
    }
  };

  const handleSelectExam = (exam: GradedExam) => {
    setSelectedExam(exam);
    setCurrentPage('exam-result');
  };

  const handleReviseTask = (
    taskId: string,
    subject: 'math' | 'physics',
    examKey?: string,
    examId?: string,
    examTitle?: string
  ) => {
    setRevisionPreset({ taskHint: taskId, subject, examKey, examId, examTitle });
    setCurrentPage('revision');
  };

  const handleOpenHints = (
    taskId?: string,
    subject?: 'math' | 'physics',
    examKey?: string,
    examId?: string,
    examTitle?: string
  ) => {
    setHintPreset(taskId ? { taskHint: taskId, subject, examKey, examId, examTitle } : null);
    setCurrentPage('hints');
  };

  return (
    <div className="min-h-screen bg-zinc-100/60 text-zinc-900 flex flex-col font-sans">
      <Navigation
        currentPage={currentPage}
        onNavigate={(page) => {
          setCurrentPage(page);
          if (page !== 'exam-result') {
            setSelectedExam(null);
          }
          if (page === 'skills' || page === 'recommender') {
            fetchRevisions();
            fetchExams();
          }
        }}
        examCount={exams.length}
        revisionCount={revisionCount}
      />

      <main className="flex-1 pb-16">
        {currentPage === 'new-exam' && (
          <NewExamForm onExamGraded={handleExamGraded} />
        )}

        {currentPage === 'revision' && (
          <div className="pt-8 px-4 sm:px-6">
            <RevisionGrader
              initialTaskHint={revisionPreset?.taskHint}
              initialSubject={revisionPreset?.subject}
              initialExamKey={revisionPreset?.examKey}
              initialExamId={revisionPreset?.examId}
              initialExamTitle={revisionPreset?.examTitle}
              onGradingComplete={() => fetchRevisions()}
              onRevisionDeleted={() => fetchRevisions()}
            />
          </div>
        )}

        {currentPage === 'hints' && (
          <HintLadderView
            initialTaskHint={hintPreset?.taskHint}
            initialSubject={hintPreset?.subject}
            initialExamKey={hintPreset?.examKey}
            initialExamId={hintPreset?.examId}
            initialExamTitle={hintPreset?.examTitle}
          />
        )}

        {currentPage === 'recommender' && (
          <ExamRecommenderView
            skillStats={computeSkillStatistics(exams, revisions, 'all', true)}
            onOpenInHints={(taskHint, subject) => {
              setHintPreset({ taskHint, subject });
              setCurrentPage('hints');
            }}
            onOpenInRevision={(taskHint, subject) => {
              setRevisionPreset({ taskHint, subject });
              setCurrentPage('revision');
            }}
          />
        )}

        {currentPage === 'exam-result' && selectedExam && (
          <ExamResultView
            exam={selectedExam}
            onBackToExams={() => setCurrentPage('exams')}
            onGradeAnother={() => {
              setSelectedExam(null);
              setCurrentPage('new-exam');
            }}
            onReviseTask={handleReviseTask}
            onOpenHints={handleOpenHints}
          />
        )}

        {currentPage === 'exams' && (
          <ExamsList
            exams={exams}
            onSelectExam={handleSelectExam}
            onDeleteExam={handleDeleteExam}
            onNewExam={() => setCurrentPage('new-exam')}
          />
        )}

        {currentPage === 'skills' && (
          <SkillsView
            exams={exams}
            revisions={revisions}
            onNavigateToRevision={(skill, subject) => {
              setRevisionPreset({ subject });
              setCurrentPage('revision');
            }}
          />
        )}
      </main>

      <footer className="border-t border-zinc-200 bg-white py-4 text-center text-xs text-zinc-500">
        <p>YO Grader · Finnish Matriculation Examination (YTL) Practice Grader · Long Mathematics & Physics</p>
      </footer>
    </div>
  );
}
