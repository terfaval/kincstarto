import type { V2Practice } from "./practice-v2-types";

/** UI/UX-only exercise of the v2 player. NEVER persist, approve or publish this fixture. */
export const YASURAGI_V2_UX_DEMO: V2Practice = {
  format: "yasuragi.practice.v2",
  status: "draft",
  practiceId: "yasuragi_v2_ui_demo_only",
  version: "ux-demo-1",
  locale: "hu-HU",
  title: "UI-próba · nem valódi jógagyakorlás",
  catalogue: {
    summaryShort: "Képek, szövegek, választások és vezérlők kipróbálására szolgáló helyi demonstráció. Nem szakmai vezetett gyakorlás.",
    intensity: "gentle",
    primaryTimeOfDay: "anytime",
  },
  entry: {
    type: "prestart_choice",
    question: { full: "Melyik képelrendezéssel kezdjük a próbát?", mini: "Milyen kezdést nézzünk?" },
    defaultOptionId: "seated",
    options: [
      { id: "seated", label: "Ülő képernyőpróba", miniLabel: "Ülés", imagePoseId: "pose_easy_pose", nextNodeId: "seated_intro" },
      { id: "tabletop", label: "Négykézláb képernyőpróba", miniLabel: "Négykézláb", imagePoseId: "pose_tabletop_pose", nextNodeId: "tabletop_intro" },
    ],
  },
  endNodeId: "END",
  nodes: [
    {
      id: "seated_intro", type: "hold", name: "Egyképes nézet", poseId: "pose_easy_pose",
      timing: { mode: "fixed", durationSec: 20 },
      guidance: { t: { full: "Ez egy elrendezéspróba. Figyeld meg, hogy a kép mellett kényelmesen elfér-e az útmutatás.", mini: "Kép és szöveg együtt." }, cues: [] },
      nextNodeId: "movement",
    },
    {
      id: "tabletop_intro", type: "hold", name: "Egyképes nézet", poseId: "pose_tabletop_pose",
      timing: { mode: "fixed", durationSec: 20 },
      guidance: { t: { full: "Ez egy elrendezéspróba. Nézd meg, hogy a kép és a szöveg kisméretű kijelzőn is áttekinthető-e.", mini: "Mobilos kép és szöveg." }, cues: [] },
      nextNodeId: "movement",
    },
    {
      id: "movement", type: "sequence", presentation: "standard", name: "Kétképes mozgássor-nézet",
      poseIds: ["pose_cat_pose", "pose_cow_pose"],
      timing: { mode: "self_paced", maxActiveSec: 70, typicalActiveSec: 40,
        exit: { durationSec: 12, text: { full: "Átvezetési szakasz. A lejátszó csak az idő letelte után lép tovább.", mini: "Átvezetés folyamatban." } } },
      guidance: { t: { full: "Két kép egyszerre, a megadott sorrendben. Próbáld ki az információgombokat és a Tovább vezérlőt; itt semmilyen személyes gyakorlási adat nem tárolódik.", mini: "Két kép, egy szöveg, Tovább gomb." },
        cues: [ { id: "movement_cue", atLocalSec: 8, latestStartLocalSec: 20, minVisibleSec: 8, maxVisibleSec: 14,
          text: { full: "Időzített szövegpróba: figyeld meg, hogyan vált az útmutatás, miközben a képek változatlanul maradnak.", mini: "Időzített szövegpróba." } } ] },
      nextNodeId: "transition_sample",
    },
    {
      id: "transition_sample", type: "sequence", presentation: "transition", name: "Háromképes átvezetés-próba",
      poseIds: ["pose_cat_pose", "pose_cow_pose", "pose_childs_pose"],
      timing: { mode: "fixed", durationSec: 12 },
      guidance: { t: { full: "Három kép, balról jobbra. Az illusztrációk egyszerre maradnak láthatók; az átvezetés szövege alattuk kap helyet.", mini: "Háromképes átvezetés." }, cues: [] },
      nextNodeId: "rest",
    },
    {
      id: "rest", type: "hold", name: "Újabb egyképes nézet", poseId: "pose_childs_pose",
      timing: { mode: "fixed", durationSec: 25 },
      guidance: { t: { full: "Ezen a képernyőn hosszabb, több mondatos szöveg olvashatóságát is ellenőrizheted. A tartalom kizárólag vizuális demonstrációra készült.", mini: "Szövegolvasási próba." }, cues: [], equipment: [{ catalogKey: "takaró", tip: "A próba kedvéért kipróbálhatod, hogyan nyílik meg az eszköztipp anélkül, hogy megállna az óra." }] },
      nextNodeId: "choice",
    },
    {
      id: "choice", type: "choice", name: "Választási kártyák", durationSec: 12,
      question: { full: "Megnéznél még egy nézetet, vagy befejezzük a próbát?", mini: "Folytassuk a próbát?" },
      defaultOptionId: "end",
      options: [
        { id: "end", label: "Próba befejezése", miniLabel: "Befejezés", imagePoseId: "pose_childs_pose", nextNodeId: "END" },
        { id: "extra", label: "Még egy egyképes nézet", miniLabel: "Még egy nézet", imagePoseId: "pose_easy_pose", nextNodeId: "extra" },
      ],
    },
    {
      id: "extra", type: "hold", name: "Utolsó képernyőpróba", poseId: "pose_easy_pose",
      timing: { mode: "fixed", durationSec: 20 },
      guidance: { t: { full: "Ez a próba utolsó képernyője. A lejátszó befejezése nem rögzít előrehaladást.", mini: "Próba vége." }, cues: [] },
      nextNodeId: "END",
    },
  ],
};
