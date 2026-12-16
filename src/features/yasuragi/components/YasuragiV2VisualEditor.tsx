"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FocusEvent, type KeyboardEvent, type MouseEvent, type ChangeEvent } from "react";
import { AUTHORING_PROPS, EQUIPMENT_CATALOGUE } from "@/lib/yogiPropCatalog";
import type { V2Practice, V2Node, V2Cue, V2Text, V2ChoiceOption, V2HoldNode, V2TFollowup } from "../lib/practice-v2-types";
import { getV2EditorRoute, cloneV2EditorScript, canSaveV2EditorScript } from "../lib/practice-v2-editor";
import { getV2EditorNavigation } from "../lib/practice-v2-editor-navigation";
import { getV2EditorChangeSummary } from "../lib/practice-v2-editor-changes";
import { freshV2EditorHistory, selectV2EditorHistory, editV2EditorHistory, undoV2EditorHistory, redoV2EditorHistory, type V2EditorHistory } from "../lib/practice-v2-editor-history";
import type { V2ValidationReport } from "../lib/practice-v2-validator";
import { applyV2StructureAction, getV2BranchSummary, type V2StructureAction } from "../lib/practice-v2-structure";
import { applyV2BranchAction, getV2BranchPoseIds, getV2RejoinCandidates, type V2BranchAction } from "../lib/practice-v2-branches";
import { getV2EditorialBranchLanes, getV2CueWindows, replaceV2VisiblePose } from "../lib/practice-v2-editor-ergonomics";
import { convertV2UnitToSelfPaced, type V2SelfPacedSetup } from "../lib/practice-v2-self-paced-editor";
import { createV2SelfPacedUnit, type V2NewSelfPacedSetup } from "../lib/practice-v2-new-self-paced";
import { V2_FAMILY_EDITOR_FORMAT, findV2HoldFamily, editV2HoldAlternative, editV2HoldCueScope, HOLD_ALTERNATIVE_LIMIT, type V2FamilyCatalogue } from "../lib/practice-v2-family-editor";
import YasuragiWorkshopNav from "./YasuragiWorkshopNav";
import { practiceWorkspaceHref } from "../lib/practice-workspace-context";
import { coverPrivatePreviewUrl } from "../lib/practice-cover-id";
import styles from "../styles/YasuragiV2VisualEditor.module.css";

type PosePhoto = { id: string; name: string; imageUrl: string | null; validated?: boolean };
type CatalogueResponse = { ok?: boolean; error?: string; poses?: PosePhoto[]; activeCount?: number; withoutImages?: number };
type Loaded = {
  ok?: boolean;
  error?: string;
  draft?: { draftId: string; sha256: string; script: V2Practice };
  report?: V2ValidationReport;
  poses?: Record<string, PosePhoto>;
  draftId?: string;
};
const API = "/api/admin/yasuragi/practices/v2";
const COVERS_API = "/api/admin/yasuragi/covers";
const SECOND = (value: number) => `${Math.round(value)} mp`;
const labels: Record<V2Node["type"], string> = { hold: "Tartás", sequence: "Mozgássor", choice: "Választás" };
const emptyCue = (used: readonly V2Cue[]): V2Cue => {
  let index = used.length + 1;
  while (used.some(cue => cue.id === `m_${index}`)) index++;
  return {
    id: `m_${index}`, atLocalSec: 0, latestStartLocalSec: 0, minVisibleSec: 2, maxVisibleSec: 6,
    text: { full: "Új mozgási vagy légzési útmutatás.", mini: "Új útmutatás." },
  };
};

function PoseImage({ id, poses }: { id: string; poses: Record<string, PosePhoto> }) {
  const pose = poses[id];
  return <figure className={styles.pose}>
    <div className={styles.poseArtwork}>
      {pose?.imageUrl ? <img src={pose.imageUrl} alt={pose.name || id} /> : <div className={styles.missing} role="img" aria-label={`Nem elérhető illusztráció: ${pose?.name || id}`}>Kép hiányzik</div>}
    </div>
    <figcaption>{pose?.name || id}</figcaption>
  </figure>;
}

function TextFields({ label, value, change }: { label: string; value: V2Text; change: (key: keyof V2Text, next: string) => void }) {
  return <fieldset className={styles.fieldset}>
    <legend>{label}</legend>
    <label>Teljes vezetőszöveg
      <textarea rows={3} maxLength={1800} value={value.full} onChange={event => change("full", event.target.value)} />
    </label>
    <label>Rövid vezetőszöveg
      <textarea rows={2} maxLength={600} value={value.mini} onChange={event => change("mini", event.target.value)} />
    </label>
  </fieldset>;
}

function Numeric({ title, value, min, max, change }: { title: string; value: number; min: number; max: number; change: (value: number) => void }) {
  return <label>{title}
    <input type="number" inputMode="numeric" min={min} max={max} step={1} value={value} onChange={event => change(Number(event.target.value))} />
  </label>;
}

/** Uses only illustrated poses already returned by the private draft API. */
function PosePicker({ node, poses, disabled, onSwap, catalogueLoaded, catalogueLoading, catalogueError, onLoadCatalogue, activeCount, withoutImages }: {
  node: Extract<V2Node, { type: "hold" | "sequence" }>;
  poses: Record<string, PosePhoto>;
  disabled: boolean;
  onSwap: (slot: number, poseId: string) => void;
  catalogueLoaded: boolean;
  catalogueLoading: boolean;
  catalogueError: string;
  onLoadCatalogue: () => void;
  activeCount: number;
  withoutImages: number;
}) {
  const [query, setQuery] = useState("");
  const [slot, setSlot] = useState(0);
  const slots = node.type === "hold" ? [node.poseId] : node.poseIds;
  const activeSlot = Math.min(slot, slots.length - 1);
  const term = query.trim().toLocaleLowerCase("hu-HU");
  const all = Object.values(poses).filter(pose => pose.imageUrl).sort((a, b) => a.name.localeCompare(b.name, "hu"));
  const matches = all.filter(pose => !term || `${pose.name} ${pose.id}`.toLocaleLowerCase("hu-HU").includes(term));
  return <fieldset className={styles.fieldset}>
    <legend>Ászanák · képes választó</legend>
    <div className={styles.catalogueLoader}>
      <p className={styles.hint}>A helyi képek azonnal használhatók. A teljes aktív, képpel rendelkező ászanatár külön, admin-jogosultsággal tölthető be. A katalógusstátusz nem jelent szakmai jóváhagyást.</p>
      <button type="button" disabled={disabled || catalogueLoading} onClick={onLoadCatalogue}>
        {catalogueLoading ? "Ászanatár betöltése…" : catalogueLoaded ? "Ászanatár frissítése" : "Teljes ászanatár betöltése"}
      </button>
      {catalogueLoaded && <small role="status">{activeCount} aktív ászana · {activeCount - withoutImages} választható képpel · {withoutImages} kép nélkül</small>}
      {catalogueError && <small role="alert" className={styles.catalogueError}>{catalogueError}</small>}
    </div>
    <div className={styles.poseSlotList} role="group" aria-label="Képpozíció kiválasztása">
      {slots.map((id, index) => <button key={`${index}-${id}`} type="button" aria-pressed={activeSlot === index}
        className={activeSlot === index ? styles.activePoseSlot : ""} onClick={() => setSlot(index)}>
        {slots.length > 1 ? `${index + 1}. kép` : "Tartás"} · {poses[id]?.name || id}
      </button>)}
    </div>
    <label>Ászana keresése<input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Név vagy azonosító" /></label>
    <p className={styles.hint} role="status">{matches.length} találat · legfeljebb 24 kép látható</p>
    <div className={styles.posePickerResults} role="group" aria-label="Keresett ászanák">
      {matches.slice(0, 24).map(pose => <button key={pose.id} type="button" disabled={disabled || pose.id === slots[activeSlot]}
        aria-label={`${pose.name}, ${pose.id === slots[activeSlot] ? "jelenlegi ászana" : "ászana kiválasztása"}`}
        className={pose.id === slots[activeSlot] ? styles.currentPose : ""}
        onClick={() => onSwap(activeSlot, pose.id)}>
        <img src={pose.imageUrl!} alt="" loading="lazy" />
        <span>{pose.name}</span>
        {catalogueLoaded && <small>{pose.validated ? "Validált ászana" : "Szakmai validáció nincs igazolva"}</small>}
      </button>)}
      {matches.length === 0 && <p className={styles.hint}>Nincs ilyen ászana a betöltött képek között.</p>}
    </div>
  </fieldset>;
}

/** Saved family membership is a suggestion, not an instruction to switch the physical pose. */
function HoldFamilyPicker({ node, poses, catalogue, loading, error, disabled, onLoad, onEdit }: {
  node: V2HoldNode; poses: Record<string, PosePhoto>; catalogue: V2FamilyCatalogue | null;
  loading: boolean; error: string; disabled: boolean; onLoad: () => void;
  onEdit: (kind: "add" | "remove", poseId: string) => void;
}) {
  const family = findV2HoldFamily(catalogue, node.poseId);
  const alternatives = node.alternatives ?? [];
  const baseReady = Boolean(family?.members.find(member => member.poseId === node.poseId)?.photo);
  return <fieldset className={`${styles.fieldset} ${styles.familyEditor}`}>
    <legend>Pózcsalád · a tartás választható változatai</legend>
    <p className={styles.hint}>A család nem automatikus helyettesítési lista. Csak az itt külön hozzáadott ászanák jelennek meg a gyakorlás változatválasztójában. Az alappóz és az időzítés nem változik.</p>
    <button type="button" disabled={disabled || loading} onClick={onLoad}>{loading ? "Pózcsaládok betöltése…" : catalogue ? "Mentett pózcsaládok frissítése" : "Mentett pózcsaládok betöltése"}</button>
    {error && <p role="alert" className={styles.catalogueError}>{error}</p>}
    {catalogue && catalogue.source !== "stored" && <p role="status" className={styles.hint}>Még nincs elmentett családregiszter. A repó-pilot nem választható forrás.</p>}
    {catalogue && !catalogue.referencesValid && <p role="alert" className={styles.catalogueError}>A mentett regiszterben feloldhatatlan hivatkozás van. Rendezd a Pózcsaládok adminnézetében; innen nem adható hozzá új változat.</p>}
    {catalogue && catalogue.source === "stored" && catalogue.referencesValid && !family && <p className={styles.hint}>Az alappóz önálló ászana, nincs mentett családja.</p>}
    {catalogue && !catalogue.sourceRevisionMatches && <p className={styles.hint}>Az ászanatár a családbesorolás mentése óta változott. A képek és állapotok az új olvasásból származnak; a szakmai egyezést ellenőrizd.</p>}
    {family && <div className={styles.familyGroup}>
      <strong>{family.labelHu}</strong><p className={styles.hint}>{family.rationaleHu}</p>
      {!baseReady && <p role="alert" className={styles.catalogueError}>Az alappóz jelenleg nem választható aktív, közzétett, képpel rendelkező tagként.</p>}
      <div className={styles.familyMembers}>
        {family.members.filter(member => member.poseId !== node.poseId).map(member => <article key={member.poseId} className={styles.familyMember}>
          {member.photo && <img src={member.photo.imageUrl} alt={member.nameHu} loading="lazy" />}
          <div><strong>{member.nameHu}</strong><p>{member.differenceHu}</p>
            <small>{member.unavailableReason ?? (member.photo?.validated ? "Validált ászana" : "Szakmai validáció nincs igazolva")}</small>
          </div>
          <button type="button" disabled={disabled || loading || !baseReady || !member.photo || alternatives.includes(member.poseId) || alternatives.length >= HOLD_ALTERNATIVE_LIMIT}
            onClick={() => onEdit("add", member.poseId)}>{alternatives.includes(member.poseId) ? "Hozzáadva" : "Hozzáadás ehhez a tartáshoz"}</button>
        </article>)}
      </div>
    </div>}
    <div className={styles.familyGroup}>
      <strong>Ebben a tartásban engedélyezett ({alternatives.length}/{HOLD_ALTERNATIVE_LIMIT})</strong>
      {alternatives.length === 0 && <p className={styles.hint}>Csak az alappóz szerepel.</p>}
      {alternatives.map(id => {
        const linked = node.guidance.cues.some(cue => cue.poseIds?.includes(id));
        const member = family?.members.find(item => item.poseId === id);
        const availability = catalogue && (catalogue.source !== "stored" || !catalogue.referencesValid || !member?.photo);
        return <article className={styles.familyMember} key={id}>
          {poses[id]?.imageUrl ? <img src={poses[id].imageUrl!} alt={poses[id].name || id} loading="lazy" /> : <span className={styles.familyMissing}>Nincs kép</span>}
          <div><strong>{poses[id]?.name || member?.nameHu || id}</strong>
            {availability && <small>Nem elérhető a jelenlegi családi ajánlásban; a korábban szerkesztett hivatkozás megmaradt.</small>}
            {linked && <small>Az M-instrukciók hivatkozását előbb rendezd.</small>}
          </div>
          <button type="button" disabled={disabled || linked} onClick={() => onEdit("remove", id)}>Változat eltávolítása</button>
        </article>;
      })}
    </div>
    <p className={styles.hint}>A T-alapvezetés, az eszköztippek, az időzítés és a saját ritmusú kilépés közös. A pózhoz kötött M nem garantált belépési útmutató: késői váltáskor a korábbi időablak nem indul újra. Csak összeegyeztethető változatokat adj hozzá; eltérő belépéshez, időhöz vagy kilépéshez külön választási ág szükséges.</p>
  </fieldset>;
}

