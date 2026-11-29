import type { Pose } from "./yogiKnowledgeSchema";

export type PropCatalogItem = {
  key: string;
  label: string;
  slug: string;
  count: number;
};

/** Authoring preference is NOT the same as accepted runtime keys. Keep legacy
 * identifiers readable for old drafts/releases; only current entries are suggested. */
export type EquipmentTier = "basic" | "targeted" | "legacy";
export type EquipmentDefinition = {
  key: string;
  label: string;
  tier: EquipmentTier;
  kind: "surface" | "portable" | "environment";
  use: string;
};

export const EQUIPMENT_CATALOGUE: readonly EquipmentDefinition[] = [
  { key: "jógaszőnyeg", label: "Jógaszőnyeg", tier: "basic", kind: "surface", use: "Stabil, megfelelően tapadó gyakorlófelület, ha a mozgás igényli." },
  { key: "jóga tégla", label: "Jógatégla", tier: "basic", kind: "portable", use: "Kéztámasz magassága, stabil alátámasztás; darabszám és tájolás a tippben." },
  { key: "takaró", label: "Takaró", tier: "basic", kind: "portable", use: "Párnázás, összehajtott vagy feltekert textiltámasz, melegen tartás; nem csúszásgátló eszköz." },
  { key: "párna", label: "Párna", tier: "basic", kind: "portable", use: "Kényelmes alátámasztás; stabilitás, vastagság és elhelyezés a tippben." },
  { key: "heveder", label: "Jógaheveder", tier: "basic", kind: "portable", use: "Elérés segítése, erőltetés nélküli kapcsolat és vezetés." },
  { key: "szék", label: "Szék", tier: "basic", kind: "environment", use: "Stabil, nem guruló, karfa nélküli szék üléshez vagy megfelelő megtámasztáshoz." },
  { key: "fal", label: "Fal (régi kulcs)", tier: "legacy", kind: "environment", use: "Nem felszerelés. Új gyakorlásban szükség esetén a T/M vagy a póz modifications szövege említse a stabil, szabad falfelületet." },
  { key: "hengerpárna", label: "Hengerpárna (bolster)", tier: "targeted", kind: "portable", use: "Nagy, puha, stabil támasz, főleg regeneráló vagy hosszan megtartott pózokhoz; nem habhenger." },
  { key: "habhenger", label: "Habhenger", tier: "targeted", kind: "portable", use: "Feszes, gördíthető henger, célzott önmasszázshoz, mobilizációhoz vagy aktivációhoz; nem bolster." },
  { key: "ék", label: "Jógaék (régi kulcs)", tier: "legacy", kind: "portable", use: "Speciális eszköz; új általános authoringhoz ne válaszd. Régi hivatkozásokat őrizd meg felülvizsgálatig." },
  { key: "törölköző", label: "Törölköző (régi kulcs)", tier: "legacy", kind: "portable", use: "Régi rekordokhoz. Párnázáskor felülvizsgálható textiltámaszként; csúszásgátlást ne cserélj automatikusan takaróra." },
  { key: "csuklótámasz", label: "Csuklótámasz (régi kulcs)", tier: "legacy", kind: "portable", use: "Régi rekordokhoz; a tényleges támasz formájától függ, hogy megfelel-e az éknek. Nem automatikus alias." },
];

/** Accepted keys (including legacy compatibility), not a new-authoring allowlist. */
export const ALLOWED_PROPS = EQUIPMENT_CATALOGUE.map(item => item.key);
export const AUTHORING_PROPS = EQUIPMENT_CATALOGUE.filter(item => item.tier !== "legacy").map(item => item.key);
export const EQUIPMENT_AUTHORING_RULES = [
  "Az eszköz nélküli vagy kevés eszközzel végezhető megoldást részesítsd előnyben. Az alapeszközök a választás első körét jelentik, nem kötelező felszereléslistát.",
  "Az ászana props mezője lehetőségeket jelöl, nem követelményeket. Csak az adott mozdulatnál ténylegesen használt eszközt válaszd; az indokot, elhelyezést, méretet/tájolást és mennyiséget a modifications, illetve a gyakorlás konkrét szövege mondja el.",
  "Hengerpárna és habhenger külön eszköz. A régi habhenger-hivatkozások egy része tévesen normalizált bolster lehet; a korábbi pózszöveg ellenőrzése nélkül ne használd bizonyítékként.",
  "A hengerpárna és habhenger célzott eszköz: csak indokolt gyakorlásban jelenjen meg, ne rutinszerű javaslatként. Új authoringhoz kizárólag az authoringKeys elemei választhatók; a korábbi mentéseket ne írd át automatikusan.",
  "A fal környezeti segítség, nem felszerelés: új gyakorlásban a T/M szövegben, az ászanánál a modifications mezőben említsd, ne equipmentKeys, guidance.equipment vagy új props elemként. Ha az adott mozdulatnak tényleg szüksége van falra, ezt az előkészítésben is közöld.",
  "Ék, csuklótámasz, térdalátét és szemtakaró nem része az új eszköztárnak; ne ajánld rutinszerűen, és ne helyettesítsd automatikusan más eszközzel. Csak funkcionálisan megfelelő, stabil alternatívát használj.",
  "Takaró és törölköző párnázáskor lehet alternatíva; csúszásgátlást ne helyettesíts laza textillel. Csuklótámaszt ne azonosíts automatikusan ékkel.",
] as const;

