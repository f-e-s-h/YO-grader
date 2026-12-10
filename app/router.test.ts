import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseHash, routeHash, Route } from './router';

test('parseHash: the three routes', () => {
  assert.deepEqual(parseHash('#/answers'), { page: 'answers' });
  assert.deepEqual(parseHash('#/skills'), { page: 'skills' });
  assert.deepEqual(parseHash('#/answers/rev_1789388675876_whj91'), { page: 'grade', id: 'rev_1789388675876_whj91' });
  assert.deepEqual(parseHash('#/answers/'), { page: 'answers' }, 'a trailing slash is ignored');
});

test('parseHash: empty or unknown hashes return null (the app redirects to #/answers)', () => {
  for (const hash of ['', '#', '#/', '#/nope', '#answers', '#/answers/a/b', '#/answers/%E0%A4%A']) {
    assert.equal(parseHash(hash), null, hash);
  }
});

test('routeHash and parseHash round-trip, ids with special characters included', () => {
  const routes: Route[] = [
    { page: 'answers' },
    { page: 'skills' },
    { page: 'grade', id: 'rev_1' },
    { page: 'grade', id: 'odd id/with#chars?&ä' },
  ];
  for (const route of routes) assert.deepEqual(parseHash(routeHash(route)), route);
  assert.equal(routeHash({ page: 'grade', id: 'a b' }), '#/answers/a%20b');
});