function HoldCueScope({ node, cue, poses, disabled, onEdit }: {
  node: V2HoldNode; cue: V2Cue; poses: Record<string, PosePhoto>; disabled: boolean;
  onEdit: (action: { kind: "all" } | { kind: "toggle"; poseId: string }) => void;
}) {
  const ids = [...new Set([node.poseId, ...(node.alternatives ?? []), ...(cue.poseIds ?? [])])];
  return <div className={styles.familyGroup}>
    <strong>M · alkalmazási kör</strong>
    <div className={styles.cueScope} role="group" aria-label={`${cue.id} alkalmazási köre`}>
      <button type="button" aria-pressed={cue.poseIds === undefined} disabled={disabled || cue.poseIds === undefined} onClick={() => onEdit({ kind: "all" })}>Minden változat</button>
      {ids.map(id => <button key={id} type="button" aria-pressed={cue.poseIds?.includes(id) ?? false}
        disabled={disabled || (cue.poseIds?.length === 1 && cue.poseIds.includes(id))}
        onClick={() => onEdit({ kind: "toggle", poseId: id })}>{poses[id]?.name || id}{id === node.poseId ? " · alap" : ""}</button>)}
    </div>
    <p className={styles.hint}>{cue.poseIds === undefined ? "Közös M. Konkrét póz kijelölésével szűkítheted." : "Csak a kijelölt pózokra vonatkozik. A Minden változat gombbal teheted közössé."}</p>
  </div>;
}

/** Explicit pose-first creation, separate from the existing post-creation pose swapper. */
function NewUnitComposer({ kind, poses, disabled, catalogueLoaded, catalogueLoading, catalogueError, onLoadCatalogue, onCreate, onCancel }: {
  kind: "hold" | "sequence" | "transition";
  poses: Record<string, PosePhoto>;
  disabled: boolean;
  catalogueLoaded: boolean;
  catalogueLoading: boolean;
  catalogueError: string;
  onLoadCatalogue: () => void;
  onCreate: (poseIds: string[], setup?: V2NewSelfPacedSetup) => void;
  onCancel: () => void;
}) {
  const count = kind === "hold" ? 1 : 2;
  const [selectedIds, setSelectedIds] = useState<string[]>(Array(count).fill(""));
  const [slot, setSlot] = useState(0);
  const [query, setQuery] = useState("");
  const [timingMode, setTimingMode] = useState<"fixed" | "self_paced">("fixed");
  const [maxActiveSec, setMaxActiveSec] = useState(60);
  const [typicalActiveSec, setTypicalActiveSec] = useState(45);
  const [exitDurationSec, setExitDurationSec] = useState(15);
  const [guidanceText, setGuidanceText] = useState<V2Text>({ full: "", mini: "" });
  const [exitText, setExitText] = useState<V2Text>({ full: "", mini: "" });
  const validText = (text: V2Text) => Boolean(text.full.trim() && text.mini.trim() && text.full.length <= 1800 && text.mini.length <= 600);
  const validSelfPaced = Number.isSafeInteger(maxActiveSec) && maxActiveSec >= 1 && maxActiveSec <= 7200
    && Number.isSafeInteger(typicalActiveSec) && typicalActiveSec >= 1 && typicalActiveSec <= maxActiveSec
    && Number.isSafeInteger(exitDurationSec) && exitDurationSec >= 5 && exitDurationSec <= 300
    && validText(guidanceText) && validText(exitText);
  const term = query.trim().toLocaleLowerCase("hu-HU");
  const available = Object.values(poses).filter(pose => pose.imageUrl)
    .sort((a, b) => a.name.localeCompare(b.name, "hu") || a.id.localeCompare(b.id));
  const matches = available.filter(pose => !term || `${pose.name} ${pose.id}`.toLocaleLowerCase("hu-HU").includes(term));
  const ready = selectedIds.length === count && selectedIds.every(id => id && poses[id]?.imageUrl) && new Set(selectedIds).size === count;
  const selectPose = (poseId: string) => {
    if (disabled || !poses[poseId]?.imageUrl || selectedIds.some((id, i) => i !== slot && id === poseId)) return;
    setSelectedIds(current => current.map((id, index) => index === slot ? poseId : id));
    if (count === 2 && slot === 0 && !selectedIds[1]) setSlot(1);
  };
  return <div className={styles.newUnitComposer} role="group" aria-label="Új egység ászanáinak kiválasztása">
    <h4>{kind === "hold" ? "Új tartás · ászana" : kind === "transition" ? "Új átvezetés · képsorrend" : "Új mozgássor · képsorrend"}</h4>
    <p className={styles.hint}>Válaszd ki {count === 1 ? "a tartás ászanáját" : "a két különböző ászanát a megjelenés sorrendjében"}, majd erősítsd meg a beszúrást. A katalógusbeli aktív státusz nem jelent szakmai validációt.</p>
    <div className={styles.newUnitSlots} role="group" aria-label="Új egység képsorrendje">
      {selectedIds.map((id, index) => <button key={index} type="button" disabled={disabled} aria-pressed={slot === index}
        className={slot === index ? styles.newUnitActiveSlot : ""} onClick={() => setSlot(index)}>
        <span>{count === 1 ? "Tartás" : `${index + 1}. kép`}</span>
        {id && poses[id]?.imageUrl ? <img src={poses[id].imageUrl!} alt="" /> : <span className={styles.newUnitEmpty}>Válassz ászanát</span>}
        <small>{id ? poses[id]?.name || id : "Még nincs kiválasztva"}</small>
      </button>)}
    </div>
    <div className={styles.catalogueLoader}>
      <button type="button" disabled={disabled || catalogueLoading} onClick={onLoadCatalogue}>
        {catalogueLoading ? "Ászanatár betöltése…" : catalogueLoaded ? "Teljes ászanatár frissítése" : "Teljes ászanatár betöltése"}
      </button>
      {catalogueError && <small role="alert" className={styles.catalogueError}>{catalogueError}</small>}
    </div>
    <label>Ászana keresése az új egységhez<input type="search" value={query} disabled={disabled} onChange={event => setQuery(event.target.value)} placeholder="Név vagy azonosító" /></label>
    <p className={styles.hint} role="status">{matches.length} találat · legfeljebb 24 kép jelenik meg</p>
    <div className={styles.posePickerResults} role="group" aria-label="Új egység választható ászanái">
      {matches.slice(0, 24).map(pose => {
        const takenElsewhere = selectedIds.some((id, index) => index !== slot && id === pose.id);
        return <button key={pose.id} type="button" disabled={disabled || takenElsewhere}
          aria-label={`${pose.name}${takenElsewhere ? ", másik képpozícióban már kiválasztva" : ", kiválasztás"}`}
          className={selectedIds[slot] === pose.id ? styles.currentPose : ""}
          aria-pressed={selectedIds[slot] === pose.id} onClick={() => selectPose(pose.id)}>
          <img src={pose.imageUrl!} alt="" loading="lazy" />
          <span>{pose.name}</span>
          {catalogueLoaded && <small>{pose.validated ? "Validált ászana" : "Szakmai validáció nincs igazolva"}</small>}
        </button>;
      })}
      {matches.length === 0 && <p className={styles.hint}>Nincs ilyen, képpel rendelkező ászana a betöltött kínálatban.</p>}
    </div>
    <fieldset className={styles.newUnitTiming}>
      <legend>Időzítés az új egységhez</legend>
      <div className={styles.timingModeChoices} role="group" aria-label="Új egység időzítési módja">
        <button type="button" disabled={disabled} aria-pressed={timingMode === "fixed"}
          className={timingMode === "fixed" ? styles.timingModeActive : ""} onClick={() => setTimingMode("fixed")}>Rögzített idő</button>
        <button type="button" disabled={disabled} aria-pressed={timingMode === "self_paced"}
          className={timingMode === "self_paced" ? styles.timingModeActive : ""} onClick={() => setTimingMode("self_paced")}>Saját ritmus · Kész</button>
      </div>
      {timingMode === "self_paced" ? <div className={styles.newUnitSelfPaced}>
        <p className={styles.hint}>Írd meg az alapvezetést és a Kész utáni átvezetést is. A Kész nem kihagyja, hanem elindítja a kötelező kilépési szakaszt; nincs kötelező minimális aktív idő.</p>
        <div className={styles.timeGrid}>
          <Numeric title="Aktív felső korlát (mp)" value={maxActiveSec} min={1} max={7200} change={setMaxActiveSec} />
          <Numeric title="Becsült aktív idő (mp)" value={typicalActiveSec} min={1} max={7200} change={setTypicalActiveSec} />
          <Numeric title="Kilépési átvezetés (mp)" value={exitDurationSec} min={5} max={300} change={setExitDurationSec} />
        </div>
        <TextFields label="T · Új szakasz alapvezetése" value={guidanceText}
          change={(key, value) => setGuidanceText(current => ({ ...current, [key]: value }))} />
        <TextFields label="Kilépési átvezetés · külön megírt szöveg" value={exitText}
          change={(key, value) => setExitText(current => ({ ...current, [key]: value }))} />
        <p className={styles.hint}>Becsült idő az átvezetéssel: {typicalActiveSec + exitDurationSec} mp. A teljes gyakorlat időkeretét a v2 validátor ellenőrzi.</p>
      </div> : <p className={styles.hint}>Alapesetben 60 mp-es, rögzített idejű egység jön létre, amelynek T-szövege utólag szerkeszthető.</p>}
    </fieldset>
    <div className={styles.newUnitActions}>
      <button type="button" disabled={disabled || !ready || (timingMode === "self_paced" && !validSelfPaced)}
        onClick={() => onCreate([...selectedIds], timingMode === "self_paced" ? {
          guidanceText, timing: { maxActiveSec, typicalActiveSec, exitDurationSec, exitText },
        } : undefined)}>{timingMode === "self_paced" ? "Saját ritmusú egység beszúrása" : "Egység beszúrása"}</button>
      <button type="button" disabled={disabled} onClick={onCancel}>Mégse</button>
    </div>
    <p className={styles.hint}>A kiválasztott ászana aktív státusza nem jelent szakmai jóváhagyást. Nem történik publikálás; a mentés külön ellenőrzést igényel.</p>
  </div>;
}

