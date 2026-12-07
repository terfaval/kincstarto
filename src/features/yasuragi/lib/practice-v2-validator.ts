import type { V2Practice, V2Node, V2ChoiceOption } from "./practice-v2-types";

/** Standalone, offline Y1a draft validator; NOT an import/release authorization. */
export type V2Issue = { path: string; code: string; message: string };
export type V2ValidationOptions = {
  /** Optional preview inventory, NOT an editorial approval or live Authoring Kit. */
  poses?: Readonly<Record<string, { imageUrl?: string }>>;
  /** Optional catalog keys, from a subsequently exported live Authoring Kit. */
  equipmentKeys?: readonly string[];
  /** Optional editorial subset. Legacy keys remain structurally valid. */
  authoringEquipmentKeys?: readonly string[];
};
export type V2ValidationReport = {
  ok: boolean;
  errors: V2Issue[];
  warnings: V2Issue[];
  practiceId: string;
  nodeCount: number;
  /** An available route contains confirmation-gated exit steps. Extra wait is not clock time. */
  hasGuidedExitWaits: boolean;
  /** Count of currently unblocked paths, capped at 256 and rejected above 255. */
  availableRouteCount: number;
  /** Min includes immediate Kesz + the mandatory positive-duration exit phase. */
  durationEstimate: { minSec: number; typicalSec: number; maxSec: number } | null;
  requiredPoseIds: string[];
  optionalPoseIds: string[];
  /** null means no inventory supplied, never interpret as publication readiness. */
  previewImagesAvailable: boolean | null;
};
export type V2Validation = { script: V2Practice | null; report: V2ValidationReport };

const ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/;
const MAX_BYTES = 600_000;
const MAX_ERRORS = 120;
const MAX_NODES = 120;
const MAX_ROUTES = 255;
const TIME_OF_DAY = new Set(["morning", "daytime", "evening", "late_evening", "anytime"]);
const INTENSITIES = new Set(["gentle", "moderate", "dynamic"]);
type Obj = Record<string, unknown>;
const obj = (v: unknown): v is Obj => v !== null && typeof v === "object" && !Array.isArray(v);
const str = (v: unknown): v is string => typeof v === "string" && v.trim().length > 0;
const int = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v);
const active = (o: V2ChoiceOption) => o.availability !== "blocked_missing_pose";

type Span = { minSec: number; typicalSec: number; maxSec: number; paths: number };

