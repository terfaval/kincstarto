"use client";

import { useState } from "react";
import { ALLOWED_PROPS, propLabelToSlug } from "@/lib/yogiPropCatalog";
import styles from "../styles/YasuragiPracticeDetail.module.css";

// Neutral equipment pictograms, not authored illustrations. Prefer the existing prop artwork convention.
const shapes: Record<string, string> = {
  "fal": "M18 13H88V66H18Z M18 30H88 M18 48H88 M42 13V30 M65 30V48 M42 48V66",
  "szék": "M32 10V42H72V27H32 M32 42L24 69 M72 42L80 69 M32 27V10",
  "takaró": "M18 25L72 14L88 49L34 64Z M26 39L78 28 M34 53L84 42 M34 64V70 M45 62V68 M56 60V66 M67 57V63",
  "jóga tégla": "M18 32L58 17L87 29V53L48 68L18 55Z M18 32L48 44L87 29 M48 44V68",
  "heveder": "M28 52C5 32 30 9 54 21S91 53 73 61S38 55 42 39S69 31 66 44 M23 49L12 63H30Z",
  "párna": "M18 26Q24 14 43 20H66Q84 14 90 28V54Q84 67 65 61H43Q24 67 18 54Z M24 30Q54 22 84 30 M24 51Q54 60 84 51",
  "habhenger": "M27 21H78C91 21 91 61 78 61H27 M27 21C10 21 10 61 27 61S44 21 27 21Z M27 33C34 33 34 49 27 49S20 33 27 33Z",
  "jógaszőnyeg": "M18 20L65 14L91 56L42 68Z M42 68L18 20 M22 27L68 20 M34 48L80 40",
  "törölköző": "M20 20H83V61H20Z M20 30H83 M20 50H83 M28 61V67 M40 61V67 M52 61V67 M64 61V67 M76 61V67",
  "ék": "M17 60L83 60V24Z M17 60L29 69H93V33L83 24 M83 60L93 69",
  "csuklótámasz": "M20 49Q32 26 54 27Q76 26 88 49L78 62H30Z M32 49Q54 37 76 49",
};
function EquipmentItem({ label }: { label: string }) {
  const known = ALLOWED_PROPS.includes(label);
  const [failed, setFailed] = useState(false);
  const path = known ? `/yogi/props/${propLabelToSlug(label)}.png` : null;
  return <li><div className={styles.equipmentImage}>{path && !failed ?
    <img src={path} alt="" loading="lazy" onError={() => setFailed(true)} /> :
    known && Object.hasOwn(shapes,label) ? <svg viewBox="0 0 108 80" aria-hidden="true"><path d={shapes[label]} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/></svg> : <span>—</span>}</div><span>{label}</span></li>;
}
export default function YasuragiEquipmentGallery({ keys }: { keys: readonly string[] }) {
  return <ul className={styles.equipmentGallery}>{[...new Set(keys)].map(label => <EquipmentItem key={label} label={label}/>)}</ul>;
}
