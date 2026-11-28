# Yasuragi UI-02f/1 - isolated daytime/nighttime contrast

## Why

`src/app/globals.css` assigns `color: var(--foreground)` to h1-h5 and `color: var(--muted)` to SVG/icons, overriding inherited color from the Yasuragi surface. In the private UI preview a local **Nappal** choice can coexist with a nighttime host `:root`, leaving white text and pale icons on light backgrounds.

## Scope

- Explicit local heading color on intro, hero, catalogue and empty state.
- Shared practice card title follows `--y-ink`, falls back to `--text` in the standalone private admin.
- SVG/icon colors inherit from the Yasuragi surface, allowing intended local icon colors.
- Media status badge and pose-strip captions follow local theme with admin fallback.
- No changes to data, media assets, publication, authoring, UI layout or API contracts. No new dependencies.

## Acceptance

1. Run `node --test scripts/test-yasuragi-ui02f-contrast.mjs` and existing UI-02a/b/d/e regressions.
2. Local `tsc --noEmit` and `npm run build` must pass.
3. Set host Kincstarto theme to night if available; visit `/admin/yasuragi/ui-preview`, select **Nappal**. All intro/hero/catalogue/card titles must show dark green ink on pale backgrounds, and icons must be readable.
4. Select **Este**. Titles must be cream on dark surfaces. Repeat on 390-420px viewport, tab navigation and `/admin/yasuragi/practices/v2`.
5. No public v2 release or publishing change is part of this patch.

Installation and browser QA are user-side. Preserve unrelated work. No push/deploy.
