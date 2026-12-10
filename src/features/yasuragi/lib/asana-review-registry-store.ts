import "server-only";
import { kclLocalRoot } from "@/lib/kclWorkspace";
import { kclYasuragiRegistry } from "@/lib/kclYasuragiRegistry";
import { join } from "node:path";
import { BlobNotFoundError, BlobPreconditionFailedError, get, head, put } from "@vercel/blob";
import { assertYasuragiPrivateBlobIsolation } from "./practice-blob-isolation";
import { FamilyRegistryConflict, FamilyRegistrySaveUncertain, localFamilyRegistryBackend, type RegistryBackend } from "./pose-family-registry";

import { QA_REGISTRY_MAX_BYTES } from "./asana-review-persistence";

const PATH = "yasuragi/asana-review-registry/current-v1.json";
const LOCAL = join(process.cwd(), "private", "yasuragi-asana-review", "current-v1.json");
/** Reuse the existing private Yasuragi store, never public/pose/publication storage. */
export function getAsanaReviewRegistryBackend(): RegistryBackend {
  const root = kclLocalRoot();
  if (root) return kclYasuragiRegistry(root, "yasuragi/asana-review-registry/current-v1.json", QA_REGISTRY_MAX_BYTES);
  const token = process.env.YASURAGI_PRIVATE_BLOB_READ_WRITE_TOKEN;
  if (!token) {
    if (process.env.NODE_ENV === "production") throw new Error("A privát Yasuragi-tároló nincs konfigurálva.");
    return localFamilyRegistryBackend(LOCAL);
  }
  assertYasuragiPrivateBlobIsolation(token);
  async function read() {
    let info: Awaited<ReturnType<typeof head>>;
    try { info = await head(PATH, { token }); }
    catch (cause) { if (cause instanceof BlobNotFoundError) return null; throw cause; }
    if (info.size > QA_REGISTRY_MAX_BYTES) throw new Error("Túlméretezett privát QA-tároló.");
    const result = await get(PATH, { token, access: "private", useCache: false });
    if (!result || result.statusCode !== 200 || !result.stream || result.blob.pathname !== PATH || result.blob.etag !== info.etag) throw new Error("A privát QA-tároló nem olvasható konzisztensen.");
    const raw = await new Response(result.stream).text();
    const after = await head(PATH, { token });
    if (after.etag !== info.etag) throw new FamilyRegistryConflict();
    return { raw, version: info.etag };
  }
  return { kind: "private_blob", read, compareAndSwap: async (raw, expectedVersion) => {
    try {
      const result = await put(PATH, raw, { token, access: "private", addRandomSuffix: false,
        contentType: "application/json", cacheControlMaxAge: 60,
        ...(expectedVersion === null ? { allowOverwrite: false } : { allowOverwrite: true, ifMatch: expectedVersion }) });
      if (result.pathname !== PATH || !result.etag) throw new FamilyRegistrySaveUncertain();
      return result.etag;
    } catch (cause) {
      if (cause instanceof BlobPreconditionFailedError || [409, 412].includes((cause as { statusCode?: number }).statusCode ?? 0) || (cause instanceof Error && /already exists/i.test(cause.message))) throw new FamilyRegistryConflict();
      throw new FamilyRegistrySaveUncertain();
    }
  } };
}
