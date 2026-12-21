import { transaction } from './store.mjs';
import { account, recordTool } from './accounting.mjs';
import { randomUUID } from 'node:crypto';
import { continuation, objectiveUpdated, budgetLimit } from './prompts.mjs';

const types = new Set(['start', 'edit', 'pause', 'resume', 'clear', 'complete', 'blocked', 'progress', 'wait',
  'turn_start', 'tool_finish', 'model_request_finish', 'turn_stop', 'interrupt',
  'session_resume', 'session_end', 'user_prompt', 'status', 'model_request_start', 'child_start', 'child_stop']);

function requireText(value, name) {
  if (typeof value !== 'string' || !value.trim()) throw new TypeError(name + ' must be nonempty text');
  return value;
}

function objective(value) {
  requireText(value, 'objective');
  if ([...value].length > 4000) throw new RangeError('objective exceeds 4000 characters');
  return value;
}

function budget(value) {
  if (value !== null && (!Number.isSafeInteger(value) || value <= 0))
    throw new RangeError('tokenBudget must be a positive safe integer or null');
  return value;
}

function stop(goal, status, reason) {
  goal.status = status;
  goal.reason = reason;
  return { kind: 'stop', reason };
}

function checkBudget(goal) {
  if (goal.status === 'active' && goal.tokenBudget !== null && goal.tokensUsed >= goal.tokenBudget)
    return stop(goal, 'budget_limited', budgetLimit(goal));
  return null;
}

function auditComplete(audit) {
  if (!Array.isArray(audit) || !audit.length)
    throw new Error('A nonempty evidence audit is required. Include requirement, evidence and verified for each entry. ' +
      'See npx deadass complete --help.');
  for (const item of audit) {
    requireText(item?.requirement, 'audit requirement');
    requireText(item?.evidence, 'audit evidence');
    if (item.verified !== true) throw new Error('Every audit requirement must be verified');
  }
}

