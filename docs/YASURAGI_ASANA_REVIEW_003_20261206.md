# ASANA-REVIEW-003 — Scale & Position Editor

Source: fresh Kincstarto ZIP after REVIEW-002 operator-reported successful 22/22 tests, full typecheck/build and commit `7997d37` on `main`. No actual Git history is present in the archive. Existing unrelated working-tree changes are outside this ticket.

## Scope and contract

- In `/admin/yasuragi/asanas?view=review`, select a verified, decoded image with measured nonempty bounds and genuinely transparent pixels, classify as illustration, and open the scale/position editor. An anatomy-reference role, missing/opaque/unmeasured image or stale QA cannot open the editor. No server save, no catalogue write, no publication, no new dependencies.
- Preview the entire source canvas alongside a 1536 × 1536 RGBA-capable canvas. At 100%, contain the complete source canvas in the standard square; source pixel density is not character scale. A uniform multiplier (25–200%) is applied about the output center; offsets (±768 integer output pixels) are applied afterward. No alpha-bounds normalization, stretch, crop-to-content, or automatic head-scale inference. Positive X is right and positive Y down. Reset restores 100%, zero offsets.
- Light/dark display, optional 30% local reference overlay, center and 5% margin guides are display only. All nonzero source alpha counts toward bounds. The projected minimum margin under 77 px is a warning; under 2 px blocks export to allow a conservative sampling margin. Source edge contact is separately warned, as previously missing pixels cannot be recovered. The exported canvas is remeasured, and empty, opaque or edge-contact output is rejected. A valid margin is not a visual QA pass.
- Browser encodes PNG from the original decoded bitmap, not a thumbnail or previous rescale. Recheck full canonical snapshot, read protected source and compare SHA-256 before exporting, recheck source bytes and snapshot after encoding. Abort on source change, unmount or failed check. Output size limited to 8 MiB (existing bounded reader). The local proposal ZIP includes `corrected.png` and `proposal.json`; the latter uses `yasuragi.asana-scale.proposal.v1`, `proposalOnly: true`, exact catalogue revision/pose ID/slot/ref/source SHA-256, source dimensions, source edge flag, transform, output SHA-256 and pixel observations, all QA dimensions pending. It is not a supported import or applied asset revision. Existing review draft decisions still refer to the original bytes. No auto approval, no asset replacement, no auto upload.
- Corrections are local transient state; export before switching slots or closing the editor. A subsequent ticket will integrate proposal import/revision workflows; this ticket deliberately makes no storage changes. Master references and actual scale calibration remain separate.

## Acceptance checks

1. Review workspace remains functional; no changes to existing export/QA draft format. Select illustration with real alpha; compare full source canvas and corrected preview. Opaque image/reference role cannot open editor.
2. At 100%, previews show matching relative figure size even for smaller source canvas resolution. Set 80% then X/Y offsets; verify uniform scale and movement; reset. Compare compact and extended poses without stretching or crop-to-content.
3. Set a clipping transform: download disabled, warning visible. Source-edge warning remains even when shrinking. Test 5% guide and optional reference overlay; both must be absent in exported PNG. Light/dark display must not alter exported pixels.
4. Export valid proposal ZIP, inspect 1536 × 1536 PNG with transparency and `proposal.json` with source and output hashes and five pending verdicts. If source changes during review, export fails. Verify original asset/ref and catalogue stay unchanged. No server writes. On narrow <=420px viewport no horizontal overflow.
5. Close/reselect: state resets, no implied autosave. Reopen and verify previous QA draft remains available for original image only.

## Verification

Focused geometry and static wiring tests: `node --experimental-strip-types --test scripts/test-yasuragi-asana-scale.mjs scripts/test-yasuragi-asana-review-workspace.mjs scripts/test-yasuragi-asana-review-export.mjs scripts/test-yasuragi-u07-asana-studio.mjs`. Isolated geometry strict TypeScript and TSX transpile checks in source-only environment. Full project TypeScript, production build and actual browser PNG/ZIP export/mobile QA remain user-side checks. No dependency installation, commit, push or live changes performed here.
