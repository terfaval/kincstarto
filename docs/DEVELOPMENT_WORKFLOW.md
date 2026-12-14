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
- `Base` includes current working bytes of tracked and nonignored untracked code, JSON catalogues, documentation, scripts, configs, fixtures and runtime resources. It omits legacy heavy media, binary media under `public/content/`, historical `TICKETS/`, the Illustrator master and selected Shiori design masters/trial.
- `Full` includes those current workspace files in asset/ticket folders **but still excludes secrets and local activity logs**.
- `Custom` includes user-selected files/folders plus common operating documents. All modes use the same safety exclusions. Ignored untracked files remain out; tracked files are retained regardless of ignore rules, subject to safety exclusions.
- ZIP files remain excluded except the exact versioned development fixture `scripts/dev/fixtures/DEV02_SAMPLE_PATCH.zip`, which is included for patch producers.
- Omitted media is not evidence of its absence in the repository. Never remove/replace unseen assets in a returned patch.
- Review the contents of a ZIP for personal information before uploading; the script cannot recognize every sensitive filename or data field.

- Normal exports are workspace snapshots, even with staged or modified files. `-AllowDirty` is retained as a compatibility no-op. `KINCSTARTO_EXPORT_MANIFEST.json` v2 records export ID, local HEAD, branch, separate index/worktree states, untracked count, per-file status and exact ZIP-byte SHA-256, plus profile omissions and deleted/renamed tracked paths. Sensitive excluded paths are withheld from the manifest; their count is reported. The manifest is archive metadata, not a file to overlay into the repo. It does not claim that all bytes match HEAD.
- A legacy archive without manifest is not an authenticated commit baseline; an exact-preimage guarded bootstrap may be used for bounded tooling changes.

ZIP commands and examples: `docs/command-to-zip.md`.

## Work modes and segments

- DESIGN: product, UX, audit and design decisions, no incidental implementation.
- PATCH: bounded change with known inputs, preimages, scope and checks.
- CODEX: iterative, uncertain, cross-system, migration, cleanup or runtime-dependent work; same verification and commit boundaries.
- AUTHORING: current Startup/Result and relevant skill, separate review and import; never use a code patch as a content release.

Open a segment with goal and acceptance checks; accumulate verified local commits. Close only when all required checks/manual acceptance and release prerequisites are accounted for. Explicit owner approval is required for push; the existing KCL release transaction remains separate. Update HANDOFF only at meaningful checkpoints. Routine PATCH rounds use the repository runner and `docs/DEV02_PATCH_SCHEMA.md`. CODEX handles iterative, cross-module or runner-rejected work.

## Patch contract

- Return exactly **one downloadable patch ZIP** with `KINCSTARTO_PATCH_MANIFEST.json` and `payload/<repository-relative-path>` entries for new or modified files only. No installer or arbitrary command is executed from the ZIP. Give one copyable PowerShell block using the trusted runner and pinned outer ZIP SHA-256.
- Do not return the entire repo, dependency directories, installed packages, generated assets or private data.
- Do not include old copies of files just to keep folder structure; an extracted patch must safely overlay the user's existing repo.
- The v1 runner rejects deletions, renames and untracked preimages; use CODEX for those changes.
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

- Supply one copyable Windows PowerShell block that locates the ZIP and calls `scripts/dev/Apply-KincstartoPatch.ps1 -PatchZip <path> -ZipSha256 <64 hex>`. The runner owns verification, exact ticket staging and local commit. The block starts with `$ErrorActionPreference = 'Stop'` and `Set-Location -LiteralPath 'C:\kincstarto'`.
- Include `git diff --check` and `git status --short` scoped to the patch paths. Add the focused checks justified above, including a manual acceptance check when the result depends on a browser, device or media asset.
- Ask for all output relevant to those checks, including errors and manual results. Ask the user to redact sensitive values and keep private inputs, reports and personal logs local.
- On failure, send the smallest correction and the checks to rerun. Use a fresh source ZIP if the local files have diverged from the last snapshot and patch.

## Guarded commit at the end of the verification block

The runner implements these guards from the manifest. For direct CODEX changes, use the same rules manually. A push is a separate authorized operation.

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
