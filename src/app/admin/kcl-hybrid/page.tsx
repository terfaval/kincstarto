import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { isAdminRequest } from "@/lib/adminAuth";
import { kclLocalRoot } from "@/lib/kclWorkspace";
import { localHybridWorkspace, type HybridInventoryEntry } from "@/lib/kclHybridWorkspace";
import { blobHybridWorkspace, kclHybridVercelBlobGateway } from "@/lib/kclHybridBlobWorkspace";
import { compareHybridHeads, hybridIdentityKey,
  type HybridComparison, type HybridIdentity, type HybridRevision } from "@/lib/kclHybridRevision";
import type { HybridWorkspace } from "@/lib/kclHybridWorkspace";
import styles from "./sync.module.css";
import { YasuragiAdminFrame } from "@/features/yasuragi/components/YasuragiSurface";
import HybridPracticeAdoption from "./HybridPracticeAdoption";
import { listPracticeV2Drafts } from "@/features/yasuragi/lib/practice-v2-draft-store";

export const metadata: Metadata = { title: "Kincstartó · Szinkronizáció", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";
export const revalidate = 0;
type Inventory = { state: "not-configured" | "not-accepted" | "not-requested" | "unavailable" | "verified"; entries: HybridInventoryEntry[] };

async function localInventory(): Promise<Inventory> {
  try {
    const root = kclLocalRoot();
    if (!root) return { state: "not-configured", entries: [] };
    return { state: "verified", entries: await localHybridWorkspace(root).inventory() };
  } catch { return { state: "unavailable", entries: [] }; }
}
async function onlineInventory(requested: boolean): Promise<Inventory> {
  const token = process.env.KCL_HYBRID_BLOB_READ_TOKEN;
  if (!token) return { state: "not-configured", entries: [] };
  if (process.env.KCL_HYBRID_BLOB_READ_ENABLED !== "1") return { state: "not-accepted", entries: [] };
  if (!requested) return { state: "not-requested", entries: [] };
  try {
    const workspace = blobHybridWorkspace(kclHybridVercelBlobGateway(token));
    return { state: "verified", entries: await workspace.inventory() };
  } catch { return { state: "unavailable", entries: [] }; }
}
const label = { "not-configured": "Nincs konfigurálva", "not-accepted": "Nincs elfogadva",
  "not-requested": "Még nincs lekérve", unavailable: "Nem elérhető", verified: "Ellenőrzött leltár" };

async function relation(identity: HybridIdentity, localId: string, onlineId: string,
  local: HybridWorkspace, online: HybridWorkspace): Promise<HybridComparison> {
  const found = new Map<string, HybridRevision>();
  const queue = [{ id: localId, depth: 0 }, { id: onlineId, depth: 0 }];
  while (queue.length) {
    const next = queue.shift()!;
    if (found.has(next.id)) continue;
    if (found.size >= 64 || next.depth > 32) return "depth-limit";
    const revision = await local.readRevision(identity, next.id) ?? await online.readRevision(identity, next.id);
    if (!revision) return "missing-history";
    found.set(next.id, revision);
    queue.push(...revision.parentRevisionIds.map(id => ({ id, depth: next.depth + 1 })));
  }
  return compareHybridHeads(localId, onlineId, [...found.values()]);
}
const relationLabel: Record<HybridComparison, string> = {
  same: "Azonos revízió", "local-descendant": "Helyi változtatás", "online-descendant": "Online változtatás",
  diverged: "Konfliktus", "unknown-base": "Ismeretlen közös alap", "missing-history": "Hiányzó előzmény",
  cycle: "Hibás revíziógráf", "deletion-conflict": "Törlési konfliktus",
  "identity-conflict": "Azonosítóütközés", "depth-limit": "Gráfkorlát",
};

export default async function HybridSyncPage({ searchParams }: { searchParams: Promise<{ online?: string | string[]; compare?: string | string[] }> }) {
  if (!(await isAdminRequest())) redirect("/login");
  const query = await searchParams;
  const requested = query.online === "1";
  const selected = requested && typeof query.compare === "string" && query.compare.length <= 2048 ? query.compare : null;
  const [local, online] = await Promise.all([localInventory(), onlineInventory(requested)]);
  const nativeDrafts = local.state === "verified" && process.env.KCL_HYBRID_LOCAL_IMPORT_ENABLED === "1"
    ? await listPracticeV2Drafts().catch(() => null) : null;
  const localRows = new Map(local.entries.map(entry => [hybridIdentityKey(entry.identity), entry]));
  const onlineRows = new Map(online.entries.map(entry => [hybridIdentityKey(entry.identity), entry]));
  const bothVerified = local.state === "verified" && online.state === "verified";
  const keys = [...new Set([...localRows.keys(), ...onlineRows.keys()])].sort();
  const relations = new Map<string, string>();
  if (bothVerified && selected !== null) {
    const left = localRows.get(selected), right = onlineRows.get(selected);
    const root = kclLocalRoot();
    if (root && left && right && left.head.revisionId !== right.head.revisionId) {
      try {
        const localStore = localHybridWorkspace(root);
        const onlineStore = blobHybridWorkspace(kclHybridVercelBlobGateway(process.env.KCL_HYBRID_BLOB_READ_TOKEN!));
        relations.set(selected, relationLabel[await relation(left.identity, left.head.revisionId,
          right.head.revisionId, localStore, onlineStore)]);
      } catch { relations.set(selected, "Összehasonlítás blokkolva"); }
    }
  }
  return <YasuragiAdminFrame backHref="/admin/yasuragi/workshop" backLabel="Vissza a Yasuragi Műhelyhez">
    <main className={styles.page}>
    <header className={styles.header}><span>KINCSTARTÓ · MŰHELY</span><h1>Szinkronizáció</h1>
      <p>Olvasási leltár. Az online írás és a szinkronizációs commit jelenleg zárt.</p></header>
    <section className={styles.states} aria-label="Munkatárak állapota">
      <article><h2>Helyi munkatár</h2><p>{label[local.state]}</p>
        {local.state === "verified" && <p>{local.entries.length} rekord</p>}</article>
      <article><h2>Online munkatár</h2><p>{label[online.state]}</p>
        {online.state === "verified" && <p>{online.entries.length} rekord</p>}
        {(online.state === "not-requested" || online.state === "verified" || online.state === "unavailable") &&
          <form action="/admin/kcl-hybrid" method="get"><button className={styles.queryButton} name="online" value="1" type="submit">{requested ? "Online leltár frissítése" : "Online leltár lekérése"}</button></form>}
        {requested && <a href="/admin/kcl-hybrid">Vissza a helyi nézethez</a>}</article>
    </section>
    {local.state === "verified" && process.env.KCL_HYBRID_LOCAL_IMPORT_ENABLED === "1" &&
      <HybridPracticeAdoption drafts={nativeDrafts?.items ?? []} listAvailable={nativeDrafts !== null} hasMore={nativeDrafts?.hasMore ?? false} />}
    {keys.length > 0 && <section aria-label="Revíziós leltár"><h2>Rekordok</h2>
      <div className={styles.tableWrap}><table><thead><tr><th>Modul</th><th>Típus</th><th>Azonosító</th><th>Állapot</th><th>Előnézet</th></tr></thead>
        <tbody>{keys.map(key => {
          const left = localRows.get(key), right = onlineRows.get(key);
          const item = (left ?? right)!.identity;
          const state = !bothVerified ? "Összehasonlítás nem elérhető" : !left ? "Csak online" : !right ? "Csak helyi" :
            left.head.revisionId === right.head.revisionId ? relationLabel.same :
            relations.get(key) ?? "Eltérő revíziók";
          const previewSource = left ? "local" : right ? "online" : null;
          return <tr key={key}><td>{item.module}</td><td>{item.contentType}</td><td>{item.contentId}</td><td>{state}{bothVerified && left && right && left.head.revisionId !== right.head.revisionId &&
              <form action="/admin/kcl-hybrid" method="get"><input type="hidden" name="online" value="1" />
                <button className={styles.queryButton} name="compare" value={key} type="submit">Előzmények összehasonlítása</button></form>}</td>
            <td>{item.module === "yasuragi" && item.contentType === "practice-v2" && previewSource ?
              <Link prefetch={false} href={`/admin/yasuragi/practices/v2/preview/hybrid/${encodeURIComponent(item.contentId)}?source=${previewSource}`}>Privát próba</Link> : "—"}</td></tr>;
        })}</tbody></table></div>
    </section>}
    {requested && <p className={styles.notice}>A leltár nem atomi pillanatkép. Az előzmények összehasonlítása friss leltárt kér le, és csak a kiválasztott rekordot vizsgálja.</p>}
    {!bothVerified && <p className={styles.notice}>Összehasonlítás csak két ellenőrzött leltárral érhető el.</p>}
    {bothVerified && keys.length === 0 && <p>Az ellenőrzött munkatárakban nincs HYB head.</p>}
    </main>
  </YasuragiAdminFrame>;
}
