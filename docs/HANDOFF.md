# Kincstarto - development handoff
## HYB-ECO01–07 – Blob economy checkpoint (2026-12-17)

ECO01–06 and UI01 are locally committed and owner QA for UI01 accepted. ECO07 adds the isolated eight-suite regression gate and measurement plan in `docs/KCL_HYBRID_WORKSHOP.md`; its local acceptance is pending at patch preparation. No new runtime changes. Before any separately authorized push, run TypeScript and production build. Actual billing savings, deployed flags, live CAS pilot, online writes, staging cleanup and full hybrid authoring remain unverified or open. Continue with the HYB product gates documented below; no automatic pilot or publication.


## HYB-INT01/02/03 – kiadott snapshot, Blob adapter és olvasó leltár (2026-12-17)

A részletes, aktuális checkpoint a `docs/KCL_HYBRID_WORKSHOP.md` végén van. A valódi kiadott Yasuragi katalógusból read-only, bájthashsel és natív függőséggel igazolt snapshot készül; a teljes Private Blob workspace injektálható, mockolt szerződés alapján működik, de production írás alapból zárt és éles CAS pilot még nem futott. A központi `/admin/kcl-hybrid` Műhely csak védett olvasási leltár, külön állapottal a nem konfigurált, nem elfogadott és nem elérhető online adapterhez. Izolált média staging és csak dry-runban próbált CAS pilot script készült. HYB és releváns KCL-01/02/Yasuragi/Shiori/Kaori célzott tesztek, TypeScript és production build sikeresek; egy régi, érintetlen Yasuragi UI-mintateszt hibázik. Az izolált Result → HYB revízió → overlay → privát snapshot → memory sync út elkészült; a dev-only helyi Műhely-átvétel és a védett HYB player route bekötött. Hitelesített UI QA, nem kiadott függőségek, online commit és élő CAS elfogadás nyitott. Nincs commit, push, deploy, éles Blob-művelet vagy migráció.

## HYB-01B/02B/03/04 – tárolásfüggetlen hibrid mag (2026-12-17)

A részletes, aktuális állapot kizárólag a `docs/KCL_HYBRID_WORKSHOP.md` folytatott munkanaplóban van. A még éles használatba nem került revíziós v1 szerződés strukturált és pontos kiadott/szerzői függőséget, kanonikus beágyazott mezőket és natív magyar azonosítókat kezel. A külső helyi workspace adapter payloadot, assetet, revíziót, CAS headet, leltárt és immutable nyugtaalapot tud; fake adapter, natív Yasuragi closure-fixture és kétirányú, izolált sync preview/commit/reconciliation készült. A Blob CAS mock határ alapból zárt. Nincs production API/UI bekötés, valódi Blob művelet vagy éles adatváltozás. A HYB-05 read-only UI következő feltétele a hiteles, védett helyi/online leltár és kiadott snapshot adapter; fake leltár nem állítható be valós online állapotnak. Nincs commit, push vagy deploy.

## HYB-00/01/02 – közös revíziómag és izolált helyi adapter (2026-12-17)

A `main` `01deffddd78df2ca7eba6139276ebb8fcf754d6f` tiszta induló állapotából a `docs/KCL_HYBRID_WORKSHOP.md` szerinti első HYB részcheckpoint készült. Szigorú `kcl.hybrid-revision.v1` metaadatszerződés, determinisztikus gráf-összehasonlítás, valamint a meglévő külső `fileWorkspace` create/CAS/readback műveleteire épülő helyi adapter tesztelt. A production route-okhoz nincs bekötve; online Blob írás, szinkron, overlay, UI és éles adatváltozás nem történt. HYB és releváns KCL-02/workspace tesztek 24 PASS, 1 környezeti SKIP; TypeScript és production build 44/44 PASS. Következő: read-only inventory és natív payload/függőség-fixture, majd csak bizonyított online CAS/readback után szinkron írás. Nincs commit, push vagy deploy.

## YAS-UX02-T01 – közös Yasuragi keret, helyi technikai checkpoint (2026-12-16)

A public katalógus és adatlap, a privát UI-próba és adatlap, valamint a v1/v2 Műhely, az ászana- és eszköztár, illetve a v2 szerkesztő ugyanazt a brandes RoomNavigation fejlécet és YasuragiSurface palettát használja. Az admin munkaterületek tartalmi navigációja megmaradt; a Guide csak a korábban támogatott public katalógusban jelenik meg. A T01a során a G05, UI-02f/2–3 és UX02 regressziók az aktuális közös fejlécet és Műhely-route-ot ellenőrzik; a bizonyítottan használaton kívüli topbar/mainnav/navlink CSS törölve. A TypeScript, a production build, a célzott Shiori/Tamayura és lejátszóregresszió, valamint az aktualizált tesztek sikeresek. A Chrome GPU-hiba in-process kapcsolókkal megkerülhető: a public katalógus és adatlap 1440/420 px nappali/esti böngészős próbáján nem volt vízszintes overflow vagy fejlécátfedés, a Guide megnyílt. A védett admin route-ok bejelentkezésre irányítottak; azok böngészős vizuális/funkcionális ellenőrzése és a tulajdonosi elfogadás még nyitott. Nincs staging, commit, push vagy deploy.

## YAS-P0-02 - accepted closure (2026-12-16)

Owner acceptance completed: 9/9 checks passed, including grouped practice cards, latest draft selection, all three historical versions, direct trial launch, automatic dependency inventory, selection state, secondary simulation and mobile usability.

Implementation report: 84/84 automated tests passed, TypeScript and production build passed, 43/43 static pages generated. Immutable draft storage and acceptance/release contracts remain unchanged. The P1 player and Tamayura remain unchanged.

Remaining limits: local automatic pagination is capped at 40 pages; incomplete histories are explicitly marked. Live cloud pilot and exceptional acceptance-switch scenarios were not fully owner-tested. Published status is not inferred from private drafts.

This entry supersedes the pending owner acceptance in the implementation checkpoint below. Next milestone: P0-03, finalize and publish the first Yasuragi practice through the existing KCL lifecycle.


## YAS-P0-02 – gyakorlásközpontú Műhely, helyi implementáció (2026-12-16)

A v2 Műhely a betöltött immutable tervezeteket pontos `practiceId` alapján egy kártyára vonja össze; a reprezentáns `createdAt` és determinisztikus `draftId` holtverseny szerint készül. A helyi KCL lista legfeljebb 40 oldalt automatikusan beolvas; cloud/legacy Blob-lista továbbra is kézi lapozású. Nyitott kurzornál a kártya és a történet kifejezetten részleges. A korábbi verziók megnyithatók, letölthetők, átdolgozhatók, szerkeszthetők és kipróbálhatók a meglévő jogosultságokkal. A helyi Kipróbálás CAS-kijelölést csak szükség esetén végez, előtte ellenőrzi a korábbi tartalmi elfogadást, utána visszaolvassa a kijelölést és a natív leltárt, majd pontos `snapshotSha`-val nyitja meg a privát lejátszót. A virtuális szimuláció másodlagos, lenyitható technikai ellenőrzés. A publikált v2-verziót a Műhely nem állítja, mert a jelenlegi privát lista nem ad hiteles draft-hashhez kötött kiadási bizonyítékot. A teljes megvalósítási és tesztbeszámoló a ticket visszaadásában következik; desktop/420 px és tulajdonosi kipróbálás nyitott. Nincs staging, commit, push vagy deploy.

## YAS-P1-01d – lejátszó és hangrendszer, elfogadott záróállapot (2026-12-16)

A P1/P1a/P1b/P1c/P1d csomag tulajdonosi gyakorláspróbája sikeres. A miniablak feltételes overlay Tovább gombja a meglévő finishButton vizuális megjelenését használja. A dokumentum háttérbe kerülése önmagában nem vált ki audiohibaállapotot; a tényleges médiahibák és a szándékos sessionlezárás kezelése megmaradt. A P1d célzott regressziói 73/73 sikeresek, a TypeScript és a production build sikeres, 43/43 statikus oldal elkészült. A tulajdonos a kipróbált működést elfogadta. A teljes böngésző- és mobilkompatibilitás nem igazolt. A korábbi P1 checkpointok nyitott tulajdonosi próbáját ez a bejegyzés felülírja. Az alkalmazásszintű route-független session és a saját tempójú, késleltetett Tovább interakció általánosítása külön fejlesztés. Következő feladat: P0-02 Műhely-verziókezelés, majd az első gyakorlás elfogadása és publikálása.


## YAS-P1-01c – mini overlay és tabváltási audio, helyi folytatás (2026-12-16)

A még nem commitolt P1/P1a/P1b munkán a miniablak vezetett átvezetésében a Tovább gomb csak tényleges megerősítési jogosultságnál, a képtér fölötti overlayként jelenik meg; a teljes nézet gombja változatlan. A mini instrukciós terület nem kap belső görgetést, a képsor zsugorodhat a szöveg javára. Aktív PiP mellett az eredeti és a PiP dokumentum átmeneti `hidden` állapota önmagában nem állítja le az audio sessiont; a PiP `pagehide` és a szándékos megszakítás továbbra is lezárja. A helyi headless Chrome/Edge GPU-indítási hiba miatt tényleges Document PiP tabváltási reprodukció nem sikerült, így a javítás böngészős elfogadása nyitott. Részletek: `docs/YASURAGI_AK07_4_GUIDED_EXIT_20261207.md`. Nincs staging, commit, push vagy deploy.

## YAS-P1-01b – háromképes átvezetés és mini-életciklus, helyi folytatás (2026-12-16)

A még nem commitolt P1/P1a munkán a vezetett átvezetés egy lépéséhez már 1–3 rendezett pózkép adható. A minimális idő és képkészenlét után az instrukció melletti központi Tovább gomb egyszer válik aktívvá, egyszeri `chime` jelzéssel; a strukturális hang elsőbbsége és a várakozó hang aktualitása megmarad. A PiP visszatérés közvetlenül fókuszálja az eredeti lapot, sikertelen fókusznál a miniablakot megtartja; aktív mini melletti teljes oldalelhagyást böngészős megerősítés védi. A route-unmounton átívelő session-megőrzés a jelenlegi komponens tulajdonjogi határán túl van. A szerzői 1–3 szabály és ez a korlát a `docs/YASURAGI_AK07_4_GUIDED_EXIT_20261207.md` fájlban szerepel. Újabb tulajdonosi mobil/PiP elfogadás szükséges; a 0.3 szerzői gyakorlás külön munkában készül. Nincs staging, commit, push vagy deploy.

## YAS-P1-01/01a – Yasuragi hangdramaturgia és átvezetési korrekció, helyi implementáció (2026-12-15)

A Yasuragi v2 külön, ellenőrzött SHA-256 értékű audiosprite-ot és egy audioelementes, változó időhatáros vezérlőt kapott. A tulajdonosi 0.2-draft próba után az egységes ÁTVEZETÉS szemantika a sequence, vezetett kilépés és tartásváltás nézetére és automatikus hangjára is érvényes. A várakozó hang indításakor megszűnt a csendes seek és a célhang seek versenye; a látható minilejátszó nem számít háttérbe került sessionnek. A Tamayura és a régi meditációs sprite kódja és assetje változatlan. Az offline FFmpeg-generátor és a két új WAV CC0-provenienciája a `docs/YASURAGI_AUDIO_ASSETS.md` állományban szerepel. A generátort FFmpeg hiányában, az újabb privát gyakorlás hallásalapú és mobilos próbáját pedig tulajdonosi környezet nélkül még nem ellenőriztük; a ticket csak ezek és a tulajdonosi elfogadás után zárható. Nincs staging, commit, push vagy deploy.

## KCL02-T03 – célzott archiválás, felhőleltár és feltételes ürítés, helyi checkpoint (2026-12-15)

A `6defbf157408776e6d2b75894b5872e1ae8a1c52` main checkoutban a T03 CODEX szegmens a meglévő Kiadáskezelő és v2 API útvonalakra épül. A T02 receipt és natív helyi readback alapján külön külső, immutable célzott archívum és letölthető, unsigned törlési bizonylat készül. Az online leltár csak az új KCL-02 prefixet méri; az előnézet friss privát bájtolvasást és ETag/HEAD-egyezést követel, a törlés pontos pathname-re, `ifMatch` mellett történik, majd readback követi. A pilotkvóta 64 tervezet és 32 MiB, a list-before-put versenye dokumentált. Izolált tesztek, TypeScript, build és desktop/420 px böngészős QA a ticket végén; valódi Blob- és online próba külön engedélyezett. Nincs push, deploy vagy éles adatváltozás. A párhuzamos Tamayura állományok és a külön szegmenshez tartozó hangfájltörlés érintetlen maradnak.

## KCL02-T02 – ellenőrzött kötegelt felhőtervezet-átvétel, helyi checkpoint (2026-12-15)

