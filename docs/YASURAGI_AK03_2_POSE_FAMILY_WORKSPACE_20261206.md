# AK03/2 — Pózcsaládok privát szerkesztői nézete

## Kiindulás és határ

Az AK03/1 felhasználói PowerShell-naplója 39/39 sikeres tesztet, sikeres TypeScript-ellenőrzést és Next production buildet, valamint a `7e1f352` helyi main commitot igazolja. A többi módosított vagy törölt fájl nem tartozott a commithoz. A friss, e commit utáni forrás ZIP az AK03/2 alapja. Az autentikált AK03/1 futásidejű smoke tesztről nincs még bizonyíték.

A `?view=families` az Ászanatár új, privát munkamódja. Az Ászanaműhely marad az alapértelmezett nézet, a Katalógus QA és a régi nézetek változatlanul elérhetők. A reprezentáns nagy képe, az alatta választható tagok, az aktuális nevek, összefoglalók és az önálló adatlapra vezető link a már létező katalógus és kép-URL feloldó alapján jelenik meg. A képmetaadat és a tényleges megjelenítés nem jelent vizuális vagy szakmai jóváhagyást. A hiányzó tag nem cserélődik másikra.

## Szerkesztési modell

A meglévő AK03/1 GET és pilot szerződés változatlan. Az admin GET családriportot és az ászanatár GET választ egybevetjük revízió, feloldott tartalom és státusz szerint; eltérés esetén nincs használható új snapshot. A kliens explicit projekcióval visszaállítja a szigorú `yasuragi.pose-families.pilot.v1` javaslatot, nem kever bele nyers képreferenciát, kanonikus pózmezőt vagy jóváhagyást.

A böngésző memóriájában szerkeszthető a család neve, határa, reprezentánsa, tagjai és különbségleírásai. Új családhoz két konkrét, még önálló ászanát kell választani; nem találunk ki tagságot. A reprezentáns eltávolítása előtt másik reprezentánst kell választani. Egy két tagú család felbontható, tagjai önállóak maradnak. A funkcionális, irányított kapcsolatok külön szekcióban szerkeszthetők. A teljes javaslat JSON beolvasható és exportálható, a repó-pilot visszaállítható. A fájlbeolvasás szigorú formátum-ellenőrzéssel és méretkorláttal történik. A normál linkes elnavigálás és az oldal elhagyása előtt figyelmeztetünk a nem exportált változtatásokra; ez nem teljes körű navigációs vagy tartós mentési garancia.

Az export előtt újraolvassuk mindkét GET választ. A megváltozott aktuális pózrevízió vagy repó-pilot esetén az export megáll, a helyi javaslat megmarad; frissítés és ismételt ellenőrzés szükséges. A parser visszautasítja az üres kötelező szöveget, duplikált tagságot, hibás reprezentánst és tiltott mezőket. A hiányzó ID exportblokkoló. A helyi 72-es fixture-ben a két munkaülés közti kapcsolat hiányzó végpontjai ezért blokkolhatják az exportot; a két rekord hiánya nem indok a kapcsolat törlésére vagy új rekord létrehozására. Az export dátuma és revíziója a megvizsgált aktuális snapshotot jelöli, nem tanári jóváhagyást. A letöltés indítása nem igazolja a fájl sikeres lemezre mentését.

**Nincs élő családmentés.** A fájlos munkafolyamat szándékosan nem vezet be új tárolót, Blob kulcsot, POST végpontot, adatbázist, automatikus importot, séma- vagy kanonikus ászanamódosítást. Nem tesz automatikusan gyakorolhatóvá semmilyen alternatívát. Az alkalmazásba történő tartós családmentéshez külön ticketben kell meghatározni a családregistry saját revízióját, az aktuális pózrevízió ellenőrzését, az origin/auth határt, a CAS-t, a hibás hivatkozások kezelését és a helyi/privát Blob tárolótesztet. AK03/3 előtt erről külön döntés szükséges; addig az admin nézet szerkesztői pilot.

## Ellenőrzés

- 7/7 AK03/2 fókuszteszt, 14/14 AK03/1 és 25/25 U07a-c regresszió (összesen 46/46) a friss forrásmásolaton. A tiszta TypeScript helper és családmodell izolált strict typecheckje sikeres. A teszt nem böngészős UI teszt.
- Helyi teljes TypeScript, Next build és autentikált böngészős/mobil (420 px vagy kisebb) elfogadás szükséges. Nincs új npm függőség.
- Admin sessionben nyisd meg `/admin/yasuragi/asanas?view=families` útvonalat. A 7 pilotcsalád jelenjen meg; kattints az Alacsony kitörés két változatára, ellenőrizd a nagy képet és a saját adatlaplinket. Ha a jelenlegi katalógus eltér, a tényleges státuszt és hiányzó hivatkozásokat kell látni; a 72/74 eltérés nem automatikus javítás.
- Válassz másik reprezentánst, ellenőrizd, hogy a tagok száma és a többi adatlap változatlan. Hozz létre egy helyi vázlatot két konkrét taggal; üres kötelező mezőknél export legyen tiltva. Próbálj hibás JSON-t beolvasni; a meglévő tervezet maradjon meg. Ha minden hivatkozás feloldható, exportálj JSON-t, majd töltsd vissza és ellenőrizd a módosítást. Ha a két munkaülés hiánya miatt nem exportálható, ezt jelezd, ne töröld a kapcsolatot a teszt kedvéért.
- Frissítés őrizze meg a nem exportált vázlatot; alap-pilot visszaállítása kérjen megerősítést. Az eredeti Ászanaműhely és QA nézet továbbra is működjön. Kijelentkezve az admin oldal loginra irányít és a család GET nem ad adatokat. Mobil 390/420 px: ne legyen vízszintes kilógás, a tagok és űrlapok legyenek használhatók. A teszt során nincs éles mentés; ne használj más admin mentőgombot.

Forrásmásolati patch, nem helyi commit, runtime acceptance vagy deploy.
