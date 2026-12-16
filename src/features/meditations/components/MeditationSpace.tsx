"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { SlidersHorizontal } from "lucide-react";
import RoomNavigation from "@/components/guide/RoomNavigation";
import RoomCompass from "@/components/guide/RoomCompass";
import { tamayuraGuideSteps } from "../lib/tamayura-guide-copy";
import type { CSSProperties } from "react";
import type { Meditation, MeditationCategory } from "../lib/meditation-types";
import { CATEGORY_ORDER, getCategoryAngle } from "../lib/meditation-layout";
import { getCategoryLabel } from "../lib/meditation-utils";
import { useMeditations } from "../hooks/useMeditations";
import { useCustomMeditations } from "../hooks/useCustomMeditations";
import { durationOfPreset, formatCustomDuration, type CustomMeditationPreset } from "../lib/custom-meditation-types";
import { CustomMeditationCues } from "../lib/custom-meditation-cues";
import { defaultFreeSession, freeSessionAudioCatalogue } from "../../tamayura/lib/free-session-editor";
import { resolveFreeSession } from "../../tamayura/lib/resolve-free-session";
import type { FreeSession } from "../../tamayura/lib/free-session-core";
import type { PlaybackPlan } from "../../tamayura/lib/playback-plan-core";
import TamayuraPlayer from "../../tamayura/components/TamayuraPlayer";
import CustomMeditationsDialog from "./CustomMeditationsDialog";
import CustomMeditationPlayer from "./CustomMeditationPlayer";
import MeditationCenterFocus from "./MeditationCenterFocus";
import MeditationRing from "./MeditationRing";
import MeditationPreviewPanel from "./MeditationPreviewPanel";
import MeditationReader from "./MeditationReader";
import styles from "../styles/meditations.module.css";
import type { MeditationAudioMap } from "@/features/audio/lib/audio-types";

type Props = {
  meditations: Meditation[];
  audioMap: MeditationAudioMap;
  isAdmin?: boolean;
  showGuide?: boolean;
  publicFreeSession?: boolean;
};

