import "server-only";
import { createHash } from "node:crypto";
import { readKaori } from "@/features/kaori/lib/store";
import { parsePublicKaori, publicKaori } from "@/features/kaori/lib/public";
import { kclLocalRoot } from "./kclWorkspace";
import { releaseRecordChanges } from "./kclReleaseOverview";

const sha = (bytes: Uint8Array | string) => createHash("sha256").update(bytes).digest("hex");

/** Public-only Kaori candidate. Provenance gate stays closed until a verified inventory is recorded. */
export async function projectKclKaori(root: string) {
  if (kclLocalRoot() !== root) throw new Error("Kaori projection requires the explicit local workspace");
  const first = await readKaori();
  const payload = parsePublicKaori(publicKaori(first.catalog));
  const bytes = Buffer.from(`${JSON.stringify(payload, null, 2)}\n`, "utf8");
  const after = await readKaori();
  if (first.sha !== after.sha || first.etag !== after.etag) throw new Error("Kaori workspace changed during projection");
  const editorial = first.catalog.editorial, accepted = first.catalog.published;
  const pending = [
    ...releaseRecordChanges(accepted.teas, editorial.teas, "Tea", item => item.title),
    ...releaseRecordChanges(accepted.preparationProfiles, editorial.preparationProfiles, "Profil", item => item.id),
    ...releaseRecordChanges(accepted.ingredients, editorial.ingredients, "Összetevő", item => item.name),
    ...releaseRecordChanges(accepted.methods, editorial.methods, "Módszer", item => item.title),
  ];
  return { module: "kaori" as const, acceptedSha: first.sha, readyForRelease: false,
    files: [{ path: "data/content/kaori/catalog.json", bytes, sha256: sha(bytes) }],
    releaseBlockers: ["Az igazolt élő Kaori-leltár átvételi kapuja még nincs megvalósítva."], pending,
    acceptedRecords: { teas: payload.teas.map(item => ({ id: item.id, title: item.title })), profiles: payload.preparationProfiles.map(item => ({ id: item.id, teaId: item.teaId, methodId: item.methodId })) },
    counts: { teas: payload.teas.length, profiles: payload.preparationProfiles.length, ingredients: payload.ingredients.length, methods: payload.methods.length } };
}
