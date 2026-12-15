import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createV2DraftSourceDownload, MAX_V2_SOURCE_DOWNLOAD_BYTES } from "../../src/features/yasuragi/lib/practice-v2-source-download.ts";

const draftId = "1797130000000-12345678-1234-4234-8234-123456789abc.json";
const hash = body => createHash("sha256").update(body, "utf8").digest("hex");
// Small serialization fixture; the native store's real schema validation is a separate gate.
const script = { format: "yasuragi.practice.v2", status: "draft", practiceId: "esti-proba", version: "1.0.0", title: "Esti elcsendesedés – ő, ű", locale: "hu-HU" };
const draft = value => ({ draftId, sha256: hash(JSON.stringify(value)), script: value, createdAt: "2026-12-13T04:00:00Z" });

test("portable source preserves the native hash and Hungarian text without exporting draft metadata", () => {
  const saved = draft(script);
  const result = createV2DraftSourceDownload(saved);
  assert.equal(result.ok, true);
  assert.equal(result.filename, `yasuragi-practice-${draftId}`);
  assert.equal(hash(result.body), saved.sha256);
  assert.deepEqual(JSON.parse(result.body), script);
  assert.equal(JSON.parse(result.body).draftId, undefined);
  assert.equal(JSON.parse(result.body).createdAt, undefined);
});
test("tampered source and unsafe download filename are rejected", () => {
  const saved = draft(script);
  assert.throws(() => createV2DraftSourceDownload({ ...saved, script: { ...script, title: "changed" } }), /hash mismatch/);
  assert.throws(() => createV2DraftSourceDownload({ ...saved, draftId: "../private.json" }), /identity/);
});
test("limit uses UTF-8 bytes and allows the exact boundary", () => {
  const prefixBytes = Buffer.byteLength(JSON.stringify({ value: "" }));
  const fit = { value: "a".repeat(MAX_V2_SOURCE_DOWNLOAD_BYTES - prefixBytes) };
  assert.equal(createV2DraftSourceDownload(draft(fit)).ok, true);
  const oversized = { value: "ő".repeat(MAX_V2_SOURCE_DOWNLOAD_BYTES / 2) };
  assert.ok(JSON.stringify(oversized).length < MAX_V2_SOURCE_DOWNLOAD_BYTES);
  assert.deepEqual(createV2DraftSourceDownload(draft(oversized)), { ok: false, reason: "too_large" });
});
test("download remains in the existing authenticated read route and bypasses pose lookup", () => {
  const route = readFileSync(new URL("../../src/app/api/admin/yasuragi/practices/v2/route.ts", import.meta.url), "utf8");
  const ui = readFileSync(new URL("../../src/features/yasuragi/components/YasuragiV2DraftAdmin.tsx", import.meta.url), "utf8");
  const singleDraft = route.slice(route.indexOf("const draft = await readPracticeV2Draft(draftId)"), route.indexOf("export async function POST"));
  assert.ok(route.indexOf("const denied = await requireAdmin();") < route.indexOf("const download = url.searchParams.get"));
  assert.ok(singleDraft.indexOf('if (download === "1")') < singleDraft.indexOf("const all = await loadYasuragiPosePreviews()"));
  assert.ok(singleDraft.includes("...PRIVATE") && singleDraft.includes("Content-Disposition"));
  assert.ok(ui.includes("&download=1") && ui.includes("Gyakorlás JSON letöltése"));
  assert.match(ui, /const MAX_FILE_BYTES = 500_000/);
});
