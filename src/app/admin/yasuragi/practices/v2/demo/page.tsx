import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { isAdminRequest } from "@/lib/adminAuth";
import { ALLOWED_PROPS } from "@/lib/yogiPropCatalog";
import { buildYasuragiPosePreviews } from "@/features/yasuragi/lib/practice-library";
import { getYogiKnowledgeStore } from "@/lib/yogiKnowledgeStore";
import { buildV2HoldSwitchGuides } from "@/features/yasuragi/lib/practice-v2-hold-switch";
import { inspectPracticeV2 } from "@/features/yasuragi/lib/practice-v2-validator";
import { toClientPosePreviews } from "@/features/yasuragi/lib/practice-preview-bridge";
import { YASURAGI_V2_UX_DEMO } from "@/features/yasuragi/lib/practice-v2-ux-demo";
import YasuragiV2Player from "@/features/yasuragi/components/YasuragiV2Player";

export const metadata: Metadata = {
  title: "Yasuragi v2 – helyi UI-próba",
  robots: { index: false, follow: false },
};
export const dynamic = "force-dynamic";
export const revalidate = 0;

/** Auth first, production 404 second. Never reads or saves drafts or releases. */
export default async function YasuragiV2DemoPage() {
  if (!(await isAdminRequest())) redirect("/login");
  if (process.env.NODE_ENV === "production") notFound();
  const canonical = await getYogiKnowledgeStore().listPoses();
  const all = buildYasuragiPosePreviews(canonical);
  const { report, script } = inspectPracticeV2(YASURAGI_V2_UX_DEMO, {
    poses: all, equipmentKeys: ALLOWED_PROPS,
  });
  if (!report.ok || !script || report.previewImagesAvailable !== true) {
    return <main style={{ maxWidth: 720, margin: "40px auto", padding: 24 }}>
      <h1>A helyi UI-próba képei nem elérhetők</h1>
      <p>A demo csak a valós ászanatárból tölthet képeket, és hiányzó képek esetén megáll. Nem készít új képet vagy tervezetet.</p>
      <Link href="/admin/yasuragi/practices/v2">Vissza a Műhelybe</Link>
    </main>;
  }
  const ids = new Set([...report.requiredPoseIds, ...report.optionalPoseIds]);
  const poses = toClientPosePreviews(Object.fromEntries(Object.entries(all).filter(([id]) => ids.has(id))));
  return <YasuragiV2Player key="yasuragi-ui-demo" script={script} poses={poses} switchGuides={buildV2HoldSwitchGuides(script, canonical, poses)} mode="private-preview" />;
}
