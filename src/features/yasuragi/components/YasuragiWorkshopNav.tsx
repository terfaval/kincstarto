import Link from "next/link";
import styles from "../styles/YasuragiWorkshopNav.module.css";

type Props = { format: "overview" | "v1" | "v2" | "asanas" | "equipment"; compact?: boolean; cloudPilot?: boolean };

/** One current editorial navigation; old private drafts and public routes remain intact. */
export default function YasuragiWorkshopNav({ format, compact = false, cloudPilot = false }: Props) {
  if (compact) return <nav className={`${styles.nav} ${styles.navCompact}`} aria-label="Yasuragi Műhely gyorsnavigáció">
    <div className={styles.breadcrumbs}>
      <Link href="/admin">Admin</Link><span aria-hidden="true">/</span>
      <Link href="/admin/yasuragi/workshop">Yasuragi Műhely</Link><span aria-hidden="true">/</span>
      <Link href="/admin/yasuragi/practices/v2" aria-current={format === "v2" ? "page" : undefined}>Gyakorlások</Link>
    </div>
  </nav>;
  return <nav className={styles.nav} aria-label="Yasuragi Műhely navigáció">
    <div className={styles.breadcrumbs}>
      <Link href="/admin">← Admin</Link><span aria-hidden="true">/</span>
      <Link href="/admin/yasuragi/workshop">Yasuragi Műhely</Link>
    </div>
    <div className={styles.switch} aria-label="Yasuragi munkaterületek">
      <Link href="/admin/yasuragi/practices/v2" aria-current={format === "v2" ? "page" : undefined}
        className={`${styles.tab} ${format === "v2" ? styles.current : ""}`}>
        Gyakorlások <small>GPT-import és finomhangolás</small>
      </Link>
      {!cloudPilot && <Link href="/admin/yasuragi/asanas" aria-current={format === "asanas" ? "page" : undefined}
        className={`${styles.tab} ${format === "asanas" ? styles.current : ""}`}>
        Ászanatár <small>Adatlapok és illusztrációk</small>
      </Link>}
      {!cloudPilot && <Link href="/admin/yasuragi/equipment" aria-current={format === "equipment" ? "page" : undefined}
        className={`${styles.tab} ${format === "equipment" ? styles.current : ""}`}>
        Eszköztár <small>Natív kulcsok és használat</small>
      </Link>}
    </div>
    <div className={styles.resources}>
      <a href="/api/admin/yasuragi/authoring-kit/v2" className={styles.kitLink}>Aktuális Authoring Kit ↓</a>
      {format === "v1" && <span>Korábbi tervezet archív nézete – az adatok változatlanok.</span>}
      {format === "v2" && process.env.NODE_ENV !== "production" && <details className={styles.developer}>
        <summary>Fejlesztői eszközök</summary><Link href="/admin/yasuragi/practices/v2/demo">Helyi v2 UI-próba</Link>
      </details>}
    </div>
  </nav>;
}
