# Shiori — bibliographic metadata

## Edition-specific contract

All fields are optional; existing IDs and reading-state storage are unchanged. `year` denotes the catalogued edition, not the original work. Text fields are nonblank strings, new ones max 500 characters. ISBN stays text (including hyphens and possible leading zeros); do not infer an ISBN from another edition. `original_year` is text to allow historical dates or ranges, where known. `page_count` is a positive integer. No required publisher registry or separate editions table is introduced. Use the actual edition's publisher name; preserve historical imprints. Multiple translators can be recorded in one string.

| Field | Meaning |
| --- | --- |
| publisher | Publisher of the catalogued edition |
| year | Year of that edition (existing) |
| translator | Translator(s) of that edition |
| original_title | Original work's title where identifiable |
| original_year | First publication date/year of the original work where identifiable |
| edition | Edition statement, e.g. revised second edition |
| isbn | ISBN of that edition; omit when absent or unknown |
| page_count | Number of pages of that edition |

## Unified Authoring

The new Startup `bibliography_fields` lists supported keys. Keep `shiori.startup.v1` and `shiori.result.v1`; the new keys are backward-compatible optional additions. Example (replace SHA and ID with actual values):

```json
{"format":"shiori.result.v1","baseSha":"<startup.baseSha>","changes":{"books":[{"id":"<existing_id>","publisher":"Gondolat","year":"1980","page_count":469}]}}
```

Missing keys remain untouched; explicit `null` clears an optional field. Do not send empty strings or guessed values. Preserve `status`, `notes`, route progress and comments. Only move edition details out of descriptive prose once they are accurately represented in fields; retain content/context relevant to the reading experience. The catalogued edition must be verified, not assumed from the first search result. Do not perform a full-catalog replacement or modify the fallback file to populate the live catalog.

## Local verification

Run `node --experimental-strip-types --test scripts/qa/shiori-bibliography.test.mjs scripts/qa/shiori-json-import.test.mjs scripts/qa/shiori-import-mobile-recovery.test.mjs scripts/qa/shiori-detail.test.mjs scripts/qa/shiori-private-state.test.mjs`, then `npx.cmd tsc --noEmit` and `npm.cmd run build` in the installed checkout. The schema-specific test skips only when Zod is absent from an intentionally dependency-free snapshot; it must pass in the installed checkout.

After deployment and a backup, export a fresh Startup; verify absence of private fields and the new field definitions. In the authenticated Könyvtárműhely, select a book and edit its publisher, prepare the modification, preview and check the before/after values. Cancel without committing if testing only. An approved real correction should survive readback and subsequent export; check the public detail at desktop and <=420px, and search by publisher. A stale base must be rejected. Check an older book without metadata for unchanged layout. Do not test by committing invented data to the live catalog.
