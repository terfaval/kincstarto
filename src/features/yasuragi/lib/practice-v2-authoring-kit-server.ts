import "server-only";
import { readEquipmentPolicy } from "@/lib/kclEquipmentStore";
import { z } from "zod";
import { PoseSchema } from "@/lib/yogiKnowledgeSchema";
import { ALLOWED_PROPS, AUTHORING_PROPS, buildEquipmentAuthoringPolicy } from "@/lib/yogiPropCatalog";
import { getYogiKnowledgeStore } from "@/lib/yogiKnowledgeStore";
import { buildV2AuthoringKit } from "@/features/yasuragi/lib/practice-v2-authoring-kit";
import { readFamilyRegistry } from "@/features/yasuragi/lib/pose-family-registry";
import { getFamilyRegistryBackend } from "@/features/yasuragi/lib/pose-family-registry-store";
import { buildYasuragiPosePreviews } from "@/features/yasuragi/lib/practice-library";
import pilot from "../../../../data/yogi/pose-families.pilot.v1.json";
import { cloudDraftsEnabled } from "./kcl02-cloud-drafts";

export async function readNativeV2AuthoringKit() {
  const cloud = cloudDraftsEnabled();
  const registry = cloud ? null : await readFamilyRegistry(getFamilyRegistryBackend(), pilot);
  const { poses, revision } = await getYogiKnowledgeStore().readPoseSnapshot();
  const available = cloud ? poses.filter(pose => pose.status === "active" && pose.content_status === "published" &&
    pose.mannequin_angled?.status === "verified" && Boolean(pose.mannequin_angled.asset_ref)) : poses;
  const previews = buildYasuragiPosePreviews(available);
  const kit = buildV2AuthoringKit(available, cloud ? AUTHORING_PROPS : ALLOWED_PROPS, new Date().toISOString(), {
    catalogueRevision: revision, registry, previews,
  });
  // The canonical PoseSchema must be included; never substitute a hand-written subset.
  const poseSchema = z.toJSONSchema(PoseSchema);
  if (!cloud) return { ...kit, equipmentPolicy: await readEquipmentPolicy(), poseSchema };
  return { ...kit, familyCatalogue: null, purpose: "KCL-02 online pilot: kizárólag kiadott ászanákra épülő új v2 gyakorlások.",
    outputFormats: { direct: "yasuragi.practice.v2", note: "Csak közvetlen v2 gyakorlás; pózjavaslat és szerzői projekt nem támogatott." },
    limits: { ...kit.limits, maxPoseProposals: 0 },
    editorialRules: kit.editorialRules.filter(rule => !/javaslatot készíts|pózjavaslat|szerkeszthető ászanaadatlap|legacyKeys/.test(rule)),
    variationContract: { ...kit.variationContract, familyCatalogue: "Az online pilotban nincs igazolt pózcsalád-javaslati forrás; csak az explicit kiadott pózazonosítókat használd." },
    proposalContract: null, equipmentPolicy: buildEquipmentAuthoringPolicy(AUTHORING_PROPS), poseSchema };
}
