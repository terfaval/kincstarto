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
import { readRepoKclV2Practice } from "@/lib/kclYasuragiRepo";
import { readRepoKclV1Practice } from "@/lib/kclYasuragiV1Repo";
import { readCurrentPublicPractice } from "@/features/yasuragi/lib/practice-public-read";
import { readLocalKclAcceptedV2 } from "@/lib/kclYasuragiLocalRead";
import { inspectPracticeV2 } from "@/features/yasuragi/lib/practice-v2-validator";

export const metadata: Metadata = { title: "Yasuragi – Gyakorlások | Kincstartó" };
export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function YasuragiCataloguePage() {
  const isAdmin = await isAdminRequest();
  const mode = kclSourceMode("yasuragi");
  const phase = phaseAt(new Date());
  let practices: Awaited<ReturnType<typeof listCurrentPublicPractices>> = [];
  const v2Ids = new Set<string>();
  let unavailable = false;
  let partialUnavailable = false;
  if (mode === "local") {
    if (isAdmin) {
      try { practices = orderPublicPractices(await listLocalKclAcceptedV2(), phase); }
      catch { unavailable = true; }
    } else unavailable = true;
  } else if (mode === "repo" || mode === "gradual") {
    const v1Read = mode === "repo" ? listRepoKclV1Practices : listCurrentPublicPractices;
    const result = await loadKclGradualYasuragiCatalogue(v1Read, async () => { const rows = await listRepoKclV2Practices(); rows.forEach(row => v2Ids.add(row.practiceId)); return rows; }, phase);
    practices = result.practices; unavailable = result.unavailable; partialUnavailable = result.partialUnavailable;
  } else {
    try { practices = orderPublicPractices(await listCurrentPublicPractices(), phase); }
    catch { unavailable = true; }
  }
  // Resolve each card through the same gated readers, in bounded batches.
  for (let start = 0; start < practices.length; start += 6) {
    await Promise.all(practices.slice(start, start + 6).map(async (featured, offset) => {
    const index = start + offset;
    try {
      const v2 = mode === "local" && isAdmin ? await readLocalKclAcceptedV2(featured.practiceId)
        : v2Ids.has(featured.practiceId) ? await readRepoKclV2Practice(process.cwd(), featured.practiceId) : null;
      if (v2) {
        const report = inspectPracticeV2(v2.script, { poses: v2.poses }).report;
        const ids = [...(v2.script.catalogue.featuredPoseIds ?? []), ...report.requiredPoseIds, ...report.optionalPoseIds];
        const pose = ids.map(id => Object.hasOwn(v2.poses, id) ? v2.poses[id] : undefined).find(p => p?.imageUrl.startsWith("/") && !p.imageUrl.startsWith("//"));
        if (pose) practices[index] = { ...featured, heroPose: { name: pose.name, imageUrl: pose.imageUrl } };
      } else if (mode !== "local" && !v2Ids.has(featured.practiceId)) {
        const release = mode === "repo" ? await readRepoKclV1Practice(process.cwd(), featured.practiceId) : await readCurrentPublicPractice(featured.practiceId);
        const pose = release?.releaseId === featured.releaseId ? Object.values(release.poses).find(p => p.imageUrl.startsWith("/") && !p.imageUrl.startsWith("//")) : undefined;
        if (pose) practices[index] = { ...featured, heroPose: { name: pose.name, imageUrl: pose.imageUrl } };
      }
    } catch { /* Optional card media must not make the catalogue unavailable. */ }
    }));
  }
  return <>
    <YasuragiCatalogue practices={practices} phase={phase} isAdmin={isAdmin} showGuide unavailable={unavailable} partialUnavailable={partialUnavailable}/>
    {mode === "repo" && <p style={{ textAlign: "center", margin: "1rem" }}><a href="/yasuragi/asanas">Ászanatár megnyitása</a></p>}
  </>;
}
