"use client";

import { useMemo, useRef, useState } from "react";
import RoomCompass from "@/components/guide/RoomCompass";
import { yasuragiGuideSteps } from "@/components/guide/g04-guide-copy";
import Link from "next/link";
import { ArrowRight, BookOpen, Clock3, Leaf, Search, SlidersHorizontal, Sunrise, Wind, X } from "lucide-react";
import type { PublicPracticeSummary } from "../lib/practice-release-core";
import { durationCounts, filterPractices, orderPublicPractices, visualVariant, type DayPhase, type DurationFilter } from "../lib/catalogue-ui";
import YasuragiSurface from "./YasuragiSurface";
import YasuragiPracticeCard from "./YasuragiPracticeCard";
import styles from "../styles/YasuragiCatalogue.module.css";

type Props = {
  practices: PublicPracticeSummary[];
  phase: DayPhase;
  isAdmin: boolean;
  unavailable?: boolean;
  partialUnavailable?: boolean;
  preview?: boolean;
  showGuide?: boolean;
};

const durationOptions: Array<{ value: DurationFilter; label: string }> = [
  { value: "all", label: "Bármennyi idő" },
  { value: "short", label: "Legfeljebb 15 perc" },
  { value: "medium", label: "16–30 perc" },
  { value: "long", label: "30 perc felett" },
];

function minutesLabel(seconds: number) {
  return `${Math.round(seconds / 60)} perc`;
}

