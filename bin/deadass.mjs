#!/usr/bin/env node
import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, join } from 'node:path';
import { commands, publicGoal, userOnly } from '../src/plugin/controls.mjs';
import { queueGoalRequest } from '../src/plugin/requests.mjs';
import { applyGoalEvent, readGoal } from '../src/goal/index.mjs';

const usage = 'deadass request context | deadass [request] ' + commands.join('|') + ' [--session ID] [--data-dir PATH] [--file PATH|-] [--budget N] [--replace] [--revision VERSION] [--attach TEXT_FILE]';
try {
  const argv = process.argv.slice(2);
  const deferred = argv[0] === 'request';
  if (deferred) argv.shift();
  const [command, ...args] = argv;
  if (!command || command === '--help') {
    console.log(usage);
    process.exit(0);
  }
  if (deferred && command === 'context' && args.length === 0) {
    console.log('Wait for Deadass CLI context from PostToolUse. Without it, stop and report missing hooks.');
    process.exit(0);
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
  const sessionId = options.session ?? process.env.CODEX_THREAD_ID;
  if (!sessionId) throw new Error('Session ID is missing. Supply --session ID.');
  const dataDir = options['data-dir'] ?? process.env.PLUGIN_DATA ??
    join(homedir(), '.local', 'share', 'deadass');
  const reading = ['status', 'history', 'attachments'].includes(command);
  if ((deferred || process.env.CODEX_THREAD_ID === sessionId) && (userOnly.includes(command) || options.replace))
    throw new Error('Only the user can change goal controls. Use an explicit $deadass prompt.');
  if (deferred && !reading && !options.revision)
    throw new Error('Supply --revision from status. Use none for the first start.');
  let content;
  if (options.file === '-') {
    content = '';
    for await (const chunk of process.stdin) content += chunk;
  } else if (options.file) content = await readFile(options.file, 'utf8');
  if (!commands.includes(command)) throw new Error('Unknown command. ' + usage);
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
  if (command === 'start' || command === 'edit') {
    if (content !== undefined) event.objective = content;
    if (options.budget !== undefined) {
      const tokenBudget = Number(options.budget);
      if (!Number.isSafeInteger(tokenBudget) || tokenBudget <= 0)
        throw new RangeError('--budget must be a positive safe integer');
      event.tokenBudget = tokenBudget;
    }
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
    console.log(JSON.stringify(publicGoal(goal, reading ? command : 'status'), null, 2));
  }
} catch (error) {
  console.error('deadass: ' + error.message);
  process.exitCode = 1;
}
