"use client";

import type { ReactNode } from "react";
import { Clock3 } from "lucide-react";
import { YasuragiCoverMedia, YasuragiFeaturedPoses } from "./YasuragiPracticeMedia";
import styles from "../styles/YasuragiPracticeCard.module.css";

type PoseVisual = { id: string; name: string; imageUrl: string | null };

type Props = {
  title: string;
  durationSec: number;
  actions: ReactNode;
  /** Public media must be resolved at the approved read boundary. */
  mode: "public" | "private";
  coverUrl?: string | null;
  coverPose?: { name: string; imageUrl: string };
  statusLabel?: string;
  accent?: 0 | 1 | 2 | 3;
  featuredPoseIds?: readonly string[];
  poses?: Readonly<Record<string, PoseVisual>>;
  posePreviewsUnavailable?: boolean;
  detail?: ReactNode;
  compact?: boolean;
};

/** One strictly presentation-only card for approved public summaries and protected v2 drafts. */
export default function YasuragiPracticeCard({
  title, durationSec, actions, mode, coverUrl = null, statusLabel, accent = 0, coverPose,
  featuredPoseIds, poses = {}, posePreviewsUnavailable = false, detail, compact = false,
}: Props) {
  const duration = mode === "private"
    ? `${(durationSec / 60).toFixed(1).replace(".", ",")} perc`
    : `${Math.round(durationSec / 60)} perc`;
  return <article className={`${styles.card} ${mode === "public" || compact ? styles.publicCard : styles.privateCard}`}>
    <YasuragiCoverMedia coverUrl={coverUrl} title={title} statusLabel={statusLabel}
      coverPose={coverPose} decorative={!coverUrl && mode === "public"} artVariant={accent} />
    <div className={styles.body}>
      <h3 className={styles.title}>{title}</h3>
      <span className={styles.duration}><Clock3 size={16} aria-hidden="true" /> {mode === "private" ? "Becsült idő: " : ""}{duration}</span>
      {detail && <div className={styles.detail}>{detail}</div>}
      {featuredPoseIds !== undefined && <YasuragiFeaturedPoses ids={featuredPoseIds} poses={poses} unavailable={posePreviewsUnavailable} />}
      <div className={styles.actions}>{actions}</div>
    </div>
  </article>;
}
