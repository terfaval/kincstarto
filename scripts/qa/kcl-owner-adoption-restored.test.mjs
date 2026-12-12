import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { restoreKclWorkspaceBackup } from '../../src/lib/kclWorkspaceBackup.ts';
import { fileWorkspace } from '../../src/lib/kclWorkspace.ts';
import { kclOwnerAdoptionReceiptKey } from '../../src/lib/kclOwnerAdoption.ts';
import { readKclShiori, writeKclShiori } from '../../src/lib/kclShioriStore.ts';
import { projectKclShiori } from '../../src/lib/kclShioriProjection.ts';
import { workspaceCoverStore } from '../../src/features/shiori/covers/store.ts';
import { readRegistry } from '../../src/features/shiori/covers/workflow.ts';
import { PREFIX, REGISTRY_PATH, STYLE_VERSION, coverInputSha, coverVisibilitySha, displaySha, projectCoverBook, revisionId, sha256 } from '../../src/features/shiori/covers/core.ts';
import { readKaori, writeKaori } from '../../src/features/kaori/lib/store.ts';
import { makeKaoriQAFixture } from '../../src/features/kaori/lib/qaFixture.ts';
import { projectKclKaori } from '../../src/lib/kclKaoriProjection.ts';
import { readKclPoseCatalogue, saveKclPoseCatalogue } from '../../src/lib/kclYasuragiCatalogue.ts';
import { saveKclPoseImageAsset } from '../../src/lib/kclYasuragiImages.ts';
import { savePracticeV2Draft } from '../../src/features/yasuragi/lib/practice-v2-draft-store.ts';
import { selectAcceptedV2 } from '../../src/lib/kclYasuragiAccepted.ts';
import { readKclV2Inventory } from '../../src/lib/kclYasuragiInventory.ts';
import { acceptKclV2Practice, readKclV2Acceptance } from '../../src/lib/kclYasuragiAcceptance.ts';
import { projectKclYasuragi } from '../../src/lib/kclYasuragiProjection.ts';

const sha = value => createHash('sha256').update(value).digest('hex');
const backup = process.env.KCL_TEST_BACKUP_DIR;
const receiptPath = process.env.KCL_TEST_RECEIPT_PATH;

