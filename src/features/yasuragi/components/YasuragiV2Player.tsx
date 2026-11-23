"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { useRouter } from "next/navigation";
import type { PosePreview } from "../lib/practice-types";
import type { V2Practice, V2Node, V2EquipmentTip } from "../lib/practice-v2-types";
import {
  cancelV2Exit, createV2Session, reduceV2Session, viewV2Session,
  type V2Event, type V2Session,
} from "../lib/practice-v2-runtime";
import styles from "../styles/YasuragiV2Player.module.css";

const ADMIN_RETURN = "/admin/yasuragi/practices/v2";
const formatTime = (sec: number) => {
  const whole = Math.floor(Math.max(0, sec));
  return `${Math.floor(whole / 60).toString().padStart(2, "0")}:${(whole % 60).toString().padStart(2, "0")}`;
};

type Info = { poseId: string; tab: "knowledge" | "alignment" };

type Props = {
  script: V2Practice;
  poses: Record<string, PosePreview>;
  /** This version is ADMIN-ONLY. A future public route requires frozen releases and a new gate. */
  mode: "private-preview";
  /** Development-only comparison; real draft previews keep the original footer Kész control. */
  layoutStudy?: boolean;
};

/** Player-shaped private browser rehearsal; no saved state, telemetry, or release reads. */
export default function YasuragiV2Player({ script, poses, mode, layoutStudy = false }: Props) {
  const router = useRouter();
  const [session, setSession] = useState<V2Session>(() => createV2Session(script));
  const [info, setInfo] = useState<Info | null>(null);
  const [equipment, setEquipment] = useState<V2EquipmentTip | null>(null);
  const [mini, setMini] = useState(false);
  const [exitDialog, setExitDialog] = useState(false);
  const [finishPlacement, setFinishPlacement] = useState<"footer" | "center">("footer");
  const exitTriggerRef = useRef<HTMLButtonElement>(null);
  const stayButtonRef = useRef<HTMLButtonElement>(null);
  const exitDialogRef = useRef<HTMLElement>(null);
  const infoTriggerRef = useRef<HTMLButtonElement | null>(null);
  const equipmentTriggerRef = useRef<HTMLButtonElement>(null);
  const knowledgeTabRef = useRef<HTMLButtonElement>(null);
  const alignmentTabRef = useRef<HTMLButtonElement>(null);
  const endHeadingRef = useRef<HTMLHeadingElement>(null);
  const view = viewV2Session(script, session);
  const node: V2Node | null = useMemo(() => script.nodes.find(item => item.id === session.nodeId) ?? null, [script, session.nodeId]);
  const isTransition = node?.type === "sequence" && node.presentation === "transition";
  const active = view.phase === "active" || view.phase === "exit" || view.phase === "decision";
  const manuallyPaused = session.pauseReasons.includes("manual");
  const backgroundPaused = session.pauseReasons.includes("background");
  const infoPaused = session.pauseReasons.includes("pose_info");
  const showCenterFinish = layoutStudy && finishPlacement === "center" && view.canFinish && !info && !exitDialog;
  const visibleEquipment = node && node.type !== "choice" && view.phase === "active" ? (node.guidance.equipment ?? []) : [];
  const defaultChoice = node?.type === "choice" && view.phase === "decision"
    ? view.options.find(option => option.id === node.defaultOptionId) : null;
  const guidanceLabel = view.phase === "decision" ? "VÁLASZTÁS"
    : view.phase === "exit" ? "BIZTONSÁGOS ÁTVEZETÉS"
    : view.text?.kind === "M" ? "MOST FIGYELJ ERRE" : "A GYAKORLÁSOD";

  const send = useCallback((event: V2Event) => {
    setSession(previous => reduceV2Session(script, previous, event));
  }, [script]);

  // A new node invalidates its previous popover; no focus/traversal state survives a transition.
  useEffect(() => { setEquipment(null); setInfo(null); }, [session.nodeId, session.phase]);

  // Completion is a separate, calm screen. Focus its heading, not an old/removed decision button.
  useEffect(() => {
    if (session.phase === "completed" || session.phase === "aborted") endHeadingRef.current?.focus();
  }, [session.phase]);

  // A hidden tab is a deliberate pause. Visible again never silently resumes or catches up.
  useEffect(() => {
    const visibility = () => {
      // Prestart has no clock: do not strand an unstarted practice in a hidden-tab pause.
      if (document.hidden && session.phase !== "prestart") send({ type: "pause", reason: "background" });
    };
    document.addEventListener("visibilitychange", visibility);
    if (document.hidden) visibility();
    return () => document.removeEventListener("visibilitychange", visibility);
  }, [send, session.phase]);

  useEffect(() => {
    if (!active || view.paused) return;
    let previous = performance.now();
    const interval = window.setInterval(() => {
      if (document.hidden) { send({ type: "pause", reason: "background" }); return; }
      const now = performance.now();
      const delta = Math.round(now - previous);
      previous = now;
      if (delta > 1200) { send({ type: "pause", reason: "background" }); return; }
      if (delta > 0) send({ type: "tick", deltaMs: Math.min(delta, 1000) });
    }, 250);
    return () => window.clearInterval(interval);
  }, [active, view.paused, send]);

  function openInfo(poseId: string, trigger: HTMLButtonElement) {
    if (!active || view.phase !== "active" || info) return;
    infoTriggerRef.current = trigger;
    setEquipment(null);
    send({ type: "pause", reason: "pose_info" });
    setInfo({ poseId, tab: "knowledge" });
  }
  function closeInfo(restoreFocus = true) {
    setInfo(null);
    send({ type: "resume", reason: "pose_info" });
    if (restoreFocus) window.requestAnimationFrame(() => infoTriggerRef.current?.focus());
  }
  function closeEquipment() {
    setEquipment(null);
    window.requestAnimationFrame(() => equipmentTriggerRef.current?.focus());
  }
  function requestExit() {
    setEquipment(null);
    if (info) closeInfo(false);
    setExitDialog(true);
    send({ type: "pause", reason: "exit_confirm" });
  }
  function dismissExit() {
    setExitDialog(false);
    setSession(previous => cancelV2Exit(previous));
    window.requestAnimationFrame(() => exitTriggerRef.current?.focus());
  }
  function confirmExit() {
    send({ type: "confirm_exit" });
    // Session is deliberately discarded when the client unmounts. Never save or resume it.
    router.replace(ADMIN_RETURN);
  }
  function togglePause() {
    if (info || exitDialog || document.hidden) return;
    if (manuallyPaused || backgroundPaused) {
      setSession(previous => {
        let next = previous;
        if (next.pauseReasons.includes("manual")) next = reduceV2Session(script, next, { type: "resume", reason: "manual" });
        if (next.pauseReasons.includes("background")) next = reduceV2Session(script, next, { type: "resume", reason: "background" });
        return next;
      });
    } else send({ type: "pause", reason: "manual" });
  }

  // Keep keyboard focus inside the confirmation while it is open; Escape means Maradok.
  useEffect(() => {
    if (!exitDialog) return;
    stayButtonRef.current?.focus();
    const onDialogKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        dismissExit();
        return;
      }
      if (event.key !== "Tab") return;
      const buttons = Array.from(exitDialogRef.current?.querySelectorAll<HTMLButtonElement>("button:not([disabled])") ?? []);
      if (buttons.length === 0) return;
      const first = buttons[0];
      const last = buttons[buttons.length - 1];
      if (!exitDialogRef.current?.contains(document.activeElement)) { event.preventDefault(); first.focus(); return; }
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener("keydown", onDialogKeyDown);
    return () => document.removeEventListener("keydown", onDialogKeyDown);
  }, [exitDialog]);

  // Opening an info panel moves focus to its first tab; changing tabs retains a visible focus.
  useEffect(() => {
    if (info && infoPaused) knowledgeTabRef.current?.focus();
  }, [info?.poseId, infoPaused]);

  useEffect(() => {
    if (exitDialog || (!info && !equipment)) return;
    const onEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      if (info) closeInfo();
      else closeEquipment();
    };
    document.addEventListener("keydown", onEscape);
    return () => document.removeEventListener("keydown", onEscape);
  }, [exitDialog, info, equipment]);

  function onInfoTabKeyDown(event: ReactKeyboardEvent<HTMLButtonElement>) {
    if (!info) return;
    const next = event.key === "ArrowRight" ? (info.tab === "knowledge" ? "alignment" : "knowledge")
      : event.key === "ArrowLeft" ? (info.tab === "alignment" ? "knowledge" : "alignment")
      : event.key === "End" ? "alignment" : event.key === "Home" ? "knowledge" : null;
    if (!next) return;
    event.preventDefault();
    setInfo(previous => previous ? { ...previous, tab: next } : previous);
    (next === "knowledge" ? knowledgeTabRef : alignmentTabRef).current?.focus();
  }

  const optionCard = (option: { id: string; label: string; miniLabel: string; imagePoseId: string }, selected: boolean, onClick: () => void) => {
    const pose = poses[option.imagePoseId];
    return <button type="button" key={option.id} className={`${styles.option} ${selected ? styles.selected : ""}`} onClick={onClick}
      aria-pressed={view.phase === "prestart" ? selected : undefined}
      disabled={exitDialog || (view.phase === "decision" && view.paused)}>
      {pose?.imageUrl ? <img src={pose.imageUrl} alt="" /> : <span className={styles.noImage}>Kép nem érhető el</span>}
      <span>{mini ? option.miniLabel : option.label}</span>
      {selected && <span className={styles.srOnly}>Kiválasztva</span>}
    </button>;
  };

  return <main className={styles.page} data-player-version="v2" data-private-preview={mode === "private-preview"}>
    <header className={styles.topBar} inert={exitDialog}>
      <button type="button" ref={exitTriggerRef} className={styles.exitButton} onClick={requestExit} disabled={exitDialog || view.phase === "completed" || view.phase === "aborted"}>✕ <span>Kilépés</span></button>
      <span className={styles.rehearsal}>PRIVÁT LEJÁTSZÓPRÓBA · NEM PUBLIKÁLT</span>
    </header>

    {view.phase === "completed" || view.phase === "aborted" ? <section className={styles.endScreen} aria-labelledby="yasuragi-end-title">
      <span className={styles.enso} aria-hidden="true">◯</span>
      <span className={styles.endEyebrow}>{view.phase === "completed" ? "A GYAKORLÁS LEZÁRULT" : "PRIVÁT PRÓBA"}</span>
      <h1 ref={endHeadingRef} id="yasuragi-end-title" tabIndex={-1}>{view.phase === "completed" ? "Megérkeztél." : "A próba véget ért."}</h1>
      <p>{view.phase === "completed" ? "A gyakorlás véget ért. Maradhatsz még egy pillanatra, mielőtt visszatérsz." : "A munkamenet véget ért, és nem tároltuk el."}</p>
      <button type="button" className={styles.primaryButton} onClick={() => router.replace(ADMIN_RETURN)}>Vissza a Műhelybe</button>
    </section> : view.phase === "prestart" ? <section className={styles.prestart} inert={exitDialog}>
      <div className={styles.intro}>
        <span className={styles.eyebrow}>YASURAGI · GYAKORLÁS</span>
        <h1>{script.title}</h1>
        <p>{script.catalogue.summaryShort}</p>
      </div>
      {script.entry.type === "prestart_choice" && <section className={styles.prestartChoices}>
        <h2>{mini ? script.entry.question.mini : script.entry.question.full}</h2>
        <div className={styles.optionGrid}>{view.options.map(option => optionCard(option, view.entryOptionId === option.id,
          () => send({ type: "pick_entry", optionId: option.id })))}</div>
      </section>}
      <button type="button" className={styles.primaryButton} disabled={!view.canStart || exitDialog} onClick={() => send({ type: "start" })}>Gyakorlás indítása</button>
      <p className={styles.hint}>Az óra csak az indítás után kezdődik.</p>
    </section> : <>
      <section className={`${styles.playerScene} ${isTransition ? styles.transition : ""} ${view.phase === "decision" ? styles.decisionScene : ""} ${showCenterFinish ? styles.sceneCenterFinish : ""}`} aria-label="V2 gyakorlás lejátszása" inert={exitDialog}>
        <div className={styles.visualStage} aria-label="Gyakorlás képei">
          {view.phase === "decision" ? <div className={styles.decisionChoiceStage} aria-describedby="yasuragi-decision-question">
            <span className={styles.eyebrow}>LEHETSÉGES FOLYTATÁSOK</span>
            <div className={styles.optionGrid}>{view.options.map(option => optionCard(option, false, () => send({ type: "choose_option", optionId: option.id })))}</div>
          </div> :
            <div className={`${styles.imageStrip} ${view.visiblePoseIds.length >= 2 ? styles.multiPose : ""}`} data-pose-count={view.visiblePoseIds.length}>{view.visiblePoseIds.map((poseId, index) => {
              const pose = poses[poseId];
              const alternatives = node?.type === "hold" && index === 0 ? [node.poseId, ...(node.alternatives ?? [])]
                : node?.type === "sequence" ? [node.poseIds[index], ...(node.substitutions?.find(s => s.atIndex === index)?.poseIds ?? [])] : [];
              return <figure key={`${index}-${poseId}`} className={styles.poseFigure}>
                <div className={styles.picture}>
                  {node?.type === "sequence" && <span className={styles.poseOrder} aria-hidden="true">{index + 1}</span>}
                  {pose?.imageUrl ? <img src={pose.imageUrl} alt={pose.name} /> : <span className={styles.missing}>Kép nem érhető el: {poseId}</span>}
                  <button className={styles.poseInfo} type="button" aria-label={`${pose?.name ?? poseId}: póztudnivalók`} onClick={event => openInfo(poseId, event.currentTarget)} disabled={view.phase !== "active" || exitDialog}>i</button>
                  {index === 0 && visibleEquipment.length > 0 && !info && <button type="button" ref={equipmentTriggerRef} className={styles.equipmentButton} aria-controls="yasuragi-equipment-tip" aria-expanded={equipment !== null} aria-label="Eszköztipp" onClick={() => setEquipment(current => current ? null : visibleEquipment[0])}>E</button>}
                </div>
                <figcaption>{node?.type === "sequence" && <span className={styles.srOnly}>{index + 1}. kép: </span>}{pose?.name ?? poseId}</figcaption>
                {alternatives.length > 1 && view.phase === "active" && !info && <label className={styles.variationLabel}>
                  <span>Változat</span>
                  <select value={poseId} disabled={view.paused} onChange={e => send({ type: "select_pose", poseId: e.target.value, atIndex: index })}>
                    {alternatives.map(id => <option key={id} value={id}>{poses[id]?.name ?? id}</option>)}
                  </select>
                </label>}
              </figure>;
            })}</div>}
          {equipment && !info && view.phase === "active" && <aside id="yasuragi-equipment-tip" className={styles.equipmentPopover} role="note" aria-label="Eszközhasználati javaslat">
            <button type="button" aria-label="Eszköztipp bezárása" onClick={closeEquipment}>✕</button>
            <span className={styles.equipmentEyebrow}>ESZKÖZTIPP · NEM ÁLLÍTJA MEG AZ ÓRÁT</span>
            <strong>{equipment.catalogKey}</strong><p>{equipment.tip}</p>
            {visibleEquipment.length > 1 && <div className={styles.tipChoices}>{visibleEquipment.map(item => <button type="button" key={item.catalogKey} onClick={() => setEquipment(item)} aria-pressed={equipment.catalogKey === item.catalogKey}>{item.catalogKey}</button>)}</div>}
          </aside>}
        </div>
        {showCenterFinish && <button type="button" className={styles.centerFinishButton} onClick={() => send({ type: "finish" })} aria-label="Saját ritmusú egység kész, biztonságos átvezetés">Kész</button>}
        <section className={styles.textStage} aria-label="Gyakorlási útmutatás">
          {info && infoPaused ? <div className={styles.infoPanel}>
            <p className={styles.infoPauseNotice}>Pózinformáció · a gyakorlás ideje szünetel</p>
            <div className={styles.tabRow} role="tablist" aria-label="Pózinformáció">
              <button ref={knowledgeTabRef} id="yasuragi-info-tab-knowledge" role="tab" aria-controls="yasuragi-info-panel" aria-selected={info.tab === "knowledge"} tabIndex={info.tab === "knowledge" ? 0 : -1} onKeyDown={onInfoTabKeyDown} onClick={() => setInfo({ ...info, tab: "knowledge" })}>Tudnivalók</button>
              <button ref={alignmentTabRef} id="yasuragi-info-tab-alignment" role="tab" aria-controls="yasuragi-info-panel" aria-selected={info.tab === "alignment"} tabIndex={info.tab === "alignment" ? 0 : -1} onKeyDown={onInfoTabKeyDown} onClick={() => setInfo({ ...info, tab: "alignment" })}>Igazítás</button>
            </div>
            <button type="button" className={styles.closeInfo} onClick={() => closeInfo()} aria-label="Pózinformáció bezárása">✕</button>
            <div id="yasuragi-info-panel" role="tabpanel" aria-labelledby={`yasuragi-info-tab-${info.tab}`} tabIndex={0}>
            <h2>{poses[info.poseId]?.name ?? info.poseId}</h2>
            {info.tab === "knowledge" ? <p>{poses[info.poseId]?.setup || "Ehhez a pózhoz nincs külön tudnivaló."}</p> : <>
              {(poses[info.poseId]?.modifications ?? []).length > 0 && <ul>{poses[info.poseId].modifications.map((item, i) => <li key={i}>{item}</li>)}</ul>}
              {(poses[info.poseId]?.cautionAreas ?? []).length > 0 && <p><strong>Figyelj:</strong> {poses[info.poseId].cautionAreas.join(", ")}</p>}
              {!poses[info.poseId]?.modifications.length && !poses[info.poseId]?.cautionAreas.length && <p>Ehhez a pózhoz nincs külön igazítás.</p>}
            </>}
            </div>
          </div> : <>
            <span className={styles.eyebrow}>{guidanceLabel}</span>
            <h2>{view.name ?? script.title}</h2>
            <p id={view.phase === "decision" ? "yasuragi-decision-question" : undefined} className={`${styles.primaryText} ${view.text?.kind === "M" ? styles.activeCue : ""}`}
              key={`${view.nodeId}-${view.phase}-${view.text?.kind}-${view.text?.cueId ?? ""}`} aria-live="polite" aria-atomic="true">{view.text ? (mini ? view.text.text.mini : view.text.text.full) : ""}</p>
            {view.phase === "decision" && defaultChoice && <p className={styles.decisionDefault}>Ha nem választasz, innen folytatódik: <strong>{mini ? defaultChoice.miniLabel : defaultChoice.label}</strong>.</p>}
          </>}
        </section>
      </section>
      <footer className={styles.footer}>
        <span className={styles.time} aria-label={`Eltelt gyakorlási idő ${formatTime(view.elapsedSec)}`}>{formatTime(view.elapsedSec)}</span>
        <div className={styles.footerControls}>
          {view.canFinish && !info && !exitDialog && !showCenterFinish && <button type="button" className={styles.finishButton} onClick={() => send({ type: "finish" })} aria-label="Saját ritmusú egység kész, biztonságos átvezetés">Kész <span aria-hidden="true">→</span></button>}
          <label className={styles.miniControl}><input type="checkbox" checked={mini} onChange={e => setMini(e.target.checked)} /> Rövid útmutatás</label>
          <button type="button" disabled={Boolean(info) || exitDialog || documentHiddenSafe()} onClick={togglePause}>{view.paused ? "Folytatás" : "Szünet"}</button>
        </div>
        <span className={styles.phase}>{view.phase === "exit" ? "Átvezetés" : view.phase === "decision" ? "Választás" : "Gyakorlás"}</span>
        {layoutStudy && <div className={styles.layoutStudy} role="group" aria-label="Fejlesztői Kész elrendezés összehasonlítás">
          <span>UI-próba · Kész helye:</span>
          <button type="button" aria-pressed={finishPlacement === "footer"} onClick={() => setFinishPlacement("footer")}>Alsó sáv</button>
          <button type="button" aria-pressed={finishPlacement === "center"} onClick={() => setFinishPlacement("center")}>Középen</button>
        </div>}
      </footer>
      {backgroundPaused && !exitDialog && <p className={styles.backgroundNotice} role="status">A lap háttérbe került vagy megszakadt az időzítés. A gyakorlás szünetel; a Folytatás gombbal indulhat tovább.</p>}
    </>}

    {exitDialog && <div className={styles.backdrop} role="presentation"><section ref={exitDialogRef} role="dialog" aria-modal="true" aria-labelledby="yasuragi-exit-title" aria-describedby="yasuragi-exit-desc" className={styles.dialog}>
      <h2 id="yasuragi-exit-title">Kilépés a gyakorlásból?</h2>
      <p id="yasuragi-exit-desc">A jelenlegi gyakorlás nem lesz elmentve, és később nem folytatható.</p>
      <div className={styles.dialogActions}><button ref={stayButtonRef} type="button" onClick={dismissExit}>Maradok a gyakorlásban</button><button type="button" className={styles.danger} onClick={confirmExit}>Kilépés</button></div>
    </section></div>}
  </main>;
}

function documentHiddenSafe(): boolean { return typeof document !== "undefined" && document.hidden; }
