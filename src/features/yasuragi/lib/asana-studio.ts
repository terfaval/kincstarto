import type { Pose } from "@/lib/yogiKnowledgeSchema";

/** Editorial changes are deliberately restricted to existing, non-approval fields. */
export const ASANA_TEXT_KEYS = [
  "name_hu", "name_en", "sanskrit_name", "summary", "setup", "entry", "hold", "exit", "breath", "pain_notes",
] as const;
export const ASANA_LIST_KEYS = [
  "tags", "attention_points", "alignment_cues", "self_check_statements", "common_mistakes",
  "stretches", "strengthens", "activates", "relieves", "body_regions", "contraindications",
  "caution_areas", "modifications", "props",
] as const;
export type AsanaTextKey = typeof ASANA_TEXT_KEYS[number];
export type AsanaListKey = typeof ASANA_LIST_KEYS[number];
export const ASANA_REQUIRED_TEXT_KEYS: AsanaTextKey[] = [
  "name_hu", "name_en", "summary", "setup", "entry", "hold", "exit", "breath", "pain_notes",
];
export const ASANA_REQUIRED_LIST_KEYS: AsanaListKey[] = [
  "tags", "attention_points", "alignment_cues", "self_check_statements", "common_mistakes",
  "stretches", "activates", "body_regions",
];

export function updateAsanaText(pose: Pose, field: AsanaTextKey, value: string): Pose {
  if (field === "sanskrit_name") return { ...pose, sanskrit_name: value.trim() || null };
  return { ...pose, [field]: value };
}

export function asanaLines(value: string): string[] {
  return value.split(/\r?\n/).map((item) => item.trim()).filter(Boolean);
}
export function updateAsanaList(pose: Pose, field: AsanaListKey, value: string): Pose {
  return { ...pose, [field]: asanaLines(value) };
}
export function updateAsanaDuration(pose: Pose, field: "min_seconds" | "max_seconds", value: number): Pose {
  return { ...pose, duration: { ...pose.duration, [field]: value } };
}
export function canSubmitAsana(pose: Pose | null): string | null {
  if (!pose) return "Nincs kiválasztott ászana.";
  for (const field of ASANA_REQUIRED_TEXT_KEYS) {
    if (!pose[field]?.trim()) return `Kötelező szövegmező: ${field}`;
  }
  for (const field of ASANA_REQUIRED_LIST_KEYS) {
    if (pose[field].length === 0) return `Legalább egy elem szükséges: ${field}`;
  }
  if (!Number.isInteger(pose.duration.min_seconds) || pose.duration.min_seconds < 1 ||
      !Number.isInteger(pose.duration.max_seconds) || pose.duration.max_seconds < pose.duration.min_seconds) {
    return "Az időtartam egész, pozitív másodperc, és a maximum nem lehet kisebb a minimumnál.";
  }
  return null;
}
export function asanaHasChanges(saved: Pose | null, editable: Pose | null): boolean {
  return Boolean(saved && editable && JSON.stringify(saved) !== JSON.stringify(editable));
}
export function normalizeAsanaSearch(value: string): string {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("hu-HU").trim();
}
