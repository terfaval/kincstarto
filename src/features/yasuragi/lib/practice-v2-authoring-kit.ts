import type { Pose } from "@/lib/yogiKnowledgeSchema";
import type { PosePreview } from "./practice-types";
import type { PoseFamilyPilot } from "./pose-families.ts";
import { ASANA_AUTHORABLE_KEYS } from "./asana-authoring.ts";
import { buildPoseFamilyReview } from "./pose-families.ts";
import { familyProposalFromReview } from "./pose-family-workspace.ts";
import { hasV2ResolvedPoseImage, projectV2HoldSwitchInventory } from "./practice-v2-hold-switch.ts";
import { buildEquipmentAuthoringPolicy, EQUIPMENT_AUTHORING_RULES, normalizePoseProps } from "../../../lib/yogiPropCatalog.ts";
import { YASURAGI_V2_AUTHORING_FORMAT } from "./practice-v2-authoring-bridge.ts";

export type V2AuthoringCatalogueContext = {
  catalogueRevision: string;
  registry: { revision: string; savedAt: string | null; proposal: PoseFamilyPilot } | null;
  previews: Readonly<Record<string, PosePreview>>;
};

/** Portable, admin-only contract kit for v2 GPT authoring. No asset refs, URLs, credentials or private draft data. */
export function buildV2AuthoringKit(poses: readonly Pose[], equipment: readonly string[], generatedAt: string, context?: V2AuthoringCatalogueContext) {
  const equipmentPolicy = buildEquipmentAuthoringPolicy(equipment);
  const guides = context ? projectV2HoldSwitchInventory(poses, context.previews) : null;
  // Re-resolve the saved registry against this exact catalogue snapshot, rather than copying the repo pilot.
  const review = context?.registry ? buildPoseFamilyReview(context.registry.proposal, poses.map(pose => ({
    poseId: pose.id, nameHu: pose.name_hu, status: pose.status, contentStatus: pose.content_status,
    validated: pose.validated, imageReady: pose.mannequin_angled?.status === "verified" && Boolean(pose.mannequin_angled.asset_ref),
  })), context.catalogueRevision) : null;
  const familyCatalogue = context && review ? {
    ...familyProposalFromReview(review),
    source: context.registry!.savedAt === null ? "repo_pilot" as const : "stored" as const,
    savedAt: context.registry!.savedAt, registryRevision: context.registry!.revision,
    catalogueRevision: review.catalogueRevision, sourceRevisionMatches: review.sourceRevisionMatches,
    referencesValid: review.referencesValid,
    usableForSuggestions: context.registry!.savedAt !== null && review.referencesValid,
    runtimeAlternatives: false as const, counts: review.counts, diagnostics: review.diagnostics,
    standalonePoseIds: review.standalonePoseIds,
  } : null;
  const active = poses.find(pose => pose.status === "active" && Boolean(pose.mannequin_angled?.asset_ref)) ?? poses.find(pose => pose.status === "active");
  const examplePoseId = active?.id ?? "REPLACE_WITH_EXISTING_POSE_ID";
  const examplePractice = {
    format: "yasuragi.practice.v2", status: "draft", version: "0.1-draft", practiceId: "example_replace_me",
    title: "Példa – cseréld le a teljes gyakorlást", locale: "hu-HU",
    catalogue: { summaryShort: "Rövid, ellenőrzésre szánt mintagyakorlás.", intensity: "gentle", primaryTimeOfDay: "anytime" },
    entry: { type: "direct", nextNodeId: "H1" }, endNodeId: "END",
    nodes: [{ id: "H1", type: "hold", name: "Kényelmes megérkezés", poseId: examplePoseId,
      timing: { mode: "fixed", durationSec: 90 },
      guidance: {
        t: { full: "Helyezkedj el kényelmesen, és figyeld meg a támaszaidat.", mini: "Helyezkedj el kényelmesen." },
        tFollowups: [
          { id: "t2", atLocalSec: 25, text: { full: "Maradj a kényelmes helyzetben, vagy igazíts rajta. Hagyd a légzést a saját ritmusában.", mini: "Maradj vagy igazíts a helyzeteden." } },
          { id: "t3", atLocalSec: 65, text: { full: "Figyeld a támaszok érzetét. Ha fáradsz, változtass a helyzeteden.", mini: "Figyeld a támaszaidat." } },
        ],
        cues: [{ id: "m1", atLocalSec: 15, latestStartLocalSec: 16, minVisibleSec: 10, maxVisibleSec: 14,
          attentionSound: true, text: { full: "Csökkentsd a mozdulatot, ha kellemetlenséget érzel.", mini: "Kellemetlenségnél könnyíts." } }],
      },
      nextNodeId: "END" }],
  };
  return {
    format: "yasuragi.authoring-kit.v2" as const,
    generatedAt,
    catalogueRevision: context?.catalogueRevision ?? null,
    familyCatalogue,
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
      hold: ["id", "type=hold", "name", "poseId", "timing", "guidance", "nextNodeId", "alternatives[] (optional, 1–12 distinct pose IDs other than poseId)"],
      sequence: ["id", "type=sequence", "name", "presentation=standard|transition", "poseIds[] ordered", "timing", "guidance", "nextNodeId", "substitutions[] (optional: atIndex, poseIds[])"],
      choice: ["id", "type=choice", "name", "durationSec", "question.full", "question.mini", "defaultOptionId", "options[]"],
      timing: ["fixed: durationSec", "self_paced: typicalActiveSec, maxActiveSec, exit.durationSec, exit.text.full, exit.text.mini, optional exit.steps[]"],
      guidance: ["t.full + t.mini", "tFollowups[] (optional: id, atLocalSec, text.full + text.mini)", "cues[] with id, atLocalSec, latestStartLocalSec, minVisibleSec, maxVisibleSec, text.full + text.mini, optional poseIds[], optional attentionSound boolean", "equipment[] catalogKey + tip"],
      entry: ["direct: nextNodeId", "prestart_choice: question, defaultOptionId, options (untimed)"],
    },
    guidanceContract: {
      revision: "AK07/3",
      tFollowups: "A t a 0. másodperc alapvezetése. A tFollowups opcionális 0–240 elemű lista, elemenként egyedi id, atLocalSec egész másodperc (1-től az aktív idő vége előttig), és text.full + text.mini. A kezdőidők szigorúan növekednek. Minden új T az előzőt váltja fel, és a következő T-ig érvényes, az M-ek alatt is halad a helyi aktív óra. Az M lejártakor az aktuális T tér vissza (a legutóbbi már elért folytatás, vagy a kezdő T, ha még nincs ilyen). A régi, tFollowups nélküli JSON-ok változatlanul működnek.",
      attentionSound: "Opcionális boolean a cues[] elemein; csak true jelzi a fontos M-et. Csak a ténylegesen megjelenő új M kap csengőt, a normál T-váltás és M-lejárat csendes. A szakaszhatár, választás és biztonságos átvezetés saját jelzése elsőbbséget élvez. Szünet, némítás, lejárt vagy kihagyott M nem hoz létre utólagos hangsort.",
      editorial: "Írd meg az új T-folytatásokat a fontos M-ek közötti időre, ne térj vissza fölöslegesen az eredeti belépési instrukcióhoz. Időzítsd a következő T-t legkésőbb az előző M szokásos lejáratára, és ellenőrizd a korábbi megszakítás vagy kihagyás lehetőségét. Minden T közös a variációkra; eltérő alapvezetéshez külön útvonal kell. Hangot csak ténylegesen fontos figyelmi ponthoz adj. A kötelező átvezetés maradjon a timing.exit vagy külön transition egység része; ne építs biztonságot opcionális M-re vagy hangra. A full és mini önálló, a mini legyen rövid és végrehajtható.",
    },
    transitionContract: {
      revision: "AK07/4",
      exitSteps: "Opcionális timing.exit.steps: 1–8 elem, pontosan id, durationSec, poseIds, text.full és text.mini. A lépésazonosító helyben egyedi, durationSec 5–300 egész mp, poseIds 1–3 különböző valós, aktív, képpel feloldható azonosító, a képek sorrendje a mozgás sorrendje. Egy hárompózos lépés egyetlen instrukció, minimumidő és megerősítés. A lépések minimumidejének összege pontosan exit.durationSec (5–300 mp).",
      confirmation: "A Kész/Tovább vagy a maxActiveSec ugyanazt a teljes átvezetést indítja. Az adott lépés minimumideje után megáll az óra, és csak kifejezett Tovább megerősítésre lép a következőre; az utolsó megerősítés után következik a nextNodeId. Minden új lépés hangtáljelzést kap. A várakozás nem része a becsült aktív órának. Régi steps nélküli exit automatikusan lejár, változatlanul.",
      dependencies: "A lépések képei az aktív útvonal kötelező képi függőségei, akkor is, ha az adott ászana máshol nem szerepel. Ne adj draft, hiányzó vagy nem feloldható pózt. A text továbbra is kötelező, steps esetén szerkesztői összefoglaló; az aktuális lépés saját szövege jelenik meg.",
      editorial: "Egy lépés egy jól követhető mozdulat vagy helyezkedés, önálló rövid mini, elegendő olvasási idő, csak releváns képek. Minden lépésnek illenie kell az összes engedélyezett kiinduló változathoz és a következő csomóponthoz. Ha nem közös, külön útvonal kell. Ne használj hiányzó célképet vagy időzített M-et kötelező biztonsági instrukció helyett. A guided exit nem változtatja meg a hold-alternatívaváltás saját paneljét.",
    },
    variationContract: {
      status: "editorial_reference_only",
      workflow: "A teljes variációs konfigurációt a practice JSON tartalmazza; az adminban nem szükséges kézzel hozzáadni a változatokat vagy az M célpózait.",
      familyCatalogue: "Mentett, feloldható családok csak javaslati források. A tagság nem engedélyezi automatikusan a váltást, és a reprezentáns nem írja felül a poseId mezőt. Hiányos vagy repo_pilot családlistát ne használj automatikus ajánláshoz.",
      holdAlternatives: "A hold.alternatives az explicit, szerző által kiválasztott pózazonosítók listája. A base és az összes alternatíva authoringReadiness.holdSwitchReady értéke legyen true. Ez nem igazolja a kép böngészős betöltését vagy a fizikai felcserélhetőséget.",
      cueScope: "A guidance.cues[].poseIds opcionális 1–12 különböző, az adott egységben szereplő pózazonosító. Elhagyása közös M-instrukciót jelent. Az időablakon túl lejárt M nem indul újra váltáskor.",
      sharedHoldFields: "A tartáson belül a T, E, timing, nextNodeId és a kötelező exit közös. A váltás megállított óránál az aktuális katalógus source exit, target setup, entry és pain_notes szövegét használja; nincs külön szerzői switch/variant T/E/exit mező a v2 sémában.",
      independentChoices: "Ha eltérő belépés, alapszöveg, eszköz, időzítés, kilépés vagy folytatás szükséges, authorolj külön hold/sequence csomópontokat és explicit prestart_choice vagy choice ágat, mindegyikhez teljes T/M/E és szükséges exit szöveget. A családtagság nem követel egy tartáson belüli változatot.",
      sequenceSubstitutions: "A sequence.substitutions csak helyi képpótlás, nem útvonalcsere. Nem örökli a vezetett hold-váltást; csak közös vezetés mellett használható.",
      fragmentExample: {
        notice: "Szintaktikai részlet, nem importálható önálló gyakorlás és nem tényleges pózazonosítók.",
        poseId: "EXAMPLE_BASE_POSE_ID", alternatives: ["EXAMPLE_OTHER_POSE_ID"],
        cues: [{ id: "variant_m", poseIds: ["EXAMPLE_OTHER_POSE_ID"], atLocalSec: 20, latestStartLocalSec: 30, minVisibleSec: 5, maxVisibleSec: 10, text: { full: "A választott változatra vonatkozó teljes, konkrét instrukció.", mini: "A változat rövid instrukciója." } }],
      },
    },
    proposalContract: {
      required: ["poseId", "record", "illustration.brief"],
      state: "record.id=poseId, status=draft, content_status=draft, validated=false, mannequin_angled.status=missing, asset_ref=null",
      restriction: "Pózjavaslat csak új ID és slug mellett hozható létre, külön szerkesztői ellenőrzéssel. Nem publikálható automatikusan.",
    },
    editorialRules: [
      "A beszélgetésben véglegesített gyakorlást exportáld; ne fogalmazd át önkényesen a T/M/E/D vezetést.",
      "A jelenlegi könyvtári pózazonosítókat használd; hiányzó ászanához külön javaslatot készíts.",
      "A poses[].authoringFields a teljes aktuális, szerkeszthető ászanaadatlap; olvasd el a belépést, tartást, kilépést, módosításokat és óvatossági megjegyzéseket. Ez szerkesztői referencia, nem szakértői jóváhagyás.",
      "A JSON legyen teljesen konfigurált; az import előellenőrzése ne igényeljen utólagos kézi póz- vagy M-hozzárendelést. A mentett családok csak kiindulópontok, az alternatives és cues.poseIds mezőket explicit add meg.",
      "A sourceRevisionMatches=false változott forráskatalógust jelez; az aktuális rekordok alapján ellenőrizd újra a családbesorolást, ne tekintsd friss szakértői jóváhagyásnak.",
      "Az authoringReadiness csak a jelenlegi szerveroldali feloldás eredménye. Null = nem vizsgált, false = nem elérhető a vizsgált célra. A live import és böngésző ellenőrzése külön szükséges. A validated jelzőt és a képállapotot ne módosítsd.",
      "A Kész nem léphet át a szerző által megírt, pozitív időtartamú kilépési átvezetésen. A képes exit.steps minden minimumidejét és megerősítését teljesíteni kell; az új lépésekhez külön, teljes és rövid szöveget adj.",
      "Az időzített M útmutatások ne induljanak az aktív szakasz időablakán túl.",
      "A guidance.tFollowups mezőben előre írd meg a belépést követő T-vezetéseket. Csak a fontos M-eket jelöld attentionSound: true értékkel; a hang nem helyettesíti a teljes instrukciót és nem garantált.",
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
      authoringFields: structuredClone(Object.fromEntries(ASANA_AUTHORABLE_KEYS.map(key => [key, pose[key]]))),
      authoringReadiness: {
        imageResolved: context ? pose.status === "active" && hasV2ResolvedPoseImage(pose.id, context.previews) : null,
        holdSwitchReady: guides ? Object.hasOwn(guides, pose.id) : null,
      },
      equipmentHints: { catalogKeys: normalizePoseProps(pose.props).filter(key => equipmentPolicy.authoringKeys.includes(key)),
        legacyKeys: normalizePoseProps(pose.props).filter(key => equipmentPolicy.legacyKeys.includes(key)),
        modifications: [...(pose.modifications ?? [])], reviewStatus: "editorial_reference_only" as const } }))
      .sort((a, b) => a.id.localeCompare(b.id)),
  };
}
