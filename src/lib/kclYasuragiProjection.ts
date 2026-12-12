import "server-only";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileWorkspace, kclLocalRoot } from "./kclWorkspace";
import { readKclPoseCatalogue } from "./kclYasuragiCatalogue";
import { readKclV2InventoryForSource } from "./kclYasuragiInventory";
import { readKclV2Acceptance } from "./kclYasuragiAcceptance";
import { readKclPoseImageAsset } from "./kclYasuragiImages";
import { projectKclYasuragiV1, readKclV1Migration } from "./kclYasuragiV1";
import { readPracticeV2Draft } from "@/features/yasuragi/lib/practice-v2-draft-store";
import { buildYasuragiPosePreviews } from "@/features/yasuragi/lib/practice-library";
import { activeV2HoldSwitchPoseIds, type V2HoldSwitchGuides } from "@/features/yasuragi/lib/practice-v2-hold-switch";
import { inspectPracticeV2 } from "@/features/yasuragi/lib/practice-v2-validator";
import { readPrivateYasuragiCover } from "@/features/yasuragi/lib/practice-cover-store";
import { parseCoverAssetId } from "@/features/yasuragi/lib/practice-cover-id";
import { resolveKclEquipmentDependencies } from "./kclYasuragiEquipment";
import { approvedKclMigrationImport } from "./kclMigrationApproval";
import { readKclFullYasuragiMigration } from "./kclYasuragiFullMigration";
import { kclFixtureSourceIdentity } from "./kclMigrationEvidence";
import { projectKclPoseCatalogue } from "./kclYasuragiPoseRepo";
import { readKclOwnerAdoption } from "./kclOwnerAdoption";

const digest = (data: Uint8Array | string) => createHash("sha256").update(data).digest("hex");
const json = (value: unknown) => Buffer.from(`${JSON.stringify(value, null, 2)}\n`, "utf8");
const localImage = /^\/yogi-images\/[A-Za-z0-9_./-]+\.(png|webp)$/;
const privateImage = /^\/api\/admin\/kcl\/yasuragi\/image\/([a-f0-9]{64})\.(png|webp)$/;
type Projected = { path: string; bytes: Buffer; sha256: string };

