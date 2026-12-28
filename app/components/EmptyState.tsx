import { useI18n } from '../i18n/I18nProvider';
import { routeHash } from '../router';
import { useInstallKind } from '../hooks/useInstallKind';
import { InlineText } from './InlineText';
import { CARD, LINK } from './ui';

/** No grades yet: how to make the first one. Shown by the home page and Answers. */
export function EmptyState() {
  const { t } = useI18n();
  const install = useInstallKind();
  return (
    <section className={`${CARD} max-w-2xl px-8 py-7 flex flex-col gap-4`}>
      <h2 className="m-0 text-[21px] font-semibold">{t.empty.title}</h2>
      <p className="m-0 text-ink-2">{t.empty.intro}</p>
      <ol className="m-0 flex flex-col gap-3 p-0 list-none">
        {t.empty.steps(install).map((step, i) => (
          <li key={i} className="grid grid-cols-[32px_minmax(0,1fr)] gap-4 items-baseline">
            <span className="flex h-7 w-7 items-center justify-center rounded-full border-[1.5px] border-ink text-[15px] font-bold tabular">
              {i + 1}
            </span>
            <span>
              <InlineText text={step} strongClassName="font-semibold" />
            </span>
          </li>
        ))}
      </ol>
      <p className="m-0 text-[15px] text-muted">
        <InlineText text={t.empty.more(install)} />
      </p>
      <a href={routeHash({ page: 'setup' })} className={`${LINK} self-start`}>
        {t.empty.setupLink}
      </a>
    </section>
  );
}
