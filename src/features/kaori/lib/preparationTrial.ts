import type { CatalogGroups, KaoriCatalog } from "./schema";
import { validateLinks } from "./guards";

const recordId = /^[a-z][a-z0-9_-]{2,63}$/;
const sha256 = /^[a-f0-9]{64}$/;
export type KaoriTrialOrigin = "tea" | "profile";
export type KaoriTrialQuery = { tea: string; profile: string; sha: string; from: KaoriTrialOrigin };
export type KaoriRecordContext = { kind: "teas" | "preparationProfiles"; id: string };

export function parseKaoriTrialQuery(query: Record<string, unknown>): KaoriTrialQuery | null {
  const { tea, profile, sha, from } = query;
  if (typeof tea !== "string" || !recordId.test(tea) || typeof profile !== "string" || !recordId.test(profile) ||
      typeof sha !== "string" || !sha256.test(sha) || (from !== "tea" && from !== "profile")) return null;
  return { tea, profile, sha, from };
}
export function kaoriTrialHref(query: KaoriTrialQuery): string {
  if (!parseKaoriTrialQuery(query)) throw new Error("Érvénytelen próbafeladat.");
  return `/admin/kaori/trial?${new URLSearchParams(query).toString()}`;
}
export function kaoriReturnHref(query: KaoriTrialQuery): string {
  return `/admin/kaori?${new URLSearchParams(query.from === "tea" ? { tea: query.tea } : { profile: query.profile }).toString()}`;
}
export function parseKaoriRecordContext(query: Record<string, unknown>): KaoriRecordContext | null {
  if (typeof query.tea === "string" && recordId.test(query.tea) && query.profile === undefined) return { kind: "teas", id: query.tea };
  if (typeof query.profile === "string" && recordId.test(query.profile) && query.tea === undefined) return { kind: "preparationProfiles", id: query.profile };
  return null;
}

/** Select precisely one saved editorial profile and its dependencies. Never substitute published or fixture records. */
export function selectKaoriTrial(catalog: KaoriCatalog, liveSha: string, query: KaoriTrialQuery) {
  if (!parseKaoriTrialQuery(query) || liveSha !== query.sha) throw new Error("A katalógus megváltozott. A műhelyből indíts új próbát.");
  const g = catalog.editorial;
  validateLinks(g);
  const tea = g.teas.find(t => t.id === query.tea);
  const profile = g.preparationProfiles.find(p => p.id === query.profile);
  if (!tea || !profile || profile.teaId !== tea.id || !tea.preparationIds.includes(profile.id)) throw new Error("A kiválasztott tea és profil kapcsolata nem található.");
  const method = g.methods.find(m => m.id === profile.methodId);
  const ingredients = tea.ingredients.map(i => g.ingredients.find(record => record.id === i.ingredientId));
  if (!method || ingredients.some(i => !i)) throw new Error("Hiányos elkészítési függőség.");
  const completeIngredients = ingredients.filter((i): i is CatalogGroups["ingredients"][number] => !!i);
  const groups: CatalogGroups = { teas: [{ ...tea, preparationIds: [profile.id] }], preparationProfiles: [profile], methods: [method], ingredients: completeIngredients };
  validateLinks(groups);
  const same = <T extends { id: string }>(record: T, records: T[]) => records.some(r => r.id === record.id && JSON.stringify(r) === JSON.stringify(record));
  const accepted = same(tea, catalog.published.teas) && same(profile, catalog.published.preparationProfiles) &&
    same(method, catalog.published.methods) && completeIngredients.every(i => same(i, catalog.published.ingredients));
  const records = [tea, profile, method, ...completeIngredients];
  const reviewRequired = records.some(r => r.editorialStatus !== "approved" || r.requiresExpertReview || r.sourceRefs.length === 0) ||
    method.riskClass !== "standard" || completeIngredients.some(i => !i.identityVerified);
  return { groups, accepted, reviewRequired, teaRevision: tea.revision, profileRevision: profile.revision };
}
