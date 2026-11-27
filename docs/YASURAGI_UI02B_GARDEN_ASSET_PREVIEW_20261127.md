# Yasuragi UI-02b — reusable garden artwork and private day/night review
2026-11-27

## Scope

- Introduces two original, *standalone SVG* terrace-garden illustrations for the practice-selector hero, quick choices and small catalogue cards. Purely decorative, not a fictional asana image.
- Refines the featured-area hierarchy and card art while preserving ID-stable visual variants, truthful duration quick filters and published-only data read.
- Adds a **private UI-preview** day/evening switch. This changes only the preview illustration/theme and mock recommendation order; the public catalogue always receives its phase from the server.
- Maintains the approved Kincstarto time theme outside the preview and introduces explicit light-mode overrides so desktop screenshots may be reviewed at night.

## Not done

- No mascot pose art. The base source ZIP excludes `public/yogi/` and `public/backgrounds/`; neither absence nor any illustration filename is inferred as a production asset. The SVGs are original *backgrounds*, not substitutes for the approved animal spirit.
- No intensity, equipment or mood metadata invented from public summaries. Existing search, duration shortcuts and title-only cards remain truthful.
- No public v2 publication, draft visibility, player changes, data migration, storage change, auth change or dependence on local user data.
- Not a screenshot-exact recreation; the hero is intentionally a *background composition* awaiting an approved separate character image asset.

## Browser QA

1. Visit `/admin/yasuragi/ui-preview`, use the **Nappal / Este** toggles at any local clock time. Compare background, foreground contrast and variant order. Try keyboard focus, 390/420/667/844 px widths and dark OS/browser settings.
2. Run a query with quick duration filters active. Verify counts, active state, clear action and no navigable mock practices.
3. Visit `/yasuragi` and confirm only published releases appear. If none are available, the truthful empty state remains correct.
4. Check `public/yasuragi/terrace-day.svg` and `...terrace-night.svg` are loadable by the dev server; they contain no remote assets, scripts or characters.
5. The next asset step requires approved standalone transparent/asana poses from the actual artwork kit and a deliberately authored mapping—not the screenshots' embedded figure pixels.

## Delivery

Changed-files-only patch, with guarded Windows precheck/backup, isolated tests, TypeScript, build and opt-in scoped local commit. Push/deploy excluded.
