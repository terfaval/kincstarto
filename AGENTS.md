# Kincstarto - assistant operating rules

This is the first entry point when working on a fresh Kincstarto ZIP. The currently supplied source ZIP and its code take precedence over older chats and historical tickets.

## Read order

1. `AGENTS.md` (this file).
2. `docs/HANDOFF.md` (verified current checkpoint and next work).
3. `docs/DEVELOPMENT_WORKFLOW.md` (ZIP/patch/verification contract).
4. `DECISIONS.md` for enduring decisions; `SPEC.md` for historical MVP context, **not** assumed current feature inventory.
5. Only the relevant ticket, module and direct dependencies for the requested change.

## Repository facts and product boundaries

- Next.js 16 App Router, React 19, TypeScript; npm scripts in `package.json` are authoritative.
- Main UI is under `src/app/` and `src/components/`; feature modules are under `src/features/`.
- Meditation reader/audio: `src/features/meditations/`, `src/features/audio/`, `data/meditations/`, `data/audio/`.
- Spirit Library: `src/components/spirit/`, `src/lib/spirit*`, `data/spirit/library.json`.
- Yoga/Yogi: `src/components/yoga/`, `src/components/yogi/`, `src/lib/yogi*`, `data/body/`, `data/yogi/`.
- API routes can handle authenticated/admin operations, server-side AI and persistence. Never move privileged operations or credentials into client code.
- Follow `DECISIONS.md`, especially D29 (mobile width <= 420px), D61 (UTF-8/Hungarian accents), D62 (proxy route handling, no middleware), and relevant auth/persistence decisions.
- Do not add dependencies, database services, new persistence or broad architecture changes unless the ticket needs them.
- Respect the project's existing design, time-dependent theme and established UI behavior.

## Source ZIP and privacy

Assistant ZIPs are intentionally dependency-free. They normally exclude `.git`, `node_modules`, `.next`, `.env*`, secrets, local build state, and personal `data/body/activity-logs.json`. Default `Base` snapshots omit heavy published media and selected design masters; `Full` or `Custom` can include media when needed. Read `KINCSTARTO_EXPORT_MANIFEST.json` when present for the exact local HEAD, working-tree hashes and profile omissions. Base/Full export tracked files only. Diagnostic dirty exports and untracked Custom files are not clean patch baselines.

Do not assume media absent from a Base ZIP is absent from the real app. Do not overwrite, delete, or replace unseen media based on this omission.

Do not run `npm install` or `npm ci` simply because dependencies were intentionally left out of the ZIP. Report checks requiring local installed dependencies as user-side verification with precise commands.

Never include actual credentials, private logs, tokens or user data in returned patches. A ZIP script's exclusion rules are a guardrail, not a substitute for reviewing a bundle before sharing.

## Development round

Choose DESIGN (planning/audit), PATCH (bounded implementation), CODEX (iterative or high-risk implementation), or AUTHORING (content Startup/Result contracts). Choose by risk and feedback requirements, not line count. Keep authoring and release transactions separate from code. A segment may contain multiple local commits; push only after segment acceptance and separate owner approval.


When Codex can edit the local checkout and run the relevant checks, it works directly in the checkout, runs the checks itself and reruns them after fixes. After successful verification, it reports the result and gives the user the ticket-scoped Git commit commands; provide push only after segment closure and separate authorization. Use the steps below for ZIP-based rounds, including when Codex receives only a source ZIP.

1. Use the newest fresh Kincstarto ZIP as the implementation source of truth. Check the manifest HEAD and exact preimage hashes for changed paths; for legacy ZIPs without a manifest, use a separately guarded hash-based bootstrap and do not claim a known HEAD.
2. Work in the smallest relevant code boundary; no incidental refactors.
3. Return exactly one downloadable patch ZIP with **only changed/new repository files**, at repository-relative paths. For an explicitly identified, hash-pinned one-time bootstrap only, that ZIP may also contain a temporary installer and a nested changed-files payload; neither installer nor wrapper metadata is copied into the repository.
4. Preserve all untouched repository files and media when the patch is applied.
5. Choose the lightest trustworthy verification: script/document checks for workflow changes; focused behavior tests where meaningful; manual mobile checks for UI; typecheck/build only when justified.
6. Give the user one ready-to-run Windows PowerShell block that locates the downloaded ZIP, verifies and applies it, runs checks and performs a guarded, ticket-scoped commit. Never require a separate installer download or manual extraction. Prefer the trusted repository runner once available. A failed check must stop before staging. The user runs it in the local repository and returns the relevant output with sensitive values redacted. Diagnose failures and send corrected checks as needed.
7. After all checks pass in that same block, verify the expected branch and empty index, stage only exact ticket paths, show the staged diff summary and automatically commit if all required gates pass. Require explicit confirmation only for pending manual acceptance or a separately identified decision gate; running the supplied block authorizes the routine local commit. Push is a separate, explicitly authorized operation. Follow the guards in `docs/DEVELOPMENT_WORKFLOW.md`.
8. Update `docs/HANDOFF.md` only for meaningful workflow/product checkpoints, not cosmetic edits.
9. Close with modified paths, verified checks, limitations, and any remaining follow-up. Report commit or push success only after receiving the corresponding output.

For full operating details see `docs/DEVELOPMENT_WORKFLOW.md` and `docs/command-to-zip.md`.
