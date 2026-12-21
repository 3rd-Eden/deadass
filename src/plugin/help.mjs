import { commands, userOnly } from './controls.mjs';

const descriptions = {
  sessions: 'List local session IDs, data directories, states and update times. Keep this output private.',
  context: 'Ask the installed hook for the current session.',
  start: 'Save a new objective.',
  status: 'Read the objective, budget and audit without pausing. Use sessions to find local goals.',
  edit: 'Change the objective or token ceiling. Changing the objective discards the previous audit.',
  pause: 'Stop continuation and keep the goal.',
  resume: 'Resume work. An optional budget sets the total ceiling, including tokens already used.',
  clear: 'Delete the goal and its evidence.',
  history: 'Read recent goal events.',
  attachments: 'Read saved text attachments.',
  complete: 'Supply a nonempty JSON array. Example: [{"requirement":"Run tests","evidence":"12 tests passed","verified":true}]',
  progress: 'Supply JSON with evidence of a new observation.',
  wait: 'Supply JSON with the live handle and evidence from a current poll.',
  blocked: 'Supply JSON with a stable key and current evidence.'
};

/** Show the syntax for a direct command or an agent request. */
export function help(command, deferred) {
  const prefix = deferred ? 'npx deadass request ' : 'npx deadass ';
  const available = deferred ? ['context', ...commands.filter(name => !userOnly.includes(name))] :
    ['sessions', ...commands];
  if (!command || command === '--help') return prefix + '<command> [options]\n' +
    available.join(' | ') + '\nRun ' + prefix + '<command> --help for details.' +
    (deferred ? '' : '\nUse npx deadass request --help for Codex hook requests.');
  if (!available.includes(command)) throw new Error('Unknown or unavailable command. Run ' + prefix + '--help');
  const args = [prefix + command];
  if (command !== 'context') {
    if (command !== 'sessions') args.push('--session ID');
    if (!deferred) args.push('[--data-dir PATH]');
    if (!['sessions', 'status', 'history', 'attachments'].includes(command))
      args.push(deferred ? '--revision REV' : '[--revision REV]');
    if (['start', 'complete', 'progress', 'blocked', 'wait'].includes(command)) args.push('--file PATH');
    if (command === 'edit') args.push('[--file PATH]');
    if (['start', 'edit', 'resume'].includes(command)) args.push('[--budget N]');
    if (['start', 'edit'].includes(command)) args.push('[--attach PATH]');
    if (!deferred && command === 'start') args.push('[--replace]');
  }

  const usage = args.join(' ');

  return usage + '\n' + descriptions[command] +
    (usage.includes('--replace') ? '\nUse --replace only to replace unfinished work.' : '') +
    (usage.includes('--budget') ? '\nN must be a positive safe integer. Tokens already used still count.' : '') +
    (usage.includes('--file') ? '\nUse --file - to read standard input.' : '');
}
