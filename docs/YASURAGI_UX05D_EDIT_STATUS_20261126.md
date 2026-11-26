# Yasuragi UX05d – módosításjelölők és biztonságos visszaállítás

2026-11-26 · Kizárólag privát v2 vizuális szerkesztő.

## Szerkesztői változások

- Az útvonal minden módosított egységén „Módosítva”, a létrehozott egységeken „Új” jelölő jelenik meg; a törölt egységek száma a bal oldali lista alján olvasható. A gyakorlás alapadatai és indulási beállításai külön követhetők.
- A fejléc a módosítással érintett területek számát mutatja. Ez nem a leütések vagy az időzítésértékek száma, hanem az érintett egységek és metaadatcsoportok száma.
- A „Módosítások elvetése” kizárólag kifejezett megerősítés után állítja vissza a legutóbbi mentett JSON-állapotot, a helyi szerkesztőben. A már mentett privát verzió változatlan, szerveroldali írás vagy publikálás nincs. Eltávolított, éppen kijelölt új egység helyett az alapadatok lesznek aktívak.
- Sikeres helyi szerkesztés után nem maradhat korábbi, már nem releváns hibaüzenet.
- A jobb oldali gyorsnavigáció teljesen fedő, témához illő hátteret kap, így az alatta görgetett mezők nem látszanak át.

## Korlátok

- Az egységjelölők nem szerkesztési előzmények; nincs részleges visszavonás, és nem minősülnek szakmai jóváhagyásnak.
- A meglévő szerkezeti validáció és az exact-JSON-ellenőrzést igénylő, változtathatatlan privát verziómentés marad az egyetlen mentési kapu.
- Nem módosulnak a v2 gyakorlásadatok, runtime, admin API-k, Blob-tárolók, v1 vagy publikus útvonalak.

## Ellenőrzés

`node --experimental-strip-types --test scripts/test-yasuragi-ux05d.mjs`

Teljes UX/v2 regresszió és Windowsos `node scripts/yasuragi-p08-release-gate.mjs --full` szükséges. Kézi böngészős ellenőrzés: szerkesztett sorok és új egység jelölése, módosítás elvetésének Megszakítás/OK ága, sötét és világos téma, 420px és desktop, gyorsnavigáció görgetés közben.
