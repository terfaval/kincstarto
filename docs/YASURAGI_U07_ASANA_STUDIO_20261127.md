# Yasuragi U07a — Asanaműhely: katalogus es egyesitett adatlap/illusztracio

**Forras:** `kincstarto-main(20261126-232151).zip`, U06 shell. No live API data were queried or modified in the assistant's sandbox.
**User exported current kit:** `yasuragi.authoring-kit-v2 (1).json`, generatedAt 2026-11-26T23:23:00.199Z; 72 poses, 70 active + 2 draft, 72 records with `hasIllustration=true`, 72 records with `validated=false`. The kit is a snapshot, not a live storage or expert-approval proof.

## Behavior

- Primary `/admin/yasuragi/asanas` now renders a single searchable, image-backed catalogue and a selected pose's editorial fields + illustration preview/upload side by side; desktop split-pane and stacked mobile view <=420 px.
- Editable basics: names, summary, setup, entry, hold, exit, breath, pain notes and minimum/maximum timing; detailed teaching lists under a fold. Unedited fields (category, purpose, pose IDs, status, `validated`, approval flags, asset metadata, anatomy/related IDs) are preserved verbatim.
- Text changes call existing `/api/admin/yogi-knowledge/save` with `intent: "save"` and current `expectedRevision`; schema and quality validation remain server-authoritative. A 409 never triggers a blind overwrite. Data save requires confirmation; no publish/archive/validate action added.
- Image upload uses the existing protected PNG/WebP endpoint, `expected_asset_ref`, a 4 MB cap, before/after preview, clipboard paste, checkbox and explicit confirmation. Text changes must first be saved/discarded. A successful image response advances the local catalogue revision and selected pose.
- Old large knowledge editor / separate image manager remain reachable via **Haladó és korábbi szerkesztőeszközök**, hidden by default; no route or persistence deletion.
- Workshop overview no longer duplicates three large navigation cards: it retains the navigation header, a compact import+Kit action row and saved practice list. Kit download remains `/api/admin/yasuragi/authoring-kit/v2`.

## Safety/limitations

- UI edits to an already active/published pose may affect the current shared catalogue; test browser behavior without submitting destructive live changes. No automatic professional validation or release.
- Old v1 data, APIs, previously published practice routes, private snapshots and imagery remain. No migration/cleanup, no new schema, no new dependency, no automatic image deletion.
- A structured Shiori-style Asana **Startup Kit → Result JSON → batch preflight/import** is **not** part of U07a; a separate U07b contract should be designed against the live pose store with create-only/update CAS and a review diff.
- The assistant source ZIP has no `node_modules`/`.env`/live Blob access. Browser testing, actual image upload, TypeScript and Next production build are operator-side gates. Existing local P08 audit is not remote backup/restore verification.

## Browser QA

1. Open `/admin/yasuragi/asanas`; default is Asanaműhely, no separate data/image choice. Search `kényelmes`, select Easy Pose, inspect correct image, names, fields and status.
2. Modify a text field locally. Observe dirty state. Try navigating to another pose: confirm warning, choose Cancel. Discard, verify saved state restored. Do **not** save an existing published pose solely for QA.
3. Select a disposable draft pose if available. Test text save only after explicit confirmation; new revision must be readable. Verify 409 leaves text in editor rather than overwriting.
4. Paste an image without saving; verify preview, independent confirmation checkbox and disabled upload until checked. Use a disposable draft pose for a real upload only after verifying storage target. Image replacement changes all references of that pose.
5. Check <=420 px wide, keyboard focus, dark/light theme, image backgrounds, no horizontal scrolling. Open Haladó tools to verify older editors still reachable, but default view stays unified.
6. Open `/admin/yasuragi/workshop`; header navigation and Kit download remain, duplicated card block removed. Confirm existing Földön dolgozás draft still listed.

## Verification

- New U07 node helper/static tests: 8 tests PASS.
- Entire UX/U01–U07 source suite: 164/164 PASS.
- Y1a–Y1d-b v2 regression: 64/64 PASS.
- P08 quick local gate: PASS (no live data in ZIP; not production Blob QA).
- Changed TSX/TS syntax: TypeScript `transpileModule`, 0 diagnostics. Full installed-project typecheck/build are Windows installer conditions.
