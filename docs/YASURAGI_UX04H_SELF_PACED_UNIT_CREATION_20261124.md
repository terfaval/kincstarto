# Yasuragi UX04h – új, eleve saját ritmusú egység

**Kiinduló forrás:** `kincstarto-main(20261124-072844).zip`
**Hatókör:** privát Yasuragi v2 hárompaneles szerkesztő. A v1, a lejátszómotor, a tároló és a publikációs felület változatlan.

## Funkció

- A képes egység-létrehozóban a rögzített idő mellett választható a **Saját ritmus · Kész** működés.
- A kiválasztott egy vagy két, különböző ászanakép után a szerkesztő **egyetlen megerősítéssel** hoz létre tartást, szabványos mozgássort vagy átvezető mozgássort.
- A saját ritmusú egységhez a szerző külön írja meg a fő T-alapvezetés teljes/rövid változatát, a tipikus és maximális aktív időt, valamint a kötelező kilépés időtartamát és teljes/rövid szövegét.
- A Kész azonnal lezárhatja az aktív részt, de **nem ugorhatja át** a kilépést; a felső korlát elérésekor is ugyanaz az átvezetés következik. A meglévő v2 runtime kezeli a lejátszást.
- A rögzített mód változatlan, 60 másodperces új egységet hoz létre. Az új ág, átvezetés és időzítés nem jelent szakmai jóváhagyást.

## Biztonsági határok

- Az új, tiszta segédfüggvény a már létező képes beszúrást és a UX04g saját ritmusú átalakítást kapcsolja össze; az eredményt ismét a v2 validátor ellenőrzi. Sikertelen műveletnél a forrás érintetlen.
- Ismeretlen, ismételt vagy képpel nem rendelkező ászana, hibás szöveg vagy időkorlát, valamint érvénytelen teljes gyakorlási útvonal esetén a beszúrás elutasított.
- Nincs új API, tárolás, jogosultság, publikálás, automatikus jóváhagyás vagy v1-migráció. Mentés csak a meglévő privát előnézeti ellenőrzés után, új immutable v2 tervezetverzióként.
- A beszúrás először a meglévő strukturális motorban **rögzített 60 mp-es köztes egységet** validálja; ha egy közel maximális útvonal esetén ez túl hosszú, az új saját ritmusú egység is visszautasításra kerülhet. Ez tudatosan óvatos megoldás; az időkeretkezelés fejlesztése külön kör tárgya lehet.

## Ellenőrzés

- Helyi: UX01–UX04h 82/82, v2 Y1a–Y1d-b 64/64 és P08 gyors gate PASS. A ZIP nem tartalmaz felhasználói privát adatot, ezért ez nem éles Blob-integritás-ellenőrzés.
- A Windowsos telepítő kötelezően újrafuttatja az UX/v2 teszteket és a teljes P08 gate-et, benne a TypeScript és Next.js production builddel, a célzott commit előtt.
- Böngészős admin- és mobilos (≤420px) vizuális QA, éles Blob mentés/visszaállítás és deploy külön ellenőrzést igényel.