/** Additive kit metadata only; does not change the practice or Result schemas. */
export function buildEquipmentAuthoringPolicy(allowedKeys: readonly string[] = ALLOWED_PROPS) {
  const allowed = new Set(allowedKeys);
  const records = EQUIPMENT_CATALOGUE.filter(item => allowed.has(item.key));
  const byTier = (tier: EquipmentTier) => records.filter(item => item.tier === tier).map(item => item.key);
  return {
    format: "yasuragi.equipment.policy.v1" as const,
    acceptedKeys: [...allowedKeys],
    authoringKeys: AUTHORING_PROPS.filter(key => allowed.has(key)),
    preferredKeys: byTier("basic"),
    targetedKeys: byTier("targeted"),
    legacyKeys: byTier("legacy"),
    unclassifiedKeys: [...allowedKeys].filter(key => !records.some(item => item.key === key)),
    records: records.map(item => ({ ...item, slug: propLabelToSlug(item.key) })),
    editorialRules: [...EQUIPMENT_AUTHORING_RULES],
  };
}

/** Editorial warnings, never a migration or a runtime rejection. */
export function getEquipmentAuthoringWarnings(keys: readonly string[], retainedKeys: readonly string[] = []) {
  return [...new Set(keys)].filter(key => !AUTHORING_PROPS.includes(key) && !retainedKeys.includes(key)).map(key =>
    `Új authoringban felülvizsgálandó eszközkulcs: ${key}. Használd az aktuális equipmentPolicy.authoringKeys listát; a falat szövegben említsd.`);
}

function normalizeToken(value: string) {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[_-]+/g, " ")
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function includesAny(token: string, candidates: string[]) {
  return candidates.some((candidate) => token.includes(candidate));
}

export function normalizePropLabel(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  const token = normalizeToken(trimmed);
  const exact = ALLOWED_PROPS.find(key => normalizeToken(key) === token);
  if (exact) return exact;

  // The old substring "ek" also matched "kezek" (hands), and "parna"
  // swallowed "ekparna". Use word/compound boundaries instead.
  const isWedge = /(?:^| )(?:ek|ekparna|csukloek|sarokek)(?: |$)/.test(token);

  if (includesAny(token, ["fal"])) return "fal";
  if (includesAny(token, ["szek"])) return "szék";
  if (includesAny(token, ["korlat", "ballet"])) return "";
  if (includesAny(token, ["szemtakaro"])) return "";
  if (includesAny(token, ["terdalatet"])) return "";
  if (includesAny(token, ["habhenger"])) return "habhenger";
  if (includesAny(token, ["takaro", "pokroc", "pled"])) return "takaró";
  if (includesAny(token, ["torolkozo"])) return "törölköző";
  if (includesAny(token, ["heveder", "pant", "szij", "jogaszij"])) return "heveder";
  // Preserve the ambiguous historical "henger/párna" reading for review;
  // explicit bolster/hengerpárna references are unambiguous object names.
  if (/henger\s*\/\s*p[áa]rna/i.test(trimmed)) return "habhenger";
  if (includesAny(token, ["bolster", "hengerparna", "henger parna"])) return "hengerpárna";
  if (includesAny(token, ["tegl", "blokk", "block"])) return "jóga tégla";
  if (includesAny(token, ["csuklotamasz"])) return "csuklótámasz";
  if (isWedge) return "ék";
  if (includesAny(token, ["parna"])) return "párna";
  if (includesAny(token, ["jogaszonyeg", "szonyeg", "matrac"])) return "jógaszőnyeg";

  return "";
}

export function normalizePoseProps(props: string[] | null | undefined): string[] {
  if (!Array.isArray(props)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  props.forEach((prop) => {
    const normalized = normalizePropLabel(String(prop));
    if (!normalized) return;
    if (seen.has(normalized)) return;
    seen.add(normalized);
    result.push(normalized);
  });
  return result;
}

export function propLabelToSlug(label: string) {
  return normalizeToken(label).replace(/ /g, "-");
}

export function collectPropCatalog(poses: Pose[]): PropCatalogItem[] {
  const counts = new Map<string, number>();
  poses.forEach((pose) => {
    normalizePoseProps(pose.props).forEach((prop) => {
      counts.set(prop, (counts.get(prop) ?? 0) + 1);
    });
  });

  return Array.from(counts.entries())
    .map(([label, count]) => ({
      key: label,
      label,
      slug: propLabelToSlug(label),
      count,
    }))
    .sort((a, b) => a.label.localeCompare(b.label, "hu"));
}
