/** Offline, read-only inventory. Operator export needs an independently signed evidence file. */
import { readFile } from 'node:fs/promises';
import { verifyKclMigrationEvidence } from '../src/lib/kclMigrationEvidence.ts';
import { readKclMigrationSource } from './kcl-migration-source.mjs';

const [module, sourcePath, sourceKind, sourceIdentity, sourceRevision, evidencePath, extra] = process.argv.slice(2);
if (extra !== undefined || !['shiori', 'kaori', 'yasuragi'].includes(module) ||
    !sourcePath || !sourceIdentity || !sourceRevision || !['fixture', 'operator-live'].includes(sourceKind) ||
    (sourceKind === 'fixture' && evidencePath !== undefined) ||
    (sourceKind === 'operator-live' && (!evidencePath || !process.env.KCL_MIGRATION_AUDIT_PUBLIC_KEY))) {
  process.stderr.write('KCL inventory requires a fixture or a separately signed operator export and trusted audit key.\n');
  process.exitCode = 2;
} else try {
  const { body, inventory } = await readKclMigrationSource(module, sourcePath, sourceKind, sourceIdentity, sourceRevision);
  if (sourceKind === 'operator-live') {
    const evidenceBytes = await readFile(evidencePath);
    if (evidenceBytes.length > 20_000) throw new Error('Evidence exceeds bound');
    verifyKclMigrationEvidence(JSON.parse(evidenceBytes.toString('utf8')), body, process.env.KCL_MIGRATION_AUDIT_PUBLIC_KEY);
  }
  process.stdout.write(`${JSON.stringify(inventory)}\n`);
} catch {
  // Parser and native-validation exceptions can contain fragments of private source bytes.
  process.stderr.write('KCL offline inventory invalid or incomplete; no output produced.\n');
  process.exitCode = 1;
}
