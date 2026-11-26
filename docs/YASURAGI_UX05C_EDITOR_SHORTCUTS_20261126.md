# Yasuragi UX05c — gyors egységváltás és szerkesztői ugrópontok

Forrás: `kincstarto-main(20261126-172713).zip`, az UX05b helyi `29bae7f` commitjával; a felhasználó a világos papírfelületet és a kompakt hárompaneles szerkesztőt elfogadta.

## Változások

1. A **középső előnézet** tetején Előző / Következő gomb és egy rövid szerkesztési pozíciójelző jelenik meg. A sorrend: Alapadatok → Indulás → a v2 szerződés szerinti **alapfolytatás** → a tervezet további, **alternatív** egységei. Az alternatív elemek láthatóan külön jelöltek. Ez **szerkesztési sorrend**, nem lejátszási gráf vagy útvonalválasztás.
2. Egységváltáskor a bal oldali panel **megtartja önálló görgetését**, de a kijelölt egységet szükség esetén látható területre hozza. A középső és jobb panel eddigi saját görgetési visszaállítása megmarad.
3. Tartások és mozgássorok esetén a jobb panel tetején kompakt ugrópontok: **Idő, Ászanák, T, M, E, Műveletek**. Az ugrópont a *meglévő* natív részletező blokkot nyitja ki, oda görget és a blokk címére helyezi a billentyűzetfókuszt. Nem duplikál adatmezőt.
4. Az előző UX05b képkontraszt, a kompakt fejlécek, a natív `details` blokkok és a hárompaneles elrendezés változatlan.

## Védelmi határok

- Nincs változás a v1/v2 adatmodellben, validátorban, lejátszóban, admin API-ban, authentikációban, jogosultságban, privát mentésben, review-ban vagy publikálásban.
- A navigáció UI-állapotot vált; nem ír tervezetet és nem módosítja az aktív/alternatív útvonalak szerkezetét. Az alternatív elemek szerkesztési sorrendje nem jelent automatikus lejátszási útvonalat.
- A változások az új segédfüggvényre, a privát v2 szerkesztőre, annak CSS-ére és a célzott tesztre korlátozódnak. Nem kerül be média vagy privát adat.

## Ellenőrzések

- Node 22: UX01–UX05c tesztek (99/99), Y1a–Y1db v2 regresszió (64/64), P08 `--quick`.
- TSX szintaktikai transzpiláció, új navigációs TypeScript segéd szigorú ellenőrzése és célzott Git whitespace check.
- **Windowsos telepítő:** forrás- és ZIP-hash, célútvonalak, backup, teljes UX + v2 + P08 `--full` (TypeScript és Next production build), csak ezek után célzott commit; nincs push/deploy.

## Böngészős ellenőrzés (még szükséges)

- Kincstartó helyi `localhost:3001`: bal oldalon tetszőleges egység → Előző/Következő: megfelelő egység, előnézet és szerkesztő jelenik meg; a bal panel kijelölése követi a váltást.
- Ellenőrizd az Alapadatok / Indulás és az alapútvonal kezdete közti átmenetet. Ha a gyakorlat tartalmaz alternatív ágat, ott a címke „Alternatív egység” legyen, ne hamis lejátszási ígéret.
- Idő / Ászanák / T / M / E / Műveletek ugrópontok nyissák ki a megfelelő szerkesztőrészt. Egy T-szöveg szerkesztése és az egységek közti lépkedés **ne mentsen** automatikusan. A nem mentett módosítások jelzése és az új privát verzió mentése maradjon érvényes.
- Nézetek: asztali 1600×900 és 1366×768, mobil 420×800 és 390×844. Nincs vízszintes kilógás, a vezérlők elérhetők. Sötét/világos témában a képmező kontrasztja maradjon jó.
- A Kincstartó `next dev` szervert a P08 teljes build **előtt** le kell állítani (a 3000-es másik projektet nem kell). A P08 helyi kapu nem igazolja a tényleges Blob backupot vagy éles deployt.
