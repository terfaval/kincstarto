# Yasuragi U07c — GPT-asana Result ellenorzott alkalmazasa (2026-11-27)

## Forras es terjedelem

- Fresh `kincstarto-main(20261127-110533).zip`, U07b authoring endpoint present. Expected previous local commit: `1b01704`.
- Attached `yasuragi-asana-startup-v1.json`: `yasuragi.asana.startup.v1`, `baseRevision=head:"f0a4554e7f18efbc8f53920c9580b9f4"`, 72 poses (70 active, 2 draft). This is an **input catalogue snapshot**, not a GPT Result and not an instruction to update all poses.
- This round preserves the U07b GET/POST read-only preflight endpoint, current U07a manual pose and image editors, practice import, v1/v2 runtime and publication.

## U07c contract

- U07b preview remains the first step. The editor shows the changed fields, original versus proposed text, errors, warnings, and each new draft's illustration brief.
- Nothing is preselected. Select individual valid updates and/or new draft proposals, optionally use Select all ready, then explicitly acknowledge and confirm in a native browser confirmation.
- Apply request: `POST /api/admin/yasuragi/asanas/authoring/apply`, JSON object `{ result: <yasuragi.asana.result.v1>, expectedRevision, selectedPoseIds: [...], confirm: true }`.
- Authentication and same-origin mutation guard via `requireAdmin(request)`. Bounded request; exact top-level shape; all IDs unique, valid, and present in the changed Result.
- Server reads CURRENT canonical catalogue and checks the Result's `baseRevision`. It recomputes semantic diffs, verifies selected updated poses with actual `PoseSchema` and `validatePoseQuality`, selected new poses with existing U03 `assessV2PoseProposal`, and checks ID/normalized slug collisions.
- One `store.savePoses(next, revision)` CAS commit for all selected records (atomic snapshot). Stale revision and parallel write conflicts return 409 without automatic retries. Ambiguous commit result returns a verification warning rather than replaying writes.
- Existing pose ID, slug, status, content_status, validated and image slots preserved. New poses must be unapproved, image-less `draft` records. No publishing, image upload or expert signoff happens.
- Any unselected proposal or update remains unchanged. Editing in the manual studio or pending image selection blocks the GPT apply button. On successful save, the live catalogue is refreshed and stale preview cleared.

## Verification and limitations

- Local isolated UX/U01-U07c 181 tests passed; v2 regression 64/64; P08 quick gate passed. TS/TSX syntax checked. Full TypeScript + Next production build requires the user checkout with installed node_modules and is a mandatory installer gate.
- Local P08 does NOT verify production Blob backup, restore or deployment. No live writes made by the assistant.
- Because the Result is not saved into a project archive, keep your GPT Result JSON: illustration briefs remain in that file and are not independently imported as images.
- Manual acceptance: use a harmless valid test edit first, inspect diff, confirm skip/select behavior, simulate cancellation, then consider a real saved update only after checking the local storage target; verify no photo or status was changed. Repeat at <=420px width.
