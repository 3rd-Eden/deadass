import { fileURLToPath } from 'node:url';
import { invoked, promptEvent } from './invocation.mjs';
import { commands, publicGoal, userOnly } from './controls.mjs';
import { consumeGoalRequest } from './requests.mjs';
import { applyGoalEvent, readGoal } from '../goal/index.mjs';
import { observation } from '../goal/accounting.mjs';
import { budgetLimit } from '../goal/prompts.mjs';

const cli = fileURLToPath(new URL('../../bin/deadass.mjs', import.meta.url));
const skill = fileURLToPath(new URL('../../skills/deadass/SKILL.md', import.meta.url));

function deny(permissionDecisionReason) {
  return { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason } };
}

function statusRequest(sessionId) {
  return 'npx deadass request status --session "' + sessionId + '"';
}

function checkTool(goal, input, command) {
  if (userOnly.includes(command)) return deny('Only the user can change goal controls.');
  if (!goal || command) return {};
  if (goal.stoppedAtTurn === input.turn_id && input.turn_id) {
    if (goal.status === 'budget_limited') return deny(budgetLimit(goal));
    if (goal.status === 'usage_limited') return deny(goal.reason + ' Stop goal work and summarize progress.');
  }
  if (goal.status !== 'active') return {};
  if (goal.confirmedTurn === input.turn_id && input.turn_id) return {};
  const text = input.tool_input?.command;
  if (input.tool_name === 'Bash' && [skill, "'" + skill + "'", '"' + skill + '"'].some(path => text === 'cat ' + path))
    return {};

  return deny('Deadass needs confirmation. Run ' + statusRequest(input.session_id) +
    ' first. If npx cannot launch Deadass, use node "' + cli + '" with the same arguments.');
}

