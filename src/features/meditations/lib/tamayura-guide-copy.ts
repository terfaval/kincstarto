import type { RoomGuideStep } from "@/components/guide/RoomCompass";

// Only the public room tour; no HOME-01 or meditation text is changed.
export const tamayuraGuideSteps = [
  {
    id: "beads",
    title: "Az üveggyöngyök",
    text: "Minden üveggyöngy egy olvasva követhető meditációt rejt. A gyöngyökre kattintva vagy koppintva megnézheted, mi található bennük.",
    anchors: ["tamayura-ring", "tamayura-bead"],
  },
  {
    id: "filters",
    title: "Tematikus szűrők",
    text: "Mobilon a szűrő ikonnal témák szerint is körülnézhetsz a gyöngyök között. A Mind választással visszatérhetsz a teljes gyűjteményhez.",
    anchors: ["tamayura-filters"],
    media: "(max-width: 600px)",
  },
  {
    id: "preview",
    title: "A meditáció előnézete",
    text: "Egy gyöngy kiválasztása után elolvashatod a rövid ismertetőt, és megnézheted a meditáció hosszát és jellegét. Az Indítás gombbal kezdődik a gyakorlat, az előnézetet pedig bármikor bezárhatod.",
    anchors: ["tamayura-preview", "tamayura-ring", "tamayura-bead"],
  },
  {
    id: "custom",
    title: "Saját meditáció",
    text: "Ha inkább saját ritmusodban meditálnál, összeállíthatsz egy időzített gyakorlatot. A Saját meditációim felületen a mentett gyakorlatokat is megtalálod. Ezek a lehetőségek a gyöngy előnézetének bezárása után érhetők el.",
    anchors: ["tamayura-custom"],
  },
] as const satisfies readonly RoomGuideStep[];
