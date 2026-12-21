import { readdir } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { listSessions } from '../goal/store.mjs';

/** Find local Deadass sessions in the selected store or the current operator and Codex profiles. */
export async function sessions(directory, defaultDir) {
  if (directory) return listSessions(resolve(directory));
  const home = process.env.CODEX_HOME || join(homedir(), '.codex');
  const root = resolve(home, 'plugins', 'data');
  const entries = await readdir(root, { withFileTypes: true }).catch(function missingProfile(error) {
    if (error.code !== 'ENOENT') throw error;

    return [];
  });
  const dirs = new Set([defaultDir]);
  if (process.env.PLUGIN_DATA) dirs.add(resolve(process.env.PLUGIN_DATA));
  for (const entry of entries) {
    if (entry.isDirectory() && entry.name.startsWith('deadass-')) dirs.add(join(root, entry.name));
  }
  const groups = await Promise.all([...dirs].map(listSessions));

  return groups.flat().sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}
