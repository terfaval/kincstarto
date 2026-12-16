export type TrialDraft = { practiceId: string; draftId: string; sha256: string };
type Selection = { sha: string; entries: Record<string, { draftId: string; sourceSha: string }> } | null;
type Receipt = { draftId: string; sourceSha: string; current: boolean } | null;
type Snapshot = { draftId: string; draftSha: string; selectionSha: string; inventorySha: string;
  inventory: { readyForOwnerReview: boolean; blockers: { detail: string }[] } };
export type TrialFailure = "missing_dependency" | "stale_selection" | "revision_conflict" | "fetch_error";
export class TrialPreparationError extends Error {
  readonly kind: TrialFailure;
  constructor(kind: TrialFailure, message: string) { super(message); this.kind = kind; }
}
const SHA = /^[a-f0-9]{64}$/;
const acceptedApi = "/api/admin/kcl/yasuragi/accepted";
const acceptanceApi = "/api/admin/kcl/yasuragi/acceptance";
const inventoryApi = "/api/admin/kcl/yasuragi/inventory";
type Requester = (url: string, init?: RequestInit) => Promise<Response>;

async function json<T>(request: Requester, url: string, init?: RequestInit, conflict: TrialFailure = "revision_conflict"): Promise<T> {
  let response: Response;
  try { response = await request(url, { cache: "no-store", credentials: "same-origin", ...init }); }
  catch { throw new TrialPreparationError("fetch_error", "A technikai lekérés nem sikerült. Próbáld újra a frissítést."); }
  let body: { ok?: boolean; error?: string } & Record<string, unknown>;
  try { body = await response.json(); }
  catch { throw new TrialPreparationError("fetch_error", "A szerver válasza nem olvasható."); }
  if (!response.ok || !body.ok) throw new TrialPreparationError(response.status === 409 ? conflict : "fetch_error",
    body.error ?? "A szerver nem tudta ellenőrizni a kérést.");
  return body as T;
}

/** Prepare a concrete local trial; never navigates before selection and inventory readback. */
export async function prepareLocalV2Trial(draft: TrialDraft, request: Requester,
  confirmReplacement: (accepted: NonNullable<Receipt>) => boolean): Promise<string | null> {
  const practice = encodeURIComponent(draft.practiceId);
  const first = await json<{ accepted: Selection; localMode: boolean }>(request, acceptedApi);
  if (!first.localMode) throw new TrialPreparationError("fetch_error", "A helyi KCL kipróbálás itt nem érhető el.");
  let selected = first.accepted;
  const same = selected?.entries[draft.practiceId]?.draftId === draft.draftId &&
    selected.entries[draft.practiceId]?.sourceSha === draft.sha256;
  if (!same) {
    const receipt = await json<{ acceptance: Receipt }>(request, `${acceptanceApi}?practiceId=${practice}`);
    if (receipt.acceptance?.current && (receipt.acceptance.draftId !== draft.draftId || receipt.acceptance.sourceSha !== draft.sha256) &&
        !confirmReplacement(receipt.acceptance)) return null;
    const changed = await json<{ accepted: Selection }>(request, acceptedApi, { method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ expectedSha: selected?.sha ?? null, draftId: draft.draftId, sourceSha: draft.sha256 }) });
    selected = changed.accepted;
  }
  // Always read the current pointer again. A POST response alone is not evidence.
  const readback = await json<{ accepted: Selection }>(request, acceptedApi);
  selected = readback.accepted;
  if (!selected || !SHA.test(selected.sha) || selected.entries[draft.practiceId]?.draftId !== draft.draftId ||
      selected.entries[draft.practiceId]?.sourceSha !== draft.sha256)
    throw new TrialPreparationError("stale_selection", "A kipróbálási kijelölés másik verzióra mutat. Frissítsd az állapotot.");
  const result = await json<{ snapshot: Snapshot }>(request, `${inventoryApi}?practiceId=${practice}`, undefined, "stale_selection");
  const snapshot = result.snapshot;
  if (!snapshot || snapshot.draftId !== draft.draftId || snapshot.draftSha !== draft.sha256 ||
      snapshot.selectionSha !== selected.sha || !SHA.test(snapshot.inventorySha))
    throw new TrialPreparationError("stale_selection", "A friss leltár nem ehhez a kijelölt verzióhoz tartozik.");
  if (!snapshot.inventory.readyForOwnerReview)
    throw new TrialPreparationError("missing_dependency", snapshot.inventory.blockers.map(item => item.detail).join(" ") || "Hiányzó gyakorlásfüggőség.");
  return `/admin/yasuragi/practices/v2/preview/${encodeURIComponent(draft.draftId)}?snapshotSha=${snapshot.inventorySha}`;
}
