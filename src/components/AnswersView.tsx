import { useState } from 'react';
import { ExternalLink, Trash2, ChevronRight, Puzzle, AlertTriangle } from 'lucide-react';
import { RevisionGradingResult } from '../types';
import { GradeDetail } from './GradeDetail';
import { formatPoints, groupByExam, scoreToneClass, subjectLabel } from '../utils/grades';

interface AnswersViewProps {
  grades: RevisionGradingResult[];
  isLoading: boolean;
  onDelete: (id: string) => void;
}

function EmptyState() {
  return (
    <div className="bg-white border border-zinc-200 rounded-xl p-8 shadow-sm max-w-2xl">
      <div className="flex items-center gap-2 text-sm font-semibold text-zinc-900">
        <Puzzle className="w-4 h-4 text-indigo-600" />
        No graded answers yet
      </div>
      <p className="mt-2 text-sm text-zinc-600">Grades from the YO Grader extension on Valkolakki.com show up here:</p>
      <ol className="mt-3 space-y-1.5 text-sm text-zinc-700 list-decimal list-inside">
        <li>
          Build the extension (<code className="text-xs bg-zinc-100 px-1 py-0.5 rounded">npm run build:extension</code>) and load{' '}
          <code className="text-xs bg-zinc-100 px-1 py-0.5 rounded">extension/dist</code> in{' '}
          <code className="text-xs bg-zinc-100 px-1 py-0.5 rounded">chrome://extensions</code>.
        </li>
        <li>Open an exam on Valkolakki, write your answer and open the task's <em>Hyvän vastauksen piirteet</em>.</li>
        <li>
          Click <strong>Arvioi YO Graderilla</strong>. Keep this app running: the grade is saved here.
        </li>
      </ol>
      <p className="mt-3 text-xs text-zinc-500">The full steps are in README.md in the YO Grader folder.</p>
    </div>
  );
}

export function AnswersView({ grades, isLoading, onDelete }: AnswersViewProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = grades.find((g) => g.id === selectedId);

  const deleteGrade = (id: string) => {
    if (!window.confirm('Delete this grade? It also stops counting in Skills.')) return;
    onDelete(id);
    if (id === selectedId) setSelectedId(null);
  };

  if (selected) {
    return <GradeDetail grade={selected} onBack={() => setSelectedId(null)} onDelete={() => deleteGrade(selected.id)} />;
  }

  const groups = groupByExam(grades);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-zinc-900 tracking-tight">Answers</h2>
        <p className="text-sm text-zinc-600 mt-1 max-w-3xl">
          Your answers graded on Valkolakki against each task's <em>hyvän vastauksen piirteet</em> (HVP), grouped by exam.
          Grading a task again replaces its earlier grade.
        </p>
      </div>

      {!isLoading && grades.length === 0 && <EmptyState />}

      {groups.map((group) => (
        <section key={group.key} className="bg-white border border-zinc-200 rounded-xl shadow-sm overflow-hidden">
          <header className="px-5 py-4 border-b border-zinc-100 flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h3 className="text-base font-semibold text-zinc-900 truncate">{group.title}</h3>
                {group.subject && (
                  <span className="text-[11px] px-2 py-0.5 rounded bg-zinc-100 text-zinc-700 font-medium uppercase">
                    {subjectLabel(group.subject)}
                  </span>
                )}
              </div>
              <p className="text-xs text-zinc-500 mt-0.5">
                {group.grades.length} {group.grades.length === 1 ? 'task' : 'tasks'} graded ·{' '}
                <span className="font-semibold text-zinc-700">
                  {formatPoints(group.totalScore)} / {formatPoints(group.maxScore)} p
                </span>
              </p>
            </div>
            {group.url && (
              <a
                href={group.url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-xs font-medium text-indigo-700 hover:text-indigo-900"
              >
                Open on Valkolakki
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
          </header>

          <ul className="divide-y divide-zinc-100">
            {group.grades.map((grade) => {
              const taskId = grade.tasks[0]?.taskId;
              return (
                <li key={grade.id} className="group flex items-center gap-2 pr-3 hover:bg-zinc-50">
                  <button
                    type="button"
                    onClick={() => setSelectedId(grade.id)}
                    className="flex-1 min-w-0 flex items-center justify-between gap-4 px-5 py-3 text-left"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-zinc-900 truncate">
                        {grade.source === 'valkolakki' && taskId ? `Task ${taskId}` : grade.taskLabel || `Task ${taskId}`}
                      </div>
                      <div className="text-xs text-zinc-500 mt-0.5 flex items-center gap-1.5">
                        {new Date(grade.createdAt).toLocaleDateString()}
                        {grade.confidence === 'Low' && (
                          <span className="inline-flex items-center gap-0.5 text-rose-700">
                            <AlertTriangle className="w-3 h-3" /> low confidence
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className={`text-xs font-bold px-2.5 py-1 rounded-md ${scoreToneClass(grade.totalScore, grade.maxScore)}`}>
                        {formatPoints(grade.totalScore)} / {formatPoints(grade.maxScore)} p
                      </span>
                      <ChevronRight className="w-4 h-4 text-zinc-400" />
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteGrade(grade.id)}
                    title="Delete this grade"
                    aria-label={`Delete grade for task ${taskId ?? ''}`}
                    className="p-1 text-zinc-400 hover:text-rose-600 rounded opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
