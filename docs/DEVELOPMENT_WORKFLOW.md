# Kincstarto - ZIP-based development workflow

## Principle

A fresh source ZIP starts a ZIP-based development round. The assistant prepares the **smallest coherent patch**, the checks appropriate to its risk, and a guarded commit at the end of the same verification PowerShell block. The user runs it in the local repository. Push is separate.

## Local Codex round

Use this path when Codex can edit the local checkout and run the relevant checks. Codex applies the smallest change, runs the checks below for its risk, diagnoses failures and reruns the checks after fixes. If a required check is blocked, report which check is still pending before handing over Git commands.

After successful verification, report the checks run and give plain Git commands for the user to run. Verify the branch, push remote, staged state and ticket diff first. Scope the commit to the exact paths and use the intended commit message. Do not provide or execute a push as part of a normal ticket commit; push only after segment closure and separate owner authorization, with branch/remote and release prerequisites verified. The verification and guarded PowerShell blocks below apply to ZIP-based rounds, including rounds where Codex receives only an archive.

## ZIP round trip

```text
local Kincstarto repo (source of truth)
  -> scripts/create-main-zip.ps1 (Base / Full / Custom)
  -> assistant reads AGENTS.md, docs/HANDOFF.md, this workflow
  -> assistant reads current ticket and only relevant code/dependencies
  -> assistant returns one patch ZIP and one copyable PowerShell block
  -> user downloads the ZIP and runs that single block
  -> block validates and applies the patch, then runs the checks
  -> on failure: stop before staging; assistant returns a corrected patch and checks
  -> on success: verify index, stage ticket paths, show summary, commit locally (manual gate only when required)
  -> user returns verification and Git results; push only as a separate authorized operation
  -> user creates a fresh snapshot for the next substantial round
```

A newer supplied ZIP supersedes older extracted code; do not develop on a stale assistant copy. If the source snapshot and an earlier plan conflict, inspect current source first.

## Source snapshot contract

- The ZIP is **not** a complete installed project. It omits `.git`, `node_modules`, `.next`, `.env*`, credentials, generated builds and local/secret state.
- `data/body/activity-logs.json` is treated as personal local data and never included.
- `Base` includes tracked code, JSON catalogues, documentation, scripts, configs, fixtures and runtime resources; it omits legacy heavy media, binary media under `public/content/`, historical `TICKETS/`, the Illustrator master and selected Shiori design masters/trial. See the manifest for exact profile omissions.
- `Full` includes tracked files in those asset/ticket folders **but still excludes secrets and local activity logs**.
- `Custom` includes user-selected files/folders plus `AGENTS.md`, `docs/HANDOFF.md` and this document. All modes use the same safety exclusions. Base and Full use the Git tracked list; Custom may include explicitly chosen untracked files.
- Omitted media is not evidence of its absence in the repository. Never remove/replace unseen assets in a returned patch.
- Review the contents of a ZIP for personal information before uploading; the script cannot recognize every sensitive filename or data field.

- Default exports require a clean tracked working tree and index. `-AllowDirty` is diagnostic only. All exports carry `KINCSTARTO_EXPORT_MANIFEST.json` with local HEAD, branch, dirty flag, entry SHA-256, tracked flags and profile omissions. The manifest is archive metadata, not a file to overlay into the repo. Use exact working-tree byte hashes; clean Git status alone does not prove byte identity (e.g. line endings).
- A legacy archive without manifest is not an authenticated commit baseline; an exact-preimage guarded bootstrap may be used for bounded tooling changes.

ZIP commands and examples: `docs/command-to-zip.md`.

## Work modes and segments

- DESIGN: product, UX, audit and design decisions, no incidental implementation.
- PATCH: bounded change with known inputs, preimages, scope and checks.
- CODEX: iterative, uncertain, cross-system, migration, cleanup or runtime-dependent work; same verification and commit boundaries.
- AUTHORING: current Startup/Result and relevant skill, separate review and import; never use a code patch as a content release.

Open a segment with goal and acceptance checks; accumulate verified local commits. Close only when all required checks/manual acceptance and release prerequisites are accounted for. Explicit owner approval is required for push; the existing KCL release transaction remains separate. Update HANDOFF only at meaningful checkpoints. A reusable patch runner is planned, not installed by the exporter change. Until that runner is verified use changed-files ZIPs with guarded preflight, exact preimage hashes and ticket-scoped verification/commit blocks.

## Patch contract

