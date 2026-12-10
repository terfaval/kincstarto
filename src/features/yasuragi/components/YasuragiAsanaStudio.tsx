"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Pose } from "@/lib/yogiKnowledgeSchema";
import { resolveYogiImageUrl } from "@/lib/yogiImageUrl";
import {
  asanaHasChanges, canSubmitAsana, normalizeAsanaSearch, updateAsanaDuration,
  updateAsanaList, updateAsanaText, type AsanaListKey, type AsanaTextKey,
} from "../lib/asana-studio";
import { asanaWorkspaceHref, retainAsanaSelection } from "../lib/practice-workspace-context";
import styles from "../styles/YasuragiAsanaStudio.module.css";
import YasuragiAsanaAuthoring from "./YasuragiAsanaAuthoring";

const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
const SIMPLE: { key: AsanaTextKey; title: string; rows?: number }[] = [
  { key: "name_hu", title: "Magyar név" }, { key: "name_en", title: "Angol név" },
  { key: "sanskrit_name", title: "Szanszkrit név (ha van)" },
  { key: "summary", title: "Rövid ismertető", rows: 3 },
  { key: "setup", title: "Előkészítés", rows: 3 }, { key: "entry", title: "Belépés a pózba", rows: 3 },
  { key: "hold", title: "Megtartás és figyelem", rows: 3 }, { key: "exit", title: "Kilépés", rows: 3 },
  { key: "breath", title: "Légzés", rows: 3 }, { key: "pain_notes", title: "Fájdalommal kapcsolatos útmutatás", rows: 3 },
];
const LISTS: { key: AsanaListKey; title: string }[] = [
  { key: "attention_points", title: "Figyelmi pontok" }, { key: "alignment_cues", title: "Igazítási támpontok" },
  { key: "self_check_statements", title: "Önellenőrzés" }, { key: "common_mistakes", title: "Gyakori hibák" },
  { key: "modifications", title: "Könnyítések és változatok" }, { key: "caution_areas", title: "Óvatosság" },
  { key: "contraindications", title: "Ellenjavallatok" }, { key: "tags", title: "Címkék" },
  { key: "stretches", title: "Nyújtott területek" }, { key: "strengthens", title: "Erősített területek" },
  { key: "activates", title: "Aktivált területek" }, { key: "relieves", title: "Tehermentesített területek" },
  { key: "body_regions", title: "Érintett testrészek" }, { key: "props", title: "Eszközök" },
];

type PoseListResponse = { poses?: Pose[]; revision?: string; error?: string };
type PoseSaveResponse = { ok?: boolean; revision?: string; error?: string; detail?: string; error_code?: string; warnings?: string[] };
type ImageSaveResponse = { ok?: boolean; pose?: Pose; revision?: string; error?: string; storage?: "blob" | "local" };
type OfflineImageResponse = ImageSaveResponse & { preview?: { fingerprint: string; sourceSha: string; width: number; height: number } };

function errorText(source: { error?: string; detail?: string; error_code?: string } | null, fallback: string): string {
  return [source?.error, source?.error_code, source?.detail].filter(Boolean).join(" · ") || fallback;
}
function clonePose(pose: Pose): Pose { return JSON.parse(JSON.stringify(pose)) as Pose; }

