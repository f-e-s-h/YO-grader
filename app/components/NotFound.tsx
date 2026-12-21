import { ArrowLeft } from 'lucide-react';
import { useI18n } from '../i18n/I18nProvider';
import { routeHash } from '../router';
import { BUTTON, PAGE_LEAD } from './ui';

/** Shown for #/answers/<id> when no loaded grade has that id. */
export function NotFound() {
  const { t } = useI18n();
  return (
    <div className="flex max-w-2xl flex-col items-start gap-4">
      <h1 className="m-0 text-4xl font-bold text-ink">{t.notFound.title}</h1>
      <p className={PAGE_LEAD}>{t.notFound.body}</p>
      <a href={routeHash({ page: 'answers' })} className={`${BUTTON} mt-2`}>
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        {t.notFound.back}
      </a>
    </div>
  );
}
