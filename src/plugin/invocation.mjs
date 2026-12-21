// Treat the Desktop destination as display text. Only the running plugin supplies paths.
const prefix = /^\s*(?:\[\$deadass(?::deadass)?\]\([^\r\n]*?SKILL\.md\)|\$deadass(?::deadass)?)(?=$|\s|[:,.!?])/i;

/** Identify an explicit skill call at the start of the submitted prompt. */
export function invoked(prompt) {
  return typeof prompt === 'string' && prefix.test(prompt);
}

/** Interpret only explicit controls. Never take control arguments from a queued model request. */
export function promptEvent(prompt) {
  const text = prompt.replace(prefix, '').replace(/^[:,]\s*/, '').trim();
  const control = /^(?:please\s+)?(status|pause|resume|clear|history)(?:\s+(?:the |my )?(?:goal|deadass))?[.!?]?$/i.exec(text);
  if (!text || control) return { type: control?.[1].toLowerCase() ?? 'status' };
  const edit = /^edit(?: goal)?\s*:\s*(.*)$/is.exec(text);
  if (edit) return { type: 'edit', objective: edit[1] };
  const limit = /^budget\s+(\S+)$/i.exec(text);
  if (limit) return { type: 'edit', tokenBudget: Number(limit[1]) };
  const replace = /^replace(?: goal)?\s*:\s*/i.exec(text);
  const task = text.slice(replace?.[0].length ?? 0);
  const budget = /^--budget(?:\s+(\S+))?(?:\s+|$)/.exec(task);

  return { type: 'start', objective: task.slice(budget?.[0].length ?? 0),
    replace: Boolean(replace), tokenBudget: budget ? Number(budget[1]) : undefined };
}
