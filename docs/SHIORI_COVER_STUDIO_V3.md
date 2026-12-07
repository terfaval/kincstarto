# COVER-08 — Illustration-first Living Cloth v3

Local candidate based on operator-confirmed COVER-07 R2 (135a91c). The illustration is the source asset; cloth, edition credit, title, translator and official Hanko are composed by Shiori. No automatic wash, image recoloring or background removal. Existing v1/v2 assets, contract readers and renderers remain available; no migration or live data writes are part of installation.

## Single-book workshop

Default to v3. Choose family and palette, copy the illustration-only brief, upload a single PNG, then choose scale (integer 45–85%, default 72), vertical alignment and ink. B uses a genuinely transparent illustration with transparent perimeter; D accepts an opaque rectangular picture. Single-frame 8-bit PNG, both dimensions 512–2048, at most 20 MB. The application assembles the authenticated export and manifest automatically. Use the existing explicit preview, import, approval and activation gates. Refine settings and generate a new preview; an existing v3 source can be retrieved through the authenticated workshop without manually uploading it again. The old full-cover PNG is not a v3 illustration. Legacy advanced paths remain available.

V3 front pilot: 4:5 (1024×1280), with proportionate preview and thumbnail. Desktop uses a wider front; mobile retains horizontal book objects with visible page edges and a full-front preview option. This ratio and actual browser appearance require operator acceptance. UI does not offer a free-form layout editor or instant server rendering on every slider movement.

## Technical boundaries

New style `shiori-cover-living-v3`, distinct startup/direct schema, immutable source and versioned derivatives; reuse the current authenticated chunks, private preflight, registry CAS and activation/rollback infrastructure. Integer scale avoids the strict JSON number issue. No new dependencies, storage services, public mutation endpoints, catalogue edits or skill changes. V3 is single-book direct intake; no new v3 ZIP path. Old exports retain their versioned semantics.

## Acceptance

Use a transparent B illustration and a D image, compare color and scale revisions from the same source, verify no activation before explicit gates, and check rollback. Verify real desktop and narrow mobile shelf/front/return behavior. The provided synthetic comparison fixture is for technical testing only, not a publication asset. Source-only focused renderer, transport and UI assertions and schema validation passed; full installed integration, strict application types, lint, production build and actual browser acceptance remain local checks. The current isolated environment lacks the installed ZIP/Blob/Next dependencies. The three historical visual regression failures were independently reproduced against the preceding source. Do not waive new failures. Align Art Studio and Cover Authoring only after visual acceptance.
