import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { isAdminRequest } from "@/lib/adminAuth";
import { kclLocalRoot } from "@/lib/kclWorkspace";
import { readKaori } from "@/features/kaori/lib/store";
import { parsePublicKaori, publicKaori } from "@/features/kaori/lib/public";
import { kaoriReturnHref, parseKaoriTrialQuery, selectKaoriTrial } from "@/features/kaori/lib/preparationTrial";
import { KaoriPreparationTrial } from "@/features/kaori/components/KaoriApp";
import styles from "../admin.module.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Kaori · privát elkészítési próba", robots: { index: false, follow: false } };
type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };
export default async function KaoriTrialPage({ searchParams }: Props) {
  if (!(await isAdminRequest())) redirect("/login");
  const query = parseKaoriTrialQuery(await searchParams);
  if (!query) return <main className={styles.page}><h1>Érvénytelen elkészítési próba</h1><Link href="/admin/kaori">Vissza a műhelybe</Link></main>;
  const returnHref = kaoriReturnHref(query);
  try {
    if (!kclLocalRoot()) throw new Error("local mode required");
    const live = await readKaori();
    const trial = selectKaoriTrial(live.catalog, live.sha, query);
    // Reuse only the explicit runtime field projection, never pass editorial metadata or backup paths to the client.
    const catalog = parsePublicKaori(publicKaori({ ...live.catalog, published: trial.groups }));
    return <KaoriPreparationTrial catalog={catalog} returnHref={returnHref} accepted={trial.accepted} reviewRequired={trial.reviewRequired} teaRevision={trial.teaRevision} profileRevision={trial.profileRevision} />;
  } catch {
    return <main className={styles.page}><h1>A próba nem nyitható meg</h1><p role="alert">A helyi munkatár nem érhető el, a katalógus megváltozott, vagy a kiválasztott tea és profil nem alkot érvényes párt. Frissíts a műhelyben, majd indíts új próbát.</p><Link href={returnHref}>Vissza a kiinduló rekordhoz</Link></main>;
  }
}
