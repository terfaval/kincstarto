import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { registerKclAsanaImageExport, verifyKclAsanaImageResult } from '../../src/lib/kclAsanaImageExport.ts';

const sha = bytes => createHash('sha256').update(bytes).digest('hex');

test('local image export binds Result to server checked pose, slot, revision and source bytes', async () => {
  const root = await mkdtemp(join(tmpdir(), 'kcl-asana-image-export-'));
  const first = Buffer.from('first image');
  const second = Buffer.from('second image');
  const poses = [
    { id: 'pose-a', mannequin_angled: { asset_ref: '/a.png' }, mannequin_front: { asset_ref: null } },
    { id: 'pose-b', mannequin_angled: { asset_ref: '/b.png' }, mannequin_front: { asset_ref: null } },
  ];
  const readImage = async ref => ref === '/a.png' ? first : ref === '/b.png' ? second : null;
  const id = randomUUID();
  const rows = [{ poseId: 'pose-a', slot: 'mannequin_angled', checksum: sha(first) }];
  const input = { exportId: id, targetPoseId: 'pose-a', revision: 'rev-1', rows };
  const result = { sourceExportId: id, sourceCatalogueRevision: 'rev-1', operations: [{ poseId: 'pose-a', slot: 'mannequin_angled', checksum: sha(first), kind: 'scale' }] };
  try {
    await assert.rejects(verifyKclAsanaImageResult(root, result, async () => ({ poses, revision: 'rev-1' })), /export/i);
    await assert.rejects(registerKclAsanaImageExport(root, { ...input, rows: [{ ...rows[0], checksum: sha(second) }] }, async () => ({ poses, revision: 'rev-1' }), readImage), /checksum/i);
    await registerKclAsanaImageExport(root, input, async () => ({ poses, revision: 'rev-1' }), readImage);
    await assert.rejects(registerKclAsanaImageExport(root, input, async () => ({ poses, revision: 'rev-1' }), readImage), /already exists/i);
    await verifyKclAsanaImageResult(root, result, async () => ({ poses, revision: 'rev-1' }));
    await assert.rejects(verifyKclAsanaImageResult(root, { ...result, operations: [{ ...result.operations[0], poseId: 'pose-b' }] }, async () => ({ poses, revision: 'rev-1' })), /target/i);
    await assert.rejects(verifyKclAsanaImageResult(root, { ...result, operations: [{ ...result.operations[0], slot: 'mannequin_front' }] }, async () => ({ poses, revision: 'rev-1' })), /slot/i);
    await assert.rejects(verifyKclAsanaImageResult(root, { ...result, operations: [{ ...result.operations[0], checksum: sha(second) }] }, async () => ({ poses, revision: 'rev-1' })), /checksum/i);
    await assert.rejects(verifyKclAsanaImageResult(root, result, async () => ({ poses, revision: 'rev-2' })), /revision/i);
    const changed = structuredClone(poses); changed[0].mannequin_angled.asset_ref = '/b.png';
    await assert.rejects(verifyKclAsanaImageResult(root, result, async () => ({ poses: changed, revision: 'rev-1' })), /snapshot/i);
  } finally { await rm(root, { recursive: true, force: true }); }
});
