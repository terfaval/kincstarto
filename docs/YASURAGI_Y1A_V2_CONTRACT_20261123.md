# YASURAGI Y1a - v2 draft contract (2026-11-23)

**Scope:** isolated, design-only `yasuragi.practice.v2` TypeScript contract and offline structural validator. Based on fresh `kincstarto-main(20261123-113054).zip`, the Y1 engineering plan, and approved Yasuragi UI/UX decisions. **No v2 import, admin save, public player, published release or production storage operation is enabled.** The live Admin Authoring Kit has not been provided; no catalogue identifiers or approval status are asserted.

## Changed files

- `src/features/yasuragi/lib/practice-v2-types.ts` - new v2-only types/format marker.
- `src/features/yasuragi/lib/practice-v2-validator.ts` - strict standalone `inspectPracticeV2(source, options?)` with graph, timing, cue and dependency checks.
- `scripts/test-yasuragi-y1a.mjs` - offline Node tests using fabricated pose IDs and no persistent data.
- This document - contract and user-side verification.

All four paths are **new**. There are no changes to v1 schemas, import/API routes, player components, storage, credentials, or publication gates. No new packages. Do not connect v2 to a public/admin API before later Y1 tickets pass review.

## Accepted draft structure

The top-level `V2Practice` is: `format: "yasuragi.practice.v2"`, `status: "draft"`, `version`, `practiceId`, `title`, `locale: "hu-HU"`, `catalogue`, `entry`, `endNodeId` and `nodes`.

The `entry` is either `direct` with a `nextNodeId`, or `prestart_choice` with `question`, `defaultOptionId` and `options`. An entry choice has **no timer**; the first practice node begins only after explicit Start in the future Y1b runtime. It is not a v1 timed decision at global second zero.

Node types:

- `hold`: one primary `poseId`, optional local pose `alternatives`, `guidance`, `timing`, and `nextNodeId`.
- `sequence`: ordered, simultaneous `poseIds` (2-8 *distinct* images), `presentation: "standard" | "transition"`, optional slot substitutions, `guidance`, `timing`, and `nextNodeId`. This is **not** a v1 `posePool`.
- `choice`: a timed mid-practice decision (`durationSec`), `question`, `defaultOptionId`, and at least two author-defined options. An optional `blocked_missing_pose` branch can be retained in the draft, but the mandatory default must remain active. All branch targets and even blocked future routes must be structurally sound.

Timings on hold/sequence:

- `fixed`: positive integer `durationSec`.
- `self_paced`: integer `maxActiveSec`, author-estimated `typicalActiveSec` (at most the ceiling), and **mandatory** `exit: {durationSec, text:{full,mini}}` of 5-300 seconds. The `Kész` action can end the active phase immediately. The ceiling is **active time only**; the exit phase is **additional**. Both completion routes must invoke the exit once. The `typicalActiveSec` is an estimate, not a minimum hold lock.

`guidance` includes T `full`/`mini`, zero or more timed M `cues`, and optional E `equipment` tips. M starts/visibility must fit within the **active** phase (before the self-paced exit). No autoplay/highlight semantics are encoded in ordered poses. No instruction backlog or persistent session state is modeled by this data structure; those are Y1b runtime requirements.

`catalogue` holds `summaryShort`, `intensity` (`gentle`/`moderate`/`dynamic`), `primaryTimeOfDay` (`morning`/`daytime`/`evening`/`late_evening`/`anytime`), optional secondary times, focus tags, catalog equipment keys, opaque `coverAssetId`, and optional 6-8 representative `featuredPoseIds`. Actual cover-image URL resolution is deferred to the public release boundary. Equipment catalogue keys are **strings**, not restricted ID slugs; Hungarian labels may contain spaces and accents. Optional live kit keys can later be supplied for diagnostics.

## Structural validation and reports

`inspectPracticeV2(input)` returns `{script, report}`. A non-null script and `report.ok === true` mean **structurally valid draft only**.

- Strict keys; unknown v1/global-clock fields, unrecognized enums and invalid input are errors.
- 600,000-byte JSON bound, 1-120 nodes, unique stable IDs; 1-255 active routes.
- All targets are known, all nodes reachable from some entry, and all routes (including blocked future branches) are acyclic.
- Active defaults exist and cannot be blocked. A missing default never silently changes to another option.
- A self-paced node always has a readable exit phase of positive duration; M cue windows fit their active duration.
- Every path's computed minimum is at least 60 seconds and maximum at most 14,400 seconds. There is **no shared `startGlobalSec` or single `durationSec`**.
- `durationEstimate.minSec` assumes an immediate `Kész` followed by the mandatory exit phase; `typicalSec` follows each default route and authored `typicalActiveSec`; `maxSec` follows the longest active route and full active ceilings. Prestart time spent choosing is *excluded*.
- `requiredPoseIds` lists the main pose illustrations and decision-option images along all reachable **unblocked** routes. `optionalPoseIds` includes local alternatives and featured thumbnails. Blocked branches are preserved without incorrectly treating them as active route dependencies.
- If an optional `poses` inventory is supplied, `previewImagesAvailable` can be `true` or `false`; otherwise it is `null` (unknown). Missing images produce warnings, NOT structural rejection. This is **not** public URL validation, pose approval, expert review, or a publication gate. Publication must separately fail closed for every required dependency.

Manual yoga-teaching review remains necessary for physical transitions, asana anatomy, valid bilateral treatment, branching safety, and meaningful instruction cadence. A graph can be structurally valid without being pedagogically safe.

## Explicitly not implemented in Y1a

- Nothing reads or writes this v2 format in an admin/public route.
- No v2 unified authoring envelope and no migration or rewrite of v1 immutable draft/release files.
- No running session engine, timer, Kész race handling, pause/background or local state persistence.
- No v2 public media resolver, reviewer attestation or release signing.
- No live pose/equipment catalogue claims. The user's newest exported Authoring Kit will be necessary at Y1c/Y1d integration.

## Tests

On Node 22.15+ with source files installed:

```powershell
node --experimental-strip-types --test scripts/test-yasuragi-y1a.mjs
```

Additional user-side checks in the installed `C:\kincstarto` repo:

```powershell
& .\node_modules\.bin\tsc.cmd --noEmit
node scripts/yasuragi-p08-release-gate.mjs --full
```

The full P08 gate also invokes the established v1 tests, TypeScript and Next production build. Do **not** run live Blob write tests or publish based on Y1a validation. The assistant's dependency-free ZIP can run the focused v2 Node tests and an isolated global TypeScript compiler check, but cannot truthfully claim a full installed-project build.

## Next steps

1. User-side verification of new tests, full P08, and Git scope.
2. Separate guarded commit after successful checks; preserve unrelated uncommitted user files.
3. Y1b: event-driven runtime with session-local node clock, prestart choice, dual completion triggers funnelled into the one exit phase, pause/background behavior, and deterministic race tests.
4. Y1c/Y1d: version-dispatched authoring/draft/review/release/public integration with real kit and secure store boundaries.