- Return exactly **one downloadable patch ZIP**; repository payload contains new or actually modified files only, with repository-relative paths (e.g. `src/features/...`). No separate `.ps1` download or manual extraction. A one-time bootstrap exception may carry a temporary installer and nested payload in the same ZIP; the copyable block must pin the wrapper SHA-256 before extraction or execution, and the installer must not be copied to the repository. Routine patches use the trusted repository runner once available.
- Do not return the entire repo, dependency directories, installed packages, generated assets or private data.
- Do not include old copies of files just to keep folder structure; an extracted patch must safely overlay the user's existing repo.
- If moving/deleting a file is essential, give explicit instructions; a changed-files ZIP alone cannot perform deletions.
- Avoid unauthorized schema/persistence/auth changes, unrelated code cleanups and speculative dependencies.
- Preserve established Next.js `proxy.ts` boundary; do not introduce `middleware.ts` (D62).

## Verification by risk

- **Docs/script-only**: syntax/structural inspection; create and inspect a fresh ZIP locally (no npm necessary).
- **Small UI/visual**: focused dev-server/manual check and a mobile viewport at or below 420px (D29).
- **Deterministic logic/data**: focused tests or data validation where tests exist or are justified.
- **Shared TypeScript/wiring**: `npx.cmd tsc --noEmit` or equivalent local check if dependencies are installed.
- **Routing/config/server/persistence**: escalate to a local `npm.cmd run build` when production wiring warrants it.

The current `package.json` offers `dev`, `build`, `start`, `lint`; it does **not** define a test or typecheck npm script. Do not invent an `npm test` command or require Vitest. If the assistant ZIP omits dependencies, don't run `npm install`/`npm ci` just to do a check; mark it **local user-side verification** instead. A full test suite is not the default.

## Verification block and feedback

- Supply one copyable Windows PowerShell block with the actual commands to locate, verify, apply and test the patch, then commit locally if all gates pass. Start with `$ErrorActionPreference = 'Stop'` and `Set-Location -LiteralPath 'C:\kincstarto'` for the current checkout. Check `$LASTEXITCODE` immediately after each native command and stop with an error naming the failed step.
- Include `git diff --check` and `git status --short` scoped to the patch paths. Add the focused checks justified above, including a manual acceptance check when the result depends on a browser, device or media asset.
- Ask for all output relevant to those checks, including errors and manual results. Ask the user to redact sensitive values and keep private inputs, reports and personal logs local.
- On failure, send the smallest correction and the checks to rerun. Use a fresh source ZIP if the local files have diverged from the last snapshot and patch.

## Guarded commit at the end of the verification block

Include these steps in the same copyable PowerShell block, after all required automated checks pass. Include exact ticket paths, expected branch and commit message. Do not invent a branch; if it is not established, ask the operator to confirm the displayed current branch. A push is a separate authorized operation.

1. Enter the checkout, check the expected branch and require an empty staging area. Stop on a failed command or unexpected state and preserve unrelated changes.
2. Verify every listed file exists. Handle intentional deletions or renames explicitly when the ticket requires them. Stage only the listed paths with `git --literal-pathspecs add -- $files`.
3. Read the staged paths with `git -c core.quotePath=false diff --cached --no-renames --name-only` and require an exact match with the list. Run `git diff --cached --check` and display `git diff --cached --stat`. Check the exit code after each native command.
4. Running the supplied block authorizes the routine local commit. Do not require a second confirmation if all required gates are automated and successful. If a manual acceptance or separate decision gate is required, stop before committing and obtain explicit acceptance; then repeat the branch, HEAD, staged-path and staged-diff checks. In all cases repeat the guards immediately before commit.
5. Commit with the prepared message. Push only in a separate explicitly authorized step, after confirming the expected branch and remote. If push fails, preserve the local commit. Never force push or retry by creating another commit.
6. Show the new commit hash and subject and `git status --short`. Ask the user to return the relevant Git output, with sensitive values redacted, so the assistant can confirm the result.

Run any required production build before staging. Reuse a successful build against the same patch when it still applies.

## Source of truth and documentation upkeep

- `AGENTS.md`: stable assistant rules and read order.
- `docs/HANDOFF.md`: current verified checkpoint and upcoming ticket context, updated when materially changed.
- `docs/DEVELOPMENT_WORKFLOW.md`: stable rules for the process.
- `docs/command-to-zip.md`: packaging commands and safety checklist.
- `DECISIONS.md`: binding enduring decisions such as D29, D61, D62.
- `SPEC.md`: historical v0 MVP, **not** a current inventory or blanket scope prohibition.
- `TICKETS/` and `docs/superpowers/`: project history; apply only when relevant and still accurate.

With the patch, summarize the change, list the changed paths, say what was verified, and give the verification block and any manual checks. The same block includes the guarded commit; after the result, provide a correction if needed. Close the round with the confirmed outcome and any remaining limitation.
