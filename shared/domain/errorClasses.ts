/** Human labels for `GradedRevisionTask.errorClassification` (T4). */
import { ERROR_CLASSES, type ErrorClass } from '@contract/types';

export type LabelLanguage = 'fi' | 'en';

/** Finnish and English label for every `ErrorClass`. */
export const ERROR_CLASS_LABELS: Record<ErrorClass, Record<LabelLanguage, string>> = {
  None: { fi: 'Ei virheitä', en: 'No errors' },
  calculation_error: { fi: 'Laskuvirhe', en: 'Calculation error' },
  conceptual_error: { fi: 'Käsitevirhe', en: 'Conceptual error' },
  notation_error: { fi: 'Merkintävirhe', en: 'Notation error' },
  missing_justification: { fi: 'Perustelu puuttuu', en: 'Missing justification' },
  incomplete: { fi: 'Keskeneräinen ratkaisu', en: 'Incomplete solution' },
  precision_error: { fi: 'Tarkkuus- tai pyöristysvirhe', en: 'Precision or rounding error' },
  units_error: { fi: 'Yksikkövirhe', en: 'Units error' },
  reasoning_error: { fi: 'Päättelyvirhe', en: 'Reasoning error' },
  other: { fi: 'Muu virhe', en: 'Other error' },
};

const BY_LOWER_KEY = new Map<string, ErrorClass>(ERROR_CLASSES.map((c) => [c.toLowerCase(), c]));

/**
 * Any stored `errorClassification` as an `ErrorClass`: an exact value as is; otherwise case, surrounding space
 * and `-`/space instead of `_` are forgiven ("Calculation error", "units-error", "none"); anything else, an empty
 * string or a non-string is `other`.
 */
export function toErrorClass(code: unknown): ErrorClass {
  if (typeof code !== 'string') return 'other';
  if ((ERROR_CLASSES as readonly string[]).includes(code)) return code as ErrorClass;
  const key = code
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');
  return BY_LOWER_KEY.get(key) ?? 'other';
}

/** The label of an error class in Finnish or English; an unknown code gets the `other` label ("Muu virhe"). */
export function errorClassLabel(code: unknown, language: LabelLanguage): string {
  const labels = ERROR_CLASS_LABELS[toErrorClass(code)];
  return language === 'en' ? labels.en : labels.fi;
}
