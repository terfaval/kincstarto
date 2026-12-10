import Link from "next/link";
import { EQUIPMENT_CATALOGUE } from "@/lib/yogiPropCatalog";
import { asanaWorkspaceHref, equipmentWorkspaceHref, practiceDependencyRows } from "../lib/practice-workspace-context";
import type { V2Practice } from "../lib/practice-v2-types";
import type { V2ValidationReport } from "../lib/practice-v2-validator";
import styles from "../styles/YasuragiV2DraftAdmin.module.css";

type Photo = { id: string; name: string; imageUrl: string | null };
type Evidence = { poses: { id: string; contentStatus: string; imageStatus: string }[]; blockers: { code: string; poseId?: string; detail: string }[] };
const roles = { required: "Kötelező", alternative: "Elérhető alternatíva", future: "Későbbi / nem elérhető ág", featured: "Kiemelt ászana (katalógus)" };
export default function YasuragiPracticeDependencies({ draftId, script, report, poses, evidence }: { draftId: string; script: V2Practice; report: V2ValidationReport; poses: Record<string, Photo>; evidence?: Evidence }) {
  const rows = practiceDependencyRows(script, report);
  return <section className={styles.player} aria-label="Gyakorlásfüggőségek">
    <h2>Gyakorlásfüggőségek</h2>
    <p className={styles.hint}>{evidence ? "A kijelölt verzió ellenőrzött leltárának jelzései. A tartalmi elfogadás külön lépés." : "A mentett tervezet natív hivatkozásai. A kép előnézete nem igazolt képbájt vagy tartalmi elfogadás."}</p>
    {!report.ok && <p className={styles.error}>A szerkezeti ellenőrzés hibás; a hivatkozások önmagukban nem igazolják a lejátszhatóságot.</p>}
    <h3>Ászanák · {rows.poses.length}</h3>
    <ul className={styles.dependencyList}>{rows.poses.map(row => {
      const photo = Object.hasOwn(poses, row.id) ? poses[row.id] : undefined;
      const verified = evidence?.poses.find(item => item.id === row.id);
      const blockers = evidence?.blockers.filter(item => item.poseId === row.id) ?? [];
      return <li key={row.id}>
        <div className={styles.dependencyThumb}>{photo?.imageUrl ? <img src={photo.imageUrl} alt={photo.name} /> : <span aria-hidden="true">—</span>}</div>
        <div className={styles.dependencyCopy}><strong>{photo?.name ?? row.id}</strong><small>{roles[row.role]} · {row.id}</small>
          {verified ? <small>{blockers.length ? blockers.map(item => item.detail).join(" · ") : "A natív leltár nem jelez pózhibát."}</small> : <small>{photo?.imageUrl ? "Kép előnézete elérhető" : "Nincs betöltött képelőnézet"}</small>}
        </div>
        <Link className={styles.previewLink} href={asanaWorkspaceHref(row.id, draftId)}>Ászana rendezése →</Link>
      </li>;
    })}</ul>
    {!rows.poses.length && <p className={styles.hint}>Nincs felsorolt ászanahivatkozás.</p>}
    <h3>Eszközök · {rows.equipment.length}</h3>
    {rows.equipment.length ? <ul className={styles.dependencyList}>{rows.equipment.map(key => {
      const item = EQUIPMENT_CATALOGUE.find(record => record.key === key);
      return <li key={key}><div className={styles.dependencyCopy}><strong>{item?.label ?? key}</strong><small>{item ? item.tier === "legacy" ? "Korábbi kulcs" : item.use : "Ismeretlen eszközkulcs — a gyakorlásban javítandó."}</small></div><Link className={styles.previewLink} href={equipmentWorkspaceHref(key, draftId)}>Eszköz megnyitása →</Link></li>;
    })}</ul> : <p className={styles.hint}>Nincs eszközhivatkozás.</p>}
    <p className={styles.hint}>Az ászanák és eszközök közös rekordjai nem a gyakorlás másolatai. A visszatéréskor a mentett tervezet újraolvasódik.</p>
  </section>;
}
