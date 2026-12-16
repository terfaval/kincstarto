"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import type { PlaybackPlan, PlaybackAudioCatalogue } from "../lib/playback-plan-core";
import type { PlayerView } from "../lib/player-machine";
import { createBrowserPlayback } from "../lib/create-browser-playback";
import { createPlayerViewStore, formatRemaining } from "../lib/player-view-store";
import styles from "./tamayura-player.module.css";

function Clock({ clock }: { clock: NonNullable<PlayerView["clock"]> }) {
  if (clock.mode === "exact") return <div className={styles.clock} aria-label="A szakaszból hátralévő idő">{formatRemaining(clock.remainingMs)}</div>;
  const fraction = Math.max(0, Math.min(1, clock.remainingMs / clock.durationMs));
  return <svg className={styles.arc} viewBox="0 0 52 52" role="img" aria-label="A szakasz hátralévő idejének finom jelzése">
    <circle cx="26" cy="26" r="22" fill="none" stroke="currentColor" opacity=".15" />
    <circle cx="26" cy="26" r="22" pathLength="100" fill="none" stroke="currentColor" strokeWidth="1.7" strokeDasharray={`${fraction * 100} 100`} transform="rotate(-90 26 26)" />
  </svg>;
}
function ReturnLink({ href, label, onReturn }: { href: string; label?: string; onReturn?: () => void }) {
  return onReturn
    ? <button type="button" className={styles.secondary} onClick={onReturn}>{label ?? "Vissza Tamayurába"}</button>
    : <Link prefetch={false} href={href} className={styles.secondary}>{label ?? "Vissza a próbákhoz"}</Link>;
}
function QuietBead() { return <span className={styles.bead} aria-hidden="true" />; }
function timedLabel(plan: PlaybackPlan) {
  const { minNominalTimedSeconds: min, maxNominalTimedSeconds: max, hasSelfPaced } = plan.durationSummary;
  const format = (seconds: number) => {
    const minutes = Math.floor(seconds / 60), remainder = seconds % 60;
    return [minutes ? `${minutes} perc` : "", remainder ? `${remainder} mp` : ""].filter(Boolean).join(" ") || "0 mp";
  };
  const time = min === max ? format(max) : `${format(min)} – ${format(max)}`;
  return max === 0 && hasSelfPaced ? "Saját tempó" : `${time} időzített gyakorlás${hasSelfPaced ? " · saját tempójú szakaszokkal" : ""}`;
}

/** Reusable, plan-only player. Parent must key by session when replacing a plan.
 * No catalogue access, storage, timers, or method-specific transitions in React. */
