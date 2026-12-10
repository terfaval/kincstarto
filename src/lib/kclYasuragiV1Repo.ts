import "server-only";
import { createHash } from "node:crypto";
import { lstat, readFile } from "node:fs/promises";
import { join } from "node:path";
import { publicSummary, validRelease, type PublicPracticeSummary, type PublicRelease } from "@/features/yasuragi/lib/practice-release-core";
import { validatePrototypeScript } from "@/features/yasuragi/lib/practice-engine";

const ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/;
const HASH = /^[a-f0-9]{64}$/;
const IMAGE = /^\/content\/yasuragi\/poses\/([a-f0-9]{64})\.(png|webp)$/;
const digest = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
const keys = (value: Record<string, unknown>, expected: string) => Object.keys(value).sort().join("|") === expected;

async function bounded(repo: string, parts: string[], limit: number) {
  let path = repo;
  for (const part of parts) {
    path = join(path, part);
    const stat = await lstat(/*turbopackIgnore: true*/ path);
    if (stat.isSymbolicLink()) throw new Error("Public v1 repo symlink forbidden");
  }
  const bytes = await readFile(/*turbopackIgnore: true*/ path);
  if (!bytes.length || bytes.length > limit) throw new Error("Invalid public v1 file size");
  return bytes;
}

export async function listRepoKclV1Practices(repo = process.cwd()): Promise<PublicPracticeSummary[]> {
  let bytes: Buffer;
  try { bytes = await bounded(repo, ["data", "content", "yasuragi", "v1", "catalog.json"], 300_000); }
  catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") throw new Error("V1 migration inventory missing"); throw error; }
  const raw: unknown = JSON.parse(bytes.toString("utf8"));
  if (!object(raw) || !keys(raw, "complete|format|practices|sourceInventorySha") || raw.format !== "kcl.yasuragi.v1-catalog.v1" ||
      raw.complete !== true || typeof raw.sourceInventorySha !== "string" || !HASH.test(raw.sourceInventorySha) ||
      !Array.isArray(raw.practices) || raw.practices.length > 200) throw new Error("Incomplete public v1 migration inventory");
  const ids = new Set<string>();
  return raw.practices.map((row: unknown) => {
    if (!object(row) || !keys(row, "durationSec|practiceId|publishedAt|releaseId|title|version") ||
        typeof row.practiceId !== "string" || !ID.test(row.practiceId) || ids.has(row.practiceId) ||
        typeof row.title !== "string" || !row.title || typeof row.version !== "string" || !row.version ||
        typeof row.durationSec !== "number" || !Number.isSafeInteger(row.durationSec) || row.durationSec < 60 ||
        typeof row.publishedAt !== "string" || !Number.isFinite(Date.parse(row.publishedAt)) ||
        typeof row.releaseId !== "string" || !/^[0-9]{13}-[0-9a-f-]{36}\.json$/.test(row.releaseId))
      throw new Error("Invalid public v1 summary");
    ids.add(row.practiceId);
    return row as PublicPracticeSummary;
  });
}

export async function readRepoKclV1Practice(repo: string, practiceId: string): Promise<PublicRelease> {
  if (!ID.test(practiceId)) throw new Error("Invalid public v1 practice ID");
  const summary = (await listRepoKclV1Practices(repo)).find(row => row.practiceId === practiceId);
  if (!summary) throw new Error("Unlisted public v1 practice");
  const bytes = await bounded(repo, ["data", "content", "yasuragi", "v1", `${practiceId}.json`], 2_000_000);
  const raw: unknown = JSON.parse(bytes.toString("utf8"));
  if (!object(raw) || !keys(raw, "format|originReleaseSha|release") || raw.format !== "kcl.yasuragi.public-v1.v1" ||
      typeof raw.originReleaseSha !== "string" || !HASH.test(raw.originReleaseSha) ||
      !validRelease(raw.release, practiceId, summary.releaseId)) throw new Error("Invalid public v1 release");
  const release = raw.release;
  if (Object.entries(publicSummary(release)).some(([key, value]) => value !== summary[key as keyof PublicPracticeSummary]))
    throw new Error("Public v1 catalogue/release mismatch");
  for (const [id, pose] of Object.entries(release.poses)) {
    if (!ID.test(id) || !object(pose) || pose.id !== id || typeof pose.imageUrl !== "string") throw new Error("Invalid public v1 pose");
    const match = IMAGE.exec(pose.imageUrl);
    if (!match) throw new Error("Invalid public v1 pose image URL");
    const imageBytes = await bounded(repo, ["public", "content", "yasuragi", "poses", `${match[1]}.${match[2]}`], 20_000_000);
    if (digest(imageBytes) !== match[1]) throw new Error("Corrupt public v1 image hash");
  }
  if (validatePrototypeScript(release.script, release.poses).length) throw new Error("Invalid public v1 playback");
  return release;
}
