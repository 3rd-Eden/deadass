import { commands, userOnly } from './controls.mjs';
import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { open, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { applyGoalEvent } from '../goal/index.mjs';

function requestPath(cwd, sessionId) {
  const key = createHash('sha256').update(sessionId).digest('hex');
  return join(cwd, '.deadass-request-' + key + '.json');
}

/** Write a private, one-use request for the local PostToolUse hook. */
export async function queueGoalRequest({ cwd, sessionId, event }) {
  const payload = JSON.stringify({ sessionId, event });
  if (Buffer.byteLength(payload) > 1048576) throw new Error('Request exceeds 1 MiB');
  const file = await open(requestPath(cwd, sessionId), 'wx', 0o600);
  try { await file.writeFile(payload); }
  finally { await file.close(); }
}

/** Consume a session request from the current workspace through the host hook. */
export async function consumeGoalRequest({ cwd, sessionId, dataDir, command, turnId, maxBudget }) {
  const path = requestPath(cwd, sessionId);
  const file = await open(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
  let request;
  try {
    const stat = await file.stat();
    if (!stat.isFile() || stat.size > 1048576) throw new Error('Invalid request file');
    request = JSON.parse(await file.readFile('utf8'));
  } finally { await file.close(); }
  await unlink(path);
  if (request.sessionId !== sessionId) throw new Error('Request session does not match');
  const event = request.event;
  if (!event || event.type !== command || !commands.includes(command))
    throw new Error('Invalid control request');
  if (userOnly.includes(command) || event.replace) throw new Error('Only the user can change goal controls');
  // Never pass caller-supplied host fields through to the state machine.
  const { objective, tokenBudget, attachments, audit, report, expectedRevision } = event;
  const type = ['history', 'attachments'].includes(command) ? 'status' : command;
  const result = await applyGoalEvent({ dataDir, sessionId, event: {
    type, objective, tokenBudget, attachments, audit, report, expectedRevision,
    fromModel: true, turn_id: command === 'status' || type !== 'status' ? turnId : undefined, maxBudget
  } });
  if (!result.goal && type !== 'status') throw new Error('No goal for this session');

  return result.goal;
}