/** The exit phase must be authored before the timing mode changes. */
function SelfPacedComposer({ node, disabled, onCreate, onCancel }: {
  node: Extract<V2Node, { type: "hold" | "sequence" }>;
  disabled: boolean;
  onCreate: (setup: V2SelfPacedSetup) => void;
  onCancel: () => void;
}) {
  const initial = Math.min(7200, node.timing.mode === "fixed" ? node.timing.durationSec : 60);
  const [maxActiveSec, setMaxActiveSec] = useState(initial);
  const [typicalActiveSec, setTypicalActiveSec] = useState(initial);
  const [exitDurationSec, setExitDurationSec] = useState(15);
  const [exitText, setExitText] = useState<V2Text>({ full: "", mini: "" });
  const valid = Number.isInteger(maxActiveSec) && maxActiveSec >= 1 && maxActiveSec <= 7200
    && Number.isInteger(typicalActiveSec) && typicalActiveSec >= 1 && typicalActiveSec <= maxActiveSec
    && Number.isInteger(exitDurationSec) && exitDurationSec >= 5 && exitDurationSec <= 300
    && exitText.full.trim().length > 0 && exitText.full.length <= 1800
    && exitText.mini.trim().length > 0 && exitText.mini.length <= 600;
  return <section className={styles.selfPacedComposer} aria-label="Saját ritmusúvá alakítás">
    <h4>Saját ritmusú szakasz kialakítása</h4>
    <p className={styles.hint}>A Kész azonnal indítható, de <strong>nem léptet tovább közvetlenül</strong>: előbb végigfut a megírt kilépési átvezetés. Ugyanez történik a maximális aktív idő elérésekor.</p>
    <div className={styles.timeGrid}>
      <Numeric title="Aktív felső korlát (mp)" value={maxActiveSec} min={1} max={7200} change={setMaxActiveSec} />
      <Numeric title="Becsült aktív idő (mp)" value={typicalActiveSec} min={1} max={7200} change={setTypicalActiveSec} />
      <Numeric title="Kilépési átvezetés (mp)" value={exitDurationSec} min={5} max={300} change={setExitDurationSec} />
    </div>
    <TextFields label="Kilépési átvezetés · saját szöveg szükséges" value={exitText}
      change={(key, value) => setExitText(current => ({ ...current, [key]: value }))} />
    <p className={styles.hint}>Az eredeti rögzített szakasz időtartama {node.timing.mode === "fixed" ? node.timing.durationSec : "?"} mp. Saját ritmusnál a teljes becsült idő: {Number.isFinite(typicalActiveSec + exitDurationSec) ? typicalActiveSec + exitDurationSec : "—"} mp; a legrövidebb út csak az átvezetés időtartamát tartalmazza. A teljes gyakorlat útvonalait a validátor újraellenőrzi.</p>
    <div className={styles.newUnitActions}>
      <button type="button" disabled={disabled || !valid} onClick={() => onCreate({ maxActiveSec, typicalActiveSec, exitDurationSec, exitText })}>Saját ritmusúvá alakítás</button>
      <button type="button" disabled={disabled} onClick={onCancel}>Mégse</button>
    </div>
  </section>;
}

