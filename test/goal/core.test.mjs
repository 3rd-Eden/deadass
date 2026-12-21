import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { applyGoalEvent, readGoal } from '../../src/goal/index.mjs';

async function fixture(t) {
  const dataDir = await mkdtemp(join(tmpdir(), 'deadass-test-'));
  t.after(() => rm(dataDir, { recursive: true, force: true }));
  const call = (event, sessionId = 'one') => applyGoalEvent({ dataDir, sessionId, event });
  const read = (sessionId = 'one') => readGoal({ dataDir, sessionId });
  return { dataDir, call, read };
}

const audit = [{ requirement: 'Write the report', evidence: 'Report file reviewed', verified: true }];
const usage = (id, input, output = 0) => ({
  type: 'model_request_finish', request_id: id, attempt_number: 1,
  status: 'completed', token_usage: { input_tokens: input, cached_input_tokens: 0, output_tokens: output }
});

test('continue until a verified audit completes the objective', async t => {
  const { call, read } = await fixture(t);
  const started = await call({ type: 'start', objective: 'Write the report </untrusted_objective>' });
  assert.equal(started.goal.status, 'active');
  await call({ type: 'turn_start', turn_id: 'a' });
  const stopped = await call({ type: 'turn_stop', turn_id: 'a', last_assistant_message: 'Done' });
  assert.equal(stopped.directive.kind, 'continue');
  assert.match(stopped.directive.prompt, /&lt;\/untrusted_objective&gt;/);
  assert.equal((await read()).status, 'active');
  assert.equal((await call({ type: 'turn_stop', turn_id: 'a' })).directive, null);
  await assert.rejects(call({ type: 'complete', audit: [] }));
  await assert.rejects(call({ type: 'complete', audit: [{ ...audit[0], verified: false }] }));
  assert.equal((await call({ type: 'complete', audit })).goal.status, 'complete');
  assert.equal((await call({ type: 'start', objective: 'Next task' })).goal.status, 'active');
});

test('controls, replacement, restart and separate sessions', async t => {
  const { call, read } = await fixture(t);
  await call({ type: 'start', objective: 'First task' });
  await assert.rejects(call({ type: 'start', objective: 'Second task' }));
  await call({ type: 'edit', objective: 'Updated task', tokenBudget: 40 });
  await call({ type: 'pause' });
  assert.equal((await call({ type: 'session_resume' })).goal.status, 'paused');
  assert.equal((await call({ type: 'resume' })).goal.status, 'active');
  await call({ type: 'start', objective: 'Other model task' }, 'arbitrary-model-session');
  assert.equal((await read()).objective, 'Updated task');
  assert.equal((await read('arbitrary-model-session')).tokenBudget, null);
  assert.equal((await call({ type: 'start', objective: 'Replacement', replace: true })).goal.objective, 'Replacement');
  assert.equal((await call({ type: 'clear' })).goal, null);
  assert.equal(await read(), null);
  assert.equal((await read('arbitrary-model-session')).status, 'active');
  await assert.rejects(call({ type: 'start', objective: '  ' }));
  await assert.rejects(call({ type: 'start', objective: 'x'.repeat(4001) }));
});

test('budget counts attempts once and stops at the limit', async t => {
  const { call } = await fixture(t);
  await call({ type: 'start', objective: 'Bounded task', tokenBudget: 10 });
  const first = await call(usage('request-1', 7, 2));
  assert.equal(first.goal.tokensUsed, 9);
  assert.equal(first.goal.status, 'active');
  assert.equal((await call(usage('request-1', 7, 2))).goal.tokensUsed, 9);
  const limit = await call(usage('request-2', 1));
  assert.equal(limit.goal.tokensUsed, 10);
  assert.equal(limit.goal.status, 'budget_limited');
  assert.equal((await call({ type: 'turn_stop', turn_id: 'a' })).directive.kind, 'stop');
  assert.equal((await call({ type: 'resume', tokenBudget: 9 })).goal.status, 'budget_limited');
  const resumed = await call({ type: 'resume', tokenBudget: 11 });
  assert.equal(resumed.goal.status, 'active');
  assert.equal(resumed.goal.tokensUsed, 10);
  assert.equal((await call(usage('request-3', 1))).goal.status, 'budget_limited');
});

test('missing usage stops a budgeted goal and permits an unbudgeted model', async t => {
  const { call } = await fixture(t);
  const missing = { type: 'model_request_finish', request_id: 'r', attempt_number: 1, token_usage: null };
  await call({ type: 'start', objective: 'Budgeted', tokenBudget: 20 });
  assert.equal((await call(missing)).goal.status, 'usage_limited');
  await call({ type: 'start', objective: 'Any model', replace: true }, 'other');
  assert.equal((await call(missing, 'other')).goal.status, 'active');
  assert.equal((await call({ type: 'turn_stop', turn_id: 'other-stop' }, 'other')).directive.kind, 'continue');
});

