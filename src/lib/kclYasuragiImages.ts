import "server-only";
import { createHash } from "node:crypto";
import { lstat, readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileWorkspace, kclLocalRoot } from "./kclWorkspace";

const LOCAL = /^\/yogi-images\/[A-Za-z0-9_./-]+\.(?:png|webp)$/;
const PRIVATE = /^\/api\/admin\/kcl\/yasuragi\/image\/([a-f0-9]{64})\.(png|webp)$/;
const PNG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const MAX_IMAGE = 20_000_000;

async function decodes(bytes: Buffer, format: "png" | "webp") {
  if (!bytes.length || bytes.length > MAX_IMAGE) return false;
  try {
    const sharp = (await import("sharp")).default;
    const image = sharp(bytes, { failOn: "error", limitInputPixels: 24_000_000 });
    const metadata = await image.metadata();
    if (metadata.format !== format || !metadata.width || !metadata.height) return false;
    await image.stats();
    return true;
  } catch { return false; }
}

export async function readKclPoseImageAsset(hash: string, format: "png" | "webp") {
  if (!/^[a-f0-9]{64}$/.test(hash) || !["png", "webp"].includes(format)) throw new Error("Invalid KCL pose image path");
  const root = kclLocalRoot();
  if (!root) throw new Error("KCL local mode required");
  const stored = await fileWorkspace(root).read(`yasuragi/images/${hash}.${format}`, MAX_IMAGE);
  if (!stored || stored.sha !== hash || !(await decodes(stored.bytes, format))) throw new Error("KCL pose image missing or corrupt");
  return stored.bytes;
}

export async function saveKclPoseImageAsset(bytes: Buffer, format: "png" | "webp") {
  if (!(await decodes(bytes, format))) throw new Error("Invalid KCL pose image");
  const root = kclLocalRoot();
  if (!root) throw new Error("KCL local mode required");
  const hash = createHash("sha256").update(bytes).digest("hex");
  const key = `yasuragi/images/${hash}.${format}`;
  const store = fileWorkspace(root);
  const existing = await store.read(key, MAX_IMAGE);
  if (existing && existing.sha !== hash) throw new Error("KCL pose image collision");
  if (!existing) await store.create(key, bytes);
  return { url: `/api/admin/kcl/yasuragi/image/${hash}.${format}`, sha: hash, blobPath: null };
}

/** Local bytes only. Remote Blob URLs require a separate verified import, not an optimistic network probe. */
export async function verifyKclLocalPoseImages(repo: string, poses: readonly { id: string; mannequin_angled?: { asset_ref?: string | null } }[]) {
  const verified = new Set<string>();
  const hashes: Record<string, string> = Object.create(null);
  const publicRoot = join(/*turbopackIgnore: true*/ repo, "public");
  for (const pose of poses) {
    const ref = pose.mannequin_angled?.asset_ref;
    const privateMatch = ref ? PRIVATE.exec(ref) : null;
    if (privateMatch) {
      try {
        const bytes = await readKclPoseImageAsset(privateMatch[1], privateMatch[2] as "png" | "webp");
        verified.add(pose.id); hashes[pose.id] = createHash("sha256").update(bytes).digest("hex");
      } catch { /* Missing or changed workspace image blocks acceptance. */ }
      continue;
    }
    if (!ref || !LOCAL.test(ref) || ref.split("/").includes("..")) continue;
    try {
      const repoStat = await lstat(/*turbopackIgnore: true*/ repo);
      const publicStat = await lstat(/*turbopackIgnore: true*/ publicRoot);
      if (repoStat.isSymbolicLink() || publicStat.isSymbolicLink() || !publicStat.isDirectory()) continue;
    } catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") continue; throw error; }
    const parts = ref.slice(1).split("/");
    let path = publicRoot;
    let unsafe = false;
    for (const part of parts) {
      path = join(path, part);
      try { if ((await lstat(/*turbopackIgnore: true*/ path)).isSymbolicLink()) { unsafe = true; break; } }
      catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") { unsafe = true; break; } throw error; }
    }
    if (unsafe) continue;
    const stat = await lstat(/*turbopackIgnore: true*/ path);
    if (!stat.isFile() || stat.size === 0 || stat.size > MAX_IMAGE) continue;
    const bytes = await readFile(/*turbopackIgnore: true*/ path);
    if (bytes.length !== stat.size) continue;
    const valid = ref.endsWith(".png") ? bytes.subarray(0, 8).equals(PNG) :
      bytes.length >= 12 && bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP";
    if (!valid) continue;
    if (!(await decodes(bytes, ref.endsWith(".png") ? "png" : "webp"))) continue;
    verified.add(pose.id);
    hashes[pose.id] = createHash("sha256").update(bytes).digest("hex");
  }
  return { verified, hashes };
}
