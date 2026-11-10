export type NavigationPage = 'new-exam' | 'revision' | 'hints' | 'recommender' | 'exams' | 'skills' | 'exam-result';

interface NavigationProps {
  currentPage: NavigationPage;
  onNavigate: (page: NavigationPage) => void;
  examCount: number;
  revisionCount?: number;
}

export function Navigation({ currentPage, onNavigate, examCount, revisionCount = 0 }: NavigationProps) {
  return (
    <header className="border-b border-zinc-200 bg-white sticky top-0 z-30">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-zinc-900 text-white flex items-center justify-center font-bold text-base tracking-tight">
            YO
          </div>
          <div>
            <h1 className="text-lg font-semibold text-zinc-900 leading-tight">YO Grader</h1>
            <p className="text-xs text-zinc-500">Finnish Matriculation Exam Grading</p>
          </div>
        </div>

        <nav className="flex items-center gap-1 sm:gap-1.5">
          <button
            id="nav-new-exam"
            onClick={() => onNavigate('new-exam')}
            className={`px-2.5 sm:px-3 py-2 text-sm font-medium rounded-md transition-colors ${
              currentPage === 'new-exam'
                ? 'bg-zinc-900 text-white'
                : 'text-zinc-600 hover:text-zinc-900 hover:bg-zinc-100'
            }`}
          >
            New Exam
          </button>

          <button
            id="nav-revision"
            onClick={() => onNavigate('revision')}
            className={`px-2.5 sm:px-3 py-2 text-sm font-medium rounded-md transition-colors flex items-center gap-1.5 ${
              currentPage === 'revision'
                ? 'bg-zinc-900 text-white'
                : 'text-zinc-600 hover:text-zinc-900 hover:bg-zinc-100'
            }`}
          >
            <span>Problem Revision</span>
            {revisionCount > 0 && (
              <span
                className={`text-[11px] px-1.5 py-0.5 rounded-full font-semibold ${
                  currentPage === 'revision'
                    ? 'bg-zinc-700 text-zinc-100'
                    : 'bg-zinc-200 text-zinc-700'
                }`}
              >
                {revisionCount}
              </span>
            )}
          </button>

          <button
            id="nav-hints"
            onClick={() => onNavigate('hints')}
            className={`px-2.5 sm:px-3 py-2 text-sm font-medium rounded-md transition-colors flex items-center gap-1.5 ${
              currentPage === 'hints'
                ? 'bg-zinc-900 text-white'
                : 'text-zinc-600 hover:text-zinc-900 hover:bg-zinc-100'
            }`}
          >
            <span className="flex items-center gap-1">
              <span>Hint Ladder</span>
              <span className="hidden md:inline text-[10px] px-1 py-0.2 rounded font-normal opacity-80 border border-current">
                Vinkit
              </span>
            </span>
          </button>

          <button
            id="nav-recommender"
            onClick={() => onNavigate('recommender')}
            className={`px-2.5 sm:px-3 py-2 text-sm font-medium rounded-md transition-colors flex items-center gap-1.5 ${
              currentPage === 'recommender'
                ? 'bg-zinc-900 text-white'
                : 'text-zinc-600 hover:text-zinc-900 hover:bg-zinc-100'
            }`}
          >
            <span className="flex items-center gap-1">
              <span>Recommender</span>
              <span className="hidden md:inline text-[10px] px-1 py-0.2 rounded font-normal opacity-80 border border-current">
                Suositukset
              </span>
            </span>
          </button>

          <button
            id="nav-exams"
            onClick={() => onNavigate('exams')}
            className={`px-2.5 sm:px-3 py-2 text-sm font-medium rounded-md transition-colors flex items-center gap-1.5 ${
              currentPage === 'exams' || currentPage === 'exam-result'
                ? 'bg-zinc-900 text-white'
                : 'text-zinc-600 hover:text-zinc-900 hover:bg-zinc-100'
            }`}
          >
            <span>Exams</span>
            {examCount > 0 && (
              <span
                className={`text-[11px] px-1.5 py-0.5 rounded-full font-semibold ${
                  currentPage === 'exams' || currentPage === 'exam-result'
                    ? 'bg-zinc-700 text-zinc-100'
                    : 'bg-zinc-200 text-zinc-700'
                }`}
              >
                {examCount}
              </span>
            )}
          </button>

          <button
            id="nav-skills"
            onClick={() => onNavigate('skills')}
            className={`px-2.5 sm:px-3 py-2 text-sm font-medium rounded-md transition-colors ${
              currentPage === 'skills'
                ? 'bg-zinc-900 text-white'
                : 'text-zinc-600 hover:text-zinc-900 hover:bg-zinc-100'
            }`}
          >
            Skills
          </button>
        </nav>
      </div>
    </header>
  );
}
