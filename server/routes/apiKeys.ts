import { Router } from 'express';
import type { ApiKeyCheck, ApiKeysResponse } from '@contract/types';
import { ENV_FILE, isApiKeyText, writeEnvValue } from '../envFile';
import { checkDeepSeekKey, type Fetch } from '../providers/deepseekBalance';

const KEY_NAME = 'DEEPSEEK_API_KEY';

/** The routes that change or use a key on request: app.ts lets only the app's own page call them. */
export const API_KEY_ROUTES = ['/api/settings/api-keys', '/api/health/check-keys'];

export interface ApiKeysOptions {
  /** The settings file to change; `.env` by default. */
  envFile?: string;
  /** True when the key was already in the computer's own environment variables when the server started. */
  fromEnvironment?: boolean;
  /** Test-only: answers instead of DeepSeek. */
  fetch?: Fetch;
}

/**
 * T12: `PUT /api/settings/api-keys` saves (or, with "", removes) the DeepSeek key in `.env` and in `env`, so grading
 * uses it without a restart. `POST /api/health/check-keys` tests the saved key. The key never leaves through a
 * response, an error or the log.
 */
export function apiKeysRouter(env: NodeJS.ProcessEnv = process.env, options: ApiKeysOptions = {}): Router {
  const router = Router();
  const envFile = options.envFile ?? ENV_FILE;
  const current = (): ApiKeyCheck => ({
    provider: 'DeepSeek',
    set: Boolean(env[KEY_NAME]),
    ...(options.fromEnvironment ? { fromEnvironment: true } : {}),
  });

  router.put('/api/settings/api-keys', (req, res) => {
    const fail = (status: number, error: string) => {
      const body: ApiKeysResponse = { success: false, error };
      res.status(status).json(body);
    };
    const deepseek = req.body?.deepseek;
    if (deepseek !== undefined) {
      if (typeof deepseek !== 'string') return fail(400, 'deepseek must be a string.');
      const key = deepseek.trim();
      if (key && !isApiKeyText(key)) {
        return fail(
          400,
          "That doesn't look like an API key: it has spaces, line breaks, quotes or special characters."
        );
      }
      try {
        writeEnvValue(envFile, KEY_NAME, key);
      } catch (error: any) {
        console.error(`Could not save the API key settings (${error?.code ?? 'error'}).`);
        return fail(500, `The key couldn't be saved: ${error?.message || 'writing .env failed'}`);
      }
      if (key) env[KEY_NAME] = key;
      else delete env[KEY_NAME];
      console.log(
        key ? 'DeepSeek API key saved from the Setup page.' : 'DeepSeek API key removed from the Setup page.'
      );
    }
    const body: ApiKeysResponse = { success: true, keys: [current()] };
    res.json(body);
  });

  router.post('/api/health/check-keys', async (req, res) => {
    const key = env[KEY_NAME];
    const checked = key ? await checkDeepSeekKey(key, options.fetch) : {};
    const body: ApiKeysResponse = { success: true, keys: [{ ...current(), ...checked }] };
    res.json(body);
  });

  return router;
}
