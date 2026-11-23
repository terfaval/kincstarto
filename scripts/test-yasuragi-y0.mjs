import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import * as releaseCore from '../src/features/yasuragi/lib/practice-release-core.ts';
import * as history from '../src/features/yasuragi/lib/practice-history.ts';
import {
  assertYasuragiPrivateBlobIsolation,
  assertYasuragiPublicationBlobIsolation,
} from '../src/features/yasuragi/lib/practice-blob-isolation.ts';

const root = resolve(import.meta.dirname, '..');
const require = createRequire(import.meta.url);
const ts = require('typescript');
const ENV_KEYS = [
  'YASURAGI_PUBLICATION_BLOB_TOKEN', 'YASURAGI_PRIVATE_BLOB_READ_WRITE_TOKEN',
  'YASURAGI_PRIVATE_BLOB_TOKEN', 'BLOB_READ_WRITE_TOKEN',
  'SHIORI_PRIVATE_BLOB_READ_WRITE_TOKEN', 'SHIORI_PRIVATE_BLOB_TOKEN',
  'KAORI_PRIVATE_BLOB_READ_WRITE_TOKEN',
];
const privateId = '1700000000000-123e4567-e89b-12d3-a456-426614174000.json';
const fakeBlob = {
  async get() { throw new Error('Y0 guard failed: Blob.get was reached'); },
  async list() { throw new Error('Y0 guard failed: Blob.list was reached'); },
  async put() { throw new Error('Y0 guard failed: Blob.put was reached'); },
  async head() { throw new Error('Y0 guard failed: Blob.head was reached'); },
  BlobNotFoundError: class extends Error {},
  BlobPreconditionFailedError: class extends Error {},
};

function compiledServerModule(path) {
  const raw = readFileSync(join(root, path), 'utf8');
  const compiled = ts.transpileModule(raw, { compilerOptions: {
    target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS,
  } }).outputText;
  const mod = { exports: {} };
  const localRequire = (name) => name === 'server-only' ? {}
    : name === '@vercel/blob' ? fakeBlob
    : name === './practice-blob-isolation' ? {
      assertYasuragiPrivateBlobIsolation, assertYasuragiPublicationBlobIsolation,
    }
    : name === './practice-release-core' ? releaseCore
    : name === './practice-history' ? history
    : name === './practice-publication' ? { YASURAGI_REVIEW_FORMAT: 'yasuragi.practice-review.v1' }
    : require(name);
  new Function('require', 'module', 'exports', compiled)(localRequire, mod, mod.exports);
  return mod.exports;
}

async function withIsolatedEnv(values, fn) {
  const previous = new Map(ENV_KEYS.map((key) => [key, process.env[key]]));
  try {
    for (const key of ENV_KEYS) delete process.env[key];
    for (const [key, value] of Object.entries(values)) process.env[key] = value;
    await fn();
  } finally {
    for (const [key, value] of previous) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

// These are intentionally fabricated credentials, never live tokens.
const token = (store, secret) => `vercel_blob_rw_${store}_${secret}`;
const privateStore = token('StoreAbcd1234', 'private-secret');
const publicationSameStore = token('StoreAbcd1234', 'publication-secret');
const publicationOtherStore = token('StoreWxyz5678', 'publication-secret');

const releases = compiledServerModule('src/features/yasuragi/lib/practice-release-store.ts');
const drafts = compiledServerModule('src/features/yasuragi/lib/practice-draft-store.ts');
const approvals = compiledServerModule('src/features/yasuragi/lib/practice-approval-store.ts');

// No test here may call Blob or write any persistent file.
test('Y0: release refuses active Yasuragi private store, by credential and by store ID', async () => {
  await withIsolatedEnv({
    YASURAGI_PUBLICATION_BLOB_TOKEN: privateStore,
    YASURAGI_PRIVATE_BLOB_READ_WRITE_TOKEN: privateStore,
  }, async () => assert.rejects(releases.listPublicPractices(), /Blob-tároló/));
  await withIsolatedEnv({
    YASURAGI_PUBLICATION_BLOB_TOKEN: publicationSameStore,
    YASURAGI_PRIVATE_BLOB_READ_WRITE_TOKEN: privateStore,
  }, async () => assert.rejects(releases.listPublicPractices(), /Blob-tároló/));
  await withIsolatedEnv({
    YASURAGI_PUBLICATION_BLOB_TOKEN: publicationSameStore,
    YASURAGI_PRIVATE_BLOB_TOKEN: privateStore,
  }, async () => assert.rejects(releases.listPublicPractices(), /Blob-tároló/));
});

test('Y0: private draft and editorial receipts reject publication store collisions', async () => {
  await withIsolatedEnv({
    YASURAGI_PUBLICATION_BLOB_TOKEN: publicationSameStore,
    YASURAGI_PRIVATE_BLOB_READ_WRITE_TOKEN: privateStore,
  }, async () => {
    await assert.rejects(drafts.readPracticeDraft(privateId), /Blob-tároló/);
    await assert.rejects(approvals.listReviewReceipts(privateId), /Blob-tároló/);
  });
});

test('Y0: all Yasuragi stores reject currently named shared Shiori, Kaori and public stores', async () => {
  for (const key of ['BLOB_READ_WRITE_TOKEN', 'SHIORI_PRIVATE_BLOB_READ_WRITE_TOKEN',
    'SHIORI_PRIVATE_BLOB_TOKEN', 'KAORI_PRIVATE_BLOB_READ_WRITE_TOKEN']) {
    await withIsolatedEnv({
      YASURAGI_PUBLICATION_BLOB_TOKEN: publicationSameStore,
      [key]: privateStore,
    }, async () => {
      // This case tests a second token to the same store, not just literal equality.
      const sameId = token('StoreAbcd1234', 'public-other-secret');
      process.env[key] = sameId;
      await assert.rejects(releases.listPublicPractices(), /Blob-tároló/);
      assert.throws(() => assertYasuragiPublicationBlobIsolation(publicationSameStore), /Blob-tároló/);
    });
    await withIsolatedEnv({
      YASURAGI_PRIVATE_BLOB_READ_WRITE_TOKEN: privateStore,
      [key]: privateStore,
    }, async () => {
      await assert.rejects(drafts.readPracticeDraft(privateId), /Blob-tároló/);
      await assert.rejects(approvals.listReviewReceipts(privateId), /Blob-tároló/);
    });
  }
});

test('Y0: distinct stores pass guards; no operation falls back to a shared token', async () => {
  await withIsolatedEnv({
    YASURAGI_PRIVATE_BLOB_READ_WRITE_TOKEN: privateStore,
    YASURAGI_PUBLICATION_BLOB_TOKEN: publicationOtherStore,
    BLOB_READ_WRITE_TOKEN: token('StorePub12345', 'public-secret'),
    SHIORI_PRIVATE_BLOB_READ_WRITE_TOKEN: token('StoreShio1234', 'shiori-secret'),
    KAORI_PRIVATE_BLOB_READ_WRITE_TOKEN: token('StoreKaor1234', 'kaori-secret'),
  }, async () => {
    assert.doesNotThrow(() => assertYasuragiPrivateBlobIsolation(privateStore));
    assert.doesNotThrow(() => assertYasuragiPublicationBlobIsolation(publicationOtherStore));
    // These call paths must reach only a deliberately failing mock Blob adapter.
    await assert.rejects(releases.listPublicPractices(), /Blob\.list was reached/);
    await assert.rejects(drafts.readPracticeDraft(privateId), /Blob\.get was reached/);
    await assert.rejects(approvals.listReviewReceipts(privateId), /Blob\.list was reached/);
  });
});
