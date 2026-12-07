"use client";

import { useCallback, useEffect, useRef, useState, type ChangeEvent } from "react";
import Link from "next/link";
import type { V2Practice } from "../lib/practice-v2-types";
import type { V2AuthoringPreflight } from "../lib/practice-v2-authoring-bridge";
import type { SavedV2AuthoringProject, V2AuthoringProjectSummary } from "../lib/practice-v2-authoring-project";
import type { V2ValidationReport } from "../lib/practice-v2-validator";
import { createV2Session, reduceV2Session, viewV2Session, type V2Session, type V2Event } from "../lib/practice-v2-runtime";
import type { PracticeV2DraftSummary, SavedPracticeV2Draft } from "../lib/practice-v2-draft-store";
import YasuragiV2ReviewPanel from "./YasuragiV2ReviewPanel";
import YasuragiWorkshopNav from "./YasuragiWorkshopNav";
import YasuragiV2PoseIntake from "./YasuragiV2PoseIntake";
import YasuragiV2ProjectCommit from "./YasuragiV2ProjectCommit";
import YasuragiPracticeCard from "./YasuragiPracticeCard";
import { coverPrivatePreviewUrl } from "../lib/practice-cover-id";
import styles from "../styles/YasuragiV2DraftAdmin.module.css";

const API = "/api/admin/yasuragi/practices/v2";
const PREFLIGHT_API = `${API}/authoring-preflight`;
const PROJECT_API = `${API}/authoring-projects`;
const MAX_FILE_BYTES = 500_000;
type PosePhoto = { id: string; name: string; imageUrl: string | null };
type ApiResult = {
  ok?: boolean;
  error?: string;
  report?: V2ValidationReport;
  poses?: Record<string, PosePhoto>;
  draft?: SavedPracticeV2Draft;
  draftId?: string;
  items?: PracticeV2DraftSummary[];
  nextCursor?: string | null;
  publication?: "not_supported";
  preflight?: V2AuthoringPreflight;
  project?: SavedV2AuthoringProject;
  projectId?: string;
  created?: boolean;
  projectItems?: V2AuthoringProjectSummary[];
  featuredPoses?: Record<string, PosePhoto>;
  posePreviewsUnavailable?: boolean;
};
type ProjectApiResult = Omit<ApiResult, "items"> & { items?: V2AuthoringProjectSummary[] };
const minutes = (seconds: number) => `${(seconds / 60).toFixed(1).replace(".", ",")} perc`;

