import { EQUIPMENT_CATALOGUE, buildEquipmentAuthoringPolicy, type EquipmentDefinition } from "./yogiPropCatalog.ts";
import { startupHash, startupJson, type StartupContext, type StartupFile } from "./kclStartupManifest.ts";

export type EquipmentEditorial = { label: string; use: string; family: string; variants: string[]; substitutions: string[] };
export type EquipmentRecord = EquipmentDefinition & EquipmentEditorial & { imageRef: string | null };
export type EquipmentCatalogue = { format: "yasuragi.equipment.catalogue.v1"; records: EquipmentRecord[] };
export type EquipmentSnapshot = { catalogue: EquipmentCatalogue; revision: string; persisted: boolean; localMode: boolean };
const IMAGE = /^\/api\/admin\/kcl\/yasuragi\/image\/[a-f0-9]{64}\.(png|webp)$/;
const SHA = /^[a-f0-9]{64}$/;
const EDITABLE = ["family", "label", "substitutions", "use", "variants"];
function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Hibás eszközobjektum.");
  return value as Record<string, unknown>;
}
function exact(value: Record<string, unknown>, fields: readonly string[]) {
  if (Object.keys(value).sort().join("|") !== [...fields].sort().join("|")) throw new Error("Nem engedélyezett vagy hiányzó eszközmező.");
}
function text(value: unknown, max: number, optional = false): string {
  if (typeof value !== "string" || value.length > max || (!optional && !value.trim())) throw new Error("Hibás eszközszöveg.");
  return value.trim();
}
function lines(value: unknown): string[] {
  if (!Array.isArray(value) || value.length > 20) throw new Error("Hibás eszközlista.");
  const result = value.map(v => text(v, 600));
  if (new Set(result).size !== result.length) throw new Error("Ismétlődő eszközlista-elem.");
  return result;
}
export function parseEquipmentEditorial(value: unknown): EquipmentEditorial {
  const v = object(value); exact(v, EDITABLE);
  return { label: text(v.label, 120), use: text(v.use, 3000), family: text(v.family, 120, true), variants: lines(v.variants), substitutions: lines(v.substitutions) };
}
export function equipmentEditorial(record: EquipmentRecord): EquipmentEditorial {
  const { label,use,family,variants,substitutions } = record;
  return { label,use,family,variants,substitutions };
}
export function seedEquipmentCatalogue(): EquipmentCatalogue {
  return { format: "yasuragi.equipment.catalogue.v1", records: EQUIPMENT_CATALOGUE.map(item => ({ ...item, family: "", variants: [], substitutions: [], imageRef: null })) };
}
export function parseEquipmentCatalogue(value: unknown): EquipmentCatalogue {
  const v = object(value); exact(v,["format","records"]);
  if (v.format !== "yasuragi.equipment.catalogue.v1" || !Array.isArray(v.records) || v.records.length !== EQUIPMENT_CATALOGUE.length) throw new Error("Hibás eszközkatalógus.");
  const raw = v.records;
  const records = EQUIPMENT_CATALOGUE.map(base => {
    const matches = raw.filter(r => object(r).key === base.key);
    if (matches.length !== 1) throw new Error("Hiányzó vagy ismételt eszközkulcs.");
    const item = object(matches[0]); exact(item,[...EDITABLE,"key","tier","kind","imageRef"]);
    if (item.tier !== base.tier || item.kind !== base.kind || !(item.imageRef === null || typeof item.imageRef === "string" && IMAGE.test(item.imageRef))) throw new Error("Védett eszközmező megváltozott.");
    return { ...base, ...parseEquipmentEditorial(Object.fromEntries(EDITABLE.map(k => [k,item[k]]))), imageRef: item.imageRef as string | null };
  });
  return { format: "yasuragi.equipment.catalogue.v1", records };
}
export function equipmentRecord(catalogue: EquipmentCatalogue, key: unknown) {
  const record = catalogue.records.find(r => r.key === key);
  if (!record) throw new Error("Ismeretlen eszközkulcs.");
  return record;
}
export function equipmentResult(snapshot: EquipmentSnapshot, key: string, fields: EquipmentEditorial) {
  return { format: "yasuragi.equipment.editorial.result.v1" as const, baseRevision: snapshot.revision, targetKey: key, fields };
}
export function planEquipmentResult(snapshot: EquipmentSnapshot, targetKey: unknown, source: unknown) {
  const result = object(source); exact(result,["format","baseRevision","targetKey","fields"]);
  if (result.format !== "yasuragi.equipment.editorial.result.v1" || typeof result.baseRevision !== "string" || !SHA.test(result.baseRevision) || result.baseRevision !== snapshot.revision) throw new Error("Az eszközkatalógus revíziója megváltozott vagy hibás. Friss Startup szükséges.");
  if (result.targetKey !== targetKey) throw new Error("A Result másik eszközhöz tartozik.");
  const before = equipmentRecord(snapshot.catalogue,targetKey);
  const after = { ...before, ...parseEquipmentEditorial(result.fields) };
  return { before, after, catalogue: { ...snapshot.catalogue, records: snapshot.catalogue.records.map(r => r.key === before.key ? after : r) } };
}
export function withEquipmentImage(snapshot: EquipmentSnapshot, key: unknown, revision: string, imageRef: string) {
  if (revision !== snapshot.revision || !IMAGE.test(imageRef)) throw new Error("Elavult eszköz vagy hibás képhivatkozás.");
  const target = equipmentRecord(snapshot.catalogue,key);
  return { ...snapshot.catalogue, records: snapshot.catalogue.records.map(r => r.key === target.key ? { ...r, imageRef } : r) };
}
/** Export editorial reference only: no private image references or mutable runtime identifiers. */
export function editorialEquipmentPolicy(catalogue: EquipmentCatalogue) {
  const policy = buildEquipmentAuthoringPolicy();
  return { ...policy, records: policy.records.map(record => ({ ...record, ...equipmentEditorial(equipmentRecord(catalogue,record.key)) })) };
}
export function equipmentStartup(snapshot: EquipmentSnapshot, targetKey: string, createdAt: string): {context: StartupContext; files: StartupFile[]} {
  const record = equipmentRecord(snapshot.catalogue,targetKey);
  const context: StartupContext = { taskId: `equipment-${startupHash(`${snapshot.revision}:${targetKey}`).slice(0,32)}`, module:"yasuragi", task:"equipment-editorial", createdAt, baseSha:snapshot.revision, targetIds:[record.key], relatedIds:[], context:record.label, nativeFormat:"yasuragi.equipment.editorial.startup.v1", resultFormat:"yasuragi.equipment.editorial.result.v1", imageSlots:[`${record.key}:primary`], limitations:["Csak a kiválasztott eszköz szerkesztői mezői.","Az eszközkulcsok, tier és kind változatlanok. A helyettesítés szöveges javaslat, nem automatikus csere. A kép külön, vizuális ellenőrzéssel vehető át."] };
  const startup = { format: context.nativeFormat, baseRevision:snapshot.revision, targetKey, equipmentPolicy:editorialEquipmentPolicy(snapshot.catalogue) };
  const files = [
    { path:"TASK.md", role:"task", bytes:Buffer.from(`# ${record.label}\n\nGondozd kizárólag ezt az eszközrekordot. A teljes equipmentPolicy referencia, nem módosítási hatókör. A result-example.json teljes fields objektumát add vissza natív JSON javaslatként. A helyettesítésnél add meg a funkciót, feltételeket és korlátokat; ne ígérj automatikus egyenértékűséget. A képes feladat külön átvételű; ne adj képhivatkozást a Resultban.\n\n${context.limitations.join("\n")}`,"utf8") },
    { path:"startup.json", role:"native-startup", bytes:startupJson(startup) },
    { path:"result-example.json", role:"native-result-template", bytes:startupJson(equipmentResult(snapshot,targetKey,equipmentEditorial(record))) },
  ];
  return {context,files};
}
