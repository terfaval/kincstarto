# Yasuragi U06 – Egységes adminbejárat, aktuális munkafolyamat

## Felhasználói döntés

A gyakorlásokat elsődlegesen GPT authoring készíti; helyi szerkesztés többnyire szöveg/időzítés. Az ászanák adatlapjait és képeit az adminból kell kezelni, Shiori Könyvtárműhely-szerű következő szerkesztői körrel. A felhasználói navigációban ne legyen v1/v2 és Yogi’s Choice elágazás.

## U06 első, migrációmentes egysége

- `/admin/yasuragi` normál adminbelépés → `/admin/yasuragi/workshop` egységes Műhely. A meglévő `?draft=` és fejlesztői `?fixture=1` v1 deep link marad.
- Műhely főoldal: Gyakorlások, Ászanatár és az **aktuális v2 Authoring Kit** közvetlenül. A tervezetlista csak az **aktuális v2** privát tervezettárból olvas, keres/lapoz, és nem ír.
- Egységes navigáció: Áttekintés, Gyakorlások, Ászanatár, kit export. Az előző v1 projekt-admin továbbra is közvetlen URL-en elérhető, de új munkához nem ajánljuk.
- `/admin/yasuragi/asanas?view=data|images`: egy Ászanatár oldal két nézettel. A meglévő, CAS-védett `YogiKnowledgeAdmin` adatlap-szerkesztő és a feltöltést/beillesztést támogató `YogiIllustrationManager` működik mögötte, változatlan API-kon.
- Korábbi `/admin/yogis-choice` és `/admin/yogis-choice/illustrations` linkek átirányítanak az új Ászanatárra. Publikus `/yogis-choice` és meglévő poses API-k most változatlanok.
- Az aktuális v2 kezelőoldal neve egyszerűen „Gyakorlások”; az import szakasz `#import` horgonnyal megnyitható.

## Tudatos korlát

**Nincs v1 adat, tároló, schema, publikált gyakorlás vagy kapcsolódó endpoint törlés.** A publikus P06 útvonal egyelőre a történeti szerződésre épül; azt csak független, publikus v2 release + adat/backup/migráció után lehet kivezetni. Máskülönben adatvesztés vagy lejátszási regresszió lehet.

**Az Ászanatár még átmeneti kétfüles felület.** A részletes Shiori-szerű egységes pózadatlap/illusztráció szerkesztő, illetve a GPT Asana Startup → Result import még külön U07 ticket. Nem állítunk fel új ázsanaadatbázist; meglévő PoseSchema, CAS revision, visszaolvasás és képcsereszabályok maradnak.

## U07 – javasolt rendezés

Egyetlen kereshető ászanarács/státuszlista, ászanánként egy szerkesztőpanel: azonosító és elnevezések, testhelyzet és módosulatok, használati/ellenjavallati információk, kapcsolatok, illusztráció megtekintés/feltöltés/csere, saját revízióellenőrzés. A GPT-oldali nagy szerkesztéshez **pose Startup Kit → javaslat Result JSON → diff/ütközésellenőrzés → kifejezett megerősített draft import**. Tényleges szakmai jóváhagyás és képakivitel továbbra is külön. Csak a jelenlegi közös PoseSchema adatokat használjuk; új mezőket adatmodell-review nélkül ne vezessünk be.

## U08 – későbbi tényleges kivezetés feltételei

1. Azonosítani, milyen v1 publikált és privát rekordok élnek; valódi Blob backup/restore és hash baseline.
2. Új v2 public kiadási kapu, regresszió minden publikus útvonalra.
3. Explicit archive/read-only hozzáférés régi adatokhoz, dokumentált rollback.
4. Csak azután régi UI/endpoint megszüntetése; nem automatikus v1→v2 átalakítással.

## Elfogadási teszt

- Admin főmenü Yasuragi → egy Műhely; 3 munkaterület, kit letöltés egy képernyőn.
- A Kit hitelesített admin esetben JSON-t tölt le; kijelentkezve 401/redirect.
- Gyakorlások → `#import` szakasz és régi U01–U04 funkciók változatlanul működnek.
- Ászanatár → adatlapnézet és illusztrációfül; a képcsere csak explicit megerősítés után írhat.
- Korábbi Yogi admin deep link átirányít, publikus oldalak nem változnak.
- Mobil ≤420 px: kártyák és tabok olvashatók, érintési célok ≥44 px.
- Nincs automatikus import/save, publikáció, adat- vagy tárolótörlés, push/deploy.
