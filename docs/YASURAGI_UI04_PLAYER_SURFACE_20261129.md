# Yasuragi UI-04 – egységes gyakorlótér

Kiindulás: `kincstarto-main(20261129-000121).zip`, az operátor által utóbb megerősített `5fda7cf` UI-03a/b commit. A patch az érintett fájlok pontos forráslenyomatát ellenőrzi.

## Tervezési döntések

- A privát v2 lejátszó a már elfogadott katalógus és adatlap meleg papír/zöld nappali és mélykék-zöld esti palettáját kapja. Nincs új háttérfestmény a gyakorlótérben, és nincs általános modulnavigáció.
- Megérkezés: meglévő Yasuragi-hanko, valódi cím és rövid ismertető, a szerkesztett belépési választások saját képei és látható kiválasztási állapot. Az indítás külön művelet marad.
- Tartás és mozgássor: a képek és az egyetlen aktuális útmutatás nyitott kompozícióban maradnak. A saját ritmusú Kész a tényleges privát előnézetben központi kör, külön rácshelyen, nem a képek vagy a szöveg fölött. A rácshely szünet alatt megmarad, de a gomb tiltott, amikor a meglévő runtime nem engedi a befejezést. Mobilon a képcsoport és a szöveg közötti külön sorba kerül. Az alsó sávos alternatíva kizárólag a helyi demó összehasonlító kapcsolójával választható.
- Információ és eszköztipp: betűjelzés helyett hozzáférhető Info és Layers ikonok, helyi palettájú popover és változatlan időzítési szabályok. A kilépési dialógus alatt a footer is inert.
- Természetes befejezés: nyugodt zárómotívum, nincs óra és gyakorlási vezérlő. A visszatérés továbbra is a privát Műhelybe történik; az opcionális Kaori és Tamayura linkek kizárólag completed állapotban jelennek meg, nincs automatikus átirányítás, nincs lejátszás-előrehaladás mentése. Megszakításkor a meglévő kilépési folyamat marad.

## Határ és ellenőrzés

A patch kizárólag `YasuragiV2Player.tsx`, `YasuragiV2Player.module.css`, három meglévő UX teszt, egy új UI-04 teszt és ez a dokumentum módosítása. A korábbi tesztekben a superseded footer-default/demó-only elvárásokat aktualizáltuk; a motor-, billentyűzet-, admin- és publikációs kapu tesztjei megmaradnak. Nincs runtime-, séma-, szerverútvonal-, adatmigráció-, media- vagy v1-player-módosítás. Nincs új dependency.

Asszisztensi ellenőrzés: 122/122 célzott Node regresszió, TSX szintaktikai transzpiláció, CSS parse; izolált Chromium-geometriateszt 13 állapot x 7 viewport x 2 téma = 182 ellenőrzés. A DOM az aktuális TSX-ből származott egyszerű render-shimmel, a runtime-állapotok a meglévő demo fixture-ből; az ászanaképek és az ikonok szemléltető helyettesítők. Ez nem teljes React/Next.js vagy valódi illusztrációs QA. A helyi buildet és az interakciókat a telepítő, illetve az operátor ellenőrzi.

## Helyi elfogadás

1. `http://localhost:3001/admin/yasuragi/practices/v2/demo` – a szükséges képek megléte esetén. Válassz kezdést, majd külön indítsd. Az első egység 20 másodperc, utána a kétképes saját ritmusú rész következik.
2. Kész: központi kör, szünet/pózinformáció közben nem használható, feloldás után egy érintés és a teljes 12 másodperces átvezetés. A demóban próbáld ki az alsó sávos alternatívát is. Tovább a háromképes átvezetéshez, majd az eszköztipphez és a döntési szakaszhoz.
3. Természetes befejezéskor Kaori/Tamayura opcionális, megszakításkor nincs ajánló. Kilépés megerősítés és Maradok, háttérbe tett tab, információs lapok és eszköztipp tesztje.
4. Legalább egy valódi mentett tervezet `Adatlap -> Próba­lejátszás` útvonalán ellenőrizd az alapértelmezett központi Kész helyét (ha van saját ritmusú egység). Nappali/esti hosttéma, desktop, 390/420/425 px mobil, fekvő mobil. Külön ellenőrizd a tényleges átlátszó ászanaillusztrációk olvashatóságát esti háttéren. A valós képanyag nincs a forrás-ZIP-ben, ezért ezt itt nem lehetett igazolni.
5. Külön vizuális elfogadás után célzott commit. Nincs automatikus stage, commit, push vagy deploy.
