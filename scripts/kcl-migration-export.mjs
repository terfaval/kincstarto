/** Read-only source export. A provider reads native state; this process only writes a new offline bundle. */
import { createHash, randomUUID } from 'node:crypto';
import { lstat, mkdir, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readKclMigrationSource } from './kcl-migration-source.mjs';

const sha = value => createHash('sha256').update(value).digest('hex');
const MODULES = new Set(['shiori', 'kaori', 'yasuragi']);
const safeObject = value => value && typeof value === 'object' && !Array.isArray(value);

/** Provider contract: read(module) -> {source, objects, verify?}. Objects are native logical keys to Buffer bytes. */
export async function exportKclMigrationBundle(provider, module, outputDir, sourceKind, identity, revision) {
  if (!MODULES.has(module) || !['fixture', 'operator-live'].includes(sourceKind) ||
      !identity || !revision || typeof provider?.read !== 'function') throw new Error('Invalid export request');
  const target = resolve(outputDir);
  const temporary = `${target}.pending-${randomUUID()}`;
  try { await lstat(target); throw new Error('Export target already exists'); }
  catch (error) { if (error?.code !== 'ENOENT') throw error; }
  const capture = await provider.read(module);
  if (!safeObject(capture) || !safeObject(capture.source) || !safeObject(capture.objects))
    throw new Error('Source provider returned an incomplete snapshot');
  const objects = capture.objects;
  if (Object.keys(objects).length > 20_000) throw new Error('Too many source objects');
  const source = structuredClone(capture.source);
  const map = {};
  let index = 0;
  for (const logical of Object.keys(objects).sort()) {
    const bytes = objects[logical];
    if (!/^[A-Za-z0-9_./:-]{1,255}$/.test(logical) || logical.includes('..') ||
        !Buffer.isBuffer(bytes) || !bytes.length || bytes.length > 20_000_000)
      throw new Error('Invalid source object');
    map[logical] = `objects/${String(index++).padStart(6, '0')}-${sha(bytes).slice(0, 16)}.bin`;
  }
  if (module === 'shiori' || module === 'yasuragi') source.objectFiles = map;
  else if (Object.keys(map).length) throw new Error('Kaori must not contain binary source objects');
  if (module === 'shiori' && source.format !== 'kcl.shiori.cover-export.v1' ||
      module === 'yasuragi' && source.format !== 'kcl.yasuragi.full-source.v1')
    throw new Error('Provider returned an unexpected native bundle');
  await mkdir(dirname(target), { recursive: true });
  try {
    await mkdir(temporary);
    await mkdir(join(temporary, 'objects'));
    for (const [logical, path] of Object.entries(map)) await writeFile(join(temporary, path), objects[logical], { flag: 'wx' });
    const sourcePath = join(temporary, 'source.json');
    await writeFile(sourcePath, `${JSON.stringify(source)}\n`, { flag: 'wx' });
    const result = await readKclMigrationSource(module, sourcePath, sourceKind, identity, revision);
    if (typeof capture.verify === 'function') await capture.verify();
    await writeFile(join(temporary, 'inventory.json'), `${JSON.stringify(result.inventory)}\n`, { flag: 'wx' });
    await writeFile(join(temporary, 'origin.json'), `${JSON.stringify({ format: 'kcl.migration-export-origin.v1',
      module, sourceKind, sourceIdentity: identity, sourceRevision: revision, exportSha: result.body.exportSha })}\n`, { flag: 'wx' });
    await rename(temporary, target);
    return { sourcePath: join(target, 'source.json'), inventoryPath: join(target, 'inventory.json'), inventory: result.inventory };
  } catch (error) {
    await rm(temporary, { recursive: true, force: true });
    throw error;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [module, outputDir, sourceKind, identity, revision, extra] = process.argv.slice(2);
  if (extra !== undefined || !MODULES.has(module) || !outputDir || !identity || !revision ||
      !['fixture', 'operator-live'].includes(sourceKind) || process.env.KCL_MIGRATION_EXPORT_ACK !== 'READ_ONLY_SOURCE_EXPORT') {
    process.stderr.write('Usage: set KCL_MIGRATION_EXPORT_ACK=READ_ONLY_SOURCE_EXPORT; node kcl-migration-export.mjs <module> <new-output-dir> <fixture|operator-live> <source-identity> <source-revision>\n');
    process.exitCode = 2;
  } else try {
    if (sourceKind === 'operator-live' && /(^|[._:-])(fixture|synthetic|test)([._:-]|$)/i.test(identity))
      throw new Error('Fixture identity cannot be an operator source');
    if (sourceKind === 'operator-live' && (process.env.NODE_ENV !== 'production' ||
        process.env.KCL_LOCAL_MODE === '1' || process.env.KCL_WORKSPACE_DIR ||
        process.env.KCL_SHIORI_REPO_READ === '1' || process.env.KCL_KAORI_REPO_READ === '1' ||
        process.env.KCL_YASURAGI_REPO_READ === '1')) throw new Error('Native live export requires live read mode');
    const { nativeKclMigrationProvider } = await import('./kcl-migration-native-provider.mjs');
    const exported = await exportKclMigrationBundle(nativeKclMigrationProvider, module, outputDir, sourceKind, identity, revision);
    process.stdout.write(`${JSON.stringify({ sourcePath: exported.sourcePath, inventoryPath: exported.inventoryPath,
      inventorySha: exported.inventory.body.inventorySha, releaseEligible: false })}\n`);
  } catch {
    process.stderr.write('KCL source export failed or changed; no trusted evidence produced.\n');
    process.exitCode = 1;
  }
}
