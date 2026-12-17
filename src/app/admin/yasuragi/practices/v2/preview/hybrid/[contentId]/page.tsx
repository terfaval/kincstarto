import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { isAdminRequest } from "@/lib/adminAuth";
import { kclLocalRoot } from "@/lib/kclWorkspace";
import { localHybridWorkspace } from "@/lib/kclHybridWorkspace";
import { blobHybridWorkspace, kclHybridVercelBlobGateway } from "@/lib/kclHybridBlobWorkspace";
import { readKclPublishedYasuragiSnapshot, kclPublishedYasuragiVerifier } from "@/lib/kclHybridPublishedYasuragi";
import { readHybridYasuragiPracticeSnapshot } from "@/lib/kclHybridYasuragiPractice";
import { PoseSchema } from "@/lib/yogiKnowledgeSchema";
import { ALLOWED_PROPS } from "@/lib/yogiPropCatalog";
import type { KclEquipmentView } from "@/lib/kclYasuragiEquipment";
import { buildYasuragiPosePreviews } from "@/features/yasuragi/lib/practice-library";
import { inspectPracticeV2 } from "@/features/yasuragi/lib/practice-v2-validator";
import { buildV2HoldSwitchGuides } from "@/features/yasuragi/lib/practice-v2-hold-switch";
import { toClientPosePreviews } from "@/features/yasuragi/lib/practice-preview-bridge";
import YasuragiV2Player from "@/features/yasuragi/components/YasuragiV2Player";

export const metadata: Metadata = { title: "Privát HYB gyakorláspróba | Yasuragi", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";
export const revalidate = 0;
const ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/;
type Props = { params: Promise<{ contentId: string }>; searchParams: Promise<{ source?: string }> };

export default async function HybridYasuragiPreview({ params, searchParams }: Props) {
  if (!(await isAdminRequest())) redirect("/login");
  const { contentId } = await params;
  const { source } = await searchParams;
  if (!ID.test(contentId) || !["local", "online"].includes(source ?? "")) notFound();
  const workspace = source === "local" ? (() => {
    const root = kclLocalRoot();
    return root ? localHybridWorkspace(root, process.cwd(), async () => false) : null;
  })() : process.env.KCL_HYBRID_BLOB_READ_ENABLED === "1" && process.env.KCL_HYBRID_BLOB_READ_TOKEN ?
    blobHybridWorkspace(kclHybridVercelBlobGateway(process.env.KCL_HYBRID_BLOB_READ_TOKEN)) : null;
  if (!workspace) notFound();
  try {
    const published = await readKclPublishedYasuragiSnapshot();
    const verify = kclPublishedYasuragiVerifier(published);
    const exact = await readHybridYasuragiPracticeSnapshot(contentId, workspace, verify);
    if (!exact) notFound();
    const canonical = published.records.filter(row => row.identity.contentType === "asana")
      .map(row => PoseSchema.parse(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(row.payload))));
    const all = buildYasuragiPosePreviews(canonical);
    const { report, script } = inspectPracticeV2(exact.script, { poses: all, equipmentKeys: ALLOWED_PROPS });
    if (!report.ok || !script || !report.previewImagesAvailable || report.warnings.some(item => item.code === "UNKNOWN_EQUIPMENT"))
      throw new Error("Hybrid practice player dependencies incomplete");
    const ids = new Set([...report.requiredPoseIds, ...report.optionalPoseIds]);
    const poses = toClientPosePreviews(Object.fromEntries(Object.entries(all).filter(([id]) => ids.has(id))));
    const switchGuides = buildV2HoldSwitchGuides(script, canonical, poses);
    const equipmentRecords: Record<string, KclEquipmentView> = Object.create(null);
    for (const dependency of exact.dependencies.filter(item => item.target.contentType === "equipment")) {
      const row = published.records.find(item => item.identity.contentType === "equipment" &&
        item.identity.contentId === dependency.target.contentId && item.releaseId === dependency.releaseId);
      if (!row) throw new Error("Hybrid equipment dependency missing");
      const value: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(row.payload));
      if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Hybrid equipment payload invalid");
      const item = value as Record<string, unknown>;
      if (item.key !== dependency.target.contentId || typeof item.label !== "string" ||
        !["basic", "targeted", "legacy"].includes(String(item.tier)) ||
        !["surface", "portable", "environment"].includes(String(item.kind)) ||
        typeof item.use !== "string" || !(item.imageUrl === null || typeof item.imageUrl === "string"))
        throw new Error("Hybrid equipment payload invalid");
      equipmentRecords[dependency.target.contentId] = item as KclEquipmentView;
    }
    return <YasuragiV2Player key={exact.revisionId} script={script} poses={poses} switchGuides={switchGuides}
      equipmentRecords={equipmentRecords} mode="private-preview" returnHref="/admin/kcl-hybrid" />;
  } catch {
    return <main style={{ padding: "30px", maxWidth: 800, margin: "auto" }}>
      <h1>A HYB privát gyakorláspróba nem indítható</h1>
      <p>A szerzői revízió, a kiadott függőség vagy a média nem ellenőrizhető. Frissítsd a Műhely leltárát.</p>
      <Link href="/admin/kcl-hybrid">Vissza a szinkronizációs leltárhoz</Link>
    </main>;
  }
}
