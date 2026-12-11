/** Separate read-only auditor: independently recomputes the bundle before signing. */
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { kclFixtureSourceIdentity } from '../src/lib/kclMigrationEvidence.ts';
import { readKclMigrationSource } from './kcl-migration-source.mjs';
import { signKclMigrationBody } from './kcl-migration-sign-core.mjs';

const [module, sourcePath, identity, revision, privateKeyPath, evidencePath, extra] = process.argv.slice(2);
if (extra !== undefined || !['shiori', 'kaori', 'yasuragi'].includes(module) ||
    !sourcePath || !identity || !revision || !privateKeyPath || !evidencePath ||
    kclFixtureSourceIdentity(identity) || process.env.KCL_MIGRATION_AUDIT_ACK !== 'INDEPENDENT_SOURCE_REVIEW') {
  process.stderr.write('Usage: set KCL_MIGRATION_AUDIT_ACK=INDEPENDENT_SOURCE_REVIEW; node kcl-migration-sign.mjs <module> <source.json> <live-identity> <revision> <private-ed25519.pem> <new-evidence.json>\n');
  process.exitCode = 2;
} else try {
  const originBytes = await readFile(join(dirname(resolve(sourcePath)), 'origin.json'));
  if (originBytes.length > 2000) throw new Error('Invalid export origin');
  const origin = JSON.parse(originBytes.toString('utf8'));
  if (Object.keys(origin).sort().join('|') !== 'exportSha|format|module|sourceIdentity|sourceKind|sourceRevision' ||
      origin.format !== 'kcl.migration-export-origin.v1' || origin.module !== module ||
      origin.sourceKind !== 'operator-live' || origin.sourceIdentity !== identity || origin.sourceRevision !== revision)
    throw new Error('Export origin mismatch');
  const { body } = await readKclMigrationSource(module, sourcePath, 'operator-live', identity, revision);
  if (origin.exportSha !== body.exportSha) throw new Error('Export source changed');
  const keyBytes = await readFile(privateKeyPath);
  if (keyBytes.length > 10_000) throw new Error('Invalid audit key');
  const evidence = signKclMigrationBody(body, keyBytes);
  await writeFile(evidencePath, `${JSON.stringify(evidence)}\n`, { flag: 'wx', mode: 0o600 });
  process.stdout.write('Independent KCL evidence written; this does not authorize import or release.\n');
} catch {
  process.stderr.write('Independent KCL evidence could not be produced.\n');
  process.exitCode = 1;
}
