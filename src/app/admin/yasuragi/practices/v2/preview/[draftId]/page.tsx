import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { isAdminRequest } from "@/lib/adminAuth";
import { ALLOWED_PROPS } from "@/lib/yogiPropCatalog";
import { buildYasuragiPosePreviews } from "@/features/yasuragi/lib/practice-library";
import { getYogiKnowledgeStore } from "@/lib/yogiKnowledgeStore";
import { buildV2HoldSwitchGuides } from "@/features/yasuragi/lib/practice-v2-hold-switch";
import { readPracticeV2Draft } from "@/features/yasuragi/lib/practice-v2-draft-store";
import { inspectPracticeV2 } from "@/features/yasuragi/lib/practice-v2-validator";
import { toClientPosePreviews } from "@/features/yasuragi/lib/practice-preview-bridge";
import YasuragiV2Player from "@/features/yasuragi/components/YasuragiV2Player";

export const metadata: Metadata = { title: "Privát v2 lejátszópróba | Yasuragi", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";
export const revalidate = 0;

type Props = { params: Promise<{ draftId: string }> };
const DRAFT_ID = /^[0-9]{13}-[0-9a-f-]{36}\.json$/;

/** This route must stay ADMIN-ONLY until a separate frozen v2 public release exists. */
export default async function YasuragiV2BrowserRehearsal({ params }: Props) {
  if (!(await isAdminRequest())) redirect("/login");
  const { draftId } = await params;
  if (!DRAFT_ID.test(draftId)) notFound();
  const draft = await readPracticeV2Draft(draftId);
  if (!draft) notFound();
  const canonical = await getYogiKnowledgeStore().listPoses();
  const all = buildYasuragiPosePreviews(canonical);
  const { report, script } = inspectPracticeV2(draft.script, { poses: all, equipmentKeys: ALLOWED_PROPS });
  if (!report.ok || !script || !report.previewImagesAvailable || report.warnings.some(item => item.code === "UNKNOWN_EQUIPMENT")) {
    return <main style={{ padding: "30px", maxWidth: 800, margin: "auto" }}>
      <h1>A v2 lejátszópróba nem indítható</h1>
      <p>A mentett verzió szerkezeti vagy képi függőségei megváltoztak. A piszkozat megmaradt; először a v2 adminban ellenőrizd a blokkoló hiányokat.</p>
      <Link href="/admin/yasuragi/practices/v2">Vissza a v2 tervezetekhez</Link>
    </main>;
  }
  const ids = new Set([...report.requiredPoseIds, ...report.optionalPoseIds]);
  const poses = toClientPosePreviews(Object.fromEntries(Object.entries(all).filter(([id]) => ids.has(id))));
  return <YasuragiV2Player key={draft.sha256} script={script} poses={poses} switchGuides={buildV2HoldSwitchGuides(script, canonical, poses)} mode="private-preview" />;
}
