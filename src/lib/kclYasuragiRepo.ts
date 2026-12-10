import "server-only";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { inspectPracticeV2 } from "@/features/yasuragi/lib/practice-v2-validator";
import type { PosePreview } from "@/features/yasuragi/lib/practice-types";
import type { V2HoldSwitchGuides } from "@/features/yasuragi/lib/practice-v2-hold-switch";
import { activeV2HoldSwitchPoseIds } from "@/features/yasuragi/lib/practice-v2-hold-switch";
import { ALLOWED_PROPS } from "./yogiPropCatalog";
import type { KclEquipmentView } from "./kclYasuragiEquipment";

const ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/;
const IMAGE = /^\/content\/yasuragi\/poses\/([a-f0-9]{64})\.(png|webp)$/;
const COVER = /^\/content\/yasuragi\/covers\/([a-f0-9]{64})\.(png|webp)$/;
const EQUIPMENT_IMAGE = /^\/content\/yasuragi\/equipment\/([a-f0-9]{64})\.(png|webp)$/;
const hash = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
const keys = (value: Record<string, unknown>, expected: string) => Object.keys(value).sort().join("|") === expected;
async function bounded(path: string, limit: number) {
  const bytes = await readFile(path);
  if (!bytes.length || bytes.length > limit) throw new Error("Invalid KCL Yasuragi repo file size");
  return bytes;
}

export async function listRepoKclV2Practices(repo = process.cwd()) {
  const raw: unknown = JSON.parse((await bounded(join(/*turbopackIgnore: true*/ repo, "data/content/yasuragi/catalog.json"), 300_000)).toString("utf8"));
  if (!object(raw) || !keys(raw, "format|practices") || raw.format !== "kcl.yasuragi.catalog.v1" || !Array.isArray(raw.practices)) throw new Error("Invalid public Yasuragi catalogue");
  const seen = new Set<string>();
  return raw.practices.map((row: unknown) => {
    if (!object(row) || !keys(row, "coverUrl|durationSec|practiceId|publishedAt|releaseId|summaryShort|title|version") || typeof row.practiceId !== "string" || !ID.test(row.practiceId) || seen.has(row.practiceId) ||
      typeof row.title !== "string" || !row.title || typeof row.summaryShort !== "string" || !row.summaryShort || typeof row.version !== "string" || !row.version ||
      !(row.coverUrl === null || typeof row.coverUrl === "string" && COVER.test(row.coverUrl)) ||
      typeof row.durationSec !== "number" || !Number.isSafeInteger(row.durationSec) || row.durationSec < 1 ||
      typeof row.publishedAt !== "string" || !Number.isFinite(Date.parse(row.publishedAt)) || typeof row.releaseId !== "string" || !/^[a-f0-9]{64}$/.test(row.releaseId))
      throw new Error("Invalid public Yasuragi practice summary");
    seen.add(row.practiceId);
    return { practiceId: row.practiceId, title: row.title, summaryShort: row.summaryShort, version: row.version,
      durationSec: row.durationSec, publishedAt: row.publishedAt, releaseId: row.releaseId, coverUrl: row.coverUrl as string | null };
  });
}

