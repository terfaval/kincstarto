/**
 * Y0: prevent Yasuragi stores from using a public or another module's Blob store.
 * Compare both literal tokens and their store IDs: separate credentials can still
 * grant access to the same store. Never print or serialize the token values.
 *
 * Unknown token formats cannot be compared by store ID; operations still reject
 * literal collisions. Their deployment-level isolation needs a separate preflight.
 */
const OTHER_STORE_KEYS = [
  "BLOB_READ_WRITE_TOKEN",
  "SHIORI_PRIVATE_BLOB_READ_WRITE_TOKEN",
  "SHIORI_PRIVATE_BLOB_TOKEN",
  "KAORI_PRIVATE_BLOB_READ_WRITE_TOKEN",
] as const;

function blobStoreId(token: string): string | null {
  const match = /^vercel_blob_rw_([A-Za-z0-9-]{8,128})_.+$/u.exec(token);
  return match?.[1] ?? null;
}

function assertDistinct(token: string, otherKeys: readonly string[]): void {
  const ourStore = blobStoreId(token);
  for (const key of otherKeys) {
    const other = process.env[key];
    if (!other) continue;
    if (other === token || (ourStore && ourStore === blobStoreId(other))) {
      throw new Error("A Yasuragi Blob-tároló nem lehet azonos másik modul vagy kiadási szerep tárolójával.");
    }
  }
}

/** Drafts and editorial receipts intentionally share the same private store. */
export function assertYasuragiPrivateBlobIsolation(token: string): void {
  assertDistinct(token, [...OTHER_STORE_KEYS, "YASURAGI_PUBLICATION_BLOB_TOKEN"]);
}

/** Publication requires a separate store from all drafts and editorial receipts. */
export function assertYasuragiPublicationBlobIsolation(token: string): void {
  assertDistinct(token, [
    ...OTHER_STORE_KEYS,
    "YASURAGI_PRIVATE_BLOB_READ_WRITE_TOKEN",
    "YASURAGI_PRIVATE_BLOB_TOKEN", // legacy deployment setting, if present
  ]);
}
