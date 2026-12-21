#!/usr/bin/env node
import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, join } from 'node:path';
import { commands, publicGoal, userOnly } from '../src/plugin/controls.mjs';
import { queueGoalRequest } from '../src/plugin/requests.mjs';
import { applyGoalEvent, readGoal } from '../src/goal/index.mjs';
import { help } from '../src/plugin/help.mjs';
import { sessions } from '../src/plugin/sessions.mjs';

const defaultDir = join(homedir(), '.local', 'share', 'deadass');

async function main() {
  const argv = process.argv.slice(2);
  const deferred = argv[0] === 'request';
  if (deferred) argv.shift();
  const [command, ...args] = argv;
  if (!command || command === '--help' || (args.length === 1 && args[0] === '--help')) {
    console.log(help(command, deferred));

    return;
  }
  if (deferred && command === 'context' && args.length === 0) {
    console.log('Wait for Deadass CLI context from PostToolUse. Without it, stop and report missing hooks.');

    return;
  }
  const options = {};
  const files = [];
  for (let i = 0; i < args.length; i++) {
    const key = args[i];
    if (key === '--replace') options.replace = true;
    else if (key === '--attach' && args[i + 1]) files.push(args[++i]);
    else if (['--revision', '--session', '--data-dir', '--file', '--budget'].includes(key) && args[i + 1] !== undefined)
      options[key.slice(2)] = args[++i];
    else throw new Error('Unknown or incomplete option: ' + key);
  }
  if (options.budget !== undefined && !['start', 'edit', 'resume'].includes(command))
    throw new Error('--budget is available only on start, edit and resume');
  if (command === 'sessions' && !deferred) {
    if (files.length || Object.keys(options).some(key => key !== 'data-dir'))
      throw new Error('Use npx deadass sessions [--data-dir PATH]');
    console.log(JSON.stringify(await sessions(options['data-dir'], defaultDir), null, 2));

    return;
  }
  if (!commands.includes(command)) throw new Error('Unknown command. Run npx deadass --help');
  const sessionId = options.session ?? process.env.CODEX_THREAD_ID;
  if (!sessionId) throw new Error('Session ID is missing. Supply --session ID. Run npx deadass sessions to find it.');
  const dataDir = options['data-dir'] ?? process.env.PLUGIN_DATA ?? defaultDir;
  const reading = ['status', 'history', 'attachments'].includes(command);
  if (userOnly.includes(command) || options.replace) {
    if (deferred) throw new Error('Only the user can change goal controls. Use an explicit $deadass prompt.');
    if (process.env.CODEX_THREAD_ID === sessionId) {
      let control = command;
      if (options.replace) control = 'replace: OBJECTIVE';
      else if (command === 'edit') control = options.file ? 'edit: OBJECTIVE' : 'budget N';
      throw new Error('This session matches CODEX_THREAD_ID. In Codex, send $deadass ' + control +
        '. For a standalone demo, use a separate shell without CODEX_THREAD_ID and supply --session and --data-dir.');
    }
  }
  if (deferred && !reading && !options.revision)
    throw new Error('Supply --revision from status. Use none for the first start.');
  let content;
  if (options.file === '-') {
    content = '';
    for await (const chunk of process.stdin) content += chunk;
  } else if (options.file) content = await readFile(options.file, 'utf8');
  const event = { type: command, expectedRevision: options.revision };
  if (files.length) {
    if (!['start', 'edit'].includes(command) || content === undefined) throw new Error('Attach files with an objective');
    event.attachments = [];
    let size = 0;
    for (const file of files) {
      const bytes = await readFile(file);
      size += bytes.length;
      if (size > 65536 || bytes.includes(0)) throw new Error('Supply at most 64 KiB of text attachments');
      event.attachments.push({ name: basename(file), text: new TextDecoder('utf-8', { fatal: true }).decode(bytes) });
    }
  }
  if (options.budget !== undefined) {
    const tokenBudget = Number(options.budget);
    if (!Number.isSafeInteger(tokenBudget) || tokenBudget <= 0)
      throw new RangeError('--budget must be a positive safe integer');
    event.tokenBudget = tokenBudget;
  }
  if (command === 'start' || command === 'edit') {
    if (content !== undefined) event.objective = content;
    if (command === 'start') event.replace = options.replace === true;
  } else if (['complete', 'blocked', 'progress', 'wait'].includes(command)) {
    if (content === undefined) throw new Error('Supply --file PATH or --file -');
    event[command === 'complete' ? 'audit' : 'report'] = JSON.parse(content);
  }
  if (deferred) {
    await queueGoalRequest({ cwd: process.cwd(), sessionId, event });
    console.log('Deadass request queued for the local hook.');
  } else {
    if (process.env.DEADASS_MAX_TOKENS) event.maxBudget = Number(process.env.DEADASS_MAX_TOKENS);
    const goal = reading ? await readGoal({ dataDir, sessionId }) :
      (await applyGoalEvent({ dataDir, sessionId, event })).goal;
    if (!goal && !reading && command !== 'clear') throw new Error('No goal for session ' + sessionId);
    if (!goal && reading) console.error('No goal in this data directory. Run npx deadass sessions to check the session and directory.');
    console.log(JSON.stringify(publicGoal(goal, reading ? command : 'status'), null, 2));
  }
}

try {
  await main();
} catch (error) {
  console.error('deadass: ' + error.message);
  process.exitCode = 1;
}
