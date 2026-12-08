import type { Metadata } from "next";
import { isAdminRequest } from "@/lib/adminAuth";
import YasuragiCatalogue from "@/features/yasuragi/components/YasuragiCatalogue";
import { orderPublicPractices, phaseAt } from "@/features/yasuragi/lib/catalogue-ui";
import { listCurrentPublicPractices } from "@/features/yasuragi/lib/practice-public-read";

export const metadata: Metadata = { title: "Yasuragi – Gyakorlások | Kincstartó" };
export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function YasuragiCataloguePage() {
  const isAdmin = await isAdminRequest();
  const phase = phaseAt(new Date());
  let practices: Awaited<ReturnType<typeof listCurrentPublicPractices>> = [];
  let unavailable = false;
  try {
    practices = orderPublicPractices(await listCurrentPublicPractices(), phase);
  } catch {
    unavailable = true;
  }
  return <YasuragiCatalogue practices={practices} phase={phase} isAdmin={isAdmin} showGuide unavailable={unavailable}/>;
}
