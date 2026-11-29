# Yasuragi UI-02f/2 — painterly shared selector surface

Source checkpoint: uploaded `kincstarto-main(20261128-072548).zip`; expected local `main` HEAD is `c315639` as reported by user.

## Design boundaries

- **This is shell artwork, not a practice cover.** Two optimized `.webp` variants of previously generated and user-approved Yasuragi painterly reference paintings are added at `public/yasuragi/brand/atmosphere-day.webp` and `atmosphere-night.webp`. The paintings only decorate the main selector hero (`aria-hidden`). There is no `coverAssetId` assignment, image upload or practice JSON mutation. The Cover Studio remains a separate cover-only workflow; Authoring alone owns `featuredPoseIds`.
- The previous `terrace-day.svg` / `terrace-night.svg` are preserved as existing assets for compatibility. No media file is deleted.
- New editorial composition: reduced header height, quieter preview notice, smaller intro, a cream manuscript-like content panel visually overlapping the painterly hero, compact duration shortcuts, better catalogue rhythm. Real practice cards still use exactly the shared `YasuragiPracticeCard`; private admin data/controls are unchanged.
- Preview `Nappal`/`Este` overrides host time theme. Day/night and mobile are separately styled. Preserve accessibility, keyboard focus, reduced-motion and no player initiation from private fixtures.

## Acceptance

1. Run `node --experimental-strip-types --test` with `scripts/test-yasuragi-ui02f2-brand-scene.mjs` and the UI-02a/b/d/e/f1 regressions.
2. Local TypeScript (`.\\node_modules\\.bin\\tsc.cmd --noEmit`) and `npm.cmd run build` must pass.
3. Browse `/admin/yasuragi/ui-preview`: day and night variants both show approved textured painting **only** on the hero. Header/intro and cards remain readable. Switching Nappal/Este while global host clock is night must not mix palette and image.
4. Desktop 1440px and mobile 390/420px: no horizontal overflow, hero image not covering text, short/medium/long filters and search behave as before, keyboard controls and focus remain visible. Inspect `/admin/yasuragi/practices/v2` to confirm no unintended changes to protected draft cards.
5. Public `/yasuragi` still reads guarded approved v1 summaries only. No public v2 release or private cover URLs.

## Known limitations

- These are decorative identity scenes, not individually authored practice cover images. Catalogue cards deliberately retain abstract placeholders until a real cover is available through the approved asset path.
- Source archive excludes `node_modules` and some user media. Windows machine must verify Next/TS production checks and visual/browser QA. No commit/push/deploy is part of installation.
