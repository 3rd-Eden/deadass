export const commands = ['start', 'status', 'edit', 'pause', 'resume', 'clear', 'complete', 'blocked', 'progress', 'wait', 'history', 'attachments'];
export const userOnly = ['pause', 'resume', 'edit', 'clear'];

/** Project the public fields for one operation. Keep bookkeeping private. */
export function publicGoal(goal, command = 'status') {
  if (!goal) return null;
  const { objective, status, tokenBudget, tokensUsed, reason, audit, blocker, blockerCount } = goal;
  const result = { status, revision: goal.revision ?? goal.goalId, tokenBudget, tokensUsed, reason,
    activeSeconds: Math.floor((goal.activeMs ?? 0) / 1000), childTokens: goal.childTokens ?? 0,
    missingUsage: goal.missingUsage ?? 0 };
  if (command === 'history') return { ...result, history: goal.history ?? [] };
  if (command === 'attachments') return { ...result, attachments: goal.attachments ?? [] };
  if (['start', 'edit', 'resume', 'status'].includes(command)) {
    result.objective = objective;
    result.attachments = (goal.attachments ?? []).map(({ name }) => name);
  }
  if (command === 'status') result.audit = audit;
  if (command === 'status' || command === 'blocked') {
    result.blocker = blocker;
    result.blockerCount = blockerCount;
  }

  return result;
}
