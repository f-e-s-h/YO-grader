/**
 * Background service worker: forwards the content script's requests to the YO Grader
 * server. Requests from here are covered by the extension's host permissions, so the
 * server needs no CORS setup, and the https Valkolakki page never talks to localhost itself.
 * Each poll is a separate short message, which also keeps this worker alive while grading.
 */
import { ALLOWED_API_PATH, ApiResponse, DEFAULT_SETTINGS, ExtensionMessage } from './messages';
import { checkForUpdatedFiles, SelfUpdateState } from './selfUpdate';
import { rememberInstallKind } from './startHint';

const VALKOLAKKI_ORIGIN = 'https://valkolakki.com';

/** When the content script last sent or polled a grade (T11: no self-reload during grading). */
let lastGradingAt: number | undefined;

async function serverUrl(): Promise<string> {
  const { serverUrl } = await chrome.storage.sync.get({ serverUrl: DEFAULT_SETTINGS.serverUrl });
  return String(serverUrl || DEFAULT_SETTINGS.serverUrl).replace(/\/+$/, '');
}

async function callApi(message: Extract<ExtensionMessage, { type: 'api' }>): Promise<ApiResponse> {
  const base = await serverUrl();
  const { method, path, body } = message.request;
  if (!ALLOWED_API_PATH.test(path)) {
    return { ok: false, status: 400, json: { error: `Path not allowed: ${path}` }, serverUrl: base };
  }
  if (path.startsWith('/api/grade-answer')) lastGradingAt = Date.now();
  try {
    const response = await fetch(base + path, {
      method,
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const json = await response.json().catch(() => ({}));
    void selfUpdate();
    return { ok: response.ok, status: response.status, json, serverUrl: base };
  } catch (err: any) {
    return { ok: false, status: 0, json: { error: String(err?.message || err) }, networkError: true, serverUrl: base };
  }
}

chrome.runtime.onMessage.addListener((message: ExtensionMessage, sender, sendResponse) => {
  // Only the extension's own pages and its content script on Valkolakki may use this.
  const fromValkolakki = !!sender.url && sender.url.startsWith(VALKOLAKKI_ORIGIN + '/');
  const fromExtension = !sender.tab;
  if (!fromValkolakki && !fromExtension) return;

  if (message?.type === 'api') {
    callApi(message).then(sendResponse);
    return true;
  }
  if (message?.type === 'cache-get') {
    chrome.storage.session.get(message.key).then((items) => sendResponse(items[message.key] ?? null));
    return true;
  }
  if (message?.type === 'cache-set') {
    chrome.storage.session.set({ [message.key]: message.value }).then(() => sendResponse(true));
    return true;
  }
});

/**
 * T11: the portable YO Grader replaces the extension's files when it updates; reload to run the new ones. Checked
 * when the worker starts and after API calls (at most every 2 minutes; see selfUpdate.ts).
 */
async function selfUpdate() {
  try {
    await checkForUpdatedFiles({
      running: chrome.runtime.getManifest().version,
      now: () => Date.now(),
      fetchHealth: async () => {
        const response = await fetch(`${await serverUrl()}/api/health`, { signal: AbortSignal.timeout(5000) });
        if (!response.ok) return null;
        const health = await response.json();
        await rememberInstallKind(health); // X4: for the panel's and Options' "not responding" texts
        return health;
      },
      getState: async () => ((await chrome.storage.local.get('selfUpdate')).selfUpdate ?? {}) as SelfUpdateState,
      setState: (selfUpdate) => chrome.storage.local.set({ selfUpdate }),
      reload: () => chrome.runtime.reload(),
      lastGradingAt: () => lastGradingAt,
    });
  } catch {
    // Never let the check break the worker.
  }
}

void selfUpdate();