A `6f312994875c7e134fbf14b453f475bbbd0cae3d` main checkoutban a T02 helyi implementációja elkészült: az online Kiadáskezelő legfeljebb három privát Yasuragi felhőtervezetet ad át oldalanként, az eredeti Blob-bájtokkal és két külön hash-azonossággal; a helyi Kiadáskezelő ellenőrzött előnézetet és explicit, Yasuragi-lock alatti kötegelt átvételt kínál. A determinisztikus natív célazonosító és a külső munkatár KCL-02 receiptje lehetővé teszi a megszakadt mentés egyeztetését. A T03 törlési kapuját nem nyitja meg. Izolált tesztek, TypeScript, build és desktop/420 px böngészős QA a ticket végén; valódi Blob és online pilot QA külön engedélyezett. Nincs push, deploy, éles konfiguráció- vagy Blob-módosítás; a párhuzamos Tamayura állományok érintetlenek.

## KCL02-T01-P02 – telefonos Yasuragi felhőműhely, helyi checkpoint (2026-12-15)

A `d66de537773ee0a1106e42bfc14beb48d97a8561` main checkoutban a T01-P02 lokálisan implementálva: alapból kikapcsolt `KCL02_YASURAGI_CLOUD_DRAFTS` repo-mód mellett, külön `kcl02/yasuragi/practice-v2-drafts/v1/` privát Blob-prefix, kiadott ászanákra szűrt kit és szerveroldali függőségblokkolás. A nem támogatott online írási útvonalak letiltva. Nincs push, deploy, éles konfiguráció- vagy Blob-módosítás. Az izolált 18 fókuszteszt, a production build és a hat admin route célzott fájltrace-ellenőrzése sikeres; hitelesítés nélküli HTTP-kérések 401, a privát oldal 307 választ adott. Éles telefonos, mobil nézeti és valódi Blob QA külön tulajdonosi bekapcsolás után marad. A Tamayura és BAM párhuzamos fájlok érintetlenek.

## DEV-02 development infrastructure — 2026-12-14

Unicode compatibility correction: the owner-side Windows PowerShell run stopped in the isolated runner `CASE add` before staging or commit because a UTF-8 no-BOM test literal and native Git stdout were decoded through different local code pages. The runner now reads Git stdout as strict UTF-8 with explicit Windows argument quoting and NUL-separated path lists. Both PowerShell fixture scripts construct accented and non-Latin names from ASCII Unicode code points; the runner regression checks exact names through ZIP, manifest, filesystem, Git untracked/index/commit, journal, recovery and repeat execution. The exporter regression checks Unicode source, manifest and ZIP entry names. Both full Windows PowerShell 5.1 suites passed with console output encodings 852 and 65001.

Final hardening before owner commit: recovery now validates the exact patch ZIP and atomic journal, original HEAD/branch, backup tree and hashes, every target state, untracked work and staged Git blob IDs before any recovery mutation. Missing or uncertain state stops as `RECOVERY_REQUIRED`. Postcommit cleanup cannot initiate rollback; a valid journal left after commit is recognized on rerun. Git stage operations use literal pathspecs. The Base exporter now includes exactly `scripts/dev/fixtures/DEV02_SAMPLE_PATCH.zip` while excluding all other ZIPs. Both isolated Windows PowerShell 5.1 suites and `git diff --check` passed after these changes. The owner commit block regenerates Base from the committed HEAD.

The current checkout at `ed50f1798794924e22c23cfad331ec26b7ea7971` started DEV-02 on `main` with a clean index/tracked tree and 52 nonignored untracked Tamayura files. DEV-02A changes the existing Base/Full exporter to workspace snapshots and v2 manifests; DEV-02B adds the local PowerShell 5.1 patch runner and isolated fixture regressions. A real Base ZIP from this dirty DEV-02 workspace contains all 52 untracked Tamayura files, the new runner/schema, no Base-heavy media and no sensitive path; all 52 Tamayura SHA-256 values still match the pre-work snapshot. Ticket-scoped commit remains for the owner; no push, deploy or release is part of DEV-02. The patch contract and QA profiles are in `docs/DEV02_PATCH_SCHEMA.md`; commands are in `docs/command-to-zip.md`. DEV-03 should begin with a real, bounded PATCH pilot based on a fresh Base export, with a specific QA profile and independently checked local commit.

## Active KCL-01 closure checkpoint — 2026-12-12

Owner-side first release: the operator reported successful code push/deploy at `2ed0b78` and a 75-file content commit `c8e53e0802836997f219e82f383fefbd6a7c4c18` on both local and remote main; the Vercel production build was observed READY. The saved candidate `d253bc33aa890287b9e9d7543e83f7dfd5325a40aa3cbcebb2a1a988b63bebaf` still displayed a failed send. UX01/C adds explicit readback of pending/failed sends, verifying the recorded immutable commit, exact parent, changed paths and frozen bytes against the approved target without a new push. A later local code fix does not prevent this readback; actual push boundaries remain strict. Remote base/divergence is not success. Longer bounded Git network/commit timeouts, journal re-read after uncertain responses, visible progress and a dedicated saved-release view improve the existing workflow. No automatic retry, deployment, source switch, content overwrite or trust change. Container fixture tests pass; Windows typecheck/build and browser confirmation of the real journal remain operator checks. Reconcile this candidate before pushing any further code. The online repo read switch and positive preview/production browser QA remain open.

Closure follow-up: the owner-approved adoption receipt now anchors later native local publishing instead of freezing release eligibility at the initial empty catalogues. Shiori accepted CAS book changes and compatible active covers, Kaori's accepted published graph, and Yasuragi's new owner-adopted-local v2 receipt are covered by isolated positive/negative tests. The historical fixture receipts remain unreleasable. The standalone public Asana catalogue now includes only active, published poses with verified main images; repo read rejects drafts. A read-only real-workspace projection counted 88 local poses, 70 public poses, 69 public images and 18 drafts retained locally. A full isolated restored-workspace projection returned ready with 72 files and no blockers. Related regressions pass 18/18 and final focused tests 3/3; TypeScript and token-cleared production build pass (43/43 static pages). The real workspace was not substantively changed.

An additional opt-in regression restored the verified 79-file backup into a disposable external workspace, used a test-only signing key and exercised a later Shiori book edit/active cover, accepted Kaori tea, accepted Yasuragi v2 practice and compatible pose image replacement. It passed 1/1; the disposable copy was removed. Its synthetic signing key never becomes a production trust key and no fixture content was staged. The cover test covers registry/asset projection compatibility, not the complete browser Cover Studio workflow.

Final code checkpoint `b0ffd09` leaves a clean `main` with 80 local commits ahead of `origin/main`, none behind, empty index, 440 outbound changed paths and no tracked public KCL content. This commit added no token-like blobs or private paths; earlier outbound scan found only dummy fixture tokens, `@example.invalid` addresses and the activity-log deletion. A disposable candidate at `b0ffd09` contains 75 added exact allowlist files (6 JSON, 69 public images), 69,810,846 bytes, no removals. Any documentation commit changes HEAD and requires a fresh candidate. The owner must separately approve any real workspace write, push, deploy or source switch; positive live HTTP/browser QA remains open.

Outbound review before this code checkpoint: 79 local commits ahead of `origin/main`, none behind, no tracked `data/content` or `public/content` files. Scanning 917 text blobs in those commits found only the deletion of the formerly tracked personal activity log at a sensitive path. Token-like matches were dummy test fixtures; email matches used `@example.invalid`. Historical activity data in older Git history is not removed. Recheck after the final local commit. Release order: fresh HEAD-bound candidate, separately authorized code push/deploy and remote readback, separately authorized content transaction, positive repo HTTP/browser QA, then a separate source-switch decision. No push, deploy, live storage or source switch is authorized yet.

The owner expressly approved the exact first-adoption plan SHA `2c24584ca26b7405c2a33bdcc8e3d2dd65d06aab43db6ed943111375c90fb98e`. After a repeat read-only inventory matched, the Ed25519-signed receipt was written only to `%USERPROFILE%\Kincstarto-muhely\adoption\first-release.json` (2026-12-12T14:46:54.431Z). A separate read-only runtime check verified its signature and exact original partial REPORT/workspace-backup hashes, 108 books, 88 poses and 73 images. The original backup remains PARTIAL; fixtures were not relabelled. No content was overwritten and no live storage, push, deploy or source switch occurred. Next: isolated positive module-gate verification, then a reviewable first release candidate. Any further substantive write to the persistent workspace, push, deploy or source switch needs separate owner approval.

Positive owner-adopted release gating is now verified without writing public Git files: Shiori and Kaori projections read the real workspace and returned ready (2 files/0 covers; 1 file/empty collection). The verified 79-file backup was restored into a separate external test workspace with a copy of the signed receipt; full Yasuragi projection there returned ready, owner-adopted provenance, 88 poses, 73 unique illustrations, 0 accepted practices, 76 projected files and no blockers. The full Yasuragi projection was not rerun on the persistent workspace. Next: review exact first-candidate allowlist and outbound diff, then obtain separate owner approval for substantive workspace writes and release actions.

A read-only `freezeKclCandidate` preview on `main` at `a2f3f15e60b3369ad885ff840da9dda17c12a251` produced 79 exact allowlist files (6 JSON and 73 pose images), 74,354,923 bytes, no removals, candidate SHA `3be246c8f8c84bca682f249a4381f9e3e47637cab01eda5a9d0be0216544dc1c`. This is a disposable preview, not staged or published; regenerate after this documentation checkpoint or any further commit. `origin/main...HEAD` had 77 local commits ahead, 0 behind. No KCL public content is currently tracked; outbound path scan showed only removal of the formerly tracked personal activity log. Next: use the real workspace for a fresh candidate after authorization, then separately approved code push/deploy, positive content HTTP/browser QA and online source switch. No live push/deploy/source switch was performed.

The new public asana route was added to the instrumented C04 HTTP boundary: missing repo catalogue fails visibly, local mode returns 404, and neither path falls back to Blob. The repo/local/gradual test passes 3/3 after this targeted change. Positive online content and browser QA still require a separately approved release.

Verified local checkpoints: `f5a2301` (standalone poses and fixed launcher), `b002c12` (signed owner adoption path, C04/A Windows diagnostic, removal of the activity file from the current Git tree while preserving its local copy), `e1293c1` (closure documentation) and `409a6a4` (asana HTTP source boundary). The checkout was clean after `409a6a4`.

The first adoption path has a separate signed owner receipt and a read-only partial-backup/workspace-backup inspector. It rehashes 283 original objects and 79 workspace files and binds the exact 108-book/88-pose/73-image checkpoint plus owner-declared empty collections. The dry plan SHA is `2c24584ca26b7405c2a33bdcc8e3d2dd65d06aab43db6ed943111375c90fb98e`; the owner-approved receipt was written and independently verified in the persistent workspace. Fixture source labels remain unchanged. The Shiori, Kaori and Yasuragi release gates can use only a separately configured trusted public key, exact report/backup SHA values, valid signature and unchanged native source hashes. Targeted unit/module regressions pass 11/11 and TypeScript passes. The owner approved this exact plan and the receipt write is complete. The runbook gives the Windows commands; no live storage, push, deploy or source switch was used.

After the adoption code change, the token-cleared production build passes (43/43 static pages). The Windows C04/A launcher test failed under the sandbox because `taskkill` was denied; its diagnostic now reports the permission failure. In authorized isolated runs, the lifecycle suite passes 4/4 and the instrumented repo/local/gradual HTTP suite passes 3/3 twice each. These remain empty-content checks. `main` was 73 developer commits ahead of `origin/main` before this checkpoint; the product release push requires exactly one outbound content commit, so code push/deploy must be separately authorized and read back first. Outbound code diff contains no private workspace, env file, activity log or public KCL content. The historically tracked `data/body/activity-logs.json` is removed only from the current Git tree with `git rm --cached` and ignored; the local file remains. The older Git history is not rewritten.

Owner has accepted the workshop foundations and UX01/B release manager; visual refinements are deferred. The full standalone Yasuragi pose catalogue now projects every native record and both image slots to exact repo files, and the repo-mode native reader plus public `/yasuragi/asanas` page use those bytes without legacy Blob fallback. An isolated fixture suite passes 9/9; full TypeScript and token-cleared production build pass (43/43 static pages). A read-only standalone projection of the persistent workspace found 88 poses and 73 unique images across 74 refs. The full module projection on the persistent workspace hit a transient snapshot-lock conflict and was not verified. The fixed-port local launcher passes its nonstarting `-Check` mode. A separate verified 79-file workspace backup exists at `%USERPROFILE%\Kincstarto-adatmentes\kcl-preclose-2026-12-12`; the original Blob backup remains `PARTIAL`, with no claim of complete export. Next: isolated positive module-gate checks, preserving current edits and fixture labels. Further substantive workspace writes, live reads, push, deploy and source switch await separate owner confirmation. The implementation log has the exact active point.

## UX01/B — compact release manager and admin logo entry (ZIP patch)

Owner requested a plain background, more coherent structure, Hungarian URL and admin-only logo navigation. Canonical `/admin/kiadasok`, old `/admin/kcl-release` redirects with known query values, existing API unchanged. Compact grouped collection rows, no disabled selection controls, one action footer; history and diagnostics remain folded. Admin desktop/mobile logo links to the release manager; public entry unchanged. No readiness, storage, migration, transaction or auth weakening. Base reconstructed from last uploaded ZIP + exact UX01 patch; hash preflight protects local divergence. 13/13 focused regressions, 6/6 TSX syntax checks and 3/3 isolated mocked legacy route checks pass. Local full typecheck, actual Next route/desktop/420px verification pending. No commit/push.