/** The source of truth is always the existing revision-controlled pose catalogue. */
export default function YasuragiAsanaStudio({ initialPoseId = "", returnDraft = null, localMode = false }: { initialPoseId?: string; returnDraft?: string | null; localMode?: boolean }) {
  const [poses, setPoses] = useState<Pose[]>([]);
  const [revision, setRevision] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState(initialPoseId);
  const [editable, setEditable] = useState<Pose | null>(null);
  const [listBuffers, setListBuffers] = useState<Partial<Record<AsanaListKey, string>>>({});
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"all" | "draft" | "no-image">("all");
  const [loading, setLoading] = useState(true);
  const [savingText, setSavingText] = useState(false);
  const [savingImage, setSavingImage] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState("");
  const [confirmImage, setConfirmImage] = useState(false);
  const [offlineSha, setOfflineSha] = useState("");
  const [offlinePreview, setOfflinePreview] = useState<OfflineImageResponse["preview"]>(undefined);
  const [pasteBusy, setPasteBusy] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const pasteLock = useRef(false);

  const selected = useMemo(() => poses.find((pose) => pose.id === selectedId) ?? null, [poses, selectedId]);
  const dirty = asanaHasChanges(selected, editable);
  const busy = savingText || savingImage || pasteBusy;

  const fetchPoses = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/admin/yogi-knowledge/poses", { cache: "no-store", credentials: "same-origin" });
      const result = await response.json().catch(() => null) as PoseListResponse | null;
      if (!response.ok || !Array.isArray(result?.poses) || typeof result.revision !== "string") {
        throw new Error(errorText(result, "Nem sikerült betölteni az ászanatárat."));
      }
      setPoses(result.poses);
      setRevision(result.revision);
      setOfflinePreview(undefined);
      setSelectedId((current) => retainAsanaSelection(current, result.poses!.map(pose => pose.id), initialPoseId));
      setMessage("");
    } catch (cause) {
      setRevision(null);
      setError(cause instanceof Error ? cause.message : "Ászanatár olvasási hiba.");
    } finally { setLoading(false); }
  }, [initialPoseId]);
  useEffect(() => { void fetchPoses(); }, [fetchPoses]);
  useEffect(() => { setEditable(selected ? clonePose(selected) : null); setListBuffers({}); }, [selected]);
  useEffect(() => {
    if (!dirty && !imageFile && !busy) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, imageFile, busy]);
  useEffect(() => {
    if (!imageFile) { setImagePreview(""); return; }
    const url = URL.createObjectURL(imageFile);
    setImagePreview(url);
    return () => URL.revokeObjectURL(url);
  }, [imageFile]);

  const filtered = useMemo(() => {
    const q = normalizeAsanaSearch(query);
    return poses.filter((pose) => {
      if (filter === "draft" && pose.status !== "draft") return false;
      if (filter === "no-image" && (pose.mannequin_angled?.status === "verified" && pose.mannequin_angled.asset_ref)) return false;
      return !q || normalizeAsanaSearch([pose.name_hu, pose.name_en, pose.sanskrit_name ?? "", pose.slug, pose.id].join(" ")).includes(q);
    }).sort((a, b) => a.name_hu.localeCompare(b.name_hu, "hu"));
  }, [poses, query, filter]);

  const discardImage = () => { setImageFile(null); setConfirmImage(false); setOfflinePreview(undefined); setOfflineSha(""); if (fileInput.current) fileInput.current.value = ""; };
  const selectPose = (id: string) => {
    if (busy || id === selectedId) return;
    if ((dirty || imageFile) && !window.confirm("A még nem mentett adatlap- vagy képmódosítások elvesznek. Átváltasz másik ászanára?")) return;
    discardImage(); setError(""); setMessage(""); setSelectedId(id);
    window.history.replaceState(window.history.state, "", asanaWorkspaceHref(id, returnDraft));
  };
  const pickFile = useCallback((next: File | null) => {
    setError(""); setMessage(""); setConfirmImage(false); setOfflinePreview(undefined);
    if (!next) { setImageFile(null); return; }
    if (!["image/png", "image/webp"].includes(next.type) || next.size < 1 || next.size > MAX_IMAGE_BYTES) {
      setImageFile(null); setError("A kép PNG vagy WebP lehet, legfeljebb 4 MB méretben."); return;
    }
    setImageFile(next);
  }, []);
  useEffect(() => {
    let active = true;
    async function onPaste(event: ClipboardEvent) {
      if (!selected || savingText || savingImage || pasteLock.current || dirty) return;
      const target = event.target;
      if (target instanceof Element && target.closest('input,textarea,select,[contenteditable],[role="textbox"]')) return;
      const candidate = Array.from(event.clipboardData?.items ?? []).find((item) => item.kind === "file" && item.type.startsWith("image/"));
      const source = candidate?.getAsFile();
      if (!source) return;
      event.preventDefault(); pasteLock.current = true; setPasteBusy(true);
      try {
        let file: File;
        if (["image/png", "image/webp"].includes(source.type) && source.size <= MAX_IMAGE_BYTES) {
          file = new File([source], `aszana-vagolap.${source.type === "image/png" ? "png" : "webp"}`, { type: source.type });
        } else {
          const bitmap = await createImageBitmap(source);
          try {
            const canvas = document.createElement("canvas"); canvas.width = bitmap.width; canvas.height = bitmap.height;
            const ctx = canvas.getContext("2d"); if (!ctx) throw new Error("Kép-előkészítési hiba");
            ctx.drawImage(bitmap, 0, 0);
            const converted = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/webp", 0.95));
            if (!converted) throw new Error("WebP konverziós hiba");
            file = new File([converted], "aszana-vagolap.webp", { type: "image/webp" });
          } finally { bitmap.close(); }
        }
        if (active) pickFile(file);
      } catch { if (active) setError("A vágólap képét nem sikerült beolvasni."); }
      finally { pasteLock.current = false; if (active) setPasteBusy(false); }
    }
    document.addEventListener("paste", onPaste);
    return () => { active = false; document.removeEventListener("paste", onPaste); };
  }, [selected, dirty, savingText, savingImage, pickFile]);

  const updateText = (key: AsanaTextKey, value: string) => {
    setMessage(""); setEditable((item) => item ? updateAsanaText(item, key, value) : item);
  };
  const updateList = (key: AsanaListKey, value: string) => {
    setMessage(""); setListBuffers((old) => ({ ...old, [key]: value }));
    setEditable((item) => item ? updateAsanaList(item, key, value) : item);
  };
  async function saveText() {
    if (!editable || !selected || !revision || !dirty || busy || imageFile) return;
    const issue = canSubmitAsana(editable);
    if (issue) { setError(issue); return; }
    if (!window.confirm(`Menthetők a(z) „${selected.name_hu}” adatlapjának változásai? A szakmai státusz és a jóváhagyás nem módosul.`)) return;
    setSavingText(true); setError(""); setMessage("");
    try {
      const response = await fetch("/api/admin/yogi-knowledge/save", {
        method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entity_type: "pose", item: editable, intent: "save", expectedRevision: revision }),
      });
      const result = await response.json().catch(() => null) as PoseSaveResponse | null;
      if (!response.ok || !result?.ok || typeof result.revision !== "string") {
        throw new Error(errorText(result, "Az adatlap mentése nem sikerült."));
      }
      setPoses((old) => old.map((pose) => pose.id === selected.id ? clonePose(editable) : pose));
      setRevision(result.revision);
      setListBuffers({});
      setMessage(`Az adatlap mentve. ${result.warnings?.length ? `Figyelmeztetések: ${result.warnings.join(" · ")}` : "Nem történt automatikus jóváhagyás."}`);
    } catch (cause) { setError(`${cause instanceof Error ? cause.message : "Mentési hiba"} 409 esetén ne próbáld meg vakon felülírni: ellenőrizd a friss ászanatárat.`); }
    finally { setSavingText(false); }
  }

  async function uploadImage() {
    if (!selected || !imageFile || !confirmImage || busy || dirty) return;
    if (!revision) return;
    if (!window.confirm(`Aktiválod az új képet ennél az ászanánál: ${selected.name_hu}? A korábbi képet a rendszer nem törli automatikusan.`)) return;
    setSavingImage(true); setError(""); setMessage("");
    try {
      const body = new FormData();
      body.set("pose_id", selected.id);
      body.set("expected_asset_ref", selected.mannequin_angled?.asset_ref ?? "");
      body.set("expected_revision", revision);
      body.set("file", imageFile);
      const response = await fetch("/api/admin/yogi-knowledge/illustration", { method: "POST", body, credentials: "same-origin" });
      const result = await response.json().catch(() => null) as ImageSaveResponse | null;
      if (!response.ok || !result?.ok || !result.pose || typeof result.revision !== "string") {
        throw new Error(errorText(result, "A képcsere nem sikerült."));
      }
      setPoses((old) => old.map((pose) => pose.id === selected.id ? result.pose! : pose));
      setRevision(result.revision);
      discardImage();
      setMessage(result.storage === "local" ? "Új kép aktiválva a helyi környezetben; nincs éles feltöltés." : "Új kép aktiválva. A korábbi tárolt képet nem töröltük automatikusan.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Képfeltöltési hiba. Ellenőrizd a friss ászanatárat újabb próbálkozás előtt."); }
    finally { setSavingImage(false); }
  }

  async function offlineImage(mode: "preview" | "apply") {
    if (!selected || !imageFile || !revision || busy || dirty || !localMode || !/^https:\/\//.test(selected.mannequin_angled?.asset_ref ?? "")) return;
    if (!/^[a-f0-9]{64}$/.test(offlineSha) || mode === "apply" && !offlinePreview) { setError("A forrásexport SHA-256 értéke és friss előnézete szükséges."); return; }
    if (mode === "apply" && !window.confirm(`Átveszed a távoli forrásból exportált képet a helyi munkatárba ennél az ászanánál: ${selected.name_hu}? A képet utána külön vizuálisan jóvá kell hagyni.`)) return;
    setSavingImage(true); setError(""); setMessage("");
    try {
      const body = new FormData();
      body.set("mode", mode); body.set("poseId", selected.id); body.set("sourceRef", selected.mannequin_angled.asset_ref!);
      body.set("revision", revision); body.set("expectedSha", offlineSha); body.set("format", imageFile.type === "image/png" ? "png" : "webp");
      body.set("previewSha", mode === "apply" ? offlinePreview!.fingerprint : ""); body.set("file", imageFile);
      const response = await fetch("/api/admin/kcl/yasuragi/offline-image", { method: "POST", body, credentials: "same-origin",
        headers: mode === "apply" ? { "X-KCL-Image-Confirmed": "yes" } : undefined });
      const result = await response.json().catch(() => null) as OfflineImageResponse | null;
      if (!response.ok || !result) throw new Error(errorText(result, "A helyi képi átvétel nem sikerült."));
      if (mode === "preview") {
        if (!result.preview?.fingerprint) throw new Error("Hiányzó szerveroldali képi előnézet.");
        setOfflinePreview(result.preview);
        setMessage(`Forrásbájt ellenőrizve: ${result.preview.width} × ${result.preview.height} px. A kép még nincs átvéve.`);
      } else {
        if (!result.ok || !result.pose || !result.revision) throw new Error("A helyi képi átvétel nem igazolható.");
        setPoses(old => old.map(pose => pose.id === selected.id ? result.pose! : pose)); setRevision(result.revision);
        setOfflinePreview(undefined); setConfirmImage(false);
        setMessage("Kép átvéve a helyi munkatárba, ellenőrizetlen státusszal. Nézd meg az előnézetet, majd külön aktiváld ugyanazt a kiválasztott fájlt.");
      }
    } catch (cause) { setOfflinePreview(undefined); setError(cause instanceof Error ? cause.message : "Helyi képi átvételi hiba."); }
    finally { setSavingImage(false); }
  }

  return <div className={styles.studio}>
    <YasuragiAsanaAuthoring revision={revision} onNavigate={selectPose}
      canApply={!dirty && !imageFile && !busy && !loading} onApplied={fetchPoses} targetId={selected?.id ?? null} />
    <aside className={styles.catalogue} aria-label="Ászanakatalógus">
      <div className={styles.catalogueHead}>
        <div><h2>Ászanák</h2><p>{poses.length} póz · {filtered.length} találat</p></div>
        <button type="button" onClick={() => { if ((dirty || imageFile) && !window.confirm("A nem mentett változtatások elvesznek. Frissíted a katalógust?")) return; discardImage(); void fetchPoses(); }} disabled={loading || busy}>Frissítés</button>
      </div>
      <label className={styles.label} htmlFor="asana-studio-search">Keresés</label>
      <input id="asana-studio-search" className={styles.input} type="search" placeholder="Magyar, angol vagy szanszkrit név" value={query} onChange={(e) => setQuery(e.target.value)} />
      <div className={styles.filters} role="group" aria-label="Ászana státuszszűrő">
        {([{ id: "all", label: "Mind" }, { id: "draft", label: "Tervezet" }, { id: "no-image", label: "Kép nélkül" }] as const).map((item) => <button key={item.id} type="button" aria-pressed={filter === item.id} onClick={() => setFilter(item.id)}>{item.label}</button>)}
      </div>
      {loading ? <p className={styles.muted}>Betöltés…</p> : null}
      <div className={styles.poseList}>
        {filtered.map((pose) => {
          const url = resolveYogiImageUrl(pose.mannequin_angled?.asset_ref);
          return <button className={`${styles.poseItem} ${pose.id === selectedId ? styles.poseActive : ""}`} aria-pressed={pose.id === selectedId} disabled={busy} key={pose.id} type="button" onClick={() => selectPose(pose.id)}>
            <span className={styles.thumbnail}>{url ? <img src={url} alt="" loading="lazy" /> : "—"}</span>
            <span className={styles.poseLabel}><strong>{pose.name_hu}</strong><small>{pose.name_en}</small><small>{pose.status === "draft" ? "Tervezet" : "Aktív"}{pose.validated ? " · Ellenőrzött" : " · Nincs szakmai jóváhagyás"}</small></span>
          </button>;
        })}
        {!loading && filtered.length === 0 ? <p className={styles.muted}>Nincs találat.</p> : null}
      </div>
    </aside>
    <section className={styles.detail} aria-label="Kiválasztott ászana szerkesztése">
      {!selected || !editable ? <p className={styles.muted}>{!loading && !error && selectedId && !selected ? `A kért ászana nem található: ${selectedId}. Nem választottunk helyette másik rekordot. Új rekordot a bővített adatlapon vagy a natív GPT-javaslat átvételével hozhatsz létre.` : "Válassz egy ászanát a katalógusból."}</p> : <>
        <header className={styles.detailHead}>
          <div><span className={styles.eyebrow}>ÁSZANAADATLAP</span><h2>{selected.name_hu}</h2><p>{selected.name_en} · <code>{selected.id}</code></p></div>
          <span className={styles.state}>{dirty ? "Nem mentett módosítás" : "Mentett állapot"}</span>
        </header>
        <div className={styles.readOnlyFlags}>
          <span>Állapot: {selected.status}</span><span>Tartalom: {selected.content_status}</span><span>{selected.validated ? "Validált" : "Szakmailag nem validált"}</span>
        </div>
        {error && <p className={styles.error} role="alert">{error}</p>}
        {message && <p className={styles.success} role="status">{message}</p>}
        <div className={styles.editorGrid}>
          <div className={styles.fields}>
            <div className={styles.sectionHead}><h3>Adatlap</h3><p>A GPT által előkészített szövegek kézzel finomíthatók.</p></div>
            <div className={styles.fieldGrid}>
              {SIMPLE.map(({ key, title, rows }) => <label key={key} className={`${styles.field} ${rows ? styles.wide : ""}`}>
                <span>{title}</span>
                {rows ? <textarea rows={rows} value={editable[key] ?? ""} onChange={(e) => updateText(key, e.target.value)} disabled={busy} /> : <input value={editable[key] ?? ""} onChange={(e) => updateText(key, e.target.value)} disabled={busy} />}
              </label>)}
            </div>
            <div className={styles.duration}>
              <label className={styles.field}><span>Minimum idő (másodperc)</span><input type="number" min={1} step={1} value={editable.duration.min_seconds} onChange={(e) => setEditable((item) => item ? updateAsanaDuration(item, "min_seconds", (Number.isFinite(e.target.valueAsNumber) ? e.target.valueAsNumber : 0)) : item)} disabled={busy} /></label>
              <label className={styles.field}><span>Maximum idő (másodperc)</span><input type="number" min={1} step={1} value={editable.duration.max_seconds} onChange={(e) => setEditable((item) => item ? updateAsanaDuration(item, "max_seconds", (Number.isFinite(e.target.valueAsNumber) ? e.target.valueAsNumber : 0)) : item)} disabled={busy} /></label>
            </div>
            <details className={styles.disclosure}><summary>Részletes tudásanyag és listák</summary><p className={styles.muted}>Soronként egy elem. A kötelező listák nem maradhatnak üresen.</p>
              {LISTS.map(({ key, title }) => <label key={key} className={styles.field}><span>{title}</span><textarea rows={3} value={listBuffers[key] ?? editable[key].join("\n")} onChange={(e) => updateList(key, e.target.value)} disabled={busy} /></label>)}
            </details>
            <div className={styles.saveBar}>
              {dirty && canSubmitAsana(editable) ? <span className={styles.validation}>{canSubmitAsana(editable)}</span> : null}
              <button type="button" className={styles.primary} onClick={() => void saveText()} disabled={!dirty || busy || Boolean(imageFile) || !revision || Boolean(canSubmitAsana(editable))}>{savingText ? "Adatlap mentése…" : "Adatlap mentése"}</button>
              <button type="button" onClick={() => { setEditable(clonePose(selected)); setListBuffers({}); setError(""); setMessage(""); }} disabled={!dirty || busy}>Módosítások elvetése</button>
              <small>A mentés nem publikál és nem hagy jóvá. Ütközés esetén nincs automatikus felülírás.</small>
            </div>
          </div>
          <div className={styles.imageColumn}>
            <h3>Illusztráció</h3>
            <button type="button" disabled={busy || dirty || Boolean(imageFile)} onClick={() => { window.location.assign(asanaWorkspaceHref(selected.id, returnDraft, "review")); }}>Képi Startup és QA ehhez az ászanához</button>
            <div className={styles.imagePaper}>{resolveYogiImageUrl(selected.mannequin_angled?.asset_ref) ? <img src={resolveYogiImageUrl(selected.mannequin_angled.asset_ref)} alt={`${selected.name_hu} jelenlegi illusztrációja`} /> : <span>Nincs aktuális kép</span>}</div>
            <p className={styles.muted}>{selected.mannequin_angled?.status === "verified" ? "Jelenlegi kép" : "Hiányzó vagy nem ellenőrzött kép"}</p>
            <h4>Új kép előnézete</h4>
            <div className={styles.newImage} tabIndex={0} aria-label="Vágólapról kép beillesztése" role="group">{imagePreview ? <img src={imagePreview} alt="Új feltöltendő kép előnézete" /> : <span>Kattints ide, majd Ctrl+V, vagy válassz PNG/WebP fájlt.</span>}</div>
            <label className={styles.filePicker} htmlFor="asana-studio-image">Kép kiválasztása</label>
            <input ref={fileInput} id="asana-studio-image" type="file" accept="image/png,image/webp" disabled={busy || dirty} onChange={(e) => pickFile(e.target.files?.[0] ?? null)} />
            <p className={styles.muted}>Legfeljebb 4 MB · PNG vagy WebP. Az új kép minden hivatkozásnál megváltozik.</p>
            {dirty && <p className={styles.notice}>Előbb mentsd vagy vesd el az adatlap módosításait, csak utána cserélj képet.</p>}
            {imageFile && <label className={styles.confirm}><input type="checkbox" checked={confirmImage} onChange={(e) => setConfirmImage(e.target.checked)} /> Ellenőriztem a kiválasztott kép előnézetét.</label>}
            {localMode && /^https:\/\//.test(selected.mannequin_angled?.asset_ref ?? "") && <div className={styles.disclosure}>
              <p>Távoli forráskép helyi átvétele: válaszd ki az operátor által exportált eredeti bájtokat, majd add meg az export SHA-256 értékét. Itt nem történik távoli letöltés.</p>
              <label className={styles.field}><span>Forrásexport SHA-256</span><input value={offlineSha} onChange={event => { setOfflineSha(event.target.value.trim().toLowerCase()); setOfflinePreview(undefined); }} disabled={busy} maxLength={64} /></label>
              <button type="button" onClick={() => void offlineImage("preview")} disabled={!imageFile || !/^[a-f0-9]{64}$/.test(offlineSha) || busy || dirty}>Forrásbájtok ellenőrzése</button>
              {offlinePreview && <button type="button" onClick={() => void offlineImage("apply")} disabled={busy || dirty}>Ellenőrzött bájtok helyi átvétele</button>}
            </div>}
            <button type="button" className={styles.primary} onClick={() => void uploadImage()} disabled={!imageFile || !confirmImage || busy || dirty || !revision || localMode && /^https:\/\//.test(selected.mannequin_angled?.asset_ref ?? "")}>{savingImage ? "Feltöltés…" : "Új kép aktiválása"}</button>
            {imageFile && <button type="button" onClick={discardImage} disabled={busy}>Képcsere elvetése</button>}
          </div>
        </div>
      </>}
    </section>
  </div>;
}
