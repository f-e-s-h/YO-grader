import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { flushOnShutdown, SHUTDOWN_SIGNALS } from './shutdown';

const tick = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

function fakeProcess() {
  const exits: number[] = [];
  return { exits, target: Object.assign(new EventEmitter(), { exit: (code: number) => void exits.push(code) }) };
}

test('L17: Ctrl+C, the launcher and closing the window all write the pending change before the exit', async () => {
  for (const signal of SHUTDOWN_SIGNALS) {
    const { exits, target } = fakeProcess();
    let written: () => void = () => {};
    flushOnShutdown(() => new Promise<void>((resolve) => (written = resolve)), { target });
    target.emit(signal);
    await tick();
    assert.deepEqual(exits, [], `${signal}: not before the change is written`);
    written();
    await tick();
    assert.deepEqual(exits, [0], signal);
  }
});

test('L17: a failed or hanging write, or a second signal, never keeps the server running', async () => {
  const failed = fakeProcess();
  flushOnShutdown(() => Promise.reject(new Error('drive gone')), { target: failed.target });
  failed.target.emit('SIGTERM');
  await tick();
  assert.deepEqual(failed.exits, [0]);

  const hanging = fakeProcess();
  flushOnShutdown(() => new Promise(() => {}), { target: hanging.target, timeoutMs: 10 });
  hanging.target.emit('SIGHUP');
  await tick(40);
  assert.deepEqual(hanging.exits, [0]);
  hanging.target.emit('SIGINT');
  assert.deepEqual(hanging.exits, [0, 0]);
});
