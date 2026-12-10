import { readReviewRegistry, reconcileReviews, makeReviewDraft, type ReviewRegistry } from "./asana-review-persistence.ts";
import { ACTIONS, DIMENSIONS, ROLES, VERDICTS, reviewRows } from "./asana-review-workspace.ts";
import { RESULT_SCHEMA } from "./asana-review-result.ts";
import type { Pose } from "@/lib/yogiKnowledgeSchema";
import { resolveYogiImageUrl } from "../../../lib/yogiImageUrl.ts";
import { buildReviewZip, detectReviewImage, fitCanvas, inspectAlpha, jsonFile, MAX_REVIEW_BYTES, sha256, textFile, type ReviewFile } from "./asana-review-zip.ts";
const MAX_IMAGE = 8 * 1024 * 1024;
const CELL = 300, LABEL = 53, GRID = 4;
const SNAPSHOT = "/api/admin/yogi-knowledge/poses";
const SLOTS = ["mannequin_angled", "mannequin_front"] as const;
function canvas(w: number, h: number) {
  const el = document.createElement("canvas"); el.width = w; el.height = h;
  const ctx = el.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("A böngésző nem támogatja a képfeldolgozást.");
  return { el, ctx };
}
export async function snapshot(signal: AbortSignal): Promise<{ poses: Pose[]; revision: string }> {
  const res = await fetch(SNAPSHOT, { cache: "no-store", credentials: "same-origin", signal });
  if (!res.ok) throw new Error("Az aktuális ászanatár nem olvasható.");
  const value = await res.json();
  if (!Array.isArray(value.poses) || typeof value.revision !== "string") throw new Error("Érvénytelen katalógusválasz.");
  return value;
}
export function imageUrl(ref: string) {
  if (/^\/api\/admin\/kcl\/yasuragi\/image\/[a-f0-9]{64}\.(?:png|webp)$/.test(ref)) return resolveYogiImageUrl(ref);
  // Reuse existing authenticated proxy; only known image paths, never arbitrary URLs.
  if (/^\/yogi-images\/[a-zA-Z0-9_./-]+$/.test(ref) && !ref.includes("..")) return resolveYogiImageUrl(ref);
  try { const u = new URL(ref); if (u.protocol === "https:" && !u.username && !u.password && !u.port && !u.search && !u.hash && /^\/yogi\/images\/[a-zA-Z0-9_./-]+$/.test(u.pathname) && !u.pathname.includes("..")) return resolveYogiImageUrl(ref); } catch { /* unsupported */ }
  return "";
}
export async function readImage(url: string, signal: AbortSignal) {
  const response = await fetch(url, { cache: "no-store", credentials: "same-origin", signal, redirect: "error" });
  if (!response.ok || !response.body) throw new Error(`HTTP ${response.status}`);
  const reader = response.body.getReader(), chunks: Uint8Array[] = [];
  let size = 0;
  try { for (;;) { const { done, value } = await reader.read(); if (done) break; size += value.length; if (size > MAX_IMAGE) { await reader.cancel(); throw new Error("Kép méretkorlát"); } chunks.push(value); } }
  finally { reader.releaseLock(); }
  const bytes = new Uint8Array(size); let off = 0; for (const chunk of chunks) { bytes.set(chunk, off); off += chunk.length; }
  return bytes;
}
function label(ctx: CanvasRenderingContext2D, value: string, x: number, y: number) {
  ctx.fillText(value, x + 7, y, CELL - 14);
}
export async function createAsanaReviewExport(signal: AbortSignal, progress: (text: string) => void, referenceFile?: File, targetPoseId = "") {
  const start = await snapshot(signal);
  const targets = targetPoseId ? start.poses.filter(pose => pose.id === targetPoseId) : start.poses;
  if (targetPoseId && targets.length !== 1) throw new Error("A kért ászana nem található egyértelműen. Nincs másik rekordra váltás.");
  let registry:ReviewRegistry|null=null;
  try {registry=await readReviewRegistry(signal);} catch {signal.throwIfAborted(); /* export remains possible, explicitly marked unavailable */}
  if (start.poses.length > 500) throw new Error("A katalógus meghaladja az export 500 rekordos korlátját.");
  const exportId = crypto.randomUUID(), generatedAt = new Date().toISOString();
  const files: ReviewFile[] = []; let total = 0;
  const add = (file: ReviewFile) => { total += file.bytes.length; if (total > MAX_REVIEW_BYTES - 1024 * 1024) throw new Error("A teljes export túl nagy ehhez a böngészős csomaghoz."); files.push(file); };
  const rows = [], pages = [];
  const catalogue = start.poses.map(p => ({ id:p.id, slug:p.slug, nameHu:p.name_hu, nameEn:p.name_en, sanskritName:p.sanskrit_name ?? null, category:p.category, status:p.status, contentStatus:p.content_status, validated:p.validated, summary:p.summary, setup:p.setup, entry:p.entry, hold:p.hold, exit:p.exit, alignmentCues:p.alignment_cues, props:p.props }));
  // Include all primary slots (including missing); secondary slots only when present.
  const items = start.poses.flatMap((pose, i) => targetPoseId && pose.id !== targetPoseId ? [] : SLOTS.filter(slot => slot === "mannequin_angled" || Boolean(pose[slot]?.asset_ref)).map(slot => ({ pose, i, slot })));
  for (let first = 0; first < items.length; first += GRID * GRID) {
    const batch = items.slice(first, first + GRID * GRID), { el, ctx } = canvas(CELL * GRID, (CELL + LABEL) * Math.ceil(batch.length / GRID));
    ctx.fillStyle = "#fff"; ctx.fillRect(0,0,el.width,el.height);
    const pagePath: string = `contact-sheets/overview-${String(pages.length + 1).padStart(3,"0")}.png`;
    const pageItems = [];
    for (const [j, { pose, i, slot }] of batch.entries()) {
      signal.throwIfAborted(); progress(`Kép ${first+j+1}/${items.length}: ${pose.name_hu}`);
      const x = j % GRID * CELL, y = Math.floor(j/GRID) * (CELL+LABEL);
      const ref = pose[slot]?.asset_ref ?? null;
      const row = { poseId:pose.id, slug:pose.slug, slot, catalogueStatus:pose.status, contentStatus:pose.content_status, imageStatus:pose[slot]?.status ?? "missing", file:null as string|null, checksum:null as string|null, state:ref ? "unavailable" : "missing", reason:null as string|null, technical:null as ReturnType<typeof inspectAlpha>|null, qa:{ identity:"pending", style:"pending", anatomy:"pending", scale:"pending", publication:"pending" } };
      ctx.fillStyle="#f3f1ed"; ctx.fillRect(x,y,CELL,CELL);
      if (ref) {
        let bitmap: ImageBitmap | undefined;
        try {
          const url = imageUrl(ref); if (!url) throw new Error("Nem támogatott képhivatkozás");
          const bytes = await readImage(url,signal), format = detectReviewImage(bytes);
          if (!format) throw new Error("Nem támogatott képfájl");
          // Preserve bytes even if browser decoding or pixel inspection fails.
          const safeSlug = pose.slug.replace(/[^a-zA-Z0-9_-]/g,"_").slice(0,80) || "pose";
          const path = `images/${pose.content_status === "published" ? "published" : "unpublished"}/${String(i+1).padStart(4,"0")}-${safeSlug}-${slot}.${format}`;
          const checksum = await sha256(bytes);
          add({path,bytes}); row.file=path; row.checksum=checksum; row.state="included";
          bitmap = await createImageBitmap(new Blob([bytes]));
          if (bitmap.width > 4096 || bitmap.height > 4096) throw new Error("A kép meghaladja a mérési felbontáskorlátot");
          const measurement = canvas(bitmap.width,bitmap.height); measurement.ctx.drawImage(bitmap,0,0);
          row.technical=inspectAlpha(measurement.ctx.getImageData(0,0,bitmap.width,bitmap.height).data,bitmap.width,bitmap.height);
          measurement.el.width=0; measurement.el.height=0;
          const fit=fitCanvas(bitmap.width,bitmap.height,CELL);
          ctx.drawImage(bitmap,x+fit.x,y+fit.y,fit.width,fit.height);
        } catch (err) { if (signal.aborted) throw err; if (total > MAX_REVIEW_BYTES - 1024 * 1024) throw err; row.reason=err instanceof Error ? err.message.slice(0,180) : "Képhiba"; }
        finally { bitmap?.close(); }
      }
      if (!row.technical) { ctx.fillStyle="#777";ctx.font="15px sans-serif";label(ctx, row.state === "missing" ? "Nincs kép" : "Nem megjeleníthető",x,y+CELL/2); }
      ctx.strokeStyle="#d0ccc5"; ctx.strokeRect(x+.5,y+.5,CELL-1,CELL-1);
      ctx.fillStyle="#262626"; ctx.font="bold 13px sans-serif"; label(ctx,`${i+1}. ${pose.slug}`,x,y+CELL+15);
      ctx.font="12px sans-serif"; label(ctx,`${slot === "mannequin_front" ? "front" : "angled"} · ${pose.content_status} · ${row.state}`,x,y+CELL+31);
      label(ctx,row.technical ? `${row.technical.width} × ${row.technical.height} · ${row.technical.alphaState}` : "Mérés függőben",x,y+CELL+46);
      rows.push(row); pageItems.push({poseId:pose.id,slot,cell:j});
    }
    const png = await new Promise<Blob>((resolve,reject)=>el.toBlob(b=>b?resolve(b):reject(new Error("Contact sheet exporthiba")),"image/png"));
    add({path:pagePath,bytes:new Uint8Array(await png.arrayBuffer())}); el.width=0;el.height=0;
    pages.push({path:pagePath,items:pageItems});
  }
  progress("Revízió és ellenőrzőösszegek ellenőrzése…");
  const end = await snapshot(signal);
  // Compare image references and actual exported fields too, in case overrides changed independently of the head.
  if (end.revision !== start.revision || JSON.stringify(end.poses) !== JSON.stringify(start.poses)) throw new Error("Az ászanatár export közben megváltozott. Indíts új exportot.");
  add(jsonFile("catalogue/poses.json",catalogue)); add(jsonFile("catalogue/assets.json",rows)); add(jsonFile("contact-sheets/index.json",pages));
  // Use the exact bytes included in this ZIP, never infer QA from image status.
  const bySlot=new Map(rows.map(row=>[JSON.stringify([row.poseId,row.slot]),row]));
  const checked=registry?.draft?await reconcileReviews(targetPoseId ? {...registry.draft,reviews:registry.draft.reviews.filter(r=>r.poseId===targetPoseId)} : registry.draft,reviewRows(targets),async row=>bySlot.get(row.key)?.checksum??null,signal):{active:[],stale:[]};
  add(jsonFile("catalogue/qa-review.json",{schema:"yasuragi.asana-review.saved-qa-export.v1",status:registry?registry.draft?"saved":"not_saved":"unavailable",savedAt:registry?.savedAt??null,sourceRevision:registry?.draft?.catalogueRevision??null,draft:makeReviewDraft(start.revision,checked.active),inactive:checked.stale,note:"Editorial proposals only; active entries match the exported slot and image bytes. Inactive decisions are historical, not current QA."}));
  if(registry){const after=await readReviewRegistry(signal);if(after.version!==registry.version)throw new Error("A mentett QA export közben megváltozott. Indíts új exportot.");}
  let conceptAnchor: {path:string;checksum:string;status:string}|null = null;
  if (referenceFile) {
    if (referenceFile.size < 1 || referenceFile.size > MAX_IMAGE) throw new Error("A referenciakép legfeljebb 8 MiB lehet.");
    const bytes = new Uint8Array(await referenceFile.arrayBuffer()), format = detectReviewImage(bytes);
    if (!format) throw new Error("A referenciakép formátuma nem támogatott.");
    const path = `references/operator-concept-anchor.${format}`;
    conceptAnchor = {path,checksum:await sha256(bytes),status:"operator_supplied_unverified_master"};
    add({path,bytes});
  }
  add(jsonFile("references/status.json",{characterMaster:"not_configured",styleMaster:"not_configured",scaleReferenceSet:"not_configured",conceptAnchor,note:"No approved master registry exists in this source. Operator-supplied concept anchor is not automatic master approval."}));
  add(textFile("README.md","# Yasuragi asana review\nRead-only snapshot of current catalogue image slots, not historical image revisions. Original image bytes; contact sheets show full source canvas, not cropped figures. Unpublished includes draft, verified and archived content. Technical observations do not establish anatomy, identity, scale or publication approval. Missing or unreadable files are explicitly marked. catalogue/qa-review.json contains saved editorial QA matched to exported image bytes; inactive historical decisions are not current QA. An unavailable registry is not an empty registry. Reference masters are not configured; an optional operator-supplied concept anchor is labelled separately.\n"));
  add(jsonFile("review-contract.json",{schema:RESULT_SCHEMA,proposalOnly:true,sourceExportId:exportId,sourceCatalogueRevision:start.revision,requiredReviewFields:["poseId","slot","checksum","qa","role","action","notes"],qaDimensions:DIMENSIONS,verdicts:VERDICTS,roles:ROLES,actions:ACTIONS,optionalTransform:{fields:["scalePercent","offsetX","offsetY"],base:"whole_canvas_contain",origin:"canvas_center",offsetUnit:"output_px",outputCanvas:1536,scalePercentRange:[25,200],offsetRange:[-768,768],integerOnly:true,allowedActions:["rescale","reposition"],role:"illustration"},notes:["Use exact poseId, slot and checksum from catalogue/assets.json. Omit unavailable images; missing slots use null checksum, undecided role, all pending QA and create_missing or manual_review action.","Result must contain at least one review. For reposition scalePercent must be 100. Do not include corrected image bytes; render transformations via Scale Editor after review.","The importer verifies current revision and source image bytes, not a signed export registry. Review decisions remain proposals; no publication or automatic image replacement."]}));
  add(jsonFile("result-template.json",{schema:RESULT_SCHEMA,proposalOnly:true,sourceExportId:exportId,sourceCatalogueRevision:start.revision,reviews:[]}));
  add(jsonFile("apply-contract.json",{schema:"yasuragi.asana-review.apply-result.v1",proposalOnly:true,sourceExportId:exportId,sourceCatalogueRevision:start.revision,operationLimit:10,slot:"mannequin_angled",operationFields:{scale:["kind","poseId","slot","checksum","transform"],publish:["kind","poseId","slot","checksum"]},transform:{fields:["scalePercent","offsetX","offsetY"],base:"whole_canvas_contain",outputCanvas:1536,integerOnly:true,scalePercentRange:[25,200],offsetRange:[-768,768]},notes:["Use exact ID and image SHA-256 from catalogue/assets.json. Saved QA must have current sourceRevision, exact ref and checksum. Scale must match saved proposedTransform; identity/style/anatomy must be pass or warning, technical must not fail. Publish requires five QA pass, keep, illustration, canonical validated=true, verified content and image, public source URL and human confirmation.","One operation per pose, no scale and publish on the same pose. Corrected images never inherit QA; publish in a later round. Existing public images may change only after explicit approval. No hidden approval fields or image URLs.","All operations in an approved file apply as a batch, maximum ten. Separate preview recomputes source and output bytes; no upload before explicit confirmation."]}));
  add(jsonFile("apply-result-template.json",{schema:"yasuragi.asana-review.apply-result.v1",proposalOnly:true,sourceExportId:exportId,sourceCatalogueRevision:start.revision,operations:[]}));
  if (targetPoseId) {
    add(jsonFile("task-context.json",{format:"kcl.asana-image-task.v1",taskId:exportId,module:"yasuragi",targetIds:[targetPoseId],baseRevision:start.revision,proposalOnly:true}));
    add(textFile("TASK.md",`# Yasuragi – célzott képi feladat\n\nCélrekord: ${JSON.stringify(targetPoseId)}\n\nA catalogue/poses.json a teljes szöveges referencia-katalógus; a képslotok és a QA csak a célrekordhoz tartoznak. A natív manifest.json és a Result-sémák változatlanul irányadók. Az aktuális Jade Basic és a jóváhagyott stílusreferencia az Asana Studio skillből származik; az opcionálisan csatolt referencia önmagában nem jóváhagyott mester. Új vagy javított illusztráció: külön PNG, ne írj képhivatkozást a Resultba. QA esetén kizárólag a célrekord slotjaira adj javaslatot. A helyi képcsere külön emberi vizuális ellenőrzéssel történik; ne javasolj publikálást.\n`));
  }
  const fileIndex = []; for (const file of files) { signal.throwIfAborted(); fileIndex.push({path:file.path,bytes:file.bytes.length,sha256:await sha256(file.bytes)}); }
  const counts={poses:targets.length,slots:rows.length,included:rows.filter(r=>r.state==="included").length,missing:rows.filter(r=>r.state==="missing").length,unavailable:rows.filter(r=>r.state==="unavailable").length,measurementPending:rows.filter(r=>r.state==="included"&&!r.technical).length};
  add(jsonFile("manifest.json",{schema:"yasuragi.asana-review.startup.v1",exportId,generatedAt,catalogueRevision:start.revision,scope:targetPoseId?"selected-pose":"current-catalogue-all-statuses",...(targetPoseId?{targetPoseId}:{}),proposalOnly:true,counts,files:fileIndex,savedQA:{status:registry?registry.draft?"saved":"not_saved":"unavailable",active:checked.active.length,inactive:checked.stale.length,path:"catalogue/qa-review.json"},scalePolicy:{mode:"character-relative",normalizeBoundingBox:false,targetCanvas:[1536,1536],calibration:"pending"},references:{masterRegistry:"not_configured",conceptAnchor}}));
  const finalSnapshot=await snapshot(signal);
  if(finalSnapshot.revision!==start.revision||JSON.stringify(finalSnapshot.poses)!==JSON.stringify(start.poses))throw new Error("Az ászanatár export közben megváltozott. Indíts új exportot.");
  const included = rows.filter(row => row.checksum).map(row => ({ poseId: row.poseId, slot: row.slot, checksum: row.checksum }));
  if (included.length) {
    const receipt = await fetch("/api/admin/kcl/yasuragi/asana-image-export", { method: "POST", cache: "no-store", credentials: "same-origin", signal,
      headers: { "Content-Type": "application/json" }, body: JSON.stringify({ exportId, targetPoseId: targetPoseId || null, revision: start.revision, rows: included }) });
    if (!receipt.ok) throw new Error("A képi export szerveroldali forrásnyugtája nem rögzíthető. Frissítsd az ászanatárat, és indíts új exportot.");
    const registered = await receipt.json();
    if (registered.enabled && registered.exportId !== exportId) throw new Error("Eltérő képi exportnyugta.");
  }
  signal.throwIfAborted(); return {blob:buildReviewZip(files),filename:`yasuragi-asana-review-startup_${exportId}.zip`,counts};
}
