"use client";

import { useEffect, useRef, useState } from "react";
import {
  CUSTOM_CUES,
  MAX_PRESETS,
  MAX_REPEATS,
  MAX_STAGE_SECONDS,
  MAX_STAGES,
  MIN_STAGE_SECONDS,
  durationOfPreset,
  formatCustomDuration,
  getCustomCuePath,
  newCustomStage,
  type CustomCueId,
  type CustomMeditationCollection,
} from "../lib/custom-meditation-types";
import {
  editorFromFreeSession, editorFromLegacyPreset, FREE_BACKGROUND_ASSET_ID, freeSessionFromEditor, anonymousFreeSessionFromEditor,
  type FreeEditorDraft, type FreeEditorStage, type FreeEditorOptions,
} from "../../tamayura/lib/free-session-editor";
import type { FreeSession } from "../../tamayura/lib/free-session-core";
import type { FreePresetLibrary, FreePresetMutation } from "../../tamayura/lib/free-preset-library";
import styles from "../styles/custom-meditations.module.css";

type Props = {
  collection: CustomMeditationCollection;
  legacyReady: boolean;
  error: string | null;
  onClose: () => void;
  initial: FreeSession;
  resumeDraft?: { id: string | null; config: FreeSession };
  onPrepare: (config: FreeSession, resume?: { id: string | null; config: FreeSession }) => string | null;
  sharedAdmin?: {
    editable: boolean;
    source: "local" | "published" | "unavailable";
    library: FreePresetLibrary | null;
    onMutation: (change: FreePresetMutation) => Promise<string | null>;
  };
};

type Editor = { draft: FreeEditorDraft };
type StageForm = {
  id: string;
  title: string;
  minutes: string;
  seconds: string;
  cueId: CustomCueId | "";
  repeats: string;
  persistentText: string;
};

function toStageForm(stage: FreeEditorStage): StageForm {
  return {
    id: stage.id,
    title: stage.title,
    minutes: String(Math.floor(stage.durationSec / 60)),
    seconds: String(stage.durationSec % 60),
    cueId: stage.cueId ?? "",
    repeats: String(stage.repeats),
    persistentText: stage.persistentText ?? "",
  };
}

function validatedStage(form: StageForm): FreeEditorStage | null {
  const minutes = Number(form.minutes);
  const seconds = Number(form.seconds);
  const repeats = Number(form.repeats);
  const durationSec = minutes * 60 + seconds;
  if (!form.title.trim() || form.title.trim().length > 60 ||
      !Number.isInteger(minutes) || minutes < 0 ||
      !Number.isInteger(seconds) || seconds < 0 || seconds > 59 ||
      durationSec < MIN_STAGE_SECONDS || durationSec > MAX_STAGE_SECONDS ||
      !Number.isInteger(repeats) || repeats < 1 || repeats > MAX_REPEATS) return null;
  return {
    id: form.id,
    title: form.title.trim(),
    durationSec,
    cueId: form.cueId || null,
    repeats: form.cueId ? repeats : 1,
    ...(form.persistentText.trim() ? { persistentText: form.persistentText.trim() } : {}),
  };
}