## UX01 — owner-facing release manager (ZIP patch, local browser/typecheck pending)

Product priority after the owner's first real local adoption: make the three workshops and release manager usable before extending infrastructure. UX01 keeps the existing native release eligibility, exact candidate validation, origin/auth, separate freeze/commit/push confirmations and transaction guards. The normal view shows local collection counts, plain-language readiness, an explicit preparation step, saved release links and collapsed diagnostics. Yasuragi standalone pose counts are local catalogue counts, not released practice asset counts; the current public projection still includes only practice-linked assets. The release history is a read-only navigation index (at most 100 records inspected, 20 shown), with complete verification only when the existing journal is opened. No new trust or migration path is introduced. C02/C and first adoption approval still BLOCKED_OPERATOR; C04 positive HTTP and repeat stability still open. The owner's reported C04/A lifecycle tests passed, initial Next local 404 failed then isolated retry passed; do not mark the entire suite as verified. UX01 automated checks here: 12 focused presentation/guard tests + 6 isolated Git/journal tests + 3 isolated transaction tests with test-only Git identity; 5 TS/TSX syntax checks and standalone helper strict typecheck passed. Local full typecheck and desktop/mobile review pending. Next: review UX01 with the real local collection, then Yasuragi/Kaori ergonomics; first adoption approval and actual release remain separately authorized. Do not replace or reimport the owner's persistent workspace. No live storage, stage, commit, push or source switch in the patch environment.

## Active C04 HTTP lifecycle patch — local verification pending

The C04/A patch is test-only: `scripts/qa/kcl-http-fixture.mjs` centralizes loopback Next readiness, bounded HTTP response consumption, Windows PID-tree teardown (`taskkill /T /F`), POSIX process-group teardown, waiting for the launcher and checking the serving port is released before cleanup. The existing repo/local/gradual empty-content Blob matrix uses this runner, explicitly sanitizes child environment and checks the existing fetch probe. The standalone runner tests passed twice (4/4 each) in the Linux patch environment. Windows tree teardown and the modified Next matrix are not yet verified; run the exact commands in the runbook twice before checkpointing. Use the existing successful production build; do not rebuild just for test-only changes. No app, source flags, migration, release readiness or production trust changes. Next, after local verification: create a disposable production fixture repo with projected, non-releasable v1/v2 content and check positive catalogue/detail/player/images authenticated and logged-out. Then extend to Shiori/Kaori and local/gradual positive content. C02/C live readiness is still BLOCKED_OPERATOR; C01 browser return remains open. Stop on any cleanup failure; do not kill processes by port or name.

## Historical C04 HTTP checkpoint — 2026-12-11

The repo and gradual source modes now also have authenticated catalogue HTTP requests in the instrumented network fixture (`39938f7`). The three mode tests pass 3/3: repo and local access cause zero Vercel Blob calls; gradual mode reaches only a loopback legacy Blob list fixture. A transient Next dev 404 during route compilation is retried in the test. This is an empty-content source-mode matrix, not positive published content acceptance. An attempted positive v1 fixture passed once but timed out on repetition because the Next dev process tree and temporary repo cleanup were unstable; its unverified test file was removed. Next code step: make isolated fixture server teardown reliable, then construct an unreleasable v1/v2 repo fixture and test positive catalogue/detail/player reads with authenticated and logged-out requests. C02/C positive live readiness remains BLOCKED_OPERATOR; C01 browser authoring/visual acceptance remains open. No live storage, push, deploy or source switch was used.

## Historical C04 instrumented HTTP checkpoint — 2026-12-11

C04 gradual HTTP now uses a loopback fixture API via the SDK's supported `VERCEL_BLOB_API_URL` override, in the test child only. It proves the legacy v1 list path is reached while the preload prevents all external network IO. Repo/local/gradual HTTP tests pass 3/3 with dummy tokens; gradual currently covers an empty active v1 list. Next: exact checkpoint commit, then positive non-releasable v1/v2 repo content and full authenticated/logged-out catalogue/detail/player matrix. C02/C live readiness remains BLOCKED_OPERATOR.

C04 local/repo instrumented HTTP slice is committed as `9609487`. The test-only preload now blocks every non-loopback global or undici fetch, and the local/repo HTTP + SDK positive control still passes 2/2. Gradual HTTP did not reach a verified result under the isolated probe; a timed-out experimental test was removed. The exact next diagnostic/code step and operator gates are at the top of the implementation log. No external storage access was authorized or used.

C01 native writer lock test is committed as `eb40fe9`. A test-only preload now counts and blocks the actual `undici.fetch` path used by `@vercel/blob`; an SDK `get` positive control records one blocked call. With configured dummy Blob-shaped tokens, local authenticated/logged-out HTTP and repo public HTTP tests record zero additional Blob calls (2/2 PASS). Repo content is absent in this checkout, so this is a negative/empty-state matrix, not a positive published catalogue acceptance. Gradual-mode positive content and full three-module fixture HTTP matrix remain OPEN_CODE. C02/C positive live readiness and owner decisions remain BLOCKED_OPERATOR. Next: exact C04 test checkpoint commit, then complete the remaining C04/C01 checks. No live storage, push, deploy or source switch. Historical checkpoint below.

## Active C01/C04 checkpoint — 2026-12-11

The C03 guarded HTTP fixture checkpoint is committed as `404bed8`. C01 now has an isolated native writer test: v2 drafts, equipment CAS, pose images, practice covers and native Yogi pose saves all reject a second request while the shared local Yasuragi snapshot lock is held, then save after release without network fetch. The targeted authoring/acceptance/inventory regressions pass 7/7. This is a verified C01 slice; full browser authoring return and visual owner provenance remain open. Next: exact C01 test checkpoint commit, then C04 authenticated/logged-out local/repo/gradual HTTP and instrumented Blob call matrix. C02/C positive live readiness remains BLOCKED_OPERATOR. No live storage, push, deploy or source switch. Historical checkpoint below.

## Active C03 transaction checkpoint — 2026-12-11

C02 operator export checkpoint commits are `17c9513` and `f7b61ae`. The two requested native snapshot checks pass 2/2. An isolated fixture repo and bare remote now pass the authenticated product HTTP forward rollback → local commit → push/readback path. The five-action logged-out, origin, confirmation and missing-journal HTTP matrix passes 2/2; existing Git journal/recovery tests pass 8/8. TypeScript and token-cleared production build pass (43/43 static pages). No live repository remote or storage was used. The exact C03 local checkpoint commit is next. Fresh content HTTP release still requires real module provenance; C02/C positive release readiness is BLOCKED_OPERATOR. Then continue C01 authoring/source audit and C04 source-mode/zero-Blob matrix. The implementation log has the exact active checkpoint. The section below is historical.

## Active C02 operator export checkpoint — 2026-12-11

The read-only native source exporter and separate Ed25519 auditor are implemented for the complete Shiori, Kaori and Yasuragi bundle contract. An isolated provider verifies three-module export → inventory → dry plan; fixture evidence remains unreleasable and the signer refuses fixture origin relabeling. The new and prior inventory/plan regression passes 4/4; TypeScript and token-cleared production build pass (43/43 static pages). The exact Windows operator procedure is in `docs/KCL01_MIGRATION_OPERATOR.md`. No live source was opened. **BLOCKED_OPERATOR:** real read-only inventory, independent signature and owner acceptance; C02/C positive release readiness is not verified. **OPEN_CODE:** C03 product HTTP transaction, C01 remaining authoring/source audit, C04 matrix. The implementation log has the single current code continuation. Local exact staging and verified developer commit are allowed; push, deploy, live storage IO and source switching are prohibited. The section below is historical.

## Active C02/C positive verification checkpoint — 2026-12-11

C02/B is committed as `7fa8c8c`; the tested C02/C negative-gate slice is `e58a89f`. C02/C now computes Yasuragi release readiness from the complete signed baseline, approved import, trusted source identity, exact v1/v2 active IDs, current owner receipts and asset dependencies. Reserved fixture/synthetic/test source identities remain release-blocked even if configured as trusted. Negative full-source and legacy fixture regressions, TypeScript, and the token-cleared production build (43/43 static pages) pass. A positive synthetic fixture test that configured `offline-fixture` as trusted live identity was rejected by automatic approval review because it would promote fixture data. The implementation log records the exact next step and operator gates; C02/C is not accepted without a safe positive test. The section below is historical.

## Previous C02/C checkpoint — 2026-12-11

C02/A is committed as `c868791`. C02/B now imports the complete signed bundle into a new local workspace with the existing approval/backup/receipt gates, keeps the original signed source and assets as an immutable readback baseline, and requires a fresh owner acceptance receipt. Imported-source and locally authored v3 receipts are distinct. The synthetic fixture remains release-blocked. The full import/acceptance fixture and existing native acceptance regressions pass; TypeScript passes. The exact C02/C code step, auto-review restriction on fixture promotion, and operator gates are in the single active section of `docs/KCL01_IMPLEMENTATION_LOG.md`. The previous checkpoint below is historical.

## Previous C02/B checkpoint — 2026-12-11

C02/A adds an offline complete Yasuragi v1/v2 source bundle and signed inventory verification, preserving the legacy v1-only bundle. Native v2 drafts, owner acceptance state, active IDs, canonical poses/equipment, and all required image/cover bytes are hash-bound. The full-source and dry-plan fixture passes 3/3, the legacy three-module CLI regression passes 1/1, and TypeScript passes. The single current continuation point and operator gates are at the top of `docs/KCL01_IMPLEMENTATION_LOG.md`. C02/B must connect this bundle to guarded import and fresh acceptance provenance; C02/C must implement positive readiness. No real live source, push or deploy was used. The section below is historical.

## Previous C02–C04 checkpoint — 2026-12-11

The actual checkout is clean on `main` and ahead of `origin/main` by 57 local commits at the start of this round. The three-module `records` inventory → dry plan path and signed operator import were already implemented and verified; do not redo them. This round found and fixed a private-source parser excerpt in offline migration CLI error output. The current verification result, exact next code step and operator gates are in the single active section at the top of `docs/KCL01_IMPLEMENTATION_LOG.md`. Real push, deploy, live storage IO and live source switching remain prohibited. The following C02-only checkpoint is historical.

## Previous C02 checkpoint — 2026-12-11

This round is restricted to C02. Local commits `a6f7fbb`, `044ead1`, `45cdfbf`, `7add79b`, `3facb75`, `73e745f` and `0dd2d09` cover three-module offline inventory → dry plan, signed operator-export verification, approved local imports with backup/receipts/readback, Kaori editorial diffs, full native Shiori book+cover migration with guarded readiness, and Yasuragi v1 ID/import-receipt protection. Synthetic fixtures remain release-blocked. Scoped tests, TypeScript and the latest production build pass. C02 is still open for Yasuragi v2 source and acceptance provenance, the final fixture matrix and real operator source evidence. The exact next code step, tested scope and operator gates are at the top of `docs/KCL01_IMPLEMENTATION_LOG.md`. Local development, exact staging and verified local developer commits are allowed. Real push, deploy, live storage IO and live source switching remain prohibited. The older checkpoint below is historical.

## Current KCL-01 checkpoint — 2026-12-10, C01–C04 integration in progress

Current authorization: local development, tests, exact-path staging, and verified local developer checkpoint commits on main are permitted. This supersedes historical no-commit instructions. Real push, deploy, live storage reads/writes, and live source switching remain prohibited. Product release actions still require their own approval gates.

The P01–P06 checkout remains the base. Verified local KCL-01 commits cover the common Yasuragi snapshot lock, compatible image acceptance, equipment projection, server-bound image exports, operator-file offline image import, and signed offline inventory evidence with Yasuragi v1 integration. C02 now has signed Shiori and Kaori offline source baselines with hash-checked lineage through local editorial CAS, plus a read-only three-module fixture inventory CLI. Trusted live source export, normal operator import and full readiness remain open. C03 has a durable frozen candidate, an isolated-fixture exact local content commit, restart recovery, a separately confirmed push with remote readback, and a selected-module forward rollback from verified earlier bytes. The protected Release Manager has a separately confirmed workspace-only freeze action, persisted journal status, and a gated local Git transaction API/UI for commit, recovery, push reconciliation and forward rollback. No product content release or real remote operation was run in this checkout. Positive product HTTP transaction testing and the full negative matrix remain open. C01–C04 remain open; the single active code continuation and operator gates are in `docs/KCL01_IMPLEMENTATION_LOG.md`. Local developer commits are authorized; real push, deploy, live storage access and live source switching remain prohibited.

Last reviewed against the uploaded `kincstarto-main.zip`: 2026-10-20. This is a coordination checkpoint, not a runtime acceptance report. Refresh it as changes are actually verified and integrated.

## Current implementation (verified file boundaries)

