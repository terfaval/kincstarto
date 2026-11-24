# Yasuragi UX04f – új egység létrehozása közvetlen ászanaválasztással

**Kiinduló forrás:** `kincstarto-main(20261124-065605).zip`
**Hatókör:** csak az adminvédett v2 hárompaneles szerkesztő, privát szerkesztői tervezetek.

## Változás

- Új tartás, mozgássor vagy átvezetés létrehozásánál előbb meg kell adni egy, illetve **két különböző, sorrendbe rendezett** illusztrált ászanát. A beszúrást külön gomb erősíti meg; a módválasztó gomb nem hoz létre automatikus mintapózt.
- A már ismert képek rögtön elérhetők, a teljes aktív katalógus a meglévő adminvédett UX04e-végponton igény szerint tölthető be; név és ID szerinti kereséssel.
- A választott képek az új egység elsődleges `poseId` / `poseIds` mezőibe kerülnek, nem utólagos cserével. Mozgássornál a képek sorrendje az 1. és 2. hely kiválasztásával határozható meg. Azonos póz kétszer nem választható.
- A szerkezeti művelet kizárólag az átadott, aktuálisan illusztráltnak ismert ászanákból dolgozik, majd a **meglévő v2 validátort** hívja meg; sikertelen módosításnál az eredeti tervezet érintetlen.
- A vezetőszöveg továbbra is szerkesztendő szövegminta. Az `active` státusz nem jelent `validated` szakmai jóváhagyást.

## Korlátok és tesztelés

- Nem hoz létre ászanákat, nem változtatja meg a meglévő v2 API-t, nem publikál, nem módosítja a perzisztenciát. Csak új változtathatatlan **privát verzió** menthető a régi kapun.
- Nem írja át az UX04c elágazáskezelőjét vagy az M-instrukciók pózhoz kötöttségét. Alternatív ágak kialakítása továbbra is külön szerkesztői művelet.
- Kódszintű UX és v2 regresszió külön ellenőrizendő. A teljes Next.js build és az adminböngészős képek vizuális QA-ja a valódi telepített repóban szükséges, külön 420px mobilon is.