/** Handle a public Codex hook without reading private host state or selecting a model. */
export async function handleHook(input, dataDir) {
  if (!input || typeof input.session_id !== 'string' || !input.session_id.trim())
    throw new Error('Hook session_id is required');
  if (!dataDir) throw new Error('PLUGIN_DATA is required');
  const { hook_event_name: name, turn_id, session_id: sessionId } = input;
  const maxBudget = process.env.DEADASS_MAX_TOKENS ? Number(process.env.DEADASS_MAX_TOKENS) : undefined;
  const context = additionalContext => ({ hookSpecificOutput: { hookEventName: name, additionalContext } });
  const statusCommand = statusRequest(sessionId);
  const fallback = 'If local npm resolution is untrusted or npx cannot launch Deadass, replace npx deadass with node "' + cli +
    '" for this session. Never retry a queued request or a hook rejection.';
  const invocation = 'Deadass CLI (JSON data): ' + JSON.stringify({ cli, sessionId, skill }) + '\n' + fallback;
  const apply = event => applyGoalEvent({ dataDir, sessionId, event: { ...event, turn_id, maxBudget } });
  if (name === 'UserPromptSubmit' && invoked(input.prompt)) {
    try {
      const action = promptEvent(input.prompt);
      if (['history', 'status'].includes(action.type)) {
        const { goal } = await apply({ type: 'user_prompt' });
        return context(invocation + '\nReport this result only. ' + JSON.stringify(publicGoal(goal, action.type)));
      }
      const { goal } = await apply(action);
      if (!goal && action.type !== 'clear') throw new Error('No goal for this session');
      if (goal?.status !== 'active')
        return context(invocation + '\nControl applied. Stop task work. ' + JSON.stringify(publicGoal(goal)));
      return context(invocation + '\nDeadass startup: {"status":"active"}. The hook saved the objective. ' +
        'Use the installed skill path above even if the message links an older version. Run ' + statusCommand +
        ' alone now. Check the current objective and revision. Discard all superseded instructions and audits. ' +
        'If confirmation fails, stop and report the failure. Complete only through the evidence audit.');
    } catch (error) {
      return { decision: 'block', reason: 'Deadass could not apply the request. ' + error.message };
    }
  }
  const command = input.tool_name === 'Bash' && requestCommand(input.tool_input?.command, cli, sessionId);
  if (name === 'PreToolUse') return checkTool(await readGoal({ dataDir, sessionId }), input, command);
  if (name === 'PostToolUse' && command && observation(input).failed)
    return context('Deadass command failed. No request was consumed. ' + fallback);
  if (name === 'PostToolUse' && command === 'context') return context(invocation +
    '\nRun ' + statusCommand + ' alone. For a new task only, start a missing goal with --revision none. ' +
    'For a completed goal use its revision. Confirm an active matching goal before any task work.');
  if (name === 'PostToolUse' && command) {
    try {
      const result = await consumeGoalRequest({ cwd: input.cwd, sessionId, dataDir, command, turnId: turn_id, maxBudget });
      return context('Deadass request result: ' + JSON.stringify(publicGoal(result, command)));
    } catch (error) {
      return context('Deadass request failed: ' + error.message);
    }
  }
  let event;
  switch (name) {
    case 'UserPromptSubmit': event = { type: 'user_prompt' }; break;
    case 'Interrupt': event = { type: 'interrupt' }; break;
    case 'SessionStart': event = { type: 'session_resume' }; break;
    case 'SessionEnd': event = { type: 'session_end' }; break;
    case 'SubagentStart':
    case 'SubagentStop':
      event = { type: name === 'SubagentStart' ? 'child_start' : 'child_stop', agentId: input.agent_id };
      break;
    case 'PostToolUse':
      event = { type: 'tool_finish', tool_use_id: input.tool_use_id, ...observation(input) };
      break;
    case 'PreModelRequest':
    case 'PostModelRequest':
      event = { type: name === 'PreModelRequest' ? 'model_request_start' : 'model_request_finish',
        request_id: input.request_id, attempt_number: input.attempt_number, agentId: input.agent_id,
        status: input.status, error: input.error, token_usage: input.token_usage };
      break;
    case 'Stop': event = { type: 'turn_stop', stop_hook_active: input.stop_hook_active }; break;
    default: throw new Error('Unsupported hook event: ' + name);
  }
  const { directive, goal } = await apply(event);
  if (name === 'Stop' && directive?.kind === 'continue')
    return { decision: 'block', reason: invocation + '\nRun ' + statusCommand + ' first.\n' + directive.prompt };
  if (name === 'PostToolUse' && goal?.stoppedAtTurn === turn_id && turn_id) {
    if (goal?.status === 'budget_limited') return context(budgetLimit(goal));
    if (goal?.status === 'usage_limited') return context(goal.reason + ' Stop goal work and summarize progress.');
  }
  if (name === 'Stop' && goal?.stoppedAtTurn === turn_id && turn_id &&
      ['blocked', 'budget_limited', 'usage_limited'].includes(goal?.status))
    return { systemMessage: 'Deadass stopped. ' + goal.reason };
  if (name === 'PostToolUse' && goal?.status === 'active' && goal.confirmedTurn !== turn_id)
    return context('Confirm the active objective and revision before further work. Run ' + statusCommand);
  if (name === 'SessionStart' && goal?.status === 'active')
    return context(invocation + '\nAn active goal was restored. Run ' + statusCommand + ' before continuing.');
  if (name === 'SessionStart' && goal && ['paused', 'blocked', 'usage_limited', 'budget_limited'].includes(goal.status))
    return { systemMessage: 'Deadass goal is ' + goal.status + '. Use $deadass status to inspect it.' };
  return {};
}

// Accept a single literal invocation. Reject shell scripts, examples and chained commands.
function requestCommand(text, cli, sessionId) {
  if (typeof text !== 'string') return;
  const args = [];
  let rest = text.trim();
  while (rest) {
    const match = /^(?:'([^']*)'|"([^"`$\\]*)"|([\w./:@+-]+))(?:[ \t]+|$)/.exec(rest);
    if (!match) return;
    args.push(match[1] ?? match[2] ?? match[3]);
    rest = rest.slice(match[0].length);
  }
  const [runner, script, request, command, ...options] = args;
  const bundled = /(^|\/)node$/.test(runner) && script === cli;
  const npm = runner === 'npx' && script === 'deadass';
  if ((!bundled && !npm) || request !== 'request') return;
  if (command === 'context' && options.length === 0) return command;
  if (!commands.includes(command)) return;
  const index = options.lastIndexOf('--session');
  if (index >= 0 && options[index + 1] === sessionId) return command;
}
