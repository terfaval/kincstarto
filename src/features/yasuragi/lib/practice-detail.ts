import type { V2Practice, V2TimeOfDay } from "./practice-v2-types";
import type { V2ValidationReport } from "./practice-v2-validator";

type Estimate = NonNullable<V2ValidationReport["durationEstimate"]>;

/** Exact seconds are retained, even for short self-paced blocks. */
export function formatPracticeDuration(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return [minutes ? `${minutes} perc` : "", rest ? `${rest} mp` : ""].filter(Boolean).join(" ") || "0 mp";
}

export function detailDuration(estimate: Estimate | null): { label: string; note?: string } {
  if (!estimate) return { label: "Időtartam nem ellenőrizhető" };
  const { minSec, typicalSec, maxSec } = estimate;
  if (minSec === maxSec) return { label: formatPracticeDuration(minSec) };
  const label = minSec % 60 === 0 && maxSec % 60 === 0
    ? `${minSec / 60}–${maxSec / 60} perc`
    : `${formatPracticeDuration(minSec)} – ${formatPracticeDuration(maxSec)}`;
  return { label, note: `Jellemzően ${formatPracticeDuration(typicalSec)} · a gyakorlás menetétől függően.` };
}

const intensityLabels: Record<V2Practice["catalogue"]["intensity"], string> = {
  gentle: "Gyengéd", moderate: "Közepes intenzitású", dynamic: "Dinamikus",
};
const timeLabels: Record<V2TimeOfDay, string> = {
  morning: "Reggel", daytime: "Napközben", evening: "Este", late_evening: "Késő este", anytime: "Bármely napszakban",
};

/** Project only user-facing authored facts. Never select or modify poses here. */
export function privateDetailFacts(script: V2Practice, report: V2ValidationReport) {
  const catalogue = script.catalogue;
  const flowNotes: string[] = [];
  if (script.entry.type === "prestart_choice") flowNotes.push("Indulás előtt kiválaszthatod a kezdés módját. A gyakorlás ideje csak az indítás után telik.");
  if (report.availableRouteCount > 1) flowNotes.push("A gyakorlás többféle útvonalat kínál.");
  if (script.nodes.some(node => node.type === "hold" && (node.alternatives?.length ?? 0) > 0 || node.type === "sequence" && (node.substitutions?.length ?? 0) > 0)) {
    flowNotes.push("Egyes egységekhez alternatív pózok tartozhatnak, az elérhető ászanáktól függően.");
  }
  if (script.nodes.some(node => node.type !== "choice" && node.timing.mode === "self_paced")) flowNotes.push("A gyakorlás saját ritmusban végezhető szakaszokat is tartalmazhat.");
  const duration = detailDuration(report.durationEstimate);
  if (report.hasGuidedExitWaits) {
    duration.label += " · becsült idő";
    duration.note = [duration.note, "A becslés a gyakorlás órájára vonatkozik. A képes átvezetések saját tempójú megerősítése miatt a valós idő hosszabb is lehet."].filter(Boolean).join(" ");
    flowNotes.push("A képes átvezetések lépésenként követhetők. A minimumidő után csak akkor folytatódnak, ha megerősíted.");
  }
  return {
    title: script.title,
    summary: catalogue.summaryShort,
    duration,
    intensity: intensityLabels[catalogue.intensity],
    times: [catalogue.primaryTimeOfDay, ...(catalogue.secondaryTimes ?? [])].map(time => timeLabels[time]),
    focusTags: [...(catalogue.focusTags ?? [])],
    equipmentKeys: [...(catalogue.equipmentKeys ?? [])],
    featuredPoseIds: [...(catalogue.featuredPoseIds ?? [])],
    allPoseIds: [...new Set([...report.requiredPoseIds, ...report.optionalPoseIds])],
    flowNotes,
    prestartChoice: script.entry.type === "prestart_choice",
  };
}

/** Mirrors the existing private browser rehearsal gate; not publication approval. */
export function detailPreviewCanOpen(report: V2ValidationReport): boolean {
  return report.ok && report.previewImagesAvailable === true && !report.warnings.some(item => item.code === "UNKNOWN_EQUIPMENT");
}
