import Link from "next/link";
import { ArrowLeft, BookOpen, Flower2, Leaf, Pencil, Sparkles } from "lucide-react";
import type { ReactNode } from "react";
import styles from "../styles/YasuragiSurface.module.css";

type Props = { children: ReactNode; isAdmin: boolean; preview?: boolean; previewTheme?: "morning" | "evening" };

/** Shared public/admin presentation shell. Admin rights change the controls, never the public dataset. */
export default function YasuragiSurface({ children, isAdmin, preview = false, previewTheme }: Props) {
  return <main className={styles.root} data-yasuragi-preview-theme={preview ? (previewTheme === "evening" ? "night" : "day") : undefined}>
    <div className={styles.wrap}>
      <header className={styles.topbar}>
        <Link href="/yasuragi" className={styles.brand} aria-label="Yasuragi – gyakorlások">
          <span className={styles.brandIcon} aria-hidden="true" />
          <span className={styles.brandText}><strong>Yasuragi</strong><small>Jóga a mindennapi egyensúlyért</small></span>
        </Link>
        <nav className={styles.mainnav} aria-label="Yasuragi navigáció">
          <Link href="/" className={styles.navlink}><ArrowLeft size={16} aria-hidden="true"/> Kincstartó</Link>
          <Link href="/yasuragi" className={`${styles.navlink} ${styles.active}`} aria-current="page"><Leaf size={17} aria-hidden="true"/> Gyakorlások</Link>
          <Link href="/kaori" className={styles.navlink}><Flower2 size={17} aria-hidden="true"/> Kaori</Link>
          <Link href="/tamayura" className={styles.navlink}><Sparkles size={17} aria-hidden="true"/> Tamayura</Link>
        </nav>
        {isAdmin && <><Link className={styles.adminLink} href="/admin/yasuragi/ui-preview"><BookOpen size={15} aria-hidden="true"/> UI-próba</Link><Link className={styles.adminLink} href="/admin/yasuragi/workshop"><Pencil size={15} aria-hidden="true"/> Műhely</Link></>}
      </header>
      {preview && <p className={styles.previewNotice} role="status"><BookOpen size={16} aria-hidden="true"/> Privát UI-próba: a mintagyakorlások nem publikált tartalmak, és innen nem indíthatók.</p>}
      {children}
      <footer className={styles.footer}>
        <p>Ha a mozgás után maradnál még egy kicsit…</p>
        <div className={styles.otherSpaces}>
          <Link href="/kaori" className={styles.space}><Flower2 size={22} aria-hidden="true"/><span><strong>Egy csésze Kaori</strong><small>Válassz egy teát a napodhoz.</small></span><span aria-hidden="true">↗</span></Link>
          <Link href="/tamayura" className={styles.space}><Sparkles size={22} aria-hidden="true"/><span><strong>Csendesedés Tamayurával</strong><small>Folytasd egy rövid meditációval.</small></span><span aria-hidden="true">↗</span></Link>
        </div>
      </footer>
    </div>
  </main>;
}