export default function TamayuraPlayer({ plan, catalogue, returnHref, onReturn }: { plan: PlaybackPlan; catalogue: PlaybackAudioCatalogue; returnHref: string; onReturn?: () => void }) {
  const [store] = useState(() => createPlayerViewStore(() => createBrowserPlayback(plan, catalogue)));
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getServerSnapshot);
  const shellRef = useRef<HTMLElement>(null);
  useEffect(() => { shellRef.current?.focus(); }, []);
  if (snapshot.status !== "ready") return <main ref={shellRef} tabIndex={-1} className={styles.shell} data-phase="loading"><div className={styles.practice}><div className={styles.reading}><div className={styles.center}><QuietBead /><h1>{plan.title}</h1><p role="status">{snapshot.status === "error" ? snapshot.message : "A lejátszó előkészítése…"}</p><ReturnLink href={returnHref} onReturn={onReturn} /></div></div></div></main>;
  const v = snapshot.view;
  const done = v.phase === "finished" || v.phase === "exited";
  const idle = v.phase === "idle";
  const controls = !done && !idle;
  const command = store.command;
  return <main ref={shellRef} tabIndex={-1} className={styles.shell} data-phase={v.phase} data-paused={v.paused}>
    <header className={styles.header}>
      <span className={styles.brand}><QuietBead /> Tamayura</span>
      {controls ? <button className={styles.textButton} type="button" onClick={() => command({ type: "exit", run: v.run })}>Kilépés</button> : idle ? <ReturnLink href={returnHref} onReturn={onReturn} label="Vissza" /> : null}
    </header>
    <div className={styles.practice}>
    <section key={`${v.run}:${v.token}:${v.panels.map((panel) => panel.role).join("-")}`} className={styles.stage} aria-label="Meditáció">
      <div className={styles.reading} data-layout={v.layout}>
      {idle ? <div className={styles.setting}>
        <p className={styles.eyebrow}>Felkészülés</p><h1>{plan.title}</h1><p className={styles.duration}>{timedLabel(plan)}</p>
        {v.panels.length ? <div className={styles.settingText}>{v.panels.map((panel, i) => <div key={i}><h2>{i === 0 ? "Elhelyezkedés és alapok" : "A gyakorlás kezdete"}</h2>{panel.lines.map((line, j) => <p key={j}>{line}</p>)}</div>)}</div> : <p className={styles.muted}>A gyakorlás akkor indul, amikor készen állsz.</p>}
      </div>
      : done ? <div className={styles.center}><QuietBead /><h1>{v.phase === "exited" ? "A gyakorlás megszakadt" : "A gyakorlás véget ért"}</h1>{v.phase === "finished" && <p>Maradj még egy pillanatig, ha szeretnél.</p>}</div>
      : v.paused ? <div className={styles.center}><div className={styles.pauseMark} aria-hidden="true">Ⅱ</div><h1>Szünet</h1><p>Ott folytathatod, ahol abbamaradt.</p></div>
      : <>
        <p className={styles.stageLabel} role="status">{v.phase === "finishing" ? "Lezárás" : v.label}</p>
        <div className={styles.content} data-layout={v.layout}>
          {v.phase === "finishing" ? <div className={styles.center}><p className={styles.muted}>A hangok elcsendesednek.</p></div> : v.panels.length ? v.panels.map((panel, i) => <div key={`${panel.role}-${i}`} className={styles.panel} data-role={panel.role}>
            {panel.lines.map((line, j) => <p key={j}>{line}</p>)}
          </div>) : <div className={styles.quiet} role="img" aria-label="Csendes szakasz"><QuietBead /></div>}
        </div>
      </>}
      </div>
      {v.clock && !v.paused && <Clock clock={v.clock} />}
    </section>
    <footer className={styles.footer}>
      {v.phase !== "exited" && v.audioWarning && <p className={styles.notice} role="status">Egy hang vagy hangalap nem volt elérhető.</p>}
      <div className={styles.actions}>
        {idle && v.canStart && <button className={styles.primary} onClick={() => command({ type: "start", token: v.token })}>Készen állok</button>}
        {done && <ReturnLink href={returnHref} onReturn={onReturn} />}
        {v.canResume && <button className={styles.primary} onClick={() => command({ type: "resume", token: v.token })}>Folytatás</button>}
        {!v.paused && v.confirm && <button className={styles.primary} onClick={() => command({ type: "confirm", token: v.token })}>{v.phase === "closure" ? "Befejezem" : "Tovább"}</button>}
        {!v.paused && v.advanceLabel && <button className={styles.primary} onClick={() => command({ type: "advance", token: v.token })}>{v.advanceLabel}</button>}
        {!v.paused && v.choices.map((choice) => <button key={choice.target} className={styles.primary} onClick={() => command({ type: "choose", target: choice.target, token: v.token })}>{choice.label}</button>)}
      </div>
      {controls && <div className={styles.utility}>
        {v.canPause && <button className={styles.textButton} onClick={() => command({ type: "pause", run: v.run })}>Szünet</button>}
        {v.canEndEarly && <button className={styles.textButton} onClick={() => command({ type: "endEarly", run: v.run })}>Lezárás</button>}
        {v.paused && v.canRestart && <button className={styles.textButton} onClick={() => command({ type: "restart", token: v.token })}>Újrakezdés</button>}
      </div>}
    </footer>
    </div>
  </main>;
}
