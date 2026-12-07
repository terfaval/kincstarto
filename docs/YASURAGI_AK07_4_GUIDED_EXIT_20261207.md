# AK07/4 — Illustrated confirmation-gated exits

Prepared 2026-12-07 against the fresh post-AK07/3 source snapshot. The operator accepted the preceding experience; all twelve preceding patch files match the snapshot. No new commit ID is assumed.

## Additive v2 grammar

A self-paced unit keeps its existing `timing.exit.durationSec` and `timing.exit.text`. An optional `timing.exit.steps` array adds one to eight individually confirmed steps. Each has exactly `id`, `durationSec`, `poseIds`, `text`: unique local ID, integer minimum reading time (5–300 seconds), one or two distinct ordered canonical pose IDs, and independent full/mini copy. The sum of minima equals the exit duration (5–300 seconds). No extra flags, hidden automatic transitions or fixed-timing exit extensions. Absence of steps retains the previous timed exit. All reachable step-image dependencies enter the existing inventory and approval/review gates; blocked routes remain excluded. Additional human waiting is not counted in authored clock estimates; detail/simulator disclose this distinction.

## Runtime and interface

Manual finish and active ceiling enter the same first exit step. Once current image loading completes, the clock runs only to its minimum. The step then remains visible until an explicit, identity-matched confirmation. No timer expiry, pause/resume, stale event, duplicate click or background catch-up can advance it. The next step starts with its own image/copy and existing bowl signal; no repeated signal during waiting. The last confirmed step continues to the authored route. Missing or failed step imagery blocks confirmation; the abort control remains available. All mini/full presentations share the same session and clock. The previous variation switch panel and legacy timed exit remain distinct.

The Kit exports `transitionContract`; JSON is the primary authoring path. The private virtual simulator confirms steps explicitly. The visual editor displays imported step images and supports text/minimum-time refinement with synchronized total duration. It does not require the operator to build step lists manually.

## Verification and limits

- 12 new tests, 398 selected source-only tests in total, including validator, inventory, clock, stale actions, pauses, audio, compatibility, editor, import and privacy boundaries.
- Isolated strict TypeScript for runtime/validator/audio/detail and TSX syntax checks. No installed full project build in the source-only environment.
- 360 isolated Chromium geometry/reachability assertions (10 sizes, 2 themes, 3 representative steps, 6 checks per scene); actual CSS with representative fixture markup and placeholder images, not live Next.js playback.
- Separate technical-only draft with three steps of 6, 7 and 8 seconds, four existing IDs from the last supplied Kit, and 60–72 seconds authored duration plus waiting. Verify actual image availability at import; do not perform these test-only instructions as yoga. Earlier real demo remains structurally valid with unchanged legacy timing.

No new dependencies, actual asset changes, live data writes, publication/approval changes, push or deployment. Local full TypeScript/build and desktop/mobile/mini image/audio acceptance remain required. AK07/5 will align the authoring skill and revise the real demo with the new grammar and a separate movement/editorial review.
