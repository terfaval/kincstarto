import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/adminAuth";
import { ALLOWED_PROPS } from "@/lib/yogiPropCatalog";
import { getYogiKnowledgeStore } from "@/lib/yogiKnowledgeStore";
import { buildYasuragiPosePreviews } from "@/features/yasuragi/lib/practice-library";
import { readPracticeV2Draft } from "@/features/yasuragi/lib/practice-v2-draft-store";
import { inspectPracticeV2 } from "@/features/yasuragi/lib/practice-v2-validator";
import { evaluateV2EditorialGate, v2AttestationsComplete, v2ReviewReceiptCurrent, type V2EditorialAttestations } from "@/features/yasuragi/lib/practice-v2-review";
import { latestV2ReviewReceipt, listV2ReviewReceipts, saveV2ReviewReceipt } from "@/features/yasuragi/lib/practice-v2-review-store";
import { HistoryCursorError } from "@/features/yasuragi/lib/practice-history";
import { cloudDraftsEnabled } from "@/features/yasuragi/lib/kcl02-cloud-drafts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const HEADERS = { "Cache-Control": "private, no-store, max-age=0", "X-Content-Type-Options": "nosniff" };
const respond = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: HEADERS });
const ID = /^[0-9]{13}-[0-9a-f-]{36}\.json$/;
const SHA = /^[a-f0-9]{64}$/;
const MAX_BYTES = 4096;
const publication = { status: "disabled", reason: "V2_PUBLIC_PLAYER_NOT_IMPLEMENTED" } as const;

async function state(draftId: string) {
  const draft = await readPracticeV2Draft(draftId);
  if (!draft) return null;
  // One canonical live library read: gate and hash must describe the same pose snapshot.
  const library = await getYogiKnowledgeStore().listPoses();
  const previews = buildYasuragiPosePreviews(library);
  const { report } = inspectPracticeV2(draft.script, { poses: previews, equipmentKeys: ALLOWED_PROPS });
  const gate = evaluateV2EditorialGate(draft.script, report, library, previews);
  return { draft, gate };
}

export async function GET(request: Request) {
  const denied = await requireAdmin(); if (denied) return denied;
  const url = new URL(request.url);
  const draftId = url.searchParams.get("draft") ?? "";
  if (!ID.test(draftId)) return respond({ error: "Érvénytelen v2 tervezetazonosító." }, 400);
  try {
    if (url.searchParams.get("history") === "1") {
      const draft = await readPracticeV2Draft(draftId);
      if (!draft) return respond({ error: "A v2 tervezet nem található." }, 404);
      return respond({ ok: true, ...await listV2ReviewReceipts(draftId, url.searchParams.get("cursor")), publication });
    }
    const current = await state(draftId);
    if (!current) return respond({ error: "A v2 tervezet nem található." }, 404);
    const receipt = await latestV2ReviewReceipt(draftId);
    return respond({ ok: true, gate: current.gate, draftSha256: current.draft.sha256,
      receipt, receiptCurrent: v2ReviewReceiptCurrent(current.gate, receipt, current.draft.sha256), publication });
  } catch (cause) {
    if (cause instanceof HistoryCursorError) return respond({ error: "Érvénytelen jóváhagyási előzménykurzor." }, 400);
    if (process.env.NODE_ENV !== "production") console.error("[Yasuragi Y1d-a] REVIEW_READ", cause);
    return respond({ error: "A v2 jóváhagyási állapot most nem olvasható." }, 503);
  }
}

export async function POST(request: Request) {
  const denied = await requireAdmin(request); if (denied) return denied;
  if (cloudDraftsEnabled()) return respond({ error: "Online tartalmi elfogadás nem támogatott." }, 403);
  if (Number(request.headers.get("content-length")) > MAX_BYTES) return respond({ error: "Túl nagy v2 jóváhagyási kérés." }, 413);
  let body: Record<string, unknown>;
  try {
    const raw = await request.text();
    if (Buffer.byteLength(raw, "utf8") > MAX_BYTES) return respond({ error: "Túl nagy v2 jóváhagyási kérés." }, 413);
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return respond({ error: "Hibás v2 jóváhagyási kérés." }, 400);
    body = parsed as Record<string, unknown>;
  } catch { return respond({ error: "Hibás JSON." }, 400); }
  // No publish, revoke, activation, or direct receipt import operation is defined here.
  if (Object.keys(body).sort().join("|") !== "action|attestations|draftId|expectedLibrarySha256|expectedSha256" ||
      body.action !== "signoff" || typeof body.draftId !== "string" || !ID.test(body.draftId) ||
      typeof body.expectedSha256 !== "string" || !SHA.test(body.expectedSha256) ||
      typeof body.expectedLibrarySha256 !== "string" || !SHA.test(body.expectedLibrarySha256) ||
      !body.attestations || typeof body.attestations !== "object" || Array.isArray(body.attestations) ||
      Object.keys(body.attestations).sort().join("|") !== "movementReviewed|previewChecked|scriptReviewed" ||
      !v2AttestationsComplete(body.attestations as V2EditorialAttestations))
    return respond({ error: "Mindhárom kézi jóváhagyási nyilatkozat és pontos ellenőrzőösszeg szükséges." }, 400);
  try {
    const current = await state(body.draftId);
    if (!current) return respond({ error: "A v2 tervezet nem található." }, 404);
    if (current.draft.sha256 !== body.expectedSha256 || current.gate.librarySha256 !== body.expectedLibrarySha256)
      return respond({ error: "A tervezet vagy az élő ászanatár megváltozott. Frissítsd az ellenőrzést." }, 409);
    if (!current.gate.eligible)
      return respond({ error: "A szerkesztői jóváhagyás előfeltételei nem teljesülnek.", gate: current.gate }, 422);
    const receipt = await saveV2ReviewReceipt(body.draftId, current.draft.sha256, current.gate.librarySha256,
      body.attestations as V2EditorialAttestations);
    return respond({ ok: true, receipt, publication }, 201);
  } catch (cause) {
    if (process.env.NODE_ENV !== "production") console.error("[Yasuragi Y1d-a] REVIEW_SAVE", cause);
    return respond({ error: "A jóváhagyás mentése nem igazolható; ellenőrizd az előzményt, ne ismételd automatikusan." }, 503);
  }
}
