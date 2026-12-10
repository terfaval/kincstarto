import "server-only";
import { fileWorkspace, kclLocalRoot } from "./kclWorkspace";
import { readPracticeV2Draft } from "@/features/yasuragi/lib/practice-v2-draft-store";

const KEY = "yasuragi/accepted-v2.json";
const HASH = /^[a-f0-9]{64}$/;
const DRAFT_ID = /^[0-9]{13}-[0-9a-f-]{36}\.json$/;
type Entry = { draftId: string; sourceSha: string };
type Manifest = { format: "kcl.yasuragi.accepted-v2.v1"; source: "fixture"; entries: Record<string, Entry> };

function workspace() {
  const root = kclLocalRoot();
  if (!root) throw new Error("KCL local mode required");
  return fileWorkspace(root);
}
async function validate(raw: string): Promise<Manifest> {
  const value: unknown = JSON.parse(raw);
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid accepted v2 manifest");
  const item = value as Record<string, unknown>;
  if (Object.keys(item).sort().join("|") !== "entries|format|source" || item.format !== "kcl.yasuragi.accepted-v2.v1" || item.source !== "fixture" ||
    !item.entries || typeof item.entries !== "object" || Array.isArray(item.entries)) throw new Error("Invalid accepted v2 manifest");
  const entries = item.entries as Record<string, unknown>;
  if (Object.keys(entries).length > 100) throw new Error("Too many accepted v2 entries");
  for (const [practiceId, input] of Object.entries(entries)) {
    if (!/^[a-z0-9_-]{1,80}$/.test(practiceId) || !input || typeof input !== "object" || Array.isArray(input)) throw new Error("Invalid accepted v2 entry");
    const entry = input as Record<string, unknown>;
    if (Object.keys(entry).sort().join("|") !== "draftId|sourceSha" || typeof entry.draftId !== "string" || !DRAFT_ID.test(entry.draftId) ||
      typeof entry.sourceSha !== "string" || !HASH.test(entry.sourceSha)) throw new Error("Invalid accepted v2 entry");
    const draft = await readPracticeV2Draft(entry.draftId);
    if (!draft || draft.sha256 !== entry.sourceSha || draft.script.practiceId !== practiceId) throw new Error("Accepted v2 source revision is missing or changed");
  }
  return value as Manifest;
}

/** Legacy-named local trial selection. It is neither content acceptance nor a public release. */
export async function readAcceptedV2() {
  const stored = await workspace().read(KEY, 150_000);
  if (!stored) return null;
  const manifest = await validate(stored.bytes.toString("utf8"));
  return { ...manifest, sha: stored.sha, readyForRelease: false as const };
}

/** CAS protects concurrent selection; the immutable draft is checked before and after the write. */
export async function selectAcceptedV2(expectedSha: string | null, draftId: string, sourceSha: string) {
  if (!DRAFT_ID.test(draftId) || !HASH.test(sourceSha)) throw new Error("Invalid accepted v2 source revision");
  const draft = await readPracticeV2Draft(draftId);
  if (!draft || draft.sha256 !== sourceSha) throw new Error("Accepted v2 source revision is missing or changed");
  const before = await readAcceptedV2();
  if ((before?.sha ?? null) !== expectedSha) throw new Error("Accepted v2 revision conflict");
  const entries = { ...(before?.entries ?? {}), [draft.script.practiceId]: { draftId, sourceSha } };
  const manifest: Manifest = { format: "kcl.yasuragi.accepted-v2.v1", source: "fixture", entries };
  const bytes = Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`, "utf8");
  const store = workspace();
  if (expectedSha === null) await store.create(KEY, bytes);
  else await store.cas(KEY, expectedSha, bytes);
  const after = await readAcceptedV2();
  if (!after || after.entries[draft.script.practiceId]?.sourceSha !== sourceSha) throw new Error("Accepted v2 write outcome uncertain");
  return after;
}
