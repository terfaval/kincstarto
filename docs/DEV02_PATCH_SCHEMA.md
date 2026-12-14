# DEV-02 patch ZIP v1

## Layout

Exactly one ZIP is delivered. Its only entries are `KINCSTARTO_PATCH_MANIFEST.json` (UTF-8 JSON) and one `payload/<path>` entry per declared change. Paths use `/`, start at repository root and retain exact spelling and case. No installer, directory entries, extra files, symlinks or executable instructions are allowed. The outer ZIP SHA-256 is supplied in the one PowerShell block, never searched for by the operator.

```text
KINCSTARTO_PATCH_MANIFEST.json
payload/docs/example.md
payload/src/example.ts
```

## Manifest

```json
{
  "schema": "kincstarto.patch.v1",
  "patchId": "DEV-03-P01",
  "segmentId": "DEV-03",
  "ticketId": "DEV-03",
  "repository": "kincstarto",
  "baseCommit": "0123456789abcdef0123456789abcdef01234567",
  "expectedBranch": "main",
  "sourceExportId": "export-id-from-KINCSTARTO_EXPORT_MANIFEST.json",
  "commitMessage": "DEV-03: implement focused change",
  "qaProfile": "Documentation",
  "qaTargets": [],
  "manualQaRequired": false,
  "changes": [
    {
      "path": "docs/example.md",
      "operation": "modify",
      "oldSha256": "64-lowercase-hex-preimage-hash",
      "newSha256": "64-lowercase-hex-payload-hash"
    },
    {
      "path": "src/example.ts",
      "operation": "add",
      "oldSha256": null,
      "newSha256": "64-lowercase-hex-payload-hash"
    }
  ]
}
```

The example uses explanatory hash placeholders and is not directly runnable. `baseCommit` is the full Git HEAD from the source export; `sourceExportId` is the export manifest ID. Each `oldSha256` is the source export's exact workspace hash, not a Git blob ID. The runner requires `modify` to be a tracked, clean file with matching bytes; `add` must not exist, including ignored or untracked files. Every `newSha256` hashes the payload bytes exactly, including CRLF/LF. Paths and IDs are unique under Windows case-insensitive comparison. The commit message is one line, up to 120 characters. `manualQaRequired` is a JSON boolean.

The runner accepts only `add` and `modify`. Deletions, renames, untracked preimages, dirty tracked worktrees and occupied indexes require a CODEX round. The manifest cannot supply shell commands. `qaTargets` is used only by the Targeted profile and contains existing `scripts/qa/*.test.mjs` paths. The runner rejects path traversal, absolute paths, reserved Windows names, sensitive paths, path collisions, ZIP duplicates, symlinks and reparse points.

## QA profiles

| Profile | Commands |
| --- | --- |
| Documentation | `git diff --check`; staged diff check |
| Tooling | Documentation plus isolated exporter and runner PowerShell regressions |
| Targeted | Documentation plus allowlisted `node --test` paths from `qaTargets` |
| Application | Documentation plus `npx.cmd tsc --noEmit` |
| Integration | Documentation plus `npm.cmd run build` |

All profiles also verify HEAD, branch, empty index, exact diff scope, pre/postimage hashes and parallel untracked hashes before ticket-only staging and local commit. The runner reports only checks it ran. For UI changes, set `manualQaRequired: true` and perform desktop/mobile (<=420px) review before `-AcceptManualQa`. No profile pushes, deploys or publishes.

## Minimal tested sample

`scripts/dev/fixtures/DEV02_SAMPLE_PATCH.zip` is a minimal, versioned two-entry package with one `add` operation. Its base is deliberately all zeros and branch `sample-only`, so it passes schema/payload validation but stops at the HEAD gate in a real checkout. `scripts/dev/test-apply-kincstarto-patch.ps1` verifies that static sample, then builds an equivalent package in an isolated Git fixture, applies it through the real runner, checks the local commit and repeat execution. Its `Package` helper shows exact .NET ZIP creation and hash calculation. A producer should use a fresh Base export and supply the resulting outer SHA-256 in the PowerShell block.

## States and recovery

The terminal report begins `KINCSTARTO_PATCH_RESULT v1` and gives patch/ticket IDs, base/final HEAD, changes, QA profile/results, commit, manual QA, recovery, export and `push=not-done`. States are `COMMITTED`, `MANUAL_QA_PENDING`, `PREFLIGHT_REJECTED`, `FAILED_RESTORED`, `RECOVERY_REQUIRED`, `ALREADY_APPLIED` and `RESTORED`. The runner atomically replaces its recovery journal and keeps verified preimage backups under `.git` while a patch is pending. Recovery first verifies journal/ZIP identity, original HEAD and branch, every backup and file state, parallel untracked work and any staged Git blob IDs. Only then may it unstage and restore runner-owned bytes. Missing, damaged or ambiguous state yields `RECOVERY_REQUIRED` without recovery writes. A successful commit cannot be rolled back by cleanup or export failure; a validated journal left after commit is cleaned on repeat execution, which reports `ALREADY_APPLIED`. `-ExportAfter` runs only after commit; its failure appears as `export=failed-after-commit` and does not undo the commit.