export default function YasuragiV2VisualEditor({ draftId }: { draftId: string }) {
  const [editor, setEditor] = useState<V2EditorHistory | null>(null);
  const [studioView, setStudioView] = useState<"overview" | "editor">("overview");
  const script = editor?.script ?? null;
  const selected = editor?.selected ?? "catalogue";
  const setSelected = (selection: string | ((previous: string) => string)) => {
    setEditor(previous => previous ? selectV2EditorHistory(previous,
      typeof selection === "function" ? selection(previous.selected) : selection) : previous);
  };
  const focusSequence = useRef(0);
  const focusedField = useRef<{ element: EventTarget; group: string } | null>(null);
  const handleEditorFocus = (event: FocusEvent<HTMLElement>) => {
    if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) {
      focusedField.current = { element: event.target, group: `field-${++focusSequence.current}` };
    } else focusedField.current = null;
  };
  const handleEditorBlur = (event: FocusEvent<HTMLElement>) => {
    if (focusedField.current?.element === event.target) focusedField.current = null;
  };
  const [base, setBase] = useState("");
  const [poses, setPoses] = useState<Record<string, PosePhoto>>({});
  const [catalogue, setCatalogue] = useState<Record<string, PosePhoto> | null>(null);
  const [catalogueLoading, setCatalogueLoading] = useState(false);
  const [catalogueError, setCatalogueError] = useState("");
  const [catalogueCounts, setCatalogueCounts] = useState({ activeCount: 0, withoutImages: 0 });
  const [familyCatalogue, setFamilyCatalogue] = useState<V2FamilyCatalogue | null>(null);
  const [familyLoading, setFamilyLoading] = useState(false);
  const [familyError, setFamilyError] = useState("");
  const [full, setFull] = useState(true);
  const [report, setReport] = useState<V2ValidationReport | null>(null);
  const [validated, setValidated] = useState("");
  const [busy, setBusy] = useState(false);
  const [coverBusy, setCoverBusy] = useState(false);
  const coverUploadLock = useRef(false);
  const [coverError, setCoverError] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [savedId, setSavedId] = useState("");
  const [loading, setLoading] = useState(true);
  const [branchUnit, setBranchUnit] = useState<"hold" | "transition">("hold");
  const [joinChoice, setJoinChoice] = useState("");
  const [newOptionTarget, setNewOptionTarget] = useState("");
  const [createKind, setCreateKind] = useState<"hold" | "sequence" | "transition" | null>(null);
  const [selfPacedFor, setSelfPacedFor] = useState<string | null>(null);
  const latest = useRef("");
  const inspectorRef = useRef<HTMLElement | null>(null);
  const timelineRef = useRef<HTMLElement | null>(null);
  const previewRef = useRef<HTMLElement | null>(null);
  const familyPhotos = useMemo(() => Object.fromEntries((familyCatalogue?.families ?? []).flatMap(family => family.members.flatMap(member => member.photo ? [[member.poseId, member.photo] as const] : []))), [familyCatalogue]);
  const allPoses = useMemo(() => ({ ...poses, ...familyPhotos, ...(catalogue ?? {}) }), [poses, familyPhotos, catalogue]);
  const serialized = script ? JSON.stringify(script) : "";
  const dirty = Boolean(script && serialized !== base);
  const changeSummary = useMemo(() => script ? getV2EditorChangeSummary(base, script) : null, [base, script]);
  const hasUnsaved = useRef(false);
  const confirmedNavigation = useRef(false);
  hasUnsaved.current = dirty;
  latest.current = serialized;

  // A fresh selection starts at its own controls, not at the previous unit's scroll position.
  useEffect(() => {
    inspectorRef.current?.scrollTo({ top: 0, behavior: "auto" });
    previewRef.current?.scrollTo({ top: 0, behavior: "auto" });
    // Keep the selected item in the independent left pane without moving the whole page.
    const timeline = timelineRef.current;
    const active = timeline?.querySelector<HTMLElement>('[aria-current="step"]');
    if (timeline && active) {
      const bounds = timeline.getBoundingClientRect();
      const item = active.getBoundingClientRect();
      if (item.top < bounds.top + 8) timeline.scrollTop += item.top - bounds.top - 8;
      else if (item.bottom > bounds.bottom - 8) timeline.scrollTop += item.bottom - bounds.bottom + 8;
    }
  }, [selected]);

  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (!hasUnsaved.current || confirmedNavigation.current) return;
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const response = await fetch(`${API}?draft=${encodeURIComponent(draftId)}`, { cache: "no-store", credentials: "same-origin", signal: controller.signal });
        const value = await response.json() as Loaded;
        if (!response.ok || !value.ok || !value.draft || !value.report) throw new Error(value.error || "Nem tölthető be a tervezet.");
        const content = JSON.stringify(value.draft.script);
        setEditor(freshV2EditorHistory(value.draft.script));
        setBase(content);
        setPoses(value.poses ?? {});
        setReport(value.report);
      } catch (cause) {
        if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "Betöltési hiba.");
      } finally { if (!controller.signal.aborted) setLoading(false); }
    })();
    return () => controller.abort();
  }, [draftId]);

  useEffect(() => {
    if (!loading && window.location.hash === "#practice-cover") setStudioView("editor");
  }, [loading]);
  useEffect(() => {
    if (!loading && studioView === "editor" && window.location.hash === "#practice-cover") document.getElementById("practice-cover")?.scrollIntoView({ block: "start" });
  }, [loading, studioView]);

  async function loadFullCatalogue() {
    if (busy || catalogueLoading) return;
    setCatalogueLoading(true);
    setCatalogueError("");
    try {
      const response = await fetch(`${API}/pose-catalogue`, { cache: "no-store", credentials: "same-origin" });
      const value = await response.json() as CatalogueResponse;
      if (!response.ok || !value.ok || !Array.isArray(value.poses))
        throw new Error(value.error || "A teljes ászanatár nem elérhető.");
      const items: Record<string, PosePhoto> = Object.create(null);
      for (const pose of value.poses) {
        if (typeof pose.id !== "string" || !/^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/.test(pose.id) ||
            typeof pose.name !== "string" || typeof pose.imageUrl !== "string" ||
            !pose.imageUrl.startsWith("/") || pose.imageUrl.startsWith("//")) continue;
        items[pose.id] = pose;
      }
      setCatalogue(items);
      setCatalogueCounts({ activeCount: value.activeCount ?? Object.keys(items).length, withoutImages: value.withoutImages ?? 0 });
    } catch (cause) {
      setCatalogue(null);
      setCatalogueCounts({ activeCount: 0, withoutImages: 0 });
      setCatalogueError(cause instanceof Error ? cause.message : "A teljes ászanatár nem tölthető be.");
    } finally { setCatalogueLoading(false); }
  }

  async function loadFamilyCatalogue() {
    if (busy || familyLoading) return;
    setFamilyLoading(true); setFamilyError(""); setFamilyCatalogue(null);
    try {
      const response = await fetch(`${API}/pose-families`, { cache: "no-store", credentials: "same-origin" });
      const value = await response.json() as { ok?: boolean; catalogue?: V2FamilyCatalogue; error?: string };
      if (!response.ok || !value.ok || value.catalogue?.format !== V2_FAMILY_EDITOR_FORMAT || !Array.isArray(value.catalogue.families))
        throw new Error(value.error || "A mentett pózcsaládok nem elérhetők.");
      setFamilyCatalogue(value.catalogue);
    } catch (cause) {
      setFamilyError(cause instanceof Error ? cause.message : "A mentett pózcsaládok nem tölthetők be.");
    } finally { setFamilyLoading(false); }
  }

  const change = useCallback((modify: (next: V2Practice) => void) => {
    const focused = focusedField.current;
    const group = focused && document.activeElement === focused.element ? focused.group : null;
    setEditor(previous => previous ? editV2EditorHistory(previous, modify, group) : previous);
    setValidated(""); setReport(null); setNotice(""); setSavedId(""); setError("");
  }, []);
  async function uploadCover(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    await uploadCoverFile(file);
  }
  async function uploadCoverFile(file: File | undefined) {
    if (!file || !script || busy || coverBusy || coverUploadLock.current) return;
    if (file.size < 30 || file.size > 6_000_000 || !["image/png", "image/webp"].includes(file.type)) {
      setCoverError("6 MB-nál kisebb PNG vagy WebP borítót válassz.");
      return;
    }
    coverUploadLock.current = true; setCoverError(""); setCoverBusy(true);
    try {
      const form = new FormData();
      form.append("file", file);
      const response = await fetch(COVERS_API, { method: "POST", body: form, credentials: "same-origin", cache: "no-store" });
      const payload = await response.json() as { ok?: boolean; assetId?: string; error?: string };
      if (!response.ok || !payload.ok || !payload.assetId || !coverPrivatePreviewUrl(payload.assetId))
        throw new Error(payload.error ?? "A borítófeltöltés nem sikerült.");
      // Deliberately only change the editor's local copy. Do not write an immutable draft here.
      change(next => { next.catalogue.coverAssetId = payload.assetId; });
      setNotice("Borító fogadva a privát tárba. A hivatkozás még csak a helyi másolatban szerepel. Ellenőrizd, majd ments új v2 tervezetverziót.");
    } catch (cause) { setCoverError(cause instanceof Error ? cause.message : "Borítófeltöltési hiba."); }
    finally { coverUploadLock.current = false; setCoverBusy(false); }
  }

  const restoreHistoryStep = (direction: "undo" | "redo") => {
    if (busy) return;
    focusedField.current = null;
    setEditor(previous => previous ? (direction === "undo" ? undoV2EditorHistory(previous) : redoV2EditorHistory(previous)) : previous);
    setCreateKind(null); setSelfPacedFor(null);
    setValidated(""); setReport(null); setNotice(""); setSavedId(""); setError("");
  };
  const onHistoryKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (busy || event.altKey || !(event.ctrlKey || event.metaKey)) return;
    // Do not hijack the browser's native text-field undo or selection behavior.
    const target = event.target;
    if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement || (target instanceof HTMLElement && target.isContentEditable)) return;
    const key = event.key.toLowerCase();
    if (key === "z" && !event.shiftKey && editor?.past.length) {
      event.preventDefault(); restoreHistoryStep("undo");
    } else if (((key === "z" && event.shiftKey) || key === "y") && editor?.future.length) {
      event.preventDefault(); restoreHistoryStep("redo");
    }
  };
  const changeNode = (fn: (node: V2Node) => void) => change(next => {
    const node = next.nodes.find(item => item.id === selected);
    if (node) fn(node);
  });
  const changePair = (target: V2Text, key: keyof V2Text, value: string) => { target[key] = value; };
  const route = useMemo(() => script ? getV2EditorRoute(script) : null, [script]);
  const navigation = useMemo(() => route ? getV2EditorNavigation(route, selected) : null, [route, selected]);
  const branchLanes = useMemo(() => script ? getV2EditorialBranchLanes(script) : [], [script]);
  const node = script?.nodes.find(item => item.id === selected);
  const cueTimeline = useMemo(() => node && node.type !== "choice" ? getV2CueWindows(node) : null, [node]);
  const enabledSave = canSaveV2EditorScript(serialized, base, validated, report?.ok === true, busy || coverBusy);
  const branches = useMemo(() => script ? getV2BranchSummary(script, selected) : [], [script, selected]);
  const canEditStructure = Boolean(node && node.type !== "choice" && !busy);
  const canCreateDecision = Boolean((selected === "entry" && script?.entry.type === "direct") || (node && node.type !== "choice"));
  const firstContinuation = selected === "entry" && script?.entry.type === "direct" ? script.entry.nextNodeId : node && node.type !== "choice" ? node.nextNodeId : "";
  const joins = useMemo(() => script && firstContinuation ? getV2RejoinCandidates(script, firstContinuation) : [], [script, firstContinuation]);
  const usableJoin = joins.includes(joinChoice) ? joinChoice : joins[0] ?? "";
  const poseChoices = useMemo(() => script ? [...new Set([...getV2BranchPoseIds(script), ...Object.keys(catalogue ?? {})])] : [], [script, catalogue]);
  const choiceOptions = selected === "entry" && script?.entry.type === "prestart_choice" ? script.entry.options : node?.type === "choice" ? node.options : null;
  const usableTarget = script && (newOptionTarget === script.endNodeId || script.nodes.some(item => item.id === newOptionTarget))
    ? newOptionTarget : choiceOptions?.[0]?.nextNodeId ?? "";

  function branchAction(action: V2BranchAction) {
    if (!script || busy) return;
    const result = applyV2BranchAction(script, action, Object.keys(catalogue ?? {}).filter(id => Boolean(catalogue?.[id]?.imageUrl)));
    if (!result.ok) { setError(result.error); setNotice(""); return; }
    change(next => { next.nodes = result.script.nodes; next.entry = result.script.entry; });
    setSelected(result.selectedId);
    setError("");
    setNotice(`${result.description} Az eredeti tervezet érintetlen; mentés előtt szerkezeti ellenőrzés szükséges.`);
  }

  function poseAction(slot: number, poseId: string) {
    if (!script || !node || node.type === "choice" || busy) return;
    const result = replaceV2VisiblePose(script, node.id, slot, poseId, Object.keys(allPoses).filter(id => Boolean(allPoses[id]?.imageUrl)));
    if (!result.ok) { setError(result.error); return; }
    change(next => { next.nodes = result.script.nodes; });
    setError("");
    setNotice("Ászanakép cserélve a helyi másolatban. Ellenőrizd a vezetőszöveget és az anatómiai átvezetést; mentés előtt szerkezeti ellenőrzés szükséges.");
  }

  function familyAction(kind: "add" | "remove", poseId: string) {
    if (!script || node?.type !== "hold" || busy || (kind === "add" && familyLoading)) return;
    if (kind === "add" && !window.confirm("A változat hozzáadása valódi gyakorlásbeli választási lehetőség. A közös T/M, eszköztippek, időzítés és kilépés minden változathoz megfelelő, vagy a tervezetben még szerkeszteni fogod. Az M időablaka váltáskor nem indul újra. Hozzáadod?")) return;
    const result = editV2HoldAlternative(script, node.id, { kind, poseId, confirmed: kind === "add" }, familyCatalogue);
    if (!result.ok) { setError(result.error); return; }
    change(next => { next.nodes = result.script.nodes; });
    setNotice("A tartás helyi változatai módosultak. Ellenőrizd a közös és pózhoz kötött vezetést, majd végezd el a szerkezeti ellenőrzést és a lejátszópróbát.");
  }

  function cueScopeAction(cueId: string, action: Parameters<typeof editV2HoldCueScope>[3]) {
    if (!script || node?.type !== "hold" || busy) return;
    const result = editV2HoldCueScope(script, node.id, cueId, action);
    if (!result.ok) { setError(result.error); return; }
    change(next => { next.nodes = result.script.nodes; });
  }

  function structureAction(action: V2StructureAction, newPoseIds?: string[], newSelfPaced?: V2NewSelfPacedSetup) {
    if (!script || !canEditStructure) return;
    if (action === "remove" && !window.confirm("Eltávolítod ezt az egységet a tervezet másolatából? A folytatás összekötését a szerkezeti validátor ellenőrzi.")) return;
    const selection = newPoseIds ? {
      poseIds: newPoseIds,
      allowedPoseIds: Object.values(allPoses).filter(pose => Boolean(pose.imageUrl)).map(pose => pose.id),
    } : undefined;
    const result = newSelfPaced && selection && (action === "add_hold" || action === "add_sequence" || action === "add_transition")
      ? createV2SelfPacedUnit(script, selected, action === "add_hold" ? "hold" : action === "add_transition" ? "transition" : "sequence", selection, newSelfPaced)
      : applyV2StructureAction(script, selected, action, selection);
    if (!result.ok) { setError(result.error); setNotice(""); return; }
    change(next => { next.nodes = result.script.nodes; next.entry = result.script.entry; });
    setSelected(result.selectedId);
    setCreateKind(null);
    setError("");
    setNotice(`${result.description} Az eredeti privát tervezet változatlan; mentés előtt ellenőrzés szükséges.`);
  }

  function convertToSelfPaced(setup: V2SelfPacedSetup) {
    if (!script || busy || !node || node.type === "choice" || node.timing.mode !== "fixed") return;
    const result = convertV2UnitToSelfPaced(script, node.id, setup);
    if (!result.ok) { setError(result.error); setNotice(""); return; }
    change(next => { next.nodes = result.script.nodes; });
    setSelfPacedFor(null);
    setError("");
    setNotice(`${result.description} A szerkezeti ellenőrzést és a vezetőszöveg szakmai átnézését mentés előtt végezd el.`);
  }

  async function inspect(action: "preview" | "save") {
    if (!script || busy || coverBusy || (action === "save" && !enabledSave)) return;
    const checked = JSON.stringify(script);
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch(API, {
        method: "POST", credentials: "same-origin", cache: "no-store",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, source: script }),
      });
      const result = await response.json() as Loaded;
      if (checked !== latest.current) throw new Error("A szöveg ellenőrzés közben változott. Ellenőrizd újra.");
      if (result.report) setReport(result.report);
      if (result.poses) setPoses(result.poses);
      if (!response.ok || !result.ok) { setValidated(""); throw new Error(result.error || "A szerkezeti ellenőrzés hibát talált."); }
      if (action === "preview") {
        setValidated(checked);
        setNotice("Szerkezeti ellenőrzés kész. Az új privát verzió menthető; szakmai jóváhagyás nem történt.");
      } else if (result.draftId) {
        setBase(checked); setEditor(previous => previous ? freshV2EditorHistory(previous.script, previous.selected) : previous);
        setValidated(""); setSavedId(result.draftId);
        setNotice(`Új, változtathatatlan privát verzió mentve: ${result.draftId}. Az eredeti tervezet megmaradt.`);
      }
    } catch (cause) { setError(cause instanceof Error ? cause.message : "V2 szerkesztői hiba."); }
    finally { setBusy(false); }
  }

  const jumpToInspector = (section: "timing" | "poses" | "t" | "m" | "e" | "structure") => {
    const details = inspectorRef.current?.querySelector<HTMLDetailsElement>(`details[data-editor-section="${section}"]`);
    if (!details) return;
    details.open = true;
    details.scrollIntoView({ behavior: "smooth", block: "start", inline: "nearest" });
    details.querySelector<HTMLElement>("summary")?.focus({ preventScroll: true });
  };

  const discardChanges = () => {
    if (!dirty || busy) return;
    if (!window.confirm("Elveted az összes helyi módosítást, beleértve az új vagy átrendezett egységeket is? A legutóbbi mentett változat áll vissza.")) return;
    try {
      const restored = JSON.parse(base) as V2Practice;
      if (!Array.isArray(restored.nodes)) throw new Error("Nem érhető el a mentett kiinduló állapot.");
      setEditor(previous => freshV2EditorHistory(restored, previous && (
        previous.selected === "catalogue" || previous.selected === "entry" ||
        restored.nodes.some(item => item.id === previous.selected)) ? previous.selected : "catalogue"));
      setCreateKind(null); setSelfPacedFor(null); setReport(null); setValidated("");
      setError(""); setSavedId("");
      setNotice("A helyi módosításokat elvetetted. A mentett változat változatlan maradt.");
    } catch { setError("A mentett változat nem állítható vissza. Nem történt módosítás."); }
  };

  const navAway = (url: string) => {
    if (!dirty || window.confirm("Nem mentett módosításaid vannak. Biztosan elhagyod a szerkesztőt?")) {
      confirmedNavigation.current = true;
      window.location.assign(url);
    }
  };
  const guardNavLinks = (event: MouseEvent<HTMLDivElement>) => {
    if (!dirty || !(event.target instanceof Element) || !event.target.closest("a[href]")) return;
    if (!window.confirm("Nem mentett módosításaid vannak. Biztosan elhagyod a szerkesztőt?")) event.preventDefault();
    else confirmedNavigation.current = true;
  };

  if (loading) return <main className={styles.page}><p role="status">V2 tervezet betöltése…</p></main>;
  if (!script) return <main className={styles.page}><p role="alert">{error || "A tervezet nem érhető el."}</p><a href={practiceWorkspaceHref(draftId)}>Vissza a gyakorláshoz</a></main>;

  const imageIds = node?.type === "hold" ? [node.poseId] : node?.type === "sequence" ? node.poseIds : [];
  const editorText = (value: V2Text | undefined) => value ? (full ? value.full : value.mini) : "";
  const activeText = node?.type === "choice" ? editorText(node.question) : node ? editorText(node.guidance.t) : script.entry.type === "prestart_choice" && selected === "entry" ? editorText(script.entry.question) : "";

  const optionsEditor = (options: V2ChoiceOption[], set: (index: number, fn: (option: V2ChoiceOption) => void) => void) => <div className={styles.optionsEditor}>
    <div className={styles.catalogueLoader}>
      <p className={styles.hint}>A választáskártyákhoz is használhatsz képet a teljes aktív ászanatárból. Az új kép nem változtatja meg az útvonalat és nem jelent szakmai jóváhagyást.</p>
      <button type="button" disabled={busy || catalogueLoading} onClick={() => void loadFullCatalogue()}>
        {catalogueLoading ? "Ászanatár betöltése…" : catalogue ? "Ászanatár frissítése" : "Teljes ászanatár betöltése"}
      </button>
      {catalogue && <small role="status">{catalogueCounts.activeCount - catalogueCounts.withoutImages} választható ászanakép</small>}
      {catalogueError && <small role="alert" className={styles.catalogueError}>{catalogueError}</small>}
    </div>
    {options.map((option, index) => <fieldset className={styles.fieldset} key={option.id}>
      <legend>{index + 1}. út · {option.id}</legend>
      <label>Felirat<input value={option.label} maxLength={200} onChange={event => set(index, item => { item.label = event.target.value; })} /></label>
      <label>Rövid felirat<input value={option.miniLabel} maxLength={120} onChange={event => set(index, item => { item.miniLabel = event.target.value; })} /></label>
      <div className={styles.branchControls}>
        <label>Választáskép
          <select value={option.imagePoseId} disabled={busy} onChange={event => branchAction({ kind: "set_image", selectedId: selected, optionId: option.id, poseId: event.target.value })}>
            {!poseChoices.includes(option.imagePoseId) && <option value={option.imagePoseId}>{option.imagePoseId} (már beállított)</option>}
            {poseChoices.map(id => <option key={id} value={id}>{allPoses[id]?.name || id}{catalogue?.[id] && !catalogue?.[id]?.validated ? " · nincs szakmai validáció" : ""}</option>)}
          </select>
        </label>
        <label>Folytatási cél / újracsatlakozás
          <select value={option.nextNodeId} disabled={busy} onChange={event => branchAction({ kind: "set_target", selectedId: selected, optionId: option.id, targetId: event.target.value })}>
            <option value={script.endNodeId}>Gyakorlás vége · {script.endNodeId}</option>
            {script.nodes.map(item => <option key={item.id} value={item.id}>{item.name} · {item.id}</option>)}
          </select>
        </label>
        <label>Elérhetőség
          <select value={option.availability ?? "active"} disabled={busy} onChange={event => branchAction({ kind: "set_availability", selectedId: selected, optionId: option.id, availability: event.target.value as "active" | "blocked_missing_pose" })}>
            <option value="active">Választható</option><option value="blocked_missing_pose">Blokkolt – hiányzó ászana</option>
          </select>
        </label>
      </div>
      <div className={styles.branchOptionActions}>
        <button type="button" disabled={busy || option.availability === "blocked_missing_pose" || (selected === "entry" ? script.entry.type === "prestart_choice" && script.entry.defaultOptionId === option.id : node?.type === "choice" && node.defaultOptionId === option.id)} onClick={() => branchAction({ kind: "set_default", selectedId: selected, optionId: option.id })}>Alapfolytatásnak</button>
        {options.length > 2 && <button className={styles.danger} type="button" disabled={busy} onClick={() => { if (window.confirm("Eltávolítod ezt a választási opciót? A szerkesztő nem töröl rejtetten ágakat; ha egy egység elérhetetlenné válna, a műveletet elutasítja.")) branchAction({ kind: "remove_option", selectedId: selected, optionId: option.id }); }}>Opció törlése</button>}
      </div>
      <p className={styles.hint}>Az átkötés csak akkor érvényes, ha nem marad elérhetetlen egység vagy körkörös útvonal.</p>
    </fieldset>)}
    {options.length < 8 && <div className={styles.newBranch}>
      <label>Új opció célpontja
        <select value={usableTarget} disabled={busy} onChange={event => setNewOptionTarget(event.target.value)}>
          <option value={script.endNodeId}>Gyakorlás vége</option>
          {script.nodes.map(item => <option key={item.id} value={item.id}>{item.name} · {item.id}</option>)}
        </select>
      </label>
      <button type="button" disabled={busy || !usableTarget} onClick={() => branchAction({ kind: "add_option", selectedId: selected, targetId: usableTarget })}>+ Folytatási lehetőség</button>
    </div>}
  </div>;

  return <main className={styles.page} onKeyDown={onHistoryKeyDown} onFocusCapture={handleEditorFocus} onBlurCapture={handleEditorBlur}>
    <div onClickCapture={guardNavLinks}><YasuragiWorkshopNav format="v2" compact /></div>
    <header className={styles.header}>
      <div className={styles.headerIdentity}>
        <span className={styles.eyebrow}>YASURAGI · PRACTICE STUDIO</span>
        <h1 title={script.title}>{script.title}</h1>
        <details className={styles.sourceDetails}><summary>Tervezet adatai</summary>
          <span>Gyakorlás: {script.practiceId}</span><span>Kiinduló verzió: {draftId}</span>
        </details>
      </div>
      <div className={styles.topActions}>
        <span className={dirty ? styles.dirty : styles.clean} role="status">{dirty ? `Nem mentett módosítások · ${changeSummary?.touchedCount ?? 0} érintett rész` : "Mentett kiinduló állapot"}</span>
        <div className={styles.historyActions} role="group" aria-label="Szerkesztési előzmények">
          <button type="button" disabled={busy || !editor?.past.length} onClick={() => restoreHistoryStep("undo")} title="Utolsó helyi szerkesztés visszavonása (Ctrl+Z)">↶ Visszavonás</button>
          <button type="button" disabled={busy || !editor?.future.length} onClick={() => restoreHistoryStep("redo")} title="Visszavont szerkesztés újra (Ctrl+Y vagy Ctrl+Shift+Z)">↷ Újra</button>
        </div>
        {dirty && <button type="button" className={styles.discardButton} disabled={busy} onClick={discardChanges}>Módosítások elvetése</button>}
        <button type="button" onClick={() => navAway(practiceWorkspaceHref(savedId || draftId))}>Vissza a gyakorláshoz</button>
        <button type="button" disabled={busy || !dirty} onClick={() => void inspect("preview")}>Szerkezeti ellenőrzés</button>
        <button className={styles.primary} type="button" disabled={!enabledSave} onClick={() => void inspect("save")}>Új verzió mentése</button>
      </div>
    </header>
    {error && <p className={styles.error} role="alert">{error}</p>}
    {notice && <p className={styles.notice} role="status">{notice} {savedId && <a href={`/admin/yasuragi/practices/v2/edit/${encodeURIComponent(savedId)}`}>Új verzió megnyitása</a>}</p>}
    {report && <section className={styles.report} aria-live="polite" aria-label="Szerkezeti ellenőrzés">
      <strong>{report.ok ? "Szerkezet rendben" : "Szerkezeti hibák"}</strong>
      <span>{report.nodeCount} egység · {report.availableRouteCount} aktív útvonal · képek: {report.previewImagesAvailable === true ? "rendben" : report.previewImagesAvailable === false ? "hiányoznak" : "nem ellenőrizhetők"}</span>
      {report.errors.length > 0 && <ul>{report.errors.slice(0, 12).map((item, i) => <li key={`${item.path}-${i}`}>{item.path}: {item.message}</li>)}</ul>}
      {report.warnings.length > 0 && <details><summary>Figyelmeztetések ({report.warnings.length})</summary><ul>{report.warnings.map((item, i) => <li key={`${item.path}-${i}`}>{item.path}: {item.message}</li>)}</ul></details>}
    </section>}
    <nav className={styles.studioNav} aria-label="Practice Studio nézetek">
      <button type="button" aria-pressed={studioView === "overview"} onClick={() => setStudioView("overview")}>Áttekintés</button>
      <button type="button" aria-pressed={studioView === "editor"} onClick={() => setStudioView("editor")}>Idővonal és szerkesztés</button>
      <button type="button" onClick={() => { setSelected("catalogue"); setStudioView("editor"); }}>Alapadatok és borító</button>
      <button type="button" onClick={() => navAway(practiceWorkspaceHref(savedId || draftId))}>Verziók és függőségek</button>
      <button type="button" onClick={() => navAway(`/admin/yasuragi/practices/v2/preview/${encodeURIComponent(savedId || draftId)}`)}>Mentett verzió lejátszása</button>
    </nav>
    {studioView === "overview" && <section className={styles.studioOverview} aria-label="Gyakorlás áttekintése">
      <div className={styles.studioHero}>
        {coverPrivatePreviewUrl(script.catalogue.coverAssetId) && <img src={coverPrivatePreviewUrl(script.catalogue.coverAssetId)!} alt={`Borító: ${script.title}`} />}
        <div><span className={styles.eyebrow}>PRIVÁT MUNKAPÉLDÁNY</span><h2>{script.title}</h2><p>{script.catalogue.summaryShort}</p><button className={styles.primary} type="button" onClick={() => setStudioView("editor")}>Szerkesztés folytatása</button></div>
      </div>
      <div className={styles.studioFacts}>
        <div><small>Egységek összesen</small><strong>{script.nodes.length}</strong></div>
        <div><small>Becsült tipikus idő</small><strong>{report?.durationEstimate ? SECOND(report.durationEstimate.typicalSec) : "Nincs ellenőrizve"}</strong></div>
        <div><small>Aktív útvonalak</small><strong>{report?.availableRouteCount ?? "—"}</strong></div>
        <div><small>Szerkezeti állapot</small><strong>{report ? report.ok ? "Rendben" : "Ellenőrizendő" : "Nincs friss jelentés"}</strong></div>
      </div>
      <section className={styles.studioRoute}><h3>Alapfolytatás</h3><p className={styles.hint}>Sorrendi áttekintés, nem időarányos idővonal. A választások és alternatív ágak a szerkesztőben érhetők el.</p>
        <div>{route?.path.map(item => <button type="button" key={item.id} onClick={() => { setSelected(item.id); setStudioView("editor"); }}><strong>{item.name}</strong><small>{labels[item.type]}</small></button>)}</div>
      </section>
    </section>}
    <div className={styles.workspace} hidden={studioView !== "editor"}>
      <aside ref={timelineRef} className={styles.timeline} aria-label="Gyakorlási idővonal">
        <div className={styles.panelHeader}><h2>Gyakorlási útvonal</h2><small>Alapfolytatás</small></div>
        <button type="button" className={`${styles.unit} ${selected === "catalogue" ? styles.active : ""}`} aria-current={selected === "catalogue" ? "step" : undefined} onClick={() => setSelected("catalogue")}><span>Alapadatok</span><small>Cím · intenzitás · ismertető{changeSummary?.catalogue && <em className={styles.editorChangeMark}> · Módosítva</em>}</small></button>
        <button type="button" className={`${styles.unit} ${selected === "entry" ? styles.active : ""}`} aria-current={selected === "entry" ? "step" : undefined} onClick={() => setSelected("entry")}><span>Indulás</span><small>{script.entry.type === "direct" ? "Közvetlen kezdés" : "Időkorlát nélküli választás"}{changeSummary?.entry && <em className={styles.editorChangeMark}> · Módosítva</em>}</small></button>
        {route?.path.map((item, index) => <button type="button" key={item.id} className={`${styles.unit} ${selected === item.id ? styles.active : ""}`} aria-current={selected === item.id ? "step" : undefined} onClick={() => setSelected(item.id)}><span>{index + 1}. {item.name}</span><small>{labels[item.type]} · {item.id}{changeSummary?.nodes[item.id] && <em className={styles.editorChangeMark}> · {changeSummary.nodes[item.id] === "new" ? "Új" : "Módosítva"}</em>}</small></button>)}
        {Boolean(route?.other.length) && <><h3 className={styles.altTitle}>Alternatív útvonalak</h3>{route?.other.map(item => <button type="button" key={item.id} className={`${styles.unit} ${selected === item.id ? styles.active : ""}`} aria-current={selected === item.id ? "step" : undefined} onClick={() => setSelected(item.id)}><span>{item.name}</span><small>{labels[item.type]} · {item.id}{changeSummary?.nodes[item.id] && <em className={styles.editorChangeMark}> · {changeSummary.nodes[item.id] === "new" ? "Új" : "Módosítva"}</em>}</small></button>)}</>}
        {branchLanes.length > 0 && <section className={styles.branchLanes} aria-label="Választási útvonalak és találkozások">
          <h3>Választások és csatlakozások</h3>
          <p className={styles.hint}>A nyilak a szerkesztett alapfolytatást szemléltetik; ez nem új útvonalmotor.</p>
          {branchLanes.map(lane => <div key={`${lane.ownerId}-${lane.optionId}`} className={`${styles.branchLane} ${lane.isDefault ? styles.defaultLane : ""}`}>
            <button type="button" className={styles.laneOwner} onClick={() => setSelected(lane.ownerId)}>
              {lane.ownerName} · {lane.label}
            </button>
            <small>{lane.isDefault ? "Alapfolytatás" : lane.blocked ? "Blokkolt lehetőség" : "Alternatív út"}</small>
            <div className={styles.laneStops}>
              <button type="button" onClick={() => setSelected(lane.targetId)} disabled={lane.targetId === script.endNodeId}>Indul: {script.nodes.find(item => item.id === lane.targetId)?.name || "Gyakorlás vége"}</button>
              {lane.pathIds.length > 1 && <span aria-label={`${lane.pathIds.length} ágegység`}>→ {lane.pathIds.length} egység</span>}
              <span aria-hidden="true">→</span>
              {lane.joinId && lane.joinId !== script.endNodeId ? <button type="button" onClick={() => setSelected(lane.joinId!)}>Találkozás: {script.nodes.find(item => item.id === lane.joinId)?.name || lane.joinId}</button> : <span>{lane.joinId ? "Gyakorlás vége" : "Nincs megállapított találkozás"}</span>}
            </div>
          </div>)}
        </section>}
        <div className={styles.timelineFooter}>{changeSummary && changeSummary.removedCount > 0 && <p role="status">{changeSummary.removedCount} eltávolított egység a helyi változatban.</p>}A tartások és mozgássorok szerkeszthetők; a döntési ágak és az újracsatlakozási pontok külön helyi szerkesztőben alakíthatók.</div>
      </aside>
      <section ref={previewRef} className={styles.preview} aria-label="Élő szerkesztői előnézet">
        <div className={styles.panelHeader}><h2>Élő előnézet</h2><label className={styles.switch}>Szöveg <select value={full ? "full" : "mini"} onChange={event => setFull(event.target.value === "full")}><option value="full">Teljes</option><option value="mini">Rövid</option></select></label></div>
        {navigation && <nav className={styles.unitNavigation} aria-label="Szerkesztési sorrend">
          <button type="button" disabled={busy || !navigation.previous} onClick={() => navigation.previous && setSelected(navigation.previous)}>← Előző</button>
          <span aria-live="polite">{navigation.index}/{navigation.total} · {navigation.location === "default" ? "Alapútvonal" : navigation.location === "alternative" ? "Alternatív egység" : "Alapadatok / indulás"}</span>
          <button type="button" disabled={busy || !navigation.next} onClick={() => navigation.next && setSelected(navigation.next)}>Következő →</button>
        </nav>}
        <div className={styles.previewBody}>
          <div className={`${styles.previewImages} ${imageIds.length > 1 ? styles.multiplePoseImages : ""}`}>
            {imageIds.length > 0 ? imageIds.map((id, i) => <div key={`${id}-${i}`} className={styles.numberedPose}><span aria-hidden="true">{imageIds.length > 1 ? i + 1 : ""}</span><PoseImage id={id} poses={allPoses} /></div>) : node?.type === "choice" ? node.options.filter(option => option.availability !== "blocked_missing_pose").map(option => <div key={option.id} className={styles.choicePreview}><PoseImage id={option.imagePoseId} poses={allPoses} /><small>{full ? option.label : option.miniLabel}</small>{node.defaultOptionId === option.id && <em>Alapfolytatás</em>}</div>) : selected === "entry" && script.entry.type === "prestart_choice" ? script.entry.options.filter(option => option.availability !== "blocked_missing_pose").map(option => <div key={option.id} className={styles.choicePreview}><PoseImage id={option.imagePoseId} poses={allPoses} /><small>{full ? option.label : option.miniLabel}</small></div>) : <div className={styles.emptyImage}>A kiválasztott szakaszhoz nincs külön ászanakép.</div>}
          </div>
          <div className={styles.previewGuidance}><span className={styles.eyebrow}>{node ? labels[node.type] : selected === "entry" ? "Indulás" : "A gyakorlás adatai"}</span>
            <h3>{node?.name ?? (selected === "entry" ? "Megérkezés" : script.title)}</h3>
            <p>{activeText || (selected === "catalogue" ? script.catalogue.summaryShort : "Nincs szerkesztett vezetőszöveg.")}</p>
            {node && node.type !== "choice" && <><p className={styles.previewMeta}>{node.timing.mode === "fixed" ? SECOND(node.timing.durationSec) : `Saját ritmus · max. ${SECOND(node.timing.maxActiveSec)} + kilépés`}</p>
              {((node.guidance.tFollowups ?? []).length > 0 || node.guidance.cues.length > 0) && <div className={styles.cuePreview}>
                <strong>T/M · szerkesztői időrend</strong>
                {[...(node.guidance.tFollowups ?? []).map(item => ({ ...item, kind: "T" as const, attentionSound: false, poseIds: undefined })), ...node.guidance.cues.map(item => ({ ...item, kind: "M" as const }))]
                  .sort((a, b) => a.atLocalSec - b.atLocalSec || a.kind.localeCompare(b.kind))
                  .map(item => <p key={`${item.kind}-${item.id}`}><span>{item.kind} · {SECOND(item.atLocalSec)}</span>{item.attentionSound === true && <small> · hangjelzés</small>}{item.poseIds && <small> · {item.poseIds.map(id => allPoses[id]?.name || id).join(", ")}</small>} {editorText(item.text)}</p>)}
              </div>}
              {node.timing.mode === "self_paced" && node.timing.exit.steps && <div className={styles.exitPreview}>
                <strong>Képes átvezetés · {node.timing.exit.durationSec} mp minimum + saját tempó</strong>
                {node.timing.exit.steps.map((step, index) => <section key={step.id} className={styles.exitPreviewStep}>
                  <small>{index + 1}. lépés · legalább {SECOND(step.durationSec)} · Tovább</small>
                  <div className={styles.exitPreviewImages}>{step.poseIds.map(id => <PoseImage key={id} id={id} poses={allPoses} />)}</div>
                  <p>{editorText(step.text)}</p>
                </section>)}
              </div>}</>}
          </div>
        </div>
        <details className={styles.previewHelp}><summary>Az előnézetről</summary>
          <p>A képek és a szövegek azonnal frissülnek. Időzített lejátszáshoz a mentett tervezet privát lejátszópróbáját nyisd meg.</p>
        </details>
        <button type="button" onClick={() => navAway(`/admin/yasuragi/practices/v2/preview/${encodeURIComponent(draftId)}`)}>Kiinduló verzió lejátszópróbája</button>
      </section>
      <aside ref={inspectorRef} className={styles.inspector} aria-label="Kiválasztott szakasz szerkesztése">
        <div className={styles.panelHeader}><h2>Szerkesztés</h2><small>{node?.id || (selected === "entry" ? "Indulás" : "Alapadatok")}</small></div>
        {node && node.type !== "choice" && <nav className={styles.inspectorJumps} aria-label="Ugrás a szerkesztőmezőkhöz">
          {([ ["timing", "Idő"], ["poses", "Ászanák"], ["t", "T"], ["m", "M"], ["e", "E"], ["structure", "Műveletek"] ] as const).map(([section, label]) =>
            <button type="button" key={section} onClick={() => jumpToInspector(section)}>{label}</button>)}
        </nav>}
        {selected === "catalogue" && <div className={styles.fields}>
          <label>Gyakorlás címe<input maxLength={160} value={script.title} onChange={event => change(next => { next.title = event.target.value; })} /></label>
          <label>Verziójelölés<input maxLength={80} value={script.version} onChange={event => change(next => { next.version = event.target.value; })} /></label>
          <label>Rövid ismertető<textarea rows={4} maxLength={600} value={script.catalogue.summaryShort} onChange={event => change(next => { next.catalogue.summaryShort = event.target.value; })} /></label>
          <label>Intenzitás<select value={script.catalogue.intensity} onChange={event => change(next => { next.catalogue.intensity = event.target.value as V2Practice["catalogue"]["intensity"]; })}><option value="gentle">Kímélő</option><option value="moderate">Mérsékelt</option><option value="dynamic">Dinamikus</option></select></label>
          <label>Elsődleges napszak<select value={script.catalogue.primaryTimeOfDay} onChange={event => change(next => { next.catalogue.primaryTimeOfDay = event.target.value as V2Practice["catalogue"]["primaryTimeOfDay"]; next.catalogue.secondaryTimes = (next.catalogue.secondaryTimes ?? []).filter(t => t !== next.catalogue.primaryTimeOfDay && next.catalogue.primaryTimeOfDay !== "anytime"); })}><option value="morning">Reggel</option><option value="daytime">Napközben</option><option value="evening">Este</option><option value="late_evening">Késő este</option><option value="anytime">Bármikor</option></select></label>
          <section id="practice-cover" className={styles.coverIntake} aria-label="Privát borító csatolása" tabIndex={0} onPaste={event => {
            if (event.target instanceof Element && event.target.closest('input,textarea,[contenteditable]')) return;
            const file = Array.from(event.clipboardData.items).find(item => item.kind === "file" && ["image/png", "image/webp"].includes(item.type))?.getAsFile();
            if (!file) return;
            event.preventDefault(); void uploadCoverFile(file);
          }}>
            <h3>Gyakorlásborító</h3>
            <p className={styles.hint}>A Cover Studio által készített PNG/WebP kép itt tölthető fel. Csak a privát borítótárba kerül; nem publikál, és nem módosítja automatikusan a mentett tervezetet.</p>
            {coverPrivatePreviewUrl(script.catalogue.coverAssetId) ?
              <img className={styles.coverPreview} src={coverPrivatePreviewUrl(script.catalogue.coverAssetId)!} alt={`Borítóelőnézet: ${script.title}`} /> :
              <div className={styles.coverPlaceholder}>Nincs a privát borítótárból feloldható kép.</div>}
            {script.catalogue.coverAssetId && <small className={styles.coverId}>Borítóazonosító: {script.catalogue.coverAssetId}</small>}
            <p className={styles.hint}>A panelre fókuszálva Ctrl+V-vel is beilleszthetsz PNG/WebP képet. A natív ellenőrzés és az új verzió explicit mentése változatlan.</p>
            <label>Borítókép feltöltése (PNG/WebP, legfeljebb 6 MB)
              <input type="file" accept="image/png,image/webp" disabled={busy || coverBusy} onChange={event => { void uploadCover(event); }} />
            </label>
            {coverBusy && <small role="status">A privát borító feltöltése és visszaellenőrzése…</small>}
            {coverError && <p role="alert" className={styles.coverError}>{coverError}</p>}
            {script.catalogue.coverAssetId && <button type="button" disabled={busy || coverBusy} onClick={() => {
              change(next => { delete next.catalogue.coverAssetId; });
              setNotice("A borítóhivatkozás eltávolítva a helyi másolatból. A tárolt képfájl és a régi tervezetek megmaradnak.");
            }}>Borítóhivatkozás eltávolítása</button>}
          </section>
          <section className={styles.featuredPoseReview} aria-label="Az Authoring által kiválasztott ászanák">
            <h3>Kiemelt ászanák</h3>
            <p className={styles.hint}>A 6–8 póz kiválasztása a Yasuragi Authoring feladata. Itt csak megjelenítjük a gyakorlás JSON-jában szereplő azonosítókat és a már jóváhagyott illusztrációkat.</p>
            {script.catalogue.featuredPoseIds?.length ? <div className={styles.featuredPoseStrip}>
              {script.catalogue.featuredPoseIds.map(id => <figure key={id}>
                {allPoses[id]?.imageUrl ? <img src={allPoses[id].imageUrl!} alt={allPoses[id].name || id} /> : <div className={styles.featuredPoseMissing}>Kép hiányzik</div>}
                <figcaption>{allPoses[id]?.name || id}</figcaption>
              </figure>)}
            </div> : <p className={styles.hint}>Az Authoring még nem jelölt ki kiemelt ászanákat.</p>}
          </section>
          <p className={styles.hint}>Az eszközkulcsok ebben a szerkesztői körben változatlanok maradnak.</p>
        </div>}
        {selected === "entry" && <div className={styles.fields}>
          {script.entry.type === "direct" ? <p className={styles.hint}>Közvetlen belépés: {script.entry.nextNodeId}. Induló választás itt hozható létre, külön szerkesztett alternatív ággal.</p> : <>
            <TextFields label="D · Induló választás" value={script.entry.question} change={(key, value) => change(next => { if (next.entry.type === "prestart_choice") changePair(next.entry.question, key, value); })} />
            {optionsEditor(script.entry.options, (index, fn) => change(next => { if (next.entry.type === "prestart_choice") fn(next.entry.options[index]); }))}
            <p className={styles.hint}>Az induló választás időkorlát nélküli. A célok módosíthatók, de minden útvonalat a v2 validátor ellenőriz.</p>
          </>}
        </div>}
        {node && <div className={styles.fields}>
          <div className={styles.unitQuickInfo} role="status"><strong>{labels[node.type]}</strong><span>{node.type === "choice" ? `${node.durationSec} mp döntési idő` : node.timing.mode === "fixed" ? `${Math.round(node.timing.durationSec / 60)} perc · rögzített` : `Saját ritmus · max. ${SECOND(node.timing.maxActiveSec)}`}</span></div>
          <label>Egység neve<input maxLength={240} value={node.name} onChange={event => changeNode(item => { item.name = event.target.value; })} /></label>
          {node.type === "choice" ? <>
            <Numeric title="Döntési ablak (mp)" value={node.durationSec} min={5} max={300} change={value => changeNode(item => { if (item.type === "choice") item.durationSec = value; })} />
            <TextFields label="D · Döntési szöveg" value={node.question} change={(key, value) => changeNode(item => { if (item.type === "choice") changePair(item.question, key, value); })} />
            {optionsEditor(node.options, (index, fn) => changeNode(item => { if (item.type === "choice") fn(item.options[index]); }))}
            <p className={styles.hint}>Alapértelmezett folytatás: {node.defaultOptionId}. Az ágak és az alapértelmezett útvonal a fenti vezérlőkkel módosíthatók.</p>
          </> : <>
            <details className={styles.editorFold} data-editor-section="timing" key={`timing-${node.id}`} open>
              <summary>Időzítés</summary>
            <fieldset className={styles.fieldset}><legend className={styles.srOnly}>Időzítés</legend>
              <p className={styles.hint}>{node.timing.mode === "fixed" ? "Rögzített idejű egység" : "Saját ritmusú egység"}. A saját ritmusú egységnél a Kész és az időkorlát is kötelező kilépési átvezetésre vezet.</p>
              {node.timing.mode === "fixed" && <>
                <button type="button" disabled={busy} aria-expanded={selfPacedFor === node.id}
                  onClick={() => setSelfPacedFor(current => current === node.id ? null : node.id)}>
                  {selfPacedFor === node.id ? "Átalakítás bezárása" : "Saját ritmusúvá alakítás…"}
                </button>
                {selfPacedFor === node.id && <SelfPacedComposer key={node.id} node={node} disabled={busy}
                  onCreate={convertToSelfPaced} onCancel={() => setSelfPacedFor(null)} />}
              </>}
              {node.timing.mode === "fixed" ? <Numeric title="Tartam (mp)" value={node.timing.durationSec} min={1} max={14400} change={value => changeNode(item => { if (item.type !== "choice" && item.timing.mode === "fixed") item.timing.durationSec = value; })} /> : <>
                <Numeric title="Maximum aktív idő (mp)" value={node.timing.maxActiveSec} min={1} max={7200} change={value => changeNode(item => { if (item.type !== "choice" && item.timing.mode === "self_paced") item.timing.maxActiveSec = value; })} />
                <Numeric title="Tipikus aktív idő (mp)" value={node.timing.typicalActiveSec} min={1} max={7200} change={value => changeNode(item => { if (item.type !== "choice" && item.timing.mode === "self_paced") item.timing.typicalActiveSec = value; })} />
                {node.timing.exit.steps ? <>
                  <p className={styles.hint}>Képes átvezetés · {node.timing.exit.durationSec} mp összes minimumidő. Minden lépés külön megerősítést igényel. A várakozás nem része a becsült időnek. A képeket és a lépések sorrendjét a GPT JSON határozza meg.</p>
                  {node.timing.exit.steps.map((step, index) => <div key={step.id} className={styles.cueEditor}>
                    <strong>{index + 1}. átvezetési lépés</strong>
                    <p className={styles.hint}>{step.poseIds.map(id => allPoses[id]?.name || id).join(" → ")}</p>
                    <Numeric title="Minimum olvasási és mozgási idő (mp)" value={step.durationSec} min={5} max={300} change={value => changeNode(item => {
                      if (item.type === "choice" || item.timing.mode !== "self_paced" || !item.timing.exit.steps) return;
                      item.timing.exit.steps[index].durationSec = value;
                      item.timing.exit.durationSec = item.timing.exit.steps.reduce((sum, step) => sum + step.durationSec, 0);
                    })} />
                    <TextFields label="Lépés vezetőszövege" value={step.text} change={(key, value) => changeNode(item => {
                      if (item.type !== "choice" && item.timing.mode === "self_paced" && item.timing.exit.steps) changePair(item.timing.exit.steps[index].text, key, value);
                    })} />
                  </div>)}
                </> : <Numeric title="Kilépési átvezetés (mp)" value={node.timing.exit.durationSec} min={5} max={300} change={value => changeNode(item => { if (item.type !== "choice" && item.timing.mode === "self_paced") item.timing.exit.durationSec = value; })} />}
                <TextFields label={node.timing.exit.steps ? "Kilépési összefoglaló · szerkesztői referencia" : "Kilépési vezetőszöveg"} value={node.timing.exit.text} change={(key, value) => changeNode(item => { if (item.type !== "choice" && item.timing.mode === "self_paced") changePair(item.timing.exit.text, key, value); })} />
              </>}
            </fieldset>
            </details>
            <details className={styles.editorFold} data-editor-section="poses" key={`poses-${node.id}`}>
              <summary>Ászanák · képes választó</summary>
            <PosePicker node={node} poses={allPoses} disabled={busy} onSwap={poseAction}
              catalogueLoaded={catalogue !== null} catalogueLoading={catalogueLoading} catalogueError={catalogueError}
              onLoadCatalogue={() => void loadFullCatalogue()} activeCount={catalogueCounts.activeCount}
              withoutImages={catalogueCounts.withoutImages} />
            {node.type === "hold" && <HoldFamilyPicker key={node.id} node={node} poses={allPoses} catalogue={familyCatalogue}
              loading={familyLoading} error={familyError} disabled={busy} onLoad={() => void loadFamilyCatalogue()} onEdit={familyAction} />}
            </details>
            <details className={styles.editorFold} data-editor-section="t" key={`t-${node.id}`} open>
              <summary>T · Alapvezetés és folytatások ({1 + (node.guidance.tFollowups?.length ?? 0)})</summary>
            <TextFields label="T · Alapvezetés" value={node.guidance.t} change={(key, value) => changeNode(item => { if (item.type !== "choice") changePair(item.guidance.t, key, value); })} />
            <div className={styles.foldBody}><p className={styles.hint}>A kezdő T a 0. másodperctől érvényes. A T-folytatások helyi aktív idő szerint váltják az előző T-t. Egy M ideiglenesen eltakarhatja őket, de lejártakor az aktuális T jelenik meg. A szakasz minden változatára közösek.</p>
            {(node.guidance.tFollowups ?? []).map((followup, index) => <div className={styles.cueEditor} key={followup.id}>
              <div className={styles.cueHeader}><strong>{followup.id}</strong><button type="button" onClick={() => changeNode(item => { if (item.type !== "choice") item.guidance.tFollowups?.splice(index, 1); })}>Eltávolítás</button></div>
              <Numeric title="T kezdete (mp)" value={followup.atLocalSec} min={1} max={(node.timing.mode === "fixed" ? node.timing.durationSec : node.timing.maxActiveSec) - 1} change={value => changeNode(item => { if (item.type !== "choice" && item.guidance.tFollowups) item.guidance.tFollowups[index].atLocalSec = value; })} />
              <TextFields label="T-folytatás" value={followup.text} change={(key, value) => changeNode(item => { if (item.type !== "choice" && item.guidance.tFollowups) changePair(item.guidance.tFollowups[index].text, key, value); })} />
            </div>)}
            <button type="button" disabled={(node.guidance.tFollowups?.length ?? 0) >= 240 || Math.max(0, ...(node.guidance.tFollowups ?? []).map(item => item.atLocalSec)) + 1 >= (node.timing.mode === "fixed" ? node.timing.durationSec : node.timing.maxActiveSec)} onClick={() => changeNode(item => {
              if (item.type === "choice") return;
              const list = item.guidance.tFollowups ?? [];
              const duration = item.timing.mode === "fixed" ? item.timing.durationSec : item.timing.maxActiveSec;
              const latest = Math.max(0, ...list.map(part => part.atLocalSec));
              if (list.length >= 240 || latest + 1 >= duration) return;
              let index = list.length + 2;
              while (list.some(part => part.id === `t_${index}`)) index++;
              const next: V2TFollowup = { id: `t_${index}`, atLocalSec: Math.min(latest + 15, duration - 1), text: { full: "Szerkesztendő: a következő vezetőszöveg.", mini: "Szerkesztendő T-folytatás." } };
              item.guidance.tFollowups = [...list, next];
            })}>+ T-folytatás hozzáadása</button></div>
            </details>
            <details className={styles.editorFold} data-editor-section="m" key={`m-${node.id}`}>
              <summary>M · Időzített útmutatások ({node.guidance.cues.length})</summary>
            <fieldset className={styles.fieldset}><legend className={styles.srOnly}>M · Időzített útmutatások</legend>
              {cueTimeline && <div className={styles.cueTimeline} aria-label="M-instrukciók idővonala">
                <div className={styles.cueTimelineLegend}><strong>Aktív szakasz · {SECOND(cueTimeline.activeSec)}</strong><small>Világos sáv: indulási ablak · sötét sáv: minimális láthatóság</small></div>
                <div className={styles.cueScale}><span>0 mp</span><span>{SECOND(cueTimeline.activeSec)}</span></div>
                {cueTimeline.windows.map(window => <button key={`${window.id}-${window.index}`} type="button" className={styles.cueRailRow}
                  aria-label={`${window.id}: indulás ${window.atSec} másodpercnél, legkésőbb ${window.latestSec} másodpercnél. Minimum ${window.minVisibleSec} másodperc.`}
                  onClick={() => document.getElementById(`yasuragi-cue-${node.id}-${window.id}`)?.querySelector("input")?.focus()}>
                  <span className={styles.cueRailLabel}>{window.id}{!window.valid && <em> · ellenőrizendő</em>}</span>
                  <span className={styles.cueRail} aria-hidden="true">
                    <span className={styles.cueStartWindow} style={{ left: `${window.startPercent}%`, width: `${Math.max(0.5, window.windowPercent)}%` }} />
                    <span className={styles.cueMinimum} style={{ left: `${window.startPercent}%`, width: `${Math.max(0.5, window.minimumPercent)}%` }} />
                  </span>
                  <span className={styles.cueRailTime}>{window.atSec}–{window.latestSec} mp</span>
                </button>)}
                {cueTimeline.windows.length === 0 && <p className={styles.hint}>Még nincs időzített útmutatás.</p>}
              </div>}
              {node.guidance.cues.map((cue, index) => <div className={styles.cueEditor} id={`yasuragi-cue-${node.id}-${cue.id}`} key={cue.id}>
                <div className={styles.cueHeader}><strong>{cue.id}</strong><button type="button" onClick={() => changeNode(item => { if (item.type !== "choice") item.guidance.cues.splice(index, 1); })}>Eltávolítás</button></div>
                <div className={styles.timeGrid}>
                  {([ ["atLocalSec", "Indul (mp)"], ["latestStartLocalSec", "Legkésőbb (mp)"], ["minVisibleSec", "Minimum (mp)"], ["maxVisibleSec", "Maximum (mp)"] ] as const).map(([key, title]) => <Numeric key={key} title={title} value={cue[key]} min={key === "atLocalSec" || key === "latestStartLocalSec" ? 0 : 1} max={14400} change={value => changeNode(item => { if (item.type !== "choice") item.guidance.cues[index][key] = value; })} />)}
                </div>
                <TextFields label="M-szöveg" value={cue.text} change={(key, value) => changeNode(item => { if (item.type !== "choice") changePair(item.guidance.cues[index].text, key, value); })} />
                <label className={styles.attentionToggle}><input type="checkbox" checked={cue.attentionSound === true} onChange={event => {
                  const marked = event.target.checked;
                  changeNode(item => {
                    if (item.type !== "choice") {
                      if (marked) item.guidance.cues[index].attentionSound = true;
                      else delete item.guidance.cues[index].attentionSound;
                    }
                  });
                }} /> Fontos M · hangjelzés megjelenéskor</label>
                {node.type === "hold" && <HoldCueScope node={node} cue={cue} poses={allPoses} disabled={busy} onEdit={action => cueScopeAction(cue.id, action)} />}
              </div>)}
              <button type="button" onClick={() => changeNode(item => { if (item.type !== "choice") item.guidance.cues.push(emptyCue(item.guidance.cues)); })}>+ M-instrukció hozzáadása</button>
            </fieldset>
            </details>
            <details className={styles.editorFold} data-editor-section="e" key={`e-${node.id}`}>
              <summary>E · Eszköztippek ({(node.guidance.equipment ?? []).length})</summary>
            <fieldset className={styles.fieldset}><legend className={styles.srOnly}>E · Eszköztippek</legend>
              {(node.guidance.equipment ?? []).map((tip, index) => <div className={styles.cueEditor} key={`${tip.catalogKey}-${index}`}>
                <label>Eszköz<select value={tip.catalogKey} onChange={event => changeNode(item => { if (item.type !== "choice") item.guidance.equipment![index].catalogKey = event.target.value; })}>
                  <option value="">Válassz eszközt</option>
                  {tip.catalogKey && !AUTHORING_PROPS.includes(tip.catalogKey) && <option value={tip.catalogKey}>{tip.catalogKey} (korábbi kulcs – felülvizsgálandó)</option>}
                  <optgroup label="Alapeszközök">{EQUIPMENT_CATALOGUE.filter(item => item.tier === "basic").map(item => <option key={item.key} value={item.key}>{item.label}</option>)}</optgroup>
                  <optgroup label="Célzott eszközök">{EQUIPMENT_CATALOGUE.filter(item => item.tier === "targeted").map(item => <option key={item.key} value={item.key}>{item.label}</option>)}</optgroup>
                </select></label>
                <label>Rövid eszköztipp<textarea rows={2} maxLength={600} value={tip.tip} onChange={event => changeNode(item => { if (item.type !== "choice") item.guidance.equipment![index].tip = event.target.value; })} /></label>
                <button type="button" onClick={() => changeNode(item => { if (item.type !== "choice") item.guidance.equipment!.splice(index, 1); })}>Eszköztipp eltávolítása</button>
              </div>)}
              <button type="button" onClick={() => changeNode(item => { if (item.type !== "choice") { item.guidance.equipment ??= []; item.guidance.equipment.push({ catalogKey: "", tip: "" }); } })}>+ Eszköztipp hozzáadása</button>
              <p className={styles.hint}>Új tipphez az alapeszközökből válassz, célzott eszközt csak indokolt esetben. A falat a T/M szövegben említsd. Régi kulcsot megőrizhetsz felülvizsgálatig.</p>
            </fieldset>
            </details>
          </>}
        </div>}
        {(branches.length > 0 || canCreateDecision || canEditStructure) &&
          <details className={styles.editorFold} data-editor-section="structure" key={`structure-${selected}`}>
            <summary>Útvonal és egységműveletek</summary>
            <div className={styles.foldBody}>
        {branches.length > 0 && <section className={styles.branchSummary} aria-label="Választási útvonalak">
          <h3>Helyi útvonalak</h3>
          <p className={styles.hint}>Itt ellenőrizheted az ágakat, a fenti opciószerkesztőben pedig kiválaszthatod a folytatási célokat. Nincs automatikus szakmai átvezetés.</p>
          {branches.map((branch, index) => <div className={styles.branchItem} key={`${branch.target}-${index}`}>
            <strong>{branch.label}</strong>
            <span>{branch.target === script.endNodeId ? "Gyakorlás vége" : `Tovább: ${branch.target}`}</span>
            {branch.default && <small>Alapértelmezett útvonal</small>}
            {branch.blocked && <small>Jelenleg blokkolt</small>}
          </div>)}
        </section>}
        {canCreateDecision && <section className={styles.branchBuilder} aria-label="Új választási ág létrehozása">
          <h3>{selected === "entry" ? "Induló választás létrehozása" : "Választás beszúrása az egység után"}</h3>
          <p className={styles.hint}>Az eredeti útvonal marad az alapfolytatás. Az új alternatíva szerkesztendő egységet kap; a találkozási pontot itt választod ki. A rendszer nem találja ki a megfelelő mozgást.</p>
          <label>Alternatív ág első egysége
            <select value={branchUnit} disabled={busy} onChange={event => setBranchUnit(event.target.value as "hold" | "transition")}>
              <option value="hold">Tartás</option><option value="transition">Átvezető mozgássor (2 képpel)</option>
            </select>
          </label>
          <label>Újracsatlakozás a meglévő alapútvonalhoz
            <select value={usableJoin} disabled={busy} onChange={event => setJoinChoice(event.target.value)}>
              {joins.map(id => <option value={id} key={id}>{id === script.endNodeId ? "Gyakorlás vége" : script.nodes.find(item => item.id === id)?.name || id} · {id}</option>)}
            </select>
          </label>
          <button type="button" disabled={busy || !usableJoin || (branchUnit === "transition" && (script ? getV2BranchPoseIds(script).length : 0) < 2)} onClick={() => branchAction(selected === "entry"
            ? { kind: "enable_prestart", selectedId: "entry", unit: branchUnit, rejoinId: usableJoin }
            : { kind: "insert_choice", selectedId: selected, unit: branchUnit, rejoinId: usableJoin }
          )}>+ Választás és alternatív ág létrehozása</button>
          <p className={styles.hint}>Az új ág szövege és illusztrációja helyőrző. Mentés előtt szakmailag is szerkeszteni kell.</p>
        </section>}
        {canEditStructure && <section className={styles.structureActions} aria-label="Egység szerkezeti műveletei">
          <h3>Egység szerkesztése</h3>
          <p className={styles.hint}>Új tartás vagy mozgássor létrehozásakor először képeket választasz. A beszúrás a kijelölt egység után történik, a folytatás megőrzésével.</p>
          <div className={styles.actionGrid}>
            <button type="button" disabled={busy} aria-expanded={createKind === "hold"} onClick={() => setCreateKind("hold")}>+ Tartás</button>
            <button type="button" disabled={busy} aria-expanded={createKind === "sequence"} onClick={() => setCreateKind("sequence")}>+ Mozgássor</button>
            <button type="button" disabled={busy} aria-expanded={createKind === "transition"} onClick={() => setCreateKind("transition")}>+ Átvezetés</button>
            <button type="button" disabled={busy} onClick={() => structureAction("duplicate")}>Másolat</button>
            <button type="button" disabled={busy} onClick={() => structureAction("move_up")}>Feljebb</button>
            <button type="button" disabled={busy} onClick={() => structureAction("move_down")}>Lejjebb</button>
          </div>
          {createKind && <NewUnitComposer key={`${selected}-${createKind}`} kind={createKind} poses={allPoses} disabled={busy}
            catalogueLoaded={catalogue !== null} catalogueLoading={catalogueLoading} catalogueError={catalogueError}
            onLoadCatalogue={() => void loadFullCatalogue()} onCancel={() => setCreateKind(null)}
            onCreate={(selectedIds, setup) => structureAction(createKind === "hold" ? "add_hold" : createKind === "sequence" ? "add_sequence" : "add_transition", selectedIds, setup)} />}
          <button className={styles.danger} type="button" disabled={busy} onClick={() => structureAction("remove")}>Egység eltávolítása</button>
          <p className={styles.hint}>Elágazás, közös újracsatlakozási pont vagy nem egyértelmű sorrend esetén a művelet indoklással leáll.</p>
        </section>}
            </div>
          </details>}
        <details className={styles.previewHelp}><summary>Mentés és biztonság</summary>
          <p>A módosítások csak a böngészőben élnek az új privát verzió mentéséig; nincs automatikus mentés vagy publikálás.</p>
        </details>
      </aside>
    </div>
  </main>;
}
