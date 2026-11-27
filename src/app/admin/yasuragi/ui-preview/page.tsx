import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { isAdminRequest } from "@/lib/adminAuth";
import YasuragiCatalogue from "@/features/yasuragi/components/YasuragiCatalogue";
import type { PublicPracticeSummary } from "@/features/yasuragi/lib/practice-release-core";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Yasuragi – privát UI-próba" };

const previews: PublicPracticeSummary[] = [
  ["finom-reggeli", "Finom reggeli átmozgatás", 18],
  ["rovid-szunet", "Rövid mozgásszünet", 9],
  ["belso-egyensuly", "Belső egyensúly", 22],
  ["foldon-dolgozas", "Földön dolgozás", 60],
  ["esti-lelassulas", "Esti lelassulás", 25],
  ["finom-atmozgatás", "Finom átmozgatás", 12],
].map(([practiceId, title, minutes]) => ({
  practiceId: String(practiceId), title: String(title), durationSec: Number(minutes) * 60,
  version: "ui-preview", releaseId: "ui-preview", publishedAt: "2026-11-27T00:00:00.000Z",
}));

/** This view is admin-only and never reads or publishes real drafts or example data. */
export default async function YasuragiUiPreview() {
  if (!(await isAdminRequest())) redirect("/login");
  return <YasuragiCatalogue practices={previews} phase="morning" isAdmin preview/>;
}
