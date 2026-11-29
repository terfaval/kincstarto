import type { Pose } from "@/lib/yogiKnowledgeSchema";
import { buildEquipmentAuthoringPolicy, EQUIPMENT_AUTHORING_RULES, normalizePoseProps } from "../../../lib/yogiPropCatalog.ts";
import { YASURAGI_V2_AUTHORING_FORMAT } from "./practice-v2-authoring-bridge.ts";

/** Portable, admin-only contract kit for v2 GPT authoring. No secrets or private draft data. */
export function buildV2AuthoringKit(poses: readonly Pose[], equipment: readonly string[], generatedAt: string) {
  const equipmentPolicy = buildEquipmentAuthoringPolicy(equipment);
  const active = poses.find(pose => pose.status === "active" && Boolean(pose.mannequin_angled?.asset_ref)) ?? poses.find(pose => pose.status === "active");
  const examplePoseId = active?.id ?? "REPLACE_WITH_EXISTING_POSE_ID";
  const examplePractice = {
    format: "yasuragi.practice.v2", status: "draft", version: "0.1-draft", practiceId: "example_replace_me",
    title: "Példa – cseréld le a teljes gyakorlást", locale: "hu-HU",
    catalogue: { summaryShort: "Rövid, ellenőrzésre szánt mintagyakorlás.", intensity: "gentle", primaryTimeOfDay: "anytime" },
    entry: { type: "direct", nextNodeId: "H1" }, endNodeId: "END",
    nodes: [{ id: "H1", type: "hold", name: "Kényelmes megérkezés", poseId: examplePoseId,
      timing: { mode: "fixed", durationSec: 90 },
      guidance: { t: { full: "Helyezkedj el kényelmesen, és figyeld meg a támaszaidat.", mini: "Helyezkedj el kényelmesen." }, cues: [] },
      nextNodeId: "END" }],
  };
  return {
    format: "yasuragi.authoring-kit.v2" as const,
    generatedAt,
    purpose: "GPT által készített yasuragi.practice.v2 gyakorlások és szükség esetén új, jóváhagyatlan pózjavaslatok.",
    outputFormats: {
      direct: "yasuragi.practice.v2",
      unified: YASURAGI_V2_AUTHORING_FORMAT,
      note: "Ha új pózjavaslat kell, a unified borítékot használd. A pózjavaslat külön munkafolyamat, a v2 import nem telepíti automatikusan.",
      envelope: { format: YASURAGI_V2_AUTHORING_FORMAT, status: "draft", projectId: "replace_project_id", practice: examplePractice, poseProposals: [] },
    },
    examplePractice,
    limits: { maxFileBytes: 500000, maxNodes: 120, maxPoseProposals: 32, activeRouteLimit: 255, pathDurationSeconds: [60, 14400] },
    practiceContract: {
      required: ["format=yasuragi.practice.v2", "status=draft", "version", "practiceId", "title", "locale=hu-HU", "catalogue", "entry", "endNodeId", "nodes"],
      nodeTypes: ["hold", "sequence", "choice"],
      hold: ["id", "type=hold", "name", "poseId", "timing", "guidance", "nextNodeId"],
      sequence: ["id", "type=sequence", "name", "presentation=standard|transition", "poseIds[] ordered", "timing", "guidance", "nextNodeId"],
      choice: ["id", "type=choice", "name", "durationSec", "question.full", "question.mini", "defaultOptionId", "options[]"],
      timing: ["fixed: durationSec", "self_paced: typicalActiveSec, maxActiveSec, exit.durationSec, exit.text.full, exit.text.mini"],
      guidance: ["t.full + t.mini", "cues[] with atLocalSec, latestStartLocalSec, minVisibleSec, maxVisibleSec, text", "equipment[] catalogKey + tip"],
      entry: ["direct: nextNodeId", "prestart_choice: question, defaultOptionId, options (untimed)"],
    },
    proposalContract: {
      required: ["poseId", "record", "illustration.brief"],
      state: "record.id=poseId, status=draft, content_status=draft, validated=false, mannequin_angled.status=missing, asset_ref=null",
      restriction: "Pózjavaslat csak új ID és slug mellett hozható létre, külön szerkesztői ellenőrzéssel. Nem publikálható automatikusan.",
    },
    editorialRules: [
      "A beszélgetésben véglegesített gyakorlást exportáld; ne fogalmazd át önkényesen a T/M/E/D vezetést.",
      "A jelenlegi könyvtári pózazonosítókat használd; hiányzó ászanához külön javaslatot készíts.",
      "A Kész nem léphet át a szerző által megírt, pozitív időtartamú kilépési átvezetésen.",
      "Az időzített M útmutatások ne induljanak az aktív szakasz időablakán túl.",
      "A blokkolt opció nem lehet alapértelmezett, és az elágazások nem hozhatnak létre ciklust.",
      "Sem a draft, sem a validated jelző nem egyenlő szakmai jóváhagyással vagy publikálással.",
      ...EQUIPMENT_AUTHORING_RULES,
      "A catalogue.equipmentKeys csak a konkrét gyakorlásban használt eszközök összesítője (a választott útvonalakat is figyelembe véve); nem az ászana props listájának másolata és nem automatikus kötelező lista.",
      "A guidance.equipment elemeiben a létező catalogKey mellett a tip nevezze meg a szükséges vagy opcionális használatot, a konkrét elhelyezést, darabszámot és szükség szerint a változatot. A kötelező előkészítés kerüljön a belépési/T szövegbe is. Eszköz nélküli alternatívát csak akkor ígérj, ha a teljes útvonal megtervezett és biztonságosan használható.",
      "Új E-tippekhez és catalogue.equipmentKeys mezőhöz az equipmentPolicy.authoringKeys listából válassz. Az equipmentKeys gyökérszintű lista a visszafelé kompatibilis technikai kulcskészlet, nem ajánlási lista.",
      "A pózok equipmentHints.catalogKeys adatai szerkesztői kiindulópontok, nem ellenőrzött eszközkövetelmények; a legacyKeys csak ellenőrzendő régi adat. A modifications teljes lista, nem kizárólag eszköztippek.",
    ],
    equipmentKeys: [...equipment],
    equipmentPolicy,
    poses: poses.map(pose => ({ id: pose.id, slug: pose.slug, nameHu: pose.name_hu, nameEn: pose.name_en,
      status: pose.status, contentStatus: pose.content_status, validated: pose.validated,
      imageStatus: pose.mannequin_angled?.status ?? "missing", hasIllustration: Boolean(pose.mannequin_angled?.asset_ref),
      equipmentHints: { catalogKeys: normalizePoseProps(pose.props).filter(key => equipmentPolicy.authoringKeys.includes(key)),
        legacyKeys: normalizePoseProps(pose.props).filter(key => equipmentPolicy.legacyKeys.includes(key)),
        modifications: [...(pose.modifications ?? [])], reviewStatus: "editorial_reference_only" as const } }))
      .sort((a, b) => a.id.localeCompare(b.id)),
  };
}
