import type { PoseFamilyReview } from "./pose-family-workspace.ts";
import type { V2CataloguePose } from "./practice-v2-pose-catalogue.ts";
import type { V2HoldNode, V2Practice } from "./practice-v2-types.ts";

export const V2_FAMILY_EDITOR_FORMAT = "yasuragi.practice-v2.family-choices.v1";
export type V2FamilyMember = { poseId: string; nameHu: string; differenceHu: string; photo: V2CataloguePose | null; unavailableReason: string | null };
export type V2FamilyCatalogue = {
  format: typeof V2_FAMILY_EDITOR_FORMAT;
  source: "stored" | "repo_pilot";
  registryRevision: string;
  catalogueRevision: string;
  sourceRevisionMatches: boolean;
  referencesValid: boolean;
  families: { familyId: string; labelHu: string; rationaleHu: string; representativePoseId: string; members: V2FamilyMember[] }[];
};

/** A catalogue snapshot is advisory, never a runtime substitution list or an approval. */
export function projectV2FamilyCatalogue(review: PoseFamilyReview, source: V2FamilyCatalogue["source"], registryRevision: string,
    photos: readonly V2CataloguePose[]): V2FamilyCatalogue {
  const byId = new Map(photos.map(photo => [photo.id, photo]));
  const families = source === "stored" && review.referencesValid ? review.families.map(family => ({
    familyId: family.familyId, labelHu: family.labelHu, rationaleHu: family.rationaleHu, representativePoseId: family.representativePoseId,
    members: family.members.map(member => {
      const pose = member.pose;
      const photo = byId.get(member.poseId);
      const eligible = pose?.status === "active" && pose.contentStatus === "published" && pose.imageReady && photo &&
        typeof photo.imageUrl === "string" && photo.imageUrl.startsWith("/") && !photo.imageUrl.startsWith("//") && !photo.imageUrl.includes("..");
      return { poseId: member.poseId, nameHu: pose?.nameHu ?? member.poseId, differenceHu: member.differenceHu,
        photo: eligible ? { id: photo.id, name: pose.nameHu, imageUrl: photo.imageUrl, validated: pose.validated === true } : null,
        unavailableReason: eligible ? null : "Nem aktív, közzétett vagy ellenőrzött képpel rendelkező ászana." };
    }),
  })) : [];
  return { format: V2_FAMILY_EDITOR_FORMAT, source, registryRevision, catalogueRevision: review.catalogueRevision,
    sourceRevisionMatches: review.sourceRevisionMatches, referencesValid: review.referencesValid, families };
}

export function findV2HoldFamily(catalogue: V2FamilyCatalogue | null, basePoseId: string) {
  if (!catalogue || catalogue.source !== "stored" || !catalogue.referencesValid) return null;
  return catalogue.families.find(family => family.members.some(member => member.poseId === basePoseId)) ?? null;
}

export const HOLD_ALTERNATIVE_LIMIT = 12;
type EditResult = { ok: true; script: V2Practice } | { ok: false; error: string };
const fail = (error: string): EditResult => ({ ok: false, error });
function getHold(source: V2Practice, nodeId: string): V2HoldNode | undefined {
  const node = source.nodes.find(item => item.id === nodeId);
  return node?.type === "hold" ? node : undefined;
}
function changeHold(source: V2Practice, nodeId: string, modify: (node: V2HoldNode) => void): EditResult {
  const script = structuredClone(source);
  const node = getHold(script, nodeId);
  if (!node) return fail("Csak tartáshoz szerkeszthető helyi változat.");
  modify(node);
  return { ok: true, script };
}

/** An explicit per-hold decision. Family representatives never replace authored defaults. */
export function editV2HoldAlternative(source: V2Practice, nodeId: string, action: { kind: "add" | "remove"; poseId: string; confirmed?: boolean },
    catalogue: V2FamilyCatalogue | null): EditResult {
  const node = getHold(source, nodeId);
  if (!node) return fail("Csak tartáshoz szerkeszthető helyi változat.");
  const current = node.alternatives ?? [];
  if (action.kind === "add") {
    if (action.confirmed !== true) return fail("A közös vezetés és átvezetés ellenőrzését meg kell erősíteni.");
    if (action.poseId === node.poseId || current.includes(action.poseId)) return fail("Ez az ászana már szerepel a tartásban.");
    if (current.length >= HOLD_ALTERNATIVE_LIMIT) return fail("Legfeljebb 12 helyi alternatíva használható.");
    const family = findV2HoldFamily(catalogue, node.poseId);
    if (!family?.members.some(member => member.poseId === node.poseId && member.photo) ||
        !family.members.some(member => member.poseId === action.poseId && member.photo)) return fail("A változat nem érhető el a mentett, aktuálisan feloldott pózcsaládban.");
    return changeHold(source, nodeId, target => { target.alternatives = [...current, action.poseId]; });
  }
  if (!current.includes(action.poseId)) return fail("Ez az ászana nem helyi alternatíva.");
  if (node.guidance.cues.some(cue => cue.poseIds?.includes(action.poseId)))
    return fail("Ehhez a változathoz M-instrukció tartozik. Előbb rendezd az instrukció pózhivatkozását.");
  return changeHold(source, nodeId, target => {
    const next = current.filter(id => id !== action.poseId);
    if (next.length) target.alternatives = next;
    else delete target.alternatives;
  });
}

/** Never silently broaden a scoped cue to all poses when its last target is deselected. */
export function editV2HoldCueScope(source: V2Practice, nodeId: string, cueId: string, action: { kind: "all" } | { kind: "toggle"; poseId: string }): EditResult {
  const node = getHold(source, nodeId);
  const cue = node?.guidance.cues.find(item => item.id === cueId);
  if (!node || !cue) return fail("A tartás vagy az M-instrukció nem található.");
  if (action.kind === "all") return changeHold(source, nodeId, target => {
    delete target.guidance.cues.find(item => item.id === cueId)!.poseIds;
  });
  const ids = cue.poseIds ?? [];
  const allowed = [node.poseId, ...(node.alternatives ?? [])];
  if (!allowed.includes(action.poseId) && !ids.includes(action.poseId)) return fail("Az M csak a tartás saját pózaira vonatkozhat.");
  const next = ids.includes(action.poseId) ? ids.filter(id => id !== action.poseId) : [...ids, action.poseId];
  if (next.length === 0) return fail("Az utolsó célpózt nem lehet törölni. Válassz másikat vagy a Minden változat lehetőséget.");
  if (next.length > HOLD_ALTERNATIVE_LIMIT) return fail("Egy M-instrukció legfeljebb 12 konkrét pózhoz köthető; minden pózhoz használd a közös módot.");
  return changeHold(source, nodeId, target => { target.guidance.cues.find(item => item.id === cueId)!.poseIds = next; });
}
