import { HealthResponse } from '@contract/types';

/**
 * What the Setup check page knows from `GET /api/health` (T10). A server from before contract 0.2.0 answers without
 * `version` and `providers`: those are then null ("unknown"), not "no".
 */
export interface HealthSummary {
  version: string | null;
  providers: { deepseek: boolean; gemini: boolean } | null;
}

export type ProviderName = 'DeepSeek' | 'Gemini';
/** Which sentence the Setup page shows under the keys (`t.setup.providers.note`). */
export type ProviderNote = 'none' | 'deepseek' | 'gemini' | 'both';

/**
 * T25: DeepSeek is the provider. Gemini is benched, so its row and its part of the note appear only while a Gemini
 * key is set. A row's value is null, and there is no note, while the keys are unknown.
 */
export function describeProviders(providers: HealthSummary['providers']): {
  rows: { name: ProviderName; value: boolean | null }[];
  note: ProviderNote | null;
} {
  if (!providers) return { rows: [{ name: 'DeepSeek', value: null }], note: null };
  const { deepseek, gemini } = providers;
  const rows: { name: ProviderName; value: boolean | null }[] = [{ name: 'DeepSeek', value: deepseek }];
  if (!gemini) return { rows, note: deepseek ? 'deepseek' : 'none' };
  rows.push({ name: 'Gemini', value: true });
  return { rows, note: deepseek ? 'both' : 'gemini' };
}

export function readHealth(body: unknown): HealthSummary | null {
  const data = body as Partial<HealthResponse> | null;
  if (!data || typeof data !== 'object' || data.status !== 'ok') return null;
  const providers = data.providers;
  return {
    version: typeof data.version === 'string' && data.version ? data.version : null,
    providers:
      providers && typeof providers === 'object'
        ? { deepseek: providers.deepseek === true, gemini: providers.gemini === true }
        : null,
  };
}
