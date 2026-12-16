"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import Link from "next/link";
import { ArrowRight, Plus, Wrench, Search, ExternalLink, SlidersHorizontal } from "lucide-react";
import type { V2Practice } from "../lib/practice-v2-types";
import type { V2AuthoringPreflight } from "../lib/practice-v2-authoring-bridge";
import type { SavedV2AuthoringProject, V2AuthoringProjectSummary } from "../lib/practice-v2-authoring-project";
import type { V2ValidationReport } from "../lib/practice-v2-validator";
import { createV2Session, reduceV2Session, viewV2Session, type V2Session, type V2Event } from "../lib/practice-v2-runtime";
import type { PracticeV2DraftSummary, SavedPracticeV2Draft } from "../lib/practice-v2-draft-store";
import YasuragiPracticeDependencies from "./YasuragiPracticeDependencies";
import YasuragiPracticeTasks from "./YasuragiPracticeTasks";
import type { PracticeStartupMeta } from "@/lib/kclYasuragiAuthoringCore";
import YasuragiV2ReviewPanel from "./YasuragiV2ReviewPanel";
import YasuragiWorkshopNav from "./YasuragiWorkshopNav";
import YasuragiV2PoseIntake from "./YasuragiV2PoseIntake";
import YasuragiV2ProjectCommit from "./YasuragiV2ProjectCommit";
import YasuragiPracticeCard from "./YasuragiPracticeCard";
import { groupV2PracticeDrafts } from "../lib/practice-v2-workshop-groups";
import { prepareLocalV2Trial, TrialPreparationError } from "../lib/practice-v2-trial-launch";
import { coverPrivatePreviewUrl } from "../lib/practice-cover-id";
import catalogueStyles from "../styles/YasuragiCatalogue.module.css";
import styles from "../styles/YasuragiV2DraftAdmin.module.css";

const API = "/api/admin/yasuragi/practices/v2";
const PREFLIGHT_API = `${API}/authoring-preflight`;
const PROJECT_API = `${API}/authoring-projects`;
const ACCEPTED_API = "/api/admin/kcl/yasuragi/accepted";
const ACCEPTANCE_API = "/api/admin/kcl/yasuragi/acceptance";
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
  task?: PracticeStartupMeta | null;
  projectId?: string;
  created?: boolean;
  projectItems?: V2AuthoringProjectSummary[];
  featuredPoses?: Record<string, PosePhoto>;
  posePreviewsUnavailable?: boolean;
};
type ProjectApiResult = Omit<ApiResult, "items"> & { items?: V2AuthoringProjectSummary[] };
type AcceptedV2 = { sha: string; entries: Record<string, { draftId: string; sourceSha: string }>; readyForRelease: false };
type KclInventorySnapshot = { draftId: string; draftSha: string; provenance: string; catalogueProvenance: string; inventorySha: string; inventory: {
  routeCount: number; requiredPoseIds: string[]; alternativePoseIds: string[]; blockedFuturePoseIds: string[];
  equipmentKeys: string[]; poses: { id: string; contentStatus: string; imageStatus: string }[]; readyForOwnerReview: boolean; blockers: { code: string; poseId?: string; detail: string }[];
} };
type KclAcceptance = { sha: string; draftId: string; sourceSha: string; current: boolean; readyForRelease: boolean };
const minutes = (seconds: number) => `${(seconds / 60).toFixed(1).replace(".", ",")} perc`;

