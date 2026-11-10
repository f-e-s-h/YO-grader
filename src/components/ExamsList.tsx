import { GradedExam } from '../types';
import { computeTotalsForExam } from '../utils/ytlSections';
import { FileCheck, Trash2, ArrowRight, PlusCircle, AlertTriangle } from 'lucide-react';

interface ExamsListProps {
  exams: GradedExam[];
  onSelectExam: (exam: GradedExam) => void;
  onDeleteExam: (id: string) => void;
  onNewExam: () => void;
}

export function ExamsList({
  exams,
  onSelectExam,
  onDeleteExam,
  onNewExam,
}: ExamsListProps) {
  if (exams.length === 0) {
    return (
      <div className="max-w-2xl mx-auto py-16 px-4 text-center">
        <div className="w-12 h-12 rounded-full bg-zinc-100 flex items-center justify-center mx-auto mb-4 text-zinc-500">
          <FileCheck className="w-6 h-6" />
        </div>
        <h3 className="text-lg font-bold text-zinc-900">No Graded Exams Yet</h3>
        <p className="text-sm text-zinc-500 mt-1 max-w-sm mx-auto">
          Start by grading a Finnish Matriculation Examination practice test in Long Mathematics or Physics.
        </p>
        <button
          onClick={onNewExam}
          className="mt-5 inline-flex items-center gap-2 px-4 py-2 bg-zinc-900 text-white text-sm font-semibold rounded-lg hover:bg-zinc-800 transition-colors shadow-xs"
        >
          <PlusCircle className="w-4 h-4" />
          <span>Grade New Exam</span>
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto py-8 px-4 sm:px-6 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold text-zinc-900 tracking-tight">Graded Exams</h2>
          <p className="text-sm text-zinc-600 mt-0.5">
            History of graded Finnish Matriculation Practice Examinations ({exams.length})
          </p>
        </div>

        <button
          onClick={onNewExam}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-semibold rounded-lg shadow-xs transition-colors"
        >
          <PlusCircle className="w-3.5 h-3.5" />
          <span>Grade New Exam</span>
        </button>
      </div>

      <div className="bg-white border border-zinc-200 rounded-xl overflow-hidden shadow-xs">
        <div className="divide-y divide-zinc-200">
          {exams.map((exam) => {
            // Same calculation as the result view, so both always show the same total.
            const totals = computeTotalsForExam(exam);
            return (
            <div
              key={exam.id}
              className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-zinc-50/70 transition-colors"
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-zinc-100 text-zinc-800">
                    {exam.exam.subject === 'math' ? 'Long Mathematics' : 'Physics'}
                  </span>
                  <span className="text-sm font-bold text-zinc-900 capitalize">
                    {exam.exam.season} {exam.exam.year}
                  </span>
                  {exam.lowConfidence && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-700 bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
                      <AlertTriangle className="w-3 h-3" /> Low Confidence Scan
                    </span>
                  )}
                </div>
                <p className="text-xs text-zinc-500">
                  Graded on {new Date(exam.createdAt).toLocaleDateString()} ·{' '}
                  {exam.tasks?.length || 0} tasks evaluated
                </p>
              </div>

              <div className="flex items-center gap-4 sm:gap-6 justify-between sm:justify-end">
                <div className="text-right">
                  <p className="text-lg font-bold text-zinc-900">
                    {totals.score}{' '}
                    <span className="text-xs font-normal text-zinc-400">/ {totals.maxScore}</span>
                  </p>
                  <p
                    className={`text-xs font-bold ${
                      totals.percentage >= 80
                        ? 'text-emerald-600'
                        : totals.percentage >= 50
                        ? 'text-amber-600'
                        : 'text-rose-600'
                    }`}
                  >
                    {totals.percentage}%
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    onClick={() => onSelectExam(exam)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-zinc-100 hover:bg-zinc-200 text-zinc-800 text-xs font-semibold rounded-md transition-colors"
                  >
                    <span>View Result</span>
                    <ArrowRight className="w-3.5 h-3.5 text-zinc-600" />
                  </button>

                  <button
                    type="button"
                    onClick={() => onDeleteExam(exam.id)}
                    className="p-1.5 text-zinc-400 hover:text-rose-600 hover:bg-rose-50 rounded-md transition-colors"
                    title="Delete exam"
                    aria-label="Delete exam"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
