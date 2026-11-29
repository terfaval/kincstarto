import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PUBLICATION_ID } from "@/features/yasuragi/lib/practice-release-core";
import { readCurrentPublicPractice } from "@/features/yasuragi/lib/practice-public-read";
import { isAdminRequest } from "@/lib/adminAuth";
import { visualVariant } from "@/features/yasuragi/lib/catalogue-ui";
import { formatPracticeDuration } from "@/features/yasuragi/lib/practice-detail";
import YasuragiPracticeDetail from "@/features/yasuragi/components/YasuragiPracticeDetail";

export const dynamic = "force-dynamic";
export const revalidate = 0;
type Props = { params: Promise<{ practiceId: string }> };
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { practiceId } = await params;
  if (!PUBLICATION_ID.test(practiceId)) return { title: "Gyakorlás nem található | Yasuragi" };
  const release = await readCurrentPublicPractice(practiceId).catch(() => null);
  return { title: release ? `${release.title} | Yasuragi` : "Gyakorlás nem található | Yasuragi" };
}
export default async function YasuragiPracticeDetailPage({ params }: Props) {
  const { practiceId } = await params;
  if (!PUBLICATION_ID.test(practiceId)) notFound();
  const release = await readCurrentPublicPractice(practiceId);
  if (!release) notFound();
  // The frozen v1 release has no authored cover, focus tags or featured selection.
  return <YasuragiPracticeDetail mode="public" isAdmin={await isAdminRequest()}
    title={release.title} duration={{ label: formatPracticeDuration(release.durationSec) }}
    accent={visualVariant(release.practiceId)}
    summary="A gyakorlás lejátszása a következő oldalon indulhat el. A kezdésről és a szüneteltetésről te döntesz."
    backHref="/yasuragi" backLabel="Vissza a gyakorlásokhoz"
    startHref={`/yasuragi/${encodeURIComponent(practiceId)}/play`} startLabel="Indítás" />;
}
