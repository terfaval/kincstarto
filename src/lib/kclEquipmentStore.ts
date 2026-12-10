import "server-only";
import { buildEquipmentAuthoringPolicy } from "./yogiPropCatalog.ts";
import { fileWorkspace, kclLocalRoot } from "./kclWorkspace.ts";
import { startupHash, startupJson } from "./kclStartupManifest.ts";
import { seedEquipmentCatalogue, parseEquipmentCatalogue, editorialEquipmentPolicy, type EquipmentCatalogue, type EquipmentSnapshot } from "./kclEquipmentCore.ts";
const KEY = "yasuragi/equipment/catalogue.v1.json";
const MAX = 500_000;
export async function readEquipmentCatalogue(root = kclLocalRoot()): Promise<EquipmentSnapshot> {
  const raw = root ? await fileWorkspace(root).read(KEY,MAX) : null;
  const catalogue = raw ? parseEquipmentCatalogue(JSON.parse(raw.bytes.toString("utf8"))) : seedEquipmentCatalogue();
  return { catalogue, revision:raw?.sha ?? startupHash(startupJson(catalogue)), persisted:Boolean(raw), localMode:Boolean(root) };
}
export async function saveEquipmentCatalogue(root: string, expected: EquipmentSnapshot, candidate: EquipmentCatalogue) {
  const current = await readEquipmentCatalogue(root);
  if (current.revision !== expected.revision || current.persisted !== expected.persisted) throw new Error("Az eszközkatalógus revíziója megváltozott.");
  const catalogue = parseEquipmentCatalogue(candidate);
  const bytes = startupJson(catalogue);
  if (bytes.length > MAX) throw new Error("Túl nagy eszközkatalógus.");
  const store = fileWorkspace(root);
  const saved = current.persisted ? await store.cas(KEY,current.revision,bytes) : await store.create(KEY,bytes);
  return { catalogue, revision:saved.sha, persisted:true, localMode:true };
}
export async function readEquipmentPolicy() {
  const snapshot = await readEquipmentCatalogue();
  return snapshot.localMode && snapshot.persisted ? editorialEquipmentPolicy(snapshot.catalogue) : buildEquipmentAuthoringPolicy();
}
