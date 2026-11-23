# Yasuragi UX03a — V2 privát lejátszó ergonómia

Dátum: 2026-11-23. Forrás: `kincstarto-main(20261123-204310).zip` és Yasuragi Egységes UI/UX-specifikáció v1.0.

## Mi változott?

- **Kész elrendezés összehasonlítása:** a **csak development környezetben és adminnak elérhető** `/admin/yasuragi/practices/v2/demo` alsó sávjában két választható variáció szerepel: **Alsó sáv** (az UX01 viselkedése) és **Középen** (kör). A kör nem fedi az illusztrációkat vagy a vezetőszöveget: széles nézetben önálló középső sávban, álló telefonon a kép és szöveg között kap helyet. Ugyanazt az egyetlen `finish` eseményt küldi a meglévő v2 motornak. **Nem végleges design-döntés.**
- **Valódi v2 privát tervezet-előnézet** továbbra is kizárólag az UX01 szerinti alsó Kész-gombot használja; **nem jelenik meg benne UI-próba kapcsoló**. A publikus v1-lejátszó és katalógus érintetlen.
- **Kilépés:** kezdeti fókusz a „Maradok” gombon, Tab/Shift+Tab körbefuttatás, Escape = Maradok, fókuszvisszaállítás a Kilépés gombra. A fejléc és a gyakorlótér `inert` állapotba kerül; a fókuszcsapda az alsó vezérlők elérését is kizárja. Az eredeti v2 `exit_confirm` szünet és előző szünetokok visszaállítása változatlan.
- **Pózinfó:** a `Tudnivalók` / `Igazítás` tabszerephez azonosítók, tabpanel-kapcsolat, nyílbillentyű/Home/End kezelés, első tab fókusza és bezárás utáni fókuszvisszaállítás tartozik. Escape bezárja a pózinfót vagy eszköztippet.
- **Telefon fekvő:** szélesség- és magasságfüggő elrendezés 650–930 px szélesség és max. 520 px magasság esetén, kép balra, szöveg jobbra; alacsony magasságban tömörebb kép- és vezérlőméretek. Kisebb szélességben megmarad a görgethető egymás alatti elrendezés. `safe-area-inset-top/bottom`, 44px célfelületek és reduced motion megőrzése.

## Határok

Nem változott: a v2 szerződés, v2 reducer, képkatalógus, T/M/E/D tartalom, draftok, review, release, API/auth, privát tárolók, publikálási tiltás, munkamenet-perzisztencia. Nincs új függőség, deploy vagy publikált v2 útvonal.

## Helyi teszt

`node --experimental-strip-types --test scripts/test-yasuragi-ux03.mjs scripts/test-yasuragi-ux02.mjs scripts/test-yasuragi-ux01.mjs`

`node scripts/yasuragi-p08-release-gate.mjs --full`

A TS/Next production buildhez telepített npm függőségek szükségesek a felhasználói repóban. A Node-alapú forrásteszt **nem** helyettesíti a böngészős fókusz- és reszponzív vizsgálatot.

## Kötelező manuális UI-próba a fejlesztői környezetben

1. Admin bejelentkezve `npm run dev` → `/admin/yasuragi/practices/v2/demo`. Nem admin: belépési kérés. Production: 404.
2. Lépj a saját ritmusú egységig, válts az **Alsó sáv** / **Középen** variációk között. Álló telefon: 390×844 és 420×800; fekvő telefon: 667×375, 740×360 és 844×390; tablet: 768×1024; desktop: 1366×768. A képek és a fontos szövegek egyik nézetben se kerüljenek gomb alá.
3. Pózinfó: fókusz a Tudnivalók lapon; jobbra/balra nyíl, Home/End, Tab, Escape; bezárva vissza a megnyitó ikonjára. Pózinfó alatt az óra áll.
4. Eszköztipp: az óra ne álljon meg; Escape vissza a megnyitó ikonhoz; új egységre váltva bezárul.
5. Kilépés: Tab/Shift+Tab csapda, Escape/Maradok az előző pause állapotot állítsa vissza, majd a Kilépés gomb kapjon fókuszt; jóváhagyott Kilépés után nincs folytatás.
6. Nagyított szöveg: 200% böngészőzoomnál se legyen levágott tartalom; csökkentett mozgásnál ne legyen villódzás.
7. A valós privát v2 tervezet-előnézet **nem** kaphat kapcsolót. Az összes ismert UX01 lejátszóviselkedés maradjon működőképes.

## Nyitott döntés

A specifikáció központi körét és a korábbi UX01 alsó vezérlőjét **ne tekintsük egyszerre véglegesnek**. A próba összehasonlításából kell dönteni, hogy a központi kör használható-e önálló érintési célként minden tájolásban. A jelen UX03a csak szemrevételezhető A/B változatot készít elő. A végleges UI csak a felhasználói próba után kerülhet a privát lejátszóba.
