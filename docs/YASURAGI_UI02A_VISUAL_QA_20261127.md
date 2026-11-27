# Yasuragi UI-02a — selector polish and browser-QA follow-up
Date: 2026-11-27

## Why this patch exists
The first UI-00/UI-01 package installed and committed as `f569763`. Screenshots were submitted for visual QA. The interface already has a stable, safe public data boundary and common public/admin shell, but not the final illustrated Yasuragi identity. This is a deliberately bounded **UI-02a** quality step, not the complete UI-02 illustrated selector.

## Target changes
- Tightens the title/hero hierarchy to reclaim vertical space on desktop and mobile.
- Truthful duration shortcuts now show real counts, disabled unavailable choices, and `aria-pressed` for the active selection. A second click deselects. Shortcut filters **combine** with text search instead of wiping user input.
- Decorative card colour is stable by practice ID, not shifting as the filtered list index changes. This does **not** infer metadata or create pose artwork.
- A polite result count announces changes to assistive technology.
- Adds evening theme colour treatment to garden scene and legible green primary buttons.
- Keeps the currently guarded public release data and private admin-only inert preview untouched.

## What this does not do
- No new character art, no screenshots used as UI assets, no speculative mood/intensity/equipment filters, no personal profiling, no new public v2 release.
- No changes to v1/v2 runtime, practice editor, storage, asana authoring, approvals, or release gating.
- This is not a screenshot-perfect implementation of concept art. Final approved character assets and landscape artwork must be delivered separately; current source excludes `/public/yogi` and `/public/backgrounds`.

## Browser QA before accepting
1. Open admin `/admin/yasuragi/ui-preview` and public `/yasuragi` and compare at desktop and 390/420/667/844 px mobile/tablet sizes.
2. Test quick choice + search together, toggle shortcut on/off, and test blank search result.
3. Check keyboard focus, night theme, hero CTA, and stable card colour after filtering.
4. Check admin-only preview cannot start demo practice; public selector lists only valid published releases.
5. No publish, push, deploy or data migration.
