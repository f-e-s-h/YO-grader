export type NavigationPage = 'answers' | 'skills';

interface NavigationProps {
  currentPage: NavigationPage;
  onNavigate: (page: NavigationPage) => void;
  answerCount: number;
}

const PAGES: { id: NavigationPage; label: string }[] = [
  { id: 'answers', label: 'Answers' },
  { id: 'skills', label: 'Skills' },
];

export function Navigation({ currentPage, onNavigate, answerCount }: NavigationProps) {
  return (
    <header className="border-b border-zinc-200 bg-white sticky top-0 z-30">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-zinc-900 text-white flex items-center justify-center font-bold text-base tracking-tight">
            YO
          </div>
          <div>
            <h1 className="text-lg font-semibold text-zinc-900 leading-tight">YO Grader</h1>
            <p className="text-xs text-zinc-500">Valkolakki answers graded against the HVP</p>
          </div>
        </div>

        <nav className="flex items-center gap-1 sm:gap-1.5">
          {PAGES.map((page) => {
            const active = currentPage === page.id;
            return (
              <button
                key={page.id}
                id={`nav-${page.id}`}
                onClick={() => onNavigate(page.id)}
                className={`px-2.5 sm:px-3 py-2 text-sm font-medium rounded-md transition-colors flex items-center gap-1.5 ${
                  active ? 'bg-zinc-900 text-white' : 'text-zinc-600 hover:text-zinc-900 hover:bg-zinc-100'
                }`}
              >
                <span>{page.label}</span>
                {page.id === 'answers' && answerCount > 0 && (
                  <span
                    className={`text-[11px] px-1.5 py-0.5 rounded-full font-semibold ${
                      active ? 'bg-zinc-700 text-zinc-100' : 'bg-zinc-200 text-zinc-700'
                    }`}
                  >
                    {answerCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>
    </header>
  );
}
