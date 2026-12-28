import { useEffect, useState } from 'react';

/**
 * The app's pages, kept in the URL hash so Back, Forward and refresh work: #/practice (the home page: what to
 * practise next), #/answers (with its filters as a query, U8: #/answers?subject=physics), #/answers/<id>, #/skills and
 * #/setup (the Setup check, T10).
 */
export type Route =
  | { page: 'practice' }
  | { page: 'answers'; query?: string }
  | { page: 'grade'; id: string }
  | { page: 'skills' }
  | { page: 'setup' };

export const DEFAULT_ROUTE: Route = { page: 'practice' };

/** Parses a location hash. Returns null for an empty or unknown hash (the caller redirects to the default). */
export function parseHash(hash: string): Route | null {
  const [, rawPath, query] = hash.match(/^#?([^?]*)\??(.*)$/s)!;
  const path = rawPath.replace(/\/+$/, '');
  if (path === '/practice') return { page: 'practice' };
  if (path === '/answers') return query ? { page: 'answers', query } : { page: 'answers' };
  if (path === '/skills') return { page: 'skills' };
  if (path === '/setup') return { page: 'setup' };
  const match = path.match(/^\/answers\/([^/]+)$/);
  if (match) {
    try {
      return { page: 'grade', id: decodeURIComponent(match[1]) };
    } catch {
      return null; // Malformed %-escape.
    }
  }
  return null;
}

export function routeHash(route: Route): string {
  if (route.page === 'grade') return `#/answers/${encodeURIComponent(route.id)}`;
  if (route.page === 'answers' && route.query) return `#/answers?${route.query}`;
  return `#/${route.page}`;
}

/** Goes to a route, adding a history entry (or replacing the current one). */
export function navigate(route: Route, { replace = false } = {}): void {
  const hash = routeHash(route);
  if (replace) window.location.replace(hash);
  else window.location.hash = hash;
}

/** The current route. An unknown or empty hash is replaced (no extra history entry) by #/practice. */
export function useHashRoute(): Route {
  const [route, setRoute] = useState<Route>(() => parseHash(window.location.hash) ?? DEFAULT_ROUTE);

  useEffect(() => {
    const sync = () => {
      const parsed = parseHash(window.location.hash);
      if (!parsed) {
        navigate(DEFAULT_ROUTE, { replace: true });
        return;
      }
      setRoute(parsed);
    };
    sync();
    window.addEventListener('hashchange', sync);
    return () => window.removeEventListener('hashchange', sync);
  }, []);

  return route;
}
