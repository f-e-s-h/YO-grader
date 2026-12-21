import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_ROUTE, parseHash, routeHash, Route } from './router';

test('parseHash: the five routes', () => {
  assert.deepEqual(parseHash('#/practice'), { page: 'practice' });
  assert.deepEqual(parseHash('#/answers'), { page: 'answers' });
  assert.deepEqual(parseHash('#/skills'), { page: 'skills' });
  assert.deepEqual(parseHash('#/setup'), { page: 'setup' });
  assert.deepEqual(parseHash('#/answers/rev_1789388675876_whj91'), { page: 'grade', id: 'rev_1789388675876_whj91' });
  assert.deepEqual(parseHash('#/answers/'), { page: 'answers' }, 'a trailing slash is ignored');
});

test('parseHash: empty or unknown hashes return null (the app redirects to #/practice)', () => {
  for (const hash of ['', '#', '#/', '#/nope', '#answers', '#/answers/a/b', '#/answers/%E0%A4%A']) {
    assert.equal(parseHash(hash), null, hash);
  }
});

test('routeHash and parseHash round-trip, ids with special characters included', () => {
  const routes: Route[] = [
    { page: 'practice' },
    { page: 'answers' },
    { page: 'skills' },
    { page: 'setup' },
    { page: 'grade', id: 'rev_1' },
    { page: 'grade', id: 'odd id/with#chars?&ä' },
  ];
  for (const route of routes) assert.deepEqual(parseHash(routeHash(route)), route);
  assert.equal(routeHash({ page: 'grade', id: 'a b' }), '#/answers/a%20b');
});

test('the home page is the practice queue', () => {
  assert.deepEqual(DEFAULT_ROUTE, { page: 'practice' });
});