export function inspectPracticeV2(source: unknown, options: V2ValidationOptions = {}): V2Validation {
  const errors: V2Issue[] = [];
  const warnings: V2Issue[] = [];
  const fail = (path: string, code: string, message: string) => { if (errors.length < MAX_ERRORS) errors.push({ path, code, message }); };
  const warn = (path: string, code: string, message: string) => { if (warnings.length < MAX_ERRORS) warnings.push({ path, code, message }); };
  const report: V2ValidationReport = {
    ok: false, errors, warnings, practiceId: "", nodeCount: 0, availableRouteCount: 0, hasGuidedExitWaits: false,
    durationEstimate: null, requiredPoseIds: [], optionalPoseIds: [], previewImagesAvailable: null,
  };
  const finish = (): V2Validation => {
    report.ok = errors.length === 0;
    return { script: report.ok ? source as V2Practice : null, report };
  };
  const shape = (v: unknown, path: string, fields: readonly string[]): v is Obj => {
    if (!obj(v)) { fail(path, "OBJECT", "JSON-objektum szükséges."); return false; }
    for (const key of Object.keys(v)) if (!fields.includes(key)) fail(`${path}.${key}`, "UNKNOWN_FIELD", "Ez a mező nem része a v2 tervezési szerződésnek.");
    return true;
  };
  const nonempty = (v: unknown, path: string, max: number) => {
    if (!str(v) || v.length > max) fail(path, "TEXT", `Nem üres szöveg szükséges, legfeljebb ${max} karakter.`);
  };
  const id = (v: unknown, path: string) => {
    if (!str(v) || !ID.test(v)) fail(path, "ID", "1–80 karakteres azonosító szükséges (betű, szám, _ vagy -).");
  };
  const integer = (v: unknown, path: string, min: number, max: number) => {
    if (!int(v) || v < min || v > max) fail(path, "INTEGER", `Egész szám szükséges ${min} és ${max} között.`);
  };
  const idArray = (v: unknown, path: string, min: number, max: number): string[] => {
    if (!Array.isArray(v) || v.length < min || v.length > max) {
      fail(path, "ARRAY", `${min}–${max} azonosítót tartalmazó lista szükséges.`);
      return [];
    }
    v.forEach((item, i) => id(item, `${path}[${i}]`));
    const ids = v.filter((item): item is string => str(item) && ID.test(item));
    if (new Set(ids).size !== ids.length) fail(path, "DUPLICATE", "Azonosító nem szerepelhet kétszer.");
    return ids;
  };
  const textPair = (v: unknown, path: string) => {
    if (!shape(v, path, ["full", "mini"])) return;
    nonempty(v.full, `${path}.full`, 1800);
    nonempty(v.mini, `${path}.mini`, 600);
  };
  const keyArray = (v: unknown, path: string, max: number): string[] => {
    if (!Array.isArray(v) || v.length > max) { fail(path, "EQUIPMENT", `Legfeljebb ${max} eszközkulcs adható meg.`); return []; }
    const seen = new Set<string>();
    const valid: string[] = [];
    v.forEach((value: unknown, i: number) => {
      nonempty(value, `${path}[${i}]`, 120);
      if (str(value)) {
        if (seen.has(value)) fail(`${path}[${i}]`, "EQUIPMENT_DUPLICATE", "Ismétlődő eszközkulcs.");
        seen.add(value);
        valid.push(value);
      }
    });
    return valid;
  };
  const equipmentKeys = options.equipmentKeys ? new Set(options.equipmentKeys) : null;
  const authoringEquipmentKeys = options.authoringEquipmentKeys ? new Set(options.authoringEquipmentKeys) : null;
  const checkEquipmentKey = (key: string, path: string) => {
    if (equipmentKeys && !equipmentKeys.has(key)) warn(path, "UNKNOWN_EQUIPMENT", `Ismeretlen eszközkulcs: ${key}`);
    else if (equipmentKeys && authoringEquipmentKeys && !authoringEquipmentKeys.has(key)) warn(path, "LEGACY_EQUIPMENT", `Korábbi eszközkulcs, új authoringhoz ne válaszd: ${key}. Felülvizsgálat szükséges; a régi mentés megőrizhető.`);
  };
  const equipment = (v: unknown, path: string) => {
    if (!Array.isArray(v) || v.length > 12) { fail(path, "EQUIPMENT", "Legfeljebb 12 eszköztipp használható."); return; }
    const seen = new Set<string>();
    v.forEach((item: unknown, i: number) => {
      const p = `${path}[${i}]`;
      if (!shape(item, p, ["catalogKey", "tip"])) return;
      nonempty(item.catalogKey, `${p}.catalogKey`, 120);
      nonempty(item.tip, `${p}.tip`, 600);
      if (str(item.catalogKey)) {
        if (seen.has(item.catalogKey)) fail(p, "EQUIPMENT_DUPLICATE", "Egy eszköz csak egyszer szerepelhet.");
        seen.add(item.catalogKey);
        checkEquipmentKey(item.catalogKey, p);
      }
    });
  };
  const timing = (v: unknown, path: string): number | null => {
    if (!obj(v)) { fail(path, "TIMING", "Hiányzó időzítés."); return null; }
    if (v.mode === "fixed") {
      if (!shape(v, path, ["mode", "durationSec"])) return null;
      integer(v.durationSec, `${path}.durationSec`, 1, 14_400);
      return int(v.durationSec) && v.durationSec >= 1 && v.durationSec <= 14_400 ? v.durationSec : null;
    }
    if (v.mode === "self_paced") {
      if (!shape(v, path, ["mode", "maxActiveSec", "typicalActiveSec", "exit"])) return null;
      integer(v.maxActiveSec, `${path}.maxActiveSec`, 1, 7_200);
      integer(v.typicalActiveSec, `${path}.typicalActiveSec`, 1, 7_200);
      if (int(v.maxActiveSec) && int(v.typicalActiveSec) && v.typicalActiveSec > v.maxActiveSec)
        fail(`${path}.typicalActiveSec`, "TYPICAL_OVER_CEILING", "A becsült aktív idő nem haladhatja meg a felső korlátot.");
      if (shape(v.exit, `${path}.exit`, ["durationSec", "text", "steps"])) {
        integer(v.exit.durationSec, `${path}.exit.durationSec`, 5, 300);
        textPair(v.exit.text, `${path}.exit.text`);
        if (v.exit.steps !== undefined) {
          const p = `${path}.exit.steps`;
          if (!Array.isArray(v.exit.steps) || v.exit.steps.length < 1 || v.exit.steps.length > 8) {
            fail(p, "EXIT_STEPS", "1–8 képes átvezetési lépés szükséges.");
          } else {
            const seen = new Set<string>();
            let sum = 0;
            v.exit.steps.forEach((step: unknown, i: number) => {
              const at = `${p}[${i}]`;
              if (!shape(step, at, ["id", "durationSec", "poseIds", "text"])) return;
              id(step.id, `${at}.id`);
              if (str(step.id)) {
                if (seen.has(step.id)) fail(`${at}.id`, "DUPLICATE_EXIT_STEP", "Ismétlődő átvezetési lépés-azonosító.");
                seen.add(step.id);
              }
              integer(step.durationSec, `${at}.durationSec`, 5, 300);
              if (int(step.durationSec)) sum += step.durationSec;
              idArray(step.poseIds, `${at}.poseIds`, 1, 2);
              textPair(step.text, `${at}.text`);
            });
            if (sum !== v.exit.durationSec) fail(`${path}.exit.durationSec`, "EXIT_STEP_SUM", "Az átvezetés ideje a lépések minimumidejének összege legyen.");
          }
        }
      }
      return int(v.maxActiveSec) && v.maxActiveSec >= 1 && v.maxActiveSec <= 7200 ? v.maxActiveSec : null;
    }
    fail(`${path}.mode`, "TIMING_MODE", "Csak fixed vagy self_paced időzítés támogatott.");
    return null;
  };
  const guidance = (v: unknown, path: string, visibleIds: readonly string[], activeSec: number | null) => {
    if (!shape(v, path, ["t", "tFollowups", "cues", "equipment"])) return;
    textPair(v.t, `${path}.t`);
    if (v.tFollowups !== undefined) {
      if (!Array.isArray(v.tFollowups) || v.tFollowups.length > 240) {
        fail(`${path}.tFollowups`, "T_FOLLOWUPS", "Legfeljebb 240 T-folytatás használható.");
      } else {
        const followupIds = new Set<string>();
        let lastStart = 0;
        v.tFollowups.forEach((item: unknown, i: number) => {
          const p = `${path}.tFollowups[${i}]`;
          if (!shape(item, p, ["id", "atLocalSec", "text"])) return;
          id(item.id, `${p}.id`);
          if (str(item.id)) {
            if (followupIds.has(item.id)) fail(`${p}.id`, "DUPLICATE_T", "Ismétlődő T-folytatás-azonosító.");
            followupIds.add(item.id);
          }
          integer(item.atLocalSec, `${p}.atLocalSec`, 1, 14_399);
          if (int(item.atLocalSec)) {
            if (item.atLocalSec <= lastStart) fail(`${p}.atLocalSec`, "T_ORDER", "A T-folytatások kezdete szigorúan növekvő legyen.");
            lastStart = item.atLocalSec;
            if (activeSec !== null && item.atLocalSec >= activeSec)
              fail(`${p}.atLocalSec`, "T_OUT_OF_RANGE", "A T-folytatásnak az aktív szakasz vége előtt kell kezdődnie.");
          }
          textPair(item.text, `${p}.text`);
        });
      }
    }
    if (!Array.isArray(v.cues) || v.cues.length > 240) { fail(`${path}.cues`, "CUES", "Legfeljebb 240 M-instrukció használható."); return; }
    const seen = new Set<string>();
    v.cues.forEach((c: unknown, i: number) => {
      const p = `${path}.cues[${i}]`;
      if (!shape(c, p, ["id", "atLocalSec", "latestStartLocalSec", "minVisibleSec", "maxVisibleSec", "text", "poseIds", "attentionSound"])) return;
      id(c.id, `${p}.id`);
      if (str(c.id)) { if (seen.has(c.id)) fail(`${p}.id`, "DUPLICATE_CUE", "Ismétlődő M-azonosító."); seen.add(c.id); }
      integer(c.atLocalSec, `${p}.atLocalSec`, 0, 14_400);
      integer(c.latestStartLocalSec, `${p}.latestStartLocalSec`, 0, 14_400);
      integer(c.minVisibleSec, `${p}.minVisibleSec`, 1, 14_400);
      integer(c.maxVisibleSec, `${p}.maxVisibleSec`, 1, 14_400);
      textPair(c.text, `${p}.text`);
      if (c.attentionSound !== undefined && typeof c.attentionSound !== "boolean")
        fail(`${p}.attentionSound`, "ATTENTION_SOUND", "A hangjelölés csak true vagy false lehet.");
      if (c.poseIds !== undefined) {
        const applies = idArray(c.poseIds, `${p}.poseIds`, 1, 12);
        for (const poseId of applies) if (!visibleIds.includes(poseId)) fail(`${p}.poseIds`, "CUE_POSE", "Az M csak a kiválasztható pózokra vonatkozhat.");
      }
      if (int(c.atLocalSec) && int(c.latestStartLocalSec) && c.latestStartLocalSec < c.atLocalSec)
        fail(p, "CUE_ORDER", "Az M legkésőbbi kezdete nem előzheti meg a tervezett kezdetet.");
      if (int(c.minVisibleSec) && int(c.maxVisibleSec) && c.maxVisibleSec < c.minVisibleSec)
        fail(p, "CUE_WINDOW", "A maximális láthatóság nem lehet rövidebb a minimálisnál.");
      if (activeSec !== null && int(c.latestStartLocalSec) && int(c.minVisibleSec) && c.latestStartLocalSec + c.minVisibleSec > activeSec)
        fail(p, "CUE_OUT_OF_RANGE", "Az M minimális láthatósága nem fér az aktív időablakba.");
    });
    if (v.equipment !== undefined) equipment(v.equipment, `${path}.equipment`);
  };
  const optionList = (v: unknown, path: string, minCount: number, defaultId: unknown) => {
    if (!Array.isArray(v) || v.length < minCount || v.length > 8) { fail(path, "OPTIONS", `${minCount}–8 választási lehetőség szükséges.`); return; }
    const seen = new Set<string>();
    let activeCount = 0;
    let defaultPlayable = false;
    v.forEach((raw: unknown, i: number) => {
      const p = `${path}[${i}]`;
      if (!shape(raw, p, ["id", "label", "miniLabel", "imagePoseId", "nextNodeId", "requiresPoseIds", "availability"])) return;
      id(raw.id, `${p}.id`);
      nonempty(raw.label, `${p}.label`, 160);
      nonempty(raw.miniLabel, `${p}.miniLabel`, 100);
      id(raw.imagePoseId, `${p}.imagePoseId`);
      id(raw.nextNodeId, `${p}.nextNodeId`);
      if (raw.requiresPoseIds !== undefined) idArray(raw.requiresPoseIds, `${p}.requiresPoseIds`, 1, 12);
      if (raw.availability !== undefined && raw.availability !== "active" && raw.availability !== "blocked_missing_pose")
        fail(`${p}.availability`, "AVAILABILITY", "Ismeretlen opcióelérhetőség.");
      if (str(raw.id)) {
        if (seen.has(raw.id)) fail(`${p}.id`, "DUPLICATE_OPTION", "Ismétlődő döntési opció.");
        seen.add(raw.id);
      }
      if (raw.availability !== "blocked_missing_pose") activeCount++;
      if (raw.id === defaultId && raw.availability !== "blocked_missing_pose") defaultPlayable = true;
    });
    id(defaultId, `${path.slice(0, path.lastIndexOf('.'))}.defaultOptionId`);
    if (!seen.has(defaultId as string)) fail(path, "DEFAULT_MISSING", "A választás alapértelmezett opciója hiányzik.");
    else if (!defaultPlayable) fail(path, "DEFAULT_BLOCKED", "A kötelező alapfolytatás nem lehet blokkolt.");
    if (activeCount === 0) fail(path, "NO_ACTIVE_OPTIONS", "Legalább egy elérhető útvonal szükséges.");
    else if (activeCount === 1 && v.length > 1) warn(path, "SINGLE_ACTIVE_OPTION", "Jelenleg egyetlen elérhető ág van; a többi tervezett opció blokkolt.");
  };

  if (!shape(source, "$", ["format", "status", "version", "practiceId", "title", "locale", "catalogue", "entry", "endNodeId", "nodes"])) return finish();
  let bytes = 0;
  try { bytes = new TextEncoder().encode(JSON.stringify(source)).length; }
  catch { fail("$", "NON_JSON", "A bemenet nem szerializálható JSON-adatként."); return finish(); }
  if (bytes > MAX_BYTES) { fail("$", "SIZE", `A tervezet mérete legfeljebb ${MAX_BYTES} bájt lehet.`); return finish(); }
  if (source.format !== "yasuragi.practice.v2") fail("format", "FORMAT", "Ez a validátor kizárólag yasuragi.practice.v2 formátumot fogad el.");
  if (source.status !== "draft") fail("status", "STATUS", "Az Y1a csak draft v2 adatot vizsgál; publikálni nem tud.");
  id(source.practiceId, "practiceId");
  if (str(source.practiceId)) report.practiceId = source.practiceId;
  nonempty(source.title, "title", 160);
  nonempty(source.version, "version", 80);
  if (source.locale !== "hu-HU") fail("locale", "LOCALE", "Jelenleg csak a hu-HU tervezési kontraktus támogatott.");
  id(source.endNodeId, "endNodeId");

  if (shape(source.catalogue, "catalogue", ["summaryShort", "intensity", "primaryTimeOfDay", "secondaryTimes", "focusTags", "equipmentKeys", "coverAssetId", "featuredPoseIds"])) {
    const c = source.catalogue;
    nonempty(c.summaryShort, "catalogue.summaryShort", 600);
    if (!INTENSITIES.has(c.intensity as string)) fail("catalogue.intensity", "INTENSITY", "Ismeretlen intenzitás.");
    if (!TIME_OF_DAY.has(c.primaryTimeOfDay as string)) fail("catalogue.primaryTimeOfDay", "PERIOD", "Ismeretlen napszak.");
    if (c.secondaryTimes !== undefined) {
      if (!Array.isArray(c.secondaryTimes) || c.secondaryTimes.length > 3) fail("catalogue.secondaryTimes", "PERIODS", "Legfeljebb három másodlagos napszak adható meg.");
      else {
        const seen = new Set<string>();
        c.secondaryTimes.forEach((v: unknown, i: number) => {
          if (v === "anytime" || !TIME_OF_DAY.has(v as string) || v === c.primaryTimeOfDay || seen.has(v as string)) fail(`catalogue.secondaryTimes[${i}]`, "PERIOD", "Ismétlődő, érvénytelen vagy elsődleges napszak.");
          if (typeof v === "string") seen.add(v);
        });
        if (c.primaryTimeOfDay === "anytime" && c.secondaryTimes.length) fail("catalogue.secondaryTimes", "ANYTIME", "A bármikor ajánlott gyakorlás nem kap másodlagos napszakot.");
      }
    }
    if (c.focusTags !== undefined) {
      if (!Array.isArray(c.focusTags) || c.focusTags.length > 20) fail("catalogue.focusTags", "TAGS", "Legfeljebb 20 címke adható meg.");
      else {
        const tags = new Set<string>();
        c.focusTags.forEach((tag: unknown, i: number) => {
          nonempty(tag, `catalogue.focusTags[${i}]`, 80);
          if (str(tag)) { if (tags.has(tag.toLocaleLowerCase("hu"))) fail(`catalogue.focusTags[${i}]`, "DUPLICATE_TAG", "Ismétlődő címke."); tags.add(tag.toLocaleLowerCase("hu")); }
        });
      }
    }
    if (c.coverAssetId !== undefined) id(c.coverAssetId, "catalogue.coverAssetId");
    if (c.equipmentKeys !== undefined) {
      const keys = keyArray(c.equipmentKeys, "catalogue.equipmentKeys", 12);
      for (const key of keys) checkEquipmentKey(key, "catalogue.equipmentKeys");
    }
    if (c.featuredPoseIds !== undefined) idArray(c.featuredPoseIds, "catalogue.featuredPoseIds", 6, 8);
  }

  if (obj(source.entry)) {
    if (source.entry.type === "direct") {
      if (shape(source.entry, "entry", ["type", "nextNodeId"])) id(source.entry.nextNodeId, "entry.nextNodeId");
    } else if (source.entry.type === "prestart_choice") {
      if (shape(source.entry, "entry", ["type", "question", "defaultOptionId", "options"])) {
        textPair(source.entry.question, "entry.question");
        optionList(source.entry.options, "entry.options", 2, source.entry.defaultOptionId);
      }
    } else fail("entry.type", "ENTRY_TYPE", "direct vagy prestart_choice szükséges.");
  } else fail("entry", "ENTRY", "Hiányzó indulási pont.");

  if (!Array.isArray(source.nodes) || source.nodes.length < 1 || source.nodes.length > MAX_NODES) {
    fail("nodes", "NODE_COUNT", `1–${MAX_NODES} csomópont szükséges.`);
    return finish();
  }
  report.nodeCount = source.nodes.length;
  const byId = new Map<string, { node: V2Node; path: string }>();
  source.nodes.forEach((raw: unknown, i: number) => {
    const path = `nodes[${i}]`;
    if (!obj(raw)) { fail(path, "NODE", "Érvénytelen egység."); return; }
    id(raw.id, `${path}.id`);
    if (str(raw.id) && ID.test(raw.id)) {
      if (byId.has(raw.id)) fail(`${path}.id`, "DUPLICATE_NODE", "Ismétlődő csomópont-azonosító.");
      else byId.set(raw.id, { node: raw as V2Node, path });
    }
    nonempty(raw.name, `${path}.name`, 240);
    if (raw.type === "hold") {
      if (!shape(raw, path, ["id", "type", "name", "poseId", "alternatives", "timing", "guidance", "nextNodeId"])) return;
      id(raw.poseId, `${path}.poseId`);
      const alternatives = raw.alternatives === undefined ? [] : idArray(raw.alternatives, `${path}.alternatives`, 1, 12);
      if (alternatives.includes(raw.poseId as string)) fail(`${path}.alternatives`, "DEFAULT_IN_ALTERNATIVES", "Az alappózt nem kell alternatívaként ismételni.");
      id(raw.nextNodeId, `${path}.nextNodeId`);
      const activeSec = timing(raw.timing, `${path}.timing`);
      guidance(raw.guidance, `${path}.guidance`, [raw.poseId as string, ...alternatives], activeSec);
    } else if (raw.type === "sequence") {
      if (!shape(raw, path, ["id", "type", "name", "presentation", "poseIds", "substitutions", "timing", "guidance", "nextNodeId"])) return;
      if (raw.presentation !== "standard" && raw.presentation !== "transition") fail(`${path}.presentation`, "PRESENTATION", "standard vagy transition szükséges.");
      const ordered = idArray(raw.poseIds, `${path}.poseIds`, 2, 8);
      const visible = new Set(ordered);
      if (raw.substitutions !== undefined) {
        if (!Array.isArray(raw.substitutions) || raw.substitutions.length > ordered.length) fail(`${path}.substitutions`, "SUBSTITUTIONS", "Érvénytelen helyi pózvariáns-lista.");
        else {
          const slots = new Set<number>();
          raw.substitutions.forEach((s: unknown, j: number) => {
            const p = `${path}.substitutions[${j}]`;
            if (!shape(s, p, ["atIndex", "poseIds"])) return;
            integer(s.atIndex, `${p}.atIndex`, 0, ordered.length - 1);
            if (int(s.atIndex)) { if (slots.has(s.atIndex)) fail(p, "DUPLICATE_SLOT", "Egy képpozícióhoz egy alternatívacsoport tartozhat."); slots.add(s.atIndex); }
            const replacements = idArray(s.poseIds, `${p}.poseIds`, 1, 8);
            for (const candidate of replacements) {
              if (candidate === ordered[s.atIndex as number]) fail(p, "SAME_AS_DEFAULT", "Az eredeti kép nem pózalternatíva.");
              visible.add(candidate);
            }
          });
        }
      }
      id(raw.nextNodeId, `${path}.nextNodeId`);
      const activeSec = timing(raw.timing, `${path}.timing`);
      guidance(raw.guidance, `${path}.guidance`, [...visible], activeSec);
    } else if (raw.type === "choice") {
      if (!shape(raw, path, ["id", "type", "name", "durationSec", "question", "defaultOptionId", "options"])) return;
      integer(raw.durationSec, `${path}.durationSec`, 5, 300);
      textPair(raw.question, `${path}.question`);
      optionList(raw.options, `${path}.options`, 2, raw.defaultOptionId);
    } else fail(`${path}.type`, "NODE_TYPE", "Csak hold, sequence és choice egység használható.");
  });

  if (str(source.endNodeId) && byId.has(source.endNodeId)) fail("endNodeId", "END_COLLISION", "Az END jelölő nem lehet valódi csomópont.");
  if (errors.length) return finish();

  const script = source as V2Practice;
  const edges = (node: V2Node): string[] => node.type === "choice" ? node.options.map((o) => o.nextNodeId) : [node.nextNodeId];
  const rootEdges = script.entry.type === "direct" ? [script.entry.nextNodeId] : script.entry.options.map((o) => o.nextNodeId);
  const checkTarget = (target: string, path: string) => {
    if (target !== script.endNodeId && !byId.has(target)) fail(path, "DANGLING", `Hiányzó cél: ${target}`);
  };
  rootEdges.forEach((target, i) => checkTarget(target, `entry.targets[${i}]`));
  if (rootEdges.includes(script.endNodeId)) fail("entry", "EMPTY_ENTRY", "A gyakorlás nem indulhat közvetlenül az END jelölővel.");
  for (const { node, path } of byId.values()) edges(node).forEach((target, i) => checkTarget(target, `${path}.targets[${i}]`));
  if (errors.length) return finish();

  // Verify ALL draft edges (including blocked future choices), so a future unblock cannot introduce a cycle.
  const visited = new Set<string>();
  const inStack = new Set<string>();
  const walk = (nodeId: string) => {
    if (nodeId === script.endNodeId || inStack.has(nodeId) || visited.has(nodeId)) {
      if (inStack.has(nodeId)) fail(`route.${nodeId}`, "CYCLE", "Körkörös útvonal a tervezeten belül.");
      return;
    }
    inStack.add(nodeId);
    visited.add(nodeId);
    const node = byId.get(nodeId)?.node;
    if (node) for (const target of edges(node)) walk(target);
    inStack.delete(nodeId);
  };
  rootEdges.forEach(walk);
  for (const nodeId of byId.keys()) if (!visited.has(nodeId)) fail(`nodes.${nodeId}`, "UNREACHABLE", "A szakasz egyik induló útvonalból sem érhető el.");
  if (errors.length) return finish();

  const liveEdges = (node: V2Node): string[] => node.type === "choice" ? node.options.filter(active).map((o) => o.nextNodeId) : [node.nextNodeId];
  const liveRootEdges = script.entry.type === "direct" ? [script.entry.nextNodeId] : script.entry.options.filter(active).map((o) => o.nextNodeId);
  const reachableLive = new Set<string>();
  const discover = (nodeId: string) => {
    if (nodeId === script.endNodeId || reachableLive.has(nodeId)) return;
    reachableLive.add(nodeId);
    const node = byId.get(nodeId)?.node;
    if (node) liveEdges(node).forEach(discover);
  };
  liveRootEdges.forEach(discover);
  const required = new Set<string>();
  const optional = new Set<string>();
  const addRequired = (poseId: string) => { required.add(poseId); optional.delete(poseId); };
  const addOptional = (poseId: string) => { if (!required.has(poseId)) optional.add(poseId); };
  if (script.entry.type === "prestart_choice") for (const option of script.entry.options.filter(active)) {
    addRequired(option.imagePoseId);
    option.requiresPoseIds?.forEach(addRequired);
  }
  for (const nodeId of reachableLive) {
    const node = byId.get(nodeId)!.node;
    if (node.type === "hold") { addRequired(node.poseId); node.alternatives?.forEach(addOptional); }
    else if (node.type === "sequence") { node.poseIds.forEach(addRequired); node.substitutions?.forEach((s) => s.poseIds.forEach(addOptional)); }
    else for (const option of node.options.filter(active)) {
      addRequired(option.imagePoseId);
      option.requiresPoseIds?.forEach(addRequired);
    }
    if (node.type !== "choice" && node.timing.mode === "self_paced" && node.timing.exit.steps) {
      report.hasGuidedExitWaits = true;
      for (const step of node.timing.exit.steps) step.poseIds.forEach(addRequired);
    }
  }
  for (const poseId of script.catalogue.featuredPoseIds ?? []) addOptional(poseId);
  report.requiredPoseIds = [...required].sort();
  report.optionalPoseIds = [...optional].sort();
  if (options.poses !== undefined) {
    const missing = [...required].filter((poseId) => !Object.hasOwn(options.poses!, poseId) || !options.poses![poseId]?.imageUrl);
    const optionalMissing = [...optional].filter((poseId) => !Object.hasOwn(options.poses!, poseId) || !options.poses![poseId]?.imageUrl);
    missing.forEach((poseId) => warn("poses", "REQUIRED_IMAGE_MISSING", `Elérhető útvonal szükséges képe hiányzik: ${poseId}`));
    optionalMissing.forEach((poseId) => warn("poses", "OPTIONAL_IMAGE_MISSING", `Opcionális vagy katalóguskép hiányzik: ${poseId}`));
    report.previewImagesAvailable = missing.length === 0;
  }

  // DAG dynamic programming (no exponential path enumeration); typical follows the editorial default route.
  const memo = new Map<string, Span>();
  const span = (id: string): Span => {
    if (id === script.endNodeId) return { minSec: 0, typicalSec: 0, maxSec: 0, paths: 1 };
    const cached = memo.get(id);
    if (cached) return cached;
    const node = byId.get(id)!.node;
    const descendants = liveEdges(node).map(span);
    const own = node.type === "choice"
      ? { minSec: node.durationSec, typicalSec: node.durationSec, maxSec: node.durationSec }
      : node.timing.mode === "fixed"
        ? { minSec: node.timing.durationSec, typicalSec: node.timing.durationSec, maxSec: node.timing.durationSec }
        : {
            minSec: node.timing.exit.durationSec,
            typicalSec: node.timing.typicalActiveSec + node.timing.exit.durationSec,
            maxSec: node.timing.maxActiveSec + node.timing.exit.durationSec,
          };
    const defaultIndex = node.type === "choice" ? node.options.filter(active).findIndex((o) => o.id === node.defaultOptionId) : 0;
    const result = {
      minSec: own.minSec + Math.min(...descendants.map((s) => s.minSec)),
      typicalSec: own.typicalSec + descendants[defaultIndex].typicalSec,
      maxSec: own.maxSec + Math.max(...descendants.map((s) => s.maxSec)),
      paths: Math.min(MAX_ROUTES + 1, descendants.reduce((sum, s) => sum + s.paths, 0)),
    };
    memo.set(id, result);
    return result;
  };
  const entrySpans = liveRootEdges.map(span);
  const prestartEntry = script.entry.type === "prestart_choice" ? script.entry : null;
  const defaultEntry = prestartEntry ? prestartEntry.options.filter(active).findIndex((o) => o.id === prestartEntry.defaultOptionId) : 0;
  const minSec = Math.min(...entrySpans.map((v) => v.minSec));
  const maxSec = Math.max(...entrySpans.map((v) => v.maxSec));
  const typicalSec = entrySpans[defaultEntry].typicalSec;
  const routeCount = Math.min(MAX_ROUTES + 1, entrySpans.reduce((s, v) => s + v.paths, 0));
  report.availableRouteCount = routeCount;
  report.durationEstimate = { minSec, typicalSec, maxSec };
  if (routeCount > MAX_ROUTES) fail("nodes", "TOO_MANY_ROUTES", "Legfeljebb 255 elérhető útvonal engedélyezett.");
  if (minSec < 60 || maxSec > 14_400) fail("nodes", "PRACTICE_DURATION", "Minden útvonal legkevesebb 60, legfeljebb 14400 másodperc legyen.");
  return finish();
}
