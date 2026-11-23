# Yasuragi Y1b – isolated v2 session runtime

**Status:** implementation foundation only; offline, not connected to admin, public player, import or release. Based on `kincstarto-main(20261123-115624).zip`, the committed Y1a v2 contract (`09bd032`), and approved Yasuragi UX decisions. The live Authoring Kit was not used; all tests use fabricated pose IDs.

## Ticket scope / files

- `src/features/yasuragi/lib/practice-v2-runtime.ts` – pure, deterministic in-memory reducer and view projection.
- `scripts/test-yasuragi-y1b.mjs` – fixed virtual-clock tests for starts, choices, timing boundaries, cue behavior, interruptions and immutability.
- `docs/YASURAGI_Y1B_RUNTIME_20261123.md` – this contract and acceptance notes.

**No existing files are modified.** Do not migrate or rewrite v1 scripts/releases, change publication approval, attach v2 to admin/public routes, connect real Blob, or publish anything as a result of this ticket.

## Contract

`createV2Session(script)` first calls the strict Y1a `inspectPracticeV2`. It rejects malformed or v1 inputs. A returned session is **memory-only**, structurally valid draft, not a proof of pose approval, available imagery, pedagogical safety, or readiness for public playback.

`reduceV2Session(script, state, event)` is a pure function. Supply the **same immutable validated script snapshot** throughout the session. The caller owns its state and must not persist it. `viewV2Session(script, state)` exposes a UI-friendly projection without resolving images or reading remote stores.

Events:

- `pick_entry(optionId)` then explicit `start`: the untimed prestart choice does **not** run the practice clock. Invalid or blocked choices cannot be selected, and no default is silently substituted for an omitted tap. A direct entry only needs `start`.
- `tick(deltaMs)`: monotonic integer delta **1–1000 ms**, while active, decision or exit and not paused. No wall-clock timestamps, timers, automatic catch-up or persistent state in this module. A long/hidden-tab delta is rejected (rather than replaying a backlog); pause on visibility loss is the integration layer's responsibility.
- `finish`: only an active `self_paced` node; immediately enters its **single** positive-duration exit phase, even if done on the first instant. The ceiling triggers exactly that same exit; `finish` during exit is idempotently ignored.
- `choose_option(optionId)`: only while decision is active; never a blocked option. On deadline the **authored default** is chosen, not a fallback to the first option. Each route has its own node-relative clock. The current decision's consumed time counts toward elapsed practice time.
- `select_pose(atIndex, poseId)`: modifies a local hold/sequence image slot only if permitted by that node's `alternatives` / `substitutions`. Does not change route or image order; no changes during exit.
- `pause(reason)` / `resume(reason)` for `manual`, `pose_info`, `background`; reasons compose rather than overriding one another. `exit_confirm` requires `pause` then `cancelV2Exit` or `confirm_exit`, not a generic resume. Exit confirmation works even prestart. Time never accumulates while any reason remains active.
- Completion and confirmed cancellation are **terminal** and have no resume operation.

A `tick` reaching a boundary consumes only the remaining time of the current phase and **drops overshoot**, rather than jumping over the beginning of the next segment or exit instruction. Integration code should emit regular small deltas and never replay long gaps. `elapsedMs` counts only in-session active, decision and exit time; prestart and pauses do not count.

### One text focus (T/M/D/exit)

`viewV2Session` exposes precisely one current text (`T`, `M`, `D` or `exit`), not separate permanent panels. Ordered sequence poses are simultaneously included in `visiblePoseIds`; `presentation` remains a declarative hint for future UI.

M cues are activated within their authored local start window only. They are never queued or replayed after a late pause/pose change. The model records which cues have been shown and the current cue start time, respecting minimum and maximum visibility; after expiration the stable T text is available as an attention anchor. This is a conservative interim playback rule pending the actual player copy and transition QA.

The runtime intentionally has no progress persistence, localStorage, cookies, storage API, fetch, renderer, pose image URL resolver, user analytics or publication access.

## Runtime prerequisites and limitations

1. The Y1a validator checks topology and draft structure, but its optional image inventory cannot substitute for an actual live, approved pose catalogue. Y1c/Y1d must **fail closed** on missing/invalid images and approvals before user playback or publication.
2. Script objects must be treated as immutable over the active session; editing a practice or switching versions requires a fresh session. Session data is never stored for resumption.
3. The future UI driver must pause on page visibility loss, keep its own monotonic tick source, cap `deltaMs <= 1000`, and never use wall-clock catch-up or stacked callbacks. It must also provide lifecycle cleanup and stable event ordering. This ticket has no browser, UI or real-time test coverage.
4. `pause('exit_confirm')` and `cancelV2Exit` preserve prior manual/pose/background reasons. The UI must not allow the centered Kész control or branch buttons to be pressed while paused.
5. Audio and visual transition effects, actual image grids, asana info overlays, physical transition safety and mobile accessibility are later UI/review work. Successful deterministic tests do **not** imply expert validation or a public-ready practice.
6. This independent runtime is not included in the existing P08 full gate (because that would modify an existing script). Run its test explicitly **in addition** to P08.

## Local verification

```powershell
node --experimental-strip-types --test scripts/test-yasuragi-y1b.mjs
node --experimental-strip-types --test scripts/test-yasuragi-y1a.mjs
node --experimental-strip-types --test scripts/test-yasuragi-player.mjs
& .\node_modules\.bin\tsc.cmd --noEmit
node scripts/yasuragi-p08-release-gate.mjs --full
```

No new dependencies. Run the complete build in the installed Windows repo. Do not run live Blob write/publish tests based on this patch.
