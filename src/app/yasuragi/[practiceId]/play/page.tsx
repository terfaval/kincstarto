import type { Metadata } from "next";
import { notFound } from "next/navigation";
import YasuragiPrototype from "@/features/yasuragi/components/YasuragiPrototype";
import { PUBLICATION_ID } from "@/features/yasuragi/lib/practice-release-core";
import { readCurrentPublicPractice } from "@/features/yasuragi/lib/practice-public-read";
import { listRepoKclV2Practices, readRepoKclV2Practice } from "@/lib/kclYasuragiRepo";
import { listRepoKclV1Practices, readRepoKclV1Practice } from "@/lib/kclYasuragiV1Repo";
import YasuragiV2Player from "@/features/yasuragi/components/YasuragiV2Player";
import { isAdminRequest } from "@/lib/adminAuth";
import { readLocalKclAcceptedV2 } from "@/lib/kclYasuragiLocalRead";

export const metadata: Metadata = { title: "Gyakorlás lejátszása | Yasuragi" };
export const dynamic = "force-dynamic";
export const revalidate = 0;
type Props = { params: Promise<{ practiceId: string }> };
export default async function YasuragiPublicPlayer({ params }: Props) {
  const { practiceId } = await params;
  if (!PUBLICATION_ID.test(practiceId)) notFound();
  if (process.env.KCL_LOCAL_MODE === "1" && await isAdminRequest()) {
    const local = await readLocalKclAcceptedV2(practiceId);
    if (local) return <YasuragiV2Player key={local.summary.releaseId} script={local.script} poses={local.poses} switchGuides={local.switchGuides} mode="public" returnHref={`/yasuragi/${encodeURIComponent(practiceId)}`} />;
  }
  if (process.env.KCL_YASURAGI_REPO_READ === "1" || process.env.KCL_YASURAGI_GRADUAL_READ === "1") {
    const listed = await listRepoKclV2Practices().catch(error => {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
      throw error;
    });
    if (listed.some(item => item.practiceId === practiceId)) {
      const publicV2 = await readRepoKclV2Practice(process.cwd(), practiceId);
      return <YasuragiV2Player key={practiceId} script={publicV2.script} poses={publicV2.poses} switchGuides={publicV2.switchGuides} mode="public" returnHref={`/yasuragi/${encodeURIComponent(practiceId)}`} />;
    }
  }
  const release = process.env.KCL_YASURAGI_REPO_READ === "1"
    ? (await listRepoKclV1Practices()).some(item => item.practiceId === practiceId)
      ? await readRepoKclV1Practice(process.cwd(), practiceId) : null
    : await readCurrentPublicPractice(practiceId);
  if (!release) notFound();
  return <YasuragiPrototype key={release.releaseId} script={release.script} poses={release.poses} title={release.title} fixture={false} publicMode />;
}
