# ASANA-REVIEW-002 — Catalogue QA Workspace

Prepared against the fresh 2026-12-06 Kincstarto source ZIP. REVIEW-001 export and user-side build were verified in the prior conversation; the new ZIP contains its TS7022 fix. No live state or Git commit is assumed from the archive.

## Scope

- `/admin/yasuragi/asanas?view=review` reuses the authenticated asana page and existing protected GET snapshot, bounded image reader and URL resolver. Studio remains the default. Both existing image slots are represented where present; missing primary slots remain visible. No invented asset IDs or historical revisions.
- Full source canvas thumbnails (contain, no alpha crop), filters, selected image and an operator-supplied reference, light/dark neutral backgrounds. The optional reference is temporary and not a configured master.
- Selected image is fetched and decoded; the reviewed bytes are identified by SHA-256. Technical dimensions, alpha and edge contact are observations, not automatic QA. Five independent human verdicts, image role (including anatomy reference), remediation action and notes. Missing slots cannot receive visual QA passes. A keep candidate needs all five passes, illustration role, keep action and actual hash; this is never publication approval.
- Decisions remain in memory. Explicit local JSON export/restore (`yasuragi.asana-review.workspace-draft.v1`) checks revision, exact pose/slot/ref, hash, and current snapshot before/after re-reading reviewed images. Stale or changed data fail closed. An unverified notes backup is available to avoid losing work; it is not approved evidence. No automatic server import, localStorage, Blob write, publish, or schema migration. No reference file is embedded in the draft; the operator reattaches it separately.
- A gallery thumbnail may be cached; only the selected freshly read image is the review basis. Existing image load failures cannot be visually reviewed in this release. The user can retry by reselecting a different slot and returning. Full project and browser testing are required.

## Acceptance

1. Existing studio and full ZIP export remain accessible. Admin QA view lists the current catalogue with both slot types and missing primary images.
2. Full image canvas is retained at equal cell size. No automatic rescale. On mobile <=420px no horizontal overflow; selecting a tile brings the detail into view.
3. Mark an existing image with role, five verdicts, action, notes; verify filter and count. Classify a mannequin as anatomy reference without changing live image or approval. Missing image can be marked create_missing but not passed.
4. Export a JSON draft, reload the page, restore it. Review values match; wrong revision, changed image hash, duplicate rows and invalid QA are rejected. No mutation calls.
5. Reference upload and background toggles do not affect original images. Existing source publication state is unchanged.

## Checks

`node --experimental-strip-types --test scripts/test-yasuragi-asana-review-workspace.mjs scripts/test-yasuragi-asana-review-export.mjs scripts/test-yasuragi-u07-asana-studio.mjs` — focused model and static regression tests. Full local `tsc --noEmit`, `npm run build`, and browser/mobile checks still required. No dependency installation in the assistant sandbox.

## Next

Scale editor and a separate Startup-linked external Review Result contract remain next tickets. No final character/style masters or actual visual decisions are introduced by this patch. Workflow docs record the operator's requirement to commit after checks in the same PowerShell block, with exact-path staging and confirmation; no automatic push.
