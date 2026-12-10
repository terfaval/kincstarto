"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { sha256 } from "@noble/hashes/sha2.js";
import { LIVING_STYLE, ILLUSTRATION_STYLE, FINISHED_STYLE, validFinishedDesign, type FinishedDesign, visibleSpineCredit, isLivingStyle, defaultIllustrationDesign, defaultEditorialIllustrationDesign, familyPalettes, validIllustrationDesign, type IllustrationDesign, CLASSIC_STYLE, livingFamilies, livingPalettes, livingSpinePalette, validFamilyPalette, defaultLivingTypography, validLivingTypography, type LivingTypography, type LivingContrastReport, type RoomCoverPreview } from "@/features/shiori/covers/styles";
import { directUploadFile, singleCoverManifest, singleIllustrationManifest, singleFinishedManifest, type SingleCoverSelection } from "@/features/shiori/covers/direct-transport";
import styleSpec from "@/features/shiori/covers/resources/style-spec.json";
import styles from "./ShioriCoverStudio.module.css";

const API = "/api/admin/spirit/covers", CHUNK = 2 * 1024 * 1024;
type Book = { id: string; title: string; author: string; coverAuthor?: string; coverDisplay?:{title:string;author:string|null;translator:string|null}; summary?: string; tradition: string; state: string; activeRevision: string | null; active: { revisionId: string; url: string } | null };
type Revision = { revisionId: string; bookId: string; status: string; layout: "B" | "D" | "F"; palette: string; styleVersion?:string; visualFamily?:string; concept?: string; illustrationDesign?:IllustrationDesign; finishedDesign?:FinishedDesign; sourceExportId: string; parentRevision: string | null; createdAt: string };
type StudioList = { enabled: boolean; localMode?: boolean; etag: string; books: Book[]; revisions: Revision[] };
type Proposal = { slotId: string; bookId: string; revisionId: string; layout: string; palette: string; styleVersion?:string; visualFamily?:string; concept: string; previewUrl: string; externalUrl: string | null; thumbnailUrl: string; masterUrl: string; typography?:LivingTypography; illustrationDesign?:IllustrationDesign; finishedDesign?:FinishedDesign; contrastReport?:LivingContrastReport };
type Preflight = { id: string; exportId: string; resultSha: string; registryEtag: string; proposals: Proposal[]; skipped: { slotId: string; reason: string }[] };
type Pending = { action: "init" | "import" | "approve" | "reject" | "activate" | "rollback"; revisionIds?: string[] };
const confirmation: Record<Pending["action"], string> = { init: "INICIALIZÁLÁS", import: "IMPORTÁLÁS", approve: "JÓVÁHAGYÁS", reject: "ELUTASÍTÁS", activate: "AKTIVÁLÁS", rollback: "VISSZAÁLLÍTÁS" };
const hex = (bytes: Uint8Array) => Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
const paletteLabels:Record<string,string>={jade:"Jáde",indigo:"Indigó",night_blue:"Éjkék",sage:"Zsálya",terracotta:"Terrakotta",cinnabar:"Cinóber",plum:"Szilva",natural_linen:"Természetes len"};
const familyLabels:Record<string,string>={taoist_classics:"Taoista klasszikusok",taoist_inner_alchemy:"Taoista belső alkímia",chan_zen:"Csan és zen",tibetan:"Tibeti hagyomány",indian_philosophy_yoga:"Indiai bölcselet és jóga",meditation_presence:"Meditáció és jelenlét",psychology_self_knowledge:"Pszichológia és önismeret",literature_myth:"Irodalom és mítosz"};
const styleLabel=(v?:string)=>v===FINISHED_STYLE?"Curated Library · kész borító":v===ILLUSTRATION_STYLE?"Living Cloth v3 · illusztráció":v===LIVING_STYLE?"Living Cloth v2":"Classic Cloth v1";
const paletteLabel=(v:string)=>paletteLabels[v]??v;
const familyLabel=(v?:string)=>v?familyLabels[v]??v:"";
const stateLabels:Record<string,string>={fallback:"Alapborító",staged:"Importált javaslat",approved:"Jóváhagyott",active:"Aktív",stale:"Frissítendő",superseded:"Korábbi revízió",rejected:"Elutasított"};
const stateLabel=(v:string)=>stateLabels[v]??v;
const UPLOAD_KEY = "shiori.coverUpload.v1";
const SINGLE_KEY = "shiori.singleCoverDraft.v1";
type RememberedUpload = { id: string; name: string; size: number; sha: string };
function rememberedUpload(): RememberedUpload | null {
  const value = JSON.parse(localStorage.getItem(UPLOAD_KEY) ?? "null") as RememberedUpload | null;
  if (value && (!/^[a-f0-9]{32}$/.test(value.id) || !/^[a-f0-9]{64}$/.test(value.sha) || !Number.isSafeInteger(value.size))) throw new Error("Érvénytelen helyi feltöltési azonosító.");
  return value;
}
async function uploadStatus(saved: RememberedUpload) {
  const response = await fetch(`${API}?view=session&id=${saved.id}`, { cache: "no-store" });
  if (response.status === 404) return null;
  const status = await responseJson(response);
  if (status.id !== saved.id || status.totalBytes !== saved.size || status.zipSha !== saved.sha) throw new Error("A feltöltési session azonossága nem igazolható.");
  return status;
}

async function responseJson(response: Response) {
  const data = await response.json();
  if (!response.ok) throw new Error(data.error ?? `HTTP ${response.status}`);
  return data;
}
async function post(body: Record<string, unknown>) {
  return responseJson(await fetch(API, { method: "POST", cache: "no-store", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }));
}
function name(book: Book | undefined, id: string) { return book ? `${book.title} — ${book.coverAuthor ?? book.author}` : id; }
function revisionImage(id: string, role = "composed") { return `${API}?view=revision-image&id=${id}&role=${role}`; }

