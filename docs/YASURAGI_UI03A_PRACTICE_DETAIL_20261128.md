# Yasuragi UI-03a – gyakorlás-adatlap

Dátum: 2026-11-28. Alap: a 98740a1 commit után kapott `kincstarto-main(20261128-172902).zip`.
Státusz: fejlesztési javaslat, helyi build és böngészős elfogadás szükséges.

## Felület

- Közös, szerkesztett adatlap a már elfogadott Yasuragi nappali/esti arculattal. Balra a nagy borító, jobbra a cím, ismertető, idő és indítás; mobilon egymás alatt.
- A privát v2 adatlap az Authoring mezőit mutatja: intenzitás, elsődleges és másodlagos napszakok, fókuszcímkék, eszközkulcsok és a ténylegesen kiválasztott ászanák eredeti sorrendje. Az időtartam a validátor elérhető útvonalakon számított min/typical/max értéke, nem az ágak idejének összege.
- Az ászanaképek az aktív könyvtárból érkező, korlátozott megjelenítési adatok; a meglévő közös médiasáv adatlap-változata nagyobb képeket és teljes neveket mutat. Hiányzó és betölthetetlen képeknél nincs fiktív póz vagy borító. A borító az adatlapon aránytartó, vágás nélküli; a katalóguskártyák alapértelmezett képaránya és képkivágása nem változik.
- A v2 katalógus nem különbözteti meg a kötelező és opcionális eszközöket: az adatlap nem talál ki ilyen besorolást. A hiányzó lista nem bizonyítja, hogy eszköz nem szükséges.

## Hozzáférés és indítás

- Privát útvonal: `/admin/yasuragi/practices/v2/detail/[draftId]`. A mentett gyakorlások kártyáján az **Adatlap** link nyitja meg; a meglévő Megnyitás és Szerkesztés megmarad. Admin-ellenőrzés az immutable draft olvasása előtt, robots noindex/nofollow, dinamikus, nem cache-elt oldal.
- Az adatlap nem publikál, nem ment, nem módosít szerkesztett tartalmat. A borító a meglévő védett cover helperen át érhető el. A privát pózkép-projekció kizárólag a kijelölt azonosítókat tartalmazza.
- Próbalejátszás csak sikeres validáció, ellenőrizhető kötelező képek és ismert eszközkulcsok mellett nyitható meg. A cél a meglévő privát lejátszó, amely ismét ellenőrzi a feltételeket. Az előzetes választást és a Start műveletet a lejátszó kezeli, nem az adatlap. Ha az ászanatár nem olvasható, az adatlap megmarad, de nem ajánl indítást.
- A publikus `/yasuragi/[practiceId]` továbbra is kizárólag a jelenleg érvényes, jóváhagyott v1 release-t olvassa. Ugyanazt a megjelenítőt használja, de privát borító, v2 ismertető, intenzitás, eszközök vagy szerkesztett ászanasor nélkül. A jelenlegi v1 adatokból nem gyártunk hiányzó szerkesztői mezőket. A `/play` útvonal nem változik.

## Ellenőrzés

A patch kizárólag a manifestben felsorolt fájlokat érinti. A Yasuragi katalógus, arculati WebP-k, adatmodellek, Authoring, privát tároló, API-k, publikáció és lejátszómotor nem változnak.

Helyi elfogadás: a v2 mentett gyakorlások listájából nyiss meg egy valódi tervezetet az Adatlap gombbal. Ellenőrizd a borítót, az időtartamot, a kiemelt ászanák sorrendjét, az eszközöket, a próbalejátszás feltételeit és a 390–420 px mobilos nézetet. Nézz meg egy hiányos tervezetet is; ha van érvényes v1 release, ellenőrizd a publikus adatlapot és indítást. A tényleges Blob- és session-határok helyi futtatást igényelnek. Publikus v2 aktiválása külön fejlesztés.
