import Link from "next/link";
import RoomNavigation from "@/components/guide/RoomNavigation";
import { BookOpen, Pencil } from "lucide-react";
import type { ReactNode, RefObject } from "react";
import styles from "../styles/YasuragiSurface.module.css";

type Props = { children: ReactNode; guide?: ReactNode; guideScopeRef?: RefObject<HTMLDivElement | null>; isAdmin: boolean; publicNavigation?: boolean; backHref?: string; backLabel?: string; showOtherSpaces?: boolean; preview?: boolean; previewTheme?: "morning" | "evening"; rootElement?: "main" | "div"; adminWorkspace?: boolean; catalogueHero?: boolean };

/** Shared public/admin presentation shell. Admin rights change the controls, never the public dataset. */
export default function YasuragiSurface({ children, guide, guideScopeRef, isAdmin, publicNavigation = false, backHref, backLabel, showOtherSpaces = true, preview = false, previewTheme, rootElement: Root = "main", adminWorkspace = false, catalogueHero = false }: Props) {
  const brand = <Link href={adminWorkspace ? "/admin/yasuragi" : "/yasuragi"} className={styles.brand} aria-label="Yasuragi – gyakorlások">
    <span className={styles.brandIcon} aria-hidden="true" />
    <span className={styles.brandText}><strong>Yasuragi</strong><small>Jóga a mindennapi egyensúlyért</small></span>
  </Link>;
  return <Root className={styles.root} data-yasuragi-admin-workspace={adminWorkspace ? "true" : undefined} data-catalogue-hero={catalogueHero ? "true" : undefined} data-public-navigation={publicNavigation ? "true" : undefined} data-yasuragi-preview-theme={preview ? (previewTheme === "evening" ? "night" : "day") : undefined}>
    <RoomNavigation room="yasuragi" placement="flow" backHref={backHref} backLabel={backLabel} brand={brand} compass={guide} />
    <div ref={guideScopeRef} className={styles.wrap}>
      {isAdmin && preview && !adminWorkspace && <div className={`${styles.adminNav} ${styles.publicAdminNav}`} role="group" aria-label="Adminisztráció"><Link className={styles.adminLink} href="/admin/yasuragi/ui-preview"><BookOpen size={15} aria-hidden="true"/> UI-próba</Link><Link className={styles.adminLink} href="/admin/yasuragi/workshop"><Pencil size={15} aria-hidden="true"/> Műhely</Link></div>}
      {children}
      {showOtherSpaces && <footer className={styles.footer}>
        <p>Ha a mozgás után maradnál még egy kicsit…</p>
        <div className={styles.otherSpaces}>
          <Link href="/kaori" className={styles.space}><span className={`${styles.spaceMon} ${styles.kaoriMon}`} aria-hidden="true"/><span><strong>Egy csésze Kaori</strong><small>Válassz egy teát a napodhoz.</small></span><span aria-hidden="true">↗</span></Link>
          <Link href="/tamayura" className={styles.space}><span className={`${styles.spaceMon} ${styles.tamayuraMon}`} aria-hidden="true"/><span><strong>Csendesedés Tamayurával</strong><small>Folytasd egy rövid meditációval.</small></span><span aria-hidden="true">↗</span></Link>
        </div>
      </footer>}
    </div>
  </Root>;
}

/** Admin tools keep their own content navigation inside the shared frame. */
export function YasuragiAdminFrame({ children, backHref = "/admin", backLabel = "Vissza az adminisztrációhoz" }: { children: ReactNode; backHref?: string; backLabel?: string }) {
  return <YasuragiSurface isAdmin rootElement="div" adminWorkspace showOtherSpaces={false} backHref={backHref} backLabel={backLabel}>{children}</YasuragiSurface>;
}
