import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { isAdminRequest } from "@/lib/adminAuth";
import { kclLocalRoot } from "@/lib/kclWorkspace";
import { reviewKclShiori } from "@/lib/kclShioriProjection";
import { projectKclKaori } from "@/lib/kclKaoriProjection";
import { projectKclYasuragi } from "@/lib/kclYasuragiProjection";
import { readRepoKaori } from "@/lib/kclKaoriRepo";
import { listRepoKclV2Practices } from "@/lib/kclYasuragiRepo";
import { parsePublicKaori } from "@/features/kaori/lib/public";
import { listPracticeV2Drafts } from "@/features/yasuragi/lib/practice-v2-draft-store";
import { freezeKclCandidate, type KclModuleProjection, type KclModule } from "@/lib/kclReleaseCandidate";
import { requestedKclModules } from "@/lib/kclReleaseSelection";
import { frozenFileSummary, releaseFileSummary, releaseModuleLabels, releaseModuleLinks, releaseRecordChanges, releaseSize, type ReleaseChange } from "@/lib/kclReleaseOverview";
import { readKclPoseCatalogue } from "@/lib/kclYasuragiCatalogue";
import { listKclReleaseHistory } from "@/lib/kclReleaseJournal";
import { localPoseSummary, moduleReleaseStatus, releaseStateLabel, releaseModuleName } from "@/lib/kclReleaseUx";
import { readKclGitOverview } from "@/lib/kclReleaseGitOverview";
import KclReleaseFreeze from "../kcl-release/KclReleaseFreeze";
import KclReleasePreviewForm from "../kcl-release/KclReleasePreviewForm";
import KclReleaseJournalControls from "../kcl-release/KclReleaseJournalControls";
import styles from "../kcl-release/release.module.css";
import { cloudDraftsEnabled } from "@/features/yasuragi/lib/kcl02-cloud-drafts";
import KclCloudTransferPanel from "./KclCloudTransferPanel";
import KclCloudCleanupPanel from "./KclCloudCleanupPanel";

