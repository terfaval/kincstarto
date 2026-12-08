"use client";

import { Compass, X } from "lucide-react";
import { useEffect, useId, useRef, useState, type RefObject } from "react";
import { intersectGuideRect, placeGuidePanel, type GuideRect } from "./room-guide-layout";
import styles from "./room-compass.module.css";

export type RoomGuideStep = {
  id: string;
  title: string;
  text: string;
  // In order of preference. Multiple visible instances (e.g. responsive variants) are supported.
  anchors: readonly string[];
  media?: string;
};

type Props = {
  roomName: string;
  steps: readonly RoomGuideStep[];
  scopeRef: RefObject<HTMLElement | null>;
  onOpenChange?: (open: boolean) => void;
  placement?: "fixed" | "inline";
  palette?: "shiori" | "yasuragi" | "kaori";
};

function visibleAnchor(element: HTMLElement, viewport: GuideRect): GuideRect | null {
  if (!element.getClientRects().length) return null;
  const css = getComputedStyle(element);
  if (css.visibility !== "visible" || Number(css.opacity) === 0) return null;
  let rect = intersectGuideRect(element.getBoundingClientRect(), viewport);
  // Clip panned/zoomed ring targets to their actually visible area.
  for (let parent = element.parentElement; rect && parent; parent = parent.parentElement) {
    const style = getComputedStyle(parent);
    if (style.display === "contents") continue;
    if (style.visibility !== "visible" || Number(style.opacity) === 0) return null;
    // Fixed elements are not clipped by ordinary non-containing-block ancestors.
    if (css.position === "fixed") continue;
    const clipsX = /hidden|clip|auto|scroll/.test(style.overflowX);
    const clipsY = /hidden|clip|auto|scroll/.test(style.overflowY);
    if (clipsX || clipsY) {
      const p = parent.getBoundingClientRect();
      rect = intersectGuideRect(rect, { left: clipsX ? p.left : viewport.left, right: clipsX ? p.right : viewport.right, top: clipsY ? p.top : viewport.top, bottom: clipsY ? p.bottom : viewport.bottom });
    }
  }
  if (!rect || rect.right - rect.left < 12 || rect.bottom - rect.top < 12) return null;
  return intersectGuideRect({ left: rect.left - 4, top: rect.top - 4, right: rect.right + 4, bottom: rect.bottom + 4 }, viewport);
}

