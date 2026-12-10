import type { KaoriCatalog } from "./schema";
import { z } from "zod";
import { Ingredient, Method, Tea, Profile } from "./schema";

/** Explicit field projection. Never serialize editorial status, safety review, references or drafts. */
export function publicKaori(c:KaoriCatalog) {
  const p=c.published;
  const teas=p.teas.map(t=>({
    id:t.id,title:t.title,cardLine:t.cardLine,modalDescription:t.modalDescription,
    ingredients:t.ingredients.map(i=>({ingredientId:i.ingredientId,sharePct:i.sharePct})),
    tasteProfile:t.tasteProfile,preparationIds:t.preparationIds,visual:t.visual??null,revision:t.revision,
  }));
  const ingredients=p.ingredients.map(i=>({id:i.id,name:i.name,summary:i.publicProfile?i.summary:"",
    primaryFlavor:i.primaryFlavor,tasteProfile:i.tasteProfile,publicProfile:i.publicProfile,
    gramsPerLevelTeaspoon:i.spoonMeasure && i.sourceRefs.includes(i.spoonMeasure.evidenceUrl)
      ? i.spoonMeasure.gramsPerLevelTeaspoon : null}));
  const methods=p.methods.map(m=>({id:m.id,title:m.title,description:m.description,equipment:m.equipment,
    operations:m.operations}));
  const preparationProfiles=p.preparationProfiles.map(p=>({id:p.id,teaId:p.teaId,methodId:p.methodId,
    baseVolumeMl:p.baseVolumeMl,leafGrams:p.leafGrams,temperatureC:p.temperatureC,steps:p.steps,servingNotes:p.servingNotes}));
  return {teas,ingredients,methods,preparationProfiles};
}
export type PublicKaori = ReturnType<typeof publicKaori>;

const publicIngredient = Ingredient.pick({ id:true, name:true, summary:true, primaryFlavor:true, tasteProfile:true, publicProfile:true })
  .extend({ gramsPerLevelTeaspoon: z.number().finite().positive().max(30).nullable() });
const publicMethod = Method.pick({ id:true, title:true, description:true, equipment:true, operations:true });
const publicTea = Tea.pick({ id:true, title:true, cardLine:true, modalDescription:true, ingredients:true, tasteProfile:true, preparationIds:true, revision:true })
  .extend({ visual: Tea.shape.visual.nullable() });
const publicProfile = Profile.pick({ id:true, teaId:true, methodId:true, baseVolumeMl:true, leafGrams:true, temperatureC:true, steps:true, servingNotes:true });
export const PublicKaoriSchema = z.strictObject({
  teas: z.array(publicTea).max(2000), ingredients: z.array(publicIngredient).max(2000),
  methods: z.array(publicMethod).max(500), preparationProfiles: z.array(publicProfile).max(4000),
});

/** Fail-closed reader for only released fields and native tea/profile links. */
export function parsePublicKaori(value: unknown): PublicKaori {
  const parsed = PublicKaoriSchema.parse(value) as PublicKaori;
  for (const kind of ["teas", "ingredients", "methods", "preparationProfiles"] as const) {
    const ids = parsed[kind].map(item => item.id);
    if (new Set(ids).size !== ids.length) throw new Error(`Duplicate Kaori public ${kind} ID`);
  }
  const ingredients = new Set(parsed.ingredients.map(item => item.id));
  const methods = new Set(parsed.methods.map(item => item.id));
  const profiles = new Map(parsed.preparationProfiles.map(item => [item.id, item]));
  const teas = new Set(parsed.teas.map(item => item.id));
  for (const tea of parsed.teas) {
    if (Math.abs(tea.ingredients.reduce((sum, item) => sum + item.sharePct, 0) - 100) > 0.000001) throw new Error("Kaori public tea share mismatch");
    if (new Set(tea.ingredients.map(item => item.ingredientId)).size !== tea.ingredients.length || tea.ingredients.some(item => !ingredients.has(item.ingredientId))) throw new Error("Kaori public ingredient link mismatch");
    if (new Set(tea.preparationIds).size !== tea.preparationIds.length || tea.preparationIds.some(id => profiles.get(id)?.teaId !== tea.id)) throw new Error("Kaori public profile link mismatch");
  }
  for (const profile of parsed.preparationProfiles) if (!teas.has(profile.teaId) || !methods.has(profile.methodId)) throw new Error("Kaori public method link mismatch");
  return parsed;
}
