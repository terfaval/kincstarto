import Link from "next/link";
import styles from "../styles/YasuragiWorkshopNav.module.css";

type Props = { format: "overview" | "v1" | "v2"; compact?: boolean };

/** One editorial workspace navigation, while both versioned backends remain isolated. */
export default function YasuragiWorkshopNav({ format, compact = false }: Props) {
  if (compact) return <nav className={`${styles.nav} ${styles.navCompact}`} aria-label="Yasuragi Műhely gyorsnavigáció">
    <div className={styles.breadcrumbs}>
      <Link href="/admin">Admin</Link><span aria-hidden="true">/</span>
      <Link href="/admin/yasuragi/workshop">Yasuragi Műhely</Link><span aria-hidden="true">/</span>
      <Link href="/admin/yasuragi/practices/v2" aria-current={format === "v2" ? "page" : undefined}>V2 tervezetek</Link>
    </div>
  </nav>;
  return <nav className={styles.nav} aria-label="Yasuragi Műhely navigáció">
    <div className={styles.breadcrumbs}>
      <Link href="/admin">← Admin</Link>
      <span aria-hidden="true">/</span>
      <strong>Yasuragi Műhely</strong>
    </div>
    <div className={styles.switch} aria-label="Gyakorlásformátum">
      <Link href="/admin/yasuragi/workshop" aria-current={format === "overview" ? "page" : undefined}
        className={`${styles.tab} ${styles.overviewTab} ${format === "overview" ? styles.current : ""}`}>
        Összes tervezet <small>Közös áttekintés</small>
      </Link>
      <Link href="/admin/yasuragi/practices" aria-current={format === "v1" ? "page" : undefined}
        className={`${styles.tab} ${format === "v1" ? styles.current : ""}`}>
        V1 projektek <small>Korábbi formátum</small>
      </Link>
      <Link href="/admin/yasuragi/practices/v2" aria-current={format === "v2" ? "page" : undefined}
        className={`${styles.tab} ${format === "v2" ? styles.current : ""}`}>
        V2 tervezetek <small>Saját ritmusú</small>
      </Link>
    </div>
    <div className={styles.resources}>
      <Link href="/admin/yogis-choice">Ászanatár</Link>
      <a href="/api/admin/yasuragi/authoring-kit" title="A jelenlegi export v1 formátumú">Authoring Kit (v1)</a>
      {format === "v1" && <Link href="/admin/yasuragi?fixture=1">Régi lejátszópróba</Link>}
      {format === "v2" && process.env.NODE_ENV !== "production" && <Link href="/admin/yasuragi/practices/v2/demo">Helyi v2 UI-próba</Link>}
    </div>
  </nav>;
}
