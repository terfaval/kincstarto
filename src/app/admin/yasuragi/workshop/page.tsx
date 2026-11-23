import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { isAdminRequest } from "@/lib/adminAuth";
import YasuragiWorkshopOverview from "@/features/yasuragi/components/YasuragiWorkshopOverview";

export const metadata: Metadata = {
  title: "Yasuragi Műhely – tervezetek",
  robots: { index: false, follow: false },
};
export const dynamic = "force-dynamic";
export const revalidate = 0;

/** Only admin users may view cross-format draft metadata. No client release access. */
export default async function YasuragiWorkshopPage() {
  if (!(await isAdminRequest())) redirect("/login");
  return <YasuragiWorkshopOverview />;
}