export default function RoomCompass({ roomName, steps, scopeRef, onOpenChange, placement = "fixed", palette }: Props) {
  const [session, setSession] = useState<{ steps: readonly RoomGuideStep[]; index: number } | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const boundsRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const shadeRef = useRef<HTMLDivElement>(null);
  const spotlightRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const dialogId = useId();
  const current = session?.steps[session.index];

  function openGuide() {
    if (session || dialogRef.current?.open) return;
    const available = steps.filter((step) => !step.media || window.matchMedia(step.media).matches);
    if (!available.length) return;
    setSession({ steps: available, index: 0 });
    onOpenChange?.(true);
  }

  function closeGuide() {
    dialogRef.current?.close();
  }

  useEffect(() => {
    if (!current) return;
    const dialog = dialogRef.current;
    const scope = scopeRef.current;
    const panel = panelRef.current;
    const bounds = boundsRef.current;
    const shade = shadeRef.current;
    const spotlight = spotlightRef.current;
    if (!dialog || !scope || !panel || !bounds || !shade || !spotlight) return;
    if (!dialog.open) dialog.showModal();
    if (bodyRef.current) bodyRef.current.scrollTop = 0;
    panel.scrollTop = 0;
    titleRef.current?.focus({ preventScroll: true });

    let frame = 0;
    const update = () => {
      if (!dialog.open) return;
      const viewport = dialog.getBoundingClientRect();
      const safe = bounds.getBoundingClientRect();
      const size = panel.getBoundingClientRect();
      const elements = Array.from(scope.querySelectorAll<HTMLElement>("[data-guide-anchor]"));
      const targets = current.anchors.flatMap((anchor) =>
        elements
          .filter((element) => element.dataset.guideAnchor === anchor)
          .flatMap((element) => {
            const rect = visibleAnchor(element, viewport);
            return rect ? [rect] : [];
          })
      );
      const layout = placeGuidePanel(safe, size, targets);
      panel.style.left = `${layout.left - viewport.left}px`;
      panel.style.top = `${layout.top - viewport.top}px`;
      shade.hidden = !!layout.target;
      spotlight.hidden = !layout.target;
      if (layout.target) {
        const target = layout.target;
        Object.assign(spotlight.style, { left: `${target.left - viewport.left}px`, top: `${target.top - viewport.top}px`, width: `${target.right - target.left}px`, height: `${target.bottom - target.top}px` });
      }
    };
    function schedule() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(update);
    }
    update();
    const observer = new ResizeObserver(schedule);
    observer.observe(bounds);
    observer.observe(panel);
    observer.observe(scope);
    scope.querySelectorAll<HTMLElement>("[data-guide-anchor]").forEach((el) => observer.observe(el));
    const mutations = new MutationObserver(schedule);
    // The target may appear/disappear when a preview or a custom preset is rendered.
    mutations.observe(scope, { childList: true, subtree: true });
    window.addEventListener("resize", schedule);
    window.addEventListener("scroll", schedule, true);
    window.visualViewport?.addEventListener("resize", schedule);
    scope.addEventListener("transitionend", schedule);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      mutations.disconnect();
      window.removeEventListener("resize", schedule);
      window.removeEventListener("scroll", schedule, true);
      window.visualViewport?.removeEventListener("resize", schedule);
      scope.removeEventListener("transitionend", schedule);
    };
  }, [current, scopeRef]);

  return (
    <>
      <button ref={triggerRef} type="button" className={styles.trigger} data-guide-placement={placement} data-guide-palette={palette} title="Iránytű" aria-label={`Iránytű – ${roomName}`} aria-haspopup="dialog" aria-controls={dialogId} onClick={openGuide}>
        <Compass size={24} strokeWidth={1.5} aria-hidden="true" />
      </button>
      <dialog ref={dialogRef} id={dialogId} className={styles.dialog} data-guide-palette={palette} data-room-guide="true" aria-labelledby={titleId}
        onKeyDown={(event) => { if (event.key === "Escape") event.stopPropagation(); }}
        onClose={() => {
          if (dialogRef.current?.open) return;
          setSession(null);
          onOpenChange?.(false);
          triggerRef.current?.focus({ preventScroll: true });
        }}>
        {session && current && (
          <>
            <div ref={boundsRef} className={styles.bounds} aria-hidden="true" />
            <div ref={shadeRef} className={styles.shade} aria-hidden="true" />
            <div ref={spotlightRef} className={styles.spotlight} aria-hidden="true" hidden />
            <div ref={panelRef} className={styles.panel}>
              <div className={styles.header}>
                <span className={styles.eyebrow}><Compass size={18} strokeWidth={1.5} aria-hidden="true" /> Iránytű</span>
                <span className={styles.count} aria-label={`${session.index + 1}. lépés a ${session.steps.length} lépésből`}>{session.index + 1} / {session.steps.length}</span>
                <button type="button" className={styles.close} aria-label="Iránytű bezárása" onClick={closeGuide}><X size={20} strokeWidth={1.5} aria-hidden="true" /></button>
              </div>
              <div ref={bodyRef} className={styles.body} tabIndex={0} role="region" aria-label="Útmutató szövege">
                <h2 ref={titleRef} id={titleId} tabIndex={-1} className={styles.title}>{current.title}</h2>
                <p>{current.text}</p>
              </div>
              <div className={styles.footer}>
                {session.index > 0 && <button type="button" className={styles.back} onClick={() => setSession((s) => s && { ...s, index: Math.max(0, s.index - 1) })}>Vissza</button>}
                <button type="button" className={styles.next} onClick={() => {
                  if (session.index === session.steps.length - 1) closeGuide();
                  else setSession((s) => s && { ...s, index: Math.min(s.steps.length - 1, s.index + 1) });
                }}>{session.index === session.steps.length - 1 ? "Bezárás" : "Tovább"}</button>
              </div>
            </div>
          </>
        )}
      </dialog>
    </>
  );
}
