import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileWorkspace } from '../../src/lib/kclWorkspace.ts';
import { kclOwnerAdoptionReceiptKey } from '../../src/lib/kclOwnerAdoption.ts';
import { initializeKclShiori, readKclShiori, writeKclShiori } from '../../src/lib/kclShioriStore.ts';
import { publicShioriJson } from '../../src/lib/shioriPrivateState.ts';
import { projectKclShiori } from '../../src/lib/kclShioriProjection.ts';
import { workspaceCoverStore } from '../../src/features/shiori/covers/store.ts';
import { initRegistry, readRegistry } from '../../src/features/shiori/covers/workflow.ts';
import { PREFIX, REGISTRY_PATH, STYLE_VERSION, coverInputSha, coverVisibilitySha, displaySha, projectCoverBook, revisionId, sha256 } from '../../src/features/shiori/covers/core.ts';
import { initializeKaori, readKaori, writeKaori } from '../../src/features/kaori/lib/store.ts';
import { makeKaoriQAFixture } from '../../src/features/kaori/lib/qaFixture.ts';
import { projectKclKaori } from '../../src/lib/kclKaoriProjection.ts';

const sha = value => createHash('sha256').update(value).digest('hex');

test('signed adoption baseline permits later native Shiori and Kaori accepted edits without another migration', async () => {
  const root = await mkdtemp(join(tmpdir(), 'kcl-adopted-followup-'));
  const names = ['KCL_LOCAL_MODE', 'KCL_WORKSPACE_DIR', 'KCL_OWNER_ADOPTION_PUBLIC_KEY', 'KCL_OWNER_ADOPTION_REPORT_SHA', 'KCL_OWNER_ADOPTION_BACKUP_SHA'];
  const old = Object.fromEntries(names.map(name => [name, process.env[name]]));
  try {
    process.env.KCL_LOCAL_MODE = '1'; process.env.KCL_WORKSPACE_DIR = root;
    const source = JSON.parse(await readFile(new URL('../../data/spirit/library.json', import.meta.url), 'utf8'));
    const first = await initializeKclShiori(root, JSON.parse(publicShioriJson(source)), 'fixture');
    await initRegistry(workspaceCoverStore(root));
    await initializeKaori();
    const ws = fileWorkspace(root);
    const registry = await ws.read(`private/${REGISTRY_PATH}`);
    const kaori = await ws.read('kaori/catalog.v1.json');
    const plan = { format: 'kcl.owner-adoption-plan.v1', sourceScope: 'partial-checked-blob-backup',
      originalReportSha: 'a'.repeat(64), workspaceBackupSha: 'b'.repeat(64), shioriSha: first.workspaceSha,
      kaoriSha: kaori.sha, yasuragiSha: 'c'.repeat(64), coverRegistrySha: registry.sha, v1Sha: 'd'.repeat(64),
      books: 108, poses: 88, images: 73, emptyCoverRegistry: true, emptyKaori: true, emptyActivePractices: true };
    const { privateKey, publicKey } = generateKeyPairSync('ed25519');
    const planSha = sha(JSON.stringify(plan));
    await ws.create(kclOwnerAdoptionReceiptKey, Buffer.from(JSON.stringify({ format: 'kcl.owner-adoption.v1', plan, planSha,
      signature: sign(null, Buffer.from(planSha), privateKey).toString('base64'), approvedAt: new Date().toISOString() })));
    process.env.KCL_OWNER_ADOPTION_PUBLIC_KEY = publicKey.export({ type: 'spki', format: 'pem' });
    process.env.KCL_OWNER_ADOPTION_REPORT_SHA = plan.originalReportSha;
    process.env.KCL_OWNER_ADOPTION_BACKUP_SHA = plan.workspaceBackupSha;
    assert.equal((await projectKclShiori(root)).readyForRelease, true);
    assert.equal((await projectKclKaori(root)).readyForRelease, true);
    const changed = structuredClone(first.library);
    changed.books[0].summary_short = 'Jóváhagyott helyi szövegváltozás';
    await writeKclShiori(root, await readKclShiori(root), changed);
    assert.equal((await projectKclShiori(root)).readyForRelease, true);
    const coverStore = workspaceCoverStore(root);
    const { registry: active, etag } = await readRegistry(coverStore);
    const { book, display } = projectCoverBook(changed.books[0]);
    const composed = Buffer.from('adopted-cover'), thumbnail = Buffer.from('adopted-thumbnail');
    const immutable = { bookId: book.id, artworkSha: 'e'.repeat(64), coverInputSha: coverInputSha(book, display),
      displaySha: displaySha(display), visibilitySha: coverVisibilitySha(book, display), layout: 'B',
      palette: 'deep_petrol_gold', styleVersion: STYLE_VERSION, rendererVersion: 'test-v1' };
    const id = revisionId(immutable);
    active.revisions[id] = { ...immutable, revisionId: id, status: 'active', parentRevision: null,
      sourceExportId: 'fixture', createdAt: new Date().toISOString(), assets: { master: 'e'.repeat(64),
        composed: sha256(composed), preview: 'f'.repeat(64), thumbnail: sha256(thumbnail) } };
    active.activeRevisionByBook[book.id] = id;
    await coverStore.cas(REGISTRY_PATH, etag, Buffer.from(JSON.stringify(active)));
    await coverStore.create(`${PREFIX}assets/composed/${sha256(composed)}.png`, composed);
    await coverStore.create(`${PREFIX}assets/thumbnail/${sha256(thumbnail)}.webp`, thumbnail);
    const covered = await projectKclShiori(root);
    assert.equal(covered.readyForRelease, true);
    assert.equal(covered.covers.length, 1);
    const f = makeKaoriQAFixture(1);
    const meta = { revision: 1, editorialStatus: 'approved', sourceRefs: [], requiresExpertReview: false };
    const groups = {
      ingredients: f.ingredients.map(({ gramsPerLevelTeaspoon, ...row }) => ({ ...row, ...meta, identityVerified: true })),
      methods: f.methods.map(row => ({ ...row, ...meta, riskClass: 'standard' })),
      teas: f.teas.map(({ visual, ...row }) => ({ ...row, ...meta })),
      preparationProfiles: f.preparationProfiles.map(row => ({ ...row, ...meta })),
    };
    const current = await readKaori();
    await writeKaori(current, { ...current.catalog, editorial: structuredClone(groups), published: groups }, { teas: 1 });
    const projection = await projectKclKaori(root);
    assert.equal(projection.readyForRelease, true);
    assert.equal(projection.counts.teas, 1);
    process.env.KCL_OWNER_ADOPTION_BACKUP_SHA = '0'.repeat(64);
    assert.equal((await projectKclShiori(root)).readyForRelease, false);
    assert.equal((await projectKclKaori(root)).readyForRelease, false);
  } finally {
    for (const name of names) if (old[name] === undefined) delete process.env[name]; else process.env[name] = old[name];
    await rm(root, { recursive: true, force: true });
  }
});
