import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PUBLICATION_ID } from "@/features/yasuragi/lib/practice-release-core";
import { readCurrentPublicPractice } from "@/features/yasuragi/lib/practice-public-read";
import { isAdminRequest } from "@/lib/adminAuth";
import { visualVariant } from "@/features/yasuragi/lib/catalogue-ui";
import { formatPracticeDuration } from "@/features/yasuragi/lib/practice-detail";
import YasuragiPracticeDetail from "@/features/yasuragi/components/YasuragiPracticeDetail";
import { listRepoKclV2Practices, readRepoKclV2Practice } from "@/lib/kclYasuragiRepo";
import { listRepoKclV1Practices, readRepoKclV1Practice } from "@/lib/kclYasuragiV1Repo";
import { inspectPracticeV2 } from "@/features/yasuragi/lib/practice-v2-validator";
import { privateDetailFacts } from "@/features/yasuragi/lib/practice-detail";
import { readLocalKclAcceptedV2 } from "@/lib/kclYasuragiLocalRead";
import { kclSourceMode } from "@/lib/kclWorkspace";

export const dynamic = "force-dynamic";
export const revalidate = 0;
type Props = { params: Promise<{ practiceId: string }> };
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { practiceId } = await params;
  const mode = kclSourceMode("yasuragi");
  if (!PUBLICATION_ID.test(practiceId)) return { title: "Gyakorlás nem található | Yasuragi" };
  if (mode === "local") {
    if (!(await isAdminRequest())) return { title: "Gyakorlás nem található | Yasuragi" };
    const local = await readLocalKclAcceptedV2(practiceId);
    return { title: local ? `${local.summary.title} | Yasuragi` : "Gyakorlás nem található | Yasuragi" };
  }
  if (mode === "repo" || mode === "gradual") {
    const v2 = await listRepoKclV2Practices();
    const row = v2.find(item => item.practiceId === practiceId);
    if (row) return { title: `${row.title} | Yasuragi` };
  }
  if (mode === "repo") {
    const v1 = await listRepoKclV1Practices();
    const row = v1.find(item => item.practiceId === practiceId);
    return { title: row ? `${row.title} | Yasuragi` : "Gyakorlás nem található | Yasuragi" };
  }
  const release = await readCurrentPublicPractice(practiceId).catch(() => null);
  return { title: release ? `${release.title} | Yasuragi` : "Gyakorlás nem található | Yasuragi" };
}
export default async function YasuragiPracticeDetailPage({ params }: Props) {
  const { practiceId } = await params;
  const mode = kclSourceMode("yasuragi");
  if (!PUBLICATION_ID.test(practiceId)) notFound();
  if (mode === "local") {
    if (!(await isAdminRequest())) notFound();
    const local = await readLocalKclAcceptedV2(practiceId);
    if (local) {
      const facts = privateDetailFacts(local.script, local.report);
      const poses = Object.fromEntries(Object.entries(local.poses).map(([id, pose]) => [id, { id, name: pose.name, imageUrl: pose.imageUrl }]));
      return <YasuragiPracticeDetail {...facts} mode="public" isAdmin
        accent={visualVariant(practiceId)} backHref="/yasuragi" backLabel="Vissza a gyakorlásokhoz"
        v2={{ ...facts, coverUrl: local.coverUrl, poses, equipment: local.equipment, posePreviewsUnavailable: false }}
        startHref={`/yasuragi/${encodeURIComponent(practiceId)}/play`} startLabel="Indítás" />;
    }
    notFound();
  }
  if (mode === "repo" || mode === "gradual") {
    const v2 = await listRepoKclV2Practices();
    if (v2.some(item => item.practiceId === practiceId)) {
      const release = await readRepoKclV2Practice(process.cwd(), practiceId);
      const report = inspectPracticeV2(release.script, { poses: release.poses }).report;
      const facts = privateDetailFacts(release.script, report);
      const poses = Object.fromEntries(Object.entries(release.poses).map(([id, pose]) => [id, { id, name: pose.name, imageUrl: pose.imageUrl }]));
      return <YasuragiPracticeDetail {...facts} mode="public" isAdmin={await isAdminRequest()}
        accent={visualVariant(practiceId)} backHref="/yasuragi" backLabel="Vissza a gyakorlásokhoz"
        v2={{ ...facts, coverUrl: release.coverUrl, poses, equipment: release.equipment, posePreviewsUnavailable: false }}
        startHref={`/yasuragi/${encodeURIComponent(practiceId)}/play`} startLabel="Indítás" />;
    }
  }
  const release = mode === "repo"
    ? (await listRepoKclV1Practices()).some(item => item.practiceId === practiceId)
      ? await readRepoKclV1Practice(process.cwd(), practiceId) : null
    : await readCurrentPublicPractice(practiceId);
  if (!release) notFound();
  // The frozen v1 release has no authored cover, focus tags or featured selection.
  return <YasuragiPracticeDetail mode="public" isAdmin={await isAdminRequest()}
    title={release.title} duration={{ label: formatPracticeDuration(release.durationSec) }}
    accent={visualVariant(release.practiceId)}
    summary="A gyakorlás lejátszása a következő oldalon indulhat el. A kezdésről és a szüneteltetésről te döntesz."
    backHref="/yasuragi" backLabel="Vissza a gyakorlásokhoz"
    startHref={`/yasuragi/${encodeURIComponent(practiceId)}/play`} startLabel="Indítás" />;
}
