import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const source = readFileSync(new URL("../../src/app/admin/kcl-hybrid/page.tsx", import.meta.url), "utf8");
test("online inventory is gated before gateway construction", () => {
  const body = source.slice(source.indexOf("async function onlineInventory"), source.indexOf("const label"));
  assert.match(body, /if \(!requested\) return \{ state: "not-requested", entries: \[\] \};/);
  assert.ok(body.indexOf("if (!requested)") < body.indexOf("blobHybridWorkspace("));
  assert.match(source, /const requested = query.online === "1"/);
  assert.match(source, /onlineInventory\(requested\)/);
});
test("history comparison is selected and skips equal heads", () => {
  assert.match(source, /if \(bothVerified && selected !== null\)/);
  assert.match(source, /localRows.get\(selected\), right = onlineRows.get\(selected\)/);
  assert.match(source, /root && left && right && left.head.revisionId !== right.head.revisionId/);
  assert.doesNotMatch(source, /for \(const key of keys\)/);
  assert.match(source, /name="compare" value=\{key\}/);
  assert.match(source, /prefetch=\{false\} href=\{`\/admin\/yasuragi/);
});
