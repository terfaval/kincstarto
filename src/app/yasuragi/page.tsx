import type { Metadata } from "next";
import { isAdminRequest } from "@/lib/adminAuth";
import YasuragiCatalogue from "@/features/yasuragi/components/YasuragiCatalogue";
import { orderPublicPractices, phaseAt } from "@/features/yasuragi/lib/catalogue-ui";
import { listCurrentPublicPractices } from "@/features/yasuragi/lib/practice-public-read";
import { listRepoKclV2Practices } from "@/lib/kclYasuragiRepo";
import { listRepoKclV1Practices } from "@/lib/kclYasuragiV1Repo";
import { loadKclGradualYasuragiCatalogue } from "@/features/yasuragi/lib/kcl-catalogue-source";
import { listLocalKclAcceptedV2 } from "@/lib/kclYasuragiLocalRead";
import { kclSourceMode } from "@/lib/kclWorkspace";
import Link from "next/link";

export const metadata: Metadata = { title: "Yasuragi – Gyakorlások | Kincstartó" };
export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function YasuragiCataloguePage() {
  const isAdmin = await isAdminRequest();
  const mode = kclSourceMode("yasuragi");
  const phase = phaseAt(new Date());
  let practices: Awaited<ReturnType<typeof listCurrentPublicPractices>> = [];
  let unavailable = false;
  let partialUnavailable = false;
  if (mode === "local") {
    if (isAdmin) {
      try { practices = orderPublicPractices(await listLocalKclAcceptedV2(), phase); }
      catch { unavailable = true; }
    } else unavailable = true;
  } else if (mode === "repo" || mode === "gradual") {
    const v1Read = mode === "repo" ? listRepoKclV1Practices : listCurrentPublicPractices;
    const result = await loadKclGradualYasuragiCatalogue(v1Read, listRepoKclV2Practices, phase);
    practices = result.practices; unavailable = result.unavailable; partialUnavailable = result.partialUnavailable;
  } else {
    try { practices = orderPublicPractices(await listCurrentPublicPractices(), phase); }
    catch { unavailable = true; }
  }
  return <>
    {mode === "repo" && <p style={{ textAlign: "center", margin: "1rem" }}><Link href="/yasuragi/asanas">Ászanatár megnyitása</Link></p>}
    <YasuragiCatalogue practices={practices} phase={phase} isAdmin={isAdmin} showGuide unavailable={unavailable} partialUnavailable={partialUnavailable}/>
  </>;
}
