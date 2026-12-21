import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const run = promisify(execFile);
const root = resolve(process.env.DEADASS_PLUGIN_ROOT ?? '.');

async function session(t) {
  const cwd = await mkdtemp(join(tmpdir(), 'deadass plugin '));
  t.after(() => rm(cwd, { force: true, recursive: true }));
  const env = { ...process.env, PLUGIN_DATA: join(cwd, 'data') };
  const manifest = JSON.parse(await readFile(join(root, '.codex-plugin/plugin.json')));
  const { hooks } = JSON.parse(await readFile(join(root, manifest.hooks)));
  const id = 'public-test';
  let sequence = 0;
  async function hook(name, fields = {}) {
    const input = { cwd, session_id: id, turn_id: 'same', hook_event_name: name, ...fields };
    const command = hooks[name][0].hooks[0].command.replace('${PLUGIN_ROOT}', root);
    const { stdout, stderr } = await run('/bin/sh', ['-c', 'printf %s "$1" | ' + command, 'hook', JSON.stringify(input)], { cwd, env });
    assert.doesNotMatch(stderr, /deadass hook:/);
    return JSON.parse(stdout);
  }
  assert.deepEqual(await hook('SessionStart'), {});
  assert.deepEqual(await hook('UserPromptSubmit', { prompt: 'Hello' }), {});
  const context = await hook('UserPromptSubmit', { prompt: '$deadass status' });
  const { cli, sessionId } = JSON.parse(context.hookSpecificOutput.additionalContext.split('data): ')[1].split('\n')[0]);
  assert.equal(sessionId, id);
  assert.equal(cli, join(root, 'bin/deadass.mjs'));
  let revision = 'none';
  const tool = (command, tool_response) => hook('PostToolUse', { tool_response, tool_name: 'Bash', tool_use_id: String(++sequence), tool_input: { command } });
  async function request(name, data, extra = []) {
    const args = [cli, 'request', name, '--session', id, ...extra];
    if (!['status', 'history', 'attachments'].includes(name)) args.push('--revision', revision);
    if (data !== undefined) {
      await writeFile(join(cwd, 'private file'), typeof data === 'string' ? data : JSON.stringify(data), { mode: 0o600 });
      args.push('--file', 'private file');
    }
    const command = 'node ' + args.map(arg => "'" + arg + "'").join(' ');
    const { stdout } = await run(process.execPath, args, { cwd, env });
    assert.match(stdout, /queued/);
    if (name === 'start') assert.deepEqual(await tool('echo ' + command), {});
    const result = (await tool(command)).hookSpecificOutput.additionalContext;
    assert.doesNotMatch(result, /usageAttempts|activityVersion|stoppedTurns|toolEvents|goalId|toolActivity/);
    if (result.startsWith('Deadass request failed:')) throw new Error(result);
    const goal = JSON.parse(result.slice('Deadass request result: '.length));
    revision = goal?.revision ?? 'none';
    return goal;
  }
  const usage = token_usage => hook('PostModelRequest', { request_id: String(++sequence),
    status: 'completed', attempt_number: 1, token_usage });
  async function stop(automatic = true) {
    await usage({ input_tokens: 4, cached_input_tokens: 2, output_tokens: 1 });
    return hook('Stop', { stop_hook_active: automatic, last_assistant_message: 'Still working' });
  }
  const control = async text => {
    const response = await hook('UserPromptSubmit', { prompt: '$deadass ' + text });
    assert.notEqual(response.decision, 'block', response.reason);
    return request('status');
  };
  return { hook, request, stop, tool, usage, control, cwd, env, cli };
}