function apply(goal, sessionId, event) {
  if (!event || !types.has(event.type)) throw new TypeError('Unknown goal event type');
  let directive = null;
  let changed = true;
  if (event.type === 'start') {
    const text = objective(event.objective);
    const limit = budget(event.tokenBudget ?? event.maxBudget ?? null);
    if (goal && goal.status !== 'complete' && event.replace !== true)
      throw new Error('Replacing an unfinished goal requires replace: true');
    const now = new Date().toISOString();
    goal = {
      version: 2, sessionId, goalId: randomUUID(), revision: randomUUID(), objective: text, status: 'active',
      tokenBudget: limit, tokensUsed: 0, createdAt: now, updatedAt: now, reason: null,
      attachments: event.attachments ?? [], audit: null, usageAttempts: [], stoppedTurns: [], currentTurn: null,
      blocker: null, blockerCount: 0, blockerTurn: null, emptyTurns: 0,
      activityVersion: 0, toolEvents: [], toolActivity: []
    };
  } else if (!goal) {
    return { goal: null, directive: null };
  } else {
    switch (event.type) {
      case 'status':
        if (event.turn_id) goal.confirmedTurn = event.turn_id;
        changed = false;
        break;
      case 'child_start':
      case 'child_stop':
        break;
      case 'edit':
        if (event.objective === undefined && event.tokenBudget === undefined) throw new Error('No edit supplied');
        if (event.objective !== undefined) {
          goal.objective = objective(event.objective);
          goal.attachments = event.attachments ?? [];
          goal.audit = null;
          goal.blocker = null;
          goal.blockerCount = 0;
          goal.blockerTurn = null;
          goal.emptyTurns = 0;
          goal.report = null;
          goal.progressHistory = [];
          if (goal.status === 'complete' || goal.status === 'blocked') goal.status = 'paused';
        }
        if (event.tokenBudget !== undefined) {
          goal.tokenBudget = budget(event.tokenBudget);
          if (goal.status === 'budget_limited') goal.status = 'paused';
        }
        if (goal.status === 'active' || goal.status === 'paused') goal.reason = null;
        directive = checkBudget(goal);
        if (!directive && event.objective !== undefined)
          goal.objectiveUpdate = objectiveUpdated(goal);
        break;
      case 'pause':
      case 'interrupt':
      case 'user_prompt':
        if (goal.status === 'active') {
          directive = stop(goal, 'paused', event.type === 'interrupt' ? 'Interrupted' :
            event.type === 'user_prompt' ? 'New user input' : 'Paused by user');
          goal.currentTurn = null;
        } else changed = false;
        break;
      case 'resume':
        if (goal.status === 'complete') throw new Error('A complete goal cannot be resumed');
        if (event.tokenBudget !== undefined) {
          if (event.tokenBudget === null) throw new Error('Resume requires a positive token budget');
          goal.tokenBudget = budget(event.tokenBudget);
        }
        if (goal.status === 'active') {
          changed = event.tokenBudget !== undefined;
          directive = checkBudget(goal);
          break;
        }
        goal.toolActivity = [];
        goal.status = 'active';
        goal.reason = null;
        goal.blocker = null;
        goal.blockerCount = 0;
        goal.blockerTurn = null;
        goal.emptyTurns = 0;
        goal.report = null;
        goal.progressHistory = [];
        goal.activityVersion++;
        directive = checkBudget(goal);
        break;
      case 'clear':
        return { goal: null, directive: null };
      case 'complete':
        auditComplete(event.audit);
        if (goal.status === 'complete') { changed = false; break; }
        if (!['active', 'budget_limited'].includes(goal.status)) throw new Error('Only an active goal or a budget-limited goal can be completed');
        goal.audit = event.audit.map(({ requirement, evidence, verified }) => ({ requirement, evidence, verified }));
        goal.status = 'complete';
        goal.reason = null;
        break;
      case 'progress':
      case 'wait':
      case 'blocked': {
        if (goal.status !== 'active') throw new Error('Only an active goal can accept reports');
        // A Stop separates automatic passes even when Codex keeps the same turn ID.
        const pass = goal.stoppedTurns.length;
        const evidence = requireText(event.report?.evidence, 'report evidence').trim();
        if (goal.report && goal.report.type !== event.type)
          throw new Error('Only one report type is allowed per pass');
        if (event.type === 'blocked') {
          const key = requireText(event.report.key, 'blocker key').trim().toLowerCase();
          if (goal.blockerTurn === pass) {
            if (goal.blocker.key !== key) throw new Error('A blocker was already recorded for this pass');
            changed = false;
            break;
          }
          goal.blockerCount = goal.blocker?.key === key ? goal.blockerCount + 1 : 1;
          goal.blocker = { key, evidence };
          goal.blockerTurn = pass;
          if (goal.blockerCount >= 3) directive = stop(goal, 'blocked', 'Repeated blocker: ' + key);
        } else {
          if (event.type === 'wait') {
            requireText(event.report.handle, 'live handle');
            if (!goal.polls?.includes(event.report.handle)) throw new Error('Poll the live handle before reporting a wait');
          } else if (event.fromModel && !goal.newObservation) {
            throw new Error('Progress needs a new tool observation in this pass');
          }
          goal.blocker = null;
          goal.blockerCount = 0;
          goal.blockerTurn = null;
        }
        goal.report = { type: event.type, evidence, handle: event.report.handle };
        goal.activityVersion++;
        break;
      }
      case 'turn_start':
        requireText(event.turn_id, 'turn_id');
        if (goal.currentTurn?.id === event.turn_id) { changed = false; break; }
        goal.currentTurn = { id: event.turn_id, automatic: event.automatic === true, activity: false };
        break;
      case 'tool_finish':
        if (goal.status !== 'active') { changed = false; break; }
        requireText(event.turn_id, 'turn_id');
        if (event.tool_use_id) {
          if (goal.toolEvents.includes(event.tool_use_id)) { changed = false; break; }
          goal.toolEvents.push(event.tool_use_id);
        }
        goal.activityVersion++;
        recordTool(goal, event);
        if (!goal.toolActivity.includes(event.turn_id)) goal.toolActivity.push(event.turn_id);
        if (goal.currentTurn?.id === event.turn_id) goal.currentTurn.activity = true;
        break;
      case 'model_request_start':
      case 'model_request_finish': {
        changed = account(goal, event);
        if (!changed) break;
        directive = checkBudget(goal);
        if (!directive && goal.status === 'usage_limited') directive = stop(goal, goal.status, goal.reason);
        break;
      }
      case 'turn_stop': {
        requireText(event.turn_id, 'turn_id');
        const stopKey = JSON.stringify([event.turn_id, event.stop_hook_active === true, goal.activityVersion]);
        if (goal.stoppedTurns.includes(stopKey)) { changed = false; break; }
        goal.stoppedTurns.push(stopKey);
        if (goal.status !== 'active') {
          directive = { kind: 'stop', reason: goal.reason ?? goal.status };
          break;
        }
        if (goal.pendingFailure) {
          directive = stop(goal, 'blocked', 'Model request failed');
          break;
        }
        if (goal.successfulTool) goal.failurePasses = 0;
        else if (goal.failedExecution) goal.failurePasses = (goal.failurePasses ?? 0) + 1;
        goal.failedExecution = false;
        goal.successfulTool = false;
        goal.polls = [];
        goal.newObservation = false;
        if (goal.failurePasses >= 3) {
          directive = stop(goal, 'blocked', 'Execution failed on three passes without a successful tool');
          break;
        }
        const turn = goal.currentTurn?.id === event.turn_id ? goal.currentTurn : null;
        const report = goal.report;
        goal.report = null;
        if (report?.type !== 'blocked') {
          goal.blocker = null;
          goal.blockerCount = 0;
          goal.blockerTurn = null;
        }
        const automatic = turn?.automatic || event.stop_hook_active === true || goal.awaitingContinuation === true;
        const activity = turn?.activity || goal.toolActivity.includes(event.turn_id);
        goal.toolActivity = goal.toolActivity.filter(id => id !== event.turn_id);
        goal.progressHistory ??= [];
        const normalized = report?.evidence.toLowerCase().replace(/\s+/g, ' ');
        const progress = report?.type === 'progress' && !goal.progressHistory.includes(normalized);
        if (progress) goal.progressHistory.push(normalized);
        const verifiedWait = report?.type === 'wait' && activity;
        if (automatic && !progress && !verifiedWait)
          goal.emptyTurns++;
        else goal.emptyTurns = 0;
        if (goal.emptyTurns >= 3) {
          directive = stop(goal, 'blocked', 'Three automatic passes without new progress or a verified wait');
          break;
        }
        goal.awaitingContinuation = true;
        directive = checkBudget(goal) ?? { kind: 'continue', prompt: continuation(goal) };
        if (turn) goal.currentTurn = null;
        break;
      }
      case 'session_end':
        if (goal.pendingFailure && goal.status === 'active') directive = stop(goal, 'blocked', 'Model request failed');
        break;
      case 'session_resume':
        changed = false;
        break;
    }
  }
  if (changed) goal.updatedAt = new Date().toISOString();
  return { goal, directive };
}

