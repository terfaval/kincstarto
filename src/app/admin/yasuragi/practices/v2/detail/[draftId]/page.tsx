import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { isAdminRequest } from "@/lib/adminAuth";
import { ALLOWED_PROPS } from "@/lib/yogiPropCatalog";
import { loadYasuragiPosePreviews } from "@/features/yasuragi/lib/practice-library";
import { readPracticeV2Draft } from "@/features/yasuragi/lib/practice-v2-draft-store";
import { inspectPracticeV2 } from "@/features/yasuragi/lib/practice-v2-validator";
import { coverPrivatePreviewUrl } from "@/features/yasuragi/lib/practice-cover-id";
import { privateDetailFacts, detailPreviewCanOpen } from "@/features/yasuragi/lib/practice-detail";
import YasuragiPracticeDetail from "@/features/yasuragi/components/YasuragiPracticeDetail";
import { cloudDraftsEnabled, cloudDraftsRequired } from "@/features/yasuragi/lib/kcl02-cloud-drafts";

export const metadata: Metadata = { title: "Privát gyakorlás-adatlap | Yasuragi", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";
export const revalidate = 0;
const DRAFT_ID = /^[0-9]{13}-[0-9a-f-]{36}\.json$/;
type Props = { params: Promise<{ draftId: string }> };

/** Read-only protected projection of one immutable v2 draft, never a public release. */
export default async function YasuragiV2DetailPage({ params }: Props) {
  if (!(await isAdminRequest())) redirect("/login");
  if (cloudDraftsRequired() && !cloudDraftsEnabled()) notFound();
  const { draftId } = await params;
  if (!DRAFT_ID.test(draftId)) notFound();
  const draft = await readPracticeV2Draft(draftId);
  if (!draft) notFound();
  let all: Awaited<ReturnType<typeof loadYasuragiPosePreviews>> | undefined;
  try { all = await loadYasuragiPosePreviews(); }
  catch { /* The detail remains readable; the player stays blocked without verified inventory. */ }
  const { report } = inspectPracticeV2(draft.script, { poses: all, equipmentKeys: ALLOWED_PROPS });
  const facts = privateDetailFacts(draft.script, report);
  const poses: Record<string, { id: string; name: string; imageUrl: string | null }> = Object.fromEntries(
    facts.allPoseIds.flatMap(id => {
      const pose = all && Object.hasOwn(all, id) ? all[id] : undefined;
      return pose ? [[id, { id: pose.id, name: pose.name, imageUrl: pose.imageUrl || null }] as const] : [];
    }),
  );
  const canOpen = detailPreviewCanOpen(report);
  const blockedReason = !report.ok ? "A tervezet ellenőrzése hibát jelzett. Nézd át a Műhelyben." :
    !all ? "Az ászanatár jelenleg nem ellenőrizhető." :
    report.warnings.some(item => item.code === "UNKNOWN_EQUIPMENT") ? "A tervezetben ismeretlen eszközkulcs van. Ellenőrizd a Műhelyben." :
    "A próbalejátszáshoz szükséges ászanaképek még hiányoznak.";
  return <YasuragiPracticeDetail {...facts} mode="private" isAdmin
    backHref={`/admin/yasuragi/practices/v2?draft=${encodeURIComponent(draftId)}`} backLabel="Vissza ehhez a tervezethez"
    coverUrl={coverPrivatePreviewUrl(draft.script.catalogue.coverAssetId)}
    poses={poses} posePreviewsUnavailable={!all}
    startHref={canOpen ? `/admin/yasuragi/practices/v2/preview/${encodeURIComponent(draftId)}` : null}
    startLabel={facts.prestartChoice ? "Kezdési lehetőségek · próba" : "Próbalejátszás megnyitása"}
    blockedReason={canOpen ? undefined : blockedReason} />;
}
