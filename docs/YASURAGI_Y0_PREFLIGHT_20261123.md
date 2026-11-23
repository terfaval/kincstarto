# Yasuragi Y0 - read-only preflight and baseline patch

**For the Kincstarto ZIP snapshot** `kincstarto-main(20261123-053008).zip`.
**Scope:** test baseline and Blob configuration isolation only. No schema migration, live database changes, draft writes, image deletion, deployment or publication.

## Changes in this patch

1. The P05d/P06 homepage tests follow the real component boundary: `src/app/page.tsx` delegates to `src/app/KincstartoMenu.tsx`. The public `yasuragi` room must link to `/yasuragi`, not be disabled or point to admin. The admin-specific route mapping remains independent.
2. Both private stores (`practice-draft-store.ts` and `practice-approval-store.ts`) explicitly reject a token that collides with the publication store or a named shared Shiori, Kaori or public Blob store.
3. The publication store now checks the **active** `YASURAGI_PRIVATE_BLOB_READ_WRITE_TOKEN`, with the old `YASURAGI_PRIVATE_BLOB_TOKEN` retained only as a deployment-configuration collision check.
4. The shared guard also compares Vercel Blob **store IDs** when tokens have the standard `vercel_blob_rw_<storeId>_<secret>` format. Two different credentials for the same store are not isolated. The code never prints the credential or extracted identifier.
5. A read-only Y0 regression suite is included in the P08 quick gate. It uses deliberately fabricated credentials and a Blob adapter that forbids writes/network access.

## Verification on the local checkout

From `C:\kincstarto` with dependencies already installed:

```powershell
node --experimental-strip-types --test scripts/test-yasuragi-y0.mjs
node scripts/yasuragi-p08-release-gate.mjs --quick
node scripts/yasuragi-p08-release-gate.mjs --full
```

For each native command, verify `$LASTEXITCODE -eq 0`. The full phase additionally runs TypeScript and a Next.js build; it may create local `.next` build output, **not** deploy a release. If dependencies are missing, do not install packages solely for an assistant's source ZIP; perform the full phase in the normal installed checkout.

The `yasuragi-p08-local-audit.mjs` command is a **local** private-record integrity check. `NO_LOCAL_DATA` in a source snapshot does not prove a live store is empty and does not demonstrate recoverability.

## Production environment checklist (before future Y1 / release work)

Verify configuration through the authenticated deployment dashboard **without copying, pasting, printing or sharing any token value**.

- Publication: `YASURAGI_PUBLICATION_BLOB_TOKEN` must identify a dedicated private store.
- Drafts **and** editorial review receipts share `YASURAGI_PRIVATE_BLOB_READ_WRITE_TOKEN` intentionally, but that store must differ from publication, Shiori, Kaori and the public `BLOB_READ_WRITE_TOKEN` store.
- Check whether the older `YASURAGI_PRIVATE_BLOB_TOKEN` still exists. It is not the token read by the current draft and approval code; remove or reconcile it **only as a separately planned deployment configuration change**.
- Current Shiori may use `SHIORI_PRIVATE_BLOB_READ_WRITE_TOKEN` or the legacy `SHIORI_PRIVATE_BLOB_TOKEN`. Kaori uses `KAORI_PRIVATE_BLOB_READ_WRITE_TOKEN`. Check actual connected store identities, not just different secret strings.
- If token formats are not standard Vercel `vercel_blob_rw_*` tokens, the source guard can detect **literal equality** but cannot prove that the two credentials identify different stores. This must be verified independently before publication or migration.
- Check the production and preview environments separately. Do not silently copy production Blob settings into preview/staging.
- Before any future mutation or migration, verify an independently captured, restore-tested backup and document an explicit rollback plan. Y0 itself does **not** create or validate a production backup.

## Safe completion condition

Y0 can be regarded as locally verified when the Y0 targeted tests and P08 `--quick` pass in the user's checkout and the P08 `--full` phase passes or its remaining blockers are documented. **Y0 is not a release gate for the future Yasuragi v2 schema/player.** No deployment, commit or push is implied by applying this ZIP.
