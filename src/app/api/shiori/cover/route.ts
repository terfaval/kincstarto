import { coverEnabled, serverCoverStore } from "@/features/shiori/covers/store";
import { readPublicCoverCatalog } from "@/features/shiori/covers/server";
import { legacyVisibilityByRevision, readRegistry } from "@/features/shiori/covers/workflow";
import { SHA } from "@/features/shiori/covers/core";
import { resolvePublicCover } from "@/features/shiori/covers/public";
import { resolveRepoShioriCover } from "@/lib/kclShioriRepo";
import { kclSourceMode } from "@/lib/kclWorkspace";
import { isAdminRequest } from "@/lib/adminAuth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store, max-age=0", "X-Content-Type-Options": "nosniff" };
export async function GET(request: Request) {
  const mode = kclSourceMode("shiori");
  if (mode === "local" && !(await isAdminRequest())) return new Response(null, { status: 401, headers });
  if (!coverEnabled()) return new Response(null, { status: 404, headers });
  const url = new URL(request.url), params = url.searchParams;
  if ([...params.keys()].some(k => !["bookId", "revisionId", "size"].includes(k)) || params.size !== 3) return new Response(null, { status: 404, headers });
  const bookId = params.get("bookId") ?? "", revisionId = params.get("revisionId") ?? "", size = params.get("size") ?? "";
  if (!bookId || bookId.length > 160 || !SHA.test(revisionId) || !["cover", "thumbnail"].includes(size)) return new Response(null, { status: 404, headers });
  try {
    if (mode === "repo") {
      const asset = await resolveRepoShioriCover(process.cwd(), bookId, revisionId, size as "cover" | "thumbnail");
      if (!asset) return new Response(null, { status: 404, headers });
      return new Response(Uint8Array.from(asset.bytes), { headers: { ...headers, "Content-Type": asset.contentType, "Content-Length": String(asset.bytes.length) } });
    }
    const live = await readPublicCoverCatalog(), store = serverCoverStore();
    const { registry } = await readRegistry(store);
    const asset = await resolvePublicCover(store, live, registry, bookId, revisionId, size as "cover" | "thumbnail", await legacyVisibilityByRevision(store, registry, { bookId, revisionId }));
    if (!asset) return new Response(null, { status: 404, headers });
    return new Response(Uint8Array.from(asset.bytes), { headers: { ...headers, "Content-Type": asset.contentType, "Content-Length": String(asset.bytes.length) } });
  } catch (error) {
    console.error("[shiori-cover-public]", error instanceof Error ? error.name : "unknown");
    return new Response(null, { status: 503, headers });
  }
}
