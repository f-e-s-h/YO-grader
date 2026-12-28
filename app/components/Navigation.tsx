import { RefObject, useEffect, useState } from 'react';
import { useI18n } from '../i18n/I18nProvider';
import { Language, LANGUAGES } from '../i18n/language';
import { Route, routeHash } from '../router';
import { APPEARANCE_PANEL_ID } from './AppearancePanel';

export type NavigationPage = 'practice' | 'answers' | 'skills' | 'setup';

interface NavigationProps {
  currentPage: NavigationPage;
  /** The Answers page with its current filters (U8). */
  answers: Extract<Route, { page: 'answers' }>;
  /** Whether the Appearance panel is open. */
  appearanceOpen: boolean;
  onToggleAppearance: () => void;
  appearanceButton: RefObject<HTMLButtonElement | null>;
}

/** Shared by the header and every page, so they line up (U6). Desktop only: one width, roomy margins. */
export const PAGE_WIDTH = 'max-w-[1180px] mx-auto px-10';

const TAB_WIDTH = 120;
const TAB_BAR_INSET = 12;

function LanguageToggle() {
  const { language, setLanguage, t } = useI18n();
  return (
    <div role="group" aria-label={t.app.languageLabel} className="flex items-center gap-1 text-[15px] text-muted">
      {LANGUAGES.map((lang: Language, i) => (
        <span key={lang} className="flex items-center gap-1">
          {i > 0 && <span aria-hidden="true">/</span>}
          <button
            type="button"
            lang={lang}
            aria-pressed={language === lang}
            onClick={() => setLanguage(lang)}
            className={`px-1 py-1 uppercase cursor-pointer ${
              language === lang ? 'text-ink font-semibold' : 'hover:text-ink'
            }`}
          >
            {lang}
          </button>
        </span>
      ))}
    </div>
  );
}

/** True once the page has scrolled, so the sticky header gets a background only when content runs under it. */
function useScrolled(): boolean {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  return scrolled;
}

export function Navigation({
  currentPage,
  answers,
  appearanceOpen,
  onToggleAppearance,
  appearanceButton,
}: NavigationProps) {
  const { t } = useI18n();
  const scrolled = useScrolled();
  const pages: { id: Exclude<NavigationPage, 'setup'>; label: string }[] = [
    { id: 'practice', label: t.nav.practice },
    { id: 'answers', label: t.nav.answers },
    { id: 'skills', label: t.nav.skills },
  ];
  const activeIndex = pages.findIndex((p) => p.id === currentPage);

  return (
    <header
      className={`sticky top-0 z-30 border-b transition-colors ${
        scrolled ? 'bg-ground/95 border-line' : 'bg-transparent border-line'
      }`}
    >
      <div className={`${PAGE_WIDTH} h-16 flex items-center gap-9`}>
        <a href={routeHash({ page: 'practice' })} className="text-xl font-bold text-ink no-underline shrink-0">
          YO Grader
        </a>

        <nav aria-label={t.nav.label} className="relative flex flex-1 self-stretch">
          {pages.map((page) => {
            const active = currentPage === page.id;
            return (
              <a
                key={page.id}
                id={`nav-${page.id}`}
                href={routeHash(page.id === 'answers' ? answers : { page: page.id })}
                aria-current={active ? 'page' : undefined}
                style={{ width: TAB_WIDTH }}
                className={`flex items-center justify-center text-[17px] no-underline ${
                  active ? 'text-ink font-semibold' : 'text-muted hover:text-ink'
                }`}
              >
                {page.label}
              </a>
            );
          })}
          <span
            aria-hidden="true"
            className="tab-bar absolute -bottom-px h-0.5 bg-ink"
            style={{
              left: TAB_BAR_INSET,
              width: TAB_WIDTH - 2 * TAB_BAR_INSET,
              transform: `translateX(${Math.max(0, activeIndex) * TAB_WIDTH}px)`,
              opacity: activeIndex < 0 ? 0 : 1,
            }}
          />
        </nav>

        <a
          id="nav-setup"
          href={routeHash({ page: 'setup' })}
          aria-current={currentPage === 'setup' ? 'page' : undefined}
          className={`text-[15px] no-underline ${
            currentPage === 'setup' ? 'text-ink font-semibold' : 'text-muted hover:text-ink'
          }`}
        >
          {t.nav.setup}
        </a>
        <button
          ref={appearanceButton}
          type="button"
          id="nav-appearance"
          aria-expanded={appearanceOpen}
          aria-controls={APPEARANCE_PANEL_ID}
          onClick={onToggleAppearance}
          className={`-mx-1.5 flex cursor-pointer items-center gap-2 px-1.5 py-1 text-[15px] ${
            appearanceOpen ? 'font-semibold text-ink' : 'text-muted hover:text-ink'
          }`}
        >
          <span aria-hidden="true" className="pb-row-sm">
            <span className="pb pb-half" />
          </span>
          {t.appearance.title}
        </button>
        <LanguageToggle />
      </div>
    </header>
  );
}
