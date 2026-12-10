"use client";

import YasuragiEquipmentImage from "./YasuragiEquipmentImage";
import type { KclEquipmentView } from "@/lib/kclYasuragiEquipment";
import styles from "../styles/YasuragiPracticeDetail.module.css";

export default function YasuragiEquipmentGallery({ keys, equipment }: { keys: readonly string[]; equipment?: Readonly<Record<string, KclEquipmentView>> }) {
  return <ul className={styles.equipmentGallery}>{[...new Set(keys)].map(key => <li key={key}><div className={styles.equipmentImage}><YasuragiEquipmentImage label={key} src={equipment?.[key]?.imageUrl}/></div><span>{equipment?.[key]?.label ?? key}</span></li>)}</ul>;
}
