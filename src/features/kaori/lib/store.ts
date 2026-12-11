import { randomUUID } from "node:crypto";
import { get, head, put } from "@vercel/blob";
import { Catalog, validateLinks, type KaoriCatalog } from "./schema";
import { freshCatalog, hash, serialize } from "./unified";
import { fileWorkspace, kclLocalRoot } from "@/lib/kclWorkspace";
import { verifyKclMigrationEvidence, type KclEvidenceBody, type KclSignedEvidence } from "@/lib/kclMigrationEvidence";

const PATH="kaori/catalog.v1.json";
const MIGRATION_BASE="kaori/migration-base.json";
const ordered = <T extends {id:string}>(rows:T[]) => rows.map(row=>({id:row.id,sha:hash(JSON.stringify(row))})).sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
export function kaoriRecordInventory(value:unknown) {
  const catalog=Catalog.parse(value); validateLinks(catalog.editorial); validateLinks(catalog.published);
  const p=catalog.published,e=catalog.editorial;
  return {ingredients:ordered(p.ingredients),methods:ordered(p.methods),teas:ordered(p.teas),preparationProfiles:ordered(p.preparationProfiles),
    editorialIngredients:ordered(e.ingredients),editorialMethods:ordered(e.methods),editorialTeas:ordered(e.teas),
    editorialPreparationProfiles:ordered(e.preparationProfiles)};
}
/** Read-only inventory of every native active tea/profile dependency. */
export function deriveKaoriEvidenceBody(value:unknown,sourceKind:KclEvidenceBody["sourceKind"],sourceIdentity:string,sourceRevision:string):KclEvidenceBody {
  const catalog=Catalog.parse(value); validateLinks(catalog.editorial); validateLinks(catalog.published);
  if(catalog.migrationBaseSha) throw new Error("Kaori source export must be an unmigrated native catalogue");
  const inventory=kaoriRecordInventory(value);
  const activeIds=Object.entries(inventory).filter(([kind])=>!kind.startsWith("editorial"))
    .flatMap(([kind,rows])=>rows.map(row=>`${kind}:${row.id}`)).sort();
  return {module:"kaori",sourceKind,sourceIdentity,sourceRevision,exportSha:hash(serialize(catalog)),
    inventorySha:hash(JSON.stringify(inventory)),activeIds,assetHashes:{}};
}
async function localProvenance(root:string,catalog:KaoriCatalog,raw:string) {
  const workspace=fileWorkspace(root);
  const base=await workspace.read(MIGRATION_BASE,5_000_000);
  if(!base||!process.env.KCL_MIGRATION_AUDIT_PUBLIC_KEY) return {evidenceVerified:false,liveProvenance:false,migrationBaseSha:null,evidenceReceiptSha:null,sourceExportSha:null,sourceIdentity:null};
  const doc=JSON.parse(base.bytes.toString("utf8")) as {format:string;catalog:unknown;evidence:KclSignedEvidence};
  if(Object.keys(doc).sort().join("|")!=="catalog|evidence|format"||doc.format!=="kcl.kaori.migration-base.v1"||!doc.evidence?.body)
    throw new Error("Invalid Kaori migration base");
  const original=Catalog.parse(doc.catalog);
  const body=doc.evidence.body;
  const expected=deriveKaoriEvidenceBody(original,"operator-live",body.sourceIdentity,body.sourceRevision);
  const proof=verifyKclMigrationEvidence(doc.evidence,expected,process.env.KCL_MIGRATION_AUDIT_PUBLIC_KEY);
  const baseSha=hash(serialize(original));
  if(catalog.migrationBaseSha!==base.sha) return {evidenceVerified:false,liveProvenance:false,migrationBaseSha:null,evidenceReceiptSha:null,sourceExportSha:null,sourceIdentity:null};
  if(hash(serialize({...catalog,migrationBaseSha:undefined}))!==baseSha) {
    const last=catalog.releases.at(-1);
    if(!last||last.migrationBaseSha!==base.sha||last.nextSha!==hash(serialize(catalog.editorial)))
      return {evidenceVerified:false,liveProvenance:false,migrationBaseSha:null,evidenceReceiptSha:null,sourceExportSha:null,sourceIdentity:null};
    const backup=await workspace.read(last.backupPath,5_000_000);
    if(!backup||backup.sha!==last.previousSha) throw new Error("Kaori migration lineage backup missing or corrupt");
    const before=Catalog.parse(JSON.parse(backup.bytes.toString("utf8")));
    const originalBefore=before.migrationBaseSha===base.sha&&hash(serialize({...before,migrationBaseSha:undefined}))===baseSha;
    if(!originalBefore&&before.releases.at(-1)?.migrationBaseSha!==base.sha)
      return {evidenceVerified:false,liveProvenance:false,migrationBaseSha:null,evidenceReceiptSha:null,sourceExportSha:null,sourceIdentity:null};
  }
  return {evidenceVerified:true,liveProvenance:true,migrationBaseSha:base.sha,evidenceReceiptSha:proof.receiptSha,sourceExportSha:expected.exportSha,sourceIdentity:expected.sourceIdentity};
}
/** Independent offline operator export only; the normal initializer remains fixture-only. */
export async function initializeVerifiedKaori(value:unknown,evidence:KclSignedEvidence) {
  const root=kclLocalRoot(); if(!root) throw new Error("KCL local mode required");
  if(!evidence?.body||!process.env.KCL_MIGRATION_AUDIT_PUBLIC_KEY) throw new Error("Kaori independent migration evidence required");
  const catalog=Catalog.parse(value); validateLinks(catalog.editorial); validateLinks(catalog.published);
  const expected=deriveKaoriEvidenceBody(catalog,"operator-live",evidence.body.sourceIdentity,evidence.body.sourceRevision);
  verifyKclMigrationEvidence(evidence,expected,process.env.KCL_MIGRATION_AUDIT_PUBLIC_KEY);
  const workspace=fileWorkspace(root);
  const saved=await workspace.create(MIGRATION_BASE,Buffer.from(JSON.stringify({format:"kcl.kaori.migration-base.v1",catalog,evidence})));
  await workspace.create(PATH,Buffer.from(serialize({...catalog,migrationBaseSha:saved.sha})));
  return readKaori();
}
export class KaoriStoreConflict extends Error {constructor(){super("A Kaori katalógus megváltozott. Tölts le új Startup Kitet.");}}
export class KaoriStoreUnknownOutcome extends Error {constructor(){super("A tároló írásának eredménye bizonytalan. NE próbálj újra importálni; először ellenőrizd az aktuális exportot.");}}
export class KaoriStoreNotInitialized extends Error {constructor(){super("A Kaori privát tárolója még nincs inicializálva.");}}
function storeId(value:string):string|null {
  const parts=value.split("_");
  return parts.length>=5&&parts[0]==="vercel"&&parts[1]==="blob"&&parts[2]==="rw"&&/^[A-Za-z0-9-]{8,128}$/.test(parts[3])?parts[3]:null;
}
function token():string {
  const value=process.env.KAORI_PRIVATE_BLOB_READ_WRITE_TOKEN;
  const id=value&&storeId(value);
  const publicId=process.env.BLOB_READ_WRITE_TOKEN&&storeId(process.env.BLOB_READ_WRITE_TOKEN);
  const shioriToken=process.env.SHIORI_PRIVATE_BLOB_READ_WRITE_TOKEN||process.env.SHIORI_PRIVATE_BLOB_TOKEN;
  const shioriId=shioriToken&&storeId(shioriToken);
  if(!value||!id||!publicId||!shioriId||id===publicId||id===shioriId) {
    throw new Error("A Kaori külön privát Blob-tárolója nincs biztonságosan konfigurálva.");
  }
  return value;
}
const isConflict=(e:unknown)=>!!e&&typeof e==="object"&&
 ((e as {statusCode?:number}).statusCode===412||(e as {name?:string}).name==="BlobPreconditionFailedError");
