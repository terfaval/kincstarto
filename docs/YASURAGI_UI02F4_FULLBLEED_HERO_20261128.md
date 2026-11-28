# YASURAGI UI-02f/4 – full-bleed hero finomítás

Dátum: 2026-11-28
Állapot: alkalmazható patch, publikus adathoz nem nyúl

## Cél

Az UI-02f/3 festői nyitókompozíciója bevált, de a hero-kép még kissé túl "dobozolt" maradt.
A kívánt finomítás:

- desktopon a festett hero-kép fusson ki teljesen a jobb széléig,
- a hero a tetején ne tartson plusz rést,
- mobilon maradjon a jelenlegi, visszafogottabb, lekerekített blokk.

## Módosítás

Érintett működés:

- `src/features/yasuragi/styles/YasuragiCatalogue.module.css`

Lényeg:

- a `.hero` blokk kap egy lokális `--hero-bleed` változót,
- desktopon a hero jobb oldala negatív margóval kifut a shell jobb széléig,
- a `.heroScene` desktopon megszünteti a jobb oldali lekerekítést,
- mobil törésponton a kifutás visszaáll 0-ra, és megmarad a 12px-es lekerekítés.

## QA

Kézi ellenőrzés:

- `http://localhost:3001/admin/yasuragi/ui-preview`
- nappal / este
- desktop 1440px
- mobil 390 / 420 / 425 px

Ellenőrizendő:

1. A festett kép desktopon teljesen kifut jobbra.
2. A hero-blokk tetején nincs extra rés.
3. A preview sáv megléte ellenére a kompozíció természetes marad.
4. Mobilon a kép továbbra is külön blokkban, lekerekítve jelenik meg.
5. A gyorsválasztók, kereső és a kártyarács változatlanul működnek.
