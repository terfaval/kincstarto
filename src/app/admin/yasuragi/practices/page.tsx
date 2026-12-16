import { redirect } from "next/navigation";
import { isAdminRequest } from "@/lib/adminAuth";
import type { Metadata } from "next";
import YasuragiPracticeAdmin from "@/features/yasuragi/components/YasuragiPracticeAdmin";
import { YasuragiAdminFrame } from "@/features/yasuragi/components/YasuragiSurface";

export const metadata: Metadata = { title: "Yasuragi – gyakorlástervezetek" };
export const dynamic = "force-dynamic";
type Props = { searchParams: Promise<{ draft?: string | string[] }> };
const DRAFT_ID = /^[0-9]{13}-[0-9a-f-]{36}\.json$/;
export default async function YasuragiPracticesPage({ searchParams }: Props) {
  if (!(await isAdminRequest())) redirect("/login");
  const rawDraft = (await searchParams).draft;
  const initialDraftId = typeof rawDraft === "string" && DRAFT_ID.test(rawDraft) ? rawDraft : null;
  return <YasuragiAdminFrame><YasuragiPracticeAdmin initialDraftId={initialDraftId} /></YasuragiAdminFrame>;
}
