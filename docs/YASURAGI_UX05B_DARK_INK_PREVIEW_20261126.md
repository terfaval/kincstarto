# Yasuragi UX05b – látható tusrajzok a hárompaneles előnézetben

Forrás: a `kincstarto-main(20261126-123423).zip` és a felhasználó által **2026-11-26-án sikeresen telepített UX05a** pontos célzott ZIP-je. Az UX05a-t a `79cd3e3` helyi commit és teljes Windowsos build igazolta.

## Probléma és módosítás

A sötét témájú szerkesztőről küldött böngészőképen az ászanakarakter majdnem fekete marad a sötét panelen. A helyi szerkesztő CSS-e a rajzokra `mix-blend-mode:multiply` értéket állít; sötét hátteren ez nem megfelelő a fekete tuskontúrokhoz.

- A **meglévő ászanakép** nem módosul: ugyanaz a `src`, `alt`, név és azonosító; nem kerül új média vagy adatfájl a projektbe.
- Az előnézetben a rajz egy finom **meleg papírszínű képmezőt** kap, normál képi keveréssel. A panel többi része időfüggő sötét/világos témájú marad.
- A **többképes mozgássorok** két vagy több kisebb képmezőt kapnak, megtartva a képek sorrendjét és számozását.
- A kereshető katalóguskártyák és új egységkártyák előnézeti képei ugyanazt a világos hátteret és normál képi keverést használják.
- A hiányzó kép jól felismerhető placeholder marad; a három független görgethető panel és a kompakt fejléc nem változik.

## Határok

Kizárólag a privát v2 szerkesztő TSX/CSS állományai, új teszt és ezen dokumentáció. Nincs v1/v2 adatmodell-, API-, jogosultság-, tárolás-, lejátszó- vagy publikálásváltozás. Az üzemelő ászanaillusztrációk a Base ZIP média-kizárásai miatt nem vizsgálhatók automatikusan; a korábban küldött böngészőkép alapján vizuális QA szükséges.

## Ellenőrzés és kézi QA

1. UX01–UX05b teszt; v2 Y1a–Y1db regresszió; P08 teljes helyi gate, benne TypeScript és Next.js build.
2. Böngésző, sötét téma (`localhost:3001`): v2 hárompaneles szerkesztő / első tartás → a sötét vonalas illusztráció jól látható a világos képmezőben. A jobb szerkesztő és bal útvonal továbbra is önállóan görgethető.
3. Ászanaválasztó megnyitása → a katalógusképek látszanak; új kétképes mozgássor létrehozási előnézetében mindkét rajz jól elkülönül és sorrendhelyes. Ugyanezt ellenőrizd nappali témában.
4. Kisebb méretek: 1366×768, 420×800 és 390×844. Nincs vízszintes kilógás és a képek nem torzulnak.

Ne futtasd egyszerre a Kincstartó `next dev` szerverét és a P08 buildet ugyanazzal a `.next` könyvtárral. A telepítő előtt állítsd le a **Kincstartó** `localhost:3001` szerverét, a másik projektet a 3000-es porton hagyd futni. Nincs automatikus push/deploy.
