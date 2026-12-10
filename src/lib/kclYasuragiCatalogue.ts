import "server-only";
import { z } from "zod";
import { PoseSchema, type Pose } from "./yogiKnowledgeSchema";
import { fileWorkspace, kclLocalRoot } from "./kclWorkspace";

const KEY = "yasuragi/poses.json";
const MAX_BYTES = 12_000_000;
const Catalog = z.array(PoseSchema).max(2000);
type Source = "fixture" | "verified-live";
type Document = { format: "kcl.yasuragi.poses.v1"; source: Source; poses: Pose[] };

function workspace() {
  const root = kclLocalRoot();
  if (!root) throw new Error("KCL local mode required");
  return fileWorkspace(root);
}
function validate(poses: unknown): Pose[] {
  const rows = Catalog.parse(poses);
  const ids = new Set<string>(), slugs = new Set<string>();
  for (const pose of rows) {
    if (ids.has(pose.id) || slugs.has(pose.slug)) throw new Error("Duplicate pose ID or slug");
    ids.add(pose.id); slugs.add(pose.slug);
  }
  return rows;
}
function bytesOf(document: Document) {
  const bytes = Buffer.from(`${JSON.stringify(document, null, 2)}\n`, "utf8");
  if (bytes.length > MAX_BYTES) throw new Error("Yasuragi catalogue too large");
  return bytes;
}

/** Shared canonical local pose records; legacy validated is stored verbatim and never inferred. */
export async function readKclPoseCatalogue() {
  const stored = await workspace().read(KEY, MAX_BYTES);
  if (!stored) return null;
  const value: unknown = JSON.parse(stored.bytes.toString("utf8"));
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid Yasuragi catalogue");
  const raw = value as Record<string, unknown>;
  if (Object.keys(raw).sort().join("|") !== "format|poses|source" || raw.format !== "kcl.yasuragi.poses.v1" ||
    (raw.source !== "fixture" && raw.source !== "verified-live")) throw new Error("Invalid Yasuragi catalogue");
  const poses = validate(raw.poses);
  return { format: raw.format, source: raw.source as Source, poses, sha: stored.sha };
}

export async function initializeKclPoseCatalogue(poses: unknown, source: Source) {
  if (source !== "fixture" && source !== "verified-live") throw new Error("Invalid Yasuragi source");
  const document: Document = { format: "kcl.yasuragi.poses.v1", source, poses: validate(poses) };
  await workspace().create(KEY, bytesOf(document));
  const after = await readKclPoseCatalogue();
  if (!after) throw new Error("Yasuragi catalogue initialization uncertain");
  return after;
}

export async function saveKclPoseCatalogue(expectedSha: string, poses: unknown) {
  const before = await readKclPoseCatalogue();
  if (!before || before.sha !== expectedSha) throw new Error("Yasuragi catalogue revision conflict");
  const next = validate(poses);
  const bySlug = new Map(next.map(pose => [pose.slug, pose.id]));
  const ids = new Set(next.map(pose => pose.id));
  for (const old of before.poses) if (!ids.has(old.id) || bySlug.get(old.slug) !== old.id)
    throw new Error(`Stable pose ID must be preserved: ${old.id}`);
  const document: Document = { format: "kcl.yasuragi.poses.v1", source: before.source, poses: next };
  await workspace().cas(KEY, expectedSha, bytesOf(document));
  const after = await readKclPoseCatalogue();
  if (!after) throw new Error("Yasuragi catalogue write uncertain");
  return after;
}
