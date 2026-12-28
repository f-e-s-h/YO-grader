import { ArrowUpRight } from 'lucide-react';
import { useI18n } from '../i18n/I18nProvider';

/** A link out of the app, in a new tab, with an arrow and a note for screen readers. */
export function ExternalLink({ href, className, children }: { href: string; className: string; children: string }) {
  const { t } = useI18n();
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={className}>
      {children}
      <ArrowUpRight className="h-4 w-4 shrink-0" aria-hidden="true" />
      <span className="sr-only">{t.practice.external}</span>
    </a>
  );
}
