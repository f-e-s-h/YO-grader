import { ArrowLeft, SearchX } from 'lucide-react';
import { useI18n } from '../i18n/I18nProvider';
import { routeHash } from '../router';

/** Shown for #/answers/<id> when no loaded grade has that id. */
export function NotFound() {
  const { t } = useI18n();
  return (
    <div className="bg-white border border-zinc-200 rounded-xl p-8 shadow-sm max-w-2xl">
      <div className="flex items-center gap-2 text-base font-semibold text-zinc-900">
        <SearchX className="w-5 h-5 text-zinc-500" />
        <h2>{t.notFound.title}</h2>
      </div>
      <p className="mt-2 text-sm text-zinc-600">{t.notFound.body}</p>
      <a
        href={routeHash({ page: 'answers' })}
        className="mt-4 inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium text-zinc-700 bg-white border border-zinc-300 rounded-lg hover:bg-zinc-100 shadow-sm"
      >
        <ArrowLeft className="w-4 h-4" />
        {t.notFound.back}
      </a>
    </div>
  );
}
