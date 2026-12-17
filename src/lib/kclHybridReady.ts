import { HYBRID_MAX_DEPENDENCY_NODES, HYBRID_MAX_GRAPH_DEPTH, hybridIdentityKey, parseHybridRevision,
  type HybridDependency, type HybridRevision } from "./kclHybridRevision";
import type { HybridWorkspace } from "./kclHybridWorkspace";

export type PublishedHybridVerifier = (dependency: HybridDependency) => Promise<boolean>;

/** Fail-closed exact resource check before any mutable head can point at an upsert. */
export async function assertHybridRevisionReady(workspace: HybridWorkspace, root: HybridRevision,
  verifyPublished: PublishedHybridVerifier): Promise<void> {
  const active = new Set<string>(), done = new Set<string>();
  async function visit(input: HybridRevision, depth: number): Promise<void> {
    const revision = parseHybridRevision(input);
    const key = `${hybridIdentityKey(revision)}:${revision.revisionId}`;
    if (depth > HYBRID_MAX_GRAPH_DEPTH || done.size + active.size >= HYBRID_MAX_DEPENDENCY_NODES)
      throw new Error("Hybrid readiness graph limit");
    if (active.has(key)) throw new Error("Hybrid readiness dependency cycle");
    if (done.has(key)) return;
    active.add(key);
    if (revision.operation === "upsert") {
      if (!await workspace.readPayload(revision)) throw new Error("Hybrid head payload missing");
      for (const asset of revision.assets) {
        const bytes = await workspace.readAsset(asset.sha256);
        if (!bytes || bytes.length !== asset.byteLength) throw new Error("Hybrid head asset missing");
      }
      for (const dependency of revision.dependencies) {
        if (dependency.source === "published") {
          if (!await verifyPublished(dependency)) throw new Error("Hybrid published dependency unverified");
        } else {
          const exact = await workspace.readRevision(dependency.target, dependency.revisionId!);
          if (!exact || exact.revisionId !== dependency.revisionId) throw new Error("Hybrid revision dependency missing");
          await visit(exact, depth + 1);
        }
      }
    }
    active.delete(key); done.add(key);
  }
  await visit(root, 0);
}