- Next.js 16 App Router / React 19 / TypeScript, with `src/app/` routes and `src/app/api/` server handlers.
- Spirit Library / Konyvtar routes and components: `/library`, `src/components/spirit/`, `data/spirit/library.json`.
- Meditation routes and reader: `/meditations`, `/admin/meditations`, `src/features/meditations/`; existing audio engine in `src/features/audio/`, audio metadata in `data/audio/` and audio assets under `public/audio/`.
- Yoga/Yogi routes, components and structured data under `src/components/yoga/`, `src/components/yogi/`, `data/body/` and `data/yogi/`.
- JSON storage adapter in `src/lib/jsonStore.ts` supports local file operations and Vercel Blob when configured; do not assume live data source or server configuration from a source ZIP alone.
- Admin/login code and server-side AI routes exist. Follow existing auth boundaries; do not infer deployment configuration from source alone.
- `SPEC.md` and many documents in `TICKETS/` reflect earlier work and must be checked against current code before implementation.

## Checkpoint: workflow foundation - Patch 1

Patch introduces:

- `AGENTS.md` - assistant entry point, read order, implementation/privacy boundaries;
- `docs/DEVELOPMENT_WORKFLOW.md` - patch and verification convention;
- `docs/command-to-zip.md` - copyable Windows ZIP commands;
- `scripts/create-main-zip.ps1` - Base/Full/Custom source snapshots with safety exclusions;
- `.gitignore` additions for generated ZIPs.

The ZIP-building script must be verified in the user's Windows PowerShell after application. This handoff does **not** claim it was executed on Windows in the assistant environment.

## Checkpoint: iPhone Home Screen icon - Patch 2

Prepared against fresh source ZIP `kincstarto-main(1).zip` (which includes the Patch 1 workflow files), not yet confirmed integrated or deployed:

- `src/app/apple-icon.png`: opaque 180x180 PNG generated from the existing `public/favicon.svg` Kincstarto emblem, with warm paper background and dark ink foreground. Next.js App Router recognizes the filename and emits the Apple touch-icon metadata automatically.
- `public/icons/kincstarto-192.png` and `public/icons/kincstarto-512.png`: matching raster app icons for the manifest.
- `src/app/manifest.ts`: static web-app manifest (`/` start/scope, standalone display, consistent colors and icons). This does **not** add offline support.
- `src/app/layout.tsx`: Apple home-screen web app metadata (`appleWebApp`), retaining the existing SVG browser-tab favicon and time-dependent theme behavior.

No new dependencies, runtime audio logic, or UI changes. Verify the Home Screen result on a real iPhone after deployment; if an earlier Home Screen shortcut is cached, remove it and add the site again from Safari.

## Agreed upcoming product work (not implemented by Patch 2)

- Custom meditation timer, with configurable timed segments, selected chime/gong cues and locally saved combinations. Scope, UI details, sounds, and iOS screen-lock playback constraints need review at feature time.

## Working agreement

When Codex has access to the local checkout and can run the relevant checks, it verifies the change directly and gives the user ticket-scoped Git commands after success.

The ZIP workflow includes one assistant-prepared PowerShell block with verification and a guarded ticket-scoped commit after successful checks. The user reviews the staged diff and confirms locally. Push is a separate authorized operation. The assistant diagnoses failures and prepares a correction if needed. The newest supplied ZIP supersedes older unpacked copies. See the [development workflow](DEVELOPMENT_WORKFLOW.md) for the checks and Git guards.

`Base` omits large media by design, so when the requested work involves precise sound/image assets, ask for a targeted `Custom` archive or use `Full`; never infer media deletion from its absence.


## Update — App icon follow-up
- The repository now contains the user-selected `src/app/apple-icon.png`; do not overwrite it in future icon patches unless explicitly asked.
- iPhone/Safari web-app colors were tuned so the browser chrome and standalone launch colors better match the site's night palette.

## Checkpoint: mobile Üveggyöngyök — Patch 04

Prepared from `kincstarto-main(2).zip`, preserving the Patch 03 handoff and avoiding overlap with its runtime files:

- Mobile (<=600px): ring in the upper zone; horizontal thematic chips focus and zoom toward each category while other beads dim. Mobile geometry increases separation and offers larger transparent tap targets.
- Mobile lower zone: original resting copy, large first-custom-meditation entry button and underlined configuration entry. The entry shows an explicit coming-next-step notice; it is **not** a timer/configurator yet.
- Tapping any bead shows its guided-meditation preview **in the lower zone**, keeping the ring visible and usable. A subsequent bead tap replaces the preview. The existing reader and desktop presentation remain in place.
- No new persistence, audio features or packages. Full mobile visual check and user-side TypeScript/build verification still required.

Follow-up for Patch 05: design/implement the saved custom meditation configuration UI with stage-based durations, selectable system sounds and repetition counts; agree storage/entry details before wiring the custom-start action. Patch 06: timer engine/player and dedicated opening sound.

## Checkpoint: custom meditation configuration — Patch 05

Prepared against uploaded `kincstarto-main(3).zip` (includes Patch 04 and the TypeScript configuration fix). This patch adds a custom-practice manager without starting timed audio playback:

- Custom presets have a name, an ordered list of stages, a duration in seconds per stage, optional end cue, and 1–8 repetitions. Stage ordering, duplication of a whole preset, deletion, and a selected default preset are supported.
- The two catalog choices (`accent_chime_soft_02`, `accent_resonance_airy_01`) come from `data/audio/audio_library_metadata_v1.json`. Their audio assets are deliberately **not** added or replaced in this code-only ZIP. Sound playback is not implemented in Patch 05; later choices can be added to `custom-meditation-types.ts` when supplied.
- Presets are stored **only in browser localStorage** under `kincstarto.customMeditations.v1`, in a schema-validated, versioned shape. No database writes, account sync, login or server API is involved. Invalid/unknown schema is never silently overwritten.
- The existing mobile own-practice entry now opens a real configuration dialog, and a compact entry has been added to the desktop resting view. A saved default is summarized on the home entry. Start buttons explicitly report that timed playback will arrive in Patch 06.
- The dedicated start sound will be managed separately in Patch 06 (not a user-selected stage cue). No screen-lock playback guarantee or background timer is implied.

Patch 05 should be reviewed with the existing Next.js app (especially narrow mobile heights and accessibility); this source ZIP omitted node_modules, so no project-wide build is claimed here. Patch 06 should implement the timer and sound player against this schema, without redesigning the preset manager.

## Checkpoint: custom meditation playback — Patch 06

Prepared against `kincstarto-main(4).zip`, which already contains Patch 05 and passed the user's `tsc --noEmit` and `npm run build` checks.

- The primary custom-practice button starts the saved default; the manager also offers **Indítás** for any saved preset without changing the default.
- `CustomMeditationPlayer` overlays the established meditation background with only Exit, central Pause/Resume, and Restart controls. Neither timer digits nor stage labels are exposed visually; accessible control labels and a screen-reader status are present.
- The standalone, elapsed-time-based timer advances through saved stages. Each stage's optional ending cue plays 1–8 times sequentially using the existing `/audio/accent/<id>.mp3` assets; a silent stage end is supported. The final cue may ring out before the player closes.
- The one-off opening sound is presently an *explicit temporary Web Audio signature* distinct from the selectable stage cues; replace it when the dedicated user-selected sound file is provided. Audio starts directly from the user's click to respect mobile browser gesture requirements. No audio files or other user assets were overwritten.
- Pause/resume preserves progress, restart reconfirms and plays the opening sound once, and exit reconfirms; hidden-tab transitions auto-pause. Missing external cue assets do not crash the timer; a visible warning is presented while it continues.
- Background/locked-screen playback is **not guaranteed** or targeted in this release. The ZIP lacks media files by design, so published audio availability must be verified on the target deployment. A full Next.js build/mobile session still requires user-side verification.

## Checkpoint: dedicated meditation timer audio — Patch 06a

- Source: user-supplied `kincstarto-full.zip` containing all seven MP3 files in `public/audio/timer/`. The files remain **untouched** and are not part of the code-only patch.
- The exclusive opening file is `/audio/timer/opening-signature.mp3`; the old synthesized three-tone signature was removed.
- Six selectable stage cues: `bells`, `cymbal`, `windchime`, `singing-bowl-hit`, `bell-hit-crown-chakra`, `bell-hit-root-chakra`. No custom timer sound is loaded via `resolveAudioPath` or `public/audio/accent`. The guided-reader audio engine remains unchanged.
- Stored v1 presets with the two former `accent_*` cue IDs are **read** and translated to `bells` and `singing-bowl-hit`, respectively. Legacy storage is not eagerly overwritten; the next successful save serializes the current IDs. Unknown/corrupt data still fails closed.
- The opening is fetched and decoded into Web Audio after AudioContext resume on user gesture; failure to load also displays the player's nonblocking sound warning. Pause/restart/exit cancel or suspend it together with stage cues.
- Recordings are ~12–19 seconds, including long tails. Repetitions use the full recording with a short gap rather than layering strikes; a repeated final cue can therefore take some time to finish.
- Confirm rights/licenses for the user-provided recordings before public distribution; ZIP filenames alone are not sufficient proof of licensing.
- User-side `npx.cmd tsc --noEmit`, `npm.cmd run build`, and real-device audio checks are required after applying Patch 06a.


## Checkpoint: custom timer playback polish and 7-second audio cues — Patch 06b

- The functioning session timer from Patch 06/06a remains segment-based with a dedicated start-only signature and no visible countdown; this patch does **not** replace the guided meditation reader.
- The seven selected meditation sounds in `public/audio/timer/` were edited from the previous user-provided Full ZIP to ~7 seconds each, with a short fade-out. Keep archival copies of original source audio separately if longer tails may be needed later. The audio files are bundled in this patch because the latest Base ZIP intentionally excludes them.
- The custom stage editor now supports a one-shot sound preview; it stops previews on selection changes, exit and unmount.
- Exit/restart in the custom player use a compact in-app confirmation overlay instead of OS-native confirm dialogs. Timer/audio pauses during confirmation and resumes only when cancelled from a running session.
- Browser screen-lock background audio is still out of scope. Verify on iPhone with the screen awake; local `tsc`/`next build` checks remain user-side where dependencies are installed.

## Checkpoint: Patch 07 - mobile meditation refinement (2026-10-21)

- Mobile meditation ring uses a collapsed filter button at upper right; expanded pills sit in a single horizontally scrollable row and do not collide with the back-to-home control (`/`).
- Mobile lower zone is transparent and shares the same cool blue image overlay as the ring and the full-screen custom meditation player. Ring/copy/custom-action vertical spacing has been adjusted without changing the desktop ring.
- Custom start button includes the saved default preset title (`<name> indítása`); the line above displays duration only. Existing browser-local presets remain untouched.
- Custom-player Exit and Restart happen immediately without confirmation modals. The opening signature starts through an HTML audio element's `play()` invoked synchronously on the user's tap; Web Audio remains unlocked for stage endings. Playback failure reports an asset warning.
- A Screen Wake Lock is requested only while the custom timer is running or finishing and released when paused/exited. Browser/OS support, especially older iOS installed web apps, can prevent acquisition; background playback is still intentionally unsupported and requires real-device QA.
- The ZIP is code-only and does not include `/public/audio/timer/` media; validate deployed MP3 URLs independently.


## Checkpoint: custom meditation stage audio — Patch 07a

- Symptom reported on iPhone after Patch 07: `opening-signature.mp3` audibly plays, but configured stage-end cues are inaudible despite successful TypeScript/build checks.
- Source-level risk: opening used user-initiated HTMLAudioElement playback, while stage cues used an independent Web Audio AudioContext (which can be inaudible/paused on iOS Safari, e.g. silent-mode and interrupted session issues).
- Replace custom-timer stage Web Audio with the **same, reusable HTMLAudioElement** initialized and played by the Start click. Change `src` on the existing element at stage boundaries; keep repetition, pause/resume, restart, cleanup, and on-failure final-stage completion. No changes to the guided meditation audio engine, stored cue IDs, presets or MP3 assets.
- Stage and opening playback are now a single media path; do not add new audio elements at delayed stage boundaries (risk of iOS playback authorization failure). This is a compatibility fix, not proof of behavior on a physical iPhone. Verify in a visible Home Screen webapp with a 15-second practice, including iPhone silent mode.

## Checkpoint: iOS stage cue audio sprite — Patch 07b (2026-10-22)

- User confirmed Patch 07a **still did not produce stage-end sounds on iPhone**, although the opening MP3 works. Successful typecheck/build does not verify iOS media behavior.
- For the custom timer only, the seven existing 7-second recordings are encoded into `public/audio/timer/meditation-sprite.mp3`: opening 0–7s; six cues occupying 9-second slots (7s sound, 2s buffer); a nearly inaudible 90s bed starts at 63s. The original individual MP3s remain untouched and selectable in the editor.
- `CustomMeditationCues` calls `play()` in response to the user's Start tap **once**, then keeps the same source playing continuously and seeks within that source for each stage-ending cue and its repetitions. It never changes `audio.src` or starts a new play() call at a timer boundary. Pause/resume and restart occur from explicit user taps. No guaranteed iPhone result is claimed until physical-device QA.
- Timing semantics: a stage's saved duration starts when the meditation is launched; the first 7-second opening sound occurs **inside the first stage** rather than before the timer. Stage cues are triggered when cumulative stage durations elapse; the final cue (and any repeats) finishes before automatic exit. A later boundary can interrupt a long series of repeats.
- On a physical iPhone, test a single 15-second stage with one `bells` cue (then a second test with 2 repetitions). For additional console diagnostics, open the app URL with `?meditationAudioDebug=1`; the minimal player UI remains unchanged. Keep the display visible and check MP3 asset deployment.

