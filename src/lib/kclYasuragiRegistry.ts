import "server-only";
import { fileWorkspace } from "./kclWorkspace.ts";
import { FamilyRegistryConflict, FamilyRegistrySaveUncertain, type RegistryBackend } from "../features/yasuragi/lib/pose-family-registry.ts";

/** Keep native registry bytes and semantics, with the shared workspace CAS and backups. */
export function kclYasuragiRegistry(root: string, key: "yasuragi/pose-family-registry/current-v1.json" | "yasuragi/asana-review-registry/current-v1.json", maxBytes: number): RegistryBackend {
  const workspace = fileWorkspace(root);
  return {
    kind: "local",
    async read() {
      const value = await workspace.read(key, maxBytes);
      return value ? { raw: value.bytes.toString("utf8"), version: value.sha } : null;
    },
    async compareAndSwap(raw, expectedVersion) {
      const bytes = Buffer.from(raw, "utf8");
      if (bytes.length > maxBytes) throw new Error("Registry exceeds bound");
      const current = await workspace.read(key, maxBytes);
      if ((current?.sha ?? null) !== expectedVersion) throw new FamilyRegistryConflict();
      try {
        return (expectedVersion === null ? await workspace.create(key, bytes) : await workspace.cas(key, expectedVersion, bytes)).sha;
      } catch (error) {
        if (error instanceof Error && /revision conflict|already exists|write conflict/.test(error.message)) throw new FamilyRegistryConflict();
        throw new FamilyRegistrySaveUncertain();
      }
    },
  };
}
