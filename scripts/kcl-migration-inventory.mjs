/** Offline, read-only fixture inventory. Real source identity requires a separate trusted auditor. */
import { readFile, realpath } from 'node:fs/promises';
import { dirname, relative, resolve, sep } from 'node:path';
import { deriveShioriEvidenceBody } from '../src/lib/kclShioriStore.ts';
import { deriveKaoriEvidenceBody } from '../src/features/kaori/lib/store.ts';
import { deriveKclV1EvidenceBody } from '../src/lib/kclYasuragiV1.ts';
import { assertKclEvidenceBody } from '../src/lib/kclMigrationEvidence.ts';

const [module, sourcePath, sourceKind, sourceIdentity, sourceRevision, extra] = process.argv.slice(2);
if (extra !== undefined || !['shiori', 'kaori', 'yasuragi'].includes(module) ||
    !sourcePath || !sourceIdentity || !sourceRevision || sourceKind !== 'fixture') {
  process.stderr.write('KCL offline inventory accepts only fixture source; operator-live is not-releasable without a trusted auditor.\n');
  process.exitCode = 2;
} else try {
  const file = resolve(sourcePath);
  const bytes = await readFile(file);
  if (bytes.length > 10_000_000) throw new Error('Source export exceeds bound');
  const source = JSON.parse(bytes.toString('utf8'));
  let body;
  if (module === 'shiori') body = deriveShioriEvidenceBody(source, 'fixture', sourceIdentity, sourceRevision);
  else if (module === 'kaori') body = deriveKaoriEvidenceBody(source, 'fixture', sourceIdentity, sourceRevision);
  else {
    if (!source || typeof source !== 'object' || Array.isArray(source) ||
        Object.keys(source).sort().join('|') !== 'expectedActiveIds|imageFiles|releases' ||
        !source.imageFiles || typeof source.imageFiles !== 'object' || Array.isArray(source.imageFiles))
      throw new Error('Invalid offline Yasuragi bundle');
    const base = await realpath(dirname(file));
    const images = {};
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
    body = await deriveKclV1EvidenceBody(source.releases, source.expectedActiveIds, images, 'fixture', sourceIdentity, sourceRevision);
  }
  assertKclEvidenceBody(body);
  process.stdout.write(`${JSON.stringify({ format: 'kcl.migration-inventory.v1', body, releaseEligible: false })}\n`);
} catch {
  process.stderr.write('KCL offline inventory invalid or incomplete; no output produced.\n');
  process.exitCode = 1;
}
