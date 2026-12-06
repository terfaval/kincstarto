import { redirect } from "next/navigation";
import { isAdminRequest } from "@/lib/adminAuth";
import type { Metadata } from "next";
import Link from "next/link";
import YogiKnowledgeAdmin from "@/components/yogi/YogiKnowledgeAdmin";
import YogiIllustrationManager from "@/components/yogi/YogiIllustrationManager";
import YasuragiAsanaReviewExport from "@/features/yasuragi/components/YasuragiAsanaReviewExport";
import YasuragiAsanaReviewWorkspace from "@/features/yasuragi/components/YasuragiAsanaReviewWorkspace";
import YasuragiAsanaStudio from "@/features/yasuragi/components/YasuragiAsanaStudio";
import YasuragiPoseFamilyWorkspace from "@/features/yasuragi/components/YasuragiPoseFamilyWorkspace";
import YasuragiWorkshopNav from "@/features/yasuragi/components/YasuragiWorkshopNav";
import styles from "@/features/yasuragi/styles/YasuragiAsanaWorkspace.module.css";

export const metadata: Metadata = { title: "Yasuragi – Ászanatár", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";
type Props = { searchParams: Promise<{ view?: string | string[]; pose?: string | string[] }> };

/** One asana entry with the existing revision-safe data and image editors. */
export default async function YasuragiAsanasPage({ searchParams }: Props) {
  if (!(await isAdminRequest())) redirect("/login");
  const params = await searchParams;
  const view = params.view === "families" ? "families" : params.view === "review" ? "review" : params.view === "images" ? "images" : params.view === "legacy" ? "legacy" : "studio";
  const poseId = typeof params.pose === "string" && /^[A-Za-z0-9_-]{1,80}$/.test(params.pose) ? params.pose : "";
  return <div className={styles.page}>
    <YasuragiWorkshopNav format="asanas" />
    <header className={styles.header}>
      <span className={styles.eyebrow}>YASURAGI · ÁSZANATÁR</span>
      <h1>Ászanák szerkesztése</h1>
      <p>Kereshető ászanakatalógus, képes adatlap, szövegfinomítás és képcsere egy helyen. A jóváhagyás és a publikálás külön folyamat.</p>
    </header>
    <nav className={styles.tabs} aria-label="Ászanatár fő munkamódok">
      <Link href="/admin/yasuragi/asanas" aria-current={view === "studio" ? "page" : undefined} className={`${styles.tab} ${view === "studio" ? styles.active : ""}`}>Ászanaműhely</Link>
      <Link href="/admin/yasuragi/asanas?view=review" aria-current={view === "review" ? "page" : undefined} className={`${styles.tab} ${view === "review" ? styles.active : ""}`}>Katalógus QA <small>Egységes képes felülvizsgálat</small></Link>
      <Link href="/admin/yasuragi/asanas?view=families" aria-current={view === "families" ? "page" : undefined} className={`${styles.tab} ${view === "families" ? styles.active : ""}`}>Pózcsaládok <small>Variációk és kapcsolatok</small></Link>
    </nav>
    {(view === "studio" || view === "review") && <YasuragiAsanaReviewExport />}
    <details className={styles.advanced} open={view === "images" || view === "legacy"}>
      <summary>Haladó és korábbi szerkesztőeszközök</summary>
      <nav className={styles.tabs} aria-label="Ászanatár módok">
      <Link href="/admin/yasuragi/asanas" aria-current={view === "studio" ? "page" : undefined} className={`${styles.tab} ${view === "studio" ? styles.active : ""}`}>Ászanaműhely <small>Adatlap és kép egy helyen</small></Link>
      <Link href="/admin/yasuragi/asanas?view=legacy" aria-current={view === "legacy" ? "page" : undefined} className={`${styles.tab} ${view === "legacy" ? styles.active : ""}`}>Bővített adatlap <small>Ritkábban használt mezők, új rekord</small></Link>
      <Link href="/admin/yasuragi/asanas?view=images" aria-current={view === "images" ? "page" : undefined} className={`${styles.tab} ${view === "images" ? styles.active : ""}`}>Régi képszerkesztő <small>Átmeneti tartalék</small></Link>
      </nav>
    </details>
    <div className={styles.workspace}>{view === "families" ? <YasuragiPoseFamilyWorkspace /> : view === "review" ? <YasuragiAsanaReviewWorkspace /> : view === "images" ? <YogiIllustrationManager /> : view === "legacy" ? <main><YogiKnowledgeAdmin mode="admin" /></main> : <YasuragiAsanaStudio initialPoseId={poseId} />}</div>
    <p className={styles.note}>Az adatlap- és képmódosítások a meglévő ászanatárba kerülnek, revízióellenőrzött mentéssel. A régi szerkesztők átmenetileg megmaradnak, amíg az új felületet böngészőben is ellenőrizzük.</p>
  </div>;
}
