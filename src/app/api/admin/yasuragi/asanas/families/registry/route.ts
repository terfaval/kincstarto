import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/adminAuth";
import { getYogiKnowledgeStore } from "@/lib/yogiKnowledgeStore";
import { PoseFamilyContractError } from "@/features/yasuragi/lib/pose-families";
import { readFamilyRegistry, familyRegistryView, saveFamilyRegistry, FamilyRegistryConflict, MAX_REGISTRY_BYTES } from "@/features/yasuragi/lib/pose-family-registry";
import { getFamilyRegistryBackend } from "@/features/yasuragi/lib/pose-family-registry-store";
import { cloudDraftsEnabled } from "@/features/yasuragi/lib/kcl02-cloud-drafts";
import pilot from "../../../../../../../../data/yogi/pose-families.pilot.v1.json";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const HEADERS = { "Cache-Control": "private, no-store, max-age=0", "X-Content-Type-Options": "nosniff" };
const reply = (value: unknown, status = 200) => NextResponse.json(value, { status, headers: HEADERS });
async function readCatalogue() {
  const { poses, revision } = await getYogiKnowledgeStore().readPoseSnapshot();
  return { revision, rows: poses.map(pose => ({ poseId: pose.id, nameHu: pose.name_hu, status: pose.status,
    contentStatus: pose.content_status, validated: pose.validated, imageReady: pose.mannequin_angled?.status === "verified" && Boolean(pose.mannequin_angled.asset_ref) })) };
}
export async function GET() {
  const denied = await requireAdmin(); if (denied) return denied;
  try {
    const backend = getFamilyRegistryBackend();
    const snapshot = await readFamilyRegistry(backend, pilot);
    return reply(familyRegistryView(snapshot, await readCatalogue(), backend.kind));
  } catch (cause) {
    console.error("[yasuragi-family-registry-read]", cause instanceof Error ? cause.name : "unknown");
    return reply({ error: "A privát családregiszter nem olvasható. Ellenőrizd a tároló beállítását; nem állítjuk vissza automatikusan a pilotot." }, 503);
  }
}
export async function POST(request: Request) {
  const denied = await requireAdmin(request); if (denied) return denied;
  if (cloudDraftsEnabled()) return reply({ error: "Online családregiszter-írás nem támogatott." }, 403);
  if (Number(request.headers.get("content-length")) > MAX_REGISTRY_BYTES) return reply({ error: "A kérés túl nagy." }, 413);
  let value: unknown;
  try {
    const raw = await request.text();
    if (Buffer.byteLength(raw, "utf8") > MAX_REGISTRY_BYTES) return reply({ error: "A kérés túl nagy." }, 413);
    value = JSON.parse(raw);
  } catch { return reply({ error: "Érvénytelen JSON." }, 400); }
  try {
    return reply(await saveFamilyRegistry(getFamilyRegistryBackend(), pilot, value, readCatalogue));
  } catch (cause) {
    if (cause instanceof FamilyRegistryConflict) return reply({ error: cause.message, error_code: "FAMILY_REVISION_CONFLICT" }, 409);
    if (cause instanceof PoseFamilyContractError) return reply({ error: cause.message }, 422);
    console.error("[yasuragi-family-registry-save]", cause instanceof Error ? cause.name : "unknown");
    return reply({ error: "A mentés eredménye nem igazolható. Frissítsd a nézetet, ne ismételd automatikusan." }, 503);
  }
}
