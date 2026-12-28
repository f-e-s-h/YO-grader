import type { RequestHandler } from 'express';

/** The ID that the `key` in extension/manifest.json gives YO Grader for Valkolakki on every computer. */
export const PINNED_EXTENSION_ID = 'oogelnpgkehpmjjmddlbbibeknfimnoh';

/** EXTENSION_ID="*" accepts any browser extension, for a developer who re-keys the extension. */
const ANY_EXTENSION = '*';

/**
 * DNS rebinding guard: a hostile page can point its own hostname at 127.0.0.1, and its same-origin
 * GETs carry no Origin header. Its Host header is still its own name, so only the server's own
 * names pass. Applies to every route, the app's pages included.
 */
export function hostAllowlist(port: number): RequestHandler {
  const allowed = new Set([`localhost:${port}`, `127.0.0.1:${port}`]);
  return (req, res, next) => {
    const host = (req.get('host') || '').toLowerCase();
    if (allowed.has(host)) return next();
    res.status(403).json({ success: false, error: `Unknown Host header. Open YO Grader at http://localhost:${port}.` });
  };
}

/**
 * Only this computer's YO Grader page and the browser extension may use the API. Browsers send
 * an Origin header with cross-site requests, so another website gets a 403 instead of grading on
 * your API key. Requests without an Origin (page loads, curl) are allowed; the server also
 * listens on 127.0.0.1 only, so other devices on the network can't reach it at all.
 *
 * L11: the one extension accepted is `extensionId` (EXTENSION_ID in .env), or YO Grader's own pinned
 * ID when that is empty, so another installed extension can't read the grades. "*" accepts any.
 */
export function originCheck(port: number, extensionId?: string): RequestHandler {
  const id = extensionId?.trim() || PINNED_EXTENSION_ID;
  const allowed = new Set([
    `http://localhost:${port}`,
    `http://127.0.0.1:${port}`,
    ...(id === ANY_EXTENSION ? [] : [`chrome-extension://${id}`]),
  ]);
  return (req, res, next) => {
    const origin = req.get('origin');
    if (!origin || allowed.has(origin)) return next();
    if (id === ANY_EXTENSION && origin.startsWith('chrome-extension://')) return next();
    res.status(403).json({ success: false, error: 'Requests from other websites are not allowed.' });
  };
}

/**
 * T12: only the app's own page. Stricter than `originCheck`: the extension and requests without an Origin get a 403
 * too. Browsers always send an Origin with the PUT and POST requests this guards.
 */
export function appOriginOnly(port: number): RequestHandler {
  const allowed = new Set([`http://localhost:${port}`, `http://127.0.0.1:${port}`]);
  return (req, res, next) => {
    if (allowed.has(req.get('origin') ?? '')) return next();
    res.status(403).json({ success: false, error: "Only YO Grader's own Setup page can do this." });
  };
}

/** L6, L11: the startup log line about which browser extension may connect (see `originCheck`). */
export function describeExtensionAccess(extensionId?: string): string {
  const id = extensionId?.trim();
  if (id === ANY_EXTENSION) {
    return 'Any browser extension may connect (EXTENSION_ID="*"). Leave it empty to allow only YO Grader for Valkolakki.';
  }
  return id
    ? `Only the browser extension ${id} may connect (EXTENSION_ID); other extensions get a 403.`
    : `Only YO Grader for Valkolakki (${PINNED_EXTENSION_ID}) may connect; other extensions get a 403.`;
}
