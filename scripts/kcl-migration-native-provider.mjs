/** Native read-only adapters. Imported only by the explicit operator export CLI. */
import { verifyShioriRegistrySnapshot, verifyYasuragiDraftSnapshot } from './kcl-migration-native-consistency.mjs';
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

async function shiori() {
  const [{ readSpiritJsonBlob }, { publicShioriJson }, { blobCoverStore }, cover] = await Promise.all([
    import('../src/lib/spiritJsonBlob.ts'), import('../src/lib/shioriPrivateState.ts'),
    import('../src/features/shiori/covers/store.ts'),
    import('../src/features/shiori/covers/workflow.ts')]);
  const live = await readSpiritJsonBlob();
  if (!live.schemaCompatible) throw new Error('Shiori source schema incompatible');
  const store = blobCoverStore();
  let registry, etag;
  try { ({ registry, etag } = await cover.readRegistry(store)); }
  catch (error) {
    if (!(error instanceof cover.RegistryNotInitialized)) throw error;
    registry = (await import('../src/features/shiori/covers/core.ts')).emptyRegistry(); etag = null;
  }
  const { PREFIX } = await import('../src/features/shiori/covers/core.ts');
  const roles = { master: 'master', composed: 'composed', preview: 'preview', thumbnail: 'thumbnail', importedPreview: 'imported-preview' };
  const objects = {};
  for (const revision of Object.values(registry.revisions)) {
    const ledger = `${PREFIX}exports/${revision.sourceExportId}.json`;
    const paths = [ledger, ...Object.entries(revision.assets).map(([role, hash]) =>
      `${PREFIX}assets/${roles[role]}/${hash}.${role === 'preview' || role === 'thumbnail' || role === 'importedPreview' ? 'webp' : 'png'}`)];
    for (const path of paths) {
      if (objects[path]) continue;
      const read = await store.read(path);
      if (!read) throw new Error('Shiori native cover dependency missing');
      objects[path] = read.bytes;
    }
  }
  return { source: { format: 'kcl.shiori.cover-export.v1', library: JSON.parse(publicShioriJson(live.library)), registry }, objects,
    verify: async () => {
      const again = await readSpiritJsonBlob();
      if (again.sha256 !== live.sha256 || again.etag !== live.etag) throw new Error('Shiori catalogue changed during export');
      await verifyShioriRegistrySnapshot(etag, () => cover.readRegistry(store), cover.RegistryNotInitialized);
    } };
}

async function kaori() {
  const { readKaori } = await import('../src/features/kaori/lib/store.ts');
  const before = await readKaori();
  return { source: before.catalog, objects: {}, verify: async () => {
    const after = await readKaori();
    if (after.sha !== before.sha || after.etag !== before.etag) throw new Error('Kaori catalogue changed during export');
  } };
}

async function publicImage(ref) {
  const url = new URL(ref);
  const allowed = (process.env.KCL_MIGRATION_IMAGE_ORIGINS ?? '').split(',').map(x => x.trim()).filter(Boolean);
  if (url.protocol !== 'https:' || !allowed.includes(url.origin) || url.username || url.password || url.search || url.hash)
    throw new Error('Unapproved native image origin');
  const response = await fetch(url, { redirect: 'error', cache: 'no-store' });
  if (!response.ok || Number(response.headers.get('content-length') ?? 0) > 20_000_000)
    throw new Error('Native image unavailable or too large');
  const bytes = Buffer.from(await response.arrayBuffer());
  if (!bytes.length || bytes.length > 20_000_000) throw new Error('Native image invalid');
  return bytes;
}

async function yasuragi() {
  const [releases, drafts, yogi, equipment] = await Promise.all([
    import('../src/features/yasuragi/lib/practice-release-store.ts'),
    import('../src/features/yasuragi/lib/practice-v2-draft-store.ts'),
    import('../src/lib/yogiKnowledgeStore.ts'), import('../src/lib/kclEquipmentStore.ts')]);
  const active = await releases.listActivePublicReleases();
  const draftRows = [];
  let cursor = null;
  const seen = new Set();
  do {
    const page = await drafts.listPracticeV2Drafts(cursor);
    for (const summary of page.items) {
      if (seen.has(summary.draftId)) throw new Error('Duplicate v2 draft in source');
      seen.add(summary.draftId);
      const row = await drafts.readPracticeV2Draft(summary.draftId);
      if (!row || row.sha256 !== summary.sha256) throw new Error('V2 draft changed during export');
      draftRows.push(row);
    }
    cursor = page.nextCursor;
    if (draftRows.length > 500) throw new Error('Too many v2 drafts');
  } while (cursor);
  const poseSnapshot = await yogi.getYogiKnowledgeStore().readRawPoseSnapshot();
  const equipmentSnapshot = await equipment.readEquipmentCatalogue();
  // The legacy v2 draft store has no independent owner acceptance record. Never infer one from a draft.
  const source = { format: 'kcl.yasuragi.full-source.v1',
    v1: { releases: active, expectedActiveIds: active.map(row => row.practiceId).sort() },
    v2: { drafts: draftRows, accepted: [], expectedActiveIds: [], poses: poseSnapshot.poses,
      equipment: equipmentSnapshot.catalogue } };
  const objects = {};
  for (const ref of new Set(active.flatMap(row => Object.values(row.poses).map(pose => pose.imageUrl))))
    objects[ref] = await publicImage(ref);
  return { source, objects, verify: async () => {
    const [laterReleases, laterPoses, laterEquipment] = await Promise.all([
      releases.listActivePublicReleases(), yogi.getYogiKnowledgeStore().readRawPoseSnapshot(), equipment.readEquipmentCatalogue()]);
    if (!same(laterReleases, active) || laterPoses.revision !== poseSnapshot.revision ||
        laterEquipment.revision !== equipmentSnapshot.revision) throw new Error('Yasuragi source changed during export');
    const revisions = []; let next = null;
    do { const page = await drafts.listPracticeV2Drafts(next);
      revisions.push(...page.items.map(row => ({ draftId: row.draftId, sha256: row.sha256 })));
      next = page.nextCursor; }
    while (next);
    verifyYasuragiDraftSnapshot(draftRows, revisions);
  } };
}

export const nativeKclMigrationProvider = { read: async module => {
  if (module === 'shiori') return shiori();
  if (module === 'kaori') return kaori();
  if (module === 'yasuragi') return yasuragi();
  throw new Error('Unsupported native module');
} };
