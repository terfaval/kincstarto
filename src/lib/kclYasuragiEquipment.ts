import "server-only";
import { createHash } from "node:crypto";
import { lstat, readFile } from "node:fs/promises";
import { join } from "node:path";
import { readEquipmentCatalogue } from "./kclEquipmentStore.ts";
import { equipmentEditorial, equipmentRecord } from "./kclEquipmentCore.ts";
import { readKclPoseImageAsset } from "./kclYasuragiImages.ts";
import { propLabelToSlug } from "./yogiPropCatalog.ts";

const PRIVATE = /^\/api\/admin\/kcl\/yasuragi\/image\/([a-f0-9]{64})\.(png|webp)$/;
const hash = (bytes: Uint8Array | string) => createHash("sha256").update(bytes).digest("hex");
export type KclEquipmentView = { key: string; label: string; tier: "basic" | "targeted" | "legacy";
  kind: "surface" | "portable" | "environment"; use: string; imageUrl: string | null };

/** Resolve only the keys used by one practice. Private refs never enter the public record. */
export async function resolveKclEquipmentDependencies(keys: readonly string[], repo = process.cwd()) {
  const catalogue = (await readEquipmentCatalogue()).catalogue;
  const localRecords: Record<string, KclEquipmentView> = {};
  const publicRecords: Record<string, KclEquipmentView> = {};
  const semanticHashes: Record<string, string> = {};
  const imageHashes: Record<string, string | null> = {};
  const files: Array<{ path: string; bytes: Buffer; sha256: string }> = [];
  for (const key of [...new Set(keys)].sort()) {
    const record = equipmentRecord(catalogue, key);
    const meaning = { key: record.key, tier: record.tier, kind: record.kind, ...equipmentEditorial(record) };
    semanticHashes[key] = hash(JSON.stringify(meaning));
    const base = { key, label: record.label, tier: record.tier, kind: record.kind, use: record.use };
    const match = record.imageRef ? PRIVATE.exec(record.imageRef) : null;
    if (record.imageRef && !match) throw new Error(`Invalid local equipment image: ${key}`);
    let publicUrl: string | null = null;
    let localUrl: string | null = record.imageRef;
    if (match) {
      const bytes = await readKclPoseImageAsset(match[1], match[2] as "png" | "webp");
      const actual = hash(bytes);
      if (actual !== match[1]) throw new Error(`Corrupt equipment image: ${key}`);
      publicUrl = `/content/yasuragi/equipment/${actual}.${match[2]}`;
      files.push({ path: `public${publicUrl}`, bytes, sha256: actual });
      imageHashes[key] = actual;
    } else {
      const path = join(/*turbopackIgnore: true*/ repo, "public", "yogi", "props", `${propLabelToSlug(key)}.png`);
      let exists = true;
      try {
        for (const part of [repo, join(repo, "public"), join(repo, "public", "yogi"), join(repo, "public", "yogi", "props"), path])
          if ((await lstat(/*turbopackIgnore: true*/ part)).isSymbolicLink()) throw new Error("Unsafe static equipment image path");
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") exists = false;
        else throw error;
      }
      if (!exists) {
        if (record.tier !== "legacy") throw new Error(`Missing supported equipment image: ${key}`);
        imageHashes[key] = null;
      } else {
        const bytes = await readFile(/*turbopackIgnore: true*/ path);
        if (!bytes.length || bytes.length > 20_000_000) throw new Error(`Invalid static equipment image: ${key}`);
        const sharp = (await import("sharp")).default;
        const image = sharp(bytes, { failOn: "error", limitInputPixels: 24_000_000 });
        const metadata = await image.metadata();
        if (metadata.format !== "png" || !metadata.width || !metadata.height) throw new Error(`Invalid static equipment image: ${key}`);
        await image.stats();
        const actual = hash(bytes);
        publicUrl = `/content/yasuragi/equipment/${actual}.png`;
        localUrl = `/yogi/props/${propLabelToSlug(key)}.png`;
        files.push({ path: `public${publicUrl}`, bytes, sha256: actual });
        imageHashes[key] = actual;
      }
    }
    localRecords[key] = { ...base, imageUrl: localUrl };
    publicRecords[key] = { ...base, imageUrl: publicUrl };
  }
  return { localRecords, publicRecords, semanticHashes, imageHashes, files };
}