## Checkpoint: Yasuragi automatikus regi illusztracio-torles, pending review

- Fresh source: `kincstarto-main(4).zip` (2026-11-20). The prior manual backup and 202-image cleanup have user-confirmed `VERIFIED` and final `0 candidates` logs.
- Prepared patch hardens the already-wired post-commit cleanup: only current-production, user-enabled cleanup; strict known pose-image URL guard; fresh ETag-checked reads of all `yogi/*.json`; conditional old Blob deletion. New image activation remains independent of deletion outcome.
- Scoped behavior tests are included in `scripts/yasuragi-auto-delete.test.mjs`. User-side typecheck, build, deploy, production flag configuration and an actual admin swap are pending; **no claim of production enablement**.
- Preserve the original local ZIP backup. Later uploaded illustrations are not included in that fixed snapshot; decide on periodic backups if historical recovery of future image versions is needed.

## Checkpoint: automatic old-image deletion without legacy manifest gate (2026-11-20)

- Remove the `YASURAGI_BACKUP_MANIFEST_SHA256` gating condition: a 64-hex string was a configuration marker, not a verification that a backup is present or recoverable.
- Require only `NODE_ENV=production` plus `YASURAGI_AUTO_DELETE_OLD_BLOB=true`; retain all existing URL ownership, JSON freshness, reference and conditional-delete checks.
- The operator should preserve relocated backups externally; new uploads remain unbacked until a separate backup is created. This patch does not enable the production flag or change existing Blob data.

## Proposed checkpoint: Yasuragi player prototype P01 (pending local verification)

Prepared from the user-supplied 2026-11-21 `kincstarto-main.zip` plus `yasuragi_concept_v2.zip`. This is an **admin-only code patch**, not a claim of deployment or runtime acceptance.

- Adds `/admin/yasuragi` using the existing admin layout/auth. The public Yasuragi home bead stays deliberately unopened.
- Bundles the complete v8 *Földön dolgozás* design fixture for preview only; the engine computes 60-minute paths using a shared active-time clock, script-controlled pose pools, T/M mini priority, silence and branch selections.
- Reads existing images and short pose-help data from the current Yogi store without mutation. When a pose is missing from the newer source, optional pool items are hidden. Specifically `pose_seated_side_stretch` is not present in the current 72-pose ZIP. The planned `P4B-S` remains blocked.
- Provides a responsive full view, equipment tooltips, preview timeline controls and experimental Document PiP with same-tab fallback. No persistence, admin import, sound or publication is introduced.
- Focused pure-motor tests (10) passed in the assistant's Node 22 environment; TypeScript syntax transpilation passed. Dependencies are absent from the source ZIP, so TypeScript semantic validation, Next.js build, desktop/phone CSS review and true PiP behavior remain **user-side checks**.

Ticket-scope file list and runbook: `docs/YASURAGI_PLAYER_PROTOTYPE.md`. After browser acceptance, design the Yasuragi Admin practice import/preview/approval contract and Authoring Kit prior to building the practice-authoring skill.

## SHIORI-05C/3 — final split-reader readiness (prepared, not deployed)

Prepared from the 2026-11-21 uploaded `kincstarto-main.zip` after the user reported successful 05C/2 local tests. The live 94-book / 8-path snapshot was audited under SHA-256 `18ee5992ed904606c203afad635ea13f5967476a932be98aec1f85fe799911e3`. The first *private* phase has already been completed and independently verified; **the public phase and Production activation have NOT been performed or authorized by this ZIP**.

- Added an admin-authenticated GET-only endpoint `/api/admin/spirit/private-activation-check`: before public redaction it returns the deterministic target public SHA and independently checks the existing private state; after redaction it verifies complete public projection and private roundtrip (94 books, 8 paths, 22 statuses, 10 internal notes, 8 path progress). No migration writes from this endpoint.
- Added `/admin/shiori-state`, a private, read-only admin page showing the restored internal state without putting notes or progress on the shared public book-detail component. The book/detail display and the single admin JSON import trigger remain in place.
- See `docs/SHIORI_05C3_FINAL_ACTIVATION.md` for ordered Preview audit, separately approved public POST, independent hash comparison, Production flag/deployment, checks and Preview cleanup. `SHIORI_PRIVATE_STATE_READY` stays disabled until independent redaction postcheck and deployment with split-reader code. Never enable `SHIORI_05C2_WRITE_ENABLED` in Production.
- The dependency-free assistant-source checks passed 92/92 Shiori tests; Windows TypeScript and Next production build require the user's repository with installed packages.


## SHIORI-05D — integrált privát könyv- és útvonalállapot (2026-11-22; pending local verification)

A felhasználó megerősítette, hogy a 05C/3 publikustisztítás és Production-aktiváció sikeres (`POST_REDACTION`, `postcheckPassed=true`, `privateStateReady=true`, 94 könyv / 8 út). A friss Shiori UI-t nem szabad régebbi nézetre visszacserélni. A 05D patch a `/admin` közös olvasószobába teszi vissza a kizárólag adminnak látható státuszt, belső jegyzetet és útvonalhaladást. A publikus `/library` változatlan, szűrt adatot kap. A meglévő admin API-k privát Blobba írnak, a patch nem tartalmaz migrációt. Részletes határok és QA: `docs/SHIORI_05D_INTEGRATED_ADMIN_STATE.md`. A célzott Node-tesztek az asszisztensi forráspéldányon futnak; TypeScript / Next build és böngészős mobil QA a felhasználó gépén ellenőrizendő. A kód használata nem jelent automatikus deployt vagy jóváhagyott Blob-írást.

## Yasuragi P03 — unified project workflow patch (2026-11-22)

Prepared from the newest user-provided source ZIP, subject to local TypeScript/build/browser verification. Adds a read-only consolidated pose dependency/review board to saved authoring projects; a guarded create-only draft pose operation sourced from an immutable P02 authoring revision; and a confirmed image-upload action reusing the existing Yogi illustration endpoint. No new dependencies, public routes, automatic activation, publication, deletion, or overwrite of existing poses. See `docs/YASURAGI_UNIFIED_AUTHORING_P03.md` for the API, checks, limitations, and manual acceptance. The existing pose store is snapshot-based and lacks transactional CAS for simultaneous independent admin edits; do not represent P03 as race-free across admins.

## Yasuragi P04 — Authoring Kit és gyakorlás-jóváhagyási kapu (2026-11-22)

A P03 böngészős munkafolyamatát a felhasználó működőnek jelezte; a friss ZIP-re épülő P04 célzott Yasuragi-admin kiegészítés.

- A szerveroldali Authoring Kit az aktuális póz- és equipment-katalógust, a teljes PoseSchema JSON-sémát, a scriptmezők útmutatóját és a minimális unified példát exportálja.
- A publikálás-előkészítettség valódi, elérhető scriptágakon és aktuálisan jóváhagyott library-állapoton múlik; a tervben maradó, blokkolt ágak nem aktiválódnak.
- A kézi szerkesztői ellenőrzés append-only privát naplóba kerül és script+könyvtár ellenőrzőösszeghez kötött. A két hash bármelyikének változása érvénytelenné teszi a korábbi elismerést.
- **Nyilvános publikálást vagy aktív release pointert a P04 nem tartalmaz.** A következő fejlesztési kör külön explicit publikálási folyamata és a Unified Authoring Asszisztens skill marad.
- A kódbázis csak ZIP-ként áll rendelkezésre; a helyi buildet/böngészőt a felhasználó ellenőrzi. Részletek: `docs/YASURAGI_UNIFIED_AUTHORING_P04.md`.

## Yasuragi P05b - revision-safe shared pose writes (prepared, local verification pending)

Built from the user-supplied post-P05a source ZIP. Introduces local atomic-lock writes and a Vercel Blob immutable-revision head with ETag CAS; `savePoses` now requires `expectedRevision` and returns a new revision token. All four pose mutation APIs were migrated. The generic Yogi editor now retains/sends pose catalogue revisions; missing/stale saves are HTTP 409, not silent overwrites. No live data, images, public publication, schema migration or unrelated Shiori files are included.

Note: the Blob `head-v1.json` is a new authoritative pointer after the first P05b write. Its public CDN cache may delay read availability; stale pointer reads deliberately fail closed. The legacy canonical Blob `yogi/poses.json` is not updated by new writes. Before deployment, exercise concurrent writes and recovery using a disposable Blob store, verify the installed `@vercel/blob` package and handle any cache lag. See `docs/YASURAGI_P05B_REVISION_SAFE_WRITES.md`. Source-only targeted checks completed; local TypeScript/build and real Blob smoke tests remain pending.

## Yasuragi P05c — Blob bootstrap/read-only preflight + isolated CAS smoke (2026-11-22, local verification pending)

After the user's successful P05b local tests/build, a fresh user ZIP was used for a scoped P05c patch. A missing Vercel head now correctly handles `BlobNotFoundError`; all other errors fail closed. First-write migration now reads only remote Blob legacy sources and stops on mismatched canonical/immutable revisions instead of silently seeding from local checkout files. Pointer reads check a second HEAD ETag. A 409 in the Yogi editor retains the current draft JSON and warns against blind overwrite. Added offline tests, a read-only live-storage diagnostic and an explicitly guarded disposable-store CAS smoke script. No production Blob calls or live updates were performed from the source ZIP. Full checks, real isolated store CAS/cache observations and production read-only preflight are **pending operator-side execution**. See `docs/YASURAGI_P05C_STORAGE_INTEGRATION.md`. P05 default-branch / history / auth checks and P06 publication remain separate.

## Yasuragi P05d — privát előzménylapozás, defaultág-gate, admin határ és P06 publikus útvonalterv (2026-11-22)

P05c helyi tesztjei és buildje az operátori napló szerint sikeresek; a csak olvasó éles Blob-preflight PASS, az elkülönített teszttároló-versenyteszt PASS eredményét a felhasználó jelezte (részletes versenynapló nélkül). A következő patch a P05d: nem választ automatikusan másik elágazást blokkolt default helyett, a privát tervezetek és jóváhagyások 30-as oldalakra lapozhatók, a legfrissebb jóváhagyás 100 fölötti előzményben sem vész el, a Yasuragi adminoldalak szerveroldali auth-gatet is kapnak. A meglévő privát tároló és publikációs kapu nem változik. A P06 követelmény: publikus `/yasuragi` katalógus -> kiválasztott gyakorlat részletei -> felhasználói indítással lejátszó; csak aktív, kiadott immutable gyakorlatokkal. **P05d nem publikál semmit, és a home Yasuragi-hivatkozása egyelőre inaktív.** Részletek: `docs/YASURAGI_P05D_INTEGRATION.md`. Source-only tesztek sikeresek; helyi typecheck/build és mobil QA még szükséges.

## Yasuragi P06 — publikus katalógus és jóváhagyott kiadások (2026-11-22)

A P05d helyi tesztjei a felhasználónál 61/61 PASS eredménnyel zárultak. A P06 forráskód-patch a 2026-11-22-i új `kincstarto-main.zip` exportból készült; helyi `npm run build` és éles deployment ellenőrzése még szükséges.

- Publikus `/yasuragi` katalógus → `/yasuragi/[practiceId]` részletek → explicit Indítás → `/yasuragi/[practiceId]/play`, 0:00-nál megállított motorral. A főoldal Yasuragi-kapcsolata a katalógusra mutat.
- A privát admin jóváhagyási kapuja és a kiadási művelet külön marad. Immutable release, privát CAS fejlécek, explicit visszavonás, jelenlegi élő könyvtári lenyomat-ellenőrzés.
- Production a külön privát `YASURAGI_PUBLICATION_BLOB_TOKEN` változó nélkül nem aktiválható; a P05c eldobható teszttárolója erre nem használható.
- Helyi P06 funkcionális tesztek: `node --experimental-strip-types --test scripts/test-yasuragi-p06.mjs`; részletek: `docs/YASURAGI_P06_PUBLIC_RELEASES.md`.
- A korábbi Yasuragi-tervezetek és pózok változatlanok; a P06 patch nem publikál semmit automatikusan. A következő kör a felhasználói regressziós/build-ellenőrzés és a külön tároló tesztje.

## Checkpoint: Shiori bibliographic metadata — 2026-12-06

Prepared against the supplied 2026-12-06 source ZIP. Pending verification in the installed local checkout; no live catalog write or deployment performed.

- Seven optional edition-level fields added to the catalog schema: `publisher`, `translator`, `original_title`, `original_year`, `edition`, `isbn` (strings), `page_count` (positive integer). Existing `year` remains a string and denotes the catalogued edition. No fallback catalog rewrite, migration or new persistence.
- Both book JSON and Unified Authoring import planners accept the new fields; omission preserves values, explicit null removes an optional field. The Startup includes machine-readable `bibliography_fields` and authoring instructions. Existing format identifiers remain v1. The admin preview displays before/after bibliography values for updated books.
- The active Könyvtárműhely (+) allows editing bibliography from a fresh Startup snapshot and prepares a one-book Result in memory; the same approved preview/apply and SHA/ETag gates are used. No old save endpoint reactivation. Book detail shows a compact publisher/year/page line and structured details; shelf search also considers publisher, translator, original title, ISBN and year. Decorative book spines/covers are unchanged.
- The full catalog research and migration of prose-embedded bibliographic information are separate editorial work against a fresh live Startup after the code is deployed. The installed ChatGPT skill is external to this ZIP; its current workflow can use the expanded Startup contract. See `docs/SHIORI_BIBLIOGRAPHY.md` for field and verification notes.

