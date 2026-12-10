import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/adminAuth";
import { fileWorkspace, kclLocalRoot } from "@/lib/kclWorkspace";
import { getYogiKnowledgeStore } from "@/lib/yogiKnowledgeStore";
import { saveKclPoseImageAsset } from "@/lib/kclYasuragiImages";
import { applyKclOfflinePoseImage, KclOfflineImageError, planKclOfflinePoseImage } from "@/lib/kclYasuragiOfflineImage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const reply = (value: unknown, status = 200) => NextResponse.json(value, { status,
  headers: { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
async function boundedForm(request: Request) {
  if (!request.body) throw new KclOfflineImageError("Invalid offline image request");
  const reader = request.body.getReader(); const chunks: Uint8Array[] = []; let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read(); if (done) break;
      size += value.byteLength;
      if (size > 4_100_000) { await reader.cancel(); throw new KclOfflineImageError("Invalid offline image request size"); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  return new Request(request.url, { method: "POST", headers: request.headers, body: Buffer.concat(chunks, size) }).formData();
}

export async function POST(request: Request) {
  const denied = await requireAdmin(request); if (denied) return denied;
  const root = kclLocalRoot(); if (!root) return reply({ error: "Csak helyi tartalommódban érhető el." }, 403);
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) return reply({ error: "Eltérő eredet." }, 403);
  if (Number(request.headers.get("content-length")) > 4_100_000) return reply({ error: "Túl nagy képexport." }, 413);
  try {
    const form = await boundedForm(request);
    if ([...form.keys()].sort().join("|") !== "expectedSha|file|format|mode|poseId|previewSha|revision|sourceRef")
      return reply({ error: "Hibás képexport-mezők." }, 400);
    const file = form.get("file");
    if (!(file instanceof File) || file.size < 1 || file.size > 4_000_000) return reply({ error: "Hibás képfájl." }, 413);
    const format = form.get("format");
    if (!(format === "png" || format === "webp") || !["image/png", "image/webp", "application/octet-stream", ""].includes(file.type))
      return reply({ error: "PNG vagy WebP szükséges." }, 415);
    const input = { poseId: String(form.get("poseId")), sourceRef: String(form.get("sourceRef")),
      revision: String(form.get("revision")), expectedSha: String(form.get("expectedSha")), format: format as "png" | "webp" };
    const bytes = Buffer.from(await file.arrayBuffer());
    const store = getYogiKnowledgeStore();
    const deps = { readSnapshot: () => store.readPoseSnapshot(),
      saveImage: async (data: Buffer, imageFormat: "png" | "webp") => (await saveKclPoseImageAsset(data, imageFormat)).url,
      saveCatalogue: (poses: Parameters<typeof store.savePoses>[0], revision: string) => store.savePoses(poses, revision) };
    return fileWorkspace(root).withYasuragiLock(async () => {
      if (form.get("mode") === "preview" && form.get("previewSha") === "")
        return reply({ preview: await planKclOfflinePoseImage(input, bytes, deps) });
      const fingerprint = form.get("previewSha");
      if (form.get("mode") !== "apply" || typeof fingerprint !== "string" || request.headers.get("X-KCL-Image-Confirmed") !== "yes")
        return reply({ error: "Előnézet és külön képi megerősítés szükséges." }, 400);
      return reply({ ok: true, ...(await applyKclOfflinePoseImage(input, bytes, fingerprint, deps)) });
    });
  } catch (error) {
    if (error instanceof KclOfflineImageError) return reply({ error: error.message }, 409);
    console.error("[kcl-offline-image]", error instanceof Error ? error.name : "unknown");
    return reply({ error: "A helyi képi átvétel eredménye nem igazolható. Ellenőrizd a póz aktuális állapotát." }, 503);
  }
}
