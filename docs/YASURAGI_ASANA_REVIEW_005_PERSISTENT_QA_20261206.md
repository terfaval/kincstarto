# ASANA-REVIEW-005 — Persistent QA (2026-12-06)

## Product scope

The operator keeps the existing one-at-a-time PNG replacement workflow. GPT prepares review decisions, scale proposals and later publication proposals; only the operator approves and applies them. This ticket persists editorial QA only. No picture generation, image upload or transformation apply, catalogue write, publication, schema migration or new npm dependency. The earlier visual 005 audit is a separate editorial milestone.

## Storage and contract

- Admin-only GET/POST `/api/admin/yasuragi/asanas/review-registry` (same-origin mutation, no-store, 1 MB bounded request and record). GET returns `{version,savedAt,draft}`; a genuinely absent registry has all three null. Corrupt/unavailable storage is an error, never a seed/empty overwrite. POST accepts `{expectedVersion,draft}` and validates the existing workspace-draft v1 contract, current canonical catalogue revision/refs, and a second catalogue snapshot before CAS. Explicit first create / subsequent ETag CAS and exact readback. A collision is 409. No automatically retried writes.
- Private Blob key `yasuragi/asana-review-registry/current-v1.json`, reusing the existing `YASURAGI_PRIVATE_BLOB_READ_WRITE_TOKEN` and store-isolation assertion. No production local fallback. When developing without that token outside production, use the already ignored `private/yasuragi-asana-review/current-v1.json` and the existing local atomic-write/lock CAS helper. This is separate from the family registry and publication store.
- Stored decisions are *proposals*. Image SHA-256 is checked in the browser against current protected image bytes on load and before save; the API validates identity/ref/revision and the shape of the hash, not the image bytes itself. Any future publication or scale-apply API must independently revalidate the canonical source bytes and approval gates. Catalogue and private registry are independent stores, not an atomic multi-store transaction. Text-only edits can change the meaning of anatomy QA even if image bytes match; review those before approving a release.

## Operator flow

1. Open Katalógus QA. It loads the saved registry and compares each prior entry with current pose ID, slot, ref and SHA-256. Missing slots match only while still missing. A changed or removed slot is inactive, not inherited; an unreadable image is a separate diagnostic and blocks a replacement save until resolved. This loads original image bytes (potentially many MiB).
2. For first migration, import the existing `yasuragi-asana-qa-draft.json` via Tervezet visszatöltése. The historical draft parser validates v1, then rechecks each entry. Matching decisions merge into the current draft; changed/removed entries are skipped; a read failure rejects the migration. Explicit confirmation if local decisions exist. The original file is untouched.
3. Click QA mentése. Verify all images of the current draft again and recheck the catalogue. Save the private registry with the version loaded earlier. After successful save/reload the QA appears automatically. For a conflict or uncertain save, download the local notes, refresh and recheck rather than blindly retrying.
4. After manual PNG replacement, refresh the workspace. The affected old QA becomes inactive. Other matching decisions survive. Historical JSON remains downloadable before the next confirmed save; that save retires the inactive entries (no server-side history/archive in v1). The old audit file should be retained locally. A new picture requires its own QA.
5. A new Startup ZIP includes `catalogue/qa-review.json` and `manifest.savedQA`, with active entries matched to actual exported image bytes and separate inactive records/reasons. The old Result v1 contract and template are unchanged. Unavailable registry is explicitly labelled, never treated as saved-empty. An observed QA revision change aborts the export. Export is read-only and includes only last saved QA, not unsaved local edits.

## Checks and boundaries

53/53 source-only tests: 8 persistence tests, 33 ASANA-REVIEW/U07 regressions (including extended export QA cases), 12 existing family registry regressions. Local CAS test uses a temporary directory, not actual Blob. Isolated strict TypeScript for workspace/persistence/registry/export with a temporary Pose projection; TS/TSX syntax check for route, adapter and UI. Real historical audit v1: 75/75 entries and six transforms reconciled against original Startup image bytes offline (historical refs from original draft). This is not a live read. Installed full TypeScript, build, authenticated save/reload, conflict, mobile and export acceptance still operator-side.

Next: REVIEW-006 JSON-based scale and publication proposal apply, then REVIEW-007 simplify UI. Do not treat this proposal registry as authorization for publishing. No commit/push/deploy or live record edits by the assistant.