test('restored real workspace supports later native content without publishing test data',
  { skip: !backup || !receiptPath }, async () => {
  const parent = await mkdtemp(join(tmpdir(), 'kcl-restored-followup-'));
  const root = join(parent, 'workspace');
  const names = ['KCL_LOCAL_MODE', 'KCL_WORKSPACE_DIR', 'KCL_OWNER_ADOPTION_PUBLIC_KEY', 'KCL_OWNER_ADOPTION_REPORT_SHA', 'KCL_OWNER_ADOPTION_BACKUP_SHA'];
  const old = Object.fromEntries(names.map(name => [name, process.env[name]]));
  try {
    const restored = await restoreKclWorkspaceBackup(backup, root);
    assert.equal(restored.files.length, 79);
    const original = JSON.parse(await readFile(receiptPath, 'utf8'));
    // Test-only key: this temporary clone is never trusted by the real launcher or remote.
    const { privateKey, publicKey } = generateKeyPairSync('ed25519');
    const planSha = sha(JSON.stringify(original.plan));
    await fileWorkspace(root).create(kclOwnerAdoptionReceiptKey, Buffer.from(JSON.stringify({
      ...original, planSha, signature: sign(null, Buffer.from(planSha), privateKey).toString('base64') })));
    process.env.KCL_LOCAL_MODE = '1'; process.env.KCL_WORKSPACE_DIR = root;
    process.env.KCL_OWNER_ADOPTION_PUBLIC_KEY = publicKey.export({ type: 'spki', format: 'pem' });
    process.env.KCL_OWNER_ADOPTION_REPORT_SHA = original.plan.originalReportSha;
    process.env.KCL_OWNER_ADOPTION_BACKUP_SHA = original.plan.workspaceBackupSha;

    const shiori = await readKclShiori(root);
    const edited = structuredClone(shiori.library);
    edited.books[0].summary_short = `${edited.books[0].summary_short} Helyi elfogadási próba.`;
    await writeKclShiori(root, shiori, edited);
    const coverStore = workspaceCoverStore(root);
    const { registry, etag } = await readRegistry(coverStore);
    const { book, display } = projectCoverBook(edited.books[0]);
    const composed = Buffer.from('isolated-test-cover'), thumbnail = Buffer.from('isolated-test-thumb');
    const immutable = { bookId: book.id, artworkSha: 'e'.repeat(64), coverInputSha: coverInputSha(book, display),
      displaySha: displaySha(display), visibilitySha: coverVisibilitySha(book, display), layout: 'B',
      palette: 'deep_petrol_gold', styleVersion: STYLE_VERSION, rendererVersion: 'test-v1' };
    const id = revisionId(immutable);
    registry.revisions[id] = { ...immutable, revisionId: id, status: 'active', parentRevision: null,
      sourceExportId: 'fixture', createdAt: new Date().toISOString(), assets: { master: 'e'.repeat(64),
        composed: sha256(composed), preview: 'f'.repeat(64), thumbnail: sha256(thumbnail) } };
    registry.activeRevisionByBook[book.id] = id;
    await coverStore.cas(REGISTRY_PATH, etag, Buffer.from(JSON.stringify(registry)));
    await coverStore.create(`${PREFIX}assets/composed/${sha256(composed)}.png`, composed);
    await coverStore.create(`${PREFIX}assets/thumbnail/${sha256(thumbnail)}.webp`, thumbnail);
    const shioriProjection = await projectKclShiori(root);
    assert.equal(shioriProjection.readyForRelease, true);
    assert.equal(shioriProjection.covers.length, 1);

    const kaori = await readKaori();
    const f = makeKaoriQAFixture(1);
    const meta = { revision: 1, editorialStatus: 'approved', sourceRefs: [], requiresExpertReview: false };
    const groups = {
      ingredients: f.ingredients.map(({ gramsPerLevelTeaspoon, ...row }) => ({ ...row, ...meta, identityVerified: true })),
      methods: f.methods.map(row => ({ ...row, ...meta, riskClass: 'standard' })),
      teas: f.teas.map(({ visual, ...row }) => ({ ...row, ...meta })),
      preparationProfiles: f.preparationProfiles.map(row => ({ ...row, ...meta })),
    };
    await writeKaori(kaori, { ...kaori.catalog, editorial: structuredClone(groups), published: groups }, { teas: 1 });
    const kaoriProjection = await projectKclKaori(root);
    assert.equal(kaoriProjection.readyForRelease, true);
    assert.equal(kaoriProjection.counts.teas, 1);

    const catalogue = await readKclPoseCatalogue();
    const published = catalogue.poses.filter(p => p.status === 'active' && p.content_status === 'published');
    const pose = published[0], alternative = published[1];
    const script = { format: 'yasuragi.practice.v2', status: 'draft', version: '2.0-test',
      practiceId: 'restored_followup', title: 'Izolált próbagyakorlás', locale: 'hu-HU',
      catalogue: { summaryShort: 'Izolált ellenőrzés.', intensity: 'gentle', primaryTimeOfDay: 'evening', equipmentKeys: [] },
      entry: { type: 'direct', nextNodeId: 'begin' }, endNodeId: 'END',
      nodes: [{ id: 'begin', type: 'hold', name: 'Kezdés', poseId: pose.id, alternatives: [alternative.id],
        timing: { mode: 'fixed', durationSec: 60 }, guidance: { t: { full: 'Lassan mozogj.', mini: 'Lassan.' }, cues: [] }, nextNodeId: 'END' }] };
    const draft = await savePracticeV2Draft(script);
    await selectAcceptedV2(null, draft.draftId, draft.sha256);
    const inventory = await readKclV2Inventory(script.practiceId);
    const accepted = await acceptKclV2Practice(script.practiceId, null,
      { fullPreviewChecked: true, miniPreviewChecked: true, ownerAccepted: true }, process.cwd(), inventory.inventorySha);
    assert.equal(accepted.readyForRelease, true);
    const image = await saveKclPoseImageAsset(await sharp({ create: { width: 64, height: 64, channels: 4, background: '#dddddd' } }).png().toBuffer(), 'png');
    await saveKclPoseCatalogue(catalogue.sha, catalogue.poses.map(p => p.id === pose.id ?
      { ...p, mannequin_angled: { ...p.mannequin_angled, status: 'verified', asset_ref: image.url } } : p));
    assert.equal((await readKclV2Acceptance(script.practiceId)).current, true);
    const yasuragi = await projectKclYasuragi();
    assert.equal(yasuragi.readyForRelease, true);
    assert.equal(yasuragi.counts.practices, 1);
    assert.equal(yasuragi.counts.cataloguePoses, 70);
    assert.equal(JSON.parse(yasuragi.files.find(file => file.path === 'data/content/yasuragi/poses.json').bytes).poses.length, 70);
    process.stdout.write('Restored workspace follow-up verified: one book edit, cover, tea, practice and compatible image replacement.\n');
  } finally {
    for (const name of names) if (old[name] === undefined) delete process.env[name]; else process.env[name] = old[name];
    await rm(parent, { recursive: true, force: true });
  }
});