export default function YasuragiCatalogue({ practices, phase, isAdmin, unavailable = false, partialUnavailable = false, preview = false, showGuide = false }: Props) {
  const guideScopeRef = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  const [previewPhase, setPreviewPhase] = useState<"morning" | "evening">("morning");
  const activePhase = preview ? previewPhase : phase;
  const availablePractices = useMemo(() => preview ? orderPublicPractices(practices, activePhase) : practices, [practices, activePhase, preview]);
  const [duration, setDuration] = useState<DurationFilter>("all");
  const filtered = useMemo(() => filterPractices(availablePractices, query, duration), [availablePractices, query, duration]);
  const recommended = availablePractices[0];
  const [failedImages, setFailedImages] = useState<string[]>([]);
  const cover = !unavailable ? recommended?.coverUrl : null;
  const pose = !unavailable ? recommended?.heroPose : undefined;
  const counts = useMemo(() => durationCounts(availablePractices), [availablePractices]);
  const phaseLabel = activePhase === "morning" ? "A reggel ritmusához" : activePhase === "evening" ? "Az este ritmusához" : "A napod ritmusához";

  function selectDuration(next: DurationFilter) {
    setDuration((previous) => previous === next ? "all" : next);
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    document.getElementById("yasuragi-catalogue")?.scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth", block: "start" });
  }

  return <YasuragiSurface catalogueHero={!preview} isAdmin={isAdmin} publicNavigation={showGuide && !preview} backHref={preview ? "/admin/yasuragi/practices/v2" : "/"} backLabel={preview ? "Vissza a Yasuragi Műhelyhez" : "Vissza a főoldalra"} guideScopeRef={guideScopeRef} guide={showGuide && !preview ? <RoomCompass roomName="Yasuragi" palette="yasuragi" placement="inline" steps={yasuragiGuideSteps} scopeRef={guideScopeRef} /> : undefined} preview={preview} previewTheme={preview ? previewPhase : undefined}>
    {preview && <div className={styles.previewToolbar}>
      <p className={styles.previewNotice} role="status"><BookOpen size={15} aria-hidden="true"/> Privát UI-próba · a mintagyakorlások nem publikáltak és nem indíthatók.</p>
      <div className={styles.previewSwitch} role="group" aria-label="Privát látványpróba: napszak">
        <span>A látványterv napszaka</span>
        <button type="button" aria-pressed={previewPhase === "morning"} onClick={() => setPreviewPhase("morning")}>Nappal</button>
        <button type="button" aria-pressed={previewPhase === "evening"} onClick={() => setPreviewPhase("evening")}>Este</button>
      </div>
    </div>}
    <section className={styles.hero} aria-label="Yasuragi – a mozgás saját ritmusban">
      <div className={styles.heroScene} aria-hidden="true">{cover && !failedImages.includes(cover) && <img src={cover} alt="" onError={() => setFailedImages(previous => [...previous, cover])}/>}</div>
      <div className={styles.heroContent}>
        <div className={styles.intro}>
          <span className={styles.eyebrow}><Leaf size={16} aria-hidden="true"/> A mozgás saját ritmusban</span>
          <h1>Gyakorlások</h1>
          <p>Válassz egy gyakorlást a napodhoz.</p>
        </div>
        {!unavailable && recommended && <div data-guide-anchor="yasuragi-featured" className={styles.recommendation} aria-label="Kiemelt gyakorlás">
          <span className={styles.heroTag}><Sunrise size={16} aria-hidden="true"/> Most ajánljuk · {phaseLabel}</span>
          <h2>{recommended.title}</h2>
          <div className={styles.recommendationMeta}>
            <span className={styles.heroDuration}><Clock3 size={16} aria-hidden="true"/>{minutesLabel(recommended.durationSec)}</span>
            {preview ? <span className={styles.previewAction}>Mintagyakorlás · nem indítható</span> : <Link className={styles.primaryAction} href={`/yasuragi/${encodeURIComponent(recommended.practiceId)}`}>Gyakorlás megtekintése <ArrowRight size={17} aria-hidden="true"/></Link>}
          </div>
        </div>}
      </div>
      {pose && !failedImages.includes(pose.imageUrl) && <img className={styles.heroPose} src={pose.imageUrl} alt={pose.name} onError={() => setFailedImages(previous => [...previous, pose.imageUrl])}/>}
    </section>

    {partialUnavailable && !unavailable && <div className={styles.message} role="alert"><strong>A gyakorláslista részben érhető el.</strong><p>Az egyik kiadási forrás átmenetileg nem olvasható; a megjelenő gyakorlások elérhetők, de a lista hiányos lehet.</p></div>}
    {unavailable ? <div className={styles.message} role="alert"><strong>A gyakorlások most nem érhetők el.</strong><p>A katalógus betöltése nem sikerült. Próbáld meg később.</p></div> : practices.length === 0 ?
      <section className={styles.message} aria-labelledby="yasuragi-empty-title">
        <span className={styles.messageEmblem} aria-hidden="true" />
        <h2 id="yasuragi-empty-title">Itt hamarosan gyakorlások várnak.</h2>
        <p>Még nincs elérhető, jóváhagyott publikus gyakorlás. A tervezetek és a belső próbák nem jelennek meg itt.</p>
        {isAdmin && preview && <Link href="/admin/yasuragi/workshop" className={styles.inlineLink}>Nyisd meg a Yasuragi Műhelyt <ArrowRight size={16}/></Link>}
        {isAdmin && preview && <Link href="/admin/yasuragi/ui-preview" className={styles.inlineLink}>Nézd meg az új felület privát mintáját <ArrowRight size={16}/></Link>}
      </section> : <>
      <section data-guide-anchor="yasuragi-duration" className={styles.quickSelect} aria-label="Választás időtartam alapján">
        <button type="button" disabled={counts.short === 0} aria-pressed={duration === "short"} className={`${styles.quickCard} ${styles.quickShort} ${duration === "short" ? styles.quickCardSelected : ""}`} onClick={() => selectDuration("short")}><span className={styles.quickIcon}><Clock3 size={25} aria-hidden="true"/></span><span><strong>Ha kevés az időd</strong><small>Legfeljebb 15 perc · {counts.short} gyakorlás</small></span><ArrowRight size={17} aria-hidden="true"/></button>
        <button type="button" disabled={counts.medium === 0} aria-pressed={duration === "medium"} className={`${styles.quickCard} ${styles.quickMedium} ${duration === "medium" ? styles.quickCardSelected : ""}`} onClick={() => selectDuration("medium")}><span className={styles.quickIcon}><Wind size={25} aria-hidden="true"/></span><span><strong>Ha van egy kis időd</strong><small>16–30 perc · {counts.medium} gyakorlás</small></span><ArrowRight size={17} aria-hidden="true"/></button>
        <button type="button" disabled={counts.long === 0} aria-pressed={duration === "long"} className={`${styles.quickCard} ${styles.quickLong} ${duration === "long" ? styles.quickCardSelected : ""}`} onClick={() => selectDuration("long")}><span className={styles.quickIcon}><Leaf size={25} aria-hidden="true"/></span><span><strong>Ha elmélyülnél</strong><small>30 perc felett · {counts.long} gyakorlás</small></span><ArrowRight size={17} aria-hidden="true"/></button>
      </section>

      <section className={styles.catalogueSection} id="yasuragi-catalogue" aria-labelledby="yasuragi-list-title">
        <div className={styles.sectionHeading}>
          <div><p className={styles.eyebrow}>A saját utad</p><h2 id="yasuragi-list-title">Gyakorlás-katalógus</h2></div>
          <span aria-live="polite" aria-atomic="true">{filtered.length} / {practices.length} gyakorlás</span>
        </div>
        <div data-guide-anchor="yasuragi-controls" className={styles.controls}>
          <label className={styles.searchBox}><Search size={20} aria-hidden="true"/><span className={styles.visuallyHidden}>Gyakorlás keresése</span><input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Gyakorlás keresése…" autoComplete="off" /></label>
          <label className={styles.selectBox}><SlidersHorizontal size={19} aria-hidden="true"/><span className={styles.visuallyHidden}>Időtartam szerinti szűrés</span><select value={duration} onChange={(event) => setDuration(event.target.value as DurationFilter)}>{durationOptions.map((option) => <option value={option.value} key={option.value}>{option.label}</option>)}</select></label>
          {(query || duration !== "all") && <button className={styles.clearButton} type="button" onClick={() => {setQuery("");setDuration("all");}}><X size={17} aria-hidden="true"/> Szűrők törlése</button>}
        </div>
        {filtered.length === 0 ? <div className={styles.noResults} role="status"><strong>Most nincs találat.</strong><p>Próbálj rövidebb keresést, vagy töröld a szűrőket.</p></div> :
          <ul className={styles.cards}>{filtered.map((practice) => <li data-guide-anchor="yasuragi-card" key={practice.practiceId} className={styles.cardSlot}>
            <YasuragiPracticeCard title={practice.title} durationSec={practice.durationSec} coverUrl={practice.coverUrl ?? null} coverPose={practice.heroPose}
              mode="public" accent={visualVariant(practice.practiceId)} statusLabel={preview ? "Privát látványpróba" : undefined}
              actions={preview ? <span className={styles.previewCardAction}>Szemléltető minta</span> : <Link href={`/yasuragi/${encodeURIComponent(practice.practiceId)}`} className={styles.cardLink}>Megnézem <ArrowRight size={16} aria-hidden="true"/></Link>}/>
          </li>)}</ul>}
      </section>
    </>}
  </YasuragiSurface>;
}
