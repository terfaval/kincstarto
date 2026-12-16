import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import type { ReactNode } from "react";
import styles from "./room-navigation.module.css";

type Props = {
  room: "tamayura" | "shiori" | "yasuragi" | "kaori";
  compass?: ReactNode;
  brand?: ReactNode;
  placement?: "fixed" | "flow";
  backHref?: string;
  backLabel?: string;
};

/** Shared public navigation; the caller retains ownership of guide visibility. */
export default function RoomNavigation({ room, compass, brand, placement = "fixed", backHref = "/", backLabel = "Vissza a főoldalra" }: Props) {
  return (
    <nav className={styles.navigation} data-room-navigation={room} data-navigation-placement={placement} data-has-brand={brand ? "true" : undefined} aria-label="Tér navigációja">
      <Link href={backHref} className={styles.back} aria-label={backLabel}>
        <ChevronLeft size={24} strokeWidth={1.5} aria-hidden="true" />
        <span className={styles.label} aria-hidden="true">vissza</span>
      </Link>
      {brand && <span className={styles.brand}>{brand}</span>}
      {compass}
    </nav>
  );
}
