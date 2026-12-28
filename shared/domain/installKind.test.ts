import { test } from 'node:test';
import assert from 'node:assert/strict';
import { asInstallKind, startCommand } from './installKind';

test('startCommand gives the step for this install, or both while it is unknown', () => {
  assert.equal(startCommand('portable', 'fi'), 'Start YO Grader.bat');
  assert.equal(startCommand('source', 'en'), 'npm run dev');
  assert.equal(startCommand(null, 'fi'), 'Start YO Grader.bat tai npm run dev');
  assert.equal(startCommand(null, 'en'), 'Start YO Grader.bat or npm run dev');
});

test('only the two known install kinds count', () => {
  assert.equal(asInstallKind('portable'), 'portable');
  assert.equal(asInstallKind('source'), 'source');
  for (const other of [undefined, null, '', 'docker', 1, {}]) assert.equal(asInstallKind(other), null);
});