export default function MeditationSpace({ meditations: initialMeditations, audioMap, isAdmin, showGuide = false, publicFreeSession = false }: Props) {
  const meditations = useMeditations(initialMeditations);
  const scopeRef = useRef<HTMLElement>(null);
  const [guideOpen, setGuideOpen] = useState(false);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [activeCategory, setActiveCategory] = useState<MeditationCategory | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const { collection, defaultPreset, ready: customReady, error: customError, save, remove, setDefault } = useCustomMeditations(publicFreeSession);
  const [freeDefault] = useState(defaultFreeSession);
  const [freeCatalogue] = useState(freeSessionAudioCatalogue);
  const [freePlan, setFreePlan] = useState<PlaybackPlan | null>(null);
  const [freeError, setFreeError] = useState<string | null>(null);
  const [customDialog, setCustomDialog] = useState<"new" | "list" | null>(null);
  const [customPlayback, setCustomPlayback] = useState<{
    preset: CustomMeditationPreset;
    cues: CustomMeditationCues;
    openingError: boolean;
  } | null>(null);

  const prepareFreeSession = (config: FreeSession): string | null => {
    const checked = resolveFreeSession(config, freeCatalogue);
    if (!checked.ok) {
      return "A gyakorlás nem indítható. Ellenőrizd a nevet, szakaszokat, szöveget és hangbeállításokat.";
    }
    setFreeError(null);
    setCustomDialog(null);
    setFreePlan(checked.plan);
    return null;
  };

  const startCustomMeditation = (id?: string) => {
    if (publicFreeSession) {
      setFreeError(prepareFreeSession(freeDefault));
      return;
    }
    const selectedPreset = id ? collection.presets.find((item) => item.id === id) : defaultPreset;
    if (!selectedPreset) return;
    // AudioContext must be unlocked directly inside the user's click on iOS.
    const cues = new CustomMeditationCues();
    void cues.playOpening(() => setCustomPlayback((current) =>
      current?.cues === cues ? { ...current, openingError: true } : current
    ));
    cues.prepare(selectedPreset.stages.map((stage) => stage.cueId));
    const preset = { ...selectedPreset, stages: selectedPreset.stages.map((stage) => ({ ...stage })) };
    setCustomDialog(null);
    setCustomPlayback({ preset, cues, openingError: !cues.supported });
  };

  const openCustomConfig = (view: "new" | "list") => {
    setFreeError(null);
    setCustomDialog(view);
  };
  const [readerId, setReaderId] = useState<string | null>(null);
  const [readerOpen, setReaderOpen] = useState(false);

  useEffect(() => {
    const body = document.body;
    const previous = {
      backgroundImage: body.style.backgroundImage,
      backgroundColor: body.style.backgroundColor,
      backgroundRepeat: body.style.backgroundRepeat,
      backgroundSize: body.style.backgroundSize,
      backgroundPosition: body.style.backgroundPosition,
      backgroundBlendMode: body.style.backgroundBlendMode,
    };

    body.style.backgroundImage = 'url("/backgrounds/meditations_background.png")';
    body.style.backgroundColor = "#05080e";
    body.style.backgroundRepeat = "no-repeat";
    body.style.backgroundSize = "cover";
    body.style.backgroundPosition = "center";
    body.style.backgroundBlendMode = "normal";

    return () => {
      body.style.backgroundImage = previous.backgroundImage;
      body.style.backgroundColor = previous.backgroundColor;
      body.style.backgroundRepeat = previous.backgroundRepeat;
      body.style.backgroundSize = previous.backgroundSize;
      body.style.backgroundPosition = previous.backgroundPosition;
      body.style.backgroundBlendMode = previous.backgroundBlendMode;
    };
  }, []);

  const availableCategories = useMemo(() => {
    const available = new Set(meditations.map((meditation) => meditation.category));
    return CATEGORY_ORDER.filter((category) => available.has(category));
  }, [meditations]);

  const ringFocusStyle = useMemo(() => {
    if (!activeCategory) return undefined;
    const angle = (getCategoryAngle(activeCategory) * Math.PI) / 180;
    return {
      "--ring-pan-x": `${(-37 * Math.cos(angle)).toFixed(2)}%`,
      "--ring-pan-y": `${(-37 * Math.sin(angle)).toFixed(2)}%`,
    } as CSSProperties;
  }, [activeCategory]);

  const hovered = useMemo(
    () => meditations.find((meditation) => meditation.id === hoveredId) ?? null,
    [meditations, hoveredId]
  );

  const selected = useMemo(
    () => meditations.find((meditation) => meditation.id === selectedId) ?? null,
    [meditations, selectedId]
  );

  const focused = hovered ?? selected;

  const readerMeditation = useMemo(
    () => meditations.find((meditation) => meditation.id === readerId) ?? null,
    [meditations, readerId]
  );
  const readerAudioConfig = useMemo(() => {
    if (!readerMeditation) return null;
    return audioMap.items[readerMeditation.id]?.audio ?? null;
  }, [audioMap, readerMeditation]);

  const handleSelect = (id: string) => {
    const meditation = meditations.find((item) => item.id === id);
    if (meditation && activeCategory && activeCategory !== meditation.category) {
      setActiveCategory(meditation.category);
    }
    setSelectedId(id);
  };

  const chooseCategory = (category: MeditationCategory | null) => {
    setActiveCategory(category);
    setFiltersOpen(false);
    setSelectedId(null);
    setHoveredId(null);
  };

  const closePreview = () => {
    setSelectedId(null);
    setHoveredId(null);
  };

  const openReader = () => {
    if (!selected) return;
    setReaderId(selected.id);
    setReaderOpen(true);
  };

  const closeReader = () => {
    setReaderOpen(false);
    setReaderId(null);
  };

  useEffect(() => {
    if (!selected || readerOpen || guideOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") closePreview();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [readerOpen, selected, guideOpen]);

  const renderCustomActions = () => {
    if (publicFreeSession) return <>
      <span className={styles.customPresetSummary}>{formatCustomDuration(freeDefault.stages.reduce((sum, stage) => sum + stage.durationSec, 0))}</span>
      <button type="button" className={styles.customStartButton} onClick={() => startCustomMeditation()}>Szabad meditáció indítása</button>
      <button type="button" className={styles.customSettingsLink} onClick={() => openCustomConfig("new")}>Saját beállítások</button>
    </>;
    return <>
      {defaultPreset && <span className={styles.customPresetSummary}>{formatCustomDuration(durationOfPreset(defaultPreset))}</span>}
      <button type="button" className={styles.customStartButton} disabled={!customReady} onClick={() => defaultPreset ? startCustomMeditation() : openCustomConfig("new")}>
        {defaultPreset ? `${defaultPreset.title} indítása` : "Saját meditáció létrehozása"}
      </button>
      <button type="button" className={styles.customSettingsLink} disabled={!customReady} onClick={() => openCustomConfig("list")}>Saját meditációim</button>
    </>;
  };

  if (freePlan) {
    // Replace the room rather than leaving its navigation focusable behind the player.
    // The plan is a validated immutable session snapshot; on return the public default remains unchanged.
    return <TamayuraPlayer plan={freePlan} catalogue={freeCatalogue} returnHref="/tamayura" onReturn={() => setFreePlan(null)} />;
  }
  return (
    <section ref={scopeRef} className={`${styles.space} ${readerOpen ? styles.spaceReaderOpen : ""}`}>
      {showGuide && !isAdmin && (
        <RoomNavigation room="tamayura" compass={showGuide && !isAdmin && !readerOpen && !customDialog && !customPlayback ? (
          <RoomCompass roomName="Tamayura" placement="inline" steps={tamayuraGuideSteps} scopeRef={scopeRef} onOpenChange={setGuideOpen} />
        ) : undefined} />
      )}
      <div className={styles.spaceInner}>
        <div className={styles.ringArea} data-room-guide-enabled={showGuide && !isAdmin ? "true" : undefined}>
          <button
            type="button"
            data-guide-anchor="tamayura-filters"
            className={`${styles.categoryToggle} ${activeCategory ? styles.categoryToggleActive : ""}`}
            onClick={() => setFiltersOpen((open) => !open)}
            aria-expanded={filtersOpen}
            aria-controls="meditation-category-filters"
            aria-label={filtersOpen ? "Tematikus szűrők bezárása" : "Tematikus szűrők megnyitása"}
            title="Tematikus szűrők"
          >
            <SlidersHorizontal size={21} strokeWidth={1.6} aria-hidden="true" />
          </button>
          <nav id="meditation-category-filters" className={`${styles.categoryFilters} ${filtersOpen ? styles.categoryFiltersOpen : ""}`} aria-label="Meditációk tematikus szűrése">
            <button
              type="button"
              className={`${styles.categoryChip} ${activeCategory === null ? styles.categoryChipActive : ""}`}
              aria-pressed={activeCategory === null}
              onClick={() => chooseCategory(null)}
            >
              Mind
            </button>
            {availableCategories.map((category) => (
              <button
                type="button"
                key={category}
                className={`${styles.categoryChip} ${activeCategory === category ? styles.categoryChipActive : ""}`}
                aria-pressed={activeCategory === category}
                onClick={() => chooseCategory(category)}
              >
                {getCategoryLabel(category)}
              </button>
            ))}
          </nav>
          <div className={styles.ringViewport}>
            <div
              className={`${styles.ringStage} ${activeCategory ? styles.ringStageFocused : ""}`}
              style={ringFocusStyle}
            >
              <MeditationRing
                meditations={meditations}
                hoveredId={hoveredId}
                selectedId={selectedId}
                activeCategory={activeCategory}
                onHover={setHoveredId}
                onSelect={handleSelect}
              />
            </div>
          </div>
        </div>
        {!readerOpen && (
          <>
            <div className={styles.desktopCenterFocus}>
              <MeditationCenterFocus meditation={focused} />
              {!focused && (
                <div className={styles.desktopCustomEntry} data-guide-anchor="tamayura-custom">
                  {renderCustomActions()}
                </div>
              )}
            </div>
            <div className={styles.mobileLower}>
              {selected ? (
                <MeditationPreviewPanel meditation={selected} onEnter={openReader} onClose={closePreview} />
              ) : (
                <div className={styles.mobileHome}>
                  <MeditationCenterFocus meditation={null} />
                  <div className={styles.customMeditationEntry} data-guide-anchor="tamayura-custom">
                    {renderCustomActions()}
                  </div>
                </div>
              )}
            </div>
          </>
        )}
        {selected && !readerOpen && (
          <div className={styles.previewBackdrop} onClick={closePreview}>
            <MeditationPreviewPanel meditation={selected} onEnter={openReader} onClose={closePreview} />
          </div>
        )}
        {!customDialog && !readerOpen && (publicFreeSession ? freeError : customError) && (
          <p className={styles.customStorageError} role="alert">{publicFreeSession ? freeError : customError}</p>
        )}
      </div>
      {customDialog && (publicFreeSession ? (
        <CustomMeditationsDialog
          mode="session"
          collection={collection}
          error={customError}
          initial={freeDefault}
          onPrepare={prepareFreeSession}
          onClose={() => setCustomDialog(null)}
        />
      ) : (
        <CustomMeditationsDialog
          mode="saved"
          collection={collection}
          error={customError}
          onSave={save}
          onRemove={remove}
          onSetDefault={setDefault}
          onClose={() => setCustomDialog(null)}
          onStartRequested={startCustomMeditation}
          createImmediately={customDialog === "new"}
        />
      ))}
      {customPlayback && (
        <CustomMeditationPlayer
          preset={customPlayback.preset}
          cues={customPlayback.cues}
          openingError={customPlayback.openingError}
          onExit={() => setCustomPlayback(null)}
        />
      )}
      {readerOpen && readerMeditation && (
        <MeditationReader
          meditation={readerMeditation}
          audioConfig={readerAudioConfig}
          onExit={closeReader}
          isAdmin={isAdmin}
        />
      )}
    </section>
  );
}