function transition(current, sessionId, event) {
  const now = Date.now();
  const prior = current?.status;
  if (current) current.revision ??= current.goalId;
  if (event.expectedRevision !== undefined && event.expectedRevision !== (current?.revision ?? 'none'))
    throw new Error('Stale goal revision. Check status and verify the current objective again.');
  if (event.fromModel) {
    if (!['start', 'complete', 'blocked', 'progress', 'wait', 'status'].includes(event.type) || event.replace)
      throw new Error('Only the user can change goal controls');
    if (event.type !== 'status' && !event.expectedRevision)
      throw new Error('Stale goal revision. Check status and verify the current objective again.');
  }
  if (event.maxBudget != null) {
    budget(event.maxBudget);
    if (event.tokenBudget > event.maxBudget) throw new Error('Token budget exceeds the configured maximum');
    if (current && (current.tokenBudget == null || current.tokenBudget > event.maxBudget)) {
      current.tokenBudget = event.maxBudget;
      checkBudget(current);
    }
  }
  if (current?.clockStart && prior === 'active' && event.type !== 'session_resume')
    current.activeMs = (current.activeMs ?? 0) + Math.max(0, now - current.clockStart);
  if (event.attachments !== undefined && (!Array.isArray(event.attachments) ||
      event.attachments.some(item => typeof item?.name !== 'string' || typeof item?.text !== 'string') ||
      event.attachments.reduce((n, item) => n + Buffer.byteLength(item.text), 0) > 65536))
    throw new Error('Invalid text attachments');
  const result = apply(current, sessionId, event);
  const { goal } = result;
  if (!goal) return result;
  const control = ['edit', 'resume', 'pause', 'interrupt', 'user_prompt'].includes(event.type);
  if (control && (event.type === 'edit' || event.tokenBudget !== undefined || goal.status !== prior)) {
    goal.revision = randomUUID();
    goal.confirmedTurn = null;
    goal.pendingFailure = null;
    goal.awaitingContinuation = false;
    goal.report = null;
    goal.polls = [];
    goal.failedExecution = goal.successfulTool = goal.newObservation = false;
    goal.failurePasses = 0;
    goal.observed = [];
  }
  if (['session_resume', 'session_end', 'turn_stop'].includes(event.type)) goal.confirmedTurn = null;
  if (event.type === 'start' && event.fromModel) goal.confirmedTurn = event.turn_id;
  if (!event.child && event.turn_id && (goal.status === 'active' || prior === 'active')) goal.activeTurn = event.turn_id;
  if (prior === 'active' && goal.status !== 'active') goal.stoppedAtTurn = goal.activeTurn;
  if (goal.status === 'active' && !['session_end', 'session_resume', 'turn_stop'].includes(event.type))
    goal.clockStart = now;
  else goal.clockStart = null;

  const significant = prior !== goal.status || ['start', 'edit', 'turn_stop', 'child_start', 'child_stop',
    'session_resume', 'session_end', 'progress', 'blocked', 'wait'].includes(event.type) ||
    event.status === 'failed';
  if (significant) {
    goal.history ??= [];
    goal.history.push({ at: new Date(now).toISOString(), event: event.type, status: goal.status,
      tokens: goal.tokensUsed, reason: goal.reason, ...(event.report ? { evidence: event.report.evidence.slice(0, 400) } : {}) });
    goal.history = goal.history.slice(-64);
  }
  return result;
}

/** Read the durable goal for a Codex session, or null if none exists. */
export async function readGoal({ dataDir, sessionId }) {
  const result = await transaction(dataDir, sessionId, goal => ({ goal, directive: null }));

  return result.goal;
}

/** Apply an event and validate the caller's revision in the same transaction. */
export async function applyGoalEvent({ dataDir, sessionId, event }) {
  return transaction(dataDir, sessionId, function applySessionEvent(goal, child) {
    return transition(goal, sessionId, { ...event, child });
  }, event);
}
