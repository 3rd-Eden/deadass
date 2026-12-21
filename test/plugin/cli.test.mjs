import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, rm, writeFile, readFile, lstat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const run = promisify(execFile);
const cli = resolve(process.env.DEADASS_PLUGIN_ROOT ?? '.', 'bin/deadass.mjs');

async function shell(t) {
  const cwd = await mkdtemp(join(tmpdir(), 'deadass operator '));
  t.after(() => rm(cwd, { force: true, recursive: true }));
  const env = { ...process.env, HOME: cwd, CODEX_HOME: join(cwd, 'profile') };
  for (const key of ['CODEX_THREAD_ID', 'PLUGIN_DATA', 'DEADASS_MAX_TOKENS']) delete env[key];
  await writeFile(join(cwd, 'goal'), 'Private objective');
  async function invoke(...args) {
    return run(process.execPath, [cli, ...args], { cwd, env });
  }
  async function operator(command, ...args) {
    const { stdout } = await invoke(command, '--session', 'demo', ...args);

    return JSON.parse(stdout);
  }

  return { invoke, operator, cwd, env };
}

test('resume validates the new ceiling before changing a paused goal', async function limits(t) {
  const { operator, env } = await shell(t);
  await operator('start', '--file', 'goal');
  const paused = await operator('pause');
  env.DEADASS_MAX_TOKENS = '200';
  for (const value of ['invalid', '0', '-1', 'Infinity', '1.5', '201']) {
    await assert.rejects(operator('resume', '--budget', value), /positive safe integer|configured maximum/);
  }
  assert.deepEqual(await operator('status'), paused);
  const resumed = await operator('resume', '--budget', '100');
  assert.equal(resumed.status, 'active');
  assert.equal(resumed.tokenBudget, 100);
  await operator('pause');
  assert.equal((await operator('resume')).tokenBudget, 100);
  await assert.rejects(operator('pause', '--budget', '50'), /--budget/);
  assert.equal((await operator('status')).status, 'active');
});

test('sessions locates plugin and operator goals without disclosing contents or changing state', async function locate(t) {
  const { invoke, operator, env } = await shell(t);
  const data = join(env.CODEX_HOME, 'plugins/data/deadass-deadass-local');
  const db = join(data, 'goals.sqlite');
  assert.deepEqual(JSON.parse((await invoke('sessions')).stdout), []);
  await assert.rejects(lstat(env.CODEX_HOME), { code: 'ENOENT' });
  await operator('start', '--file', 'goal', '--data-dir', data);
  await operator('start', '--file', 'goal');
  const before = await readFile(db);
  const { stdout } = await invoke('sessions');
  assert.doesNotMatch(stdout, /Private objective|audit|attachments|revision/);
  const sessions = JSON.parse(stdout);
  assert.equal(sessions.length, 2);
  assert.deepEqual(await readFile(db), before);
  const selected = sessions.find(row => row.dataDir === data);
  assert.equal(selected.status, 'active');
  assert.equal(selected.sessionId, 'demo');
  assert.ok(Date.parse(selected.updatedAt));
  assert.equal((await operator('status', '--data-dir', selected.dataDir)).objective, 'Private objective');
  assert.equal(JSON.parse((await invoke('sessions', '--data-dir', data)).stdout).length, 1);
  const missing = await invoke('status', '--session', 'unknown');
  assert.equal(JSON.parse(missing.stdout), null);
  assert.match(missing.stderr, /sessions/);
  assert.equal((await operator('status', '--data-dir', data)).status, 'active');
});

test('matching host session protects controls and explains standalone recovery', async function controls(t) {
  const { env, operator, invoke } = await shell(t);
  env.CODEX_THREAD_ID = 'demo';
  await invoke('start', '--file', 'goal');
  await assert.rejects(invoke('pause'), /CODEX_THREAD_ID.*\$deadass pause.*standalone/i);
  await assert.rejects(operator('pause'), /CODEX_THREAD_ID/);
  assert.equal((await operator('status')).status, 'active');
  delete env.CODEX_THREAD_ID;
  assert.equal((await operator('pause')).status, 'paused');
  assert.equal((await operator('resume')).objective, 'Private objective');
});

test('help and audit errors explain recovery without a session or state mutation', async function help(t) {
  const { invoke, operator, cwd } = await shell(t);
  assert.match((await invoke('start', '--help')).stdout, /--file.*--budget/);
  assert.match((await invoke('request', 'complete', '--help')).stdout, /--revision/);
  assert.match((await invoke('complete', '--help')).stdout, /requirement.*evidence.*verified/);
  await operator('start', '--file', 'goal');
  await writeFile(join(cwd, 'empty'), '[]');
  await assert.rejects(operator('complete', '--file', 'empty'), {
    code: 1, stdout: '', stderr: /nonempty evidence.*complete --help/
  });
  assert.equal((await operator('status')).status, 'active');
});
