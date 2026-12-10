import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm, writeFile, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileWorkspace } from '../../src/lib/kclWorkspace.ts';
import { createKclWorkspaceBackup, restoreKclWorkspaceBackup } from '../../src/lib/kclWorkspaceBackup.ts';

test('complete external workspace backup restores drafts, images and historical revisions to a new root', async () => {
  const parent = await mkdtemp(join(tmpdir(), 'kcl01-workspace-backup-'));
  const source = join(parent, 'source'), backup = join(parent, 'backup'), target = join(parent, 'restored');
  try {
    const { mkdir } = await import('node:fs/promises');
    await mkdir(source);
    const store = fileWorkspace(source);
    await store.create('shiori/library.json', Buffer.from('old'));
    await store.cas('shiori/library.json', (await store.read('shiori/library.json')).sha, Buffer.from('new'));
    await store.create('yasuragi/images/asset.png', Buffer.from('image bytes'));
    await store.create('yasuragi/accepted-practices/practice.json', Buffer.from('acceptance'));
    const manifest = await createKclWorkspaceBackup(source, backup);
    assert.ok(manifest.files.some(file => file.path.startsWith('backups/')));
    assert.ok(manifest.files.some(file => file.path === 'yasuragi/images/asset.png'));
    await restoreKclWorkspaceBackup(backup, target);
    assert.equal((await fileWorkspace(target).read('shiori/library.json')).bytes.toString(), 'new');
    assert.equal((await fileWorkspace(target).read('yasuragi/accepted-practices/practice.json')).bytes.toString(), 'acceptance');
    await assert.rejects(() => restoreKclWorkspaceBackup(backup, target), /exists|empty|collision/i);
    assert.ok((await readdir(target)).length > 0);
    const first = manifest.files[0];
    await writeFile(join(backup, 'files', ...first.path.split('/')), 'corrupt');
    const corruptTarget = join(parent, 'corrupt-target');
    await assert.rejects(() => restoreKclWorkspaceBackup(backup, corruptTarget), /hash|integrity/i);
    await assert.rejects(() => stat(corruptTarget), { code: 'ENOENT' });
    assert.equal(await readFile(join(source, 'shiori/library.json'), 'utf8'), 'new');
  } finally { await rm(parent, { recursive: true, force: true }); }
});
