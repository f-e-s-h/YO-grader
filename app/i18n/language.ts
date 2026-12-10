import { en } from './en';
import { fi, type Messages } from './fi';

export type Language = 'fi' | 'en';
export const LANGUAGES: readonly Language[] = ['fi', 'en'];
export const DEFAULT_LANGUAGE: Language = 'fi';
export const LANGUAGE_STORAGE_KEY = 'yo-grader.language';

const MESSAGES: Record<Language, Messages> = { fi, en };

export function messagesFor(language: Language): Messages {
  return MESSAGES[language];
}

/** The saved language, or Finnish when nothing (or something unknown) is saved or storage is blocked. */
export function loadLanguage(storage: Pick<Storage, 'getItem'> | undefined): Language {
  try {
    const saved = storage?.getItem(LANGUAGE_STORAGE_KEY);
    return saved === 'fi' || saved === 'en' ? saved : DEFAULT_LANGUAGE;
  } catch {
    return DEFAULT_LANGUAGE;
  }
}

export function saveLanguage(storage: Pick<Storage, 'setItem'> | undefined, language: Language): void {
  try {
    storage?.setItem(LANGUAGE_STORAGE_KEY, language);
  } catch {
    // Private mode or blocked storage: the choice lasts until the tab closes.
  }
}