export default function CustomMeditationsDialog(props: Props) {
  const { collection, error, onClose } = props;
  const sharedAdmin = props.sharedAdmin;
  const [editor, setEditor] = useState<Editor>(() => ({ draft: editorFromFreeSession(props.resumeDraft?.config ?? props.initial).draft }));
  const [sessionOptions, setSessionOptions] = useState<FreeEditorOptions>(() => editorFromFreeSession(props.resumeDraft?.config ?? props.initial).options);
  const savingRef = useRef(false);
  const [saving, setSaving] = useState(false);
  const [showLibrary, setShowLibrary] = useState(!!sharedAdmin && !props.resumeDraft);
  const [activeId, setActiveId] = useState<string | null>(props.resumeDraft?.id ?? null);
  const [stageForm, setStageForm] = useState<StageForm | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const previousFocus = useRef<HTMLElement | null>(null);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const [previewingCue, setPreviewingCue] = useState<CustomCueId | null>(null);

  const stopCuePreview = () => {
    const audio = previewAudioRef.current;
    previewAudioRef.current = null;
    if (audio) {
      audio.onended = null;
      audio.onerror = null;
      audio.pause();
      audio.currentTime = 0;
    }
    setPreviewingCue(null);
  };

  const toggleCuePreview = (cueId: CustomCueId) => {
    if (previewingCue === cueId) {
      stopCuePreview();
      return;
    }
    stopCuePreview();
    const audio = new Audio(getCustomCuePath(cueId));
    previewAudioRef.current = audio;
    audio.onended = () => {
      if (previewAudioRef.current === audio) {
        previewAudioRef.current = null;
        setPreviewingCue(null);
      }
    };
    audio.onerror = () => {
      if (previewAudioRef.current === audio) {
        previewAudioRef.current = null;
        setPreviewingCue(null);
        setMessage("A hang nem tölthető be. Ellenőrizd a meditációs hangfájlokat.");
      }
    };
    setMessage(null);
    setPreviewingCue(cueId);
    void audio.play().catch(() => {
      if (previewAudioRef.current === audio) {
        previewAudioRef.current = null;
        setPreviewingCue(null);
        setMessage("A hang előnézete nem indult el. Koppints újra a lejátszásra.");
      }
    });
  };

  useEffect(() => {
    previousFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const oldOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    dialogRef.current?.focus();
    return () => {
      const audio = previewAudioRef.current;
      previewAudioRef.current = null;
      if (audio) {
        audio.onended = null;
        audio.onerror = null;
        audio.pause();
      }
      document.body.style.overflow = oldOverflow;
      previousFocus.current?.focus();
    };
  }, []);

  const confirmDiscard = () => {
    if (!sharedAdmin || showLibrary) return true;
    return window.confirm("Elveted a még nem mentett módosításokat?");
  };

  const close = () => {
    if (!savingRef.current && confirmDiscard()) {
      stopCuePreview();
      onClose();
    }
  };

  const goBack = () => {
    if (stageForm) {
      stopCuePreview();
      setStageForm(null);
      setMessage(null);
    } else if (sharedAdmin && !showLibrary) {
      if (confirmDiscard()) {
        stopCuePreview();
        setShowLibrary(true);
        setMessage(null);
      }
    } else {
      close();
    }
  };

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        if (savingRef.current) return;
        if (stageForm) {
          stopCuePreview();
          setStageForm(null);
          setMessage(null);
        } else if (sharedAdmin && !showLibrary) {
          if (window.confirm("Elveted a még nem mentett módosításokat?")) {
            stopCuePreview();
            setShowLibrary(true);
            setMessage(null);
          }
        } else {
          stopCuePreview();
          onClose();
        }
      }
      if (event.key === "Tab" && dialogRef.current) {
        if (savingRef.current) {
          event.preventDefault();
          dialogRef.current.focus();
          return;
        }
        const elements = Array.from(dialogRef.current.querySelectorAll<HTMLElement>(
          'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), summary, [tabindex="0"]'
        )).filter((element) => element.getClientRects().length > 0);
        if (!elements.length) return;
        const first = elements[0];
        const last = elements[elements.length - 1];
        if (event.shiftKey && (document.activeElement === first || document.activeElement === dialogRef.current)) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [stageForm, onClose, sharedAdmin, showLibrary]);

  const selectedConfig = () => sharedAdmin
    ? freeSessionFromEditor(editor.draft, sessionOptions)
    : anonymousFreeSessionFromEditor(editor.draft, sessionOptions);

  const prepareEditor = () => {
    if (savingRef.current) return;
    stopCuePreview();
    const config = selectedConfig();
    const problem = props.onPrepare(config, sharedAdmin ? { id: activeId, config } : undefined);
    if (problem) setMessage(problem);
  };

  const runLibraryChange = async (change: FreePresetMutation, success: string, closeEditor = false) => {
    if (!sharedAdmin?.editable || savingRef.current) return;
    stopCuePreview();
    savingRef.current = true;
    setSaving(true);
    setMessage(null);
    try {
      const problem = await sharedAdmin.onMutation(change);
      if (problem) setMessage(problem);
      else {
        if (closeEditor) setShowLibrary(true);
        setMessage(success);
      }
    } catch {
      setMessage("A mentés nem igazolható. Ellenőrizd újratöltés után.");
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const saveEditor = () => {
    const isDefault = activeId !== null && activeId === sharedAdmin?.library?.defaultId;
    if (isDefault && !window.confirm("Az alapértelmezett gyakorlás módosításai a helyi public oldalon is megjelennek. Mentés?")) return;
    void runLibraryChange({ action: "save", id: activeId, config: selectedConfig() }, "A gyakorlás elmentve.", true);
  };

  const resetSession = () => {
    const { draft, options } = editorFromFreeSession(props.initial);
    stopCuePreview();
    setEditor({ draft });
    setSessionOptions(options);
    setMessage(null);
  };

  const openPresetEditor = (config: FreeSession, id: string | null) => {
    const { draft, options } = editorFromFreeSession(config);
    stopCuePreview();
    setEditor({ draft });
    setSessionOptions(options);
    setActiveId(id);
    setShowLibrary(false);
    setMessage(null);
  };

  const loadLegacySession = (id: string) => {
    const preset = collection.presets.find((item) => item.id === id);
    if (!preset) return;
    const { draft, options } = editorFromLegacyPreset(preset);
    stopCuePreview();
    setEditor({ draft });
    setSessionOptions(options);
    setActiveId(null); // explicit copy, never overwrite a stored preset
    setShowLibrary(false);
    setMessage(null);
  };

  const openStage = (stage: FreeEditorStage) => {
    stopCuePreview();
    setStageForm(toStageForm(stage));
    setMessage(null);
  };

  const saveStage = () => {
    if (!stageForm) return;
    const stage = validatedStage(sharedAdmin ? stageForm : { ...stageForm, title: "Szakasz" });
    if (!stage) {
      setMessage(sharedAdmin ? "Adj nevet és 15 másodperc és 120 perc közötti időtartamot. Az ismétlés 1–8 lehet." : "Az időtartam 15 másodperc és 120 perc, az ismétlés 1–8 között lehet.");
      return;
    }
    setEditor({ ...editor, draft: {
      ...editor.draft,
      stages: editor.draft.stages.some((item) => item.id === stage.id)
        ? editor.draft.stages.map((item) => item.id === stage.id ? stage : item)
        : [...editor.draft.stages, stage],
    } });
    stopCuePreview();
    setStageForm(null);
    setMessage(null);
  };

  const addStage = () => {
    if (editor.draft.stages.length >= MAX_STAGES) return;
    const stage = newCustomStage(editor.draft.stages.length + 1);
    openStage(stage);
  };

  const moveStage = (index: number, offset: -1 | 1) => {
    const target = index + offset;
    if (target < 0 || target >= editor.draft.stages.length) return;
    const stages = [...editor.draft.stages];
    [stages[index], stages[target]] = [stages[target], stages[index]];
    setEditor({ ...editor, draft: { ...editor.draft, stages } });
  };

  const deleteStage = (id: string) => {
    setEditor({ ...editor, draft: { ...editor.draft, stages: editor.draft.stages.filter((stage) => stage.id !== id) } });
  };

  const title = stageForm ? "Szakasz beállítása" : showLibrary ? "Saját meditációk" : sharedAdmin ? (activeId ? "Meditáció szerkesztése" : "Új meditáció") : "Szabad meditáció beállítása";

  return (
    <div className={styles.backdrop} onMouseDown={(event) => { if (event.target === event.currentTarget) close(); }}>
      <div className={styles.dialog} role="dialog" aria-modal="true" aria-labelledby="custom-meditations-title" ref={dialogRef} tabIndex={-1}>
        <div className={styles.header}>
          <div>
            <span className={styles.eyebrow}>ÜVEGGYÖNGYÖK</span>
            <h2 className={styles.title} id="custom-meditations-title">{title}</h2>
          </div>
          <button type="button" className={styles.iconButton} onClick={close} disabled={saving} aria-label="Bezárás">×</button>
        </div>

        <div className={styles.content}>
          <fieldset className={styles.editorFieldset} disabled={saving}>
          {showLibrary && sharedAdmin ? (
            <div className={styles.editorSection}>
              <p className={styles.helper}>Az alapértelmezettként kijelölt gyakorlás indul a public Tamayurában. A többi itt marad a saját gyűjteményedben.</p>
              {!sharedAdmin.library ? <p className={styles.feedback}>A mentett gyűjtemény nem érhető el. Nem írjuk felül az adatokat.</p> : <>
                <div className={styles.presetList}>
                  {sharedAdmin.library.presets.map(preset => (
                    <div className={styles.presetItem} key={preset.id}>
                      <div className={styles.presetInfo}>
                        <strong>{preset.config.title}</strong>
                        <span>{formatCustomDuration(preset.config.stages.reduce((sum, stage) => sum + stage.durationSec, 0))} · {preset.config.stages.length} szakasz</span>
                        {preset.id === sharedAdmin.library?.defaultId && <small className={styles.defaultLabel}>Közös alapértelmezett</small>}
                      </div>
                      <div className={styles.presetActions}>
                        <button type="button" onClick={() => { const problem = props.onPrepare(preset.config); if (problem) setMessage(problem); }}>Indítás</button>
                        <button type="button" onClick={() => openPresetEditor(preset.config, preset.id)}>Szerkesztés</button>
                        {preset.id !== sharedAdmin.library?.defaultId && <>
                          <button type="button" disabled={!sharedAdmin.editable} onClick={() => void runLibraryChange({ action: "default", id: preset.id }, "Az alapértelmezett gyakorlás frissült.")}>Legyen alapértelmezett</button>
                          <button type="button" className={styles.deleteButton} disabled={!sharedAdmin.editable} onClick={() => { if (window.confirm(`Törlöd ezt a mentett gyakorlást: „${preset.config.title}”?`)) void runLibraryChange({ action: "remove", id: preset.id }, "A gyakorlás törölve."); }}>Törlés</button>
                        </>}
                      </div>
                    </div>
                  ))}
                </div>
                <button type="button" className={styles.addButton} disabled={!sharedAdmin.editable || sharedAdmin.library.presets.length >= MAX_PRESETS} onClick={() => openPresetEditor(props.initial, null)}>+ Új gyakorlás létrehozása</button>
                {!sharedAdmin.editable && <p className={styles.helper}>Mentéshez indítsd el a helyi Műhelyt. Az éles kiadás külön lépés.</p>}
              </>}
              <div className={styles.sectionHeading}><strong>Korábbi böngészőmentések</strong></div>
              <p className={styles.helper}>A régi mentések az eredeti böngészőben és webcímen találhatók. Átvételkor új gyakorlás készül, a régi adat nem törlődik.</p>
              {!props.legacyReady ? <p className={styles.helper}>Korábbi mentések betöltése…</p> : collection.presets.length === 0 ? <p className={styles.helper}>Ezen a böngészőcímen nincs beolvasható régi mentés.</p> : (
                <div className={styles.presetList}>
                  {collection.presets.map(preset => (
                    <div key={preset.id} className={styles.presetItem}>
                      <div className={styles.presetInfo}>
                        <strong>{preset.title}</strong><span>{formatCustomDuration(durationOfPreset(preset))} · {preset.stages.length} szakasz</span>
                        {collection.defaultId === preset.id && <small className={styles.defaultLabel}>Korábbi alapértelmezett</small>}
                      </div>
                      <div className={styles.presetActions}><button type="button" disabled={!sharedAdmin.editable || !sharedAdmin.library || sharedAdmin.library.presets.length >= MAX_PRESETS} onClick={() => loadLegacySession(preset.id)}>Átvétel új gyakorlásként</button></div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : stageForm ? (
            <div className={styles.editorSection}>
              {sharedAdmin && <label className={styles.field}>
                <span>Szakasz neve</span>
                <input value={stageForm.title} maxLength={60} onChange={(event) => setStageForm({ ...stageForm, title: event.target.value })} placeholder="Például: Csendes ülés" />
              </label>}
              <div className={styles.field}>
                <span>Időtartam</span>
                <div className={styles.durationFields}>
                  <label><input type="number" min={0} max={120} step={1} value={stageForm.minutes} onChange={(event) => setStageForm({ ...stageForm, minutes: event.target.value })} /> perc</label>
                  <label><input type="number" min={0} max={59} step={1} value={stageForm.seconds} onChange={(event) => setStageForm({ ...stageForm, seconds: event.target.value })} /> mp</label>
                </div>
                <small>Legalább 15 másodperc, legfeljebb 120 perc.</small>
              </div>
              <div className={styles.field}>
                <label htmlFor="custom-stage-cue">Hangjelzés a szakasz végén</label>
                <div className={styles.cueSelection}>
                  <select
                    id="custom-stage-cue"
                    value={stageForm.cueId}
                    onChange={(event) => {
                      stopCuePreview();
                      setStageForm({ ...stageForm, cueId: event.target.value as CustomCueId | "" });
                    }}
                  >
                    <option value="">Nincs hang – csendes váltás</option>
                    {CUSTOM_CUES.map((cue) => <option value={cue.id} key={cue.id}>{cue.label}</option>)}
                  </select>
                  {stageForm.cueId && (
                    <button
                      type="button"
                      className={styles.cuePreviewButton}
                      onClick={() => toggleCuePreview(stageForm.cueId as CustomCueId)}
                      aria-label={previewingCue === stageForm.cueId ? "Hangelőnézet leállítása" : "Hang meghallgatása"}
                    >
                      {previewingCue === stageForm.cueId ? "Leállítás" : "Meghallgatás"}
                    </button>
                  )}
                </div>
              </div>
              {stageForm.cueId && (
                <label className={styles.field}>
                  <span>Jelzés ismétlése</span>
                  <select value={stageForm.repeats} onChange={(event) => setStageForm({ ...stageForm, repeats: event.target.value })}>
                    {Array.from({ length: MAX_REPEATS }, (_, i) => i + 1).map((count) => (
                      <option key={count} value={count}>{count} alkalom</option>
                    ))}
                  </select>
                </label>
              )}
              <details className={styles.sessionDetails}>
                <summary>Szöveg vagy mantra{stageForm.persistentText.trim() ? " · beállítva" : ""}</summary>
                <label className={styles.field}>
                  <span>A szakasz alatt látható szöveg (opcionális)</span>
                  <textarea rows={3} maxLength={4000} value={stageForm.persistentText} onChange={(event) => setStageForm({ ...stageForm, persistentText: event.target.value })} />
                </label>
              </details>
              {stageForm.cueId && <p className={styles.helper}>A hangok teljes hosszban szólnak. A köztes jelzés közben a következő szakasz ideje már telik.</p>}

            </div>
          ) : (
            <div className={styles.editorSection}>
              {sharedAdmin && <label className={styles.field}>
                <span>Gyakorlás neve</span>
                <input value={editor.draft.title} maxLength={70} onChange={(event) => setEditor({ ...editor, draft: { ...editor.draft, title: event.target.value } })} placeholder="Például: Reggeli elcsendesedés" />
              </label>}
              <div className={styles.sectionHeading}>
                <strong>Szakaszok</strong>
                <span>{formatCustomDuration(durationOfPreset(editor.draft))} összesen</span>
              </div>
              {editor.draft.stages.length === 0 && <p className={styles.helper}>Adj hozzá egy szakaszt a gyakorlás beállításához.</p>}
              <div className={styles.presetList}>
                {editor.draft.stages.map((stage, index) => (
                  <div key={stage.id} className={styles.stageItem} data-session-only="true">
                    <button type="button" className={styles.stageMain} onClick={() => openStage(stage)} aria-label={`${sharedAdmin ? stage.title : `${index + 1}. szakasz`} beállítása`}>
                      {sharedAdmin && <span className={styles.number}>{String(index + 1).padStart(2, "0")}</span>}
                      <span className={styles.stageText}>
                        <strong>{sharedAdmin ? stage.title : `${index + 1}. szakasz`}</strong>
                        <small>{formatCustomDuration(stage.durationSec)} · {stage.cueId ? `${CUSTOM_CUES.find((cue) => cue.id === stage.cueId)?.label} × ${stage.repeats}` : "Csendes váltás"}</small>
                      </span>
                      <span aria-hidden="true">›</span>
                    </button>
                    <div className={styles.stageActions}>
                      <button type="button" disabled={index === 0} onClick={() => moveStage(index, -1)} aria-label={`${sharedAdmin ? stage.title : `${index + 1}. szakasz`} előrébb`}>↑</button>
                      <button type="button" disabled={index === editor.draft.stages.length - 1} onClick={() => moveStage(index, 1)} aria-label={`${sharedAdmin ? stage.title : `${index + 1}. szakasz`} hátrébb`}>↓</button>
                      <button type="button" onClick={() => deleteStage(stage.id)} aria-label={`${sharedAdmin ? stage.title : `${index + 1}. szakasz`} törlése`}>×</button>
                    </div>
                  </div>
                ))}
              </div>
              <button type="button" className={styles.addButton} onClick={addStage} disabled={editor.draft.stages.length >= MAX_STAGES}>
                + Szakasz hozzáadása
              </button>
              <details className={styles.sessionDetails}>
                <summary>Hang és időjelzés</summary>
                <div className={styles.sessionOptions}>
                  <label className={styles.field}>
                    <span>Nyitóhang</span>
                    <select value={sessionOptions.openingCue ? "yes" : "no"} onChange={(event) => setSessionOptions({ ...sessionOptions, openingCue: event.target.value === "yes" })}>
                      <option value="yes">Bekapcsolva</option><option value="no">Kikapcsolva</option>
                    </select>
                  </label>
                  <label className={styles.field}>
                    <span>Hangalap</span>
                    <select value={sessionOptions.backgroundAssetId ?? ""} onChange={(event) => setSessionOptions({ ...sessionOptions, backgroundAssetId: event.target.value || null })}>
                      <option value="">Csend</option><option value={FREE_BACKGROUND_ASSET_ID}>Mély, nyugodt hangalap</option>
                    </select>
                  </label>
                  <label className={styles.field}>
                    <span>Szakaszidő jelzése</span>
                    <select value={sessionOptions.clock} onChange={(event) => setSessionOptions({ ...sessionOptions, clock: event.target.value as FreeEditorOptions["clock"] })}>
                      <option value="hidden">Rejtett</option><option value="subtle">Finom jelzés</option><option value="exact">Pontos hátralévő idő</option>
                    </select>
                  </label>
                </div>
              </details>
              {!sharedAdmin && <div className={styles.sessionLinks}>
                <button type="button" className={styles.secondaryButton} onClick={resetSession}>Beállítások törlése</button>
              </div>}
              {sharedAdmin ? (
                <p className={styles.helper}>{!sharedAdmin.editable ? "A kiadott alapbeállítás csak olvasható; mentéshez a helyi Műhely indítása szükséges." : activeId && activeId === sharedAdmin.library?.defaultId ? "Ennek a gyakorlásnak a mentett változata lesz a helyi public alap. Az éles kiadás külön lépés." : "A gyakorlást a saját gyűjteményedbe mentjük. Az alapértelmezettet külön jelölheted ki a listában."}</p>
              ) : <p className={styles.helper}>Ez a gyakorlás nem kerül mentésre, és nem módosítja a közös alapbeállítást.</p>}
            </div>
          )}
          </fieldset>
          {(message || error) && <p className={styles.feedback} role="status">{message || error}</p>}
        </div>

        <div className={styles.footer}>
          {showLibrary ? (
            <button type="button" className={styles.secondaryButton} onClick={close} disabled={saving}>Bezárás</button>
          ) : stageForm ? (
            <>
              <button type="button" className={styles.secondaryButton} onClick={goBack}>Mégse</button>
              <button type="button" className={styles.primaryButton} onClick={saveStage}>Alkalmazás</button>
            </>
          ) : (
            <>
              <button type="button" className={styles.secondaryButton} onClick={goBack} disabled={saving}>{sharedAdmin ? "Vissza a listához" : "Mégse"}</button>
              <button type="button" className={sharedAdmin ? styles.secondaryButton : styles.primaryButton} onClick={prepareEditor} disabled={saving || editor.draft.stages.length === 0}>{sharedAdmin ? "Kipróbálás" : "Tovább a gyakorláshoz"}</button>
              {sharedAdmin && <button type="button" className={styles.primaryButton} onClick={saveEditor} disabled={saving || !sharedAdmin.editable || editor.draft.stages.length === 0}>{saving ? "Mentés…" : "Gyakorlás mentése"}</button>}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
