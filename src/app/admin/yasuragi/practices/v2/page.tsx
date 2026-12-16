import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { isAdminRequest } from "@/lib/adminAuth";
import YasuragiV2DraftAdmin from "@/features/yasuragi/components/YasuragiV2DraftAdmin";
import { YasuragiAdminFrame } from "@/features/yasuragi/components/YasuragiSurface";
import { cloudDraftsEnabled, cloudDraftsRequired } from "@/features/yasuragi/lib/kcl02-cloud-drafts";
import { notFound } from "next/navigation";

export const metadata: Metadata = { title: "Yasuragi – v2 tervezetek" };
export const dynamic = "force-dynamic";
type Props = { searchParams: Promise<{ draft?: string | string[]; view?: string | string[] }> };
const DRAFT_ID = /^[0-9]{13}-[0-9a-f-]{36}\.json$/;
export default async function YasuragiV2PracticesPage({ searchParams }: Props) {
  if (!(await isAdminRequest())) redirect("/login");
  if (cloudDraftsRequired() && !cloudDraftsEnabled()) notFound();
  const params = await searchParams;
  const rawDraft = params.draft;
  const initialDraftId = typeof rawDraft === "string" && DRAFT_ID.test(rawDraft) ? rawDraft : null;
  return <YasuragiAdminFrame><YasuragiV2DraftAdmin initialDraftId={initialDraftId} initialAuthoring={params.view === "authoring"} cloudPilot={cloudDraftsEnabled()} /></YasuragiAdminFrame>;
}
