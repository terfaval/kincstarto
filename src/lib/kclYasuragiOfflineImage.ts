import "server-only";
import { createHash } from "node:crypto";
import sharp from "sharp";
import type { Pose } from "./yogiKnowledgeSchema";

const SHA = /^[a-f0-9]{64}$/;
const LOCAL = /^\/api\/admin\/kcl\/yasuragi\/image\/([a-f0-9]{64})\.(png|webp)$/;
const sha = (bytes: Uint8Array | string) => createHash("sha256").update(bytes).digest("hex");
type Snapshot = { poses: Pose[]; revision: string };
type Input = { poseId: string; sourceRef: string; revision: string; expectedSha: string; format: "png" | "webp" };
type Dependencies = { readSnapshot: () => Promise<Snapshot>; saveImage: (bytes: Buffer, format: "png" | "webp") => Promise<string>;
  saveCatalogue: (poses: Pose[], revision: string) => Promise<string> };
export class KclOfflineImageError extends Error {}

function safeSource(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password && !url.port && !url.search && !url.hash &&
      (url.hostname === "public.blob.vercel-storage.com" || url.hostname === "vercel-storage.com" || url.hostname.endsWith(".public.blob.vercel-storage.com")) &&
      /^\/yogi\/images\/[A-Za-z0-9_./-]+\.(?:png|webp)$/.test(url.pathname) && !url.pathname.includes("..");
  } catch { return false; }
}
function checkInput(input: Input) {
  if (!input || typeof input.poseId !== "string" || !/^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/.test(input.poseId) ||
      typeof input.sourceRef !== "string" || !safeSource(input.sourceRef) ||
      typeof input.revision !== "string" || !input.revision || input.revision.length > 512 ||
      typeof input.expectedSha !== "string" || !SHA.test(input.expectedSha) ||
      !(input.format === "png" || input.format === "webp")) throw new KclOfflineImageError("Invalid offline image source input");
}
async function prepare(input: Input, bytes: Buffer, deps: Dependencies) {
  checkInput(input);
  if (!Buffer.isBuffer(bytes) || !bytes.length || bytes.length > 4_000_000) throw new KclOfflineImageError("Invalid offline image bytes");
  const actual = sha(bytes);
  if (actual !== input.expectedSha) throw new KclOfflineImageError("Offline image SHA mismatch");
  let width = 0, height = 0;
  try {
    const image = sharp(bytes, { failOn: "error", limitInputPixels: 16_777_216 });
    const metadata = await image.metadata();
    if (metadata.format !== input.format || !metadata.width || !metadata.height || metadata.width < 128 || metadata.height < 128 ||
        metadata.width > 4096 || metadata.height > 4096) throw new Error("size/format");
    await image.stats();
    width = metadata.width; height = metadata.height;
  } catch { throw new KclOfflineImageError("Invalid offline image format or pixels"); }
  const snapshot = await deps.readSnapshot();
  if (snapshot.revision !== input.revision) throw new KclOfflineImageError("Offline image catalogue revision changed");
  const matching = snapshot.poses.filter(pose => pose.id === input.poseId);
  if (matching.length !== 1 || matching[0].mannequin_angled?.asset_ref !== input.sourceRef) throw new KclOfflineImageError("Offline image source target changed");
  const snapshotSha = sha(JSON.stringify(snapshot));
  const fingerprint = sha(JSON.stringify({ input, actual, snapshotSha }));
  return { fingerprint, sourceSha: actual, width, height, snapshot, snapshotSha };
}

/** Preview only decodes operator-provided bytes. It never fetches the remote URL. */
export async function planKclOfflinePoseImage(input: Input, bytes: Buffer, deps: Dependencies) {
  const { fingerprint, sourceSha, width, height } = await prepare(input, bytes, deps);
  return { fingerprint, sourceSha, width, height, state: "operator-exported-unverified" as const };
}

/** The imported image remains generated until the existing visual approval path accepts it. */
export async function applyKclOfflinePoseImage(input: Input, bytes: Buffer, fingerprint: string, deps: Dependencies) {
  if (!SHA.test(fingerprint)) throw new KclOfflineImageError("Invalid offline image preview fingerprint");
  const plan = await prepare(input, bytes, deps);
  if (plan.fingerprint !== fingerprint) throw new KclOfflineImageError("Offline image preview changed");
  const ref = await deps.saveImage(bytes, input.format);
  const match = LOCAL.exec(ref);
  if (!match || match[1] !== plan.sourceSha || match[2] !== input.format) throw new KclOfflineImageError("Offline image saved bytes mismatch");
  const now = await deps.readSnapshot();
  if (sha(JSON.stringify(now)) !== plan.snapshotSha) throw new KclOfflineImageError("Offline image snapshot changed");
  const poses = now.poses.map(pose => pose.id === input.poseId ? { ...pose, mannequin_angled: {
    ...pose.mannequin_angled, asset_ref: ref, status: "generated" as const, warning: null, warning_detail: null,
  } } : pose);
  const revision = await deps.saveCatalogue(poses, now.revision);
  return { revision, pose: poses.find(pose => pose.id === input.poseId)!, imageRef: ref, state: "visual-review-required" as const };
}
