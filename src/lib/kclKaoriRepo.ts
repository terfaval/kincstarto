import "server-only";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { parsePublicKaori } from "@/features/kaori/lib/public";

/** Public release reader. No private editor store, Blob token, or fallback. */
export async function readRepoKaori(repo = process.cwd()) {
  const bytes = await readFile(join(repo, "data/content/kaori/catalog.json"));
  if (bytes.length > 5_000_000) throw new Error("Kaori release exceeds bound");
  return parsePublicKaori(JSON.parse(bytes.toString("utf8")));
}
