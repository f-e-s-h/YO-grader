/** Messages between the content script / options page and the background worker. */
import { DEFAULT_COLOUR, DEFAULT_DARK, type SharedLook } from '@domain/palettes';
import type { MotionLevel } from './landing';

export interface Settings {
  /** Where the YO Grader server runs (`Start YO Grader.bat` or `npm run dev`). */
  serverUrl: string;
  /** Language of the grading feedback and the panel. */
  language: 'fi' | 'en';
  /** How much the panel moves: point blocks landing, the waiting wave. Follows the app (`appLook.ts`). */
  motion: MotionLevel;
  /** The colour, and the dark background for dark exam pages. Follows the app (`appLook.ts`). */
  look: Omit<SharedLook, 'motion'>;
}

export const DEFAULT_SETTINGS: Settings = {
  serverUrl: 'http://localhost:3000',
  language: 'fi',
  motion: 'full',
  look: { ...DEFAULT_COLOUR, dark: DEFAULT_DARK },
};

/**
 * The only server paths the background worker will proxy. `/api/revisions/by-task` (T5) only with exactly its two
 * query parameters, URL-encoded (see `byTaskPath` in restore.ts), so no other query reaches the server.
 */
export const ALLOWED_API_PATH =
  /^\/api\/(grade-answer(\/status\/[A-Za-z0-9_-]+)?|task-index|health|bug-report|revisions\/by-task\?examKey=[^&#\s]+&questionId=[^&#\s]+)$/;

export interface ApiRequest {
  method: 'GET' | 'POST';
  path: string;
  body?: unknown;
}

export interface ApiResponse {
  ok: boolean;
  status: number;
  json: any;
  /** True when the server could not be reached at all (not running, wrong address). */
  networkError?: boolean;
  /** T11: the extension was reloaded (updated) under this page, so the page's old script can't reach it. */
  extensionReloaded?: boolean;
  serverUrl: string;
}

export type ExtensionMessage =
  | { type: 'api'; request: ApiRequest }
  | { type: 'cache-get'; key: string }
  | { type: 'cache-set'; key: string; value: unknown };
