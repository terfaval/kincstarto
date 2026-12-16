import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { isAdminRequest } from "@/lib/adminAuth";
import YasuragiV2VisualEditor from "@/features/yasuragi/components/YasuragiV2VisualEditor";
import { YasuragiAdminFrame } from "@/features/yasuragi/components/YasuragiSurface";
import { cloudDraftsRequired } from "@/features/yasuragi/lib/kcl02-cloud-drafts";

export const metadata: Metadata = {
  title: "V2 vizuális szerkesztő | Yasuragi Műhely",
  robots: { index: false, follow: false },
};
export const dynamic = "force-dynamic";
export const revalidate = 0;
const DRAFT_ID = /^[0-9]{13}-[0-9a-f-]{36}\.json$/;

type Props = { params: Promise<{ draftId: string }> };

/** UX04a: private editor; only the existing admin API may read/write immutable v2 drafts. */
export default async function YasuragiV2EditPage({ params }: Props) {
  if (!(await isAdminRequest())) redirect("/login");
  if (cloudDraftsRequired()) notFound();
  const { draftId } = await params;
  if (!DRAFT_ID.test(draftId)) notFound();
  return <YasuragiAdminFrame backHref="/admin/yasuragi/practices/v2" backLabel="Vissza a Yasuragi Műhelyhez"><YasuragiV2VisualEditor draftId={draftId} /></YasuragiAdminFrame>;
}
