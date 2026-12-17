import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/adminAuth";
import { MAX_YASURAGI_COVER_BYTES, parseCoverAssetId, inspectCoverBytes } from "@/features/yasuragi/lib/practice-cover-core";
import { readPrivateYasuragiCover, savePrivateYasuragiCover } from "@/features/yasuragi/lib/practice-cover-store";
import { cloudDraftsEnabled } from "@/features/yasuragi/lib/kcl02-cloud-drafts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const HEADERS = { "Cache-Control": "private, no-store, max-age=0", "X-Content-Type-Options": "nosniff" };
const respond = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: HEADERS });

/** Private browser-only preview: no redirects, public URL or client-supplied remote image locations. */
export async function GET(request: Request) {
  const denied = await requireAdmin();
  if (denied) return denied;
  const url = new URL(request.url);
  if ([...url.searchParams.keys()].some(key => key !== "id") || url.searchParams.getAll("id").length !== 1)
    return respond({ error: "Érvénytelen borítókérés." }, 400);
  const parsed = parseCoverAssetId(url.searchParams.get("id"));
  if (!parsed) return respond({ error: "Érvénytelen borítóazonosító." }, 400);
  try {
    const result = await readPrivateYasuragiCover(parsed.assetId, "preview");
    if (!result) return respond({ error: "A privát borító nem található." }, 404);
    return new Response(new Uint8Array(result.bytes), {
      status: 200,
      headers: { ...HEADERS, "Content-Type": result.contentType, "Content-Disposition": "inline", "Content-Length": String(result.bytes.length) },
    });
  } catch {
    return respond({ error: "A privát borító jelenleg nem olvasható." }, 503);
  }
}

/** Upload a proposed image only. A separate, validated immutable draft save attaches its ID. */
export async function POST(request: Request) {
  const denied = await requireAdmin(request);
  if (denied) return denied;
  if (cloudDraftsEnabled()) return respond({ error: "Online borítóírás nem támogatott." }, 403);
  const declared = request.headers.get("content-length");
  if (declared !== null && (!Number.isSafeInteger(Number(declared)) || Number(declared) > MAX_YASURAGI_COVER_BYTES + 50_000))
    return respond({ error: "Túl nagy feltöltés." }, 413);
  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().startsWith("multipart/form-data;"))
    return respond({ error: "A feltöltés multipart/form-data formátumú legyen." }, 415);
  let file: File;
  try {
    if (!request.body) return respond({ error: "Hiányzó fájltartalom." }, 400);
    // Bound the *whole multipart body*, even if Transfer-Encoding omits Content-Length.
    const reader = request.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > MAX_YASURAGI_COVER_BYTES + 50_000) return respond({ error: "Túlméretezett feltöltés." }, 413);
        chunks.push(value);
      }
    } finally { reader.releaseLock(); }
    const raw = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) { raw.set(chunk, offset); offset += chunk.byteLength; }
    const bounded = new Request(request.url, { method: "POST", headers: { "content-type": contentType }, body: new Uint8Array(raw) });
    const form = await bounded.formData();
    if ([...form.keys()].some(key => key !== "file") || form.getAll("file").length !== 1)
      return respond({ error: "Egyetlen képfájl adható meg." }, 400);
    const candidate = form.get("file");
    if (!(candidate instanceof File)) return respond({ error: "Hiányzó képfájl." }, 400);
    file = candidate;
    if (!file.size || file.size > MAX_YASURAGI_COVER_BYTES) return respond({ error: "A kép legfeljebb 6 MB lehet." }, 413);
    if (file.type !== "image/png" && file.type !== "image/webp") return respond({ error: "Csak PNG vagy WebP fogadható el." }, 415);
  } catch { return respond({ error: "A feltöltés nem olvasható." }, 400); }
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const check = inspectCoverBytes(bytes);
    if (file.type !== check.contentType) return respond({ error: "A fájl tényleges formátuma eltér a megadottól." }, 415);
    const result = await savePrivateYasuragiCover(bytes);
    return respond({ ok: true, assetId: result.assetId, width: result.width, height: result.height,
      previewUrl: `/api/admin/yasuragi/covers?id=${result.assetId}`, publication: "not_supported" }, 201);
  } catch {
    return respond({ error: "A borító érvénytelen vagy nem menthető. A v2 tervezet nem módosult." }, 422);
  }
}