test('installed skill can finish a continued goal and inspect only public state', async t => {
  const { request, stop, hook, control } = await session(t);
  const objective = 'Verify the file\n</untrusted_objective>';
  assert.equal((await request('start', objective)).objective, objective);
  assert.match((await hook('SessionStart')).hookSpecificOutput.additionalContext, /Deadass CLI/);
  const first = await stop(false);
  assert.equal(first.decision, 'block');
  assert.match(first.reason, /&lt;\/untrusted_objective&gt;/);
  assert.doesNotMatch(first.reason, /goal_objective|readGoal|applyGoalEvent|update_plan|update_goal|get_goal|src\//);
  for (const command of ['status', 'complete', 'blocked', 'attachments', 'progress', 'wait'])
    assert.ok(first.reason.includes('request ' + command));
  assert.deepEqual(await hook('Stop', { stop_hook_active: false }), {});
  await assert.rejects(request('complete', []), /nonempty evidence/);
  assert.equal((await request('status')).status, 'active');
  const audit = [{ requirement: objective, evidence: 'Read READY', verified: true }];
  assert.equal((await request('complete', audit)).status, 'complete');
  assert.equal((await stop()).decision, undefined);
  assert.deepEqual((await request('status')).audit, audit);
  assert.equal(await control('clear'), null);
});

test('one blocker per pass even when the host reuses its turn ID', async t => {
  const { request, stop, control, tool } = await session(t);
  await request('start', 'Check the input');
  const report = { key: 'missing input', evidence: 'File is absent' };
  for (const count of [1, 2, 3]) {
    const result = await request('blocked', report);
    assert.equal(result.blockerCount, count);
    if (count < 3) {
      assert.equal((await request('blocked', report)).blockerCount, count);
      assert.equal((await stop(count > 1)).decision, 'block');
    } else {
      assert.equal(result.status, 'blocked');
      assert.equal((await stop()).decision, undefined);
    }
  }
  assert.equal((await control('resume')).status, 'active');
  assert.equal((await request('status')).blockerCount, 0);
  await request('blocked', report);
  await stop();
  await tool('cat input', { output: 'data' });
  await request('progress', { evidence: 'Found a source' });
  await stop();
  assert.equal((await request('blocked', report)).blockerCount, 1);
});

test('status text, repeated evidence and unrelated tools cannot sustain an idle loop', async t => {
  const { request, stop, tool } = await session(t);
  await request('start', 'Wait for a job');
  await stop(false);
  await assert.rejects(request('wait', { handle: '12', evidence: 'Live' }), /Poll the live handle/);
  const progress = { evidence: 'Started job 12' };
  await tool('cat result', { output: '12' });
  await request('progress', progress);
  await stop();
  await tool('cat result', { output: '12' });
  await assert.rejects(request('progress', progress), /new tool observation/);
  await stop();
  await tool('echo checking');
  await stop();
  await tool('ps -p 12', { output: 'PID CMD\n 12 worker', exit_code: 0 });
  await request('wait', { handle: '12', evidence: 'Job 12 is live' });
  assert.equal((await stop()).decision, 'block');
  for (const count of [1, 2, 3]) {
    await request('status');
    await tool('echo checking');
    assert.equal((await stop()).decision, count < 3 ? 'block' : undefined);
  }
  assert.equal((await request('status')).status, 'blocked');
});

test('invalid budgets allow a corrected start', async function rejectInvalidBudgets(t) {
  const { request } = await session(t);
  for (const value of ['invalid', 'Infinity', '0', '-1', '1.5', '9007199254740992']) {
    await assert.rejects(request('start', 'Check', ['--budget', value]), /--budget must be a positive safe integer/);
  }
  assert.equal(await request('status'), null);
  const goal = await request('start', 'Check', ['--budget', '3']);
  assert.equal(goal.status, 'active');
  assert.equal(goal.tokenBudget, 3);
});

test('user controls and budget stops survive the public request path', async t => {
  const { request, stop, hook, usage, control } = await session(t);
  await request('start', 'Check', ['--budget', '3']);
  assert.equal((await stop(false)).decision, undefined);
  assert.equal((await request('status')).status, 'budget_limited');
  await control('edit goal: Check again');
  await control('budget 30');
  await control('resume');
  await usage(null);
  assert.equal((await request('status')).status, 'usage_limited');
  await control('replace: Next');
  await usage(null);
  assert.equal((await request('status')).status, 'active');
  for (const event of ['Interrupt', 'UserPromptSubmit']) {
    await hook(event, { prompt: 'Please stop' });
    assert.equal((await stop()).decision, undefined);
    assert.equal((await request('status')).status, 'paused');
    await control('resume');
  }
  assert.equal((await control('pause')).status, 'paused');
  await assert.rejects(request('complete', [{ requirement: 'Task', evidence: 'Done', verified: true }]), /active goal/);
  assert.equal((await stop()).decision, undefined);
});

test('three text-only continuations block even without a tool call', async t => {
  const { request, stop } = await session(t);
  await request('start', 'Make progress');
  assert.equal((await stop(false)).decision, 'block');
  assert.equal((await stop()).decision, 'block');
  assert.equal((await stop()).decision, 'block');
  assert.equal((await stop()).decision, undefined);
  const goal = await request('status');
  assert.equal(goal.status, 'blocked');
  assert.match(goal.reason, /without new progress/);
});

test('a failed request blocks and a user resume resets the guard', async t => {
  const { hook, request, stop, control } = await session(t);
  await request('start', 'Verify the result');
  await hook('PostModelRequest', { request_id: 'failed', attempt_number: 1,
    status: 'failed', token_usage: { input_tokens: 4, output_tokens: 2 } });
  assert.equal((await hook('Stop')).decision, undefined);
  const goal = await request('status');
  assert.equal(goal.status, 'blocked');
  assert.equal(goal.tokensUsed, 6);
  await control('resume');
  assert.equal((await stop(false)).decision, 'block');
});

test('Desktop links start the exact objective before the first tool and use the installed skill', async t => {
  const { hook, request, stop, control } = await session(t);
  const objective = 'Update the README\nCheck the installation.';
  const skill = join(root, 'skills/deadass/SKILL.md');
  for (const prefix of [
    '[$deadass:deadass](/example/.codex/plugins/cache/deadass-local/deadass/0.1.0/skills/deadass/SKILL.md)',
    '[$deadass:deadass](' + skill + ')',
    '$deadass'
  ]) {
    const result = await hook('UserPromptSubmit', { prompt: prefix + ' ' + objective });
    const text = result.hookSpecificOutput.additionalContext;
    assert.ok(text.includes(skill));
    assert.match(text, /"status":"active"/);
    const goal = await request('status');
    assert.equal(goal.status, 'active');
    assert.equal(goal.objective, objective);
    assert.equal((await stop(false)).decision, 'block');
    await request('complete', [{ requirement: objective, evidence: 'Checked the README', verified: true }]);
  }
});

test('refuse work when a goal cannot start and preserve unfinished work', async t => {
  const { hook, request } = await session(t);
  const submit = prompt => hook('UserPromptSubmit', { prompt });
  assert.deepEqual(await submit('Discuss `$deadass` here'), {});
  assert.deepEqual(await submit('[$other:deadass](/other) task'), {});
  assert.equal((await submit('$deadass ' + 'x'.repeat(4001))).decision, 'block');
  assert.equal(await request('status'), null);
  await submit('$deadass --budget 80 complete my plan');
  assert.equal((await request('status')).tokenBudget, 80);
  const conflict = await submit('$deadass Replace my work');
  assert.equal(conflict.decision, 'block');
  assert.match(conflict.reason, /unfinished/i);
  assert.equal((await request('status')).objective, 'complete my plan');
  await submit('$deadass resume');
  assert.equal((await request('status')).status, 'active');
});

test('hook failure must block an explicit invocation', async () => {
  const input = JSON.stringify({ hook_event_name: 'UserPromptSubmit', prompt: '$deadass Task', session_id: 'test' });
  const { stdout } = await run('/bin/sh', ['-c', 'printf %s "$1" | node "$2"', 'hook', input,
    join(root, 'hooks/handle.mjs')], { env: { ...process.env, PLUGIN_DATA: '' } });
  assert.equal(JSON.parse(stdout).decision, 'block');
});

test('npx and the bundled CLI share a goal through the trusted hooks', async function npmRequests(t) {
  const { cwd, env, hook, request, tool, stop } = await session(t);
  env.npm_config_offline = 'true';
  env.npm_config_cache = join(cwd, 'cache');
  await writeFile(join(cwd, 'package.json'), '{"private":true}');
  await run('npm', ['install', '--install-links', '--no-audit', '--no-fund', root], { cwd, env });
  const context = await run('npx', ['deadass', 'request', 'context'], { cwd, env });
  const bootstrap = await tool('npx deadass request context', context.stdout);
  assert.match(bootstrap.hookSpecificOutput.additionalContext, /npx deadass request status/);
  const start = await hook('UserPromptSubmit', { prompt: '$deadass Verify the package' });
  const command = 'npx deadass request status --session public-test';
  assert.match(start.hookSpecificOutput.additionalContext, /npx deadass request status --session "public-test"/);
  async function gate(command) {
    return hook('PreToolUse', { tool_name: 'Bash', tool_input: { command } });
  }
  for (const invalid of [command + ' && pwd', command + '-other', command.replace('deadass', 'other'),
    command.replace('status', 'clear'), command.replace('npx', 'npx --yes')]) {
    assert.equal((await gate(invalid)).hookSpecificOutput.permissionDecision, 'deny');
  }
  assert.deepEqual(await gate(command), {});
  const { stdout } = await run('npx', command.split(' ').slice(1), { cwd, env });
  const result = await tool(command, stdout);
  assert.match(result.hookSpecificOutput.additionalContext, /"objective":"Verify the package"/);
  assert.deepEqual(await gate('cat input'), {});
  assert.match((await stop(false)).reason, /npx deadass request status/);
  assert.equal((await request('status')).objective, 'Verify the package');
});

test('an offline npx failure permits bundled confirmation only after a real request', async function offline(t) {
  const { cwd, env, hook, request, tool, cli } = await session(t);
  env.npm_config_offline = 'true';
  env.npm_config_cache = join(cwd, 'empty-cache');
  await writeFile(join(cwd, 'package.json'), '{"private":true}');
  await hook('UserPromptSubmit', { prompt: '$deadass Check offline' });
  const command = 'npx deadass request status --session public-test';
  await assert.rejects(run('npx', command.split(' ').slice(1), { cwd, env }), /ENOTCACHED/);
  const failure = await tool(command, { exit_code: 1 });
  assert.ok(failure.hookSpecificOutput.additionalContext.includes('node "' + cli + '"'));
  const gate = await hook('PreToolUse', { tool_name: 'Bash', tool_input: { command: 'cat input' } });
  assert.equal(gate.hookSpecificOutput.permissionDecision, 'deny');
  assert.equal((await request('status')).objective, 'Check offline');
});

test('sidebar bootstrap needs a trusted hook and does not create a goal by itself', async t => {
  const { tool, request } = await session(t);
  const cli = join(root, 'bin/deadass.mjs');
  const { stdout } = await run(process.execPath, [cli, 'request', 'context']);
  assert.match(stdout, /Without it, stop/);
  assert.doesNotMatch(stdout, /sessionId/);
  assert.deepEqual(await tool("node '/other/bin/deadass.mjs' request context"), {});
  const result = await tool("node '" + cli + "' request context");
  assert.match(result.hookSpecificOutput.additionalContext, /"sessionId":"public-test"/);
  assert.equal(await request('status'), null);
  assert.equal((await request('start', 'Check the file')).status, 'active');
});

test('only a submitted control may alter the objective and invalidate pending evidence', async t => {
  const { request, hook, control, cli, cwd, env, tool } = await session(t);
  const a = await request('start', 'Verify A');
  for (const command of ['resume', 'pause', 'clear', 'edit'])
    await assert.rejects(request(command), /Only the user/);
  await assert.rejects(request('start', 'B', ['--replace']), /Only the user/);
  const audit = [{ requirement: 'A', evidence: 'A verified', verified: true }];
  await writeFile(join(cwd, 'audit'), JSON.stringify(audit));
  const args = [cli, 'request', 'complete', '--session', 'public-test', '--revision', a.revision, '--file', 'audit'];
  await run(process.execPath, args, { cwd, env });
  await hook('UserPromptSubmit', { prompt: '$deadass edit goal: Verify B' });
  const result = await tool('node ' + args.map(arg => "'" + arg + "'").join(' '));
  assert.match(result.hookSpecificOutput.additionalContext, /Stale goal revision/);
  const gate = await hook('PreToolUse', { tool_name: 'Bash', tool_input: { command: 'cat input' } });
  assert.equal(gate.hookSpecificOutput.permissionDecision, 'deny');
  const b = await request('status');
  assert.equal(b.objective, 'Verify B');
  assert.notEqual(b.revision, a.revision);
  assert.equal(b.audit, null);
  assert.deepEqual(await hook('PreToolUse', { tool_name: 'Bash', tool_input: { command: 'cat input' } }), {});
  await control('clear');
});

test('retry, nested usage, configured limit, steering and final in-flight charges', async t => {
  const { request, hook, env, usage } = await session(t);
  env.DEADASS_MAX_TOKENS = '18';
  await assert.rejects(request('start', 'Work', ['--budget', '20']), /maximum/);
  assert.equal((await request('start', 'Work')).tokenBudget, 18);
  const fields = { request_id: 'r', attempt_number: 1, token_usage: { input_tokens: 4, cached_input_tokens: 1, output_tokens: 1 } };
  await hook('PostModelRequest', { ...fields, status: 'failed' });
  await hook('PostModelRequest', { ...fields, attempt_number: 2, status: 'completed' });
  await hook('SubagentStart', { agent_id: 'child' });
  await hook('SubagentStart', { session_id: 'child', agent_id: 'grandchild' });
  await hook('PostModelRequest', { ...fields, session_id: 'grandchild', status: 'completed' });
  await hook('PostModelRequest', { ...fields, agent_id: 'grandchild', status: 'completed' });
  await hook('SubagentStop', { agent_id: 'grandchild', session_id: 'child' });
  const active = await request('status');
  assert.equal(active.tokensUsed, 12);
  assert.equal(active.childTokens, 4);
  assert.equal(active.status, 'active');
  await hook('PreModelRequest', { ...fields, request_id: 'late' });
  await usage({ input_tokens: 5, output_tokens: 1 });
  const denied = await hook('PreToolUse', { tool_name: 'Bash', tool_input: { command: 'make' } });
  assert.match(denied.hookSpecificOutput.permissionDecisionReason, /budget reached/);
  await request('complete', [{ requirement: 'Work', evidence: 'Verified', verified: true }]);
  await hook('PostModelRequest', { ...fields, request_id: 'late', status: 'completed' });
  assert.equal((await request('status')).tokensUsed, 22);
  assert.equal((await request('history')).history.at(-1).status, 'complete');
});

test('unrelated tools cannot prove waits and three failed executions block', async t => {
  const { request, stop, tool } = await session(t);
  await request('start', 'Check job');
  await tool('echo hello', { output: 'hello' });
  await assert.rejects(request('wait', { handle: 'nonexistent', evidence: 'waiting' }), /Poll the live handle/);
  await tool('ps -p 43', { exit_code: 1, output: '' });
  await assert.rejects(request('wait', { handle: '43', evidence: 'waiting' }), /Poll the live handle/);
  for (const count of [1, 2, 3]) {
    await tool('make', { exit_code: 1 });
    assert.equal((await stop(count !== 1)).decision, count < 3 ? 'block' : undefined);
  }
  assert.match((await request('status')).reason, /Execution failed/);
});

test('text attachments survive session restoration and disappear on edit', async t => {
  const { cwd, request, hook, control } = await session(t);
  await writeFile(join(cwd, 'note'), 'Keep the original');
  await request('start', 'Use note', ['--attach', 'note']);
  await writeFile(join(cwd, 'note'), 'Changed');
  await hook('SessionEnd');
  await hook('SessionStart');
  assert.deepEqual((await request('attachments')).attachments, [{ name: 'note', text: 'Keep the original' }]);
  assert.deepEqual((await control('edit goal: New task')).attachments, []);
});

test('late usage cannot charge a replacement and quota errors stop work', async t => {
  const { request, control, hook } = await session(t);
  await request('start', 'Old');
  const fields = { request_id: 'old', attempt_number: 1 };
  await hook('PreModelRequest', fields);
  await control('replace: New');
  await hook('PostModelRequest', { ...fields, status: 'completed', token_usage: { input_tokens: 7, output_tokens: 3 } });
  assert.equal((await request('status')).tokensUsed, 0);
  await hook('PostModelRequest', { request_id: 'quota', attempt_number: 1, status: 'failed',
    error: 'Usage limit reached', token_usage: null });
  assert.equal((await request('status')).status, 'usage_limited');
});

test('elapsed time stops while paused', async t => {
  const { request, control } = await session(t);
  await request('start', 'Time this task');
  await new Promise(resolve => setTimeout(resolve, 1100));
  const paused = await control('pause');
  assert.ok(paused.activeSeconds >= 1);
  await new Promise(resolve => setTimeout(resolve, 1100));
  assert.equal((await request('status')).activeSeconds, paused.activeSeconds);
});
