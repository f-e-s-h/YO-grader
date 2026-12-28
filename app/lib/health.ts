import { HealthResponse, InstallKind } from '@contract/types';
import { asInstallKind } from '@domain/installKind';

/**
 * What the Setup check page knows from `GET /api/health` (T10). A server from before contract 0.2.0 answers without
 * `version` and `providers`: those are then null ("unknown"), not "no".
 */
export interface HealthSummary {
  version: string | null;
  /** Whether the DeepSeek key is set. The payload's `gemini` is ignored: it doesn't grade any more (T25). */
  providers: { deepseek: boolean } | null;
  /** U10: null for a server from before 0.4.0. */
  installKind: InstallKind | null;
}

export function readHealth(body: unknown): HealthSummary | null {
  const data = body as Partial<HealthResponse> | null;
  if (!data || typeof data !== 'object' || data.status !== 'ok') return null;
  const providers = data.providers;
  return {
    version: typeof data.version === 'string' && data.version ? data.version : null,
    providers: providers && typeof providers === 'object' ? { deepseek: providers.deepseek === true } : null,
    installKind: asInstallKind(data.installKind),
  };
}