export const metadata: Metadata = { title: "Kiadáskezelő · Kincstartó", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";
type Props = { searchParams: Promise<{ modules?: string | string[]; submitted?: string | string[]; candidateSha?: string | string[] }> };
const modules = ["shiori", "yasuragi", "kaori"] as const;
const changeLabels = { added: "Új", removed: "Eltávolított", changed: "Módosult" } as const;
const fileLabels = { add: "Új", modify: "Módosul", same: "Változatlan" } as const;

function RecordChanges({ changes }: { changes: ReleaseChange[] | null }) {
  if (changes === null) return <p className={styles.muted}>Nincs olvasható, ellenőrzött helyi repo-összehasonlítási alap. Ez nem igazolja, hogy az éles katalógus üres.</p>;
  if (!changes.length) return <p>Nincs rekordeltérés az olvasott helyi repo-állományhoz képest.</p>;
  return <ul className={styles.rows}>{changes.map(row => <li key={`${row.kind}:${row.id}`}><span className={styles.change}>{changeLabels[row.change]} · {row.kind}</span><strong>{row.label}</strong><small>{row.id}</small></li>)}</ul>;
}
function ProjectionFiles({ projection }: { projection: { files: KclModuleProjection["files"] } | null }) {
  if (!projection) return <p className={styles.muted}>A teljes projekció jelenleg nem áll rendelkezésre.</p>;
  const stats = releaseFileSummary(projection.files);
  return <details><summary>Projekció tartalma · {stats.count} fájl · {releaseSize(stats.bytes)}</summary><p className={styles.muted}>A teljes modul helyi projekciója, nem a kiadási diff és nem engedélyezett kiadás.</p><ul className={styles.rows}>{projection.files.map(file => <li key={file.path}><code>{file.path}</code><small>{releaseSize(file.bytes.byteLength)} · SHA {file.sha256.slice(0,12)}</small></li>)}</ul></details>;
}
function ModuleCard({ module, ready, reasons, children, requested, overview, readable, empty, needsReview = false }: { module: KclModule; ready: boolean; reasons: string[]; children: ReactNode; requested: boolean; overview: ReactNode; readable: boolean; empty: boolean; needsReview?: boolean }) {
  const status = moduleReleaseStatus(ready, readable, empty, needsReview);
  return <article className={styles.module}>
    <div className={styles.moduleRow}>
      <div className={styles.moduleHeading}><h3>{releaseModuleLabels[module]}</h3><span className={ready ? styles.ready : styles.blocked}>{status.label}</span></div>
      <div className={styles.collectionOverview}>{overview}</div>
      <div className={styles.moduleActions}>
        {ready && <label className={styles.pick}><input type="checkbox" name="modules" value={module} defaultChecked={ready && requested} disabled={!ready} />Kiválasztom</label>}
        <Link className={styles.workshop} href={releaseModuleLinks[module]}>Műhely →</Link>
      </div>
    </div>
    <details className={styles.diagnostic}><summary>Részletek</summary>
      <p className={styles.moduleMessage}>{status.message}</p>
      {reasons.length > 0 && <ul className={styles.reasons}>{reasons.map(reason => <li key={reason}>{reason}</li>)}</ul>}
      {children}
    </details>
  </article>;
}

/** Protected read-only release preview. No Git write, commit, push, or source switch. */
export default async function KclReleasePage({ searchParams }: Props) {
  if (!(await isAdminRequest())) redirect("/login");
  let root: string | null = null;
  try { root = kclLocalRoot(); } catch { /* Production and invalid configurations remain closed. */ }
  if (!root) return <main className={styles.page}><Link href="/admin">← Admin</Link><h1>Kiadáskezelő</h1>
    {cloudDraftsEnabled() ? <><KclCloudTransferPanel mode="cloud" /><KclCloudCleanupPanel mode="cloud" /></> : <p>A Kiadáskezelő a helyi műhelyből használható. Indítsd a Kincstartót a helyi munkatárat megnyitó indítóval.</p>}
  </main>;
  const repo = process.cwd();
  const query = await searchParams;
  const journalCandidate = typeof query.candidateSha === "string" && /^[a-f0-9]{64}$/.test(query.candidateSha) ? query.candidateSha : null;
  // Resume a saved release without rebuilding all three module projections on every visit.
  if (journalCandidate) return <main className={styles.page}>
    <Link href="/admin">← Admin főmenü</Link>
    <header><h1>Kiadáskezelő</h1><p>A mentett kiadás folytatása.</p></header>
    <section className={styles.panel}><KclReleaseJournalControls key={journalCandidate} candidateSha={journalCandidate} /><Link href="/admin/kiadasok">Vissza az áttekintéshez</Link></section>
  </main>;

  // Each source is independent; a failed projection must not hide the other modules.
  const [shiori, kaori, yasuragi, git, draftPage, poseCatalogue, history] = await Promise.all([
    reviewKclShiori(root).catch(() => null),
    projectKclKaori(root).catch(() => null),
    projectKclYasuragi().catch(() => null),
    readKclGitOverview(repo).catch(() => null),
    listPracticeV2Drafts().catch(() => null),
    readKclPoseCatalogue().catch(() => null),
    listKclReleaseHistory(root, repo).catch(() => null),
  ]);
  const projections: KclModuleProjection[] = [];
  if (shiori?.candidate?.readyForRelease && !shiori.blocked) projections.push({ module: "shiori", readyForRelease: true, acceptedSha: shiori.acceptedSha, files: shiori.candidate.files });
  if (kaori?.readyForRelease) projections.push(kaori);
  if (yasuragi?.readyForRelease) projections.push(yasuragi);
  const ready = projections.map(item => item.module);
  const requested = requestedKclModules(query.modules, query.submitted, ready);
  const selected = projections.filter(item => requested.includes(item.module));
  let frozen: Awaited<ReturnType<typeof freezeKclCandidate>> | null = null;
  let freezeError = "";
  if (selected.length && (query.submitted !== undefined || query.modules !== undefined)) try { frozen = await freezeKclCandidate(repo, selected); } catch { freezeError = "A Git-bázis vagy a kiválasztott projekció nem konzisztens. Számítsd újra a jelöltet."; }
  let kaoriChanges: ReleaseChange[] | null = null;
  if (kaori) try {
    const prior = await readRepoKaori(repo);
    const next = parsePublicKaori(JSON.parse(kaori.files[0].bytes.toString("utf8")));
    kaoriChanges = [
      ...releaseRecordChanges(prior.teas, next.teas, "Tea", row => row.title),
      ...releaseRecordChanges(prior.preparationProfiles, next.preparationProfiles, "Profil", row => row.id),
      ...releaseRecordChanges(prior.ingredients, next.ingredients, "Összetevő", row => row.name),
      ...releaseRecordChanges(prior.methods, next.methods, "Módszer", row => row.title),
    ];
  } catch { /* Missing baseline must not be interpreted as an empty deployed catalogue. */ }
  let yasuragiChanges: ReleaseChange[] | null = null;
  if (yasuragi) try {
    const prior = (await listRepoKclV2Practices(repo)).map(row => ({ ...row, id: row.practiceId }));
    const next = yasuragi.acceptedPractices.map(row => ({ ...row, id: row.practiceId }));
    yasuragiChanges = releaseRecordChanges(prior, next, "v2 gyakorlás", row => row.title);
  } catch { /* Same explicit unknown-baseline state. */ }
  const pendingDrafts = yasuragi && draftPage ? draftPage.items.filter(row => !yasuragi.acceptedDraftIds.includes(row.draftId)) : null;
  const poseSummary = poseCatalogue ? localPoseSummary(poseCatalogue.poses) : null;
  const fileStats = frozen ? frozenFileSummary(frozen.files, frozen.removed) : null;
  const gitMismatch = Boolean(frozen && git && (git.head !== frozen.head || git.branch !== frozen.branch));
  return <main className={styles.page}>
    <Link href="/admin">← Admin főmenü</Link>
    <header><h1>Kiadáskezelő</h1><p>Az online Kincstartó frissítése. A félkész munkák helyben maradnak.</p></header>
    <KclCloudTransferPanel mode="local" />
    <KclCloudCleanupPanel mode="local" />
    <KclReleasePreviewForm ready={ready.length > 0}>
      <div className={styles.sectionHeading}><h2>{ready.length ? "Mit szeretnél kiadni?" : "Helyi gyűjtemények"}</h2><span className={styles.note}>Az online állapot nincs ellenőrizve.</span></div>
      <input type="hidden" name="submitted" value="1" />
      <section aria-label="Modulonkénti tartalom" className={styles.modules}>
        <ModuleCard module="shiori" readable={Boolean(shiori)} empty={shiori?.books.length === 0} needsReview={Boolean(shiori?.blocked)} overview={shiori ? <><strong>{shiori.books.length} könyv</strong><span>{shiori.covers.filter(row => row.activeRevision).length} aktív borító · {shiori.pendingCovers.length} borítójavaslat</span>{shiori.baselineSha && <small>{shiori.diff.length} eltérő könyv · {shiori.activeChanges?.length ?? "ismeretlen számú"} eltérő borító a helyi kiadási alaphoz képest</small>}</> : "A könyvtár adatai nem olvashatók."} ready={ready.includes("shiori")} requested={requested.includes("shiori")} reasons={shiori?.releaseBlockers ?? ["A helyi könyvkatalógus, borítóregiszter vagy projekció nem olvasható konzisztensen."]}>
          {shiori && <><p className={styles.metrics}>{shiori.books.length} elfogadott helyi könyv · {shiori.pendingCovers.length} nem aktivált borítórevízió</p>
            <details><summary>Elfogadott könyvek ({shiori.books.length})</summary><ul className={styles.rows}>{shiori.books.map(row => <li key={row.id}><strong>{row.title}</strong><small>{row.id}</small></li>)}</ul></details>
            <details><summary>Könyvmezők eltérései{shiori.baselineSha ? ` (${shiori.diff.length})` : " · nincs repo-alap"}</summary>{shiori.baselineSha ? <ul className={styles.rows}>{shiori.diff.map(row => <li key={row.bookId}><strong>{row.bookId} · {changeLabels[row.change]}</strong><small>{row.fields.join(", ")}</small></li>)}</ul> : <p>A helyi repo-bázis hiányzik; a tényleges kiadási eltérés nem ismert.</p>}</details>
            <details><summary>Borítóállapotok és láthatóság</summary><ul className={styles.rows}>{shiori.covers.filter(row => row.changed || row.state !== "unchanged").map(row => <li key={row.bookId}><strong>{row.bookId}</strong><span>{row.label}</span><small>{row.reason}</small></li>)}{shiori.removedActive.map(id => <li key={`removed:${id}`}><strong>{id}</strong><span>Eltávolított könyv aktív borítóval</span></li>)}</ul>{shiori.activeChanges === null ? <p>Nincs olvasható helyi borító-bázis.</p> : <><p>{shiori.activeChanges.length} eltérő aktív borítóhivatkozás a helyi repo-regiszterhez képest.</p><ul className={styles.rows}>{shiori.activeChanges.map(row => <li key={row.bookId}><strong>{row.bookId}</strong><small>{row.before?.slice(0,12) ?? "nincs"} → {row.after?.slice(0,12) ?? "nincs"}</small></li>)}</ul></>}</details>
            <details><summary>Kiadásból kizárt borítórevíziók ({shiori.pendingCovers.length})</summary><ul className={styles.rows}>{shiori.pendingCovers.map(row => <li key={row.revisionId}><strong>{row.bookId}</strong><small>{row.status === "approved" ? "Jóváhagyott, nem aktivált" : "Átvett javaslat"} · {row.revisionId.slice(0,12)}</small></li>)}</ul></details>
            <ProjectionFiles projection={shiori.candidate}/></>}
        </ModuleCard>
        <ModuleCard module="yasuragi" readable={Boolean(yasuragi && poseSummary)} empty={Boolean(yasuragi && poseSummary && !poseSummary.poses && !yasuragi.counts.practices && !yasuragi.counts.legacyPractices)} overview={<>{poseSummary ? <><strong>{poseSummary.poses} ászana</strong><span>{poseSummary.imageRefs} hivatkozott illusztráció</span></> : <span>Az Ászanatár állapota nem olvasható.</span>}{yasuragi ? <small>{yasuragi.counts.practices + yasuragi.counts.legacyPractices} elfogadott vagy átvett aktív gyakorlás</small> : <small>A gyakorlások kiadási állapota nem ellenőrizhető.</small>}</>} ready={ready.includes("yasuragi")} requested={requested.includes("yasuragi")} reasons={yasuragi?.releaseBlockers ?? ["Az elfogadási nyugta, gyakorlás, pózkatalógus vagy képfüggőség nem olvasható konzisztensen."]}>
          {yasuragi && <><p className={styles.muted}>A kiadás az aktív, elfogadott és ellenőrzött főképes Ászanatár-rekordokat, valamint az elfogadott gyakorlásokat tartalmazza. A többi ászana helyben marad.</p><p className={styles.metrics}>{yasuragi.counts.practices} v2 elfogadott gyakorlás · {yasuragi.counts.legacyPractices} v1 leltárrekord · {yasuragi.counts.cataloguePoses} kiadható ászana · {yasuragi.counts.poses} kiadási pózkép · {yasuragi.counts.covers} v2 borító</p>
            <details><summary>Elfogadott v2 gyakorlások ({yasuragi.acceptedPractices.length})</summary><ul className={styles.rows}>{yasuragi.acceptedPractices.map(row => <li key={row.practiceId}><strong>{row.title}</strong><small>{row.practiceId} · {row.version} · {row.durationSec} mp</small></li>)}</ul></details>
            <details><summary>v2 rekordeltérések a helyi repo-bázishoz képest</summary><RecordChanges changes={yasuragiChanges}/></details><ProjectionFiles projection={yasuragi}/></>}
          {pendingDrafts !== null && draftPage ? <details><summary>Nem a jelenlegi elfogadott verziók · {pendingDrafts.length}{draftPage.hasMore ? "+" : ""} az első oldalon</summary><p className={styles.muted}>A natív előzménylista első oldala; régi, lecserélt verziókat is tartalmazhat. Nem teljes függőfeladat-leltár.</p><ul className={styles.rows}>{pendingDrafts.map(row => <li key={row.draftId}><strong>{row.title}</strong><small>{row.version} · {row.practiceId}</small></li>)}</ul></details> : <p className={styles.muted}>A nem elfogadott verziók elkülönítése jelenleg nem ellenőrizhető.</p>}
        </ModuleCard>
        <ModuleCard module="kaori" readable={Boolean(kaori)} empty={Boolean(kaori && !kaori.counts.teas && !kaori.counts.profiles && !kaori.pending.length)} overview={kaori ? <><strong>{kaori.counts.teas} elfogadott tea</strong><span>{kaori.counts.profiles} elkészítési profil</span>{kaori.pending.length > 0 && <small>{kaori.pending.length} szerkesztői eltérés még nem része a kiadásnak.</small>}</> : "A teagyűjtemény adatai nem olvashatók."} ready={ready.includes("kaori")} requested={requested.includes("kaori")} reasons={kaori?.releaseBlockers ?? ["A helyi Kaori-katalógus vagy annak natív függőségei nem olvashatók konzisztensen."]}>
          {kaori && <><p className={styles.metrics}>{kaori.counts.teas} elfogadott tea · {kaori.counts.profiles} profil · {kaori.counts.ingredients} összetevő · {kaori.counts.methods} módszer</p>
            <details><summary>Elfogadott teák és profilok</summary><ul className={styles.rows}>{kaori.acceptedRecords.teas.map(row => <li key={`tea:${row.id}`}><strong>{row.title}</strong><small>Tea · {row.id}</small></li>)}{kaori.acceptedRecords.profiles.map(row => <li key={`profile:${row.id}`}><strong>{row.id}</strong><small>Profil · {row.teaId} / {row.methodId}</small></li>)}</ul></details>
            <details><summary>Rekordeltérések a helyi repo-bázishoz képest</summary><RecordChanges changes={kaoriChanges}/></details>
            <details><summary>Szerkesztői eltérések, a jelöltből kizárva ({kaori.pending.length})</summary><p className={styles.muted}>Az elfogadott és a szerkesztői állomány eltérései; metaadatkülönbséget is tartalmazhatnak.</p><RecordChanges changes={kaori.pending}/></details><ProjectionFiles projection={kaori}/></>}
        </ModuleCard>
      </section>
    </KclReleasePreviewForm>
    <div id="kiadas-elonezet" className={styles.previewAnchor} />
    {ready.length > 0 && (!git || git.blockers.length > 0) && <section className={styles.notice}><strong>Az online kiadás előtt a fejlesztési állapotot is rendezni kell.</strong><p>A helyi tartalmaid ettől nem vesznek el. A technikai információk lent találhatók.</p></section>}
    {frozen && fileStats && <section className={styles.panel}><h2>Kiadás előnézete</h2><p>{frozen.modules.map(releaseModuleName).join(" · ")}</p><p>{fileStats.added} új fájl · {fileStats.modified} módosítás · {fileStats.removed} törlés. A többi tér változatlan marad.</p>{(gitMismatch || !git || git.blockers.length > 0) && <p role="status">A fejlesztési állapot rendezéséig a kiadás mentése nem indítható.</p>}{!fileStats.added && !fileStats.modified && !fileStats.removed && <p>Nincs új fájlváltozás a helyi kiadási alaphoz képest.</p>}<KclReleaseFreeze key={frozen.candidateSha} candidateSha={frozen.candidateSha} modules={frozen.modules} disabled={gitMismatch || !git || git.blockers.length > 0 || !fileStats.added && !fileStats.modified && !fileStats.removed} /></section>}
    {query.submitted !== undefined && !selected.length && <p className={styles.notice} role="status">Nincs kiválasztott, kiadásra kész tér.</p>}
    {freezeError && <p className={styles.notice} role="alert">Az előnézet nem készíthető el. Frissítsd az oldalt, vagy nézd meg a technikai részleteket.</p>}
    <section className={styles.secondary} aria-label="Kiadási előzmények és segítség">
    <details className={styles.history}><summary>Korábbi kiadások és félbehagyott műveletek</summary>
      {!history || history.limited ? <p>A kiadások listája most nem olvasható teljesen. A technikai részben egy konkrét kiadás továbbra is megnyitható.</p> : history.entries.length ? <ul className={styles.historyRows}>{history.entries.map(row => <li key={row.candidateSha}><div><strong>{row.modules.map(releaseModuleName).join(" · ")}</strong><small>{new Date(row.createdAt).toLocaleString("hu-HU", { timeZone: "Europe/Budapest" })} · {releaseStateLabel(row.state)}</small></div><Link href={`/admin/kiadasok?candidateSha=${row.candidateSha}`}>Megnyitás →</Link></li>)}</ul> : <p>{history.omitted ? "Nincs megjeleníthető helyi kiadási előzmény." : "Még nincs mentett kiadási előzmény."}</p>}
      {!!history?.omitted && <p className={styles.note}>{history.omitted} további vagy nem olvasható bejegyzés nincs a listában.</p>}
      <p className={styles.note}>Helyi előzmények; a mentett kiadás teljes ellenőrzése megnyitáskor történik. Az elküldés nem igazolja az online telepítést.</p>
    </details>
    <details className={styles.advanced}><summary>Haladó beállítások és diagnosztika</summary>
    <section className={styles.panel}><h2>Mentett kiadás megnyitása azonosítóval</h2><form method="get"><label>Jelölt SHA <input name="candidateSha" defaultValue="" pattern="[a-f0-9]{64}" required /></label><button type="submit">Megnyitás</button></form></section>
    <section className={styles.summary} aria-label="Kiadási állapot"><div><strong>{ready.length} / {modules.length}</strong><span>tartalmilag kész modul</span></div><div><strong>{selected.length}</strong><span>kijelölt modul</span></div><div><strong>{git ? git.blockers.length : "—"}</strong><span>észlelt helyi Git-akadály</span></div></section>
    <section className={styles.panel}><h2>Helyi Git-állapot</h2><p className={styles.muted}>Csak a helyi Git-adatokból, fetch és távoli ellenőrzés nélkül. Ez nem helyettesíti a tényleges kiadási kapukat.</p>
      {git ? <><dl className={styles.facts}><dt>Ág</dt><dd>{git.branch ?? "Nincs"}</dd><dt>HEAD</dt><dd><code>{git.head}</code></dd><dt>Munkafa / staging</dt><dd>{git.unstaged} módosított · {git.staged} staged · {git.untracked} nem követett útvonal</dd><dt>Helyi upstream</dt><dd>{git.upstream ?? "Nem ismert"}</dd><dt>Gyorsítótárazott eltérés</dt><dd>{git.ahead === null || git.behind === null ? "Nem ismert" : `${git.ahead} előrébb · ${git.behind} hátrébb`}</dd></dl>{git.blockers.length ? <ul className={styles.reasons}>{git.blockers.map(reason => <li key={reason}>{reason}</li>)}</ul> : <p>Az olvasott helyi Git-állapotban nincs észlelt akadály.</p>}</> : <p role="alert">A helyi Git-állapot nem ellenőrizhető.</p>}
      <dl className={styles.facts}><dt>Távoli ág tényleges állapota</dt><dd>Nincs ellenőrizve</dd><dt>Telepített verzió</dt><dd>Nincs ellenőrizve</dd></dl>
    </section>
    <section className={styles.panel}><h2>Kiadásjelölt és fájldiff</h2>{freezeError && <p role="alert">{freezeError}</p>}
      {frozen && fileStats ? <><p>Kijelölt modulok: {frozen.modules.map(module => releaseModuleLabels[module]).join(", ")}</p><details><summary>Kiválasztott forrásrevíziók</summary><ul className={styles.rows}>{frozen.sources.map(source => <li key={source.module}><strong>{releaseModuleLabels[source.module]}</strong><code>{source.acceptedSha}</code></li>)}</ul></details><p className={styles.metrics}>{fileStats.added} új · {fileStats.modified} módosul · {fileStats.removed} törlés · {fileStats.unchanged} változatlan · teljes jelölt: {releaseSize(fileStats.bytes)}</p><p>Git alap: <code>{frozen.branch} · {frozen.head}</code></p><p>Jelölt SHA: <code>{frozen.candidateSha}</code></p>{gitMismatch && <p role="alert">A Git-bázis a két olvasás között megváltozott; új előnézet szükséges.</p>}
        {!fileStats.added && !fileStats.modified && !fileStats.removed && <p>A munkafához képest nincs fájlmódosítás.</p>}
        <details open><summary>Új, módosuló és törlendő fájlok</summary><ul className={styles.rows}>{frozen.files.filter(file => file.change !== "same").map(file => <li key={file.path}><span className={styles.change}>{fileLabels[file.change]} · {releaseModuleLabels[file.module]}</span><code>{file.path}</code><small>{releaseSize(file.bytes)} · SHA {file.sha256.slice(0,12)}</small></li>)}{frozen.removed.map(file => <li key={file.path}><span className={styles.change}>Törlés · {releaseModuleLabels[file.module]}</span><code>{file.path}</code><small>Korábbi SHA {file.beforeSha256.slice(0,12)}</small></li>)}</ul></details>
        <details><summary>Változatlan fájlok ({fileStats.unchanged})</summary><ul className={styles.rows}>{frozen.files.filter(file => file.change === "same").map(file => <li key={file.path}><code>{file.path}</code><small>{releaseSize(file.bytes)} · SHA {file.sha256.slice(0,12)}</small></li>)}</ul></details></> : <p>A kijelölt, kész modulokból még nincs ellenőrzött fájl-jelölt.</p>}
      <p className={styles.note}>A fájldiff az aktuális helyi munkafához viszonyít, nem igazolja az éles kiadást. Minden releváns forrás-, ág-, Git-bázis- vagy fájlváltozás után új előnézet kell. Az előnézet mentése csak a külső munkatárba ír. A helyi rögzítés és a küldés külön, a mentett kiadás oldalán megerősítendő; a telepítés nincs igazolva.</p>
    </section>
    </details>
    </section>
  </main>;
}
