import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { applyGoalEvent, readGoal } from '../../src/goal/index.mjs';
import { handleHook } from '../../src/plugin/host.mjs';

test('host lifecycle, usage and controls', async () => {
  const dataDir = await mkdtemp(join(tmpdir(), 'deadass-host-'));
  const sessionId = 'test';
  const event = event => applyGoalEvent({ dataDir, sessionId, event });
  const hook = (hook_event_name, fields = {}) =>
    handleHook({ session_id: sessionId, turn_id: 'turn', hook_event_name, ...fields }, dataDir);
  const read = () => readGoal({ dataDir, sessionId });
  try {
    await event({ type: 'start', objective: 'complete my plan', tokenBudget: 10 });
    const usage = { request_id: 'req', attempt_number: 1, status: 'completed',
      token_usage: { input_tokens: 4, cached_input_tokens: 1, output_tokens: 1 } };
    await hook('PostModelRequest', usage);
    await hook('PostModelRequest', usage);
    assert.equal((await read()).tokensUsed, 4);
    await hook('PostToolUse', { tool_use_id: 'tool' });
    assert.equal((await hook('Stop')).decision, 'block');
    assert.deepEqual(await hook('Stop'), {});
    await hook('UserPromptSubmit', { prompt: 'Pause' });
    assert.equal((await read()).status, 'paused');
    assert.deepEqual(await hook('Stop', { stop_hook_active: true }), {});
    await event({ type: 'resume' });
    await hook('Interrupt');
    assert.equal((await read()).status, 'paused');
    await event({ type: 'resume' });
    await hook('PostModelRequest', { ...usage, request_id: 'unknown', token_usage: null });
    assert.equal((await read()).status, 'usage_limited');
    await event({ type: 'start', objective: 'No budget', replace: true });
    await hook('PostModelRequest', { ...usage, token_usage: null });
    assert.equal((await read()).status, 'active');
    await event({ type: 'complete', audit: [{ requirement: 'goal', evidence: 'test', verified: true }] });
    await hook('SessionStart');
    assert.equal((await read()).status, 'complete');
    assert.deepEqual(await hook('Stop'), {});
    await assert.rejects(hook('Unknown'));
  } finally { await rm(dataDir, { recursive: true, force: true }); }
});

test('hook process rejects malformed JSON without a continuation', () => {
  const result = spawnSync(process.execPath, ['hooks/handle.mjs'], { input: '{', encoding: 'utf8' });
  assert.equal(result.status, 0);
  assert.deepEqual(JSON.parse(result.stdout), {});
  assert.match(result.stderr, /deadass hook/);
});
