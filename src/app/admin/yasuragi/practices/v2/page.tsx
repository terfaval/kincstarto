import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { isAdminRequest } from "@/lib/adminAuth";
import YasuragiV2DraftAdmin from "@/features/yasuragi/components/YasuragiV2DraftAdmin";

export const metadata: Metadata = { title: "Yasuragi – v2 tervezetek" };
export const dynamic = "force-dynamic";
export default async function YasuragiV2PracticesPage() {
  if (!(await isAdminRequest())) redirect("/login");
  return <YasuragiV2DraftAdmin />;
}
