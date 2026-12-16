# AK07/4 — Illustrated confirmation-gated exits

Prepared 2026-12-07 against the fresh post-AK07/3 source snapshot. The operator accepted the preceding experience; all twelve preceding patch files match the snapshot. No new commit ID is assumed.

## Additive v2 grammar

A self-paced unit keeps its existing `timing.exit.durationSec` and `timing.exit.text`. An optional `timing.exit.steps` array adds one to eight individually confirmed steps. Each has exactly `id`, `durationSec`, `poseIds`, `text`: unique local ID, integer minimum reading time (5–300 seconds), one to three distinct ordered canonical pose IDs, and independent full/mini copy. The sum of minima equals the exit duration (5–300 seconds). No extra flags, hidden automatic transitions or fixed-timing exit extensions. Absence of steps retains the previous timed exit. All reachable step-image dependencies enter the existing inventory and approval/review gates; blocked routes remain excluded. Additional human waiting is not counted in authored clock estimates; detail/simulator disclose this distinction. YAS-P1-01b extends the original one-to-two image limit to three; one three-image step remains one instruction, minimum and confirmation. The Authoring Skill must use this 1–3 ordered `poseIds` rule in its next revision.

## Runtime and interface

Manual finish and active ceiling enter the same first exit step. Once current image loading completes, the clock runs only to its minimum. The step then remains visible until an explicit, identity-matched confirmation. No timer expiry, pause/resume, stale event, duplicate click or background catch-up can advance it. The next step starts with its own image/copy and existing bowl signal; no repeated signal during waiting. The last confirmed step continues to the authored route. Missing or failed step imagery blocks confirmation; the abort control remains available. All mini/full presentations share the same session and clock. The previous variation switch panel and legacy timed exit remain distinct.

The Kit exports `transitionContract`; JSON is the primary authoring path. The private virtual simulator confirms steps explicitly. The visual editor displays imported step images and supports text/minimum-time refinement with synchronized total duration. It does not require the operator to build step lists manually.

## Verification and limits

- 12 new tests, 398 selected source-only tests in total, including validator, inventory, clock, stale actions, pauses, audio, compatibility, editor, import and privacy boundaries.
- Isolated strict TypeScript for runtime/validator/audio/detail and TSX syntax checks. No installed full project build in the source-only environment.
- 360 isolated Chromium geometry/reachability assertions (10 sizes, 2 themes, 3 representative steps, 6 checks per scene); actual CSS with representative fixture markup and placeholder images, not live Next.js playback.
- Separate technical-only draft with three steps of 6, 7 and 8 seconds, four existing IDs from the last supplied Kit, and 60–72 seconds authored duration plus waiting. Verify actual image availability at import; do not perform these test-only instructions as yoga. Earlier real demo remains structurally valid with unchanged legacy timing.

No new dependencies, actual asset changes, live data writes, publication/approval changes, push or deployment. Local full TypeScript/build and desktop/mobile/mini image/audio acceptance remain required. AK07/5 will align the authoring skill and revise the real demo with the new grammar and a separate movement/editorial review.

## YAS-P1-01b contract update (2026-12-16)

`timing.exit.steps[].poseIds` now accepts **1–3 distinct, ordered canonical pose IDs**. Three IDs describe one step, one full/mini instruction, one integer minimum time and one explicit confirmation. They do not create extra steps or a new transition category. The three illustrations must resolve and load before confirmation. The native validator, runtime view, inventory and Authoring Kit use this limit; the Authoring Skill must align its future instructions and offline checks with 1–3. Existing one- and two-image drafts remain valid. No practice JSON is changed here.

The centrally placed confirmation button remains disabled until its minimum time and all current images are ready. The transition begins with the existing bowl signal; the first disabled-to-enabled change of that same confirmed step has one `chime` interaction cue. A structural cue takes precedence, and a queued chime expires when the step changes. Neither sound changes the clock or confirmation rule.

The mini window is a React portal owned by the opener route. Its return button requests opener focus directly from the click and retains PiP if the opener remains hidden; hard navigation receives a browser `beforeunload` confirmation while PiP is active. If the opener route unmounts, React disposes both the portal and audio session. Preserving a running practice through an arbitrary Next.js client route change would require a separately approved application-level session owner outside the route. Browser focus policy and the new three-image layout still require owner acceptance on desktop, mobile and Document PiP.

## YAS-P1-01c mini presentation and tab visibility

The mini confirmation now appears only when the existing runtime and image-readiness gate allows the step. It is an absolutely positioned, button-sized overlay over the illustration stage; the full player keeps its stable inactive/active button. The mini instruction remains in normal flow without an internal scrollbar. At approximately 360 × 340 CSS pixels, one to three illustrations can shrink to leave room for the authored mini instruction and fixed controls. An arbitrarily small window or unusually long mini copy cannot satisfy readable text, visible images and zero scrolling simultaneously; authoring must keep mini copy concise and the owner must check the actual PiP size.

Tab switching is separate from route unmount. While the PiP host is open, its existence is the audio presentation condition: neither the opener's nor PiP document's transient `visibilityState` should stop the audio session. PiP `pagehide`, explicit interruption and audio error keep their existing shutdown paths. The current media-element monitor uses `timeupdate` and a timer hosted in PiP; a browser that suspends both JavaScript and media callbacks for longer than the sprite's silent safety gap can still leak into the next slot. This is a browser scheduling limit, not a proven guarantee. The local headless Chromium and Edge attempts failed before a usable Document PiP reproduction because the GPU process could not start in this sandbox; an interactive owner reproduction remains required.
