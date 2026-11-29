"use client";

import YasuragiEquipmentImage from "./YasuragiEquipmentImage";
import styles from "../styles/YasuragiPracticeDetail.module.css";

export default function YasuragiEquipmentGallery({ keys }: { keys: readonly string[] }) {
  return <ul className={styles.equipmentGallery}>{[...new Set(keys)].map(label => <li key={label}><div className={styles.equipmentImage}><YasuragiEquipmentImage label={label}/></div><span>{label}</span></li>)}</ul>;
}
