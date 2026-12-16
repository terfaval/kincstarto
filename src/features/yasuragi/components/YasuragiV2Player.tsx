"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowRight, Flower2, Info as InfoIcon, Maximize2, PictureInPicture2, Pause, Play, Sparkles, Volume2, VolumeX, X } from "lucide-react";
import type { PosePreview } from "../lib/practice-types";
import type { V2Practice, V2Node, V2EquipmentTip } from "../lib/practice-v2-types";
import {
  cancelV2Exit, createV2Session, reduceV2Session, viewV2Session,
  type V2Event, type V2Session, type V2HoldSwitch,
} from "../lib/practice-v2-runtime";
import YasuragiEquipmentImage from "./YasuragiEquipmentImage";
import type { KclEquipmentView } from "@/lib/kclYasuragiEquipment";
import { holdSwitchChoices, requestableHoldSwitch, type V2HoldSwitchGuides } from "../lib/practice-v2-hold-switch";
import { advanceBrowserClock } from "../lib/practice-v2-browser-clock";
import { mountMiniWindow, requestMiniWindow, supportsMiniWindow, type MiniWindowHost } from "../lib/practice-v2-mini-window";
import { YasuragiSpriteCues } from "../lib/yasuragi-sprite-cues";
import { V2AttentionAudio, isV2Transition } from "../lib/practice-v2-attention-audio";
import { v2PlayerHeaderLabel } from "../lib/practice-v2-player-label";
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
  switchGuides: V2HoldSwitchGuides;
  equipmentRecords?: Readonly<Record<string, KclEquipmentView>>;
  mode: "private-preview" | "public";
  returnHref?: string;
};

