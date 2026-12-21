import { readFile, writeFile } from 'node:fs/promises';
import pkg from '../package.json' with { type: 'json' };

for (const path of ['plugin.json', '.codex-plugin/plugin.json']) {
  const manifest = JSON.parse(await readFile(path, 'utf8'));
  if (manifest.name !== pkg.name) throw new Error('Check the plugin name in ' + path);
  manifest.version = pkg.version;
  await writeFile(path, JSON.stringify(manifest) + '\n');
}
