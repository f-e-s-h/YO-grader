import { Stethoscope } from 'lucide-react';
import { useI18n } from '../i18n/I18nProvider';
import { Language, LANGUAGES } from '../i18n/language';
import { routeHash } from '../router';

export type NavigationPage = 'answers' | 'skills' | 'setup';

interface NavigationProps {
  currentPage: NavigationPage;
  answerCount: number;
}

/** Shared by the header and every page, so they line up (U6). */
export const PAGE_WIDTH = 'max-w-6xl mx-auto px-4 sm:px-6';

function LanguageToggle() {
  const { language, setLanguage, t } = useI18n();
  return (
    <div role="group" aria-label={t.app.languageLabel} className="flex items-center bg-zinc-100 p-0.5 rounded-md">
      {LANGUAGES.map((lang: Language) => (
        <button
          key={lang}
          type="button"
          lang={lang}
          aria-pressed={language === lang}
          onClick={() => setLanguage(lang)}
          className={`px-2 py-1 text-xs font-semibold uppercase rounded transition-colors ${
            language === lang ? 'bg-white text-zinc-900 shadow-xs' : 'text-zinc-500 hover:text-zinc-900'
          }`}
        >
          {lang}
        </button>
      ))}
    </div>
  );
}

export function Navigation({ currentPage, answerCount }: NavigationProps) {
  const { t } = useI18n();
  const pages: { id: Exclude<NavigationPage, 'setup'>; label: string }[] = [
    { id: 'answers', label: t.nav.answers },
    { id: 'skills', label: t.nav.skills },
  ];

  return (
    <header className="border-b border-zinc-200 bg-white sticky top-0 z-30">
      <div className={`${PAGE_WIDTH} h-16 flex items-center justify-between gap-3`}>
        <a href={routeHash({ page: 'answers' })} aria-label="YO Grader" className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 shrink-0 rounded-lg bg-zinc-900 text-white flex items-center justify-center font-bold text-base tracking-tight">
            YO
          </div>
          <div className="min-w-0 hidden sm:block">
            <h1 className="text-lg font-semibold text-zinc-900 leading-tight">YO Grader</h1>
            <p className="text-xs text-zinc-500 truncate">{t.app.tagline}</p>
          </div>
        </a>

        <div className="flex items-center gap-2 sm:gap-3">
          <nav className="flex items-center gap-1 sm:gap-1.5">
            {pages.map((page) => {
              const active = currentPage === page.id;
              return (
                <a
                  key={page.id}
                  id={`nav-${page.id}`}
                  href={routeHash({ page: page.id })}
                  aria-current={active ? 'page' : undefined}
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
                </a>
              );
            })}
          </nav>
          <a
            id="nav-setup"
            href={routeHash({ page: 'setup' })}
            aria-current={currentPage === 'setup' ? 'page' : undefined}
            title={t.nav.setup}
            aria-label={t.nav.setup}
            className={`p-2 rounded-md transition-colors ${
              currentPage === 'setup' ? 'bg-zinc-900 text-white' : 'text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100'
            }`}
          >
            <Stethoscope className="w-4 h-4" />
          </a>
          <LanguageToggle />
        </div>
      </div>
    </header>
  );
}
