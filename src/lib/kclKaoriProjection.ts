import "server-only";
import { createHash } from "node:crypto";
import { readKaori } from "@/features/kaori/lib/store";
import { parsePublicKaori, publicKaori } from "@/features/kaori/lib/public";
import { kclLocalRoot } from "./kclWorkspace";
import { approvedKclMigrationImport } from "./kclMigrationApproval";
import { releaseRecordChanges } from "./kclReleaseOverview";
import { readKclOwnerAdoption } from "./kclOwnerAdoption";

const sha = (bytes: Uint8Array | string) => createHash("sha256").update(bytes).digest("hex");

/** Public-only Kaori candidate with independently signed source and explicit import receipt. */
export async function projectKclKaori(root: string) {
  if (kclLocalRoot() !== root) throw new Error("Kaori projection requires the explicit local workspace");
  const first = await readKaori();
  const payload = parsePublicKaori(publicKaori(first.catalog));
  const bytes = Buffer.from(`${JSON.stringify(payload, null, 2)}\n`, "utf8");
  const after = await readKaori();
  if (first.sha !== after.sha || first.etag !== after.etag) throw new Error("Kaori workspace changed during projection");
  const approval = first.evidenceVerified && first.liveProvenance && first.evidenceReceiptSha && first.sourceExportSha
    ? await approvedKclMigrationImport(root, "kaori", first.evidenceReceiptSha, first.sourceExportSha) : false;
  const hasAcceptedGraph = payload.teas.length > 0 && payload.preparationProfiles.length > 0 &&
    payload.ingredients.length > 0 && payload.methods.length > 0;
  const expectedSource = process.env.KCL_KAORI_TRUSTED_SOURCE_ID;
  const sourceMatched = !!expectedSource && expectedSource === first.sourceIdentity;
  const adoption = await readKclOwnerAdoption(root);
  const ownerAdopted = !!adoption && adoption.kaoriSha === first.sha && adoption.emptyKaori &&
    [payload.teas, payload.preparationProfiles, payload.ingredients, payload.methods].every(rows => rows.length === 0) &&
    [first.catalog.editorial.teas, first.catalog.editorial.preparationProfiles,
      first.catalog.editorial.ingredients, first.catalog.editorial.methods].every(rows => rows.length === 0);
  const readyForRelease = (!!approval && sourceMatched && hasAcceptedGraph) || ownerAdopted;
  const editorial = first.catalog.editorial, accepted = first.catalog.published;
  const pending = [
    ...releaseRecordChanges(accepted.teas, editorial.teas, "Tea", item => item.title),
    ...releaseRecordChanges(accepted.preparationProfiles, editorial.preparationProfiles, "Profil", item => item.id),
    ...releaseRecordChanges(accepted.ingredients, editorial.ingredients, "Összetevő", item => item.name),
    ...releaseRecordChanges(accepted.methods, editorial.methods, "Módszer", item => item.title),
  ];
  return { module: "kaori" as const, acceptedSha: first.sha, readyForRelease,
    files: [{ path: "data/content/kaori/catalog.json", bytes, sha256: sha(bytes) }],
    releaseBlockers: ownerAdopted ? [] : [...(!approval ? ["A Kaori függetlenül aláírt forrása és jóváhagyott helyi importnyugtája hiányzik vagy sérült."] : []),
      ...(!sourceMatched ? ["A Kaori igazolt forrásazonossága nincs külön operátori konfigurációhoz kötve."] : []),
      ...(!hasAcceptedGraph ? ["A Kaori elfogadott tea-, profil-, összetevő- és módszerállománya hiányos."] : [])], pending,
    acceptedRecords: { teas: payload.teas.map(item => ({ id: item.id, title: item.title })), profiles: payload.preparationProfiles.map(item => ({ id: item.id, teaId: item.teaId, methodId: item.methodId })) },
    counts: { teas: payload.teas.length, profiles: payload.preparationProfiles.length, ingredients: payload.ingredients.length, methods: payload.methods.length } };
}
