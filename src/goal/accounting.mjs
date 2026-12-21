import { createHash } from 'node:crypto';

const digest = value => createHash('sha256').update(value).digest('hex');

/** Record a model attempt and charge only the goal that owned the request. */
export function account(goal, event) {
  const { request_id: id, attempt_number: attempt, child } = event;
  if (!id || !Number.isSafeInteger(attempt) || attempt < 1) throw new Error('Invalid request ID or attempt');
  const key = JSON.stringify(child ? [id, attempt, child] : [id, attempt]);
  if (goal.usageAttempts.includes(key)) return false;
  goal.inFlight ??= [];
  if (event.type === 'model_request_start') {
    if (goal.status !== 'active' || goal.inFlight.includes(key)) return false;
    goal.inFlight.push(key);
    return true;
  }
  const pending = goal.inFlight.indexOf(key);
  if (pending === -1 && goal.status !== 'active') return false;
  if (pending !== -1) goal.inFlight.splice(pending, 1);
  goal.usageAttempts.push(key);
  goal.activityVersion++;
  if (!child && goal.status === 'active') {
    if (event.status === 'failed') {
      if (/usage.limit|quota.exceeded|insufficient.quota/i.test(event.error ?? '')) {
        goal.status = 'usage_limited';
        goal.reason = 'Host usage limit reached';
      } else {
        goal.pendingFailure = { id, attempt };
      }
    } else if (event.status === 'completed' && goal.pendingFailure) {
      const previous = goal.pendingFailure;
      if (previous.id !== id || previous.attempt < attempt) goal.pendingFailure = null;
    }
  }
  if (event.token_usage == null) {
    goal.missingUsage = (goal.missingUsage ?? 0) + 1;
    if (goal.tokenBudget !== null && goal.status === 'active' && !goal.pendingFailure) {
      goal.status = 'usage_limited';
      goal.reason = 'Token usage is unavailable. The budget cannot be enforced.';
    }
    return true;
  }
  const { input_tokens: input, cached_input_tokens: cached = 0, output_tokens: output } = event.token_usage;
  if (![input, cached, output].every(n => Number.isSafeInteger(n) && n >= 0))
    throw new RangeError('Invalid token usage');
  const delta = Math.max(0, input - cached) + output;
  if (!Number.isSafeInteger(goal.tokensUsed + delta)) throw new RangeError('Token count overflow');
  goal.tokensUsed += delta;
  if (child) goal.childTokens = (goal.childTokens ?? 0) + delta;
  return true;
}

/** Reduce a tool outcome to a fingerprint and a supported live poll. Never retain raw output. */
export function observation(input) {
  const args = input.tool_input ?? {};
  const command = String(args.command ?? '').trim();
  const response = input.tool_response;
  const envelope = typeof response === 'string' ? response : '';
  const exit = /^(?:Process exited with code|Exit code:) (-?\d+)$/mi.exec(envelope);
  const code = response?.exit_code ?? response?.metadata?.exit_code ?? input.exit_code ??
    (exit ? Number(exit[1]) : undefined);
  const failed = input.success === false || input.error != null || response?.isError === true ||
    response?.success === false || (typeof code === 'number' && code !== 0);
  const output = response?.output ?? response?.stdout ?? response?.content ?? response;
  const text = typeof output === 'string' ? output : JSON.stringify(output ?? '');
  let poll;
  if (!failed) {
    const ps = /^ps -p ([1-9]\d*)(?: -o [\w=,]+)?$/.exec(command);
    const kill = /^kill -0 ([1-9]\d*)$/.exec(command);
    if (ps && text.split('\n').some(line => line.trim().split(/\s/)[0] === ps[1])) poll = ps[1];
    if (kill && code === 0) poll = kill[1];
    if (/^(wait_stdin|write_stdin|wait)$/.test(input.tool_name) && response?.session_id != null &&
        String(args.session_id) === String(response.session_id) && code == null) poll = String(args.session_id);
  }
  const trivial = /^(echo|printf|true|pwd|date|sleep|mktemp|rm|unlink)(\s|$)/.test(command) &&
    !/[>|;&]/.test(command);
  const stable = text.replace(/^(?:Wall time|Chunk ID|Process exited with code|Original token count):?.*$/gmi, '').trim();
  const fingerprint = !failed && !trivial && !poll && input.tool_name ?
    digest(JSON.stringify([input.tool_name, args, stable])) : null;

  return { failed, fingerprint, poll };
}

/** Count distinct observations once, including across automatic passes with the same turn ID. */
export function recordTool(goal, event) {
  if (event.failed) goal.failedExecution = true;
  if (event.poll) goal.polls = [...new Set([...(goal.polls ?? []), event.poll])];
  if (event.poll) goal.successfulTool = true;
  if (!event.fingerprint) return;
  goal.successfulTool = true;
  goal.observed ??= [];
  if (!goal.observed.includes(event.fingerprint)) {
    goal.newObservation = true;
    goal.observed.push(event.fingerprint);
    if (goal.observed.length > 512) goal.observed.shift();
  }
}