export default function ShioriCoverStudio({ onBusyChange, initialBookId, onPreviewRoom }: { onBusyChange?: (busy: boolean) => void; initialBookId?: string; onPreviewRoom?: (preview:RoomCoverPreview)=>void }) {
  const router = useRouter();
  const [view, setView] = useState<"single" | "export" | "proposals" | "active">("single");
  const [list, setList] = useState<StudioList | null>(null);
  const [diagnostic, setDiagnostic] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState("");
  const [tradition, setTradition] = useState("");
  const [state, setState] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [styleVersion,setStyleVersion]=useState(LIVING_STYLE);
  const [singleId,setSingleId]=useState(initialBookId??"");
  const [boundExport,setBoundExport]=useState("");
  const [taskInput,setTaskInput]=useState("");
  const [coverTasks,setCoverTasks]=useState<{id:string;createdAt:string;styleVersion:string;state:string}[]>([]);
  const [taskNotice,setTaskNotice]=useState("");
  const [singleOverrides,setSingleOverrides]=useState<Partial<SingleCoverSelection>>({});
  const [typography,setTypography]=useState<LivingTypography>(defaultLivingTypography);
  const [singleStyle,setSingleStyle]=useState<string>(FINISHED_STYLE);
  const [design,setDesign]=useState<IllustrationDesign>(defaultEditorialIllustrationDesign);
  const [hankoMode,setHankoMode]=useState<FinishedDesign["hanko"]>("add");
  const [frontReviewed,setFrontReviewed]=useState(false);
  const [singleImage,setSingleImage]=useState<File|null>(null);
  const [localArtUrl,setLocalArtUrl]=useState("");
  useEffect(()=>()=>{if(localArtUrl)URL.revokeObjectURL(localArtUrl);},[localArtUrl]);
  function chooseImage(file:File|null){setFrontReviewed(false);setPreflight(null);setSingleImage(file);setLocalArtUrl(file?URL.createObjectURL(file):"");}
  async function pasteImage(){await run(async()=>{
    if(!singleBook) throw new Error("Előbb válassz könyvet.");
    if(!navigator.clipboard?.read) throw new Error("A böngésző nem engedi a kép olvasását a vágólapról. Használd a PNG fájlválasztót.");
    const items=await navigator.clipboard.read();
    const item=items.find(entry=>entry.types.includes("image/png"));
    if(!item) throw new Error("Nincs PNG kép a vágólapon.");
    const blob=await item.getType("image/png");
    if(blob.size<1||blob.size>20_000_000) throw new Error("A PNG mérete nem megengedett.");
    chooseImage(new File([blob],"beillesztett-kep.png",{type:"image/png"}));
    setSuccess("A vágólap képe betöltve. Ellenőrizd a kiválasztott könyvet és a borítót az előnézet előtt.");
  });}
  const [lastExport,setLastExport]=useState("");
  const [directManifest,setDirectManifest]=useState<File|null>(null);
  const [directImages,setDirectImages]=useState<File[]>([]);
  const [settings, setSettings] = useState<Record<string, { preferredLayout: "B" | "D"; preferredPalette: string; visualBrief: string; preferredVisualFamily?:string }>>({});
  const [file, setFile] = useState<File | null>(null);
  const [progress, setProgress] = useState(0);
  const [sessionId, setSessionId] = useState("");
  const [preflight, setPreflight] = useState<Preflight | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [typed, setTyped] = useState("");
  const [selectedApproved, setSelectedApproved] = useState<string[]>([]);
  const [light, setLight] = useState(true);
  const [zoom, setZoom] = useState("");
  const abort = useRef<AbortController | null>(null);
  useEffect(() => onBusyChange?.(busy), [busy, onBusyChange]);
  async function refresh() {
    setFrontReviewed(false);
    setDiagnostic("");
    try { const data = await responseJson(await fetch(API, { cache: "no-store" })); setList(data); }
    catch (e) { setList(null); setDiagnostic(e instanceof Error ? e.message : "A Borítóműhely nem elérhető."); }
  }
  useEffect(() => { void refresh(); }, []);
  useEffect(() => { if (!zoom) return; const listener = (e: KeyboardEvent) => { if (e.key === "Escape") setZoom(""); }; document.addEventListener("keydown", listener); return () => document.removeEventListener("keydown", listener); }, [zoom]);
  const books = useMemo(() => (list?.books ?? []).filter(b => (!query || `${b.title} ${b.coverAuthor??b.author} ${b.author}`.toLocaleLowerCase("hu").includes(query.toLocaleLowerCase("hu"))) && (!tradition || b.tradition === tradition) && (!state || b.state === state)), [list, query, tradition, state]);
  const bookById = useMemo(() => new Map(list?.books.map(b => [b.id, b]) ?? []), [list]);
  function suggestedSetting(id:string, version=styleVersion) {
    const book=bookById.get(id);
    const pilot:Record<string,[string,string]>={"Az aranyvirág titka":["taoist_inner_alchemy","night_blue"],"A hét taoista mester":["taoist_classics","jade"],"Kapujanincs átjáró":["chan_zen","natural_linen"],"Tibeti halottaskönyv":["tibetan","indigo"],"Upanisadok I.":["indian_philosophy_yoga","terracotta"],"Bárhova mész, ott vagy":["meditation_presence","sage"],"Az ember és szimbólumai":["psychology_self_knowledge","plum"],"Sziddhárta":["literature_myth","terracotta"]};
    const family=book?.tradition==="taoizmus"?"taoist_classics":book?.tradition==="buddhizmus"?"chan_zen":"literature_myth";
    const [preferredVisualFamily,preferredPalette]=pilot[book?.title??""]??[family,livingFamilies[family][0]];
    return {preferredLayout:"B" as const,preferredPalette:version===LIVING_STYLE?preferredPalette:"deep_petrol_gold",visualBrief:"",...(version===LIVING_STYLE?{preferredVisualFamily}:{})};
  }
  const setting = (id:string) => settings[id]??suggestedSetting(id);
  const palettesFor=(id:string)=>styleVersion===LIVING_STYLE?livingFamilies[setting(id).preferredVisualFamily??"taoist_classics"]:Object.keys(styleSpec.palettes);
  const changeSetting = (id: string, patch: Partial<ReturnType<typeof setting>>) => setSettings(current => ({ ...current, [id]: { ...(current[id]??suggestedSetting(id)), ...patch } }));
  function choose(id: string) { setSelected(current => current.includes(id) ? current.filter(x => x !== id) : current.length < 12 ? [...current, id] : current); }
  async function run(task: () => Promise<void>) { setBusy(true); setError(""); setSuccess(""); try { await task(); } catch (e) { setError(e instanceof Error ? e.message : "A művelet nem sikerült."); } finally { setBusy(false); } }
  const singleBook=bookById.get(singleId);
  const suggestedSingle=suggestedSetting(singleId,LIVING_STYLE);
  const single:SingleCoverSelection={bookId:singleId,preferredLayout:singleStyle===FINISHED_STYLE?"F":suggestedSingle.preferredLayout,preferredPalette:singleStyle!==LIVING_STYLE&&["A hét taoista mester","Az aranyvirág titka"].includes(singleBook?.title??"")?"natural_linen":suggestedSingle.preferredPalette,preferredVisualFamily:suggestedSingle.preferredVisualFamily??"literature_myth",visualBrief:"",...singleOverrides};
  const finished=singleStyle===FINISHED_STYLE;
  const artBrief=singleBook ? `@Shiori Art Studio
${singleBook.title} — ${styleLabel(singleStyle)}
Vizuális család: ${familyLabel(single.preferredVisualFamily)} (${single.preferredVisualFamily}).
${finished?"Gerincpaletta":"Paletta"}: ${paletteLabel(single.preferredPalette)} (${single.preferredPalette}, ${livingPalettes[single.preferredPalette]?.cloth}).
${singleBook.summary??""}
${single.visualBrief}
${finished?`Teljes, önálló, álló 2:3 szerkesztői frontborítót tervezz, a kollázst és a tipográfiát együtt. Először javasolj 2–3 eltérő motívumkészletet (3–5 motívum), majd közös választás alapján tervezz. Pontos cím: ${singleBook.coverDisplay?.title??singleBook.title}. ${singleBook.coverDisplay?.author?`Szerzői kredit: ${singleBook.coverDisplay.author}.`:"Ne szerepeljen szerzői sor."} ${singleBook.coverDisplay?.translator?`Fordította: ${singleBook.coverDisplay.translator}.`:""} Határozott papírvágások, természetes pigmentek, változatos címszedés. Ne rajzolj pecsétet; hagyj üres helyet a jobb alsó sarokban a hivatalos Hanko számára. A gerincszín csak ajánlás, nem a kész front kötelező színe. Sík, fedett PNG, mockup nélkül.`:singleStyle===ILLUSTRATION_STYLE?`Kizárólag önálló, feliratmentes kortárs papírkollázst kérek, NEM teljes könyvborítót. Válassz 3–5 könyvspecifikus motívumot; határozott papírvágások, festett papírtöredékek, átfedések és aszimmetrikus szerkesztés. Ne használj digitális árnyékokat, fényudvart vagy matricahatást. ${single.preferredLayout==="B"?"Valódi átlátszó PNG háttér, szabad organikus kontúr, ne vágd le a motívum széleit.":"Önálló téglalap alakú festmény, keret nélkül."} Négyzetes vagy enyhén fekvő PNG (1024×1024 vagy 1536×1024). Nincs könyvkötő vászon, címzóna, lábléc, felirat, embléma vagy mockup. A Shiori készíti a teljes borítót.`:`Kompozíció: ${single.preferredLayout}. Szövegmentes 1024 × 1536 RGB teljes vászon PNG, nyugodt felső címzónával, szabad lábléccel, embléma és keret nélkül.`}` : "";
  function selectSingle(id:string){setBoundExport("");setTaskInput("");setCoverTasks([]);setTaskNotice("");setSingleId(id);setSingleOverrides({});setTypography(defaultLivingTypography);setDesign(defaultEditorialIllustrationDesign);setSingleStyle(FINISHED_STYLE);setHankoMode("add");chooseImage(null);}
  async function reuseActiveIllustration(){await run(async()=>{
    const revision=list?.revisions.find(r=>r.revisionId===singleBook?.activeRevision&&r.styleVersion===ILLUSTRATION_STYLE);
    if(!revision||!validIllustrationDesign(revision.illustrationDesign)||!revision.visualFamily)throw new Error("Nincs újrahasználható v3 illusztráció.");
    const response=await fetch(revisionImage(revision.revisionId,"master"),{cache:"no-store"});
    if(!response.ok)throw new Error("Az eredeti illusztráció nem olvasható.");
    setBoundExport("");setTaskInput("");
    chooseImage(new File([await response.blob()],"illustration.png",{type:"image/png"}));
    setSingleStyle(ILLUSTRATION_STYLE);setDesign(revision.illustrationDesign);setSingleOverrides({preferredLayout:revision.layout,preferredPalette:revision.palette,preferredVisualFamily:revision.visualFamily,visualBrief:revision.concept??""});
    setSuccess("A korábbi illusztráció betöltve. Módosítsd a borító beállításait, majd készíts új előnézetet.");
  });}
  async function reuseActiveFinished(){await run(async()=>{
    const revision=list?.revisions.find(r=>r.revisionId===singleBook?.activeRevision&&r.styleVersion===FINISHED_STYLE);
    if(!revision||revision.layout!=="F"||!validFinishedDesign(revision.finishedDesign)||!revision.visualFamily)throw new Error("Nincs újrahasználható kész frontborító.");
    const response=await fetch(revisionImage(revision.revisionId,"master"),{cache:"no-store"});
    if(!response.ok)throw new Error("Az eredeti frontborító nem olvasható.");
    setBoundExport("");setTaskInput("");
    chooseImage(new File([await response.blob()],"front.png",{type:"image/png"}));
    setSingleStyle(FINISHED_STYLE);setHankoMode(revision.finishedDesign.hanko);setSingleOverrides({preferredLayout:"F",preferredPalette:revision.palette,preferredVisualFamily:revision.visualFamily,visualBrief:revision.concept??""});
    setSuccess("Az eredeti front betöltve. Ellenőrizd újra a képet, majd készíts új előnézetet.");
  });}
  async function uploadSingle() {
    if(!singleImage || !singleBook || (finished&&!frontReviewed)) return;
    await upload(async()=>{
      // A retry must reuse the exact manifest and master bytes for the same session.
      const image=singleImage, key=JSON.stringify(finished?{...single,finishedDesign:{hanko:hankoMode,reviewed:true}}:singleStyle===ILLUSTRATION_STYLE?{...single,illustrationDesign:design}:{...single,typography});
      let manifest:string;
      if(rememberedUpload()) {
        const draft=JSON.parse(localStorage.getItem(SINGLE_KEY)??"null") as {key:string;manifest:string}|null;
        if(!draft || (draft.key!==key && !(singleStyle===LIVING_STYLE&&typography.ink==="auto"&&!typography.toneCorrection&&draft.key===JSON.stringify(single))) || typeof draft.manifest!=="string") throw new Error("Másik vagy eltérő beállítású feltöltés van folyamatban. Állítsd helyre, vagy felejtsd el a korábbi sessiont.");
        manifest=draft.manifest;
      } else {
        if(image.size<1 || image.size>20_000_000) throw new Error("A PNG mérete nem megengedett.");
        const response=boundExport ? await fetch(`${API}?view=single-startup&id=${encodeURIComponent(boundExport)}`,{cache:"no-store"}) : await fetch(API,{method:"POST",cache:"no-store",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"export",styleVersion:singleStyle,transport:"json",selection:[single]})});
        if(!response.ok) await responseJson(response);
        const bytes=new Uint8Array(await response.arrayBuffer()), digest=hex(sha256(bytes));
        if(digest!==response.headers.get("X-Shiori-Startup-Sha")) throw new Error("A Startup hash nem egyezik.");
        const startup=JSON.parse(new TextDecoder().decode(bytes));
        if(boundExport && startup.exportId!==boundExport) throw new Error("Az eredeti exportazonosító eltér.");
        if(boundExport && single.visualBrief.trim() && startup.books?.[0]?.visualBrief!==single.visualBrief.trim()) throw new Error("A művészeti brief megváltozott; új Startup szükséges.");
        if(finished){
          const expected=singleBook.coverDisplay,actual=startup.books?.[0]?.display;
          if(!expected||!actual||expected.title!==actual.title||expected.author!==actual.author||expected.translator!==actual.translator) throw new Error("A katalógusfeliratok megváltoztak. Frissítsd a műhelyt, és ellenőrizd újra a képet.");
        }
        manifest=JSON.stringify(finished?singleFinishedManifest(startup,digest,single,{hanko:hankoMode,reviewed:true}):singleStyle===ILLUSTRATION_STYLE?singleIllustrationManifest(startup,digest,single,design):singleCoverManifest(startup,digest,single,typography));
        localStorage.setItem(SINGLE_KEY,JSON.stringify({key,manifest}));
      }
      return directUploadFile(new File([manifest],"result.json",{type:"application/json"}),[new File([image],"s001.png",{type:"image/png"})]);
    });
  }
  async function downloadBoundZip(id:string) {
    const response=await fetch(`${API}?view=kcl-startup-zip&id=${encodeURIComponent(id)}`,{cache:"no-store"});
    if(!response.ok || !response.headers.get("content-type")?.includes("application/zip")) throw new Error("A ZIP nem tölthető le. Az exportazonosító megmaradt, próbáld újra.");
    const url=URL.createObjectURL(await response.blob()); const a=document.createElement("a");a.href=url;a.download=`shiori-cover-${id}.zip`;a.click();setTimeout(()=>URL.revokeObjectURL(url),10000);
  }
  async function startCoverTask(){await run(async()=>{
    if(!singleBook||!list?.localMode||rememberedUpload()) throw new Error("Előbb zárd le a folyamatban lévő feltöltést.");
    if(singleStyle!==FINISHED_STYLE&&singleStyle!==ILLUSTRATION_STYLE) throw new Error("A közös ZIP készfront vagy v3 feladathoz használható.");
    const response=await fetch(API,{method:"POST",cache:"no-store",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"export",styleVersion:singleStyle,transport:"json",selection:[single]})});
    if(!response.ok) await responseJson(response);
    const bytes=new Uint8Array(await response.arrayBuffer()), digest=hex(sha256(bytes)), startup=JSON.parse(new TextDecoder().decode(bytes));
    if(digest!==response.headers.get("X-Shiori-Startup-Sha")||startup.exportId!==response.headers.get("X-Shiori-Export-Id")||startup.books?.[0]?.book?.id!==singleId) throw new Error("A Startup azonossága nem egyezik.");
    setBoundExport(startup.exportId);setTaskInput(startup.exportId);chooseImage(null);
    await downloadBoundZip(startup.exportId);setSuccess("A Startup ZIP elkészült. A kép visszaútja ehhez az exporthoz kötött.");
  });}
  async function loadCoverTasks(){await run(async()=>{
    const data=await responseJson(await fetch(`${API}?view=single-tasks&bookId=${encodeURIComponent(singleId)}`,{cache:"no-store"}));
    setCoverTasks(data.tasks);setTaskNotice(`${data.tasks.length}/${data.total} mentett export${data.unreadable?` · ${data.unreadable} nem olvasható ledger`:""}`);
  });}
  async function resumeCoverTask(id:string){await run(async()=>{
    if(rememberedUpload()) throw new Error("Előbb zárd le vagy állítsd helyre a feltöltést.");
    if(!/^[a-f0-9]{32}$/.test(id)) throw new Error("Érvénytelen exportazonosító.");
    const response=await fetch(`${API}?view=single-startup&id=${encodeURIComponent(id)}`,{cache:"no-store"});
    if(!response.ok) await responseJson(response);
    const bytes=new Uint8Array(await response.arrayBuffer()), digest=hex(sha256(bytes)), startup=JSON.parse(new TextDecoder().decode(bytes));
    const slot=startup.books?.[0];
    if(digest!==response.headers.get("X-Shiori-Startup-Sha")||startup.exportId!==id||startup.books?.length!==1||slot?.book?.id!==singleId||!(startup.styleVersion===FINISHED_STYLE||startup.styleVersion===ILLUSTRATION_STYLE)) throw new Error("Ez nem a kiválasztott könyv megfelelő exportja.");
    setSingleStyle(startup.styleVersion);setSingleOverrides({preferredLayout:slot.preferredLayout,preferredPalette:slot.preferredPalette,preferredVisualFamily:slot.preferredVisualFamily,visualBrief:slot.visualBrief});
    setHankoMode("add");setDesign(defaultEditorialIllustrationDesign);chooseImage(null);setBoundExport(id);setTaskInput(id);
    setSuccess("A mentett export visszatöltve. Az esetleges elavulást a natív preflight ellenőrzi.");
  });}
  async function copyBrief(){await run(async()=>{await navigator.clipboard.writeText(artBrief);setSuccess("A művészeti brief a vágólapon van.");});}
  async function exportStartup(transport:"json"|"zip") { await run(async () => {
    if (!selected.length) throw new Error("Válassz 1–12 könyvet.");
    const response = await fetch(API, { method: "POST", cache: "no-store", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "export", styleVersion, transport, selection: selected.map(bookId => ({ bookId, ...setting(bookId) })) }) });
    if (!response.ok) { const data = await response.json(); throw new Error(data.error ?? "Export hiba."); }
    const blob = await response.blob(), url = URL.createObjectURL(blob), anchor = document.createElement("a");
    anchor.href = url; anchor.download = /filename="([^"]+)"/.exec(response.headers.get("content-disposition") ?? "")?.[1] ?? "shiori-cover-startup.zip"; anchor.click(); setTimeout(() => URL.revokeObjectURL(url), 10000);
    setLastExport(response.headers.get("X-Shiori-Export-Id")??"");
    setSuccess(`A szerver által hitelesített Startup ${transport.toUpperCase()} elkészült.`);
  }); }
  async function upload(input:File|null|(()=>Promise<File>)) { if (!input) return; await run(async () => {
    const file=typeof input==="function"?await input():input;
    if (file.size < 22 || file.size > 260_000_000) throw new Error("A csomag mérete nem megengedett.");
    const controller = new AbortController(); abort.current = controller;
    const hasher = sha256.create();
    for (let offset = 0; offset < file.size; offset += CHUNK) { if (controller.signal.aborted) throw new Error("A feltöltés megszakadt."); hasher.update(new Uint8Array(await file.slice(offset, offset + CHUNK).arrayBuffer())); setProgress(Math.round(offset / file.size * 15)); }
    const zipSha = hex(hasher.digest());
    const remembered = rememberedUpload();
    let id = "", received = 0;
    if (remembered && remembered.size === file.size && remembered.sha === zipSha) {
      const status = await uploadStatus(remembered);
      if (status?.state === "preflight") { await restoreReview(remembered, status.preflightId); return; }
      if (status?.state === "open") { id = remembered.id; received = status.received; }
      else if (status && !["expired", "cancelled"].includes(status.state)) throw new Error("Ismeretlen feltöltési állapot.");
    } else if (remembered) {
      throw new Error("Másik Result session van megjegyezve. Előbb állítsd helyre vagy felejtsd el a helyi azonosítóját.");
    }
    if (!id) { const created = await post({ action: "upload-create", totalBytes: file.size, zipSha }); id = created.id; localStorage.setItem(UPLOAD_KEY, JSON.stringify({ id, name: file.name, size: file.size, sha: zipSha })); }
    if (!Number.isSafeInteger(received) || received < 0 || received > file.size || (received !== file.size && received % CHUNK !== 0)) throw new Error("Nem folytatható chunk határ.");
    setSessionId(id);
    for (let offset = received; offset < file.size; offset += CHUNK) {
      if (controller.signal.aborted) throw new Error("A feltöltés megszakadt.");
      const chunk = new Uint8Array(await file.slice(offset, offset + CHUNK).arrayBuffer());
      const digest = hex(sha256(chunk));
      const response = await fetch(`${API}?id=${id}`, { method: "PUT", signal: controller.signal, headers: { "Content-Type": "application/octet-stream", "X-Chunk-Index": String(Math.floor(offset / CHUNK)), "X-Chunk-Offset": String(offset), "X-Chunk-Sha256": digest }, body: chunk });
      await responseJson(response); setProgress(15 + Math.round((offset + chunk.length) / file.size * 65));
    }
    if (controller.signal.aborted) throw new Error("A feltöltés megszakadt.");
    const completed = await post({ action: "complete", id });
    await restoreReview({ id, name: file.name, size: file.size, sha: zipSha }, completed.preflightId);
  }); }
  async function restoreReview(saved: RememberedUpload, preflightId: string) {
    if (!/^[a-f0-9]{32}$/.test(preflightId)) throw new Error("Hiányzó preflight azonosító.");
    const review = await responseJson(await fetch(`${API}?view=preflight&id=${preflightId}`, { cache: "no-store" }));
    if (review.id !== preflightId || review.resultSha !== saved.sha) throw new Error("A preflight azonossága nem igazolható.");
    setSessionId(saved.id); setPreflight(review); setProgress(100); setView("proposals");
    setSuccess("Az előnézet elkészült. A javaslat mentése és aktiválása külön megerősítést igényel.");
  }
  async function recoverUpload() { await run(async () => {
    const saved = rememberedUpload(); if (!saved) throw new Error("Nincs megjegyzett feltöltés.");
    const status = await uploadStatus(saved);
    if (status?.state === "preflight") { await restoreReview(saved, status.preflightId); return; }
    if (status?.state === "open" && status.received === saved.size) {
      const completed = await post({ action: "complete", id: saved.id });
      await restoreReview(saved, completed.preflightId); return;
    }
    if (status?.state === "open") { setSessionId(saved.id); setProgress(Math.round(status.received / saved.size * 80));
      const draft=JSON.parse(localStorage.getItem(SINGLE_KEY)??"null") as {key:string;manifest:string}|null;
      if(draft){const choice=JSON.parse(draft.key) as SingleCoverSelection & {typography?:LivingTypography;illustrationDesign?:IllustrationDesign;finishedDesign?:FinishedDesign};if(!choice || !bookById.has(choice.bookId) || !validFamilyPalette(choice.preferredVisualFamily,choice.preferredPalette,choice.finishedDesign?FINISHED_STYLE:choice.illustrationDesign?ILLUSTRATION_STYLE:LIVING_STYLE) || !(choice.finishedDesign?["F"]:["B","D"]).includes(choice.preferredLayout) || (choice.finishedDesign!==undefined&&!validFinishedDesign(choice.finishedDesign)) || (choice.typography!==undefined&&!validLivingTypography(choice.typography)) || (choice.illustrationDesign!==undefined&&!validIllustrationDesign(choice.illustrationDesign)) || typeof choice.visualBrief!=="string" || choice.visualBrief.length>2000) throw new Error("Érvénytelen helyi borítótervezet.");setSingleId(choice.bookId);setSingleOverrides({preferredLayout:choice.preferredLayout,preferredPalette:choice.preferredPalette,preferredVisualFamily:choice.preferredVisualFamily,visualBrief:choice.visualBrief});setTypography(choice.typography??defaultLivingTypography);setDesign(choice.illustrationDesign??defaultIllustrationDesign);setSingleStyle(choice.finishedDesign?FINISHED_STYLE:choice.illustrationDesign?ILLUSTRATION_STYLE:LIVING_STYLE);setHankoMode(choice.finishedDesign?.hanko??"add");chooseImage(null);setView("single");setSuccess("A folytatáshoz válaszd ki újra ugyanazt a PNG-t.");}
      else {setView("export");setSuccess("A folytatáshoz válaszd ki újra ugyanazokat a Result fájlokat.");} return; }
    if (!status || ["expired", "cancelled"].includes(status.state)) { localStorage.removeItem(UPLOAD_KEY); localStorage.removeItem(SINGLE_KEY); setSessionId(""); setProgress(0); setView("export"); setSuccess("A korábbi session nem folytatható. Válassz Result fájlokat új feltöltéshez."); return; }
    throw new Error("Ismeretlen feltöltési állapot.");
  }); }
  async function cancel() {
    abort.current?.abort();
    try {
      const saved = rememberedUpload();
      if (saved) {
        const status = await uploadStatus(saved);
        if (status?.state === "preflight") { await restoreReview(saved, status.preflightId); return; }
        if (status?.state === "open") await post({ action: "upload-cancel", id: saved.id });
      }
      localStorage.removeItem(UPLOAD_KEY); localStorage.removeItem(SINGLE_KEY); setSessionId(""); setProgress(0);
    } catch (e) { setError(e instanceof Error ? e.message : "A megszakítás nem igazolható; állítsd helyre a sessiont."); }
  }
  async function confirmAction() { if (!pending || typed !== confirmation[pending.action]) return; const current = pending; setPending(null); setTyped(""); await run(async () => {
    const payload: Record<string, unknown> = { action: current.action, confirm: confirmation[current.action] };
    if (current.action === "import") { if (!preflight) throw new Error("Nincs preflight."); payload.preflightId = preflight.id; payload.etag = preflight.registryEtag; }
    if (["approve", "reject", "activate", "rollback"].includes(current.action)) {
      if (!list) throw new Error("Nincs friss registry.");
      payload.revisionIds = current.revisionIds; payload.etag = list.etag;
      payload.expectedActive = Object.fromEntries((current.revisionIds ?? []).map(id => { const r = list.revisions.find(x => x.revisionId === id); if (!r) throw new Error("Hiányzó revízió."); return [r.bookId, bookById.get(r.bookId)?.activeRevision ?? null]; }));
    }
    await post(payload);
    await refresh();
    if (current.action === "activate" || current.action === "rollback") {
      const check = await responseJson(await fetch(API, { cache: "no-store" }));
      for (const id of current.revisionIds ?? []) if (!check.books.some((b: Book) => b.activeRevision === id && b.active?.revisionId === id)) throw new Error("Az új aktív borító még nem igazolható; ellenőrizd az állapotot.");
      router.refresh();
    }
    if (current.action === "import") { setPreflight(null); localStorage.removeItem(UPLOAD_KEY); localStorage.removeItem(SINGLE_KEY); setSessionId(""); setProgress(0); }
    setSelectedApproved([]);
    setSuccess(`${confirmation[current.action]} szerveroldali visszaolvasással ellenőrizve.`);
  }); }
  async function revisePreview(p:Proposal){
    if(busy||!preflight||preflight.proposals.length!==1||!isLivingStyle(p.styleVersion)||!p.visualFamily||!validFamilyPalette(p.visualFamily,p.palette,p.styleVersion)) return;
    if(!window.confirm("Új előnézet készülhet a módosított beállításokkal. A mostani nem kerül importálásra. Folytatod?")) return;
    await run(async()=>{
    // Fetch the verified original when restoring an earlier session, not a composed cover.
    if(p.styleVersion===ILLUSTRATION_STYLE||p.styleVersion===FINISHED_STYLE){
      const response=await fetch(p.masterUrl,{cache:"no-store"});if(!response.ok)throw new Error("Az eredeti kép nem olvasható.");chooseImage(new File([await response.blob()],"source.png",{type:"image/png"}));
    }else if(singleId!==p.bookId) chooseImage(null);
    // Only forget the local reference to this completed preflight; immutable server assets stay intact.
    localStorage.removeItem(UPLOAD_KEY);localStorage.removeItem(SINGLE_KEY);setPreflight(null);setSessionId("");setProgress(0);
    setBoundExport("");setTaskInput("");
    setSingleId(p.bookId);setSingleOverrides({preferredLayout:p.layout as "B"|"D"|"F",preferredPalette:p.palette,preferredVisualFamily:p.visualFamily,visualBrief:p.concept});
    setTypography(p.typography??defaultLivingTypography);setDesign(p.illustrationDesign??defaultIllustrationDesign);setSingleStyle(p.styleVersion===FINISHED_STYLE?FINISHED_STYLE:p.styleVersion===ILLUSTRATION_STYLE?ILLUSTRATION_STYLE:LIVING_STYLE);setHankoMode(p.finishedDesign?.hanko??"add");setFrontReviewed(false);setView("single");setSuccess("Módosítsd a beállításokat, majd készíts új előnézetet.");
    });
  }
  const counts = useMemo(() => Object.fromEntries(["fallback", "staged", "approved", "active", "stale"].map(key => [key, list?.books.filter(b => b.state === key).length ?? 0])), [list]);
  return <section className={styles.studio} aria-label="Shiori Borítóműhely">

    {diagnostic && <div role="alert" className={styles.error}><p>{diagnostic}</p>{diagnostic.includes("inicializálva") && <button type="button" onClick={() => setPending({ action: "init" })}>Registry inicializálása</button>}</div>}
    {list && <>
      <details className={styles.inventory}><summary>Könyvtári borítóállapotok</summary><div className={styles.counts} aria-label="Borítóállapotok">{Object.entries(counts).map(([key, value]) => <span key={key}>{stateLabel(key)}: <strong>{value}</strong></span>)}</div><button type="button" disabled={busy} onClick={() => void refresh()}>Frissítés</button></details>
      <div className={styles.tabs} role="tablist" aria-label="Borítóműhely nézetek">
        {(["single", "export", "proposals", "active"] as const).map((key, index) => <button key={key} type="button" role="tab" aria-selected={view === key} disabled={busy} onClick={() => {if(key==="single"&&preflight?.proposals.length===1&&isLivingStyle(preflight.proposals[0].styleVersion)){void revisePreview(preflight.proposals[0]);return;}setView(key);if(key==="export"){setBoundExport("");setTaskInput("");setCoverTasks([]);setTaskNotice("");setSingleId("");setSingleOverrides({});setTypography(defaultLivingTypography);setDesign(defaultEditorialIllustrationDesign);setSingleStyle(FINISHED_STYLE);setHankoMode("add");chooseImage(null);}}}>{["Egy könyv", "Haladó export / import", "Javaslatok", "Aktív borítók / revíziók"][index]}</button>)}
      </div>
      {view === "single" && <>

        <label>Könyv<select value={singleId} disabled={busy} onChange={e=>selectSingle(e.target.value)}><option value="">Válassz könyvet</option>{list.books.map(book=><option key={book.id} value={book.id}>{name(book,book.id)}</option>)}</select></label>
        {singleBook && <section className={styles.singleCard}>
          <div className={styles.bookHeading}><h4>{singleBook.title}</h4><p>{singleBook.coverAuthor??singleBook.author} · {stateLabel(singleBook.state)} · {styleLabel(singleStyle)}</p></div>
          <fieldset className={styles.choiceField}><legend>Borító forrása</legend><div className={styles.choices}>{[[FINISHED_STYLE,"Kész borító"],[ILLUSTRATION_STYLE,"Borító összeállítása"]].map(([value,label])=><button type="button" key={value} aria-pressed={singleStyle===value} disabled={busy} onClick={()=>{setSingleStyle(value);setSingleOverrides({});setHankoMode("add");chooseImage(null);}}>{label}</button>)}</div></fieldset>
          {list?.localMode && <section className={styles.choiceField}>
            <h4>GPT borítófeladat</h4>
            <div className={styles.actions}><button type="button" disabled={busy} onClick={()=>void startCoverTask()}>Új Startup ZIP készítése</button><button type="button" disabled={busy} onClick={()=>void loadCoverTasks()}>Mentett exportok</button></div>
            {taskNotice&&<p role="status">{taskNotice}</p>}
            {coverTasks.length>0&&<label>Korábbi export<select value={coverTasks.some(t=>t.id===taskInput)?taskInput:""} disabled={busy} onChange={e=>setTaskInput(e.target.value)}><option value="">Válassz exportot</option>{coverTasks.map(t=><option key={t.id} value={t.id}>{new Date(t.createdAt).toLocaleString("hu-HU")} · {styleLabel(t.styleVersion)} · {t.state==="accepted"?"elfogadott":t.state==="review"?"felülvizsgálat":t.state==="rejected"?"elutasított":"nyitott"}</option>)}</select></label>}
            <label>Exportazonosító<input value={taskInput} disabled={busy} onChange={e=>setTaskInput(e.target.value)} /></label><div className={styles.actions}><button type="button" disabled={busy||!taskInput} onClick={()=>void resumeCoverTask(taskInput)}>Feladat folytatása</button></div>
            {boundExport&&<><p role="status">Kötött export: {boundExport}. A könyv és az eredeti natív beállítások azonosságát az import ellenőrzi. Ha más művészeti beállítást választasz, új export szükséges.</p><div className={styles.actions}><button type="button" disabled={busy} onClick={()=>void run(()=>downloadBoundZip(boundExport))}>Ugyanaz a ZIP</button><button type="button" disabled={busy} onClick={()=>{setBoundExport("");setTaskInput("");chooseImage(null);}}>Feladat leválasztása</button></div></>}
          </section>}
          <div className={styles.workbench}>
            <div className={styles.artStage} tabIndex={0} aria-label="Borítókép átvétele: Ctrl+V beillesztés" onPaste={event=>{
              if(busy) return;
              const file=[...event.clipboardData.files].find(item=>item.type==="image/png");
              if(!file) return;
              event.preventDefault();
              if(file.size<1||file.size>20_000_000){setError("A PNG mérete nem megengedett.");return;}
              chooseImage(new File([file],"beillesztett-kep.png",{type:"image/png"}));
              setSuccess("A vágólap képe betöltve. Ellenőrizd a kiválasztott könyvet és a borítót az előnézet előtt.");
            }}>
              {localArtUrl?<img className={`${styles.stageCover} ${singleStyle===ILLUSTRATION_STYLE?styles.alphaStage:""}`} src={localArtUrl} alt={finished?"Kiválasztott kész borító":"Kiválasztott feliratmentes festmény"}/>:singleBook.active?.url?<img className={styles.stageCover} src={singleBook.active.url} alt="Aktív borító"/>:<div className={styles.stagePlaceholder} style={{background:livingPalettes[single.preferredPalette].cloth}}><span>{singleBook.title}</span><small>Még nincs új kép</small></div>}
              <small>{localArtUrl?(finished?"Kiválasztott kész borító":"Kiválasztott illusztráció"):singleBook.active?.url?"Jelenlegi borító":"Vászonminta"}</small>
              <label className={styles.filePick}>{finished?"Kész frontborító PNG":"Felirat nélküli illusztráció"}<input key={`${singleId}-${singleStyle}`} type="file" accept=".png,image/png" disabled={busy} onChange={e=>chooseImage(e.target.files?.[0]??null)}/></label>
              <button type="button" disabled={busy} onClick={()=>void pasteImage()}>PNG beillesztése a vágólapról</button>
              {!finished&&list.revisions.some(r=>r.revisionId===singleBook.activeRevision&&r.styleVersion===ILLUSTRATION_STYLE)&&<button type="button" disabled={busy} onClick={()=>void reuseActiveIllustration()}>Aktív illusztráció újrahasználata</button>}
              {finished&&list.revisions.some(r=>r.revisionId===singleBook.activeRevision&&r.styleVersion===FINISHED_STYLE)&&<button type="button" disabled={busy} onClick={()=>void reuseActiveFinished()}>Aktív kész borító újrahasználata</button>}
              <button className={styles.primary} type="button" disabled={busy||!singleImage||(finished&&!frontReviewed)} onClick={()=>void uploadSingle()}>Előnézet készítése / frissítése</button>
            </div>
            <div className={styles.controls}>
              <label>Vizuális család<select disabled={busy} value={single.preferredVisualFamily} onChange={e=>setSingleOverrides({...singleOverrides,preferredVisualFamily:e.target.value,preferredPalette:livingFamilies[e.target.value][0]})}>{Object.entries(familyLabels).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>
              <fieldset className={styles.choiceField}><legend>{finished?"Gerincszín (a front változatlan)":"Vászon"}</legend><div className={styles.choices}>{familyPalettes(single.preferredVisualFamily,singleStyle).map(id=><button type="button" key={id} disabled={busy} aria-pressed={single.preferredPalette===id} onClick={()=>setSingleOverrides({...singleOverrides,preferredPalette:id})}><span className={styles.colorTile} style={{background:livingPalettes[id].cloth}}/>{paletteLabel(id)}</button>)}</div></fieldset>
              {!finished&&<fieldset className={styles.choiceField}><legend>Kompozíció</legend><div className={styles.choices}>{(["B","D"] as const).map(layout=><button type="button" key={layout} disabled={busy} aria-pressed={single.preferredLayout===layout} onClick={()=>setSingleOverrides({...singleOverrides,preferredLayout:layout})}><span className={`${styles.layoutTile} ${layout==="B"?styles.layoutB:styles.layoutD}`} style={{background:livingPalettes[single.preferredPalette].cloth}} aria-hidden="true"><i/></span>{layout==="B"?"B · Integrált":"D · Képablak"}</button>)}</div></fieldset>}
              <details><summary>Művészeti koncepció (opcionális)</summary><label>Motívum vagy művészeti megjegyzés<textarea disabled={busy} maxLength={2000} value={single.visualBrief} onChange={e=>setSingleOverrides({...singleOverrides,visualBrief:e.target.value})}/></label></details>
              <button type="button" disabled={busy} onClick={()=>void copyBrief()}>Művészeti brief másolása</button>
              <details><summary>Brief megtekintése</summary><pre className={styles.artBrief}>{artBrief}</pre></details>
              {finished?<>
              <label>Hivatalos Hanko<select value={hankoMode} disabled={busy} onChange={e=>{setHankoMode(e.target.value as FinishedDesign["hanko"]);setFrontReviewed(false);}}><option value="add">Hozzáadás a szabad jobb alsó sarokhoz</option><option value="embedded">A már beillesztett hivatalos Hanko megőrzése</option></select></label>
              <a href="/symbols/hanko-shiori.svg" target="_blank" rel="noreferrer">Hivatalos Hanko referenciája</a>
              <div className={styles.contrastInfo}><strong>Hiteles katalógusfeliratok</strong><p>{singleBook.coverDisplay?.title??singleBook.title}</p>{singleBook.coverDisplay?.author&&<p>{singleBook.coverDisplay.author}</p>}{singleBook.coverDisplay?.translator&&<p>Fordította: {singleBook.coverDisplay.translator}</p>}<small>A feliratok és a pecsét vizuális ellenőrzése a szerkesztő feladata, nem automatikus OCR.</small></div>
              <label className={styles.checkLine}><input type="checkbox" disabled={busy||!singleImage} checked={frontReviewed} onChange={e=>setFrontReviewed(e.target.checked)}/> Ellenőriztem a címet, krediteket, ékezeteket és {hankoMode==="add"?"a szabad pecséthelyet (nincs generált pecsét)":"a már beillesztett hivatalos Hankót"}.</label>
              <small>Fedett, álló PNG · 512–2048 px oldalanként. Nincs új címszedés vagy átszínezés.</small>
              </>:singleStyle===ILLUSTRATION_STYLE?<>
              <label>Címszedés<select disabled={busy} value={design.titleLayout??"centered"} onChange={e=>setDesign({scalePct:design.scalePct,verticalAlign:design.verticalAlign,ink:design.ink,...(e.target.value==="editorial"?{titleLayout:"editorial" as const}:{})})}><option value="editorial">Szerkesztői kollázs · aszimmetrikus</option><option value="centered">Klasszikus · középre zárt</option></select></label>
              {design.titleLayout==="editorial"&&<label>Kiemelt címszó<select disabled={busy} value={design.emphasisWord??-1} onChange={e=>setDesign({scalePct:design.scalePct,verticalAlign:design.verticalAlign,ink:design.ink,titleLayout:"editorial",...(Number(e.target.value)>=0?{emphasisWord:Number(e.target.value)}:{})})}><option value={-1}>Automatikus</option>{singleBook.title.trim().split(/\s+/u).slice(0,128).map((word,i)=><option key={i} value={i}>{word}</option>)}</select></label>}
              <label>Illusztráció mérete · {design.scalePct}%<input type="range" min={45} max={85} step={1} value={design.scalePct} disabled={busy} onChange={e=>setDesign({...design,scalePct:Number(e.target.value)})}/></label>
              <label>Elhelyezés<select disabled={busy} value={design.verticalAlign} onChange={e=>setDesign({...design,verticalAlign:e.target.value as IllustrationDesign["verticalAlign"]})}><option value="upper">Fentebb</option><option value="center">Középen</option><option value="lower">Lentebb</option></select></label>
              <label>Betűszín<select disabled={busy} value={design.ink} onChange={e=>setDesign({...design,ink:e.target.value as IllustrationDesign["ink"]})}><option value="auto">Automatikus</option><option value="#F4EFE4">Rizspapírfehér</option><option value="#FFF9ED">Meleg fehér</option><option value="#293330">Tusfekete</option></select></label>
              <small>A vászon és a felirat Shiori-oldalon készül. B: valódi átlátszó PNG; D: önálló képmező.</small>
              </>:<><label>Betűszín<select disabled={busy} value={typography.ink} onChange={e=>setTypography({...typography,ink:e.target.value as LivingTypography["ink"]})}><option value="auto">Automatikus</option><option value="#F4EFE4">Rizspapírfehér</option><option value="#FFF9ED">Meleg fehér</option><option value="#293330">Tusfekete</option></select></label>
              <label className={styles.checkLine}><input type="checkbox" disabled={busy} checked={typography.toneCorrection} onChange={e=>setTypography({...typography,toneCorrection:e.target.checked})}/> Opcionális háttértónus-korrekció</label>
              <small>Alapból az eredeti vászon változatlan. Az előnézet jelzi a cím és a kisebb feliratok kontrasztját.</small></>}
            </div>
          </div>
        </section>}
        <div className={styles.actions}><button type="button" disabled={busy} onClick={()=>void recoverUpload()}>Korábbi feltöltés helyreállítása</button><button type="button" disabled={busy} onClick={()=>{if(window.confirm("Csak a helyi session azonosítóját felejtsük el?")){localStorage.removeItem(UPLOAD_KEY);localStorage.removeItem(SINGLE_KEY);setSessionId("");setProgress(0);setPreflight(null);}}}>Helyi session elfelejtése</button>{busy&&sessionId&&<button type="button" onClick={()=>void cancel()}>Megszakítás</button>}</div>
        {!!progress&&<progress max={100} value={progress} aria-label="Feltöltési és ellenőrzési folyamat"/>}
      </>}
      {view === "export" && <>
        <p>Válassz 1–12 élő katalóguskönyvet. A stílus és a művészeti javaslatok csak kiindulópontok.</p>
        <label>Stílusverzió<select disabled={busy} value={styleVersion} onChange={e=>{setStyleVersion(e.target.value);setSettings({});setLastExport("");}}><option value={LIVING_STYLE}>Living Cloth v2 (pilot)</option><option value={CLASSIC_STYLE}>Classic Cloth v1</option></select></label>
        <div className={styles.filters}><label>Keresés<input value={query} onChange={e => setQuery(e.target.value)} placeholder="Cím vagy szerző" /></label><label>Tradíció<select value={tradition} onChange={e => setTradition(e.target.value)}><option value="">Mind</option>{[...new Set(list.books.map(b => b.tradition))].map(x => <option key={x}>{x}</option>)}</select></label><label>Borítóállapot<select value={state} onChange={e => setState(e.target.value)}><option value="">Mind</option>{Object.keys(counts).map(x => <option key={x}>{x}</option>)}</select></label></div>
        <p>{selected.length}/12 kiválasztva</p>
        <div className={styles.bookList}>{books.map(book => <article key={book.id} className={styles.bookRow}>
          <label><input type="checkbox" checked={selected.includes(book.id)} disabled={busy || (!selected.includes(book.id) && selected.length >= 12)} onChange={() => choose(book.id)} /><strong>{name(book, book.id)}</strong><small>{book.tradition} · {book.state}</small></label>
          {selected.includes(book.id) && <div className={styles.bookOptions}><label>Layout<select value={setting(book.id).preferredLayout} onChange={e => changeSetting(book.id, { preferredLayout: e.target.value as "B" | "D" })}><option>B</option><option>D</option></select></label>{styleVersion===LIVING_STYLE && <label>Vizuális család<select value={setting(book.id).preferredVisualFamily} onChange={e=>changeSetting(book.id,{preferredVisualFamily:e.target.value,preferredPalette:livingFamilies[e.target.value][0]})}>{Object.entries(familyLabels).map(([k,label])=><option key={k} value={k}>{label}</option>)}</select></label>}<label>Paletta<select value={setting(book.id).preferredPalette} onChange={e => changeSetting(book.id, { preferredPalette: e.target.value })}>{palettesFor(book.id).map(p => <option key={p} value={p}>{paletteLabel(p)}</option>)}</select>{styleVersion===LIVING_STYLE && <span className={styles.swatch} style={{background:livingPalettes[setting(book.id).preferredPalette]?.cloth}} aria-label={paletteLabel(setting(book.id).preferredPalette)} />}</label><label className={styles.brief}>Vizuális brief (opcionális)<textarea maxLength={2000} value={setting(book.id).visualBrief} onChange={e => changeSetting(book.id, { visualBrief: e.target.value })} /></label></div>}
        </article>)}</div>
        <div className={styles.actions}><button type="button" disabled={busy || !selected.length} onClick={() => void exportStartup("json")}>Startup JSON letöltése</button><button type="button" disabled={busy || !selected.length} onClick={() => void exportStartup("zip")}>Startup ZIP letöltése</button>{lastExport && <a href={`${API}?view=startup-zip&id=${lastExport}`}>Ugyanazon export ZIP-je (spec és korábbi masterek)</a>}</div>
        <h4>Living Cloth · PNG + JSON feltöltése</h4>
        <p>Válassz egy borítóleíró JSON-t és a slotok szerinti s001.png, s002.png… képeket. Nem kell külső előnézet vagy ZIP.</p>
        <label>Result JSON<input type="file" accept=".json,application/json" disabled={busy} onChange={e=>setDirectManifest(e.target.files?.[0]??null)}/></label>
        <label>Felirat nélküli PNG-k<input type="file" multiple accept=".png,image/png" disabled={busy} onChange={e=>setDirectImages(Array.from(e.target.files??[]))}/></label>
        {directImages.length>0 && <p>{directImages.map(f=>f.name).join(", ")}</p>}
        <button type="button" disabled={busy||!directManifest} onClick={()=>{if(directManifest) void upload(()=>directUploadFile(directManifest,directImages));}}>PNG + JSON ellenőrzése</button>
        <h4>Result ZIP feltöltése</h4><div className={styles.actions}><button type="button" disabled={busy} onClick={() => void recoverUpload()}>Korábbi feltöltés helyreállítása</button><button type="button" disabled={busy} onClick={() => { if (window.confirm("Csak a helyi session azonosítóját felejtsük el? A szerveren tárolt adatok nem törlődnek.")) { localStorage.removeItem(UPLOAD_KEY); localStorage.removeItem(SINGLE_KEY); setSessionId(""); setProgress(0); setPreflight(null); } }}>Helyi session elfelejtése</button></div><label>Result ZIP<input type="file" accept=".zip,application/zip" disabled={busy} onChange={e => { setFile(e.target.files?.[0] ?? null); setProgress(0); setPreflight(null); }} /></label>
        <div className={styles.actions}><button type="button" disabled={busy || !file} onClick={() => void upload(file)}>Feltöltés és preflight</button>{busy && sessionId && <button type="button" onClick={() => void cancel()}>Megszakítás</button>}</div>
        {!!progress && <progress max={100} value={progress} aria-label="Feltöltési és ellenőrzési folyamat">{progress}%</progress>}
      </>}
      {view === "proposals" && <>
        {preflight && <section className={styles.preflight}><h4>Ellenőrzött borítótervek</h4><details><summary>Technikai részletek</summary><p className={styles.hashLine}>Export: {preflight.exportId} · Result SHA: {preflight.resultSha} · {preflight.proposals.length} javaslat · {preflight.skipped.length} kihagyás</p></details>
          <div className={styles.previewModes}><button type="button" onClick={() => setLight(!light)}>{light ? "Éjszakai háttér" : "Nappali háttér"}</button></div>
          <div className={`${styles.contactSheet} ${light ? styles.day : styles.night}`}>{preflight.proposals.map(p => <article key={p.slotId} className={styles.proposal}>
            <h5>{p.slotId} · {name(bookById.get(p.bookId), p.bookId)}</h5><p>{styleLabel(p.styleVersion)} · {p.layout==="F"?"Teljes front":p.layout} · {paletteLabel(p.palette)} · {familyLabel(p.visualFamily)} · {p.concept}</p>
            <div className={styles.reviewGrid}>
              <figure className={styles.heroPreview}><button type="button" onClick={()=>setZoom(p.previewUrl)} aria-label="Borító nagyítása"><img src={p.previewUrl} alt="Hiteles szerverkompozit"/></button><figcaption>Új borító · kattintásra nagyítható</figcaption></figure>
              <div className={styles.reviewAside}>
                {p.contrastReport&&<div className={styles.contrastInfo} role="status"><strong>{p.contrastReport.warning?"Olvashatósági figyelmeztetés":"Kontraszt megfelelő a műhely célértékeihez"}</strong><p>Cím: {p.contrastReport.title.toFixed(2)}:1 (cél 3:1){p.contrastReport.secondary!==null&&<> · kisebb feliratok: {p.contrastReport.secondary.toFixed(2)}:1 (cél 4,5:1)</>}</p><p>Betűszín: {p.contrastReport.ink} · Tónuskorrekció: {Math.round(p.contrastReport.correction*100)}%</p>{p.contrastReport.warning&&<small>Nem tiltja az importot; ellenőrizd a miniatűrt és szükség esetén válassz másik betűszínt.</small>}</div>}
                <div className={styles.mini}><img src={p.thumbnailUrl} alt="Borító miniatűr"/><span>Miniatűr</span>{isLivingStyle(p.styleVersion)&&<div className={styles.spineSample} style={{background:livingSpinePalette(p.palette).spineTone,color:livingSpinePalette(p.palette).text}}><span>{visibleSpineCredit(bookById.get(p.bookId)?.coverAuthor??bookById.get(p.bookId)?.author??"",p.styleVersion)}</span><strong>{bookById.get(p.bookId)?.title}</strong><i aria-hidden="true"/></div>}{isLivingStyle(p.styleVersion)&&<span>Gerincminta</span>}</div>
                {onPreviewRoom && <button type="button" disabled={busy} onClick={()=>onPreviewRoom({bookId:p.bookId,cover:{revisionId:`preview-${p.revisionId}`,url:p.previewUrl,thumbnailUrl:p.thumbnailUrl,styleVersion:p.styleVersion,...(isLivingStyle(p.styleVersion)?livingSpinePalette(p.palette):{})}})}>Polcpróba a könyvtárban (aktiválás nélkül)</button>}
                {preflight.proposals.length===1&&isLivingStyle(p.styleVersion)&&<button type="button" disabled={busy} onClick={()=>void revisePreview(p)}>Beállítások finomítása · új előnézet</button>}
                <details><summary>Jelenlegi borító és mesterkép</summary><div className={styles.images}>{bookById.get(p.bookId)?.active?.url&&<figure><img src={bookById.get(p.bookId)!.active!.url} alt="Jelenlegi aktív borító" onClick={()=>setZoom(bookById.get(p.bookId)!.active!.url)}/><figcaption>Jelenlegi</figcaption></figure>}{p.externalUrl&&<figure><img src={p.externalUrl} alt="Külső előnézet" onClick={()=>setZoom(p.externalUrl??"")}/><figcaption>Külső előnézet</figcaption></figure>}<figure><img src={p.masterUrl} alt={p.styleVersion===FINISHED_STYLE?"Eredeti kész frontborító":"Felirat nélküli mesterkép"} onClick={()=>setZoom(p.masterUrl)}/><figcaption>Mesterkép</figcaption></figure></div></details>
              </div>
            </div>
          </article>)}</div>
          {preflight.skipped.map(s => <p key={s.slotId}>{s.slotId}: kihagyva — {s.reason}</p>)}
          <button type="button" disabled={busy} onClick={() => setPending({ action: "import" })}>Importálás javaslatként</button>
        </section>}
        {!preflight && <p>Az előkészített javaslat itt jelenik meg a feltöltés után. A már importált javaslatok alább kezelhetők.</p>}
        {list.revisions.filter(r => r.status === "staged" || r.status === "approved").sort((a,b)=>Number(b.bookId===singleId)-Number(a.bookId===singleId)).map(r => <article key={r.revisionId} className={styles.revision}><img src={revisionImage(r.revisionId, "thumbnail")} alt="Borító miniatűr" /><div><strong>{name(bookById.get(r.bookId), r.bookId)}</strong><p>{stateLabel(r.status)} · {styleLabel(r.styleVersion)} · {r.layout==="F"?"Teljes front":r.layout} · {paletteLabel(r.palette)} · {familyLabel(r.visualFamily)}</p><small>{r.concept}</small><div className={styles.actions}>{r.status === "staged" && <button type="button" disabled={busy} onClick={() => setPending({ action: "approve", revisionIds: [r.revisionId] })}>Jóváhagyás</button>}<button type="button" disabled={busy} onClick={() => setPending({ action: "reject", revisionIds: [r.revisionId] })}>Elutasítás</button>{r.status === "approved" && <><label><input type="checkbox" checked={selectedApproved.includes(r.revisionId)} onChange={() => setSelectedApproved(ids => ids.includes(r.revisionId) ? ids.filter(x => x !== r.revisionId) : [...ids, r.revisionId])} /> Tömeges aktiválásra</label><button type="button" disabled={busy} onClick={() => setPending({ action: "activate", revisionIds: [r.revisionId] })}>Aktiválás</button></>}</div></div></article>)}
        {!!selectedApproved.length && <button type="button" disabled={busy} onClick={() => setPending({ action: "activate", revisionIds: selectedApproved })}>{selectedApproved.length} jóváhagyott borító aktiválása</button>}
      </>}
      {view === "active" && <>
        <p>Az aktív borító csak a hiteles, aktuális katalógusadatokkal jelenik meg. Az elavult rekord az alapborítóra vált.</p>
        {list.revisions.filter(r => r.status === "active" || r.status === "superseded").map(r => <article key={r.revisionId} className={styles.revision}><img src={revisionImage(r.revisionId, "thumbnail")} alt="Borító miniatűr" /><div><strong>{name(bookById.get(r.bookId), r.bookId)}</strong><p>{stateLabel(r.status)} · {styleLabel(r.styleVersion)} · {r.layout==="F"?"Teljes front":r.layout} · {paletteLabel(r.palette)} · {familyLabel(r.visualFamily)}</p><small>{r.revisionId}</small>{r.status === "superseded" && <button type="button" disabled={busy} onClick={() => setPending({ action: "rollback", revisionIds: [r.revisionId] })}>Történeti revízió visszaállítása</button>}</div></article>)}
      </>}
    </>}
    {error && <p role="alert" className={styles.error}>{error}</p>}{success && <p role="status">{success}</p>}
    {pending && <div className={styles.confirmBackdrop} role="presentation"><div role="dialog" aria-modal="true" aria-label="Borítóműhely megerősítés" className={styles.confirm} onKeyDown={e => { if (e.key === "Escape") { e.stopPropagation(); setPending(null); setTyped(""); } }}><h4>{confirmation[pending.action]}</h4><p>Írd be pontosan: <strong>{confirmation[pending.action]}</strong></p><input autoFocus value={typed} onChange={e => setTyped(e.target.value)} /><div className={styles.actions}><button type="button" onClick={() => { setPending(null); setTyped(""); }}>Mégse</button><button type="button" disabled={typed !== confirmation[pending.action] || busy} onClick={() => void confirmAction()}>Megerősítés</button></div></div></div>}
    {zoom && <div className={styles.confirmBackdrop} onClick={() => setZoom("")}><div role="dialog" aria-modal="true" aria-label="Borító nagyítva" className={styles.zoom} onClick={e => e.stopPropagation()} onKeyDown={e => { if (e.key === "Escape") { e.stopPropagation(); setZoom(""); } }}><button type="button" onClick={() => setZoom("")} aria-label="Nagyítás bezárása">Bezárás</button><img src={zoom} alt="Nagyított borító" /></div></div>}
  </section>;
}