## Yasuragi ASANA-REVIEW-001 — képes katalógusexport (2026-12-06, prepared)

- A friss ZIP U07a-c Ászanaműhelyéhez csak olvasó, böngészőoldali ZIP export került. Aktuális snapshot, mindkét meglévő képslot, eredeti bájtok, hash, teljes vásznú contact sheet, alfa/méret mérés; nincs perzisztencia, publikálás, kép- vagy skillcsere.
- A forrásból hiányzó új jóváhagyott karakter/stílus/léptékreferenciák explicit `not_configured`; történeti képrevíziók és Result import még nincsenek az exportfolyamatban. Nem élő leltár.
- Ticket és korlátok: `docs/YASURAGI_ASANA_REVIEW_001_20261206.md`. Célzott tesztek a forráspéldányon, teljes TypeScript/Next build és böngészős ZIP QA a helyi checkoutban ellenőrizendő. Nincs deploy vagy live adatírás.

## Yasuragi ASANA-REVIEW-002 — Catalogue QA Workspace (2026-12-06, prepared)

- REVIEW-001 local tests, TypeScript, production build and live ZIP export succeeded per operator feedback. The first export contained 74 poses and 75 image slots; not a current live count. Commit status not independently verified.
- New admin view `?view=review`: current canonical catalogue, whole-canvas gallery, primary and existing front slots, filters, selected-image byte hash and technical observations, optional local visual comparison, five independent QA verdicts, role and remediation notes. No catalogue or asset writes.
- Local JSON review draft can be downloaded and restored only after revision/ref/byte checks. It is not the final Startup/Result import contract; no server apply or approval. Stale work can be backed up as unverified notes. Manual browser/mobile QA and full project checks remain pending. See `docs/YASURAGI_ASANA_REVIEW_002_20261206.md`.
- Workflow update: successful verification blocks now end with guarded exact-path commit, not a separate later commit; push remains separate.

## Yasuragi ASANA-REVIEW-003 — Scale & Position Editor (2026-12-06, prepared)

- REVIEW-002 operator reported all checks and browser QA successful, with local commit `7997d37` on `main` (22/22 tests, TypeScript, production build); unrelated local changes remain outside that commit. Fresh source ZIP used for REVIEW-003.
- The catalogue review detail now offers a local editor for classified illustrations with verified, measured transparent source pixels. Full-canvas contain at 100%, uniform scale and output-pixel offsets, reference overlay and margin guides, conservative clip gate, output remeasurement. No automatic scale normalization or QA pass.
- Download a separate PNG + source-linked proposal JSON ZIP; recheck source bytes and catalogue before transfer. No catalogue or Blob write, no QA inheritance, no import, no publication. Existing source asset and QA decisions remain unchanged. See `docs/YASURAGI_ASANA_REVIEW_003_20261206.md` for contract and browser acceptance. Local typecheck/build/commit and manual acceptance remain pending; external Result import and persistent corrections are next work.

## Yasuragi ASANA-REVIEW-004 — External Result preview and merge (2026-12-06, prepared)

- REVIEW-003 operator reported 27/27, full TypeScript/build and commit `190277a` on `main`; browser acceptance still not evidenced in the returned log. Fresh source ZIP used for REVIEW-004.
- Startup v1 export adds a machine-readable review contract and empty Result template. External `yasuragi.asana-review.result.v1` JSON is previewed, checked against current snapshot and original image hashes, then explicitly merged into the local QA draft; default preserves existing decisions. Export UUID is provenance, not signed proof. No server apply or publication.
- Optional uniform scale/offset proposals survive draft export/restore and initialize the existing Scale Editor; actual geometry and alpha gates stay in force. No external PNG or correction ZIP ingestion, no durable asset revision or automatic image replacement. Character master and scale calibration remain pending. Details: `docs/YASURAGI_ASANA_REVIEW_004_20261206.md`. Full local build, browser acceptance and guarded commit pending.

## Yasuragi AK03/1 — Pose family model, read-only pilot (2026-12-06, prepared)

- Source: fresh ASANA-REVIEW-004-era source ZIP and the latest supplied 74-pose editorial Startup. A separate proposal-only family registry (7 families, 15 members, 18 directional relation proposals) is resolved against one canonical pose snapshot. No PoseSchema/pose JSON/Blob write, asset or approval changes. No runtime alternatives inferred from family membership; U07 and relink routes unchanged.
- New authenticated, private GET `/api/admin/yasuragi/asanas/families` returns current names, readiness metadata, standalone IDs and explicit reference/revision diagnostics. The 72-pose source fixture lacks two work-seat relation endpoints; all IDs resolve in the 74-pose export. No new pose records are created.
- 14/14 focused tests, 25/25 U07 regression tests and isolated strict TypeScript passed; full local typecheck/build and authenticated route smoke pending. No commit/push/deploy. AK03/2 adds admin family editing with a separately designed revision-safe save workflow. Illustration work continues independently. See `docs/YASURAGI_AK03_1_POSE_FAMILY_MODEL_20261206.md`.

## Yasuragi AK03/2 — Private pose family workspace (2026-12-06, prepared)

- AK03/1 operator output confirms 39/39 tests, TypeScript, production build and local main commit `7e1f352`; authenticated endpoint smoke still unverified. Fresh source ZIP used. Unrelated illustration/other working files remain outside this ticket.
- New private `?view=families` tab in the asana workspace; large representative/member preview, individual pose links, explicit family/member/representative edits and separate typed relation edits. Existing studio, QA, image workflows and canonical pose records remain untouched.
- Proposal-only in-memory editing, strict JSON import/export, re-read and compare current pose snapshot and repo-pilot before export; missing references block export, no silent reassignment. No live family save, new persistence, runtime alternative, publication or approval. A durable revision-safe family registry is a separate implementation decision before AK03/3 integration.
- Source-only 46/46 AK03/U07 tests and isolated strict model typecheck passed. Local project typecheck/build, authenticated browser/mobile QA and guarded commit pending. See `docs/YASURAGI_AK03_2_POSE_FAMILY_WORKSPACE_20261206.md`.

## Yasuragi AK03/2b — Durable private pose family registry (2026-12-06, prepared)

- AK03/2 operator output confirms 46/46 tests, full TypeScript/build and local main commit `395d908`. Desktop screenshots show the 74-pose catalogue (7 families, 15 members, 59 standalone), family image and editor; mobile and full browser acceptance remain pending. Fresh post-AK03/2 source ZIP used.
- New private registry GET/POST at `/api/admin/yasuragi/asanas/families/registry`, separate CAS data under existing private Yasuragi token or ignored local dev file; no production local fallback. Existing `/families` GET remains the repo-pilot review. Explicit first save/ETag CAS, current pose revision + projected fingerprint, strict references, readback and conflict-safe local draft/JSON backup. Two independent stores do not share an atomic transaction; review resolves current references on every read. No server revision history. No pose/image/approval/playback/publication mutation.
- 12 new focused tests (local temp files and fake CAS; not live Blob), 46 regression tests, isolated strict core TypeScript. Full local typecheck/build, authenticated save/readback and mobile check still needed. Details: `docs/YASURAGI_AK03_2B_POSE_FAMILY_REGISTRY_20261206.md`. Next: catalogue-wide editorial grouping before AK03/3. No live write or deployment performed.

## Yasuragi AK03/3 — Family-aware private v2 hold editor (2026-12-06, prepared)

- AK03/2b operator log confirms 58/58 tests, full TypeScript/build and local main commit `474b507`; user reports the complete 12/29/45/57 catalogue family proposal saved. The supplied post-AK03/2b source ZIP is the implementation source; no independent live registry read was performed by the assistant.
- New admin-only GET `/api/admin/yasuragi/practices/v2/pose-families`: saved registry plus one current canonical pose snapshot, safe preview projection. No pilot suggestions before a save; unavailable/missing members cannot be newly selected. Explicit per-hold `alternatives` editing, optional scoped M cues, removal/swap guards, existing undo/redo and immutable preview/save flow. No registry/pose edits, auto-substitution, schema, player, publication or authoring-kit change.
- Source-only 229 focused/regression tests, isolated strict TypeScript for core, syntax transpile for UI/route, offline full catalogue references verified. Full local TypeScript/build and authenticated desktop/mobile acceptance pending. Existing runtime shares T/E/timing/exit and does not replay expired M on pose switch; separate choice route for incompatible variants. AK03/4 remains the safe runtime variation UX and availability work. See `docs/YASURAGI_AK03_3_FAMILY_PRACTICE_EDITOR_20261206.md`.


## Yasuragi AK03/4 — Guided private hold variation switch (2026-12-06, prepared)

- AK03/3 operator log confirms 229/229 tests, full TypeScript/build and local main commit `9feb034`. Fresh post-AK03/3 source ZIP used. The existing saved family registry is user-reported; no live storage read or mutation performed.
- Private v2 preview: authored hold IDs only, thumbnail rail with actual current image; snapshot readiness and browser image gates, paused explicit switch, source exit and target setup/entry/pain copy, confirm/cancel, independent pause reason. Original node/route/clocks and cue history retained; expired M never replays. Existing ordered sequence substitutions remain separate. Shared T/E/timing/exit must be compatible; separate choice route when not. No schema, catalogue, registry, v1, skill or publication change.
- Source-only 284/284 tests (11 new, 273 regression), isolated strict TypeScript and TSX syntax checks. Full local typecheck/build and authenticated private preview, desktop/mobile/PiP acceptance pending. See `docs/YASURAGI_AK03_4_GUIDED_HOLD_SWITCH_20261206.md`. AK03 implementation handoff ready, not runtime acceptance or release approval.

## Shiori Classic Cloth Borítóműhely v1 — SHIORI-COVER-01–04 (2026-12-06, local checkout)

- Separate, default-off private cover registry and live export ledger; strict Startup/Result contract, chunked upload, server composition, explicit preflight/import/approval/activation and guarded public active image delivery are implemented in the local checkout.
- The existing Shiori editor, shelf and reading-state flows remain; the single admin plus dialog has a Borítóműhely tab. No production flag, data, deployment, commit or push was changed by this round.
- Architecture, routes, limits and production preflight: `docs/SHIORI_COVER_STUDIO_V1.md`. Local test/build evidence and browser QA limits belong to this round's final report, not a production acceptance claim.

### SHIORI-COVER-04A — stabilizációs patch (helyi ellenőrzés szükséges)

- Blob hiánykezelés, determinisztikus írás és friss ETag ellenőrzés; chunk/session CAS és preflight visszaállítás; kliens helyreállítás és pontosított runbook.
- A v1 sémák, style-spec, referencia és feature flag változatlan. Az adapter- és recovery-tesztek, build és böngészős QA lokális ellenőrzése szükséges; production elfogadás még nincs.

## Yasuragi AK03/5 — GPT-first JSON authoring context (2026-12-06, prepared)

- AK03/4 local install verified by operator log (`e013992`, 284/284, build); complete preconfigured JSON preview accepted by operator feedback. No claim of separate mobile or mini-player acceptance.
- Private v2 Authoring Kit now exports the current canonical editorial pose fields, saved family proposal/reference diagnostics and the same hold-switch readiness predicate as the player. Existing v2 practice/unified contracts, pose IDs, registry writes, runtime behavior and public release boundaries stay unchanged. Explicit alternatives and scoped M cues are authored in JSON; incompatible T/E/timing/exit requirements use separate authored choice branches.
- Import preflight reports `HOLD_SWITCH_UNAVAILABLE` for unavailable guided variants on available routes, without changing private draft save semantics. Source-only 315/315 tests, 5 TS/TSX syntax checks and historical 74-pose fixture simulation passed. Full installed TypeScript/build and live Kit export remain operator-side. No skill or live record edits. Next: fresh Kit and authoring skill alignment. See `docs/YASURAGI_AK03_5_JSON_FIRST_AUTHORING_20261206.md`.

- Compatibility rebase: preserved the latest Shiori Cover Studio 01-04/04A handoff entries byte for byte; the eight other AK03/5 patch files are unchanged. Re-ran the 315 source-only tests against the merged fresh snapshot, all passed. Installed dependencies, full local build and live checks remain operator-side.

## Yasuragi ASANA-REVIEW-005 — Persistent private QA (2026-12-06, prepared)

