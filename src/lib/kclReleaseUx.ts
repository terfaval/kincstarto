/** Display only: these helpers never grant permission or change release eligibility. */
export type LocalPoseRow = { mannequin_front?: { asset_ref: string | null }; mannequin_angled?: { asset_ref: string | null } };
export function localPoseSummary(poses: readonly LocalPoseRow[]) {
  const refs = new Set<string>();
  let linkedSlots = 0;
  for (const pose of poses) for (const slot of [pose.mannequin_front, pose.mannequin_angled]) {
    if (slot?.asset_ref) { refs.add(slot.asset_ref); linkedSlots++; }
  }
  return { poses: poses.length, imageRefs: refs.size, linkedSlots };
}
export function moduleReleaseStatus(ready: boolean, readable: boolean, empty: boolean, needsReview = false) {
  if (!readable) return { label: "Ellenőrzés szükséges", message: "A helyi tartalom állapota most nem ellenőrizhető. Frissítsd az oldalt; ha ez nem segít, nézd meg a részleteket." };
  if (ready) return { label: "Kiválasztható", message: "A tartalom előkészíthető kiadásra. A kiadási ellenőrzés még hátravan." };
  if (empty) return { label: "Még nincs kiadható tartalom", message: "Itt egyelőre nem szükséges kiadást indítani." };
  if (needsReview) return { label: "Átnézés szükséges", message: "A műhelyben van olyan tartalom, amelyet kiadás előtt még át kell nézni." };
  return { label: "Előkészítés szükséges", message: "A helyi tartalom használható, de az online kiadás feltételei még nem teljesülnek." };
}
export function releaseStateLabel(state: string) {
  switch (state) {
    case "frozen": return "Előkészítve";
    case "applying": case "recovery-required": return "Megszakadt helyi művelet";
    case "recovered": return "Helyreállítva";
    case "local-committed": return "Helyben rögzítve";
    case "push-pending": return "Küldés ellenőrzésre vár";
    case "push-failed": return "Küldés ellenőrzésre vár";
    case "pushed": return "Elküldve (telepítés nem igazolt)";
    default: return "Ismeretlen állapot";
  }
}
export function releaseModuleName(module: string) {
  return module === "shiori" ? "Shiori" : module === "yasuragi" ? "Yasuragi" : module === "kaori" ? "Kaori" : "Ismeretlen tér";
}
