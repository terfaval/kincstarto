# ASANA-REVIEW-004 — External catalogue review Result

Source: fresh Kincstarto ZIP after operator-reported REVIEW-003 local checks (27/27, TypeScript, production build) and commit `190277a` on `main`. Browser acceptance of REVIEW-003 was not independently demonstrated. No Git history or installed dependencies in the source snapshot.

## Scope

- External audit of the current Startup ZIP returns a single JSON file, `yasuragi.asana-review.result.v1`. The export now includes `review-contract.json` and `result-template.json` (empty reviews are a template, not an importable Result). Existing Startup v1 catalogue, original images, contact sheets and manifest remain unchanged in meaning. Previous Startup v1 exports can also be used: take `exportId`, `catalogueRevision` from manifest and `poseId`, `slot`, `checksum` from catalogue/assets.json. No historical revision or master registry is inferred.
- Import in `/admin/yasuragi/asanas?view=review` under External audit Result. Read at most 5 MiB JSON. Reject unknown schema, non-proposal, malformed source export UUID, stale catalogue revision, empty/duplicate/unknown slots, invalid roles/actions/QA/hash, extra unsupported root/entry fields and unexpected reference. Resolve current canonical refs internally; external input does not drive fetch URLs. Read protected current image bytes and compare SHA-256, with full snapshot comparison before and after each verification. Missing slots require null checksum and pending visual QA. Existing but unavailable images cannot be verified; omit them from external Result and record separately. Reject the entire file on any verification failure, not a partially applied import.
- Preview all proposed decisions, including notes, five QA states and optional transform. Merge only with explicit confirmation; overlapping local decisions are preserved by default, replaced only on opt-in. Repeat source checks before merge. Imported decisions are unsaved local QA proposals until exported as the existing workspace-draft.v1 JSON. Draft format extended additively by optional `sourceExportId` and `proposedTransform`; old drafts remain valid. No catalogue writes, no automatic approval/publication. Export ID is provenance supplied by the author, not proof of a server-registered/signed Startup.
- For scale or position corrections, Result may include a `proposedTransform` (uniform integer scalePercent 25–200, integer offsetX/Y in output pixels ±768, center origin, full-canvas contain, 1536 square). Role must be illustration. Reposition requires scalePercent 100. Open the selected slot's existing Scale Editor to start at these values and inspect/adjust. Its source-alpha eligibility, actual geometry, clipping and output checks remain in effect. Imported transform range validation is not geometric or visual approval. Changing the role/action to an incompatible value removes the stored transform. The editor still exports its separate PNG + proposal ZIP; this ticket does not import arbitrary corrected PNGs or existing correction ZIPs, regenerate images, persist asset revisions or apply them to the live catalogue. The transform route deliberately re-renders from canonical bytes instead of trusting a supplied PNG. Corrected output has all QA pending.

## Example Result (illustrative identifiers only)

```json
{
  "schema": "yasuragi.asana-review.result.v1",
  "proposalOnly": true,
  "sourceExportId": "00000000-0000-4000-8000-000000000000",
  "sourceCatalogueRevision": "actual manifest catalogueRevision",
  "reviews": [
    {
      "poseId": "actual catalogue pose ID",
      "slot": "mannequin_angled",
      "checksum": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      "role": "illustration",
      "qa": {"identity":"pending","style":"pending","anatomy":"pending","scale":"fail","technical":"pending"},
      "action": "rescale",
      "notes": "Example scale proposal, not a calibrated measurement.",
      "proposedTransform": {"scalePercent":88,"offsetX":0,"offsetY":12}
    }
  ]
}
```

Missing slots use `role: undecided`, `checksum: null`, all QA pending, `action: create_missing` or `manual_review`. For genuine audit work only include supported observations; do not infer anatomy or character approval from technical measurement. Use no external output path, PNG bytes, signed URL or publication field.

## Acceptance

1. Export Startup; check the new contract/template are manifest-indexed and source IDs agree. Original export still works. Prepare a small Result with exact IDs/checksums from that export (at least one present image and, if available, one missing slot). Use non-production example decisions and don't approve a pose solely to test.
2. Load Result in review view. Preview shows exact slots, QA, notes and transform; no change to local decision until confirmed. Cancel/discard: no change. Merge and confirm: only local decisions change; save/restore the QA draft and verify provenance/transform retained. Test same file with an existing decision: default preserves; explicit overwrite replaces only overlapping slots.
3. Tamper revision, SHA-256, duplicate slot, transform range or publication field: whole preview rejected. Test changed canonical source if a disposable test source is available; don't modify live assets just to test. No partial merge on rejection.
4. Open an eligible transparent illustration with transform. Editor starts at imported values, displays clip warning/gate if necessary, produces ordinary separate correction ZIP only on explicit export. Original image, publication and canonical pose data are unchanged. Verify narrow <=420px layout.

## Verification

Six focused Result tests plus 27 existing regression tests passed in source-only environment, including actual mocked export contract/template and hash checks. Strict isolated TypeScript on pure modules/export using a temporary Pose declaration (not a full schema check); TSX transpile diagnostics clean. Full project TypeScript, Next production build and actual browser tests are operator-side. No installation, deploy, commit, asset or Blob mutation performed here.
