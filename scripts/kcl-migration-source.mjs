/** Bounded offline source reader shared by the read-only inventory and operator import CLIs. */
import { readFile, realpath } from 'node:fs/promises';
import { dirname, relative, resolve, sep } from 'node:path';
import { deriveShioriEvidenceBody, shioriRecordInventory } from '../src/lib/kclShioriStore.ts';
import { deriveKaoriEvidenceBody, kaoriRecordInventory } from '../src/features/kaori/lib/store.ts';
import { deriveKclV1EvidenceBody, yasuragiV1RecordInventory } from '../src/lib/kclYasuragiV1.ts';
import { assertKclEvidenceBody } from '../src/lib/kclMigrationEvidence.ts';
import { shioriCoverRecordInventory, shioriFullMigrationInventory } from '../src/lib/kclShioriCoverInventory.ts';

export async function readKclMigrationSource(module, sourcePath, sourceKind, sourceIdentity, sourceRevision) {
  if (!['shiori', 'kaori', 'yasuragi'].includes(module) || !['fixture', 'operator-live'].includes(sourceKind))
    throw new Error('Unsupported migration module or source kind');
  const file = resolve(sourcePath);
  const bytes = await readFile(file);
  if (bytes.length > 10_000_000) throw new Error('Source export exceeds bound');
  const source = JSON.parse(bytes.toString('utf8'));
  let body, records, images = {}, coverObjects = null;
  if (module === 'shiori') {
    if (source?.format === 'kcl.shiori.cover-export.v1') {
      if (Object.keys(source).sort().join('|') !== 'format|library|objectFiles|registry' ||
          !source.objectFiles || typeof source.objectFiles !== 'object' || Array.isArray(source.objectFiles) ||
          Object.keys(source.objectFiles).length > 20_000) throw new Error('Invalid full Shiori source bundle');
      const base = await realpath(dirname(file));
      coverObjects = {};
      for (const [logical, name] of Object.entries(source.objectFiles)) {
        if (typeof name !== 'string' || !/^[A-Za-z0-9_./-]+$/.test(name) || name.split('/').includes('..'))
          throw new Error('Invalid Shiori cover file path');
        const path = await realpath(resolve(base, name));
        const rel = relative(base, path);
        if (!rel || rel === '..' || rel.startsWith(`..${sep}`) || rel.startsWith(sep))
          throw new Error('Shiori cover file escapes bundle');
        const bytes = await readFile(path);
        if (bytes.length > 20_000_000) throw new Error('Shiori cover file exceeds bound');
        coverObjects[logical] = bytes;
      }
      const cover = await shioriCoverRecordInventory(source.library, source.registry, coverObjects);
      const full = shioriFullMigrationInventory(source.library, cover, sourceKind, sourceIdentity, sourceRevision);
      body = full.body; records = full.records;
    } else {
      body = deriveShioriEvidenceBody(source, sourceKind, sourceIdentity, sourceRevision);
      records = shioriRecordInventory(source);
    }
  } else if (module === 'kaori') {
    body = deriveKaoriEvidenceBody(source, sourceKind, sourceIdentity, sourceRevision);
    records = kaoriRecordInventory(source);
  } else {
    if (!source || typeof source !== 'object' || Array.isArray(source) ||
        Object.keys(source).sort().join('|') !== 'expectedActiveIds|imageFiles|releases' ||
        !source.imageFiles || typeof source.imageFiles !== 'object' || Array.isArray(source.imageFiles))
      throw new Error('Invalid offline Yasuragi bundle');
    const base = await realpath(dirname(file));
    for (const [ref, name] of Object.entries(source.imageFiles)) {
      if (typeof name !== 'string' || !/^[A-Za-z0-9_./-]+$/.test(name) || name.split('/').includes('..'))
        throw new Error('Invalid offline image path');
      const path = await realpath(resolve(base, name));
      const rel = relative(base, path);
      if (!rel || rel === '..' || rel.startsWith(`..${sep}`) || rel.startsWith(sep)) throw new Error('Offline image escapes bundle');
      const image = await readFile(path);
      if (image.length > 20_000_000) throw new Error('Offline image exceeds bound');
      images[ref] = image;
    }
    body = await deriveKclV1EvidenceBody(source.releases, source.expectedActiveIds, images, sourceKind, sourceIdentity, sourceRevision);
    records = yasuragiV1RecordInventory(source.releases, source.expectedActiveIds);
  }
  assertKclEvidenceBody(body);
  return { source, images, coverObjects, body, records,
    inventory: { format: 'kcl.migration-inventory.v1', body, records, releaseEligible: false } };
}
