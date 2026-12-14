import { HealthResponse } from '@contract/types';

/**
 * What the Setup check page knows from `GET /api/health` (T10). A server from before contract 0.2.0 answers without
 * `version` and `providers`: those are then null ("unknown"), not "no".
 */
export interface HealthSummary {
  version: string | null;
  providers: { deepseek: boolean; gemini: boolean } | null;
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
