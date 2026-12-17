import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/adminAuth";
import { kclLocalRoot } from "@/lib/kclWorkspace";
import { readPracticeV2Draft } from "@/features/yasuragi/lib/practice-v2-draft-store";
import { hybridSha } from "@/lib/kclHybridRevision";
import { localHybridWorkspace } from "@/lib/kclHybridWorkspace";
import { readKclPublishedYasuragiSnapshot, kclPublishedYasuragiVerifier } from "@/lib/kclHybridPublishedYasuragi";
import { importHybridYasuragiPracticeResult, readHybridYasuragiPracticeSnapshot } from "@/lib/kclHybridYasuragiPractice";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const HEADERS = { "Cache-Control": "private, no-store, max-age=0", "X-Content-Type-Options": "nosniff" };
const reply = (value: unknown, status = 200) => NextResponse.json(value, { status, headers: HEADERS });
const DRAFT = /^[0-9]{13}-[0-9a-f-]{36}\.json$/;
const SHA = /^[a-f0-9]{64}$/;

/** Explicit local adoption of an existing native immutable draft; never publishes or uploads. */
export async function POST(request: Request) {
  const denied = await requireAdmin(request);
  if (denied) return denied;
  const root = kclLocalRoot();
  if (!root || process.env.KCL_HYBRID_LOCAL_IMPORT_ENABLED !== "1") return reply({ error: "A helyi HYB átvétel nincs engedélyezve." }, 404);
  const length = request.headers.get("content-length");
  if (length && (!Number.isFinite(Number(length)) || Number(length) > 1024)) return reply({ error: "Túl nagy kérés." }, 413);
  let input: unknown;
  try {
    const raw = await request.text();
    if (Buffer.byteLength(raw, "utf8") > 1024) return reply({ error: "Túl nagy kérés." }, 413);
    input = JSON.parse(raw);
  } catch { return reply({ error: "Hibás JSON-kérés." }, 400); }
  if (!input || typeof input !== "object" || Array.isArray(input) ||
    Object.keys(input).sort().join("|") !== "draftId|expectedSha256") return reply({ error: "Hibás átvételi kérés." }, 400);
  const body = input as Record<string, unknown>;
  if (typeof body.draftId !== "string" || !DRAFT.test(body.draftId) ||
    typeof body.expectedSha256 !== "string" || !SHA.test(body.expectedSha256))
    return reply({ error: "Hibás tervezetazonosító vagy hash." }, 400);
  try {
    const draft = await readPracticeV2Draft(body.draftId);
    if (!draft) return reply({ error: "A natív tervezet nem található." }, 404);
    if (draft.sha256 !== body.expectedSha256) return reply({ error: "A natív tervezet megváltozott." }, 409);
    // The native draft contract hashes JSON.stringify(script); these are its exact content bytes.
    const payload = Buffer.from(JSON.stringify(draft.script), "utf8");
    if (hybridSha(payload) !== draft.sha256) return reply({ error: "A natív tervezet hash-e eltér." }, 409);
    const published = await readKclPublishedYasuragiSnapshot();
    const verifier = kclPublishedYasuragiVerifier(published);
    const workspace = localHybridWorkspace(root, process.cwd(), verifier);
    const saved = await importHybridYasuragiPracticeResult(payload, published, workspace, new Date().toISOString());
    const exact = await readHybridYasuragiPracticeSnapshot(draft.script.practiceId, workspace, verifier);
    if (!exact || exact.revisionId !== saved.revisionId || hybridSha(exact.payload) !== draft.sha256)
      throw new Error("Hybrid adoption readback uncertain");
    return reply({ ok: true, contentId: draft.script.practiceId, revisionId: saved.revisionId,
      payloadSha256: draft.sha256, previewHref: `/admin/yasuragi/practices/v2/preview/hybrid/${encodeURIComponent(draft.script.practiceId)}?source=local` }, 201);
  } catch {
    return reply({ error: "A HYB átvétel vagy readback nem igazolható. Ellenőrizd a helyi munkatárat; ne ismételd automatikusan." }, 503);
  }
}