/** Player-shaped private browser rehearsal; no saved state, telemetry, or release reads. */
export default function YasuragiV2Player({ script, poses, switchGuides, equipmentRecords, mode, returnHref: requestedReturnHref }: Props) {
  const router = useRouter();
  const returnHref = requestedReturnHref ?? (mode === "public" ? "/yasuragi" : ADMIN_RETURN);
  const [session, setSession] = useState<V2Session>(() => createV2Session(script));
  const [info, setInfo] = useState<Info | null>(null);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [soundError, setSoundError] = useState(false);
  const attentionAudioRef = useRef<V2AttentionAudio | null>(null);
  const [loadedImages, setLoadedImages] = useState<ReadonlySet<string>>(() => new Set());
  const [loadedExitImages, setLoadedExitImages] = useState<ReadonlySet<string>>(() => new Set());
  const [failedImages, setFailedImages] = useState<ReadonlySet<string>>(() => new Set());
  const switchHeadingRef = useRef<HTMLHeadingElement>(null);
  const currentPoseToolRef = useRef<HTMLButtonElement>(null);
  const restoreSwitchFocus = useRef(false);
  const [switchImageReadyFor, setSwitchImageReadyFor] = useState<V2HoldSwitch | null>(null);
  const pendingSwitch = session.pendingHoldSwitch;
  const switchFrom = pendingSwitch ? switchGuides[pendingSwitch.fromPoseId] : null;
  const switchTo = pendingSwitch ? switchGuides[pendingSwitch.toPoseId] : null;
  const switchImageReady = pendingSwitch !== null && switchImageReadyFor === pendingSwitch && !failedImages.has(pendingSwitch.toPoseId);
  const [equipment, setEquipment] = useState<V2EquipmentTip | null>(null);
  const [shortGuidance, setShortGuidance] = useState(false);
  const [miniWindow, setMiniWindow] = useState<MiniWindowHost | null>(null);
  const [miniSupported, setMiniSupported] = useState(false);
  const [miniOpening, setMiniOpening] = useState(false);
  const [miniNotice, setMiniNotice] = useState("");
  const miniHostRef = useRef<MiniWindowHost | null>(null);
  const miniPracticePathRef = useRef<string | null>(null);
  const openingRef = useRef(false);
  const mountedRef = useRef(false);
  const miniToggleRef = useRef<HTMLButtonElement>(null);
  const returnFocusRef = useRef(false);
  const lastClockTick = useRef<number | null>(null);
  const mini = shortGuidance || miniWindow !== null;
  const [exitDialog, setExitDialog] = useState(false);
  const exitTriggerRef = useRef<HTMLButtonElement>(null);
  const stayButtonRef = useRef<HTMLButtonElement>(null);
  const exitDialogRef = useRef<HTMLElement>(null);
  const infoTriggerRef = useRef<HTMLButtonElement | null>(null);
  const equipmentTriggerRef = useRef<HTMLButtonElement>(null);
  const knowledgeTabRef = useRef<HTMLButtonElement>(null);
  const alignmentTabRef = useRef<HTMLButtonElement>(null);
  const endHeadingRef = useRef<HTMLHeadingElement>(null);
  const sceneRef = useRef<HTMLElement>(null);
  const textStageRef = useRef<HTMLElement>(null);
  const view = viewV2Session(script, session);
  const node: V2Node | null = useMemo(() => script.nodes.find(item => item.id === session.nodeId) ?? null, [script, session.nodeId]);
  const isTransition = isV2Transition(script, session);
  const stepImagesFailed = Boolean(view.exitStep && view.visiblePoseIds.some(id => !poses[id]?.imageUrl || failedImages.has(id)));
  // Each guided step confirms its own mounted artwork, even when the pose
  // was already shown by the preceding active unit. A stale load cannot
  // unlock a different step. The session remains shared across full/mini.
  const exitImageKey = view.exitStep && view.nodeId ? `${view.nodeId}/${view.exitStep.id}` : null;
  const stepImagesReady = !exitImageKey || (!stepImagesFailed && view.visiblePoseIds.every(id => loadedExitImages.has(`${exitImageKey}/${id}`)));
  const exitStepWaiting = Boolean(view.exitStep?.ready);
  const exitStepIndex = session.exitStepIndex;
  const active = view.phase === "active" || view.phase === "exit" || view.phase === "decision";
  const manuallyPaused = session.pauseReasons.includes("manual");
  const backgroundPaused = session.pauseReasons.includes("background");
  const infoPaused = session.pauseReasons.includes("pose_info");
  // Keep the footer action visible through pauses and the mandatory exit.
  // Only the runtime authorizes Finish; fixed-duration nodes cannot be skipped.
  const finishSlot = (view.phase === "active" || view.phase === "exit") && node !== null && node.type !== "choice" && node.timing.mode === "self_paced";
  const canFinishNow = (view.canFinish || (view.canAdvanceExitStep && stepImagesReady)) && !info && !exitDialog && !pendingSwitch;
  const confirmationReady = Boolean(view.exitStep && view.canAdvanceExitStep && stepImagesReady && !info && !exitDialog && !pendingSwitch);
  function finishUnitOrStep() {
    if (!canFinishNow) return;
    if (view.exitStep && view.nodeId) {
      lastClockTick.current = null;
      send({ type: "advance_exit_step", nodeId: view.nodeId, stepId: view.exitStep.id });
    } else send({ type: "finish" });
  }
  const miniInfoOpen = miniWindow !== null && info !== null && infoPaused;
  const isEnd = view.phase === "completed" || view.phase === "aborted";
  const visibleEquipment = node && node.type !== "choice" && view.phase === "active" ? (node.guidance.equipment ?? []) : [];
  const defaultChoice = node?.type === "choice" && view.phase === "decision"
    ? view.options.find(option => option.id === node.defaultOptionId) : null;
  const guidanceLabel = view.phase === "decision" ? "VÁLASZTÁS"
    : isTransition ? "ÁTVEZETÉS"
    : view.text?.kind === "M" ? "MOST FIGYELJ ERRE" : "A GYAKORLÁSOD";

  const send = useCallback((event: V2Event) => {
    setSession(previous => reduceV2Session(script, previous, event));
  }, [script]);

  // Audio belongs to the practice, not the presentation (including PiP).
  // Create/unlock only from an actual gesture; effects can only seek or stop.
  function resumeAttention(next: V2Session, announceStart = false) {
    if (!soundEnabled) return;
    startAttention(next, announceStart);
  }
  function startAttention(next: V2Session, announceStart = false) {
    attentionAudioRef.current ??= new V2AttentionAudio(script, new YasuragiSpriteCues(), setSoundError);
    attentionAudioRef.current.startFromGesture(next, announceStart, confirmationReady);
    if (miniHostRef.current) attentionAudioRef.current.setMonitorWindow(miniHostRef.current.window);
  }
  function startPractice() {
    if (!view.canStart || exitDialog) return;
    const next = reduceV2Session(script, session, { type: "start" });
    if (next === session) return;
    resumeAttention(next, true);
    send({ type: "start" });
  }
  function toggleAttention() {
    if (soundEnabled) {
      attentionAudioRef.current?.stop();
      setSoundEnabled(false);
      setSoundError(false);
      return;
    }
    setSoundEnabled(true);
    setSoundError(false);
    // A prestart toggle only sets the preference. Re-enabling during a
    // running phase is silent until the next new boundary.
    startAttention(session);
  }
  useEffect(() => { attentionAudioRef.current?.observe(session, confirmationReady); }, [session, confirmationReady]);
  useEffect(() => () => {
    attentionAudioRef.current?.dispose();
    attentionAudioRef.current = null;
  }, []);

  function noteImageLoaded(id: string) {
    setLoadedImages(previous => previous.has(id) ? previous : new Set([...previous, id]));
  }
  function noteImageFailed(id: string) {
    // Fail closed for this rehearsal; a reload can recover an unavailable asset.
    setFailedImages(previous => previous.has(id) ? previous : new Set([...previous, id]));
  }
  function requestSwitch(target: string) {
    if (node?.type !== "hold" || info || exitDialog || pendingSwitch) return;
    const transition = requestableHoldSwitch(node, session, target, switchGuides, loadedImages, failedImages);
    if (!transition) return;
    setEquipment(null);
    setSwitchImageReadyFor(null);
    send({ type: "request_hold_switch", transition });
  }
  function finishSwitch(confirmed: boolean) {
    if (!pendingSwitch || exitDialog) return;
    if (confirmed && (!switchFrom || !switchTo || !switchImageReady)) return;
    restoreSwitchFocus.current = true;
    send({ type: confirmed ? "confirm_hold_switch" : "cancel_hold_switch", transition: pendingSwitch });
  }
  useEffect(() => {
    if (pendingSwitch && !exitDialog) switchHeadingRef.current?.focus({ preventScroll: true });
    else if (!pendingSwitch && restoreSwitchFocus.current) {
      restoreSwitchFocus.current = false;
      currentPoseToolRef.current?.focus({ preventScroll: true });
    }
  }, [pendingSwitch, exitDialog, miniWindow]);

  // The portal is only a view of this same reducer. Its window never owns session state.
  useEffect(() => {
    mountedRef.current = true;
    setMiniSupported(supportsMiniWindow(window));
    return () => {
      mountedRef.current = false;
      miniHostRef.current?.dispose();
      miniHostRef.current = null;
    };
  }, []);

  function closeMiniWindow() {
    const host = miniHostRef.current;
    if (!host) return;
    attentionAudioRef.current?.setMonitorWindow(window);
    miniHostRef.current = null;
    returnFocusRef.current = true;
    host.dispose();
    setMiniWindow(null);
  }

  function returnFromMini() {
    const host = miniHostRef.current;
    if (!host) return;
    // Focus must be requested inside the user's click. A hidden opener keeps
    // the live mini session instead of closing it and losing audio.
    try { window.focus(); } catch { /* The mini window remains the fallback. */ }
    host.window.setTimeout(() => {
      if (miniHostRef.current !== host || !mountedRef.current) return;
      if (miniPracticePathRef.current && `${window.location.pathname}${window.location.search}` !== miniPracticePathRef.current) {
        setMiniNotice("Az eredeti lap már nem a gyakorlást mutatja. A miniablak nyitva marad; térj vissza kézzel a gyakorlás oldalára.");
        return;
      }
      if (document.hidden) {
        setMiniNotice("Az eredeti lap nem került előtérbe. Nyisd meg kézzel a gyakorlás lapját; a miniablak addig folytatódik.");
        return;
      }
      closeMiniWindow();
    }, 120);
  }

  async function openMiniWindow() {
    if (openingRef.current || miniHostRef.current || info || exitDialog || pendingSwitch || !active) return;
    miniPracticePathRef.current = `${window.location.pathname}${window.location.search}`;
    openingRef.current = true;
    setMiniOpening(true);
    setMiniNotice("");
    let popup: Window | null = null;
    try {
      // requestWindow must be called synchronously within this user gesture.
      popup = await requestMiniWindow(window);
      if (!mountedRef.current) { popup.close(); return; }
      if (popup.closed) return;
      const host = mountMiniWindow(window, popup, () => {
        if (miniHostRef.current?.window !== popup) return;
        try { window.focus(); } catch { /* Native PiP close may not grant focus. */ }
        attentionAudioRef.current?.setMonitorWindow(window);
        miniHostRef.current = null;
        returnFocusRef.current = true;
        if (mountedRef.current) setMiniWindow(null);
      });
      miniHostRef.current = host;
      attentionAudioRef.current?.setMonitorWindow(host.window);
      setMiniWindow(host);
    } catch {
      if (popup && !popup.closed) popup.close();
      if (mountedRef.current) setMiniNotice("A lebegő ablak nem nyitható meg. A gyakorlás a teljes nézetben folytatódik.");
    } finally {
      openingRef.current = false;
      if (mountedRef.current) setMiniOpening(false);
    }
  }

  useEffect(() => {
    if (!miniWindow && returnFocusRef.current) {
      returnFocusRef.current = false;
      if (!exitDialog && !info) miniToggleRef.current?.focus({ preventScroll: true });
    }
  }, [miniWindow, exitDialog, info]);

  // A new node invalidates its previous popover; no focus/traversal state survives a transition.
  useEffect(() => { setEquipment(null); setInfo(null); }, [session.nodeId, session.phase]);

  // An overflowing reader must start each new instruction at its beginning.
  // The clock ticks do not reset scrolling; nor do they remount images or controls.
  useEffect(() => {
    if (info) return;
    if (sceneRef.current) sceneRef.current.scrollTop = 0;
    if (textStageRef.current) textStageRef.current.scrollTop = 0;
  }, [view.nodeId, view.phase, view.text?.kind, view.text?.cueId, view.text?.followupId, view.exitStep?.id, mini, miniWindow, info]);

  // Completion is a separate, calm screen. Focus its heading, not an old/removed decision button.
  useEffect(() => {
    if (session.phase === "completed" || session.phase === "aborted") endHeadingRef.current?.focus({ preventScroll: true });
  }, [session.phase, miniWindow]);

  // Ordinary tab switches do not pause a running session. A genuinely suspended
  // browser must not replay missed instructions or skip an authored safe exit.
  useEffect(() => {
    if (!active || view.paused || exitStepWaiting || !stepImagesReady) { lastClockTick.current = null; return; }
    // One monotonic origin also across window transfers; do not forgive a stalled callback.
    lastClockTick.current ??= performance.now();
    const clockWindow = miniWindow?.window ?? window;
    const interval = clockWindow.setInterval(() => {
      const now = performance.now();
      const delta = Math.round(now - (lastClockTick.current ?? now));
      lastClockTick.current = now;
      setSession(state => state.exitStepIndex !== exitStepIndex || (exitStepIndex !== null && state.nodeId !== view.nodeId)
        ? state : advanceBrowserClock(script, state, delta));
    }, 250);
    return () => { if (!clockWindow.closed) clockWindow.clearInterval(interval); };
  }, [active, view.paused, exitStepWaiting, stepImagesReady, exitStepIndex, view.nodeId, script, miniWindow]);

  useEffect(() => {
    if (!miniWindow || isEnd) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [miniWindow, isEnd]);

  function openInfo(poseId: string, trigger: HTMLButtonElement) {
    if (!active || view.phase !== "active" || info || pendingSwitch) return;
    infoTriggerRef.current = trigger;
    setEquipment(null);
    attentionAudioRef.current?.stop();
    send({ type: "pause", reason: "pose_info" });
    setInfo({ poseId, tab: "knowledge" });
  }
  function closeInfo(restoreFocus = true) {
    setInfo(null);
    // requestExit closes the panel without resuming the sound or clock.
    if (restoreFocus) resumeAttention(reduceV2Session(script, session, { type: "resume", reason: "pose_info" }));
    send({ type: "resume", reason: "pose_info" });
    if (restoreFocus) (miniWindow?.window ?? window).requestAnimationFrame(() => infoTriggerRef.current?.focus());
  }
  function closeEquipment() {
    setEquipment(null);
    (miniWindow?.window ?? window).requestAnimationFrame(() => equipmentTriggerRef.current?.focus());
  }
  function requestExit() {
    attentionAudioRef.current?.stop();
    setEquipment(null);
    if (info) closeInfo(false);
    setExitDialog(true);
    send({ type: "pause", reason: "exit_confirm" });
  }
  function dismissExit() {
    resumeAttention(cancelV2Exit(session));
    setExitDialog(false);
    setSession(previous => cancelV2Exit(previous));
    (miniWindow?.window ?? window).requestAnimationFrame(() => { if (pendingSwitch) switchHeadingRef.current?.focus(); else exitTriggerRef.current?.focus(); });
  }
  function confirmExit() {
    attentionAudioRef.current?.stop();
    send({ type: "confirm_exit" });
    // Session is deliberately discarded when the client unmounts. Never save or resume it.
    closeMiniWindow();
    router.replace(returnHref);
  }
  function togglePause() {
    if (info || exitDialog || pendingSwitch) return;
    if (manuallyPaused || backgroundPaused) {
      const resumeClock = (previous: V2Session) => {
        let next = previous;
        if (next.pauseReasons.includes("manual")) next = reduceV2Session(script, next, { type: "resume", reason: "manual" });
        if (next.pauseReasons.includes("background")) next = reduceV2Session(script, next, { type: "resume", reason: "background" });
        return next;
      };
      resumeAttention(resumeClock(session));
      setSession(resumeClock);
    } else {
      attentionAudioRef.current?.stop();
      send({ type: "pause", reason: "manual" });
    }
  }

  // Keep keyboard focus inside the confirmation while it is open; Escape means Maradok.
  useEffect(() => {
    if (!exitDialog) return;
    stayButtonRef.current?.focus();
    const ownerDocument = exitDialogRef.current?.ownerDocument ?? document;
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
      if (!exitDialogRef.current?.contains(ownerDocument.activeElement)) { event.preventDefault(); first.focus(); return; }
      if (event.shiftKey && ownerDocument.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && ownerDocument.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    ownerDocument.addEventListener("keydown", onDialogKeyDown);
    return () => ownerDocument.removeEventListener("keydown", onDialogKeyDown);
  }, [exitDialog, miniWindow]);

  // Opening an info panel moves focus to its first tab; changing tabs retains a visible focus.
  useEffect(() => {
    if (info && infoPaused) knowledgeTabRef.current?.focus();
  }, [info?.poseId, infoPaused, miniWindow]);

  useEffect(() => {
    if (exitDialog || (!info && !equipment)) return;
    const onEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      if (info) closeInfo();
      else closeEquipment();
    };
    const ownerDocument = miniWindow?.mount.ownerDocument ?? document;
    ownerDocument.addEventListener("keydown", onEscape);
    return () => ownerDocument.removeEventListener("keydown", onEscape);
  }, [exitDialog, info, equipment, miniWindow]);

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
      {selected && <span className={styles.optionSelected}>✓ Kiválasztva</span>}
    </button>;
  };

  const player = <main className={`${styles.page} ${miniWindow ? styles.compactPlayer : ""}`} data-player-version="v2" data-private-preview={mode === "private-preview"} data-player-phase={view.phase} data-background-paused={backgroundPaused}>
    <header className={styles.topBar} inert={exitDialog}>
      {!isEnd && <button type="button" ref={exitTriggerRef} className={styles.exitButton} onClick={requestExit} disabled={exitDialog}>{!miniWindow && <X size={18} aria-hidden="true"/>} <span>{miniWindow ? "Megszakítás" : "Kilépés"}</span></button>}
      {miniWindow && <button type="button" className={styles.miniToggle} onClick={returnFromMini} disabled={exitDialog}><Maximize2 size={16} aria-hidden="true"/> Teljes nézet</button>}
      <span className={styles.rehearsal}>{v2PlayerHeaderLabel(mode, Boolean(miniWindow))}</span>
      <button type="button" className={styles.soundToggle} aria-label="Hangjelzések" aria-pressed={soundEnabled} title={soundEnabled ? "Hangjelzések kikapcsolása" : "Hangjelzések bekapcsolása"} disabled={exitDialog || (isEnd && !soundEnabled)} onClick={toggleAttention}>
        {soundEnabled && !soundError ? <Volume2 size={20} aria-hidden="true"/> : <VolumeX size={20} aria-hidden="true"/>}
        <span className={styles.soundLabel}>{soundError ? "Hanghiba" : soundEnabled ? "Hang" : "Néma"}</span>
      </button>
      {soundError && <p className={styles.soundNotice} role="status">{isEnd ? "A lezáró hangjelzés nem érhető el." : "A hangjelzés nem érhető el. Figyeld a képernyőt. Újrapróbáláshoz kapcsold ki, majd be a hangot."}</p>}
      {miniNotice && <p className={styles.miniNotice} role="status">{miniNotice}</p>}
    </header>

    {isEnd ? <section className={styles.endScreen} aria-labelledby="yasuragi-end-title">
      <span className={styles.enso} aria-hidden="true" />
      <span className={styles.endEyebrow}>{view.phase === "completed" ? "A GYAKORLÁS LEZÁRULT" : "PRIVÁT PRÓBA"}</span>
      <h1 ref={endHeadingRef} id="yasuragi-end-title" tabIndex={-1}>{view.phase === "completed" ? "Megérkeztél." : mode === "public" ? "A gyakorlás véget ért." : "A próba véget ért."}</h1>
      <p>{view.phase === "completed" ? "A gyakorlás véget ért. Maradhatsz még egy pillanatra, mielőtt visszatérsz." : "A munkamenet véget ért, és nem tároltuk el."}</p>
      <button type="button" className={styles.primaryButton} onClick={() => { attentionAudioRef.current?.stop(); closeMiniWindow(); router.replace(returnHref); }}>{mode === "public" ? "Vissza a gyakorlásokhoz" : "Vissza a Műhelybe"} <ArrowRight size={18} aria-hidden="true"/></button>
      {view.phase === "completed" && !miniWindow && <section className={styles.afterPractice} aria-labelledby="yasuragi-after-title">
        <h2 id="yasuragi-after-title">Ha maradnál még egy kicsit…</h2>
        <div className={styles.afterLinks}>
          <Link href="/kaori" prefetch={false} onNavigate={closeMiniWindow} className={styles.afterLink}><Flower2 size={26} aria-hidden="true"/><span><strong>Egy csésze Kaori</strong><small>Válassz egy teát a napodhoz.</small></span><ArrowRight size={16} aria-hidden="true"/></Link>
          <Link href="/tamayura" prefetch={false} onNavigate={closeMiniWindow} className={styles.afterLink}><Sparkles size={26} aria-hidden="true"/><span><strong>Csendesedés Tamayurával</strong><small>Folytasd egy rövid meditációval.</small></span><ArrowRight size={16} aria-hidden="true"/></Link>
        </div>
      </section>}
    </section> : view.phase === "prestart" ? <section className={`${styles.prestart} ${script.entry.type === "prestart_choice" && view.options.length === 2 ? styles.flankedArrival : ""}`} inert={exitDialog}>
      <div className={styles.intro}>
        <span className={styles.arrivalEmblem} aria-hidden="true" />
        <span className={styles.eyebrow}>YASURAGI · MEGÉRKEZÉS</span>
        <h1>{script.title}</h1>
        <p>{script.catalogue.summaryShort}</p>
        {script.entry.type === "prestart_choice" && <h2 id="yasuragi-arrival-question" className={styles.arrivalQuestion}>{mini ? script.entry.question.mini : script.entry.question.full}</h2>}
      </div>
      {script.entry.type === "prestart_choice" && <section className={styles.prestartChoices} aria-labelledby="yasuragi-arrival-question">
        <div className={styles.optionGrid} data-option-count={view.options.length}>{view.options.map(option => optionCard(option, view.entryOptionId === option.id,
          () => send({ type: "pick_entry", optionId: option.id })))}</div>
      </section>}
      <div className={styles.arrivalActions}><button type="button" className={styles.primaryButton} disabled={!view.canStart || exitDialog} onClick={startPractice}>Gyakorlás indítása <ArrowRight size={18} aria-hidden="true"/></button>
      <p className={styles.hint}>Az óra csak az indítás után kezdődik.</p></div>
    </section> : <>
      {pendingSwitch ? <section className={styles.switchScene} aria-labelledby="yasuragi-switch-title" inert={exitDialog}>
        <div className={styles.switchInner}>
          <span className={styles.eyebrow}>ÁTVEZETÉS</span>
          <h2 id="yasuragi-switch-title" ref={switchHeadingRef} tabIndex={-1}>{switchFrom?.name ?? pendingSwitch.fromPoseId} → {switchTo?.name ?? pendingSwitch.toPoseId}</h2>
          {switchFrom && switchTo && !failedImages.has(pendingSwitch.toPoseId) ? <>
            <img className={styles.switchArtwork} src={switchTo.imageUrl} alt={switchTo.name} onLoad={() => { noteImageLoaded(pendingSwitch.toPoseId); setSwitchImageReadyFor(pendingSwitch); }} onError={() => noteImageFailed(pendingSwitch.toPoseId)}/>
            {!switchImageReady ? <p role="status">A célpóz képe betöltés alatt. Maradj kényelmes helyzetben; még ne válts.</p> : <>
            <p>A gyakorlás ideje nem telik. Csak akkor válts, ha a közös vezetés mindkét pózhoz illik, és az új helyzet kényelmesen felvehető. Nem kell sietned.</p>
            <ol className={styles.switchSteps}>
              <li><strong>Hagyd el a jelenlegi tartást</strong><p>{switchFrom.exit}</p></li>
              <li><strong>Készülj fel az új tartásra</strong><p>{switchTo.setup}</p></li>
              <li><strong>Vedd fel az új tartást</strong><p>{switchTo.entry}</p></li>
            </ol>
            <p className={styles.switchCaution}>{switchTo.painNotes}</p>
            {(!switchFrom.validated || !switchTo.validated) && <p className={styles.switchCaution}>Szerkesztői ászanaadatok; a szakértői validáció még hiányzik.</p>}
            </>}
          </> : <p role="status">A célpóz képe vagy útmutatója nem elérhető. Ne válts erre a változatra.</p>}
          <div className={styles.switchActions}>
            <button type="button" className={styles.switchConfirm} disabled={!switchFrom || !switchTo || !switchImageReady} onClick={() => finishSwitch(true)}>Felvettem az új pózt · Folytatás</button>
            <button type="button" onClick={() => finishSwitch(false)}>Maradok az eredeti pózban</button>
          </div>
          <p>Csak akkor folytasd az eredeti pózzal, ha kényelmesen visszatértél abba. Ha egyik tartás sem megfelelő, helyezkedj el kényelmes, tehermentes helyzetben, és fejezd be a gyakorlást a Kilépés gombbal.</p>
        </div>
      </section> : <section ref={sceneRef} tabIndex={0} className={`${styles.playerScene} ${isTransition ? styles.transition : ""} ${view.exitStep ? styles.guidedExitScene : ""} ${view.phase === "decision" ? styles.decisionScene : ""} ${miniInfoOpen ? styles.compactInfoScene : ""}`} aria-label="V2 gyakorlás lejátszása" inert={exitDialog}>
        <div className={styles.visualStage} aria-label="Gyakorlás képei">
          {view.phase === "decision" ? <div className={styles.decisionChoiceStage} aria-describedby="yasuragi-decision-question">
            <span className={styles.eyebrow}>LEHETSÉGES FOLYTATÁSOK</span>
            <div className={styles.optionGrid} data-option-count={view.options.length}>{view.options.map(option => optionCard(option, false, () => send({ type: "choose_option", optionId: option.id })))}</div>
          </div> :
            <div className={`${styles.imageStrip} ${view.visiblePoseIds.length >= 2 ? styles.multiPose : ""}`} data-pose-count={view.visiblePoseIds.length}>{view.visiblePoseIds.map((poseId, index) => {
              const pose = poses[poseId];
              const alternatives = view.phase !== "active" ? [] : node?.type === "hold" && index === 0 ? [node.poseId, ...(node.alternatives ?? [])]
                : node?.type === "sequence" ? [node.poseIds[index], ...(node.substitutions?.find(s => s.atIndex === index)?.poseIds ?? [])] : [];
              return <figure key={exitImageKey ? `${exitImageKey}-${index}-${poseId}` : `${index}-${poseId}`} className={styles.poseFigure}>
                <div className={styles.picture}>
                  {!view.exitStep && <div className={styles.poseTools}>
                  {node?.type === "sequence" && <span className={styles.poseOrder} aria-hidden="true">{index + 1}</span>}
                  <button className={styles.poseInfo} type="button" ref={el => { if (index === 0) currentPoseToolRef.current = el; if (el && info?.poseId === poseId) infoTriggerRef.current = el; }} aria-label={`${pose?.name ?? poseId}: póztudnivalók`} onClick={event => openInfo(poseId, event.currentTarget)} disabled={view.phase !== "active" || exitDialog}><InfoIcon size={20} aria-hidden="true"/></button></div>}
                  {pose?.imageUrl && !failedImages.has(poseId) ? <img src={pose.imageUrl} alt={pose.name} onLoad={() => {
                    noteImageLoaded(poseId);
                    if (exitImageKey) {
                      const key = `${exitImageKey}/${poseId}`;
                      setLoadedExitImages(previous => previous.has(key) ? previous : new Set([...previous, key]));
                    }
                  }} onError={() => noteImageFailed(poseId)}/> : <span className={styles.missing}>Kép nem érhető el: {poseId}</span>}
                  {index === 0 && visibleEquipment.length > 0 && !info && <button type="button" ref={equipmentTriggerRef} className={styles.equipmentButton} aria-controls="yasuragi-equipment-tip" aria-expanded={equipment !== null} aria-label="Eszköztipp" onClick={() => setEquipment(current => current ? null : visibleEquipment[0])}><YasuragiEquipmentImage label={visibleEquipment[0].catalogKey} src={equipmentRecords?.[visibleEquipment[0].catalogKey]?.imageUrl}/></button>}
                </div>
                <figcaption className={view.exitStep ? styles.exitPoseCaption : styles.srOnly}>{view.exitStep ? (view.visiblePoseIds.length > 1 ? `${index + 1}. ` : "") : node?.type === "sequence" && <span className={styles.srOnly}>{index + 1}. kép: </span>}{pose?.name ?? poseId}</figcaption>
                {node?.type === "hold" && alternatives.length > 1 && view.phase === "active" && !info && <div className={styles.holdVariants}>
                  <span className={styles.variantTitle}>Választható változatok · {pose?.name ?? poseId}</span>
                  <div className={styles.variantRail} role="group" aria-label="A tartás engedélyezett változatai">{holdSwitchChoices(node, poseId, switchGuides, failedImages).map(item => {
                    const photo = poses[item.poseId];
                    const ready = item.available && loadedImages.has(item.poseId) && loadedImages.has(poseId);
                    return <button key={item.poseId} type="button" className={styles.variantCard} aria-pressed={item.selected} disabled={item.selected || view.paused || !ready || exitDialog} onClick={() => requestSwitch(item.poseId)}>
                      {photo?.imageUrl && !failedImages.has(item.poseId) && item.available && <img src={photo.imageUrl} alt="" onLoad={() => noteImageLoaded(item.poseId)} onError={() => noteImageFailed(item.poseId)}/>}
                      <span>{photo?.name ?? item.poseId}</span><small>{item.selected ? "Jelenlegi" : !item.available ? "Nem elérhető" : !ready ? "Kép betöltése…" : "Választás"}</small>
                    </button>;
                  })}</div>
                </div>}
                {node?.type === "sequence" && alternatives.length > 1 && view.phase === "active" && !info && <label className={styles.variationLabel}>
                  <span>Változat</span>
                  <select value={poseId} disabled={view.paused} onChange={e => send({ type: "select_pose", poseId: e.target.value, atIndex: index })}>
                    {alternatives.map(id => <option key={id} value={id} disabled={id !== poseId && (!poses[id]?.imageUrl || failedImages.has(id))}>{poses[id]?.name ?? id}</option>)}
                  </select>
                </label>}
              </figure>;
            })}</div>}
          {miniWindow && view.exitStep && canFinishNow && <div className={styles.exitOverlay}>
            <button type="button" className={styles.finishButton} onClick={finishUnitOrStep}>Tovább <span aria-hidden="true">→</span></button>
          </div>}
          {equipment && !info && view.phase === "active" && <aside id="yasuragi-equipment-tip" className={styles.equipmentPopover} role="note" aria-label="Eszközhasználati javaslat">
            <button type="button" aria-label="Eszköztipp bezárása" onClick={closeEquipment}>✕</button>
            <span className={styles.equipmentEyebrow}>ESZKÖZTIPP · NEM ÁLLÍTJA MEG AZ ÓRÁT</span>
            <div className={styles.tipBody}>
              <div className={styles.tipArtwork}><YasuragiEquipmentImage label={equipment.catalogKey} src={equipmentRecords?.[equipment.catalogKey]?.imageUrl}/></div>
              <div className={styles.tipCopy}><strong>{equipmentRecords?.[equipment.catalogKey]?.label ?? equipment.catalogKey}</strong><p>{equipment.tip}</p></div>
            </div>
            {visibleEquipment.length > 1 && <div className={styles.tipChoices}>{visibleEquipment.map(item => <button type="button" key={item.catalogKey} onClick={() => setEquipment(item)} aria-pressed={equipment.catalogKey === item.catalogKey}>{item.catalogKey}</button>)}</div>}
          </aside>}
        </div>
        <section ref={textStageRef} tabIndex={0} className={styles.textStage} aria-label="Gyakorlási útmutatás">
          {info && infoPaused ? <div className={styles.infoPanel}>
            <p className={styles.infoPauseNotice}>Pózinformáció · a gyakorlás ideje szünetel</p>
            <div className={styles.tabRow} role="tablist" aria-label="Pózinformáció">
              <button ref={knowledgeTabRef} id="yasuragi-info-tab-knowledge" role="tab" aria-controls="yasuragi-info-panel" aria-selected={info.tab === "knowledge"} tabIndex={info.tab === "knowledge" ? 0 : -1} onKeyDown={onInfoTabKeyDown} onClick={() => setInfo({ ...info, tab: "knowledge" })}>Tudnivalók</button>
              <button ref={alignmentTabRef} id="yasuragi-info-tab-alignment" role="tab" aria-controls="yasuragi-info-panel" aria-selected={info.tab === "alignment"} tabIndex={info.tab === "alignment" ? 0 : -1} onKeyDown={onInfoTabKeyDown} onClick={() => setInfo({ ...info, tab: "alignment" })}>Igazítás</button>
            </div>
            <button type="button" className={styles.closeInfo} onClick={() => closeInfo()} aria-label="Pózinformáció bezárása">{miniWindow ? "Vissza" : "✕"}</button>
            <div key={miniWindow ? info.tab : undefined} id="yasuragi-info-panel" role="tabpanel" aria-labelledby={`yasuragi-info-tab-${info.tab}`} tabIndex={0}>
            <h2>{poses[info.poseId]?.name ?? info.poseId}</h2>
            {info.tab === "knowledge" ? <p>{poses[info.poseId]?.setup || "Ehhez a pózhoz nincs külön tudnivaló."}</p> : <>
              {(poses[info.poseId]?.modifications ?? []).length > 0 && <ul>{poses[info.poseId].modifications.map((item, i) => <li key={i}>{item}</li>)}</ul>}
              {(poses[info.poseId]?.cautionAreas ?? []).length > 0 && <p><strong>Figyelj:</strong> {poses[info.poseId].cautionAreas.join(", ")}</p>}
              {!poses[info.poseId]?.modifications.length && !poses[info.poseId]?.cautionAreas.length && <p>Ehhez a pózhoz nincs külön igazítás.</p>}
            </>}
            </div>
          </div> : <>
            <span className={styles.eyebrow}>{guidanceLabel}{view.exitStep ? ` · ${view.exitStep.index + 1}/${view.exitStep.count}` : ""}</span>
            <h2>{view.name ?? script.title}</h2>
            <p id={view.phase === "decision" ? "yasuragi-decision-question" : undefined} className={`${styles.primaryText} ${view.text?.kind === "M" ? styles.activeCue : ""}`}
              key={`${view.nodeId}-${view.phase}-${view.text?.kind}-${view.text?.cueId ?? view.text?.followupId ?? view.exitStep?.id ?? ""}`} aria-live="polite" aria-atomic="true">{view.text ? (mini ? view.text.text.mini : view.text.text.full) : ""}</p>
            {view.exitStep && (!miniWindow || stepImagesFailed || !stepImagesReady) && <p className={styles.exitStepStatus} role="status">{stepImagesFailed ? "Az átvezetés képe nem érhető el. Ne siess tovább; kényelmes helyzetből a Kilépés gombbal befejezheted a gyakorlást." : !stepImagesReady ? "A kép betöltéséig az óra áll." : exitStepWaiting ? "Az óra áll. Ha elkészültél, nyomd meg a Tovább gombot." : "Olvasd el és végezd saját ritmusban. A Tovább hamarosan elérhető."}</p>}
            {view.exitStep && !miniWindow && <button type="button" className={styles.exitContinue} disabled={!canFinishNow} onClick={finishUnitOrStep} aria-label={canFinishNow ? "Tovább" : "Érkezz meg a pózba; a továbblépés még nem érhető el"}>{canFinishNow ? "Tovább" : "Érkezz meg a pózba"}</button>}
            {view.phase === "decision" && defaultChoice && <p className={styles.decisionDefault}>Ha nem választasz, innen folytatódik: <strong>{mini ? defaultChoice.miniLabel : defaultChoice.label}</strong>.</p>}
          </>}
        </section>
      </section>}
      <footer className={styles.footer} inert={exitDialog}>
        <span className={styles.time} aria-label={`Eltelt gyakorlási idő ${formatTime(view.elapsedSec)}`}>{formatTime(view.elapsedSec)}</span>
        <div className={styles.footerControls}>
          {!miniWindow && <label className={styles.miniControl}><input type="checkbox" checked={shortGuidance} disabled={Boolean(pendingSwitch)} onChange={e => setShortGuidance(e.target.checked)} /> Rövid útmutatás</label>}
          <button type="button" disabled={Boolean(info) || exitDialog || Boolean(pendingSwitch)} onClick={togglePause}>{view.paused ? <Play size={16} aria-hidden="true"/> : <Pause size={16} aria-hidden="true"/>}{pendingSwitch ? "Váltás" : view.paused ? "Folytatás" : "Szünet"}</button>
        </div>
        <div className={styles.footerRight}>
          <span className={styles.phase}>{isTransition ? "Átvezetés" : view.phase === "decision" ? "Választás" : "Gyakorlás"}</span>
          {!miniWindow && active && miniSupported && !pendingSwitch && <button type="button" ref={miniToggleRef} className={`${styles.miniToggle} ${styles.miniOpen}`} disabled={miniOpening || Boolean(info) || exitDialog} onClick={openMiniWindow} aria-label={miniOpening ? "Minilejátszó megnyitása folyamatban" : "Minilejátszó megnyitása"} title="Minilejátszó"><PictureInPicture2 size={18} aria-hidden="true"/><span className={styles.miniOpenLabel}>{miniOpening ? "Megnyitás…" : "Minilejátszó"}</span></button>}
          {finishSlot && !view.exitStep && <button type="button" className={styles.finishButton} disabled={!canFinishNow} onClick={finishUnitOrStep} aria-label="Tovább a saját ritmusú egységből, átvezetés">Tovább <span aria-hidden="true">→</span></button>}
        </div>

      {backgroundPaused && !exitDialog && <p className={styles.backgroundNotice} role="status">A böngésző felfüggesztette az időzítést. A gyakorlás szünetel; a Folytatás gombbal indulhat tovább.</p>}
      </footer>
    </>}

    {exitDialog && <div className={styles.backdrop} role="presentation"><section ref={exitDialogRef} role="dialog" aria-modal="true" aria-labelledby="yasuragi-exit-title" aria-describedby="yasuragi-exit-desc" className={styles.dialog}>
      <h2 id="yasuragi-exit-title">Kilépés a gyakorlásból?</h2>
      <p id="yasuragi-exit-desc">A jelenlegi gyakorlás nem lesz elmentve, és később nem folytatható.</p>
      <div className={styles.dialogActions}><button ref={stayButtonRef} type="button" onClick={dismissExit}>Maradok a gyakorlásban</button><button type="button" className={styles.danger} onClick={confirmExit}>Kilépés</button></div>
    </section></div>}
  </main>;

  if (!miniWindow) return player;
  // There is no second mounted player in the opener. Native X and the return
  // button restore the same in-memory state, including choices and pause reasons.
  return <>
    <main className={`${styles.page} ${styles.miniStandby}`}>
      <section className={styles.endScreen}>
        <span className={styles.arrivalEmblem} aria-hidden="true" />
        <span className={styles.eyebrow}>YASURAGI · MINILEJÁTSZÓ</span>
        <h1>A gyakorlás a lebegő ablakban van.</h1>
        <p>{script.title}</p>
        <p>{isEnd ? "A gyakorlás lezárult." : view.paused ? "Szünetel" : "A gyakorlás folyamatban van"} · {formatTime(view.elapsedSec)}</p>
        <button type="button" className={styles.primaryButton} onClick={returnFromMini}>Vissza a teljes nézethez <Maximize2 size={16} aria-hidden="true"/></button>
      </section>
    </main>
    {createPortal(player, miniWindow.mount)}
  </>;
}
