import type { Metadata } from "next";
import { isAdminRequest } from "@/lib/adminAuth";
import YasuragiCatalogue from "@/features/yasuragi/components/YasuragiCatalogue";
import { orderPublicPractices, phaseAt } from "@/features/yasuragi/lib/catalogue-ui";
import { listCurrentPublicPractices } from "@/features/yasuragi/lib/practice-public-read";
import { listRepoKclV2Practices } from "@/lib/kclYasuragiRepo";
import { listRepoKclV1Practices } from "@/lib/kclYasuragiV1Repo";
import { loadKclGradualYasuragiCatalogue } from "@/features/yasuragi/lib/kcl-catalogue-source";
import { listLocalKclAcceptedV2 } from "@/lib/kclYasuragiLocalRead";

export const metadata: Metadata = { title: "Yasuragi – Gyakorlások | Kincstartó" };
export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function YasuragiCataloguePage() {
  const isAdmin = await isAdminRequest();
  const phase = phaseAt(new Date());
  let practices: Awaited<ReturnType<typeof listCurrentPublicPractices>> = [];
  let unavailable = false;
  let partialUnavailable = false;
  if (process.env.KCL_LOCAL_MODE === "1" && isAdmin) {
    const result = await loadKclGradualYasuragiCatalogue(listCurrentPublicPractices, listLocalKclAcceptedV2, phase);
    practices = result.practices; unavailable = result.unavailable; partialUnavailable = result.partialUnavailable;
  } else if (process.env.KCL_YASURAGI_REPO_READ === "1" || process.env.KCL_YASURAGI_GRADUAL_READ === "1") {
    const v1Read = process.env.KCL_YASURAGI_REPO_READ === "1" ? listRepoKclV1Practices : listCurrentPublicPractices;
    const result = await loadKclGradualYasuragiCatalogue(v1Read, () => listRepoKclV2Practices().catch(error => {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
        throw error;
      }), phase);
    practices = result.practices; unavailable = result.unavailable; partialUnavailable = result.partialUnavailable;
  } else {
    try { practices = orderPublicPractices(await listCurrentPublicPractices(), phase); }
    catch { unavailable = true; }
  }
  return <YasuragiCatalogue practices={practices} phase={phase} isAdmin={isAdmin} showGuide unavailable={unavailable} partialUnavailable={partialUnavailable}/>;
}
