import { redirect } from "next/navigation";
import { isAdminRequest } from "@/lib/adminAuth";
import type { Metadata } from "next";
import Link from "next/link";
import YogiKnowledgeAdmin from "@/components/yogi/YogiKnowledgeAdmin";
import YogiIllustrationManager from "@/components/yogi/YogiIllustrationManager";
import YasuragiWorkshopNav from "@/features/yasuragi/components/YasuragiWorkshopNav";
import styles from "@/features/yasuragi/styles/YasuragiAsanaWorkspace.module.css";

export const metadata: Metadata = { title: "Yasuragi – Ászanatár", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";
type Props = { searchParams: Promise<{ view?: string | string[] }> };

/** One asana entry with the existing revision-safe data and image editors. */
export default async function YasuragiAsanasPage({ searchParams }: Props) {
  if (!(await isAdminRequest())) redirect("/login");
  const params = await searchParams;
  const view = params.view === "images" ? "images" : "data";
  return <div className={styles.page}>
    <YasuragiWorkshopNav format="asanas" />
    <header className={styles.header}>
      <span className={styles.eyebrow}>YASURAGI · ÁSZANATÁR</span>
      <h1>Ászanák szerkesztése</h1>
      <p>Egy helyen éred el a meglévő adatlap-szerkesztőt és a képfeltöltőt. A két művelet egyelőre külön, már működő ellenőrzött mentést használ.</p>
    </header>
    <nav className={styles.tabs} aria-label="Ászanatár szerkesztése">
      <Link href="/admin/yasuragi/asanas?view=data" aria-current={view === "data" ? "page" : undefined} className={`${styles.tab} ${view === "data" ? styles.active : ""}`}>Adatlapok <small>Nevek, leírások, tulajdonságok</small></Link>
      <Link href="/admin/yasuragi/asanas?view=images" aria-current={view === "images" ? "page" : undefined} className={`${styles.tab} ${view === "images" ? styles.active : ""}`}>Illusztrációk <small>Feltöltés, csere, Ctrl+V</small></Link>
    </nav>
    <div className={styles.workspace}>{view === "images" ? <YogiIllustrationManager /> : <main><YogiKnowledgeAdmin mode="admin" /></main>}</div>
    <p className={styles.note}>Az ászanaadatlapok és képek a jelenlegi közös katalógusban maradnak. A meglévő szerkesztő bővebb, régi eszközei ebben az átmeneti körben még elérhetők; később Shiori-szerű egységes adatlapnézet váltja fel őket.</p>
  </div>;
}
