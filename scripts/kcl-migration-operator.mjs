/** Offline signed-export verification and explicitly approved local import. Never opens a live source. */
import { lstat, readFile, readdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { createKclWorkspaceBackup } from '../src/lib/kclWorkspaceBackup.ts';
import { fileWorkspace, kclLocalRoot } from '../src/lib/kclWorkspace.ts';
import { verifyKclMigrationEvidence } from '../src/lib/kclMigrationEvidence.ts';
import { initializeVerifiedKclShioriFull } from '../src/lib/kclShioriStore.ts';
import { initializeVerifiedKaori } from '../src/features/kaori/lib/store.ts';
import { initializeKclV1Migration } from '../src/lib/kclYasuragiV1.ts';
import { initializeKclFullYasuragiMigration } from '../src/lib/kclYasuragiFullMigration.ts';
import { readKclMigrationSource } from './kcl-migration-source.mjs';

const [action, module, sourcePath, evidencePath, approvedReceiptSha, backupPath, extra] = process.argv.slice(2);
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
async function hasModuleContent(directory, remaining = { count: 0 }) {
  try { if ((await lstat(directory)).isSymbolicLink()) return true; }
  catch (error) { if (error?.code === 'ENOENT') return false; throw error; }
  let entries;
  try { entries = await readdir(directory, { withFileTypes: true }); }
  catch (error) { if (error?.code === 'ENOENT') return false; throw error; }
  for (const entry of entries) {
    if (++remaining.count > 20_000 || entry.isSymbolicLink() || !entry.isDirectory()) return true;
    if (await hasModuleContent(join(directory, entry.name), remaining)) return true;
  }
  return false;
}
async function assertEmptyModule(root, module) {
  const paths = module === 'shiori' ? ['shiori', 'private/spirit/cover-studio/v1'] : [module];
  for (const path of paths) {
    let current = root;
    for (const part of path.split('/')) {
      current = join(current, part);
      try { if ((await lstat(current)).isSymbolicLink()) throw new Error('Existing local content blocks import'); }
      catch (error) { if (error?.code !== 'ENOENT') throw error; }
    }
    if (await hasModuleContent(current)) throw new Error('Existing local content blocks import');
  }
}
if (!['inspect', 'import'].includes(action) || !['shiori', 'kaori', 'yasuragi'].includes(module) ||
    !sourcePath || !evidencePath || extra !== undefined ||
    (action === 'inspect' && (approvedReceiptSha !== undefined || backupPath !== undefined)) ||
    (action === 'import' && (!/^[a-f0-9]{64}$/.test(approvedReceiptSha ?? '') || !backupPath))) {
  process.stderr.write('Usage: kcl-migration-operator <inspect|import> <module> <source.json> <evidence.json> [approved-receipt-sha backup-root]\n');
  process.exitCode = 2;
} else try {
  const key = process.env.KCL_MIGRATION_AUDIT_PUBLIC_KEY;
  if (!key) throw new Error('Independent audit public key is required');
  const evidenceBytes = await readFile(evidencePath);
  if (evidenceBytes.length > 20_000) throw new Error('Evidence exceeds bound');
  const evidence = JSON.parse(evidenceBytes.toString('utf8'));
  if (evidence?.body?.module !== module || evidence?.body?.sourceKind !== 'operator-live')
    throw new Error('Operator evidence module or source kind mismatch');
  const { source, images, coverObjects, yasuragiObjects, body, inventory } = await readKclMigrationSource(module, sourcePath, 'operator-live',
    evidence.body.sourceIdentity, evidence.body.sourceRevision);
  const proof = verifyKclMigrationEvidence(evidence, body, key);
  if (!proof.releaseEligible) throw new Error('Operator source proof required');
  const report = { module, sourceIdentity: body.sourceIdentity, sourceRevision: body.sourceRevision,
    exportSha: body.exportSha, inventorySha: body.inventorySha, activeIds: body.activeIds,
    assetHashes: body.assetHashes, receiptSha: proof.receiptSha, records: inventory.records,
    releaseEligible: false, requiresOperatorApproval: true };
  if (action === 'inspect') process.stdout.write(`${JSON.stringify(report)}\n`);
  else {
    if (module === 'shiori' && (source?.format !== 'kcl.shiori.cover-export.v1' || !coverObjects))
      throw new Error('Full Shiori cover bundle required for operator import');
    if (approvedReceiptSha !== proof.receiptSha) throw new Error('Explicit approved receipt SHA mismatch');
    const root = kclLocalRoot();
    if (!root) throw new Error('Explicit non-production KCL local mode required');
    const workspace = fileWorkspace(root);
    await assertEmptyModule(root, module);
    const keys = module === 'shiori' ? ['shiori/library.json', 'shiori/migration-base.json', 'private/spirit/cover-studio/v1/registry.json'] :
      module === 'kaori' ? ['kaori/catalog.v1.json', 'kaori/migration-base.json'] : ['yasuragi/v1-migration.json'];
    for (const objectKey of keys) if (await workspace.read(objectKey)) throw new Error(`Existing local content blocks import: ${objectKey}`);
    const pendingKey = `migration/${module}-${proof.receiptSha}.pending.json`;
    const receiptKey = `migration/${module}-${proof.receiptSha}.receipt.json`;
    if (await workspace.read(pendingKey) || await workspace.read(receiptKey)) throw new Error('Migration attempt already exists; inspect recovery state');
    await createKclWorkspaceBackup(root, backupPath);
    await assertEmptyModule(root, module);
    const backupSha = hash(await readFile(join(backupPath, 'manifest.json')));
    await workspace.create(pendingKey, Buffer.from(JSON.stringify({ format: 'kcl.migration-attempt.v1',
      module, receiptSha: proof.receiptSha, backupSha, sourceExportSha: body.exportSha, startedAt: new Date().toISOString() })));
    let imported;
    if (module === 'shiori') {
      imported = await initializeVerifiedKclShioriFull(root, source.library, source.registry, coverObjects, evidence);
    }
    else if (module === 'kaori') imported = await initializeVerifiedKaori(source, evidence);
    else imported = source?.format === 'kcl.yasuragi.full-source.v1'
      ? await initializeKclFullYasuragiMigration(source, yasuragiObjects, evidence)
      : await initializeKclV1Migration(source.releases, source.expectedActiveIds, images, 'verified-live', evidence);
    if (!imported?.evidenceVerified || !imported?.liveProvenance) throw new Error('Imported source failed provenance readback');
    await workspace.create(receiptKey, Buffer.from(JSON.stringify({ format: 'kcl.migration-import.v1', module,
      receiptSha: proof.receiptSha, backupSha, sourceExportSha: body.exportSha, completedAt: new Date().toISOString() })));
    process.stdout.write(`${JSON.stringify({ imported: true, module, receiptSha: proof.receiptSha, backupSha })}\n`);
  }
} catch (error) {
  // Do not echo parser excerpts or private source fields into an operator terminal log.
  const reason = error instanceof Error && /^Explicit approved receipt SHA mismatch$/.test(error.message)
    ? 'Explicit approved receipt SHA mismatch'
    : error instanceof Error && /^Existing local content blocks import(?:: |$)/.test(error.message)
      ? 'Existing local content blocks import'
      : 'source, evidence or recovery state invalid';
  process.stderr.write(`KCL operator migration failed: ${reason}.\n`);
  process.exitCode = 1;
}