/** Y1c: draft-only technical preview, NOT the public timer/player. */
export default function YasuragiV2DraftAdmin({ initialDraftId = null }: { initialDraftId?: string | null }) {
  const initialRouteOpened = useRef(false);
  const [source, setSource] = useState<unknown>(null);
  const [fileName, setFileName] = useState("");
  const [report, setReport] = useState<V2ValidationReport | null>(null);
  const [preflight, setPreflight] = useState<V2AuthoringPreflight | null>(null);
  const [compareDraftId, setCompareDraftId] = useState("");
  const [poses, setPoses] = useState<Record<string, PosePhoto>>({});
  const [items, setItems] = useState<PracticeV2DraftSummary[]>([]);
  const [featuredPoses, setFeaturedPoses] = useState<Record<string, PosePhoto>>({});
  const [posePreviewsUnavailable, setPosePreviewsUnavailable] = useState(false);
  const [cursor, setCursor] = useState<string | null>(null);
  const [projectItems, setProjectItems] = useState<V2AuthoringProjectSummary[]>([]);
  const [selectedProject, setSelectedProject] = useState<SavedV2AuthoringProject | null>(null);
  const [projectCursor, setProjectCursor] = useState<string | null>(null);
  const [projectListBusy, setProjectListBusy] = useState(false);
  const [projectListError, setProjectListError] = useState("");
  const [opened, setOpened] = useState<SavedPracticeV2Draft | null>(null);
  const [session, setSession] = useState<V2Session | null>(null);
  const [busy, setBusy] = useState(false);
  const [listBusy, setListBusy] = useState(false);
  const [error, setError] = useState("");
  const [listError, setListError] = useState("");
  const [message, setMessage] = useState("");
  const [previewFull, setPreviewFull] = useState(true);

  const loadList = useCallback(async (next: string | null = null) => {
    setListBusy(true);
    try {
      const response = await fetch(next ? `${API}?cursor=${encodeURIComponent(next)}` : API, { cache: "no-store", credentials: "same-origin" });
      const result = await response.json() as ApiResult;
      if (!response.ok || !result.ok || !result.items) throw new Error(result.error ?? "A v2 lista nem tölthető be.");
      setItems(previous => next ? [...previous, ...result.items!.filter(item => !previous.some(existing => existing.draftId === item.draftId))] : result.items!);
      setCursor(result.nextCursor ?? null);
      setFeaturedPoses(previous => next ? { ...previous, ...(result.featuredPoses ?? {}) } : (result.featuredPoses ?? {}));
      setPosePreviewsUnavailable(previous => next ? previous || Boolean(result.posePreviewsUnavailable) : Boolean(result.posePreviewsUnavailable));
      setListError("");
    } catch (cause) { setListError(cause instanceof Error ? cause.message : "Listaolvasási hiba."); }
    finally { setListBusy(false); }
  }, []);
  useEffect(() => { void loadList(); }, [loadList]);
  const loadProjectList = useCallback(async (next: string | null = null) => {
    setProjectListBusy(true);
    try {
      const response = await fetch(next ? `${PROJECT_API}?cursor=${encodeURIComponent(next)}` : PROJECT_API, { cache: "no-store", credentials: "same-origin" });
      const result = await response.json() as ProjectApiResult;
      if (!response.ok || !result.ok || !result.items) throw new Error(result.error ?? "A GPT projektek nem tölthetők be.");
      setProjectItems(previous => next ? [...previous, ...result.items!.filter(item => !previous.some(old => old.projectId === item.projectId))] : result.items!);
      setProjectCursor(result.nextCursor ?? null);
      setProjectListError("");
    } catch (cause) { setProjectListError(cause instanceof Error ? cause.message : "GPT projektlista-hiba."); }
    finally { setProjectListBusy(false); }
  }, []);
  useEffect(() => { void loadProjectList(); }, [loadProjectList]);

  async function preserveProject() {
    if (busy || !source || !preflight?.ok || preflight.mode !== "unified" || preflight.proposalCount < 1 || preflight.comparison?.samePracticeId === false) return;
    setBusy(true); setError(""); setMessage("");
    try {
      const response = await fetch(PROJECT_API, { method: "POST", credentials: "same-origin", cache: "no-store",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ source, ...(compareDraftId ? { compareDraftId } : {}) }),
      });
      const result = await response.json() as ApiResult;
      if (!response.ok || !result.ok || !result.projectId) throw new Error(result.error ?? "Nem sikerült megőrizni a GPT projektet.");
      setMessage(`${result.created ? "Új" : "Már megőrzött"} privát GPT projekt: ${result.projectId}. Az ászanatár és a v2 tervezetek változatlanok.`);
      await loadProjectList();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Privát projektmentési hiba."); }
    finally { setBusy(false); }
  }

  async function loadStoredProject(projectId: string) {
    if (busy) return;
    setBusy(true); setError(""); setMessage(""); setSession(null);
    try {
      const response = await fetch(`${PROJECT_API}?project=${encodeURIComponent(projectId)}`, { cache: "no-store", credentials: "same-origin" });
      const result = await response.json() as ApiResult;
      if (!response.ok || !result.ok || !result.project) throw new Error(result.error ?? "Nem olvasható a privát GPT projekt.");
      setSelectedProject(result.project);
      setSource(result.project.source); setFileName(`Mentett GPT projekt: ${result.project.projectId}`);
      setCompareDraftId(result.project.baseline?.draftId ?? "");
      setOpened(null); setReport(null); setPreflight(null); setPoses({});
      setMessage("A megőrzött GPT csomagot betöltöttem. Ellenőrizd újra az aktuális ászanatárhoz, mielőtt tovább dolgozol.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Projektbetöltési hiba."); }
    finally { setBusy(false); }
  }


  async function upload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    setFileName(file?.name ?? ""); setSource(null); setReport(null); setPreflight(null); setOpened(null); setSelectedProject(null);
    setSession(null); setError(""); setMessage(""); setPoses({});
    if (!file) return;
    if (file.size > MAX_FILE_BYTES || file.size === 0) { setError("Legfeljebb 500 KB-os JSON-fájlt válassz."); return; }
    try { setSource(JSON.parse(await file.text()) as unknown); }
    catch { setError("A fájl nem érvényes JSON."); }
  }

  async function inspect(action: "preview" | "save") {
    if (!source || busy) return;
    setBusy(true); setError(""); setMessage(""); setSession(null);
    try {
      const unified = typeof source === "object" && source !== null && !Array.isArray(source) &&
        (source as Record<string, unknown>).format === "yasuragi.authoring.v2";
      const practiceSource = unified ? (source as { practice: unknown }).practice : source;
      if (action === "save" && !preflight?.canSavePracticeOnly) throw new Error("Előbb futtasd az előellenőrzést. Pózjavaslatokat tartalmazó csomag még nem menthető itt.");
      const response = await fetch(action === "preview" ? PREFLIGHT_API : API, {
        method: "POST", credentials: "same-origin", cache: "no-store", headers: { "Content-Type": "application/json" },
        body: action === "preview" ? JSON.stringify({ source, ...(compareDraftId ? { compareDraftId } : {}) }) :
          JSON.stringify({ action: "save", source: practiceSource }),
      });
      const result = await response.json() as ApiResult;
      setReport(result.report ?? null); setPoses(result.poses ?? {});
      if (action === "preview") setPreflight(result.preflight ?? null);
      if (!response.ok || !result.ok) throw new Error(result.error ?? "Az authoring-előellenőrzés nem sikerült. Nézd meg a részletes hibákat.");
      if (action === "save" && result.draftId) {
        setMessage(`Új, privát v2 verzió mentve: ${result.draftId}. Korábbi verzió nem módosult.`);
        setPreflight(null);
        await loadList();
        await openDraft(result.draftId);
      } else setMessage("Az előellenőrzés kész. Nem történt mentés vagy pózkönyvtári módosítás.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "V2 importhiba."); }
    finally { setBusy(false); }
  }

  async function openDraft(id: string) {
    setBusy(true); setError(""); setSession(null);
    try {
      const response = await fetch(`${API}?draft=${encodeURIComponent(id)}`, { cache: "no-store", credentials: "same-origin" });
      const result = await response.json() as ApiResult;
      if (!response.ok || !result.ok || !result.draft || !result.report) throw new Error(result.error ?? "A v2 tervezet nem található.");
      setOpened(result.draft); setReport(result.report); setPreflight(null); setPoses(result.poses ?? {});
      setSource(null); setFileName(""); setSelectedProject(null);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Tervezetolvasási hiba."); }
    finally { setBusy(false); }
  }

  useEffect(() => {
    if (!initialDraftId || initialRouteOpened.current) return;
    initialRouteOpened.current = true;
    void openDraft(initialDraftId);
    // The deep link is initial navigation only; the user controls subsequent selection.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialDraftId]);
  useEffect(() => {
    if (initialDraftId && opened?.draftId === initialDraftId) {
      document.getElementById("yasuragi-active-draft")?.scrollIntoView({ behavior: "auto", block: "start" });
    }
  }, [initialDraftId, opened?.draftId]);

  const uploadedPractice = source && typeof source === "object" && !Array.isArray(source) &&
    (source as Record<string, unknown>).format === "yasuragi.authoring.v2" ? (source as { practice: V2Practice }).practice : source;
  const activeScript = opened?.script ?? (uploadedPractice && report?.ok && preflight?.ok ? uploadedPractice as V2Practice : null);
  const previewAllowed = Boolean(activeScript && report?.ok && report.previewImagesAvailable === true);
  const view = session && activeScript ? viewV2Session(activeScript, session) : null;
  function beginPreview() {
    if (!activeScript || !previewAllowed) return;
    setSession(createV2Session(activeScript));
    setMessage("Admin teszt: virtuális idő, nincs valós gyakorlásóra és nincs progresszmentés.");
  }
  function send(event: V2Event) {
    if (!activeScript) return;
    setSession(current => current ? reduceV2Session(activeScript, current, event) : null);
  }
  /** Manual QA only: never jump over a node boundary or a text/exit phase. */
  function step(seconds: number) {
    if (!activeScript) return;
    setSession(current => {
      if (!current) return null;
      let next = current;
      const initialPhase = current.phase;
      const initialNode = current.nodeId;
      for (let i = 0; i < seconds; i++) {
        if (next.phase !== initialPhase || next.nodeId !== initialNode || next.pauseReasons.length) break;
        const advanced = reduceV2Session(activeScript, next, { type: "tick", deltaMs: 1000 });
        if (advanced === next) break;
        next = advanced;
      }
      return next;
    });
  }

  return <main className={styles.page}>
    <YasuragiWorkshopNav format="v2" />
    <header className={styles.header}>
      <span className={styles.eyebrow}>YASURAGI · MŰHELY</span>
      <h1>Gyakorlások</h1>
      <p>GPT-csomagok importálása, ellenőrzése és privát gyakorlásverziók kezelése. Az ászanaadatlapok és képek az Ászanatárban szerkeszthetők.</p>
    </header>
    <div className={styles.grid}>
      <section className={styles.panel} id="import">
        <h2>GPT-import</h2>
        <p className={styles.hint}>Közvetlen <code>yasuragi.practice.v2</code> vagy pózjavaslatokat is tartalmazó <code>yasuragi.authoring.v2</code> csomag.</p>
        <a className={styles.kitLink} href="/api/admin/yasuragi/authoring-kit/v2">Aktuális Authoring Kit letöltése ↓</a>
        <label htmlFor="yasuragi-v2-file">Gyakorlás-JSON</label>
        <input id="yasuragi-v2-file" type="file" accept=".json,application/json" onChange={event => { void upload(event); }} />
        {fileName && <p>{fileName}</p>}
        <label htmlFor="yasuragi-v2-compare">Összehasonlítás korábbi v2 tervezettel (nem kötelező)</label>
        <select id="yasuragi-v2-compare" className={styles.select} value={compareDraftId} onChange={event => {
          setCompareDraftId(event.target.value); setPreflight(null); setReport(null);
        }}>
          <option value="">Nincs összehasonlítás</option>
          {items.map(item => <option key={item.draftId} value={item.draftId}>{item.title} · {item.version} · {item.draftId.slice(0, 13)}</option>)}
        </select>
        <div className={styles.actions}>
          <button type="button" disabled={busy || source === null} onClick={() => { void inspect("preview"); }}>Előellenőrzés</button>
          <button type="button" disabled={busy || source === null || !preflight?.canSavePracticeOnly || Boolean(opened)} onClick={() => { void inspect("save"); }}>Mentés új privát verzióként</button>
          <button type="button" disabled={busy || source === null || !preflight?.ok || preflight.mode !== "unified" || preflight.proposalCount < 1 || preflight.comparison?.samePracticeId === false || Boolean(opened)} onClick={() => { void preserveProject(); }}>GPT projekt megőrzése</button>
        </div>
        <p className={styles.hint}>Az előellenőrzés nem ment adatot. Pózjavaslatokkal a teljes GPT csomagot egyetlen privát, változtathatatlan projektrekordként lehet megőrizni; ez nem hoz létre ászanát vagy v2 gyakorlásverziót. A külön gyakorlásmentés csak javaslat nélküli csomagnál elérhető. A képhiányos tervezet nem játszható le.</p>
        {error && <p className={styles.error} role="alert">{error}</p>}
        {message && <p className={styles.message} role="status">{message}</p>}
        {preflight && <div className={styles.report} aria-live="polite">
          <h3>Authoring-előellenőrzés · {preflight.ok ? "szerkezet rendben" : "javítandó"}</h3>
          <p>{preflight.mode === "unified" ? "Egységes v2 csomag" : preflight.mode === "direct" ? "Önálló v2 gyakorlás" : "Nem támogatott formátum"} · {preflight.proposalCount} pózjavaslat · {preflight.dependencies.length} érintett ászana</p>
          <p>{preflight.canSavePracticeOnly ? "A gyakorlás külön privát verzióként menthető." : "Mentés nem elérhető: ellenőrzési hiba vagy külön kezelendő pózjavaslat."}</p>
          {preflight.errors.length > 0 && <ul>{preflight.errors.map((issue, i) => <li key={`p-${i}`}><code>{issue.path}</code>: {issue.message}</li>)}</ul>}
          {preflight.warnings.length > 0 && <details open={preflight.warnings.some(issue => issue.code === "HOLD_SWITCH_UNAVAILABLE") || undefined}><summary>Import-megjegyzések ({preflight.warnings.length})</summary><ul>{preflight.warnings.map((issue, i) => <li key={`a-${i}`}>{issue.message}</li>)}</ul></details>}
          {preflight.dependencies.length > 0 && <details open><summary>Ászanák és hiányzó függőségek ({preflight.dependencies.length})</summary>
            <ul>{preflight.dependencies.map(item => <li key={item.poseId}><strong>{item.label}</strong> <code>{item.poseId}</code> · {item.required ? "szükséges" : "opcionális"} · {{
              active_illustrated: "aktív, képpel", active_no_image: "aktív, kép nélkül", inactive: "nem aktív", proposed: "új javaslat", missing: "hiányzik",
            }[item.state]}{item.validated ? " · könyvtári validált" : ""}</li>)}</ul>
          </details>}
          {preflight.comparison && <details open><summary>Összehasonlítás a mentett változattal</summary>
            {!preflight.comparison.samePracticeId && <p>Más gyakorlásazonosító: ezt nem kezeljük ugyanazon gyakorlás új verziójaként.</p>}
            <p>{preflight.comparison.changed ? "Tartalmi eltérés van." : "A teljes gyakorlás-JSON egyezik."} {preflight.comparison.addedNodeIds.length} új, {preflight.comparison.removedNodeIds.length} elhagyott, {preflight.comparison.changedNodeIds.length} módosított egység.</p>
            <p>{preflight.comparison.metadataChanged ? "Katalógusadat változott. " : ""}{preflight.comparison.entryChanged ? "Indulási útvonal változott. " : ""}{preflight.comparison.versionChanged ? "Verziójelzés változott. " : ""}{preflight.comparison.titleChanged ? "Cím változott." : ""}</p>
            {[...preflight.comparison.addedNodeIds, ...preflight.comparison.removedNodeIds, ...preflight.comparison.changedNodeIds].length > 0 &&
              <p className={styles.hint}>Egységazonosítók: {[...preflight.comparison.addedNodeIds, ...preflight.comparison.removedNodeIds, ...preflight.comparison.changedNodeIds].join(", ")}</p>}
          </details>}
        </div>}
        {report && <div className={styles.report} aria-live="polite">
          <h3>{report.ok ? "Szerkezetileg érvényes gyakorlás" : "Szerkezeti hibák"}</h3>
          <p>{report.practiceId || "—"} · {report.nodeCount} egység · {report.availableRouteCount} aktív útvonal</p>
          {report.durationEstimate && <p>Időtartam: {minutes(report.durationEstimate.minSec)} – {minutes(report.durationEstimate.maxSec)} · tipikusan {minutes(report.durationEstimate.typicalSec)}</p>}
          {report.hasGuidedExitWaits && <p className={styles.hint}>A becsült idő a gyakorlás órájára vonatkozik. A képes átvezetések minimumidején túli saját tempójú várakozás hozzáadódhat.</p>}
          <p>Aktív képek: {report.previewImagesAvailable === true ? "rendelkezésre állnak" : report.previewImagesAvailable === false ? "hiányoznak" : "nem ellenőrizhetők"}</p>
          {report.errors.length > 0 && <ul>{report.errors.map((issue, i) => <li key={`e-${i}`}><code>{issue.path}</code>: {issue.message}</li>)}</ul>}
          {report.warnings.length > 0 && <details><summary>Figyelmeztetések ({report.warnings.length})</summary><ul>{report.warnings.map((issue, i) => <li key={`w-${i}`}><code>{issue.path}</code>: {issue.message}</li>)}</ul></details>}
        </div>}
        <details className={styles.report}>
          <summary>Megőrzött GPT projektek ({projectItems.length}{projectCursor ? "+" : ""})</summary>
          <p className={styles.hint}>Privát csomagok; nem jelentenek ászanafelvételt vagy gyakorlásmentést.</p>
          <button type="button" disabled={projectListBusy} onClick={() => { void loadProjectList(); }}>Projektlista frissítése</button>
          {projectListError && <p className={styles.error} role="alert">{projectListError}</p>}
          <div className={styles.list}>{projectItems.map(item => <article key={item.projectId} className={styles.item}>
            <div><strong>{item.title}</strong><small>{item.projectId} · {item.proposalCount} ászanajavaslat</small><small>{new Date(item.createdAt).toLocaleString("hu-HU")} · SHA {item.sha256.slice(0, 12)}{item.baselineDraftId ? " · korábbi v2-höz kapcsolva" : ""}</small></div>
            <button type="button" disabled={busy} onClick={() => { void loadStoredProject(item.projectId); }}>Csomag betöltése</button>
          </article>)}</div>
          {!projectItems.length && !projectListError && <p className={styles.hint}>Még nincs megőrzött GPT projekt.</p>}
          {projectCursor && <button type="button" disabled={projectListBusy} onClick={() => { void loadProjectList(projectCursor); }}>További projektek</button>}
          {selectedProject && <YasuragiV2PoseIntake key={`${selectedProject.projectId}:${selectedProject.sha256}`} project={selectedProject} />}
          {selectedProject && <YasuragiV2ProjectCommit key={`commit:${selectedProject.projectId}:${selectedProject.sha256}`} project={selectedProject} onSaved={draftId => { void (async () => { await loadList(); await openDraft(draftId); setMessage(`GPT projektből új privát v2 tervezet mentve: ${draftId}.`); })(); }} />}
        </details>
      </section>
      <section className={styles.panel}>
        <div className={styles.row}><h2>Mentett gyakorlások</h2><button type="button" disabled={listBusy} onClick={() => { void loadList(); }}>Frissítés</button></div>
        {listError && <p className={styles.error} role="alert">{listError}</p>}
        <p className={styles.hint}>Privát v2 tervezetek. A borítók és a kiemelt ászanák az Authoring JSON-ból érkeznek; egyik sem jelent publikációt.</p>
        <div className={styles.practiceList}>{items.map(item => <YasuragiPracticeCard key={item.draftId}
          mode="private" title={item.title} durationSec={item.typicalDurationSec}
          coverUrl={coverPrivatePreviewUrl(item.coverAssetId)} statusLabel="Privát tervezet"
          featuredPoseIds={item.featuredPoseIds} poses={featuredPoses} posePreviewsUnavailable={posePreviewsUnavailable}
          detail={<><small>{item.practiceId} · {item.version}</small><small>{new Date(item.createdAt).toLocaleString("hu-HU")} · SHA {item.sha256.slice(0, 12)}</small></>}
          actions={<div className={styles.practiceActions}>
            <button type="button" disabled={busy} onClick={() => { void openDraft(item.draftId); }}>Megnyitás</button>
            <Link className={styles.previewLink} href={`/admin/yasuragi/practices/v2/detail/${encodeURIComponent(item.draftId)}`}>Adatlap</Link>
            <Link className={styles.previewLink} href={`/admin/yasuragi/practices/v2/edit/${encodeURIComponent(item.draftId)}`}>Szerkesztés</Link>
          </div>}
        />)}</div>
        {!items.length && !listError && <p className={styles.hint}>Még nincs mentett v2 tervezet.</p>}
        {cursor && <button type="button" disabled={listBusy} onClick={() => { void loadList(cursor); }}>További tervezetek</button>}
      </section>
    </div>
    {opened && <section className={styles.player} id="yasuragi-active-draft" aria-label="V2 vizuális szerkesztő">
      <h2>Vizuális szerkesztő</h2>
      <Link className={styles.previewLink} href={`/admin/yasuragi/practices/v2/edit/${encodeURIComponent(opened.draftId)}`}>Hárompaneles szerkesztő megnyitása →</Link>
      <p className={styles.hint}>Az eredeti privát tervezet változatlan marad; a szerkesztő új immutable verziót készít.</p>
    </section>}
    {opened && report?.ok && <section className={styles.player} aria-label="V2 böngészős lejátszópróba">
      <h2>Böngészős lejátszópróba</h2>
      <p className={styles.hint}>Valós időzítésű, teljes képernyős, kizárólag admin számára elérhető próba. Nem publikálás és nem ment gyakorlási előrehaladást.</p>
      {report.previewImagesAvailable ? <Link className={styles.previewLink} href={`/admin/yasuragi/practices/v2/preview/${encodeURIComponent(opened.draftId)}`}>
        Privát lejátszó megnyitása →
      </Link> : <p className={styles.error}>A lejátszópróba a hiányzó pózképek miatt nem indítható.</p>}
    </section>}
    {opened && <YasuragiV2ReviewPanel key={opened.draftId} draft={opened} />}
    {activeScript && report?.ok && <section className={styles.player} aria-label="Y1c admin szimuláció">
      <div className={styles.row}><h2>{activeScript.title} · Admin próbalejátszás</h2><button type="button" onClick={beginPreview} disabled={!previewAllowed}>Új próba indítása</button></div>
      {!previewAllowed && <p className={styles.error}>A próba csak az elérhető útvonalak összes kötelező pózképének megléte esetén indulhat. Ez nem szakmai jóváhagyás.</p>}
      {view && <>
        <p className={styles.hint}>Virtuális idő: {view.elapsedSec.toFixed(0)} s · {view.phase} · {view.name ?? "indulás / befejezés"} · {view.paused ? "szünet" : "aktív"}</p>
        <div className={styles.previewLayout}>
          <div className={styles.poseRow}>{view.visiblePoseIds.map((id, index) => {
            const pose = poses[id];
            return <figure key={`${index}-${id}`} className={styles.pose}>
              {pose?.imageUrl ? <img src={pose.imageUrl} alt={pose.name} /> : <div className={styles.missing}>Hiányzó kép: {id}</div>}
              <figcaption>{pose?.name ?? id}</figcaption>
            </figure>;
          })}</div>
          <div className={styles.textArea}>
            <strong>{view.text?.kind ?? "—"}{view.exitStep && ` · ${view.exitStep.index + 1}/${view.exitStep.count} · ${view.exitStep.ready ? "megerősítésre vár" : `még ${view.exitStep.remainingSec} mp minimumidő`}`}</strong>
            <p>{view.text ? (previewFull ? view.text.text.full : view.text.text.mini) : view.phase === "completed" ? "A gyakorlás véget ért." : view.phase === "aborted" ? "A próba megszakítva." : "Válassz indulási lehetőséget vagy indítsd a gyakorlást."}</p>
            <label className={styles.check}><input type="checkbox" checked={previewFull} onChange={event => setPreviewFull(event.target.checked)} /> Teljes szövegváltozat</label>
            {view.options.map(option => <button key={option.id} type="button" className={styles.option} disabled={view.paused} onClick={() => send(view.phase === "prestart" ? { type: "pick_entry", optionId: option.id } : { type: "choose_option", optionId: option.id })}>
              {poses[option.imagePoseId]?.imageUrl && <img className={styles.optionImage} src={poses[option.imagePoseId].imageUrl!} alt="" />}
              <span>{option.label}{view.entryOptionId === option.id ? " ✓" : ""}</span>
            </button>)}
          </div>
        </div>
        <div className={styles.actions}>
          {view.phase === "prestart" && <button type="button" disabled={!view.canStart} onClick={() => send({ type: "start" })}>Gyakorlás indítása</button>}
          {view.canFinish && <button type="button" onClick={() => send({ type: "finish" })}>Kész · biztonságos átvezetés</button>}
          {view.exitStep && view.nodeId && <button type="button" disabled={!view.canAdvanceExitStep} onClick={() => {
            if (view.exitStep && view.nodeId) send({ type: "advance_exit_step", nodeId: view.nodeId, stepId: view.exitStep.id });
          }}>Tovább · következő átvezetési lépés</button>}
          {(["active", "exit", "decision"] as string[]).includes(view.phase) && <>
            <button type="button" onClick={() => send({ type: view.paused ? "resume" : "pause", reason: "manual" })}>{view.paused ? "Folytatás" : "Szünet"}</button>
            <button type="button" disabled={view.paused || view.exitStep?.ready === true} onClick={() => step(1)}>+1 s</button>
            <button type="button" disabled={view.paused || view.exitStep?.ready === true} onClick={() => step(10)}>+10 s</button>
            <button type="button" disabled={view.paused || view.exitStep?.ready === true} onClick={() => step(60)}>+60 s (határig)</button>
          </>}
          {view.phase !== "completed" && view.phase !== "aborted" && <button type="button" onClick={() => { setSession(null); }}>Próba bezárása</button>}
        </div>
      </>}
      <p className={styles.hint}>Y1c technikai ellenőrzőnézet: kézi, virtuális idővel. Nem a végleges teljes képernyős lejátszó, nem publikálás, nem folytatható munkamenet.</p>
    </section>}
  </main>;
}
