import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { isAdminRequest } from "@/lib/adminAuth";
import { cloudDraftsEnabled, cloudDraftsRequired } from "@/features/yasuragi/lib/kcl02-cloud-drafts";
import { YasuragiAdminFrame } from "@/features/yasuragi/components/YasuragiSurface";
import { PersonStanding, Layers, Images, AudioLines, FileJson, ClipboardCheck } from "lucide-react";
import styles from "@/features/yasuragi/styles/YasuragiWorkshopHome.module.css";

export const metadata: Metadata = { title: "Yasuragi Műhely", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function YasuragiWorkshopPage() {
  if (!(await isAdminRequest())) redirect("/login");
  const repoMode = cloudDraftsRequired();
  const draftsAvailable = !repoMode || cloudDraftsEnabled();
  const modules = [
    { title: "Ászanatár", description: "Adatlapok, variációk, pózcsaládok és illusztrációk.", icon: PersonStanding, href: repoMode ? null : "/admin/yasuragi/asanas", note: "Ebben a forrásmódban nem elérhető." },
    { title: "Eszköztár", description: "Eszközök, stabil kulcsok és képek.", icon: Layers, href: repoMode ? null : "/admin/yasuragi/equipment", note: "Ebben a forrásmódban nem elérhető." },
    { title: "Képstúdió", description: "Ászanaképek ellenőrzése és képes Startup / Result.", icon: Images, href: repoMode ? null : "/admin/yasuragi/asanas?view=review", note: "Ebben a forrásmódban nem elérhető." },
    { title: "Hangstúdió", description: "Hangjelzések, átvezetések és hangminták.", icon: AudioLines, href: null, note: "Tervezett modul" },
    { title: "Authoring", description: "Gyakorlások GPT-feladatai, Startup és Result.", icon: FileJson, href: draftsAvailable ? "/admin/yasuragi/practices/v2?view=authoring" : null, note: "Ebben a forrásmódban nem elérhető." },
    { title: "Minőségellenőrzés", description: "Gyakorlások közötti függőségek és hiányok áttekintése.", icon: ClipboardCheck, href: null, note: "Tervezett modul" },
  ];
  return <YasuragiAdminFrame backHref="/admin/yasuragi" backLabel="Vissza a gyakorlásokhoz">
    <main className={styles.page}>
      <header className={styles.header}><span>YASURAGI · ADMIN</span><h1>Műhely</h1><p>A gyakorlások építőelemeinek gondozása.</p></header>
      <section className={styles.grid} aria-label="Műhely moduljai">
        {modules.map(({ title, description, icon: Icon, href, note }) => {
          const content = <><Icon size={28} aria-hidden="true"/><h2>{title}</h2><p>{description}</p><span className={styles.action}>{href ? "Megnyitás →" : note}</span></>;
          return href ? <Link key={title} href={href} className={styles.card}>{content}</Link> : <article key={title} className={`${styles.card} ${styles.unavailable}`}>{content}</article>;
        })}
      </section>
      <nav className={styles.resources} aria-label="További eszközök">
        <Link href="/admin/kcl-hybrid">Központi szinkronizációs leltár</Link>
        <Link href="/admin/yasuragi">← Gyakorláskatalógus</Link>
        <a href="/api/admin/yasuragi/authoring-kit/v2">Aktuális Authoring Kit ↓</a>
        <Link href="/admin/yasuragi/ui-preview">UI-próba</Link>
      </nav>
    </main>
  </YasuragiAdminFrame>;
}