- Fresh source ZIP after AK03/5; previous ASANA-REVIEW-004 commit `24b19b3` and successful Chair Result-to-Scale preview were operator-reported. Preserve the existing manual one-at-a-time image swap; no new candidate asset system.
- Private QA registry GET/POST, explicit CAS save, automatic reload and per-slot ref/hash reconciliation; historical v1 draft migration, inactive changed slots, unavailable images separately blocked. New Startup `catalogue/qa-review.json` reflects saved QA and actual exported image bytes. Old Result v1 remains valid; no scale apply, publication or canonical pose mutation. Browser verifies image bytes; API validates revision/refs/contract only, so future apply must independently verify bytes. Existing separate private Blob token/ignored dev directory; no production fallback.
- 53/53 source-only tests, isolated strict TypeScript with projected Pose and UI/route syntax checks; historical 75/75 draft entries and six scale proposals reconciled against original ZIP offline. Full installed TypeScript/build, private save/reload, desktop/mobile and export acceptance pending. See `docs/YASURAGI_ASANA_REVIEW_005_PERSISTENT_QA_20261206.md`. Next: JSON scale/publication apply, then UI simplification; no live writes performed.

## Yasuragi ASANA-REVIEW-006 — Unified Result Apply (2026-12-06, prepared)

- REVIEW-005 operator reported 373/373 tests, full TypeScript/build and commit `5a143ff` on `main`; private QA browser save/reload not evidenced. New fresh source ZIP used. Keep manual PNG replacement.
- Add bounded proposal-only Apply Result JSON and Startup template/contract, independent server-side exact source/QA checks, actual RGBA scale preview and explicit approval. One canonical raw catalogue CAS; retain previous assets and existing publication flags for geometric corrections; no QA inheritance. Separate publish operation requires existing professional validation, verified content/image and all five saved QA passes on the current revision, plus human confirmation. No scale+publish on same pose, no auto approval, no private QA mutation by apply.
- 385/385 source-only tests (12 new, local Sharp 0.34.1 vs pinned 0.35.6); all six historic scale proposals rendered on actual original bytes, isolated strict TypeScript and syntax checks passed. Full installed TypeScript/build and authenticated apply acceptance pending. See `docs/YASURAGI_ASANA_REVIEW_006_UNIFIED_RESULT_APPLY_20261206.md`. Next: 007 UI simplification; no live data changes by assistant.

## Yasuragi ASANA-REVIEW-007 — GPT-first illustration UI (2026-12-06, prepared)

- Operator reported 006 commit `79099a9`, 385/385 tests, pinned Sharp 0.35.6 and full TypeScript/build. Live private QA save/reload and authenticated apply still unverified.
- One GPT képes munkamenet (`?view=review`), full Startup exporter only there, optional reference folded, single schema-routed JSON import for the existing audit, Apply and historical QA formats. Separate explicit merge/save/confirm gates preserved; manual gallery/QA/scale and backup tools folded, original PNG editor unchanged. No schema/API/storage changes or live writes. 389/389 source-only tests (50 files), five TS/TSX syntax checks and isolated strict router TS. Local installed build and desktop/mobile acceptance pending. See `docs/YASURAGI_ASANA_REVIEW_007_UI_SIMPLIFICATION_20261206.md`. Planned final UI ticket; next actual workflow acceptance and visual character/scale calibration, not speculative additional architecture.

## Shiori COVER-05 — Living Cloth v2 + direct intake (prepared 2026-12-06)

- Source: fresh `kincstarto-main.zip` after the 01–04A local commit; Living Cloth v2 visual brief. Independent versioned style/spec/schema; v1 resource bytes and tested renderer outputs preserved. New standalone Startup JSON and same-ledger ZIP retrieval, optional direct PNG + JSON transport through existing authenticated chunks/preflight/CAS. V2 renderer preserves master canvas, deterministic title/mark, controlled contrast correction in composed derivative only; active v2 spines use family palette, fallback/v1 unchanged. No production config/data, catalogue, dependency or skill changes.
- Source-only verification: 12 focused renderer/core/transport tests passed; JSON schemas and isolated strict types passed; static/regression 169 passed, 1 skipped, 3 prior visual assertions reproduced on original source. New full workflow integration tests, local full tsc/lint/build and browser/mobile QA pending. See `docs/SHIORI_COVER_STUDIO_V2.md`. Do not mark the visual pilot or production readiness as accepted. Next: guarded local install and one-book test, then aligned Art Studio/technical authoring and eight-book art pilot.

## Yasuragi AK07/1 — Readable player layout (2026-12-07, prepared)

- Fresh source ZIP after the first real v2 demo. Operator reports the practice played through successfully, with decision-copy overlap, clipped compact exit copy, recurring initial T, missing attention sound and difficult transitions. This is a private rehearsal, not professional or publication approval.
- Layout-only first polish: intrinsic decision/copy tracks, flexible image space, bounded scroll fallback, wrapping compact variant labels, keyboard reachability and semantic scroll reset. Single session/clock, existing compact info reader, runtime/contract, art, Tamayura and release gates unchanged. 320/320 source-only Node tests (5 new), TSX syntax and 228/228 isolated Chromium geometry/reachability checks using real demo copy, fixture markup and placeholder images. Full installed TypeScript/build and actual desktop/mobile/PiP acceptance pending. See `docs/YASURAGI_AK07_1_READABLE_PLAYER_LAYOUT_20261207.md`. Next AK07/2 sound; AK07/3 continuous T/M; AK07/4 guided illustrated transitions; AK07/5 authoring alignment and same demo retest.

### SHIORI-COVER-06 — local candidate

Single-book PNG-only workshop (server-issued ledger + client-derived direct manifest), admin-only room preview, larger Living typography, edition display credit, explicit translator role, official Hanko and flatter 2:3 presentation. Existing batch paths and explicit server gates retained. Eva Wong display rule is restricted to the known Hungarian edition; original author unchanged. A fresh preflight of the original pilot PNG is required because its Living cover input hash changes. See docs/SHIORI_COVER_STUDIO_V2.md. Installed build and browser acceptance remain operator-side; no live writes or deployment.

### SHIORI-COVER-07 — local candidate

Prepared against the source snapshot after local COVER-06 commit `059ce49`. Artwork-preserving Living Cloth rendering, separate title/credit contrast guidance, manual/auto ink, optional wash, compact artwork-first workshop and a smaller default painting brief. Backward-compatible direct manifest option and revision identity; no catalogue, storage, publication or skill changes. See `docs/SHIORI_COVER_STUDIO_V2.md`. Full installed test/build and desktop/mobile browser acceptance remain operator-side. Re-render the original pilot PNG; old preflights/revisions stay immutable.

### SHIORI-COVER-08 — illustration-first local candidate

Operator confirmed COVER-07 R2 commit `135a91c`. New v3 single-illustration source and Shiori-composed cloth/typography/Hanko; integer scale, alignment, palette and ink are independent revision inputs. Wider 4:5 pilot front and restored mobile page edges; existing authenticated transport, explicit gates and v1/v2 paths preserved. No new dependencies, skill changes, production writes or migration. See `docs/SHIORI_COVER_STUDIO_V3.md`. Installed integration/build and real desktop/mobile acceptance remain pending; do not activate the synthetic QA illustration.

## Yasuragi AK07/2 — Attention audio (2026-12-07, prepared)

- AK07/1 operator log: 320/320, full TypeScript/build, local main commit `1e50f6d`. Fresh source snapshot includes subsequent parallel changes; four AK07/1 non-HANDOFF files match. No browser acceptance inferred from build.
- One opt-in session on the existing Tamayura audio sprite; gesture-bound start/silent resume, committed boundary cue mapping, one owner across full/mini, mute, failure notice, pause/abort/disposal. Original meditation opening/repeat/resume behavior retained. No practice/schema/catalogue/media/persistence/publication changes. M-specific attention authoring deferred to AK07/3.
- 331/331 source-only tests (11 new), isolated strict TypeScript and 3 TS/TSX syntax checks, 64 isolated Chromium header geometry checks. Actual media-element smoke blocked by local browser navigation policy; source ZIP omits the sprite. Installed full TypeScript/build, real audio (especially iPhone), Tamayura and desktop/mobile/PiP acceptance pending. See `docs/YASURAGI_AK07_2_ATTENTION_AUDIO_20261207.md`. No live writes/push/deploy.

## Yasuragi AK07/3 — Continuous T/M guidance (2026-12-07, prepared)

- AK07/2 operator log: 331/331, installed TypeScript/build, local main commit `318acb4`; sprite exists (999140 bytes). Fresh ZIP matches AK07/2 files modulo line endings. Actual listening QA remains open.
- Additive v2 `guidance.tFollowups` (persistent local-time T updates) and optional `cues[].attentionSound` boolean, strict bounded validator, current T after M, one marked-M cue on actual committed visibility (boundary cues take priority), no replay or old-draft migration. Exported Kit `guidanceContract`, optional T/M editor controls and semantic reader identity. Existing routes, timings, mandatory exit, Tamayura engine, private storage and release gates unchanged.
- Source-only 386/386 tests (14 new, 331 prior, 41 related), isolated strict TypeScript, seven TS/TSX syntax checks and 60 isolated Chromium inspector checks. Previous real demo valid and unchanged; separate one-minute technical test JSON. Installed full tsc/build and actual import/audio/mobile/mini acceptance pending. See `docs/YASURAGI_AK07_3_CONTINUOUS_GUIDANCE_20261207.md`. Next: AK07/4 illustrated stepwise transitions; AK07/5 updated authoring skill and real demo. No live writes/push/deploy.

## Yasuragi AK07/4 — Illustrated confirmation-gated exit guidance (2026-12-07, prepared)

- Operator accepted AK07/3; fresh source ZIP contains all twelve AK07/3 patch files byte-identically. No new commit identifier or installed-build log inferred. Additive `timing.exit.steps` on self-paced units; each authored step has an ID, minimum duration, one or two ordered pose images and independent full/mini copy. Legacy timed exits and hold switches unchanged. Explicit confirmation after minimum reading time; no automatic step skip, no queued catch-up, one existing bowl cue per step. Image loading/failure gates the step in the browser. Clock estimates exclude additional confirmation wait.
- Strict validator and dependency inventory include every active exit-step image. Kit `transitionContract` documents the new grammar. Private simulator and visual editor support the imported steps; text and time can be refined without hand-authoring the structure. Existing private save/review and release gates unchanged. No media, catalogue records, Tamayura engine, new dependencies or live data changes.
- 398/398 source-only tests (12 new), isolated strict TypeScript and TSX syntax, 360 isolated Chromium layout/reachability assertions with placeholder imagery. Separate technical test draft: 6/7/8-second minimum steps, explicit confirmation, 60–72 seconds authored clock plus waiting. Full installed TypeScript/build, actual image/audio playback and mobile/PiP acceptance remain operator-side. See `docs/YASURAGI_AK07_4_GUIDED_EXIT_20261207.md`. Next: AK07/5 skill alignment and real demo revision. No push/deploy.

## Shiori COVER-09 — Editorial Paper Collage (prepared 2026-12-07)

- Operator reported COVER-08 R2 committed locally after successful 50 cover + 163 regression tests and build. Fresh source ZIP checked: all 12 existing non-HANDOFF target files match the original COVER-09 base exactly; the new test path is absent. Parallel Yasuragi AK07/2–4 handoff entries preserved. Verify affected Git blobs on local checkout. No claim of live repository inspection.
- New single-book v3 editorial title preset (optional `titleLayout: editorial`, optional integer `emphasisWord`), large stepped oblique title, separate adaptive paper accents, woven cloth, official Hanko, untouched standalone collage. Omitted fields preserve prior centered renderer and identity. New editor sessions default to editorial, old sessions/revisions stay unchanged. Natural linen shared across v3 families only; no v1/v2 schema changes. Unknown author remains omitted from cover typography and is omitted on v3 spines; verified translation credit remains separate.
- Existing authenticated direct intake, source reuse, immutable revisions, approval/activation and public display remain. No automatic migration, catalogue edit, skill change, push or deploy. Source-only targeted tests and real artwork render; installed dependencies and full local build/browser acceptance remain required.

## Shiori Curated Library CL03B — mobile cover shelf (prepared 2026-12-08)

- Fresh source ZIP contains COVER-09. Mobile default becomes a two-column front-cover shelf with wooden ledges, lazy active thumbnails, aspect-preserving placement and independent fallback per book. The previous horizontal spines remain available via a view switch; desktop, catalogue filters, details, admin-only preview and approval lifecycle remain unchanged. The existing public thumbnail endpoint is reused; no new storage or route.
- CL02 finished-front intake and desktop gallery remain separate follow-up tickets. No migration or asset activation. The ZIP is dependency-free; run local TypeScript, lint, build and the cover/visual test suites before committing, then verify both mobile modes at <=420px in the real application. The source checks do not substitute for runtime acceptance.

## Shiori Curated Library CL02 — finished front intake (prepared 2026-12-08)

- Operator log confirms CL03B local commit `914a750`, 56 cover and 33 regression tests passed, three historical visual failures verified, production build successful. Unrelated local changes were excluded; no push/deploy. Mobile visual acceptance remains open. Fresh source ZIP used for this patch.
- Additive `shiori-cover-curated-v1` / F source type, one-book authenticated Startup/direct intake through existing storage, revision, preflight, explicit import, approval and activation gates. Complete opaque portrait PNG with 3:5–5:6 ratio, source retained byte-for-byte; no crop, title rendering or recoloring. Explicit editorial verification of credits and Hanko; add official Hanko to reserved corner or retain a verified embedded seal. All eight spine colors independent of front. Existing B/D and legacy contracts remain available and unchanged. New workshop sessions default to ready-made front; no automatic migration or activation.
- Desktop front display contains original ratio and aligns to shelf; mobile uses existing CL03B thumbnail grid. 59/59 executable targeted tests passed before final small guard refinements; isolated strict TS and syntax checks, schemas validated. Three pre-existing visual failures reproduced unchanged. New full lifecycle integration test requires installed dependencies; complete local tests, lint, build and browser QA are required. No new dependencies, no catalogue or live data edits, no push/deploy.

