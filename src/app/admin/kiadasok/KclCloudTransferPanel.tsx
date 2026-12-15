"use client";

import { useState, type ChangeEvent } from "react";
import styles from "./KclCloudTransferPanel.module.css";

const API = "/api/admin/yasuragi/practices/v2";
const MAX_FILE = 3 * 1024 * 1024;
type Row = { draftId: string; practiceId: string; title: string; version: string; state: string;
  detail: string; localDraftId: string | null; outcome?: string };
const labels: Record<string, string> = { new: "Új, átvehető", already_adopted: "Már átvett", identical_local: "Azonos tartalom helyben",
  conflict: "Ütköző tartalom", dependency_blocked: "Hiányzó vagy megváltozott függőség" };

export default function KclCloudTransferPanel({ mode }: { mode: "cloud" | "local" }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [cursor, setCursor] = useState<string | null>(null);
  const [limit, setLimit] = useState(3);
  const [done, setDone] = useState(false);
  const [raw, setRaw] = useState("");
  const [fileName, setFileName] = useState("");
  const [previewSha, setPreviewSha] = useState("");
  const [rows, setRows] = useState<Row[]>([]);
  const [confirmed, setConfirmed] = useState(false);

  async function downloadPage() {
    setBusy(true); setError(""); setNotice("");
    try {
      const query = new URLSearchParams({ transfer: "1", limit: String(limit) });
      if (cursor) query.set("cursor", cursor);
      const response = await fetch(`${API}?${query}`, { cache: "no-store", credentials: "same-origin" });
      const text = await response.text();
      if (!response.ok) throw new Error((JSON.parse(text) as { error?: string }).error ?? "Az átadási export sikertelen.");
      const pack = JSON.parse(text) as { exportId: string; items: unknown[]; nextCursor: string | null };
      if (pack.items.length) {
        const url = URL.createObjectURL(new Blob([text], { type: "application/json;charset=utf-8" }));
        const link = document.createElement("a");
        link.href = url; link.download = `kcl-yasuragi-transfer-${pack.exportId}.json`;
        document.body.append(link); link.click(); link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
      }
      setCursor(pack.nextCursor); setDone(pack.nextCursor === null);
      setNotice(pack.items.length ? `${pack.items.length} felhőtervezet csomagja letöltve. ${pack.nextCursor ? "Van következő oldal." : "Ez az utolsó oldal."}` : "Nincs további felhőtervezet.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Exporthiba."); }
    finally { setBusy(false); }
  }

  async function selectFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    setFileName(file?.name ?? ""); setRaw(""); setRows([]); setPreviewSha(""); setConfirmed(false); setError(""); setNotice("");
    if (!file) return;
    if (!file.size || file.size > MAX_FILE) { setError("Legfeljebb 3 MiB-os JSON-csomagot válassz."); return; }
    try { setRaw(await file.text()); }
    catch { setError("A csomag nem olvasható."); }
  }

  async function requestTransfer(action: "preview" | "commit") {
    if (!raw || busy) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch(`${API}?transfer=${action}`, { method: "POST", cache: "no-store", credentials: "same-origin",
        headers: { "Content-Type": "application/json", ...(action === "commit" ? { "X-KCL-Transfer-Confirmed": "adopt", "X-KCL-Transfer-Preview-Sha": previewSha } : {}) }, body: raw });
      const result = await response.json() as { ok?: boolean; error?: string; rows?: Row[]; previewSha?: string;
        results?: Row[]; exportId?: string };
      if (!response.ok || !result.ok) throw new Error(result.error ?? "Az átadási ellenőrzés sikertelen.");
      if (action === "preview") {
        setRows(result.rows ?? []); setPreviewSha(result.previewSha ?? ""); setConfirmed(false);
        setNotice("Az előnézet kész. Nem történt tartalmi mentés.");
      } else {
        setRows(result.results ?? []); setPreviewSha(""); setConfirmed(false);
        setNotice("Az átvételi kör lezárult. Bizonytalan tételnél friss előnézetet kérj; ne ismételd vakon a mentést.");
      }
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Átadási hiba."); }
    finally { setBusy(false); }
  }

  return <section className={styles.panel} aria-label={mode === "cloud" ? "Felhőműhely átadási export" : "Online tartalmak átvétele"}>
    <h2>{mode === "cloud" ? "Online műhelyek · Yasuragi felhőtervezetek" : "Online tartalmak átvétele"}</h2>
    {mode === "cloud" ? <>
      <p>Privát v2 felhőtervezetek letöltése egy csomagban, legfeljebb három tételes oldalakon. A letöltés nem módosítja a Blob-adatokat.</p>
      <label className={styles.field}>Tételek oldalanként
        <select value={limit} disabled={busy} onChange={event => setLimit(Number(event.target.value))}>
          <option value={3}>3 tétel</option><option value={2}>2 tétel</option><option value={1}>1 tétel</option>
        </select>
      </label>
      <div className={styles.actions}>
        <button type="button" disabled={busy || done} onClick={() => { void downloadPage(); }}>{cursor ? "Következő csomag letöltése" : "Átadási csomag letöltése"}</button>
        <button type="button" disabled={busy} onClick={() => { setCursor(null); setDone(false); setNotice("Az első oldaltól újraindult az export."); }}>Első oldal</button>
      </div>
      <p className={styles.hint}>A csomaglenyomat integritást igazol; a felhőeredetet önmagában nem hitelesíti. A csomagokat a helyi Kiadáskezelőben ellenőrizd újra.</p>
    </> : <>
      <p>Válaszd ki a letöltött Yasuragi csomagot. Az előnézet után az átvehető tételek egy művelettel kerülnek a natív helyi tervezetlistába.</p>
      <label className={styles.field}>Átadási JSON-csomag
        <input type="file" accept=".json,application/json" disabled={busy} onChange={event => { void selectFile(event); }} />
      </label>
      {fileName && <p className={styles.hint}>{fileName}</p>}
      <button type="button" disabled={busy || !raw} onClick={() => { void requestTransfer("preview"); }}>Csomag előellenőrzése</button>
      {rows.length > 0 && <ul className={styles.rows}>{rows.map(row => <li key={row.draftId}>
        <strong>{row.title} · {row.version}</strong><span>{labels[row.state] ?? row.state}{row.outcome ? ` · ${row.outcome === "adopted" ? "átvéve" : row.outcome === "uncertain" ? "bizonytalan" : "kihagyva"}` : ""}</span>
        <small>{row.practiceId} · {row.draftId}</small><small>{row.detail}</small>
        {row.outcome === "adopted" && row.localDraftId && <a href={`/admin/yasuragi/practices/v2?draft=${encodeURIComponent(row.localDraftId)}`}>Helyi tervezet megnyitása →</a>}
      </li>)}</ul>}
      {previewSha && rows.some(row => row.state === "new" || row.state === "identical_local") && <div className={styles.confirm}>
        <label><input type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} /> Tulajdonosként az előnézetben átvehető tételek mentését jóváhagyom.</label>
        <button type="button" disabled={busy || !confirmed} onClick={() => { void requestTransfer("commit"); }}>Ellenőrzött átvétel</button>
      </div>}
      <p className={styles.hint}>Ütköző és hiányzó függőségű tételek kimaradnak. Az átvételi igazolás nem tartalmi elfogadás, kiadás vagy Blob-törlési engedély.</p>
    </>}
    {error && <p role="alert" className={styles.error}>{error}</p>}
    {notice && <p role="status">{notice}</p>}
  </section>;
}
