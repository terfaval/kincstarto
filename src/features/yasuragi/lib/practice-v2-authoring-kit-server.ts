import "server-only";
import { readEquipmentPolicy } from "@/lib/kclEquipmentStore";
import { z } from "zod";
import { PoseSchema } from "@/lib/yogiKnowledgeSchema";
import { ALLOWED_PROPS } from "@/lib/yogiPropCatalog";
import { getYogiKnowledgeStore } from "@/lib/yogiKnowledgeStore";
import { buildV2AuthoringKit } from "@/features/yasuragi/lib/practice-v2-authoring-kit";
import { readFamilyRegistry } from "@/features/yasuragi/lib/pose-family-registry";
import { getFamilyRegistryBackend } from "@/features/yasuragi/lib/pose-family-registry-store";
import { buildYasuragiPosePreviews } from "@/features/yasuragi/lib/practice-library";
import pilot from "../../../../data/yogi/pose-families.pilot.v1.json";

export async function readNativeV2AuthoringKit() {
  const registry = await readFamilyRegistry(getFamilyRegistryBackend(), pilot);
  const { poses, revision } = await getYogiKnowledgeStore().readPoseSnapshot();
  const previews = buildYasuragiPosePreviews(poses);
  const kit = buildV2AuthoringKit(poses, ALLOWED_PROPS, new Date().toISOString(), {
    catalogueRevision: revision, registry, previews,
  });
  // The canonical PoseSchema must be included; never substitute a hand-written subset.
  const poseSchema = z.toJSONSchema(PoseSchema);
  return { ...kit, equipmentPolicy: await readEquipmentPolicy(), poseSchema };
}