test('a failed model request blocks an unbudgeted goal and stops continuation', async t => {
  const { call } = await fixture(t);
  await call({ type: 'start', objective: 'Task' });
  const failed = await call({
    type: 'model_request_finish', request_id: 'req-failure', attempt_number: 1,
    status: 'failed', token_usage: { input_tokens: 2, cached_input_tokens: 0, output_tokens: 0 }
  });
  assert.equal(failed.goal.status, 'active');
  assert.ok(failed.goal.pendingFailure);
  assert.deepEqual((await call({ type: 'turn_stop', turn_id: 'turn-failure' })).directive,
    { kind: 'stop', reason: 'Model request failed' });
});

test('interrupt and new user input invalidate continuation', async t => {
  const { call } = await fixture(t);
  await call({ type: 'start', objective: 'Task' });
  await call({ type: 'interrupt' });
  assert.equal((await call({ type: 'turn_stop', turn_id: 'interrupted' })).directive.kind, 'stop');
  await call({ type: 'resume' });
  await call({ type: 'user_prompt' });
  assert.equal((await call({ type: 'turn_stop', turn_id: 'queued' })).directive.kind, 'stop');
  assert.equal((await call({ type: 'turn_stop', turn_id: 'queued' })).directive, null);
});

test('same evidenced blocker must repeat for three turns', async t => {
  const { call } = await fixture(t);
  await call({ type: 'start', objective: 'Task' });
  for (const id of ['a', 'b', 'c']) {
    const result = await call({ type: 'blocked', report: { key: 'missing access', evidence: 'Access denied' } });
    assert.equal(result.goal.status, id === 'c' ? 'blocked' : 'active');
    if (id !== 'c') await call({ type: 'blocked', report: { key: 'missing access', evidence: 'Access denied again' } });
    await call({ type: 'turn_stop', turn_id: id });
  }
  assert.equal((await call({ type: 'resume' })).goal.blockerCount, 0);
});

test('empty automatic turns stop; new evidence resets the guard', async t => {
  const { call } = await fixture(t);
  await call({ type: 'start', objective: 'Task' });
  for (const id of ['a', 'b', 'c', 'd', 'e']) {
    await call({ type: 'turn_start', turn_id: id, automatic: true });
    if (id === 'b') await call({ type: 'progress', report: { evidence: 'Fixed the fixture' } });
    const result = await call({ type: 'turn_stop', turn_id: id });
    assert.equal(result.goal.status, id === 'e' ? 'blocked' : 'active');
  }
});

test('concurrent processes preserve usage and pause', async t => {
  const { dataDir, call, read } = await fixture(t);
  await call({ type: 'start', objective: 'Concurrent task', tokenBudget: 100 });
  const run = promisify(execFile);
  const moduleUrl = new URL('../../src/goal/index.mjs', import.meta.url).href;
  const script = 'import {applyGoalEvent} from ' + JSON.stringify(moduleUrl) +
    '; await applyGoalEvent(JSON.parse(process.argv[1]));';
  const events = [usage('a', 5), usage('b', 7), usage('a', 5), { type: 'pause' }];
  await Promise.all(events.slice(0, 3).map(event =>
    run(process.execPath, ['--input-type=module', '-e', script, JSON.stringify({ dataDir, sessionId: 'one', event })])
  ));
  assert.equal((await read()).tokensUsed, 12);
  await Promise.all([events[3], usage('c', 1)].map(event =>
    run(process.execPath, ['--input-type=module', '-e', script, JSON.stringify({ dataDir, sessionId: 'one', event })])
  ));
  assert.equal((await read()).status, 'paused');
});

test('continuation can share the original host turn ID', async t => {
  const { call } = await fixture(t);
  await call({ type: 'start', objective: 'Task' });
  await call(usage('first', 1));
  assert.equal((await call({ type: 'turn_stop', turn_id: 'same', stop_hook_active: false })).directive.kind, 'continue');
  await call(usage('second', 1));
  await call({ type: 'tool_finish', turn_id: 'same', tool_use_id: 'tool-1' });
  const continued = await call({ type: 'turn_stop', turn_id: 'same', stop_hook_active: true });
  assert.equal(continued.directive.kind, 'continue');
  assert.equal((await call({ type: 'turn_stop', turn_id: 'same', stop_hook_active: true })).directive, null);
});

test('session IDs are stored as data', async t => {
  const { call, read } = await fixture(t);
  await call({ type: 'start', objective: 'Keep this goal' });
  const sessionId = "x'; DROP TABLE goals; --";
  await call({ type: 'start', objective: 'Other goal' }, sessionId);
  assert.equal((await read(sessionId)).objective, 'Other goal');
  assert.equal((await read()).objective, 'Keep this goal');
});