/** Complete public v2 module snapshot in memory. No repo write, staging, or activation. */
export async function projectKclYasuragi(repo = process.cwd()) {
  const root = kclLocalRoot();
  if (!root) throw new Error("KCL local mode required");
  const workspace = fileWorkspace(root);
  return workspace.withYasuragiLock(async () => {
  const catalogue = await readKclPoseCatalogue();
  if (!catalogue) throw new Error("Local pose catalogue missing");
  const full = await readKclFullYasuragiMigration();
  const legacy = await readKclV1Migration();
  const legacyApproved = legacy?.liveProvenance && legacy.evidenceReceiptSha && legacy.sourceExportSha
    ? await approvedKclMigrationImport(root, "yasuragi", legacy.evidenceReceiptSha, legacy.sourceExportSha) : false;
  const legacyIds = new Set(legacy?.expectedActiveIds ?? []);
  const fullV1Matches = !!full && !!legacy &&
    legacy.sourceInventorySha === full.v1Body.inventorySha &&
    legacy.expectedActiveIds.slice().sort().join("|") === full.source.v1.expectedActiveIds.slice().sort().join("|") &&
    Object.keys(legacy.imageAssets).sort().join("|") === Object.keys(full.v1Body.assetHashes).sort().join("|") &&
    Object.entries(full.v1Body.assetHashes).every(([ref, sha]) => legacy.imageAssets[ref]?.sha === sha);
  const names = (await workspace.list("yasuragi/accepted-practices")).filter(name => /^[A-Za-z0-9][A-Za-z0-9_-]{0,79}\.json$/.test(name)).sort();
  const files: Projected[] = [];
  const add = (path: string, bytes: Buffer) => files.push({ path, bytes, sha256: digest(bytes) });
  const assets = new Set<string>();
  const poseProjection = await projectKclPoseCatalogue(repo, catalogue.poses, catalogue.sha);
  for (const file of poseProjection.files) {
    files.push(file);
    if (file.path.startsWith("public/content/yasuragi/poses/")) assets.add(file.path);
  }
  const equipmentAssets = new Set<string>();
  const covers = new Set<string>();
  const summaries: Array<{ practiceId: string; title: string; summaryShort: string; version: string; durationSec: number; publishedAt: string; releaseId: string; coverUrl: string | null }> = [];
  const sources: Array<{ practiceId: string; sha: string; equipmentSha: string }> = [];
  const acceptedDraftIds: string[] = [];
  const unverifiedAcceptedIds: string[] = [];
  const previewAll = buildYasuragiPosePreviews(catalogue.poses);
  for (const name of names) {
    const practiceId = name.slice(0, -5);
    if (legacyIds.has(practiceId)) throw new Error(`Yasuragi v1/v2 active practice ID collision: ${practiceId}`);
    const accepted = await readKclV2Acceptance(practiceId, repo);
    if (!accepted?.current) throw new Error(`Stale accepted v2 practice: ${practiceId}`);
    if (!accepted.readyForRelease) unverifiedAcceptedIds.push(practiceId);
    const snapshot = await readKclV2InventoryForSource(practiceId, accepted.draftId, accepted.sourceSha, repo);
    if (!snapshot.inventory.readyForOwnerReview || snapshot.catalogueSha !== catalogue.sha) throw new Error("V2 dependency snapshot changed");
    const equipment = await resolveKclEquipmentDependencies(snapshot.inventory.equipmentKeys, repo);
    if (JSON.stringify(equipment.semanticHashes) !== JSON.stringify(snapshot.equipmentSemanticHashes) ||
        JSON.stringify(equipment.imageHashes) !== JSON.stringify(snapshot.equipmentImageHashes)) throw new Error("V2 equipment changed during projection");
    for (const file of equipment.files) if (!equipmentAssets.has(file.path)) { files.push(file); equipmentAssets.add(file.path); }
    const draft = await readPracticeV2Draft(accepted.draftId);
    if (!draft || draft.sha256 !== accepted.sourceSha) throw new Error("V2 source changed");
    const coverId = draft.script.catalogue.coverAssetId;
    const parsedCover = coverId ? parseCoverAssetId(coverId) : null;
    if (coverId && !parsedCover) throw new Error("Invalid v2 cover ID");
    const cover = coverId ? await readPrivateYasuragiCover(coverId) : null;
    if (coverId && (!cover || snapshot.coverHash !== parsedCover!.hash)) throw new Error("V2 cover changed or missing");
    const coverUrl = parsedCover ? `/content/yasuragi/covers/${parsedCover.hash}.${parsedCover.format}` : null;
    if (cover && coverUrl) {
      const path = `public${coverUrl}`;
      if (!covers.has(path)) { add(path, Buffer.from(cover.bytes)); covers.add(path); }
    }
    const wanted = [...new Set([...snapshot.inventory.requiredPoseIds, ...snapshot.inventory.alternativePoseIds])].sort();
    const poses: Record<string, (typeof previewAll)[string]> = {};
    for (const id of wanted) {
      const source = previewAll[id];
      const hash = snapshot.imageHashes[id];
      const local = source && localImage.exec(source.imageUrl);
      const privateMatch = source && privateImage.exec(source.imageUrl);
      if (!source || !hash || (!local && !privateMatch)) throw new Error(`V2 public image unavailable: ${id}`);
      const ext = source.imageUrl.endsWith(".png") ? "png" : "webp";
      const bytes = privateMatch ? await readKclPoseImageAsset(privateMatch[1], ext) :
        await readFile(join(/*turbopackIgnore: true*/ repo, "public", ...source.imageUrl.slice(1).split("/")));
      if (digest(bytes) !== hash) throw new Error("V2 image changed during projection");
      const path = `public/content/yasuragi/poses/${hash}.${ext}`;
      if (!assets.has(path)) { add(path, bytes); assets.add(path); }
      poses[id] = { ...source, imageUrl: `/content/yasuragi/poses/${hash}.${ext}` };
    }
    const byId = new Map(catalogue.poses.map(pose => [pose.id, pose]));
    const guides: V2HoldSwitchGuides = {};
    const guideIds = activeV2HoldSwitchPoseIds(draft.script);
    for (const id of guideIds) {
      const pose = byId.get(id), preview = poses[id];
      if (!pose || !preview) throw new Error("V2 hold-switch dependency missing");
      guides[id] = { name: pose.name_hu, imageUrl: preview.imageUrl, setup: pose.setup, entry: pose.entry, exit: pose.exit,
        painNotes: pose.pain_notes, validated: pose.validated };
    }
    add(`data/content/yasuragi/v2/${practiceId}.json`, json({ format: "kcl.yasuragi.public-v2.v2", practiceId,
      script: draft.script, poses, switchGuides: guides, equipment: equipment.publicRecords, coverUrl }));
    const report = inspectPracticeV2(draft.script, { poses }).report;
    if (!report.ok || !report.durationEstimate) throw new Error("Invalid v2 duration projection");
    summaries.push({ practiceId, title: draft.script.title, summaryShort: draft.script.catalogue.summaryShort, version: draft.script.version,
      durationSec: report.durationEstimate.typicalSec, publishedAt: accepted.acceptedAt, releaseId: accepted.sha, coverUrl });
    sources.push({ practiceId, sha: accepted.sha, equipmentSha: digest(json({ semantic: equipment.semanticHashes, images: equipment.imageHashes })) });
    acceptedDraftIds.push(accepted.draftId);
  }
  add("data/content/yasuragi/catalog.json", json({ format: "kcl.yasuragi.catalog.v1", practices: summaries }));
  let legacyPracticeCount = 0;
  if (legacy) {
    const projectedLegacy = await projectKclYasuragiV1();
    legacyPracticeCount = projectedLegacy.counts.practices;
    const known = new Set(files.map(item => item.path));
    for (const file of projectedLegacy.files) {
      if (known.has(file.path)) {
        const existing = files.find(item => item.path === file.path)!;
        if (existing.sha256 !== file.sha256) throw new Error("Conflicting Yasuragi public asset");
      } else { files.push(file); known.add(file.path); }
    }
  }
  const after = await readKclPoseCatalogue();
  if (after?.sha !== catalogue.sha) throw new Error("Yasuragi catalogue changed during projection");
  const missingV2Ids = full?.source.v2.expectedActiveIds.filter(id => !names.includes(`${id}.json`)) ?? [];
  const trustedIdentity = !!full && !!process.env.KCL_YASURAGI_TRUSTED_SOURCE_ID &&
    full.body.sourceIdentity === process.env.KCL_YASURAGI_TRUSTED_SOURCE_ID &&
    !kclFixtureSourceIdentity(full.body.sourceIdentity);
  const adoption = await readKclOwnerAdoption(root);
  const ownerAdopted = !!adoption && adoption.yasuragiSha === catalogue.sha &&
    adoption.v1Sha === legacy?.sha && adoption.poses === poseProjection.poseCount &&
    adoption.images === poseProjection.imageCount && legacy?.expectedActiveIds.length === 0 &&
    names.length === 0 && summaries.length === 0;
  const releaseBlockers = ownerAdopted ? [] : [
    ...(!full ? ["A teljes v1/v2 aláírt Yasuragi-forrásleltár hiányzik."] : []),
    ...(full && !full.approved ? ["A teljes Yasuragi-forrás jóváhagyott importnyugtája hiányzik."] : []),
    ...(!trustedIdentity ? ["Az igazolt éles Yasuragi-forrásazonosság hiányzik vagy eltér."] : []),
    ...(!legacy ? ["A natív v1 migrációs leltár hiányzik."] :
      !fullV1Matches ? ["Az aktív v1 kiadások és képek nem egyeznek a teljes signed forrásalappal."] : []),
    ...(missingV2Ids.length ? [`A forrásban aktív v2 gyakorlások helyi tulajdonosi elfogadása hiányzik: ${missingV2Ids.join(", ")}.`] : []),
    ...(unverifiedAcceptedIds.length ? [`A v2 gyakorlások provenienciája vagy elfogadása nem igazolt: ${unverifiedAcceptedIds.join(", ")}.`] : []),
  ];
  files.sort((a, b) => a.path.localeCompare(b.path));
  return { module: "yasuragi" as const, readyForRelease: releaseBlockers.length === 0,
    acceptedSha: digest(json({ catalogueSha: catalogue.sha, sources, legacySha: legacy?.sha ?? null,
      fullExportSha: full?.sourceExportSha ?? null, fullReceiptSha: full?.receiptSha ?? null })),
    files, counts: { practices: summaries.length, poses: assets.size, cataloguePoses: poseProjection.poseCount,
      equipmentImages: equipmentAssets.size, covers: covers.size, legacyPractices: legacyPracticeCount },
    missingLegacyInventory: !legacy, provenance: ownerAdopted ? "owner-adopted" as const :
      releaseBlockers.length === 0 ? "verified-live" as const : "fixture" as const,
    releaseBlockers: [...releaseBlockers, ...(!ownerAdopted && !full && legacy && !legacyApproved ?
      ["A v1-only leltár nyugtája nem igazolja a teljes v1/v2 modult."] : [])],
    acceptedDraftIds, acceptedPractices: summaries };
  });
}
