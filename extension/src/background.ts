/**
 * Background service worker: forwards the content script's requests to the YO Grader
 * server. Requests from here are covered by the extension's host permissions, so the
 * server needs no CORS setup, and the https Valkolakki page never talks to localhost itself.
 * Each poll is a separate short message, which also keeps this worker alive while grading.
 */
import { ALLOWED_API_PATH, ApiResponse, DEFAULT_SETTINGS, ExtensionMessage } from './messages';

const VALKOLAKKI_ORIGIN = 'https://valkolakki.com';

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
  try {
    const response = await fetch(base + path, {
      method,
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const json = await response.json().catch(() => ({}));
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
