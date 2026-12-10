import "server-only";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { parseKclPublicShiori } from "./kclShioriStore.ts";
import { publicShioriJson } from "./shioriPrivateState.ts";
import { STYLE_VERSION, SHA, coverVisibilitySha, displaySha, projectCoverBook } from "@/features/shiori/covers/core";
import { isLivingStyle } from "@/features/shiori/covers/styles";

type RepoCover = { bookId: string; revisionId: string; styleVersion: string; layout: string; palette: string; displaySha: string; visibilitySha: string; coverPath: string; thumbnailPath: string };
const assetPath = /^\/content\/shiori\/covers\/([a-f0-9]{64})\.(png|webp)$/;
const hash = (bytes: Uint8Array | string) => createHash("sha256").update(bytes).digest("hex");

/** Reads only tracked release files. No editor workspace or Blob dependency. */
export async function readRepoShiori(repo = process.cwd()) {
  const catalogueBytes = await readFile(join(repo, "data/content/shiori/library.json"));
  const manifestBytes = await readFile(join(repo, "data/content/shiori/covers.json"));
  if (catalogueBytes.length > 5_000_000 || manifestBytes.length > 2_000_000) throw new Error("Shiori release exceeds bound");
  const library = parseKclPublicShiori(JSON.parse(catalogueBytes.toString("utf8")));
  const manifest = JSON.parse(manifestBytes.toString("utf8")) as { format?: string; covers?: RepoCover[] };
  if (manifest.format !== "kcl.shiori.covers.v1" || !Array.isArray(manifest.covers)) throw new Error("Invalid Shiori release manifest");
  const ids = new Set<string>();
  const byBook = new Map(library.books.map(book => [book.id, book]));
  for (const cover of manifest.covers) {
    if (!cover || typeof cover.bookId !== "string" || ids.has(cover.bookId) || !SHA.test(cover.revisionId) ||
      (cover.styleVersion !== STYLE_VERSION && !isLivingStyle(cover.styleVersion)) ||
      !["B", "D", "F"].includes(cover.layout) || typeof cover.palette !== "string" || !/^[a-z0-9_]{1,80}$/.test(cover.palette) ||
      !SHA.test(cover.displaySha) || !SHA.test(cover.visibilitySha) ||
      !assetPath.test(cover.coverPath) || !cover.coverPath.endsWith(".png") ||
      !assetPath.test(cover.thumbnailPath) || !cover.thumbnailPath.endsWith(".webp")) throw new Error("Invalid Shiori release cover");
    const source = byBook.get(cover.bookId);
    if (!source) throw new Error("Shiori release cover has no book");
    const { book, display } = projectCoverBook(source as unknown as Record<string, unknown>, cover.styleVersion);
    if (displaySha(display) !== cover.displaySha || coverVisibilitySha(book, display) !== cover.visibilitySha) throw new Error("Shiori release cover identity mismatch");
    ids.add(cover.bookId);
  }
  return { library, covers: manifest.covers, sha256: hash(publicShioriJson(library)) };
}

export async function resolveRepoShioriCover(repo: string, bookId: string, revisionId: string, size: "cover" | "thumbnail") {
  const release = await readRepoShiori(repo);
  const cover = release.covers.find(item => item.bookId === bookId && item.revisionId === revisionId);
  if (!cover) return null;
  const path = size === "cover" ? cover.coverPath : cover.thumbnailPath;
  const expected = assetPath.exec(path)?.[1];
  if (!expected) throw new Error("Invalid Shiori release asset path");
  const bytes = await readFile(join(repo, "public", path.slice(1)));
  if (bytes.length > 20_000_000 || hash(bytes) !== expected) throw new Error("Shiori release asset integrity failure");
  return { bytes, contentType: size === "cover" ? "image/png" : "image/webp" };
}
