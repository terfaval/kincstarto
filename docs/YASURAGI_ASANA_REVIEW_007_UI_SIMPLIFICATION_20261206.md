# ASANA-REVIEW-007 — GPT-first illustration workflow (2026-12-06)

## Scope and operating flow

The existing Ászanaműhely remains the default searchable data/PNG editor. The existing `?view=review` route is labelled **GPT képes munkamenet**. Only this view displays the full image Startup ZIP exporter; its optional reference is folded. Export includes saved QA, not unsaved changes. No storage, API, image pipeline, JSON schema, auth or publication policy changes.

1. Open GPT képes munkamenet, restore the historical QA draft if necessary using the single Result JSON input, and explicitly save QA. Reload to verify persistence. Generate/download Startup ZIP and send it to GPT.
2. The same file input recognizes `yasuragi.asana-review.result.v1` (audit proposal), `yasuragi.asana-review.apply-result.v1` (scale/publish proposal) or `yasuragi.asana-review.workspace-draft.v1` (historical QA backup). Filename is not used to route. Unknown/non-proposal/oversize JSON is refused. Routing is not validation; the old parsers, source checks and server gates remain authoritative. New import discards previous pending preview, including on invalid replacement. Historical restore retains existing explicit confirmation and reconciliation behavior.
3. Review audit summary and choose whether to overwrite existing decisions; explicitly merge then save QA. Apply import requires saved current QA and no unsaved changes, then uses the existing server preview and explicit whole-batch confirmation (at most ten). Pending apply cannot coexist with a new import. Changing QA or saving it clears an old apply preview. No automatic apply. After a successful or uncertain apply, reload remains required, and the reload action appears after the request settles.
4. Open **Haladó eszközök** for manual per-slot review, gallery/filter, local reference, scale editor and QA backup exports. Existing controls and deep links remain available; PNG swaps remain in the data editor. Old image revisions and QA rules remain those in 005/006.

## Verification and limitations

- Operator log: 006 commit `79099a9`, 385/385 tests, full TypeScript/build, pinned Sharp 0.35.6; authenticated Blob operations not yet evidenced.
- 389/389 source-only tests (50 exact test files, four new routing/wiring tests), focused 49/49 before final small UI polish, TS/TSX transpile checks on five files and isolated strict TypeScript for import router. Local Sharp 0.34.1; no new dependencies. No browser or full installed build in assistant environment; tests of UI wiring inspect source, not rendered UI.
- Manual acceptance: desktop and <=420px; one JSON input, optional/advanced folds, historical restore/save/reload, wrong schema, valid review preview/merge, valid Apply preview and discard without mutation, and existing manual PNG editor. Only after confirmed visual/professional readiness approve an actual apply. No live writes or automatic publish by this patch.
- This is the planned final UI ticket. Use the existing Startup/Result contracts to guide actual catalogue work; final character, anatomical and scale calibration are independent editorial work. Keep live storage and browser acceptance open until verified.
