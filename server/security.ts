import type { RequestHandler } from 'express';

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
 * With `extensionId` (EXTENSION_ID in .env) only that extension's origin is accepted; without it,
 * any chrome-extension:// origin is.
 */
export function originCheck(port: number, extensionId?: string): RequestHandler {
  const allowed = new Set([`http://localhost:${port}`, `http://127.0.0.1:${port}`]);
  const id = extensionId?.trim();
  if (id) allowed.add(`chrome-extension://${id}`);
  return (req, res, next) => {
    const origin = req.get('origin');
    if (!origin || allowed.has(origin) || (!id && origin.startsWith('chrome-extension://'))) return next();
    res.status(403).json({ success: false, error: 'Requests from other websites are not allowed.' });
  };
}

/**
 * L6: the startup log line about which browser extension may connect. With `extensionId` (EXTENSION_ID in .env)
 * it says that only that extension may; without it, that any extension may and how to pin one.
 */
export function describeExtensionAccess(extensionId?: string): string {
  const id = extensionId?.trim();
  return id
    ? `Only the browser extension ${id} may connect (EXTENSION_ID); other extensions get a 403.`
    : 'Any browser extension may connect. Set EXTENSION_ID in .env to allow only YO Grader for Valkolakki.';
}
