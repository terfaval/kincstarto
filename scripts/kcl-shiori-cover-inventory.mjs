/** Read-only offline native Shiori cover audit. This output never authorizes import or release. */
import { readFile, realpath } from 'node:fs/promises';
import { dirname, relative, resolve, sep } from 'node:path';
import { shioriCoverRecordInventory } from '../src/lib/kclShioriCoverInventory.ts';

const [bundlePath, extra] = process.argv.slice(2);
if (!bundlePath || extra !== undefined) {
  process.stderr.write('Usage: kcl-shiori-cover-inventory <bundle.json>\n');
  process.exitCode = 2;
} else try {
  const file = resolve(bundlePath), base = await realpath(dirname(file));
  const sourceBytes = await readFile(file);
  if (sourceBytes.length > 10_000_000) throw new Error('Cover bundle exceeds bound');
  const bundle = JSON.parse(sourceBytes.toString('utf8'));
  if (!bundle || typeof bundle !== 'object' || Array.isArray(bundle) ||
      Object.keys(bundle).sort().join('|') !== 'format|library|objectFiles|registry' ||
      bundle.format !== 'kcl.shiori.cover-export.v1' || !bundle.objectFiles ||
      typeof bundle.objectFiles !== 'object' || Array.isArray(bundle.objectFiles) ||
      Object.keys(bundle.objectFiles).length > 20_000) throw new Error('Invalid Shiori cover bundle');
  const objects = {};
  for (const [logical, name] of Object.entries(bundle.objectFiles)) {
    if (typeof name !== 'string' || !/^[A-Za-z0-9_./-]+$/.test(name) || name.split('/').includes('..'))
      throw new Error('Invalid Shiori cover file path');
    const path = await realpath(resolve(base, name));
    const rel = relative(base, path);
    if (!rel || rel === '..' || rel.startsWith(`..${sep}`) || rel.startsWith(sep))
      throw new Error('Shiori cover file escapes bundle');
    const bytes = await readFile(path);
    if (bytes.length > 20_000_000) throw new Error('Shiori cover file exceeds bound');
    objects[logical] = bytes;
  }
  const inventory = await shioriCoverRecordInventory(bundle.library, bundle.registry, objects);
  process.stdout.write(`${JSON.stringify({ format: 'kcl.shiori.cover-inventory.v1', ...inventory, releaseEligible: false })}\n`);
} catch (error) {
  process.stderr.write(`Shiori cover inventory rejected: ${error instanceof Error ? error.message : 'unknown error'}\n`);
  process.exitCode = 1;
}
