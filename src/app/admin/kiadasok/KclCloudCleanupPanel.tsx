"use client";

import { useRef, useState, type ChangeEvent } from "react";
import styles from "./KclCloudTransferPanel.module.css";

const API = "/api/admin/yasuragi/practices/v2";
type LocalRow = { draftId: string; localDraftId: string | null; state: "pending" | "archived" | "blocked" };
type CloudRow = { draftId: string; pathname: string; size: number };
type PreviewRow = { draftId: string; sourcePath: string; state: string; bytes: number; detail: string };
type ResultRow = { draftId: string; sourcePath: string; status: string; bytes: number; detail: string };
const states: Record<string, string> = { pending: "Archiválásra vár", archived: "Ellenőrzött archívum", blocked: "Blokkolt",
  ready: "Törölhető", missing: "Már nincs jelen", changed: "Megváltozott, megtartva", deleted_verified: "Törölve és visszaigazolva",
  already_missing: "Már nincs jelen", changed_retained: "Megváltozott, megtartva", uncertain: "Bizonytalan, új ellenőrzés szükséges" };

function downloadJson(value: unknown, filename: string) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(value, null, 2)], { type: "application/json;charset=utf-8" }));
  const link = document.createElement("a"); link.href = url; link.download = filename;
  document.body.append(link); link.click(); link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export default function KclCloudCleanupPanel({ mode }: { mode: "local" | "cloud" }) {
  const [busy, setBusy] = useState(false);
  const cloudRequest = useRef(false);
  const [inventoryFresh, setInventoryFresh] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [localRows, setLocalRows] = useState<LocalRow[]>([]);
  const [localCursor, setLocalCursor] = useState<string | null>(null);
  const [cloudRows, setCloudRows] = useState<CloudRow[]>([]);
  const [cloudCursor, setCloudCursor] = useState<string | null>(null);
  const [usage, setUsage] = useState<{ count: number; bytes: number; limits: { maxBytes: number; maxDrafts: number } } | null>(null);
  const [transferRaw, setTransferRaw] = useState<string | null>(null);
  const [proofs, setProofs] = useState<unknown[]>([]);
  const [preview, setPreview] = useState<PreviewRow[]>([]);
  const [previewSha, setPreviewSha] = useState("");
  const [results, setResults] = useState<ResultRow[]>([]);
  const [deleteReceipt, setDeleteReceipt] = useState<{ operationId: string; results: ResultRow[] } | null>(null);
  const [ownerConfirmed, setOwnerConfirmed] = useState(false);
  const [archiveConfirmed, setArchiveConfirmed] = useState(false);

  async function json(response: Response) {
    const body = await response.json() as { error?: string; [key: string]: unknown };
    if (!response.ok) throw new Error(body.error ?? "Az ellenőrzés sikertelen.");
    return body;
  }
  async function loadLocal(next: string | null = null) {
    setBusy(true); setError("");
    try {
      const query = new URLSearchParams({ cleanup: "local" }); if (next) query.set("cursor", next);
      const body = await json(await fetch(`${API}?${query}`, { cache: "no-store" }));
      setLocalRows(body.rows as LocalRow[]); setLocalCursor(body.nextCursor as string | null);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "A helyi lista nem olvasható."); }
    finally { setBusy(false); }
  }
  function invalidatePreview() {
    setPreview([]); setPreviewSha(""); setOwnerConfirmed(false); setArchiveConfirmed(false);
  }
  async function loadCloud(next: string | null = null) {
    if (cloudRequest.current) return;
    cloudRequest.current = true;
    setBusy(true); setError(""); setNotice(""); invalidatePreview(); setInventoryFresh(false);
    setCloudRows([]); setCloudCursor(null); setUsage(null);
    try {
      const query = new URLSearchParams({ cleanup: "inventory" }); if (next) query.set("cursor", next);
      const body = await json(await fetch(`${API}?${query}`, { cache: "no-store" }));
      const limits = body.limits as { maxBytes: number; maxDrafts: number } | undefined;
      if (!Array.isArray(body.items) || !Number.isSafeInteger(body.count) || !Number.isSafeInteger(body.bytes) ||
          !limits || !Number.isSafeInteger(limits.maxBytes) || !Number.isSafeInteger(limits.maxDrafts) ||
          (body.nextCursor !== null && typeof body.nextCursor !== "string")) throw new Error("A felhőleltár válasza hiányos.");
      setCloudRows(body.items as CloudRow[]); setCloudCursor(body.nextCursor as string | null);
      setUsage({ count: body.count as number, bytes: body.bytes as number, limits });
      setInventoryFresh(true);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "A felhőleltár nem olvasható."); }
    finally { cloudRequest.current = false; setBusy(false); }
  }
  async function chooseTransfer(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]; setTransferRaw(null); setError("");
    if (!file) return;
    if (file.size > 3 * 1024 * 1024) { setError("A T02 csomag legfeljebb 3 MiB lehet."); return; }
    try { setTransferRaw(await file.text()); setNotice(`Átadási csomag beolvasva: ${file.name}`); }
    catch { setError("A T02 csomag nem olvasható."); }
  }
  async function archive(draftId: string) {
    setBusy(true); setError(""); setNotice("");
    try {
      const body = await json(await fetch(`${API}?cleanup=archive`, { method: "POST", cache: "no-store",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify({ draftId, transferPackage: transferRaw }) }));
      downloadJson(body.proof, `kcl-yasuragi-cleanup-proof-${draftId}.json`);
      setNotice("Az archív példány visszaellenőrizve; a törlési bizonylat letöltve.");
      await loadLocal();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Az archiválás bizonytalan."); }
    finally { setBusy(false); }
  }
  async function downloadProof(draftId: string) {
    setBusy(true); setError("");
    try {
      const body = await json(await fetch(`${API}?cleanup=proof&draftId=${encodeURIComponent(draftId)}`, { cache: "no-store" }));
      downloadJson(body, `kcl-yasuragi-cleanup-proof-${draftId}.json`);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "A bizonylat nem ellenőrizhető."); }
    finally { setBusy(false); }
  }
  async function chooseProofs(event: ChangeEvent<HTMLInputElement>) {
    if (cloudRequest.current) return;
    const files = [...(event.target.files ?? [])];
    setProofs([]); invalidatePreview(); setError(""); setNotice("");
    if (!files.length) return;
    if (files.length > 3 || files.some(file => !file.size || file.size > 16_000)) { setError("Legfeljebb három, egyenként 16 KB-os bizonylat választható."); return; }
    cloudRequest.current = true; setBusy(true);
    try { setProofs(await Promise.all(files.map(async file => JSON.parse(await file.text()) as unknown))); }
    catch { setError("A bizonylat JSON nem olvasható."); }
    finally { cloudRequest.current = false; setBusy(false); }
  }
  async function cleanup(action: "preview" | "delete") {
    if (cloudRequest.current || !inventoryFresh || !proofs.length) return;
    if (action === "delete" && (!previewSha || !archiveConfirmed || !ownerConfirmed || !preview.some(row => row.state === "ready"))) return;
    const approvedSha = previewSha;
    cloudRequest.current = true;
    setBusy(true); setError(""); setNotice(""); invalidatePreview();
    // A sent delete consumes the approval even if its response is lost.
    if (action === "delete") setInventoryFresh(false);
    try {
      const body = await json(await fetch(`${API}?cleanup=${action}`, { method: "POST", cache: "no-store",
        headers: { "Content-Type": "application/json", ...(action === "delete" ? {
          "X-KCL-Cleanup-Confirmed": "delete-cloud-drafts", "X-KCL-Archive-Retained": "yes", "X-KCL-Cleanup-Preview-Sha": approvedSha,
        } : {}) }, body: JSON.stringify({ proofs }) }));
      if (action === "preview") {
        if (!Array.isArray(body.rows) || typeof body.previewSha !== "string" || !/^[a-f0-9]{64}$/.test(body.previewSha))
          throw new Error("A törlési előnézet válasza hiányos.");
        setPreview(body.rows as PreviewRow[]); setPreviewSha(body.previewSha);
        setNotice("Az előnézet csak olvasott. A megtartandó tételek nem törölhetők.");
      } else {
        const receipt = body.receipt as { operationId: string; results: ResultRow[] };
        if (!receipt || typeof receipt.operationId !== "string" || !Array.isArray(receipt.results))
          throw new Error("A törlési nyugta hiányos.");
        setResults(receipt.results); setDeleteReceipt(receipt);
        downloadJson(receipt, `kcl-yasuragi-cleanup-result-${receipt.operationId}.json`);
        setNotice("Az ürítési kör lezárult. Friss leltár és előnézet nélkül ne ismételd.");
      }
    } catch (cause) {
      const detail = cause instanceof Error ? cause.message : "A művelet nem ellenőrizhető.";
      setError(action === "delete" ? `Az ürítés eredménye nem igazolt. Frissítsd a felhőleltárt, majd készíts új előnézetet és hagyd jóvá újra. ${detail}` : detail);
    }
    finally { cloudRequest.current = false; setBusy(false); }
  }
  const ready = preview.filter(row => row.state === "ready");
  const free = ready.reduce((sum, row) => sum + row.bytes, 0);
  return <section className={styles.panel} aria-label={mode === "local" ? "Átvett tartalmak archiválása" : "Felhőtárhely ürítése"}>
    <h2>{mode === "local" ? "Átvett tartalmak · archiválás" : "Felhőtárhely · Yasuragi"}</h2>
    {mode === "local" ? <>
      <p>Az átvett natív tervezet és a T02 igazolás külön külső archívumba kerül. Eltérő nyers bájtoknál az eredeti T02 csomag szükséges.</p>
      <div className={styles.actions}><button type="button" disabled={busy} onClick={() => { void loadLocal(); }}>Átvett tartalmak betöltése</button>
        {localCursor && <button type="button" disabled={busy} onClick={() => { void loadLocal(localCursor); }}>Következő oldal</button>}</div>
      <label className={styles.field}>Eredeti T02 csomag, ha a helyi bájtok eltérnek
        <input type="file" accept=".json,application/json" disabled={busy} onChange={event => { void chooseTransfer(event); }} /></label>
      {!!localRows.length && <ul className={styles.rows}>{localRows.map(row => <li key={row.draftId}>
        <strong>{row.draftId}</strong><span>{states[row.state]}</span>{row.localDraftId && <small>Helyi tervezet: {row.localDraftId}</small>}
        {row.state !== "blocked" && <div className={styles.actions}>
          {row.state === "pending" && <button type="button" disabled={busy} onClick={() => { void archive(row.draftId); }}>Archiválás és ellenőrzés</button>}
          {row.state === "archived" && <button type="button" disabled={busy} onClick={() => { void downloadProof(row.draftId); }}>Bizonylat letöltése</button>}
        </div>}
      </li>)}</ul>}
      <p className={styles.hint}>Az archívum helyét a szerver konfigurációja adja meg. A letöltött bizonylat önmagában nem igazolja egy távoli gép mentését.</p>
    </> : <>
      <p>Csak a KCL-02 Yasuragi privát felhőtervezetek mérhetők és üríthetők. A mért bájtösszeg pillanatnyi, nem a Vercel havi számlázott használata.</p>
      <div className={styles.actions}><button type="button" disabled={busy} onClick={() => { void loadCloud(); }}>Felhőleltár frissítése</button>
        {inventoryFresh && cloudCursor && <button type="button" disabled={busy} onClick={() => { void loadCloud(cloudCursor); }}>Következő oldal</button>}</div>
      {inventoryFresh && usage && <p><strong>{usage.count} / {usage.limits.maxDrafts} tervezet</strong> · {usage.bytes.toLocaleString("hu-HU")} / {usage.limits.maxBytes.toLocaleString("hu-HU")} bájt</p>}
      {inventoryFresh && !!cloudRows.length && <details><summary>Felhőobjektumok ezen az oldalon ({cloudRows.length})</summary><ul className={styles.rows}>{cloudRows.map(row =>
        <li key={row.draftId}><strong>{row.draftId}</strong><small>{row.size.toLocaleString("hu-HU")} bájt · bizonylat nélkül megtartva</small></li>)}</ul></details>}
      <label className={styles.field}>Ellenőrzött helyi törlési bizonylatok (legfeljebb 3)
        <input type="file" multiple accept=".json,application/json" disabled={busy} onChange={event => { void chooseProofs(event); }} /></label>
      {!inventoryFresh && <p className={styles.hint}>A törlési előnézethez sikeres, friss felhőleltár szükséges.</p>}
      <button type="button" disabled={busy || !inventoryFresh || !proofs.length} onClick={() => { void cleanup("preview"); }}>Törlési előnézet</button>
      {!!preview.length && <><p><strong>{ready.length} törölhető tervezet · {free.toLocaleString("hu-HU")} bájt szabadítható fel.</strong> {preview.length - ready.length} tétel megmarad.</p>
        <ul className={styles.rows}>{preview.map(row => <li key={row.draftId}><strong>{row.draftId}</strong><span>{states[row.state] ?? states.blocked}</span><small>{row.detail}</small></li>)}</ul></>}
      {inventoryFresh && !!ready.length && previewSha && <div className={styles.confirm}>
        <label><input type="checkbox" disabled={busy} checked={archiveConfirmed} onChange={event => setArchiveConfirmed(event.target.checked)} /> Megerősítem, hogy a külön helyi archívumot megőrzöm.</label>
        <label><input type="checkbox" disabled={busy} checked={ownerConfirmed} onChange={event => setOwnerConfirmed(event.target.checked)} /> Tulajdonosként jóváhagyom a fenti {ready.length} felhőpéldány törlését.</label>
        <button type="button" disabled={busy || !archiveConfirmed || !ownerConfirmed} onClick={() => { void cleanup("delete"); }}>Jóváhagyott felhőpéldányok ürítése</button>
      </div>}
      {!!results.length && <><p><strong>Utolsó visszaigazolt ürítési válasz</strong></p><ul className={styles.rows}>{results.map(row => <li key={row.draftId}><strong>{row.draftId}</strong><span>{states[row.status] ?? row.status}</span><small>{row.detail}</small></li>)}</ul>
        {deleteReceipt && <button type="button" onClick={() => downloadJson(deleteReceipt, `kcl-yasuragi-cleanup-result-${deleteReceipt.operationId}.json`)}>Törlési nyugta letöltése</button>}</>}
      <p className={styles.hint}>A helyi bizonylat nem független felhőeredet-igazolás. Az online előnézet az eredeti objektum bájtjait újraolvassa, és a törlés csak egyező ETag mellett történik.</p>
    </>}
    {error && <p role="alert" className={styles.error}>{error}</p>}
    {notice && <p role="status">{notice}</p>}
  </section>;
}
