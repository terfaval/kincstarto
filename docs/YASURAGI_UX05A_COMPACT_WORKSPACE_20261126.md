# Yasuragi UX05a – kompakt, munkafelület-központú hárompaneles szerkesztő

Forrás: `kincstarto-main(20261126-123423).zip`. A változás kizárólag a privát V2 vizuális szerkesztő elrendezését és helyi navigációját érinti.

## Változások

- **Kisebb fejléc:** a szerkesztőben a teljes Műhely-navigáció helyett rövid Admin / Műhely / V2 útvonaljelző látható. A teljes navigáció az áttekintő és a többi Műhely-oldalon változatlan. A hosszú `practiceId`/`draftId` az „Tervezet adatai” lenyitható részben van.
- **A munkafelületé a magasság:** asztali nézetben (szélesség 1180 px felett, magasság 520 px felett) az útvonal, az előnézet és a szerkesztő három egymástól függetlenül görgethető panelje kitölti a böngészőablak fennmaradó részét. Kisebb képernyőkön a meglévő reszponzív, természetesen görgethető elrendezés marad.
- **Szerkesztés elöl:** név, időzítés, ászanák, T/M/E instrukciók; az ágazás, beszúrás, másolás, fel/le mozgatás és törlés külön, alapértelmezés szerint csukott „Útvonal és egységműveletek” blokkba került.
- **Lenyitható szerkesztői szakaszok:** időzítés és T kezdetben nyitva, ászanák, M, E és szerkezeti műveletek becsukva. A már létező vezérlőket, eseménykezelőket és validációt nem helyettesítjük.
- **Olvashatóbb előnézet:** kiegyensúlyozottabb kép–szöveg arány, kisebb, de kényelmes szövegméret. Az előnézet technikai magyarázata külön lenyitható. Egységváltáskor az előnézet és az inspektor saját görgetése felülről indul; a bal oldali útvonal görgetési helyzete nem változik.
- **Mentés és ellenőrzés mindig elérhető a felső sávban.** Az eredeti privát, immutábilis verziómentés, állapotjelzés, navigációs figyelmeztetés, szerkezeti validátor és v1/v2 elkülönítés változatlan.

## Határok

Nem módosul API, auth, séma, validátor, adat, gyakorlás, publikálás, runtime, felhasználói session vagy Blob tároló. Nincs adatmentés vagy deploy a patch telepítésekor. A forrás-ZIP kihagyja a `node_modules`, `.git`, `.env*` és `.next` fájlokat, ezért helyi TypeScript- és Next build csak a felhasználó teljes munkakönyvtárában ellenőrizhető.

## Ellenőrzés

1. UX01–UX05a Node-teszt és Y1a–Y1db v2 regresszió.
2. `node scripts/yasuragi-p08-release-gate.mjs --full`, amely a teljes TypeScript- és Next.js buildet is futtatja.
3. Böngészős QA: 1650×928 és 1366×768; majd 1024×768 és 390×844 / 420×800. Asztalon a panelkereteknek és a felső mentésnek látszaniuk kell, a jobb panel önállóan görgethető; mobilon minden mező és gomb elérhető. Próba: kiválasztás → T-szöveg szerkesztése → M-blokk nyitása → útvonal műveletek nyitása → szerkezeti ellenőrzés → privát mentés (csak szándékos változtatásnál).
4. Éles Blob, tényleges böngészős QA, mentés/preview és deploy nem következik a Node-tesztek vagy a helyi build sikeréből.

Telepítéskor a `C:\kincstarto` fejlesztői szerverét előbb le kell állítani, mert a `next build` és `next dev` ugyanazt a `.next` könyvtárat használhatja. Más projektet ne állítsunk le; nincs automatikus push/deploy.
