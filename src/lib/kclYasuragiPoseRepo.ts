import "server-only";
import { createHash } from "node:crypto";
import { lstat, readFile } from "node:fs/promises";
import { join } from "node:path";
import { PoseSchema, type Pose } from "./yogiKnowledgeSchema";
import { readKclPoseImageAsset } from "./kclYasuragiImages";

const digest = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
const privateRef = /^\/api\/admin\/kcl\/yasuragi\/image\/([a-f0-9]{64})\.(png|webp)$/;
const localRef = /^\/yogi-images\/[A-Za-z0-9_/-]+\.(png|webp)$/;
const publicRef = /^\/content\/yasuragi\/poses\/([a-f0-9]{64})\.(png|webp)$/;
const catalogPath = "data/content/yasuragi/poses.json";
const maxImage = 20_000_000;

async function repoFile(repo: string, parts: string[], limit: number) {
  let path = repo;
  for (const part of parts) {
    path = join(path, part);
    if ((await lstat(/*turbopackIgnore: true*/ path)).isSymbolicLink()) throw new Error("Public pose repo symlink forbidden");
  }
  const bytes = await readFile(/*turbopackIgnore: true*/ path);
  if (!bytes.length || bytes.length > limit) throw new Error("Invalid public pose file size");
  return bytes;
}

async function localImage(repo: string, ref: string) {
  const sharp = (await import("sharp")).default;
  if (!localRef.test(ref) || ref.split("/").includes("..")) throw new Error("Unsafe local pose image");
  let path = repo;
  for (const part of ["public", ...ref.slice(1).split("/")]) {
    path = join(path, part);
    if ((await lstat(/*turbopackIgnore: true*/ path)).isSymbolicLink()) throw new Error("Symlink pose image forbidden");
  }
  const bytes = await readFile(/*turbopackIgnore: true*/ path);
  if (!bytes.length || bytes.length > maxImage) throw new Error("Invalid pose image size");
  const metadata = await sharp(bytes, { failOn: "error", limitInputPixels: 24_000_000 }).metadata();
  if (metadata.format !== (ref.endsWith(".png") ? "png" : "webp") || !metadata.width || !metadata.height)
    throw new Error("Invalid pose image format");
  return bytes;
}

/** Projects every published native pose, including poses unused by practices. Drafts remain local. */
export async function projectKclPoseCatalogue(repo: string, poses: readonly Pose[], sourceSha: string) {
  if (!/^[a-f0-9]{64}$/.test(sourceSha)) throw new Error("Invalid pose catalogue revision");
  const rows = PoseSchema.array().max(2000).parse(poses);
  const ids = new Set<string>(), slugs = new Set<string>();
  const assets = new Map<string, Buffer>();
  const projected: Pose[] = [];
  for (const pose of rows) {
    if (ids.has(pose.id) || slugs.has(pose.slug)) throw new Error("Duplicate pose ID or slug");
    ids.add(pose.id); slugs.add(pose.slug);
    if (pose.status !== "active" || pose.content_status !== "published") continue;
    if (pose.mannequin_angled?.status !== "verified" || !pose.mannequin_angled.asset_ref)
      throw new Error(`Published pose image is not verified: ${pose.id}`);
    const copy = { ...pose };
    for (const slot of ["mannequin_front", "mannequin_angled"] as const) {
      const current = pose[slot];
      if (!current) continue;
      if (current.status !== "verified") { copy[slot] = { ...current, asset_ref: null }; continue; }
      const ref = current.asset_ref;
      if (!ref) { copy[slot] = { ...current, asset_ref: null }; continue; }
      const privateMatch = privateRef.exec(ref);
      const localMatch = localRef.exec(ref);
      if (!privateMatch && !localMatch) throw new Error(`Unresolved pose image: ${pose.id}`);
      const ext = (privateMatch ?? localMatch)![2] as "png" | "webp";
      const bytes = privateMatch ? await readKclPoseImageAsset(privateMatch[1], ext) : await localImage(repo, ref);
      const sha = digest(bytes);
      const path = `public/content/yasuragi/poses/${sha}.${ext}`;
      if (!assets.has(path)) assets.set(path, bytes);
      copy[slot] = { ...current, asset_ref: `/content/yasuragi/poses/${sha}.${ext}` };
    }
    projected.push(copy);
  }
  const catalog = Buffer.from(`${JSON.stringify({ format: "kcl.yasuragi.pose-catalog.v1", sourceSha, poses: projected }, null, 2)}\n`);
  const files = [{ path: catalogPath, bytes: catalog, sha256: digest(catalog) },
    ...[...assets].map(([path, bytes]) => ({ path, bytes, sha256: digest(bytes) }))];
  return { files, poseCount: projected.length, imageCount: assets.size };
}

/** Repo mode validates every referenced public image before returning native pose records. */
export async function readRepoKclPoseCatalogue(repo = process.cwd()) {
  const raw = await repoFile(repo, catalogPath.split("/"), 12_000_000);
  const document: unknown = JSON.parse(raw.toString("utf8"));
  if (!document || typeof document !== "object" || Array.isArray(document)) throw new Error("Invalid public pose catalogue");
  const value = document as Record<string, unknown>;
  if (Object.keys(value).sort().join("|") !== "format|poses|sourceSha" || value.format !== "kcl.yasuragi.pose-catalog.v1" ||
      typeof value.sourceSha !== "string" || !/^[a-f0-9]{64}$/.test(value.sourceSha)) throw new Error("Invalid public pose catalogue");
  const poses = PoseSchema.array().max(2000).parse(value.poses);
  const ids = new Set<string>(), slugs = new Set<string>(), checked = new Set<string>();
  for (const pose of poses) {
    if (ids.has(pose.id) || slugs.has(pose.slug)) throw new Error("Duplicate public pose ID or slug");
    if (pose.status !== "active" || pose.content_status !== "published" ||
        pose.mannequin_angled?.status !== "verified" || !pose.mannequin_angled.asset_ref)
      throw new Error("Unpublished pose in public catalogue");
    ids.add(pose.id); slugs.add(pose.slug);
    for (const slot of [pose.mannequin_front, pose.mannequin_angled]) {
      const ref = slot?.asset_ref;
      if (!ref) continue;
      const match = publicRef.exec(ref);
      if (!match) throw new Error("Private or invalid public pose image ref");
      if (checked.has(ref)) continue;
      checked.add(ref);
      const bytes = await repoFile(repo, ["public", ...ref.slice(1).split("/")], maxImage);
      if (digest(bytes) !== match[1]) throw new Error("Corrupt public pose image");
    }
  }
  return { poses, revision: digest(raw) };
}