export async function readRepoKclV2Practice(repo: string, practiceId: string) {
  if (!ID.test(practiceId)) throw new Error("Invalid practice ID");
  const catalogue = await listRepoKclV2Practices(repo);
  const summary = catalogue.find(item => item.practiceId === practiceId);
  if (!summary) throw new Error("Unlisted v2 practice");
  const raw: unknown = JSON.parse((await bounded(join(/*turbopackIgnore: true*/ repo, "data/content/yasuragi/v2", `${practiceId}.json`), 2_000_000)).toString("utf8"));
  if (!object(raw) || !(raw.format === "kcl.yasuragi.public-v2.v1" && keys(raw, "coverUrl|format|poses|practiceId|script|switchGuides") ||
    raw.format === "kcl.yasuragi.public-v2.v2" && keys(raw, "coverUrl|equipment|format|poses|practiceId|script|switchGuides")) ||
    raw.practiceId !== practiceId || !object(raw.poses) || !object(raw.switchGuides)) throw new Error("Invalid public v2 release");
  if (raw.coverUrl !== summary.coverUrl) throw new Error("Public v2 cover/catalogue mismatch");
  if (summary.coverUrl) {
    const cover = COVER.exec(summary.coverUrl)!;
    const bytes = await bounded(join(/*turbopackIgnore: true*/ repo, "public/content/yasuragi/covers", `${cover[1]}.${cover[2]}`), 6_000_000);
    if (hash(bytes) !== cover[1]) throw new Error("Corrupt public v2 cover image");
  }
  const poses: Record<string, PosePreview> = {};
  for (const [id, value] of Object.entries(raw.poses)) {
    if (!ID.test(id) || !object(value) || !keys(value, "cautionAreas|id|imageUrl|modifications|name|sanskrit|setup|validated") ||
      value.id !== id || typeof value.imageUrl !== "string" || !IMAGE.test(value.imageUrl) ||
      ![value.name, value.setup].every(item => typeof item === "string" && item.trim()) ||
      !(value.sanskrit === null || typeof value.sanskrit === "string") || typeof value.validated !== "boolean" ||
      !Array.isArray(value.modifications) || !value.modifications.every(item => typeof item === "string") ||
      !Array.isArray(value.cautionAreas) || !value.cautionAreas.every(item => typeof item === "string")) throw new Error("Invalid public v2 pose");
    const match = IMAGE.exec(value.imageUrl)!;
    const bytes = await bounded(join(/*turbopackIgnore: true*/ repo, "public/content/yasuragi/poses", `${match[1]}.${match[2]}`), 20_000_000);
    if (hash(bytes) !== match[1]) throw new Error("Corrupt public v2 pose image");
    poses[id] = value as PosePreview;
  }
  const validation = inspectPracticeV2(raw.script, { poses });
  if (!validation.report.ok || !validation.script || validation.script.practiceId !== practiceId || validation.report.previewImagesAvailable !== true) throw new Error("Invalid public v2 script");
  const wanted = new Set([...validation.report.requiredPoseIds, ...validation.report.optionalPoseIds]);
  if (Object.keys(poses).length !== wanted.size || Object.keys(poses).some(id => !wanted.has(id))) throw new Error("Public v2 pose set mismatch");
  const equipment: Record<string, KclEquipmentView> = {};
  if (raw.format === "kcl.yasuragi.public-v2.v2") {
    if (!object(raw.equipment)) throw new Error("Invalid public v2 equipment");
    const needed = new Set(validation.script.catalogue.equipmentKeys ?? []);
    for (const node of validation.script.nodes) if (node.type !== "choice") node.guidance.equipment?.forEach(item => needed.add(item.catalogKey));
    if (Object.keys(raw.equipment).length !== needed.size || Object.keys(raw.equipment).some(key => !needed.has(key)))
      throw new Error("Public v2 equipment set mismatch");
    for (const [key, value] of Object.entries(raw.equipment)) {
      if (!ALLOWED_PROPS.includes(key) || !object(value) || !keys(value, "imageUrl|key|kind|label|tier|use") || value.key !== key ||
          typeof value.label !== "string" || !value.label || typeof value.use !== "string" || !value.use ||
          !["basic", "targeted", "legacy"].includes(String(value.tier)) || !["surface", "portable", "environment"].includes(String(value.kind)) ||
          !(value.imageUrl === null || typeof value.imageUrl === "string" && EQUIPMENT_IMAGE.test(value.imageUrl)))
        throw new Error("Invalid public v2 equipment record");
      if (value.imageUrl) {
        const match = EQUIPMENT_IMAGE.exec(value.imageUrl)!;
        const bytes = await bounded(join(/*turbopackIgnore: true*/ repo, "public/content/yasuragi/equipment", `${match[1]}.${match[2]}`), 20_000_000);
        if (hash(bytes) !== match[1]) throw new Error("Corrupt public v2 equipment image");
      }
      equipment[key] = value as KclEquipmentView;
    }
  }
  const guides: V2HoldSwitchGuides = {};
  for (const [id, value] of Object.entries(raw.switchGuides)) {
    if (!poses[id] || !object(value) || !keys(value, "entry|exit|imageUrl|name|painNotes|setup|validated") || value.imageUrl !== poses[id].imageUrl ||
      ![value.entry, value.exit, value.name, value.painNotes, value.setup].every(item => typeof item === "string" && item.trim()) ||
      typeof value.validated !== "boolean")
      throw new Error("Invalid public v2 switch guide");
    guides[id] = value as V2HoldSwitchGuides[string];
  }
  const expectedGuides = activeV2HoldSwitchPoseIds(validation.script);
  if (Object.keys(guides).length !== expectedGuides.size || Object.keys(guides).some(id => !expectedGuides.has(id)))
    throw new Error("Public v2 switch guide set mismatch");
  return { script: validation.script, poses, switchGuides: guides, coverUrl: summary.coverUrl, equipment };
}
