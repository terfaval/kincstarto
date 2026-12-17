import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { isAdminRequest } from "@/lib/adminAuth";
import { kclLocalRoot } from "@/lib/kclWorkspace";
import { localHybridWorkspace, type HybridInventoryEntry } from "@/lib/kclHybridWorkspace";
import { blobHybridWorkspace, kclHybridVercelBlobGateway } from "@/lib/kclHybridBlobWorkspace";
import { hybridIdentityKey } from "@/lib/kclHybridRevision";
import styles from "./sync.module.css";
import HybridPracticeAdoption from "./HybridPracticeAdoption";

export const metadata: Metadata = { title: "Kincstartó · Szinkronizáció", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";
export const revalidate = 0;
type Inventory = { state: "not-configured" | "not-accepted" | "unavailable" | "verified"; entries: HybridInventoryEntry[] };

async function localInventory(): Promise<Inventory> {
  try {
    const root = kclLocalRoot();
    if (!root) return { state: "not-configured", entries: [] };
    return { state: "verified", entries: await localHybridWorkspace(root).inventory() };
  } catch { return { state: "unavailable", entries: [] }; }
}
async function onlineInventory(): Promise<Inventory> {
  const token = process.env.KCL_HYBRID_BLOB_READ_TOKEN;
  if (!token) return { state: "not-configured", entries: [] };
  if (process.env.KCL_HYBRID_BLOB_READ_ENABLED !== "1") return { state: "not-accepted", entries: [] };
  try {
    const workspace = blobHybridWorkspace(kclHybridVercelBlobGateway(token));
    return { state: "verified", entries: await workspace.inventory() };
  } catch { return { state: "unavailable", entries: [] }; }
}
const label = { "not-configured": "Nincs konfigurálva", "not-accepted": "Nincs elfogadva",
  unavailable: "Nem elérhető", verified: "Ellenőrzött leltár" };

export default async function HybridSyncPage() {
  if (!(await isAdminRequest())) redirect("/login");
  const [local, online] = await Promise.all([localInventory(), onlineInventory()]);
  const localRows = new Map(local.entries.map(entry => [hybridIdentityKey(entry.identity), entry]));
  const onlineRows = new Map(online.entries.map(entry => [hybridIdentityKey(entry.identity), entry]));
  const bothVerified = local.state === "verified" && online.state === "verified";
  const keys = [...new Set([...localRows.keys(), ...onlineRows.keys()])].sort();
  return <main className={styles.page}>
    <Link href="/admin/yasuragi/workshop">← Yasuragi Műhely</Link>
    <header><span>KINCSTARTÓ · MŰHELY</span><h1>Szinkronizáció</h1>
      <p>Olvasási leltár. Az online írás és a szinkronizációs commit jelenleg zárt.</p></header>
    <section className={styles.states} aria-label="Munkatárak állapota">
      <article><h2>Helyi munkatár</h2><p>{label[local.state]}</p>
        {local.state === "verified" && <p>{local.entries.length} rekord</p>}</article>
      <article><h2>Online munkatár</h2><p>{label[online.state]}</p>
        {online.state === "verified" && <p>{online.entries.length} rekord</p>}</article>
    </section>
    {local.state === "verified" && process.env.KCL_HYBRID_LOCAL_IMPORT_ENABLED === "1" && <HybridPracticeAdoption />}
    {keys.length > 0 && <section aria-label="Revíziós leltár"><h2>Rekordok</h2>
      <div className={styles.tableWrap}><table><thead><tr><th>Modul</th><th>Típus</th><th>Azonosító</th><th>Állapot</th><th>Előnézet</th></tr></thead>
        <tbody>{keys.map(key => {
          const left = localRows.get(key), right = onlineRows.get(key);
          const item = (left ?? right)!.identity;
          const state = !bothVerified ? "Összehasonlítás nem elérhető" : !left ? "Csak online" : !right ? "Csak helyi" :
            left.head.revisionId === right.head.revisionId ? "Azonos revízió" : "Eltérő revízió · összehasonlítás szükséges";
          const previewSource = left ? "local" : right ? "online" : null;
          return <tr key={key}><td>{item.module}</td><td>{item.contentType}</td><td>{item.contentId}</td><td>{state}</td>
            <td>{item.module === "yasuragi" && item.contentType === "practice-v2" && previewSource ?
              <Link href={`/admin/yasuragi/practices/v2/preview/hybrid/${encodeURIComponent(item.contentId)}?source=${previewSource}`}>Privát próba</Link> : "—"}</td></tr>;
        })}</tbody></table></div>
    </section>}
    {!bothVerified && <p className={styles.notice}>Összehasonlítás csak két ellenőrzött leltárral érhető el.</p>}
    {bothVerified && keys.length === 0 && <p>Az ellenőrzött munkatárakban nincs HYB head.</p>}
  </main>;
}
