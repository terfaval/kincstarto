# Yasuragi UX04d – szerkesztői tájékozódás és idővonal

**Dátum:** 2026. november 24.
**Forrás:** `kincstarto-main(20261124-003156).zip`
**Határ:** privát v2 hárompaneles szerkesztő. Nem publikus kiadás, és nem új v2 tárolási szerződés.

## A három új szerkesztői segéd

1. **Útvonal-lane-ek a bal oldali idővonalon.** A már szerkesztett induló és gyakorlás közbeni választási opciók külön soron mutatják a kezdőegységet, az alapértelmezett vagy blokkolt státuszt és az alapútvonalhoz való felismert találkozást. A célpontra, illetve a találkozási egységre kattintva a szerkesztő a meglévő egységre vált. Ez csak megjelenítés, nem játszik le gyakorlatot, nem ír át gráfot, és hibás körnél nem fut végtelenül.
2. **Kereshető, képes ászanaválasztó.** Egy tartás képét vagy egy mozgássor kiválasztott képpozícióját cseréli a privát API által a tervezethez már betöltött, képpel rendelkező ászanák között. Nem igényel új API-t, de nem jeleníti meg a teljes ászanakatalógust. Nem írja át automatikusan a pózhoz kötött M-instrukciókat vagy a helyi helyettesítéseket; ezeknél indokolt elutasítást ad. A kép cseréje nem tanítási, anatómiai vagy publikálási jóváhagyás.
3. **M-instrukciók időablaksávja.** A jobb oldali panel a szakasz aktív felső idejéhez viszonyítva mutatja a tervezett indulást, az engedélyezett későbbi kezdést és a minimális láthatóságot. A sorra kattintva a hozzá tartozó számező fókuszba kerül. Az idővonal megjelenítő eszköz: az eredeti másodpercértékeket nem kerekíti át, nem ígér garantált instrukció-megjelenést, és nem cseréli le a v2 futásidejű T/M motort.

## Biztonsági határok

- A módosítás csak a v2 vizuális szerkesztő komponensét, stílusát, egy tiszta segédfüggvény-modult, célzott tesztet és ezt a dokumentumot érinti.
- A v1 gyakorlások, publikus lejátszás, privát API, immutable tároló, publikálási kapu és a v2 futásidejű döntések érintetlenek.
- Minden képcsere csak a böngészőben létező munkamásolatra hat. A korábbi szerkezeti ellenőrzést érvényteleníti, majd új privát verzió kizárólag sikeres API-ellenőrzés után menthető.
- Az M-idővonal és az útvonalnézet a hibás szerkesztői adatot is képes jelezni, de nem tekinthető szerkezeti validátornak. Az Authoring Kit és szakmai jóváhagyás külön munkafolyamat.

## Ellenőrzés és további munka

Célzott UX04d tesztek: új 8 eset; teljes UX01–UX04d tesztcsomag; Y1a–Y1d-b regresszió; P08 teljes helyi kapu TypeScript- és Next.js builddel a telepített Windows-projektben. Kézi QA: sok ágas tervezet, billentyűzetes fókusz, iPhone-álló és -fekvő nézet, 420 px szélesség, hosszú magyar ászananevek, képhiány, mozgássorok 2–8 képpel.

Későbbi külön fejlesztés: az egész jóváhagyott ászanakatalógus keresője és a tényleges M-vonalon közvetlen, egérrel/érintéssel mozgatható időpontállítás – előbb ezek szerződését, illetve érintéses akadálymentességét kell megtervezni.
