import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/adminAuth";
import { validateSpiritLibrary } from "@/lib/spiritSchema";
import { readSpiritJsonBlob, writeSpiritJsonBlob, SpiritJsonBlobConflict } from "@/lib/spiritJsonBlob";
import { privateShioriReady, readShioriPrivateBlob } from "@/lib/shioriPrivateBlob";
import { publicShioriHasPersonalFields } from "@/lib/shioriPrivateState";
import { startup, planUnified } from "@/lib/shioriUnified";
import { SpiritJsonImportError } from "@/lib/spiritJsonImport";
import { kclLocalRoot } from "@/lib/kclWorkspace";
import { readKclShiori, writeKclShiori } from "@/lib/kclShioriStore";
import { readShioriAuthoringTask } from "@/lib/kclShioriAuthoring";
import { assertShioriTaskResult } from "@/lib/kclShioriAuthoringCore";
import { startupHash, startupJson } from "@/lib/kclStartupManifest";
import { shioriSelectionUnits, selectShioriResult, shioriSelectionPreviewSha } from "@/lib/kclShioriSelection";
import { previewKclShioriEdit } from "@/lib/kclShioriProjection";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = {"Cache-Control":"private, no-store, max-age=0"};
export async function GET() {
  const denied = await requireAdmin(); if (denied) return denied;
  let stage = "activation";
  try {
    const localRoot = kclLocalRoot();
    if (!localRoot && !privateShioriReady()) throw new Error("migration");
    stage = "public-read";
    const live = localRoot ? await readKclShiori(localRoot) : await readSpiritJsonBlob();
    stage = "public-personal-fields";
    if (publicShioriHasPersonalFields(JSON.parse(live.raw))) throw new Error("personal");
    stage = "private-read";
    if (!localRoot) await readShioriPrivateBlob();
    stage = "startup-build";
    return NextResponse.json(startup(live.library, live.sha256), {headers});
  } catch (error) {
    // Never expose Blob credentials, raw library content or private reading state.
    // The stage is a fixed internal label, not derived from the exception.
    console.error("[shiori-unified-startup]", stage, error instanceof Error ? error.name : "unknown");
    return NextResponse.json({
      error: "A biztonságos Startup export jelenleg nem elérhető.",
      diagnosticStage: stage,
    }, {status:503,headers});
  }
}
export async function POST(request: Request) {
  const denied = await requireAdmin(request); if (denied) return denied;
  try {
    const localRoot = kclLocalRoot();
    const raw = await request.text();
    if (Buffer.byteLength(raw, "utf8") > 2_000_000) return NextResponse.json({error:"A JSON túl nagy."},{status:413,headers});
    const payload = JSON.parse(raw);
    if (!payload || (payload.action !== "preview" && payload.action !== "apply")) throw new SpiritJsonImportError("Érvénytelen művelet.");
    if (!localRoot && !privateShioriReady()) return NextResponse.json({error:"A privát migráció még nem aktív."},{status:503,headers});
    const live = localRoot ? await readKclShiori(localRoot) : await readSpiritJsonBlob();
    if (publicShioriHasPersonalFields(JSON.parse(live.raw))) return NextResponse.json({error:"A publikus katalógus személyes adatokat tartalmaz."},{status:409,headers});
    if (!localRoot) await readShioriPrivateBlob();
    if (!live.schemaCompatible) return NextResponse.json({error:"Az élő katalógus sémája nem kompatibilis."},{status:409,headers});
    let taskPreviewSha: string | undefined;
    if (payload.taskId !== undefined) {
      if (!localRoot || typeof payload.taskId !== "string") throw new SpiritJsonImportError("A feladat csak helyi módban használható.");
      const task = await readShioriAuthoringTask(localRoot, payload.taskId);
      if ((live as Awaited<ReturnType<typeof readKclShiori>>).taskReceipts.some(r => r.taskId === payload.taskId)) throw new SpiritJsonImportError("Ez a feladat már lezárult. Új módosításhoz új Startup szükséges.");
      assertShioriTaskResult(task.context, payload.source, live.library.books.map(book => book.id));
      taskPreviewSha = startupHash(startupJson({ taskId: payload.taskId, source: payload.source, baseSha: live.sha256, baseEtag: live.etag }));
      if (payload.action === "apply" && payload.taskPreviewSha !== taskPreviewSha) throw new SpiritJsonBlobConflict();
    }
    const fullPlan = planUnified(live.library, payload.source, live.sha256);
    let plan = fullPlan;
    let selection: { units: ReturnType<typeof shioriSelectionUnits>; selectedIds: string[]; previewSha: string } | undefined;
    // Validate the entire incoming Result first, then the chosen subset again.
    let fullValidated;
    try { fullValidated = validateSpiritLibrary(fullPlan.candidate); }
    catch { throw new SpiritJsonImportError("Érvénytelen könyv-, téma-, kapcsolat- vagy útvonalhivatkozás. A mentés nem történt meg."); }
    if (localRoot) {
      const units = shioriSelectionUnits(live.library, { ...fullPlan, candidate: fullValidated });
      const picked = selectShioriResult(payload.source, units, payload.selectedIds);
      plan = planUnified(live.library, picked.source, live.sha256);
      selection = { units, selectedIds: picked.selectedIds, previewSha: "" };
    } else if (payload.selectedIds !== undefined || payload.selectionPreviewSha !== undefined) {
      throw new SpiritJsonImportError("A szelektív átvétel csak helyi módban használható.");
    }
    let validated;
    try { validated = validateSpiritLibrary(plan.candidate); }
    catch { throw new SpiritJsonImportError("A kijelölt módosítások függőségei nem teljesülnek. Jelöld ki a szükséges könyv- vagy témarekordokat, majd készíts új előnézetet. Nem történt mentés."); }
    const coverReview = localRoot ? await previewKclShioriEdit(localRoot, live.library, validated) : null;
    if (selection) {
      selection.previewSha = shioriSelectionPreviewSha({ source: payload.source, selectedIds: selection.selectedIds, taskId: payload.taskId, baseSha: live.sha256, baseEtag: live.etag, coverReview });
      if (payload.action === "apply" && payload.selectionPreviewSha !== selection.previewSha) throw new SpiritJsonBlobConflict();
    }
    if (payload.action === "preview") {
      return NextResponse.json({ok:true,summary:plan.summary,changeCount:plan.changeCount,baseSha:live.sha256,baseEtag:live.etag,
        ...(taskPreviewSha ? { taskPreviewSha } : {}),
        ...(selection ? { selection } : {}),
        ...(coverReview ? { bookChanges: coverReview.diff, coverStates: coverReview.covers, localMode: true } : {})},{headers});
    }
    if (payload.confirm !== "IMPORTÁLÁS" || !plan.changeCount || payload.baseSha !== live.sha256 || payload.baseEtag !== live.etag) throw new SpiritJsonBlobConflict();
    const completion = localRoot && selection && taskPreviewSha ? { taskId: payload.taskId as string, baseSha: live.sha256, resultSha: startupHash(startupJson(payload.source)), previewSha: selection.previewSha, selectedCount: selection.selectedIds.length, totalCount: selection.units.length } : undefined;
    const result = localRoot ? await writeKclShiori(localRoot, live as Awaited<ReturnType<typeof readKclShiori>>, validated, completion) : await writeSpiritJsonBlob(live as Awaited<ReturnType<typeof readSpiritJsonBlob>>, validated);
    return NextResponse.json({ok:true,result,summary:plan.summary},{headers});
  } catch (error) {
    if (error instanceof SpiritJsonImportError) return NextResponse.json({error:error.message},{status:400,headers});
    if (error instanceof SpiritJsonBlobConflict) return NextResponse.json({error:error.message},{status:409,headers});
    if (error instanceof Error && error.message === "Workspace revision conflict") return NextResponse.json({error:"A helyi katalógus időközben változott. Készíts új előnézetet."},{status:409,headers});
    const message = error instanceof Error ? error.message : "";
    if (/Workspace write outcome uncertain/i.test(message)) return NextResponse.json({error:"A helyi mentés kimenetele bizonytalan. NE importáld újra; ellenőrizd a feladatlistát és a katalógust.",outcomeUnknown:true},{status:502,headers});
    if (message.includes("NE importáld újra") || message.includes("NE próbáld ismételni")) return NextResponse.json({error:message,outcomeUnknown:true},{status:502,headers});
    return NextResponse.json({error:"A művelet nem sikerült; ellenőrizd a katalógus aktuális állapotát."},{status:503,headers});
  }
}
