/** T21: the live connection to the server. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { watchGrades } from './liveEvents';

function setup() {
  const sources: { url: string; closed: boolean; emit: (type: string) => void }[] = [];
  const connect = (url: string) => {
    const listeners = new Map<string, () => void>();
    const source = { url, closed: false, emit: (type: string) => listeners.get(type)?.() };
    sources.push(source);
    return {
      addEventListener: (type: string, listener: () => void) => void listeners.set(type, listener),
      close: () => void (source.closed = true),
    };
  };
  let onVisibility: (() => void) | undefined;
  const page = {
    visibilityState: 'visible',
    addEventListener: (_: string, listener: () => void) => void (onVisibility = listener),
    removeEventListener: () => void (onVisibility = undefined),
  };
  const show = (state: string) => {
    page.visibilityState = state;
    onVisibility?.();
  };
  let changes = 0;
  const stop = watchGrades(() => changes++, page, connect);
  return { sources, show, stop, changes: () => changes, watching: () => onVisibility !== undefined };
}

test('T21: the grades load again on the event and after a reconnection, not on the first connection', () => {
  const live = setup();
  assert.equal(live.sources[0].url, '/api/events');
  live.sources[0].emit('open');
  assert.equal(live.changes(), 0, 'the page has just loaded them');
  live.sources[0].emit('revisions-changed');
  assert.equal(live.changes(), 1);
  live.sources[0].emit('open'); // The browser reconnected after the server restarted.
  assert.equal(live.changes(), 2);
});

test('T21: a hidden page holds no connection, and catches up when it is shown again', () => {
  const live = setup();
  live.sources[0].emit('open');
  live.show('hidden');
  assert.equal(live.sources[0].closed, true);
  live.show('visible');
  live.show('visible');
  assert.equal(live.sources.length, 2);
  live.sources[1].emit('open');
  assert.equal(live.changes(), 1);
  live.stop();
  assert.equal(live.sources[1].closed, true);
  assert.equal(live.watching(), false);
});