/** Y1c: draft-only technical preview, NOT the public timer/player. */
export default function YasuragiV2DraftAdmin({ initialDraftId = null, cloudPilot = false, catalogueLanding = false, initialAuthoring = false }: { initialDraftId?: string | null; cloudPilot?: boolean; catalogueLanding?: boolean; initialAuthoring?: boolean }) {
  const initialRouteOpened = useRef(false);
  const [screen, setScreen] = useState<"list" | "import" | "work">(initialDraftId ? "work" : initialAuthoring ? "import" : "list");
  const [taskTarget, setTaskTarget] = useState<{ draftId: string; title: string } | null>(null);
  const [startupTask, setStartupTask] = useState<PracticeStartupMeta | null>(null);
  const [uploadEpoch, setUploadEpoch] = useState(0);
  const [source, setSource] = useState<unknown>(null);
  const [fileName, setFileName] = useState("");
  const [report, setReport] = useState<V2ValidationReport | null>(null);
  const [preflight, setPreflight] = useState<V2AuthoringPreflight | null>(null);
  const [compareDraftId, setCompareDraftId] = useState("");
  const [poses, setPoses] = useState<Record<string, PosePhoto>>({});
  const [items, setItems] = useState<PracticeV2DraftSummary[]>([]);
  const [practiceSearch, setPracticeSearch] = useState("");
  const [catalogueFilter, setCatalogueFilter] = useState("all");
  const [featuredPoses, setFeaturedPoses] = useState<Record<string, PosePhoto>>({});
  const [posePreviewsUnavailable, setPosePreviewsUnavailable] = useState(false);
  const [cursor, setCursor] = useState<string | null>(null);
  const listGeneration = useRef(0);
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
  const [accepted, setAccepted] = useState<AcceptedV2 | null>(null);
  const [localSelectionAvailable, setLocalSelectionAvailable] = useState<boolean | null>(null);
  const [inventorySnapshot, setInventory] = useState<KclInventorySnapshot | null>(null);
  const inventory = inventorySnapshot && opened && inventorySnapshot.draftId === opened.draftId && inventorySnapshot.draftSha === opened.sha256 &&
    accepted?.entries[opened.script.practiceId]?.draftId === opened.draftId && accepted.entries[opened.script.practiceId]?.sourceSha === opened.sha256 ? inventorySnapshot : null;
  const [inventoryError, setInventoryError] = useState("");
  const [acceptance, setAcceptance] = useState<KclAcceptance | null>(null);
  const [acceptances, setAcceptances] = useState<Record<string, KclAcceptance | null | undefined>>({});
  const [acceptanceChecks, setAcceptanceChecks] = useState({ fullPreviewChecked: false, miniPreviewChecked: false, ownerAccepted: false });
  const practiceGroups = useMemo(() => groupV2PracticeDrafts(items, cursor !== null, practiceSearch), [items, cursor, practiceSearch]);

  useEffect(() => { void (async () => {
    try {
      const response = await fetch(ACCEPTED_API, { cache: "no-store", credentials: "same-origin" });
      if (!response.ok) throw new Error("Kijelölési állapot nem olvasható.");
      const result = await response.json() as { localMode?: boolean; accepted?: AcceptedV2 | null };
      setAccepted(result.accepted ?? null); setLocalSelectionAvailable(result.localMode === true);
    } catch { setError("A kipróbálási mód technikai hiba miatt nem ellenőrizhető. Frissítsd az oldalt."); }
  })(); }, []);

  useEffect(() => {
    if (!localSelectionAvailable || items.length === 0) return;
    let active = true;
    const ids = [...new Set(items.map(item => item.practiceId))];
    void Promise.all(ids.map(async practiceId => {
      try {
        const response = await fetch(`${ACCEPTANCE_API}?practiceId=${encodeURIComponent(practiceId)}`, { credentials: "same-origin", cache: "no-store" });
        const body = await response.json() as { ok?: boolean; acceptance?: KclAcceptance | null };
        return [practiceId, response.ok && body.ok ? body.acceptance ?? null : undefined] as const;
      } catch { return [practiceId, undefined] as const; }
    })).then(rows => { if (active) setAcceptances(Object.fromEntries(rows)); });
    return () => { active = false; };
  }, [items, localSelectionAvailable]);

  useEffect(() => {
    const practiceId = opened?.script.practiceId;
    if (!opened || !practiceId || accepted?.entries[practiceId]?.draftId !== opened.draftId || accepted.entries[practiceId]?.sourceSha !== opened.sha256) { setInventory(null); setInventoryError(""); setAcceptance(null); return; }
    setInventory(null); setInventoryError(""); setAcceptance(null);
    let active = true;
    void (async () => {
      try {
        const response = await fetch(`/api/admin/kcl/yasuragi/inventory?practiceId=${encodeURIComponent(practiceId)}`, { credentials: "same-origin", cache: "no-store" });
        const result = await response.json() as { ok?: boolean; snapshot?: KclInventorySnapshot; error?: string };
        if (!response.ok || !result.ok || !result.snapshot) throw new Error(result.error ?? "A helyi függőségi leltár nem olvasható.");
        if (result.snapshot.draftId !== opened.draftId || result.snapshot.draftSha !== opened.sha256) throw new Error("A kipróbálási leltár másik verzióhoz tartozik. Frissítsd a kijelölést.");
        if (active) { setInventory(result.snapshot); setInventoryError(""); }
        const receiptResponse = await fetch(`${ACCEPTANCE_API}?practiceId=${encodeURIComponent(practiceId)}`, { credentials: "same-origin", cache: "no-store" });
        const receiptResult = await receiptResponse.json() as { ok?: boolean; acceptance?: KclAcceptance | null };
        if (active && receiptResponse.ok && receiptResult.ok) setAcceptance(receiptResult.acceptance ?? null);
      } catch (cause) { if (active) { setInventory(null); setInventoryError(cause instanceof Error ? cause.message : "Leltárhiba."); } }
    })();
    return () => { active = false; };
  }, [accepted, opened]);
  useEffect(() => { setAcceptanceChecks({ fullPreviewChecked: false, miniPreviewChecked: false, ownerAccepted: false }); }, [opened?.draftId, inventory?.inventorySha]);

  async function acceptLocalPractice() {
    if (!opened || !inventory?.inventory.readyForOwnerReview || !Object.values(acceptanceChecks).every(Boolean) || busy) return;
    setBusy(true); setError(""); setMessage("");
    try {
      const response = await fetch(ACCEPTANCE_API, { method: "POST", cache: "no-store", credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ practiceId: opened.script.practiceId, expectedSha: acceptance?.sha ?? null,
          expectedInventorySha: inventory.inventorySha, decision: acceptanceChecks }),
      });
      const result = await response.json() as { ok?: boolean; error?: string };
      if (!response.ok || !result.ok) throw new Error(result.error ?? "Az elfogadás nem rögzíthető.");
      const check = await fetch(`${ACCEPTANCE_API}?practiceId=${encodeURIComponent(opened.script.practiceId)}`, { credentials: "same-origin", cache: "no-store" });
      const fresh = await check.json() as { ok?: boolean; acceptance?: KclAcceptance | null };
      if (!check.ok || !fresh.ok || !fresh.acceptance?.current || fresh.acceptance.draftId !== opened.draftId || fresh.acceptance.sourceSha !== opened.sha256)
        throw new Error("Az elfogadási nyugta visszaolvasása bizonytalan. Ellenőrizd az állapotot, ne ismételd automatikusan.");
      setAcceptance(fresh.acceptance);
      setAcceptanceChecks({ fullPreviewChecked: false, miniPreviewChecked: false, ownerAccepted: false });
      setMessage("Helyi tartalmi elfogadás rögzítve és visszaolvasva. Fixture-forrásból továbbra sem készülhet kiadás.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Elfogadási hiba."); }
    finally { setBusy(false); }
  }

  async function tryPractice(draft: Pick<PracticeV2DraftSummary, "practiceId" | "draftId" | "sha256">) {
    if (busy || localSelectionAvailable === null) return;
    if (!localSelectionAvailable) {
      window.location.assign(`/admin/yasuragi/practices/v2/preview/${encodeURIComponent(draft.draftId)}`);
      return;
    }
    setBusy(true); setError(""); setMessage(""); setInventoryError("");
    try {
      const url = await prepareLocalV2Trial(draft, fetch, receipt => window.confirm(
        `Ehhez a gyakorláshoz a ${receipt.draftId} változat tartalmilag elfogadott. Másik verzió kijelölése nem fogadja el az újat; az elfogadási nyugta a korábbi verzióhoz kötve marad. Kijelölöd kipróbálásra?`));
      if (url) window.location.assign(url);
    } catch (cause) {
      const message = cause instanceof TrialPreparationError ? ({
        missing_dependency: `Hiányzó függőség: ${cause.message}`,
        stale_selection: `Elavult kijelölés vagy leltár: ${cause.message}`,
        revision_conflict: `Verzióütközés: ${cause.message}`,
        fetch_error: `Lekérési hiba: ${cause.message}`,
      })[cause.kind] : "A kipróbálás előkészítése nem sikerült.";
      setError(message);
    } finally { setBusy(false); }
  }

  async function refreshLocalEvidence() {
    if (!opened || !localSelectionAvailable || busy) return;
    setBusy(true); setInventoryError("");
    try {
      const selectionResponse = await fetch(ACCEPTED_API, { credentials: "same-origin", cache: "no-store" });
      const selection = await selectionResponse.json() as { ok?: boolean; accepted?: AcceptedV2 | null };
      if (!selectionResponse.ok || !selection.ok) throw new Error("A kijelölés nem olvasható.");
      setAccepted(selection.accepted ?? null);
      const entry = selection.accepted?.entries[opened.script.practiceId];
      if (entry?.draftId !== opened.draftId || entry.sourceSha !== opened.sha256) { setInventory(null); return; }
      const inventoryResponse = await fetch(`/api/admin/kcl/yasuragi/inventory?practiceId=${encodeURIComponent(opened.script.practiceId)}`, { credentials: "same-origin", cache: "no-store" });
      const result = await inventoryResponse.json() as { ok?: boolean; snapshot?: KclInventorySnapshot };
      if (!inventoryResponse.ok || !result.ok || !result.snapshot) throw new Error("A friss leltár nem olvasható.");
      if (result.snapshot.draftId !== opened.draftId || result.snapshot.draftSha !== opened.sha256) throw new Error("A leltár másik verzióhoz tartozik.");
      setInventory(result.snapshot);
    } catch (cause) { setInventory(null); setInventoryError(cause instanceof Error ? cause.message : "Leltárhiba."); }
    finally { setBusy(false); }
  }

  const loadList = useCallback(async (next: string | null = null) => {
    const generation = ++listGeneration.current;
    setListBusy(true);
    try {
      const readPage = async (after: string | null) => {
        const response = await fetch(after ? `${API}?cursor=${encodeURIComponent(after)}` : API, { cache: "no-store", credentials: "same-origin" });
        const result = await response.json() as ApiResult;
        if (!response.ok || !result.ok || !result.items) throw new Error(result.error ?? "A v2 lista nem tölthető be.");
        return result;
      };
      const result = await readPage(next);
      const fetched = [...result.items!];
      const art = { ...(result.featuredPoses ?? {}) };
      let unavailable = Boolean(result.posePreviewsUnavailable);
      let after = result.nextCursor ?? null;
      // Local workspace files may be read to completion, with a firm safety
      // bound. Blob and cloud-pilot pages remain explicit user navigation.
      if (next === null && localSelectionAvailable === true && !cloudPilot) {
        for (let page = 1; after && page < 40; page++) {
          const following = await readPage(after);
          fetched.push(...following.items!);
          Object.assign(art, following.featuredPoses ?? {});
          unavailable ||= Boolean(following.posePreviewsUnavailable);
          after = following.nextCursor ?? null;
        }
      }
      if (generation !== listGeneration.current) return;
      setItems(previous => next ? [...previous, ...fetched.filter(item => !previous.some(existing => existing.draftId === item.draftId))] : fetched);
      setCursor(after);
      setFeaturedPoses(previous => next ? { ...previous, ...art } : art);
      setPosePreviewsUnavailable(previous => next ? previous || unavailable : unavailable);
      setListError("");
    } catch (cause) { if (generation === listGeneration.current) setListError(cause instanceof Error ? cause.message : "Listaolvasási hiba."); }
    finally { if (generation === listGeneration.current) setListBusy(false); }
  }, [localSelectionAvailable, cloudPilot]);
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
  useEffect(() => { if (!cloudPilot) void loadProjectList(); }, [cloudPilot, loadProjectList]);

  function chooseStartup(task: PracticeStartupMeta | null) {
    setUploadEpoch(epoch => epoch + 1);
    setStartupTask(task);
    setTaskTarget(task?.draftId ? { draftId: task.draftId, title: task.title } : null);
    setCompareDraftId(task?.draftId ?? "");
    setPreflight(null); setReport(null); setSession(null); setOpened(null); setSelectedProject(null);
    setSource(null); setFileName(""); setPoses({}); setMessage(""); setError("");
  }
  function startAuthoring(target: { draftId: string; title: string } | null) {
    chooseStartup(null); setTaskTarget(target); setCompareDraftId(target?.draftId ?? ""); setScreen("import");
  }
  async function preserveProject() {
    if (busy || !source || !preflight?.ok || preflight.mode !== "unified" || preflight.proposalCount < 1 || preflight.comparison?.samePracticeId === false) return;
    setBusy(true); setError(""); setMessage("");
    try {
      const response = await fetch(PROJECT_API, { method: "POST", credentials: "same-origin", cache: "no-store",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ source, ...(compareDraftId ? { compareDraftId } : {}), ...(startupTask ? { taskId: startupTask.taskId } : {}) }),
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
      if (result.project.taskBinding && result.task?.taskId !== result.project.taskBinding.taskId) throw new Error("A megőrzött Startup-kapcsolat nem olvasható.");
      setStartupTask(result.task ?? null); setTaskTarget(result.task?.draftId ? { draftId: result.task.draftId, title: result.task.title } : null);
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
        body: action === "preview" ? JSON.stringify({ source, ...(compareDraftId ? { compareDraftId } : {}), ...(startupTask ? { taskId: startupTask.taskId } : {}) }) :
          JSON.stringify({ action: "save", source: practiceSource, ...(startupTask ? { taskId: startupTask.taskId, ...(compareDraftId ? { compareDraftId } : {}) } : {}) }),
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
      setScreen("work"); setStartupTask(null); setTaskTarget(null); setCompareDraftId("");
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
    if (screen === "work" && opened) document.getElementById("yasuragi-active-draft")?.scrollIntoView({ behavior: "auto", block: "start" });
  }, [screen, opened]);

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

  function coverPose(item: PracticeV2DraftSummary) {
    const pose = item.featuredPoseIds.map(id => featuredPoses[id]).find(p => Boolean(p?.imageUrl));
    return pose?.imageUrl ? { name: pose.name, imageUrl: pose.imageUrl } : undefined;
  }
  const featured = groupV2PracticeDrafts(items, cursor !== null)[0]?.latest;
  const featuredCover = featured && !cloudPilot ? coverPrivatePreviewUrl(featured.coverAssetId) : null;
  const featuredPose = featured ? coverPose(featured) : undefined;
  const [failedHeroImages, setFailedHeroImages] = useState<string[]>([]);

  return <main className={`${styles.page} ${catalogueLanding ? styles.landing : ""}`}>
    {catalogueLanding && <section className={catalogueStyles.hero} aria-label="Privát gyakorláskatalógus">
      <div className={catalogueStyles.heroScene} aria-hidden="true">{featuredCover && !failedHeroImages.includes(featuredCover) && <img src={featuredCover} alt="" onError={() => setFailedHeroImages(previous => [...previous, featuredCover])}/>}</div>
      <div className={catalogueStyles.heroContent}>
        <div className={catalogueStyles.intro}><span className={catalogueStyles.eyebrow}>Yasuragi · Admin</span><h1>Gyakorlások</h1><p>Gondozd és próbáld ki a privát gyakorlásokat.</p></div>
        {featured && <div className={catalogueStyles.recommendation}><span className={catalogueStyles.heroTag}>Legfrissebb betöltött tervezet</span><h2>{featured.title}</h2><div className={catalogueStyles.recommendationMeta}>
          <button className={catalogueStyles.cardLink} type="button" disabled={busy || localSelectionAvailable === null} onClick={() => { void tryPractice(featured); }}>Kipróbálás</button>
          {!cloudPilot && <Link className={catalogueStyles.cardLink} href={`/admin/yasuragi/practices/v2/edit/${encodeURIComponent(featured.draftId)}`}>Szerkesztés</Link>}
        </div></div>}
      </div>
      {featuredPose && !failedHeroImages.includes(featuredPose.imageUrl) && <img className={catalogueStyles.heroPose} src={featuredPose.imageUrl} alt={featuredPose.name} onError={() => setFailedHeroImages(previous => [...previous, featuredPose.imageUrl])}/>}
    </section>}
    {catalogueLanding && <section className={catalogueStyles.quickSelect} aria-label="Admin műveletek">
      <button className={catalogueStyles.quickCard} disabled={busy} onClick={() => startAuthoring(null)}><span className={catalogueStyles.quickIcon}><Plus size={25}/></span><span><strong>Új gyakorlás</strong><small>Startup / Result</small></span><ArrowRight size={17}/></button>
      <Link className={catalogueStyles.quickCard} href="/admin/yasuragi/workshop"><span className={catalogueStyles.quickIcon}><Wrench size={25}/></span><span><strong>Műhely</strong><small>Ászanák és eszközök</small></span><ArrowRight size={17}/></Link>
      <Link className={catalogueStyles.quickCard} href="/yasuragi"><span className={catalogueStyles.quickIcon}><ExternalLink size={25}/></span><span><strong>Publikus katalógus</strong><small>Látogatói nézet</small></span><ArrowRight size={17}/></Link>
    </section>}
    <aside hidden={catalogueLanding} className={styles.catalogueSidebar}><YasuragiWorkshopNav format="v2" cloudPilot={cloudPilot} /></aside>
    <div className={styles.catalogueMain}>
    <header className={styles.header} hidden={catalogueLanding && screen === "list"}>
      {catalogueLanding ? <div className={styles.landingLinks}><Link className={styles.previewLink} href="/admin/yasuragi/workshop">Műhely</Link><Link className={styles.previewLink} href="/admin/yasuragi/ui-preview">UI-próba</Link><Link className={styles.previewLink} href="/yasuragi">Publikus katalógus</Link></div> : <><span className={styles.eyebrow}>YASURAGI · MŰHELY</span><h1>Gyakorlások</h1></>}
      <p>{cloudPilot ? "Privát telefonos pilot: kiadott ászanákból új v2 gyakorlás, előellenőrzés és lejátszópróba. A helyi elfogadás külön történik." : "Válassz gyakorlást a gondozáshoz, vagy indíts új alkotói feladatot. A kipróbálás és az elfogadás a kiválasztott verzióhoz tartozik."}</p>
      <div className={styles.workspaceTabs} aria-label="Gyakorlásműhely nézetei">
        <button type="button" aria-pressed={screen === "list"} disabled={busy} onClick={() => setScreen("list")}>Gyakorláskínálat</button>
        <button type="button" aria-pressed={screen === "import"} disabled={busy} onClick={() => setScreen("import")}>GPT-feladat / Result</button>
        {opened && <button type="button" aria-pressed={screen === "work"} disabled={busy} onClick={() => setScreen("work")}>Kiválasztott gyakorlás</button>}
      </div>
    </header>
    <div className={styles.grid}>
      <section className={styles.panel} id="import" hidden={screen !== "import"}>
        <h2>GPT-feladat és Result átvétele</h2>
        {localSelectionAvailable && <YasuragiPracticeTasks target={taskTarget} selected={startupTask} onSelect={chooseStartup} disabled={busy} onBusy={setBusy} />}
        <p className={styles.hint}>{cloudPilot ? "Csak kiadott ászanákra épülő yasuragi.practice.v2 gyakorlás. Pózjavaslat és borító nem támogatott." : <>Közvetlen <code>yasuragi.practice.v2</code> vagy pózjavaslatokat is tartalmazó <code>yasuragi.authoring.v2</code> csomag.</>}</p>
        <a className={styles.kitLink} href="/api/admin/yasuragi/authoring-kit/v2">Aktuális Authoring Kit letöltése ↓</a>
        <label htmlFor="yasuragi-v2-file">Gyakorlás-JSON</label>
        <input key={uploadEpoch} id="yasuragi-v2-file" type="file" disabled={busy} accept=".json,application/json" onChange={event => { void upload(event); }} />
        {fileName && <p>{fileName}</p>}
        <label htmlFor="yasuragi-v2-compare">Összehasonlítás korábbi v2 tervezettel (nem kötelező)</label>
        <select id="yasuragi-v2-compare" className={styles.select} value={compareDraftId} disabled={busy || Boolean(startupTask)} onChange={event => {
          setCompareDraftId(event.target.value); setPreflight(null); setReport(null);
        }}>
          <option value="">Nincs összehasonlítás</option>
          {compareDraftId && !items.some(item => item.draftId === compareDraftId) && <option value={compareDraftId}>{startupTask?.title ?? taskTarget?.title ?? "Korábbi tervezet"} · {compareDraftId}</option>}
          {items.map(item => <option key={item.draftId} value={item.draftId}>{item.title} · {item.version} · {item.draftId.slice(0, 13)}</option>)}
        </select>
        <div className={styles.actions}>
          <button type="button" disabled={busy || source === null} onClick={() => { void inspect("preview"); }}>Előellenőrzés</button>
          <button type="button" disabled={busy || source === null || !preflight?.canSavePracticeOnly || Boolean(opened)} onClick={() => { void inspect("save"); }}>Mentés új privát verzióként</button>
          {!cloudPilot && <button type="button" disabled={busy || source === null || !preflight?.ok || preflight.mode !== "unified" || preflight.proposalCount < 1 || preflight.comparison?.samePracticeId === false || Boolean(opened)} onClick={() => { void preserveProject(); }}>GPT projekt megőrzése</button>}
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
        {!cloudPilot && <details className={styles.report}>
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
        </details>}
      </section>
      <section className={styles.panel} hidden={screen !== "list"}>
        {catalogueLanding ? <>
          <div className={catalogueStyles.sectionHeading}><div><p className={catalogueStyles.eyebrow}>Yasuragi · Admin</p><h2>Gyakorlás-katalógus</h2></div><button className={catalogueStyles.cardLink} disabled={listBusy} onClick={() => { void loadList(); }}>Frissítés</button></div>
          <div className={catalogueStyles.controls}><label className={catalogueStyles.searchBox}><Search size={20}/><span className={catalogueStyles.visuallyHidden}>Gyakorlás keresése</span><input type="search" value={practiceSearch} onChange={event => setPracticeSearch(event.target.value)} placeholder="Gyakorlás keresése…" /></label><label className={catalogueStyles.selectBox}><SlidersHorizontal size={19}/><span className={catalogueStyles.visuallyHidden}>Időtartam</span><select value={catalogueFilter} onChange={event => setCatalogueFilter(event.target.value)}><option value="all">Bármennyi idő</option><option value="short">Legfeljebb 15 perc</option><option value="medium">16–30 perc</option><option value="long">30 perc felett</option></select></label></div>
          <div className={styles.landingUtility}><Link href="/admin/yasuragi/practices/v2">Verziók és GPT-feladatok</Link><Link href="/admin/yasuragi/ui-preview">UI-próba</Link></div>
          {error && <p role="alert">{error}</p>}{listError && <p role="alert">{listError}</p>}
        </> : <>        <div className={styles.row}><h2>Mentett gyakorlások</h2><button type="button" disabled={listBusy} onClick={() => { void loadList(); }}>Frissítés</button></div>
        <div className={styles.actions}><button type="button" disabled={busy} onClick={() => startAuthoring(null)}>+ Új gyakorlás GPT-vel</button></div>
        {error && <p className={styles.error} role="alert">{error}</p>}
        {listError && <p className={styles.error} role="alert">{listError}</p>}
        <p className={styles.hint}>Privát v2 tervezetek. A borítók és a kiemelt ászanák az Authoring JSON-ból érkeznek; egyik sem jelent publikációt.</p>
        <label>Keresés a betöltött gyakorlások és verziók között <input type="search" value={practiceSearch} onChange={event => setPracticeSearch(event.target.value)} placeholder="Cím, verzió vagy gyakorlásazonosító" /></label>
</>}
        {cursor && <p className={styles.hint}>A lista további lapokat tartalmaz. A verziótörténet és a legfrissebb jelölés a betöltött tételekre vonatkozik; a teljes történethez töltsd be a további tervezeteket.</p>}
        <div className={catalogueLanding ? catalogueStyles.cards : styles.practiceList}>{practiceGroups.filter(group => !catalogueLanding || catalogueFilter === "all" || (catalogueFilter === "short" ? group.latest.typicalDurationSec <= 900 : catalogueFilter === "medium" ? group.latest.typicalDurationSec > 900 && group.latest.typicalDurationSec <= 1800 : group.latest.typicalDurationSec > 1800)).map(group => {
          const item = group.latest;
          const selected = accepted?.entries[group.practiceId];
          const receipt = acceptances[group.practiceId];
          return <YasuragiPracticeCard key={group.practiceId}
            mode="private" compact={catalogueLanding} title={item.title} durationSec={item.typicalDurationSec}
            coverUrl={cloudPilot ? null : coverPrivatePreviewUrl(item.coverAssetId)} statusLabel="Privát gyakorlás"
            coverPose={catalogueLanding ? coverPose(item) : undefined}
            featuredPoseIds={catalogueLanding ? undefined : item.featuredPoseIds} poses={featuredPoses} posePreviewsUnavailable={posePreviewsUnavailable}
            detail={catalogueLanding ? undefined : <details className={styles.technicalDetails}><summary>Verziók és technikai adatok</summary>
              <small>{group.practiceId} · {group.historyComplete ? "Legfrissebb szerzői tervezet" : "Legfrissebb betöltött tervezet"}: {item.version}</small>
              <small>{new Date(item.createdAt).toLocaleString("hu-HU")} · {item.draftId} · SHA {item.sha256.slice(0, 12)}</small>
              {localSelectionAvailable && <small>Kipróbálásra kijelölve: {selected ? `${selected.draftId} · SHA ${selected.sourceSha.slice(0, 12)}` : "nincs"}</small>}
              {localSelectionAvailable && <small>Tartalmilag elfogadva: {receipt ? `${receipt.draftId} · SHA ${receipt.sourceSha.slice(0, 12)}${receipt.current ? "" : " · elavult"}` : receipt === null ? "nincs" : "nem ellenőrizhető"}</small>}
              <small>Publikált verzió: ebben a privát listában nincs hiteles verzióazonosító.</small>
              <details className={styles.versionHistory}>
                <summary>Verziótörténet · {group.versions.length}{group.historyComplete ? "" : "+"} betöltött</summary>
                {!group.historyComplete && <p className={styles.hint}>Részleges történet; további lapok vannak.</p>}
                <ul>{group.versions.map(version => <li key={version.draftId}>
                  <strong>{version.version}</strong> · {new Date(version.createdAt).toLocaleString("hu-HU")}<br />
                  <code>{version.draftId}</code> · SHA {version.sha256.slice(0, 12)}
                  {selected?.draftId === version.draftId && selected.sourceSha === version.sha256 && " · kipróbálásra kijelölve"}
                  {receipt?.draftId === version.draftId && receipt.sourceSha === version.sha256 && (receipt.current ? " · tartalmilag elfogadva" : " · elfogadás elavult")}
                  <div className={styles.versionActions}>
                    <button type="button" disabled={busy} onClick={() => { void openDraft(version.draftId); }}>Megnyitás</button>
                    <a href={`${API}?draft=${encodeURIComponent(version.draftId)}&download=1`}>JSON ↓</a>
                    <button type="button" disabled={busy} onClick={() => startAuthoring({ draftId: version.draftId, title: version.title })}>Átdolgozás</button>
                    <button type="button" disabled={busy || localSelectionAvailable === null} onClick={() => { void tryPractice(version); }}>Kipróbálás</button>
                    {!cloudPilot && <Link href={`/admin/yasuragi/practices/v2/edit/${encodeURIComponent(version.draftId)}`}>Szerkesztés</Link>}
                  </div>
                </li>)}</ul>
              </details>
            </details>}
            actions={catalogueLanding ? <><button className={catalogueStyles.cardLink} disabled={busy || localSelectionAvailable === null} onClick={() => { void tryPractice(item); }}>Kipróbálás</button>{!cloudPilot ? <Link className={catalogueStyles.cardLink} href={`/admin/yasuragi/practices/v2/edit/${encodeURIComponent(item.draftId)}`}>Szerkesztés <ArrowRight size={16}/></Link> : <button className={catalogueStyles.cardLink} disabled={busy} onClick={() => { void openDraft(item.draftId); }}>Megnyitás</button>}</> : <div className={styles.practiceActions}>
              <button type="button" disabled={busy} onClick={() => { void openDraft(item.draftId); }}>Megnyitás</button>
              <button type="button" disabled={busy || localSelectionAvailable === null} onClick={() => { void tryPractice(item); }}>Kipróbálás</button>
              <button type="button" disabled={busy} onClick={() => startAuthoring({ draftId: item.draftId, title: item.title })}>GPT-vel átdolgozom</button>
              <Link className={styles.previewLink} href={`/admin/yasuragi/practices/v2/detail/${encodeURIComponent(item.draftId)}`}>Adatlap</Link>
              {!cloudPilot && <Link className={styles.previewLink} href={`/admin/yasuragi/practices/v2/edit/${encodeURIComponent(item.draftId)}`}>Szerkesztés</Link>}
            </div>}
          />;
        })}</div>
        {!items.length && !listError && <p className={styles.hint}>Még nincs mentett v2 tervezet.</p>}
        {cursor && <button type="button" disabled={listBusy} onClick={() => { void loadList(cursor); }}>További verziók betöltése</button>}
      </section>
    </div>
    <div hidden={screen !== "work"} className={styles.activeWorkspace}>
    {screen === "work" && error && <p className={styles.error} role="alert">{error}</p>}
    {screen === "work" && message && <p className={styles.message} role="status">{message}</p>}
    {opened && <section className={styles.player} id="yasuragi-active-draft" aria-label="Kiválasztott gyakorlás">
      <h2>{opened.script.title}</h2>
      <p className={styles.hint}>Mentett privát verzió · {opened.script.version} · {opened.script.practiceId}</p>
      <div className={styles.actions}>
        <Link className={styles.previewLink} href={`/admin/yasuragi/practices/v2/detail/${encodeURIComponent(opened.draftId)}`}>Gyakorlás adatlapja</Link>
        <a className={styles.previewLink} href={`${API}?draft=${encodeURIComponent(opened.draftId)}&download=1`}>Gyakorlás JSON letöltése ↓</a>
        <button type="button" disabled={busy || localSelectionAvailable === null} onClick={() => { void tryPractice({ practiceId: opened.script.practiceId, draftId: opened.draftId, sha256: opened.sha256 }); }}>Kipróbálás · privát lejátszó</button>
        {!cloudPilot && <Link className={styles.previewLink} href={`/admin/yasuragi/practices/v2/edit/${encodeURIComponent(opened.draftId)}#practice-cover`}>Borító rendezése →</Link>}
        {localSelectionAvailable && <a className={styles.previewLink} href={`/api/admin/kcl/yasuragi/authoring?coverDraft=${encodeURIComponent(opened.draftId)}`}>Borító Startup ZIP</a>}
        <button type="button" disabled={busy} onClick={() => startAuthoring({ draftId: opened.draftId, title: opened.script.title })}>GPT-vel átdolgozom</button>
        <button type="button" onClick={() => setScreen("list")}>Vissza a gyakorlásokhoz</button>
      </div>
      <p className={styles.hint}>A letöltött gyakorlás-JSON a Műhelyben ismét előellenőrizhető és új privát verzióként menthető. A fájl nem tartalmaz képeket, eszközállományokat vagy elfogadási igazolást; az eredeti tervezet megmarad.</p>
      {!cloudPilot && <><h3>Vizuális szerkesztő</h3>
      <Link className={styles.previewLink} href={`/admin/yasuragi/practices/v2/edit/${encodeURIComponent(opened.draftId)}`}>Hárompaneles szerkesztő megnyitása →</Link>
      <p className={styles.hint}>Az eredeti privát tervezet változatlan marad; a szerkesztő új immutable verziót készít.</p></>}
    </section>}
    {opened && report && <YasuragiPracticeDependencies draftId={opened.draftId} script={opened.script} report={report} poses={poses} evidence={inventory?.inventory} />}
    {opened && report?.ok && <section className={styles.player} aria-label="V2 böngészős lejátszópróba">
      <h2>Böngészős lejátszópróba</h2>
      <p className={styles.hint}>Valós időzítésű, teljes képernyős, kizárólag admin számára elérhető próba. Nem publikálás és nem ment gyakorlási előrehaladást.</p>
      {report.previewImagesAvailable ? <button type="button" disabled={busy || localSelectionAvailable === null} onClick={() => { void tryPractice({ practiceId: opened.script.practiceId, draftId: opened.draftId, sha256: opened.sha256 }); }}>Kipróbálás a privát lejátszóban →</button> : <p className={styles.error}>A lejátszópróba a hiányzó pózképek miatt nem indítható.</p>}
    </section>}
    {opened && localSelectionAvailable === false && !cloudPilot && <YasuragiV2ReviewPanel key={opened.draftId} draft={opened} />}
    {opened && localSelectionAvailable && <section className={styles.player} aria-label="Kipróbálásra kijelölt v2 verzió">
      <h2>Kipróbálásra kijelölt verzió</h2>
      <p>{accepted?.entries[opened.script.practiceId]?.draftId === opened.draftId && accepted.entries[opened.script.practiceId]?.sourceSha === opened.sha256 ? "Ez a kipróbálásra kijelölt helyi verzió." : "Ez a verzió még nincs kipróbálásra kijelölve."} A kijelölés nem tartalmi elfogadás és nem publikálás.</p>
      <button type="button" disabled={busy} onClick={() => { void refreshLocalEvidence(); }}>Kijelölés és leltár frissítése</button>
      {inventoryError && <p className={styles.error} role="alert">{inventoryError}</p>}
      {inventory && <div><h3>Natív függőségi leltár</h3>
        <p>{inventory.inventory.routeCount} elérhető útvonal · {inventory.inventory.requiredPoseIds.length} kötelező és {inventory.inventory.alternativePoseIds.length} alternatív ászana</p>
        <p>A tételes hivatkozások és a leltár jelzései a Gyakorlásfüggőségek panelen láthatók.</p>
        <p>Forrás: {inventory.provenance}; közös ászanatár: {inventory.catalogueProvenance}. A technikai leltár nem tartalmi elfogadás.</p>
        {inventory.inventory.blockers.length > 0 && <ul>{inventory.inventory.blockers.map((item, index) => <li key={`${item.code}-${item.poseId ?? index}`}>{item.detail}</li>)}</ul>}
        <p>{acceptance?.current && acceptance.draftId === opened.draftId && acceptance.sourceSha === opened.sha256 ? "Ez a helyileg tartalmilag elfogadott gyakorlás." : "Tartalmi elfogadás még nincs, vagy a forrás megváltozott."}</p>
        {inventory.inventory.readyForOwnerReview && !(acceptance?.current && acceptance.draftId === opened.draftId && acceptance.sourceSha === opened.sha256) && <>
          <label className={styles.check}><input type="checkbox" checked={acceptanceChecks.fullPreviewChecked} onChange={event => setAcceptanceChecks(value => ({ ...value, fullPreviewChecked: event.target.checked }))} /> A teljes szövegváltozatot privát lejátszásban kipróbáltam.</label>
          <label className={styles.check}><input type="checkbox" checked={acceptanceChecks.miniPreviewChecked} onChange={event => setAcceptanceChecks(value => ({ ...value, miniPreviewChecked: event.target.checked }))} /> A mini szövegváltozatot privát lejátszásban kipróbáltam.</label>
          <label className={styles.check}><input type="checkbox" checked={acceptanceChecks.ownerAccepted} onChange={event => setAcceptanceChecks(value => ({ ...value, ownerAccepted: event.target.checked }))} /> Tulajdonosként ezt a verziót tartalmilag elfogadom.</label>
          <button type="button" disabled={busy || !Object.values(acceptanceChecks).every(Boolean)} onClick={() => { void acceptLocalPractice(); }}>Tartalmi elfogadás rögzítése</button>
        </>}
      </div>}
    </section>}
    </div>
    {screen !== "list" && activeScript && report?.ok && <details className={styles.player} aria-label="Y1c admin szimuláció">
      <summary>Technikai szimuláció · virtuális idő</summary>
      <div className={styles.row}><h2>{activeScript.title} · Admin szimuláció</h2><button type="button" onClick={beginPreview} disabled={!previewAllowed}>Új szimuláció indítása</button></div>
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
    </details>}
    </div>
  </main>;
}