## KCL-01 — helyi implementáció megkezdve (2026-12-08)

- A jóváhagyott KCL-01 ticket alapján a checkoutban egy Shiori borítószelet készült: az aktív borító láthatósága a megjelenített és kiadási mezőkhöz kötött; az új revízió ezt az azonosságot az ID-jába foglalja, a történeti aktív revíziók hiteles exportledgerét csak olvasáskor használjuk. Az import frissességi kapuja nem lazult. Az egykönyves műhely vágólapról is fogad PNG-t.
- Célzott core 5/5, három workflow tesztfájl 18/18, helyi TypeScript és production build sikeres. Valódi böngészős/vágólap/mobil elfogadás még nincs. M01, M03–M05 és a teljes M06 nincs kész; éles leltár, migráció, pilot, Git-kiadás és deploy nem történt.
- Pontos módosított fájlok, státuszok és folytatási lépések: `docs/KCL01_IMPLEMENTATION_LOG.md`. A nem KCL-hez tartozó checkout-módosítások érintetlenek maradtak. Kódcommit/push nem történt.

## KCL-01 — hibrid ZIP-patch P01–P02/A (előkészítve, 2026-12-09)

- A 16:19-es KCL-01 állapot után a közös Startup ZIP és a Shiori feladatspecifikus authoring első szelete készült elő. Helyi mentett feladat, natív Startup/Result, kijelölt rekordok, natív preview/CAS, a könyvadatlapból indítható kontextus. Nincs új központi műhely, kiadási vagy migrációs engedély. A 06. kör meglévő komponensei megmaradtak.
- Forrás-only tesztek 9/9, TS/TSX szintaxis 12/12; telepített ZIP/ledger fixture, TypeScript, build és hitelesített böngészős próba helyben még szükséges. A patch nem jelent teljes M01 vagy M02 elfogadást. Aktuális folytatási pont: `docs/KCL01_IMPLEMENTATION_LOG.md`; használat: `docs/KCL01_LOCAL_RUNBOOK.md`.

## KCL-01 — hibrid ZIP-patch P02/B (előkészítve, 2026-12-09)

- A felhasználói PowerShell eredmény igazolja a P01–P02/A alkalmazását: 9/9 core, 2/2 ZIP/workspace, TypeScript és production build 43/43 sikeres. A friss ZIP-ben mind a 18 patchfájl egyezik. Böngészős próba nyitott.
- Helyi Shiori szelektív import: natív teljes Result ellenőrzés után mező/rekord/kulcs kijelölés, új előnézet és függőségvalidáció, borítóállapot újraszámítása, előnézeti hash és CAS. 15/15 forrás-only teszt; a valós sémás fixture, typecheck és build helyben futtatandó. P02/B még nem elfogadott. További sorrend és nyitott kapuk: `docs/KCL01_IMPLEMENTATION_LOG.md`.

## KCL-01 — hibrid ZIP-patch P02/C (előkészítve, 2026-12-09)

- P02/B alkalmazása igazolt: 18/18 helyi teszt, TypeScript és production build 43/43 sikeres. P02/C: CL02/v3 egykönyves külső Startup ZIP, eredeti natív ledger és PNG-visszaút, valamint katalógus-CAS-ba foglalt feladatlezárási nyugta. Legacy natív utak megmaradnak.
- 29/29 forrás/core és 5/5 direct transport sikeres; teljes telepített ZIP/CAS/render fixture, TypeScript, build és mobil/desktop böngészős ellenőrzés helyben szükséges. A P02/C alkalmazása még nem igazolt. Következő P03–P04 Yasuragi, lásd `docs/KCL01_IMPLEMENTATION_LOG.md`. Nincs éles művelet vagy Git-írás.

## KCL-01 — hibrid ZIP-patch P03/A (előkészítve, 2026-12-09)

- P02/C alkalmazása igazolt: 46/46 helyi teszt, TypeScript, production build 43/43. Shiori valós pilot nyitott.
- Yasuragi: egy aktív munkanézet, új/átdolgozási feladat, mentett natív Startup ZIP és összehasonlítási kontextus. 23/23 célzott forrásteszt, 7/7 TS/TSX szintaxis. Három régi statikus teszt a baseline-on is hibás; az új telepített ZIP/workspace fixture és a teljes build még helyi ellenőrzést igényel. A Result szerveroldali feladathatára, családregiszter helyi integrációja és a teljes P03/P04 munkamenet nyitott. Részletek: `docs/KCL01_IMPLEMENTATION_LOG.md`. Nincs Git-írás vagy éles művelet.

## KCL-01 — hibrid ZIP-patch P03/B (előkészítve, 2026-12-09)

- P03/A alkalmazása igazolt: 27/27 helyi teszt, TypeScript és production build 43/43. A P03/B a mentett Startup szerveroldali Result-határát, helyi GPT-projekttárolót és az opcionális hash-kötött projektkontextust adja hozzá. Natív szerződések, privát draft, CAS és külön elfogadási kapuk megmaradnak.
- 52/52 célzott core és forrásteszt sikeres; helyi workspace/ZIP regresszió, TypeScript/build és hitelesített böngészős próba nyitott. Nem többfájlos tranzakció vagy teljes éles leltár. Részletek és egyetlen folytatási pont: `docs/KCL01_IMPLEMENTATION_LOG.md`. Nincs Git-írás vagy éles művelet.

## KCL-01 — hibrid ZIP-patch P03/C (előkészítve, 2026-12-09)

- P03/B alkalmazása igazolt: 57/57 helyi teszt, TypeScript és production build 43/43. A P03/C mentett tervezethez kötött függőségpanelt, ászana/eszköz visszautat, privát borítópanel Ctrl+V átvételt és csak olvasható borító Startup ZIP-et ad. Natív szerződések és elfogadási kapuk változatlanok.
- 68/68 célzott core és forrásteszt, 9/9 TS/TSX szintaxis. Helyi ZIP/workspace regresszió, TypeScript/build, hitelesített böngészős próba nyitott. Nem teljes eszközszerkesztés vagy mentett borítóledger. Következő P04, részletek: `docs/KCL01_IMPLEMENTATION_LOG.md`. Nincs Git-írás vagy éles művelet.


## KCL-01 — hibrid ZIP-patch P04/A (előkészítve, 2026-12-09)

- P03/C alkalmazása igazolt: 75/75 helyi teszt, TypeScript és production build 43/43. A P04/A kijelölt ászana vagy új variáció natív mentett Startup ZIP feladatait, kötött Result-határát, valamint a család- és kép-QA-regiszter helyi workspace CAS adapterét vezeti be. A natív sémák és kapuk megmaradnak.
- 48/48 core + 1/1 családregiszter fixture sikeres; teljes ZIP/workspace, TypeScript és build helyben, böngészős próba nyitott. A korábbi privát regiszterek igazolt migrációja C02. P04/B–C, P05–P07, C01–C04 és teljes termékelfogadás nyitott. Egyetlen aktuális folytatási pont: `docs/KCL01_IMPLEMENTATION_LOG.md`. Nincs staging/commit/push/éles írás.

## KCL-01 — hibrid ZIP-patch P04/B (előkészítve, 2026-12-09)

- P04/A alkalmazása igazolt: 53/53 helyi teszt, TypeScript, production build 43/43; a 17 patchfájl egyezik. P04/B: kijelölt ászana képi Startup/QA, natív manifest, célzott képslot és Result hatókör, kontextusos visszaút. Helyi képek felismerése, helyi korrekció, legacy publikáció tiltása helyi módban, opcionális teljes katalógusrevízió képcserénél.
- 51/51 célzott core és natív regresszió sikeres, a telepített sharp/zod fixture, natív apply regresszió, TypeScript/build és mobil/desktop próba helyben szükséges. Nem szerveroldali képi ledger vagy teljes C01 elfogadási korrekció. P04/C Eszköztár következik. Aktuális folytatási pont: `docs/KCL01_IMPLEMENTATION_LOG.md`. Nincs staging/commit/push/éles írás.


## KCL-01 — hibrid ZIP-patch P04/C (előkészítve, 2026-12-10)

- P04/B alkalmazása igazolt: 69/69 helyi teszt, TypeScript, production build 43/43; 17 patchfájl egyezik. P04/C: rekordközpontú, szerkeszthető helyi Eszköztár a 12/8 stabil EQ01 kulcspolitikával; címke, használat, szerkesztői család, változatok, feltételes helyettesítések; egyrekordos Startup ZIP, új külön eszköz-Result, szerveroldali előnézet és CAS, kép/clipboard átvétel. Mindkét natív authoring policy a helyi szöveges katalógust olvassa. Kiadás és normál lejátszó képforrása változatlan; a projekció/proveniencia/runtime integráció nyitott C01/C02/C04.
- 30/30 core és 2/2 külső CAS fixture, 8/8 TS/TSX szintaxis sikeres. Kép/ZIP fixture, typecheck/build és böngészős ellenőrzés helyben szükséges. P05 Kaori következik. Aktuális folytatási pont: `docs/KCL01_IMPLEMENTATION_LOG.md`. Nincs staging/commit/push/éles írás.


## KCL-01 — hibrid ZIP-patch P05/A (előkészítve, 2026-12-10)

- P04/C alkalmazása igazolt: 35/35 helyi teszt, TypeScript, production build 43/43; 15 patchfájl egyezik. P05/A: Kaori rekordközpontú katalógus, keresés, natív tea/profil részletek, mentett célzott Startup ZIP, natív Result szerveroldali feladathatára, feladathoz kötött előnézet-HMAC és tényleges meződiff. A natív CAS, mentési szándék, szakmai kapuk és backup megmarad. 22/22 core és natív regresszió, 7/7 TS/TSX szintaktika; teljes workspace ZIP/HMAC/CAS fixture, TypeScript/build és böngészős próba helyben nyitott. P05/B konkrét privát elkészítési próba következik. P06/P07 és C01–C04 nyitott, nincs staging/commit/push/éles írás. Aktuális napló: `docs/KCL01_IMPLEMENTATION_LOG.md`.


## KCL-01 — hibrid ZIP-patch P05/B (előkészítve, 2026-12-10)

- P05/A alkalmazása igazolt: 26/26 helyi teszt, TypeScript, production build 43/43, mind a 13 patchfájl egyezik. P05/B: pontos mentett tea/profil/revízióhoz kötött hitelesített helyi próba a natív `Preparation` komponenssel, grammos és dokumentált konyhai nézet, eredeti rekordhoz visszatérés, szerkesztői/elfogadott összeállítás megkülönböztetése. Nem elfogadott vagy szakmai ellenőrzést igénylő adat csak száraz próba; nincs írás vagy elfogadási nyugta. 27/27 core/natív regresszió, 5/5 szintaktika; teljes workspace fixture, TypeScript/build és böngésző helyben nyitott. P06 read-only Kiadáskezelő UX következik, C01–C04 és P07 továbbra is nyitott. Aktuális napló: `docs/KCL01_IMPLEMENTATION_LOG.md`. Nincs staging/commit/push/éles írás.


## KCL-01 — P05/B-HF1 (előkészítve, 2026-12-10)

- P05/B helyi alkalmazása igazolt, 12/12 patchfájl egyezik, 27/27 core + 5/5 workspace teszt sikeres. A TypeScript TS2322 hibával megállt (`KaoriAdmin.tsx:127`), build nem futott. HF1: a Result elvetése gomb `Boolean(source)` feltétele a közvetlen `unknown` helyett, a bemenet típusa és natív kapuk változatlanok; célzott regresszió. Új helyi typecheck/build szükséges, böngészős elfogadás nyitott. P06 csak sikeres ellenőrzés után következik. Aktuális napló: `docs/KCL01_IMPLEMENTATION_LOG.md`. Nincs staging/commit/push/éles írás.


## KCL-01 — hibrid ZIP-patch P06 (előkészítve, 2026-12-10)

- P05/B-HF1 helyi alkalmazása igazolt: 33/33 teszt, teljes TypeScript és production build 43/43, mind a 4 HF1 fájl egyezik. P06: hárommodulos, csak olvasható Kiadáskezelő, elfogadott és kizárt tartalom, natív kapuk tényleges okai, helyi repo-bázis eltérései, teljes projekció és jelölt fájldiff, helyi Git-index/munkafa/cache-elt upstream elkülönítve. Távoli és telepített állapot nem ellenőrzött. 12/12 célzott core/Git/Shiori-diff sikeres, a teljes hárommodulos fixture, TypeScript/build és böngészős próba helyben nyitott. C01–C04 konszolidált integrációs átadó és P07 valós pilotok következnek. A natív projekciós readiness, allowlist és Git-műveletek kapui nem lazultak. Nincs staging/commit/push/éles írás vagy forrásváltás. Aktuális napló: `docs/KCL01_IMPLEMENTATION_LOG.md`.
