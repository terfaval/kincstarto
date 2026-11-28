# Yasuragi UI-02f/3 — editorial surface

2026-11-28 · based on `kincstarto-main(20261128-104129).zip`, with UI-02f/2 applied and still uncommitted in the reported checkout. Visual reference: the user's 2026-11-28 target screenshot. Pending user-side acceptance, not a publication.

## Design changes

- The introduction and the real selected practice are one open composition: the local ambient painting fades into the paper behind the text, rather than a nested featured card. The recommendation contains only the existing title, duration, phase label and existing detail link. Private examples remain non-launchable; empty/error states have no recommendation.
- A single shell-local palette chooses the two already-approved ambient WebPs. Legacy terrace SVG rules previously had higher specificity in preview and could override the WebP. The new selector CSS does not consult the host clock or preview attribute; the shell selects the palette. Host night excludes explicit day preview, and OS fallback excludes both explicit preview states.
- Compact header with grouped admin controls; on mobile all four public navigation links fit in a grid, with complete labels. The private-only notice and day/night controls share one row when room permits.
- Three shorter, horizontal shortcut buttons overlap the edge of the opening on desktop. Selected, disabled, focus and counts remain intact. Existing additive search/duration logic is unchanged. Shortcut scrolling now honors reduced-motion preference.
- Three-column desktop practice gallery, two columns on typical phones and one on very narrow screens. Public cards use a shallower cover frame and compact body; private cards retain the original cover ratio and min-height. Actual per-practice covers and featured poses remain owned by the established authoring/approval boundaries. Missing media is still honestly represented; no fake cover or pose data added.
- No new artwork, no route/API/storage/publication/authoring/player changes, no dependency changes. The existing emblem is retained. The cream paper treatment is CSS, not a new paper image.

## Verification

The 27 earlier targeted tests and five UI-02f/3 source-contract tests pass (32/32). Three earlier test files update obsolete geometry/theme-selector assertions to the new architecture; data/access regressions remain intact. TSX transpilation succeeds. A separate static Chromium harness rendered the actual TSX tree with minimal React/Link/icon stubs and the local styles/assets, checking both opposite host/preview theme combinations at 320, 390, 425, 768, 1024 and 1440 px: no page horizontal overflow or clipped navigation labels, expected WebP and heading ink, correct local color scheme. Three additional public/empty/error cases pass. This harness is not a running Next.js app and does not establish React interactivity, full typecheck or production build.

Local installer runs the seven targeted regression files, TypeScript, Next.js build and path-scoped Git whitespace check. It requires the exact source baseline for every changed file plus the two existing approved WebP files; it stages/commits/pushes/deploys nothing. A failed install restores the prior versions (including pre-existing uncommitted F2 work). After the user accepts actual browser QA, commit the union of F2 and F3 paths, not unrelated work.

Manual QA: private `/admin/yasuragi/ui-preview`, compare Nappal and Este, desktop and 390/420/425 px mobile. Verify painting is the WebP (not vector), readable text and buttons, no clipped navigation, quick filters and search combine/toggle, empty results/clear controls work. Compare protected v2 draft cards, and ensure the public route remains release-only.
