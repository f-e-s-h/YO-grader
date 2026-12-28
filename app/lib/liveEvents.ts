import { SERVER_EVENTS } from '@contract/types';

interface EventSourceLike {
  addEventListener(type: string, listener: () => void): void;
  close(): void;
}

interface PageLike {
  visibilityState: string;
  addEventListener(type: 'visibilitychange', listener: () => void): void;
  removeEventListener(type: 'visibilitychange', listener: () => void): void;
}

/**
 * T21: calls `onChange` whenever the server says the saved grades changed. Connected only while the page is visible: a
 * browser allows about six open connections to one address, so background tabs mustn't each keep one. Changes made while
 * it wasn't connected (a hidden page, a restarted server) are caught by calling `onChange` on every later connection.
 * An older server without the route just never calls. Returns a function that stops it.
 */
export function watchGrades(
  onChange: () => void,
  page: PageLike = document,
  connect: (url: string) => EventSourceLike = (url) => new EventSource(url)
): () => void {
  let source: EventSourceLike | null = null;
  let connectedBefore = false;
  const update = () => {
    if (page.visibilityState !== 'visible') {
      source?.close();
      source = null;
    } else if (!source) {
      source = connect('/api/events');
      source.addEventListener('open', () => {
        if (connectedBefore) onChange();
        connectedBefore = true;
      });
      for (const event of SERVER_EVENTS) source.addEventListener(event, onChange);
    }
  };
  update();
  page.addEventListener('visibilitychange', update);
  return () => {
    page.removeEventListener('visibilitychange', update);
    source?.close();
  };
}
