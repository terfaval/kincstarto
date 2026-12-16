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
import { YasuragiAdminFrame } from "@/features/yasuragi/components/YasuragiSurface";
import { asanaWorkspaceHref, practiceWorkspaceHref, validPracticeReturn } from "@/features/yasuragi/lib/practice-workspace-context";
import styles from "@/features/yasuragi/styles/YasuragiAsanaWorkspace.module.css";

export const metadata: Metadata = { title: "Yasuragi – Ászanatár", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";
type Props = { searchParams: Promise<{ view?: string | string[]; pose?: string | string[]; returnDraft?: string | string[] }> };

/** One asana entry with the existing revision-safe data and image editors. */
export default async function YasuragiAsanasPage({ searchParams }: Props) {
  if (!(await isAdminRequest())) redirect("/login");
  const params = await searchParams;
  const view = params.view === "families" ? "families" : params.view === "review" ? "review" : params.view === "images" ? "images" : params.view === "legacy" ? "legacy" : "studio";
  const poseId = typeof params.pose === "string" && /^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/.test(params.pose) ? params.pose : "";
  const returnDraft = validPracticeReturn(params.returnDraft);
  const tabHref = (mode?: string) => asanaWorkspaceHref(poseId, returnDraft, mode);
  return <YasuragiAdminFrame backHref="/admin/yasuragi/workshop" backLabel="Vissza a Műhelybe"><div className={styles.page}>
    <YasuragiWorkshopNav format="asanas" />
    <header className={styles.header}>
      <span className={styles.eyebrow}>YASURAGI · ÁSZANATÁR</span>
      <h1>Ászanák szerkesztése</h1>
      {returnDraft && <a className={styles.tab} href={practiceWorkspaceHref(returnDraft)}>← Vissza a kiinduló gyakorlástervezethez</a>}
      <p>Kereshető ászanakatalógus, képes adatlap, szövegfinomítás és képcsere egy helyen. A jóváhagyás és a publikálás külön folyamat.</p>
    </header>
    <nav className={styles.tabs} aria-label="Ászanatár fő munkamódok">
      <Link href={tabHref()} aria-current={view === "studio" ? "page" : undefined} className={`${styles.tab} ${view === "studio" ? styles.active : ""}`}>Ászanaműhely</Link>
      <Link href={tabHref("review")} aria-current={view === "review" ? "page" : undefined} className={`${styles.tab} ${view === "review" ? styles.active : ""}`}>GPT képes munkamenet <small>Startup · Result · QA</small></Link>
      <Link href={tabHref("families")} aria-current={view === "families" ? "page" : undefined} className={`${styles.tab} ${view === "families" ? styles.active : ""}`}>Pózcsaládok <small>Variációk és kapcsolatok</small></Link>
    </nav>
    {view === "review" && poseId && <p><Link href={asanaWorkspaceHref("", returnDraft, "review")}>Teljes katalógus képes munkamenete</Link></p>}
    {view === "review" && <YasuragiAsanaReviewExport key={poseId || "all"} targetPoseId={poseId} />}
    <details className={styles.advanced} open={view === "images" || view === "legacy"}>
      <summary>Haladó és korábbi szerkesztőeszközök</summary>
      <nav className={styles.tabs} aria-label="Ászanatár módok">
      <Link href={tabHref()} aria-current={view === "studio" ? "page" : undefined} className={`${styles.tab} ${view === "studio" ? styles.active : ""}`}>Ászanaműhely <small>Adatlap és kép egy helyen</small></Link>
      <Link href={tabHref("legacy")} aria-current={view === "legacy" ? "page" : undefined} className={`${styles.tab} ${view === "legacy" ? styles.active : ""}`}>Bővített adatlap <small>Ritkábban használt mezők, új rekord</small></Link>
      <Link href={tabHref("images")} aria-current={view === "images" ? "page" : undefined} className={`${styles.tab} ${view === "images" ? styles.active : ""}`}>Régi képszerkesztő <small>Átmeneti tartalék</small></Link>
      </nav>
    </details>
    <div className={styles.workspace}>{view === "families" ? <YasuragiPoseFamilyWorkspace /> : view === "review" ? <YasuragiAsanaReviewWorkspace key={`${poseId}:${returnDraft ?? ""}`} targetPoseId={poseId} returnDraft={returnDraft} localMode={process.env.KCL_LOCAL_MODE === "1"} /> : view === "images" ? <YogiIllustrationManager /> : view === "legacy" ? <main><YogiKnowledgeAdmin mode="admin" /></main> : <YasuragiAsanaStudio initialPoseId={poseId} returnDraft={returnDraft} localMode={process.env.KCL_LOCAL_MODE === "1"} />}</div>
    <p className={styles.note}>Az adatlap- és képmódosítások a meglévő ászanatárba kerülnek, revízióellenőrzött mentéssel. A régi szerkesztők átmenetileg megmaradnak, amíg az új felületet böngészőben is ellenőrizzük.</p>
  </div></YasuragiAdminFrame>;
}