function etagOk(tag:unknown):tag is string {return typeof tag==="string"&&/^"[^"\s]+"$/.test(tag);}
export async function readKaori() {
  const localRoot = kclLocalRoot();
  if (process.env.KCL_KAORI_REPO_READ === "1") throw new Error("KCL repo módban a Kaori szerkesztői tár zárt.");
  if (localRoot) {
    const stored = await fileWorkspace(localRoot).read(PATH, 5_000_000);
    if (!stored) throw new KaoriStoreNotInitialized();
    const raw = stored.bytes.toString("utf8");
    const parsed = Catalog.safeParse(JSON.parse(raw));
    if (!parsed.success) throw new Error("Érvénytelen helyi Kaori-katalógus.");
    validateLinks(parsed.data.editorial);
    validateLinks(parsed.data.published);
    return { catalog: parsed.data, sha: hash(raw), etag: `"${stored.sha}"`, raw,
      ...(await localProvenance(localRoot,parsed.data,raw)) };
  }
  const t=token();
  let reply;
  try {reply=await get(PATH,{access:"private",token:t,useCache:false});}
  catch(e){if((e as {statusCode?:number}).statusCode===404 || (e as {name?:string}).name==="BlobNotFoundError")throw new KaoriStoreNotInitialized();throw e;}
  if(!reply?.stream||reply.statusCode!==200||reply.blob?.pathname!==PATH) throw new KaoriStoreNotInitialized();
  const raw=await new Response(reply.stream).text();
  const meta=await head(PATH,{token:t});
  if(meta.pathname!==PATH || !etagOk(meta.etag) || reply.blob.etag!==meta.etag || meta.size!==Buffer.byteLength(raw,"utf8")) throw new KaoriStoreConflict();
  const parsed=Catalog.safeParse(JSON.parse(raw));
  if(!parsed.success)throw new Error("Az éles Kaori katalógus sémája ismeretlen. Import zárolva.");
  validateLinks(parsed.data.editorial);
  validateLinks(parsed.data.published);
  return {catalog:parsed.data,sha:hash(raw),etag:meta.etag,raw,evidenceVerified:false,liveProvenance:false,migrationBaseSha:null,evidenceReceiptSha:null,sourceExportSha:null,sourceIdentity:null};
}
/** One-time explicit admin initialization; never called during GET or via the public route. */
export async function initializeKaori() {
  const localRoot = kclLocalRoot();
  if (process.env.KCL_KAORI_REPO_READ === "1") throw new Error("KCL repo módban a Kaori szerkesztői tár zárt.");
  if (localRoot) {
    try { await fileWorkspace(localRoot).create(PATH, Buffer.from(serialize(freshCatalog()), "utf8")); }
    catch { throw new KaoriStoreConflict(); }
    return readKaori();
  }
  const t=token();
  const initial=serialize(freshCatalog());
  // A parallel bootstrap or existing live object is not permitted to be overwritten.
  try {
    await put(PATH,initial,{access:"private",token:t,allowOverwrite:false,contentType:"application/json",cacheControlMaxAge:60});
  } catch {throw new KaoriStoreConflict();}
  try {const verified=await readKaori();if(verified.raw!==initial)throw new Error("mismatch");return verified;}
  catch {throw new KaoriStoreUnknownOutcome();}
}
export async function writeKaori(previous:Awaited<ReturnType<typeof readKaori>>,candidate:KaoriCatalog,counts:Record<string,number>) {
  const localRoot = kclLocalRoot();
  if (process.env.KCL_KAORI_REPO_READ === "1") throw new Error("KCL repo módban a Kaori szerkesztői tár zárt.");
  const t=localRoot ? null : token();
  const backupId=randomUUID().replaceAll("-","");
  const backupPath=`kaori/backups/${backupId}.json`;
  if (localRoot) {
    const workspace = fileWorkspace(localRoot);
    const current = await readKaori();
    if (current.etag !== previous.etag || current.sha !== previous.sha) throw new KaoriStoreConflict();
    await workspace.create(backupPath, Buffer.from(previous.raw, "utf8"));
    const id=`rel_${backupId.slice(0,30)}`;
    const next:KaoriCatalog={...candidate,migrationBaseSha:current.liveProvenance?current.migrationBaseSha??undefined:undefined,releases:[...candidate.releases.slice(-98),{
      id,at:new Date().toISOString(),backupPath,previousSha:previous.sha,nextSha:hash(serialize(candidate.editorial)),counts,
      ...(current.liveProvenance&&current.migrationBaseSha?{migrationBaseSha:current.migrationBaseSha}:{}),
    }]};
    const raw=serialize(Catalog.parse(next));
    try { await workspace.cas(PATH, previous.etag.slice(1,-1), Buffer.from(raw,"utf8")); }
    catch (error) { if (error instanceof Error && /conflict|lock/i.test(error.message)) throw new KaoriStoreConflict(); throw new KaoriStoreUnknownOutcome(); }
    const after=await readKaori();
    if (after.raw!==raw) throw new KaoriStoreUnknownOutcome();
    return {releaseId:id,backupPath,sha:after.sha,counts};
  }
  // Save a complete private previous snapshot BEFORE attempting the only mutable catalog write.
  try {
    const saved=await put(backupPath,previous.raw,{access:"private",token:t!,allowOverwrite:false,contentType:"application/json"});
    if(saved.pathname!==backupPath)throw new Error("Backup path mismatch");
    const backupMeta=await head(backupPath,{token:t!});
    if(saved.etag!==backupMeta.etag||backupMeta.size!==Buffer.byteLength(previous.raw))throw new Error("Backup metadata mismatch");
  } catch {throw new Error("A kötelező Kaori-mentés nem igazolható. Import leállítva.");}
  const id=`rel_${backupId.slice(0,30)}`;
  const next:KaoriCatalog={...candidate,releases:[...candidate.releases.slice(-98),{
    id,at:new Date().toISOString(),backupPath,previousSha:previous.sha,nextSha:hash(serialize(candidate.editorial)),counts,
  }]};
  const raw=serialize(Catalog.parse(next));
  let uploaded:Awaited<ReturnType<typeof put>>;
  try {
    uploaded=await put(PATH,raw,{access:"private",token:t!,allowOverwrite:true,ifMatch:previous.etag,contentType:"application/json",cacheControlMaxAge:60});
  } catch(e){if(isConflict(e))throw new KaoriStoreConflict();throw new KaoriStoreUnknownOutcome();}
  try {
    const after=await head(PATH,{token:t!});
    if(uploaded.pathname!==PATH || uploaded.etag!==after.etag || after.etag===previous.etag || after.size!==Buffer.byteLength(raw))throw new Error("Mismatched write");
  } catch {throw new KaoriStoreUnknownOutcome();}
  return {releaseId:id,backupPath,sha:hash(raw),counts};
}
/** Explicit, guarded restore: old snapshot becomes a NEW release with a new backup of current state. */
export async function readKaoriBackup(backupPath:string) {
  if (process.env.KCL_KAORI_REPO_READ === "1") throw new Error("KCL repo módban a Kaori szerkesztői tár zárt.");
  if(!/^kaori\/backups\/[a-f0-9]{32}\.json$/.test(backupPath))throw new Error("Érvénytelen Kaori-mentésazonosító.");
  const localRoot = kclLocalRoot();
  if (localRoot) {
    const saved = await fileWorkspace(localRoot).read(backupPath, 5_000_000);
    if (!saved) throw new Error("Nem érhető el a mentés.");
    const restored = Catalog.parse(JSON.parse(saved.bytes.toString("utf8")));
    validateLinks(restored.editorial); validateLinks(restored.published);
    return restored;
  }
  const t=token();
  const old=await get(backupPath,{access:"private",token:t,useCache:false});
  if(!old?.stream||old.blob.pathname!==backupPath||old.statusCode!==200)throw new Error("Nem érhető el a mentés.");
  const raw=await new Response(old.stream).text();
  const meta=await head(backupPath,{token:t});
  if(meta.etag!==old.blob.etag||meta.size!==Buffer.byteLength(raw))throw new KaoriStoreConflict();
  const restored=Catalog.parse(JSON.parse(raw));
  validateLinks(restored.editorial);validateLinks(restored.published);
  return restored;
}
/** Explicit restore: old snapshot becomes a NEW release with a backup of current state. */
export async function restoreKaori(previous:Awaited<ReturnType<typeof readKaori>>,backupPath:string) {
  const restored=await readKaoriBackup(backupPath);
  return writeKaori(previous,{...restored,releases:previous.catalog.releases},{restore:1});
}
