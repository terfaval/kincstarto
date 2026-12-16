"use client";

import { useState } from "react";
import styles from "../styles/YasuragiPracticeMedia.module.css";

type PoseVisual = { id: string; name: string; imageUrl: string | null };
/** Presentation-only: callers must resolve cover permissions on their own boundary. */
export function YasuragiCoverMedia({ coverUrl, title, statusLabel, coverPose, decorative = false, artVariant = 0 }: {
  coverUrl: string | null; title: string; statusLabel?: string;
  coverPose?: { name: string; imageUrl: string };
  decorative?: boolean; artVariant?: 0 | 1 | 2 | 3;
}) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const [failedPose, setFailedPose] = useState<string | null>(null);
  const poseUrl = coverPose?.imageUrl;
  const available = Boolean(coverUrl && failedUrl !== coverUrl);
  return <div className={`${styles.cover} ${decorative ? styles.decorative : ""} ${styles[`accent${artVariant}`]}`}>
    <span className={styles.coverPlaceholder} aria-hidden="true" />
    {available ? <img key={coverUrl} className={styles.coverImage} src={coverUrl!} alt="" loading="lazy" onError={() => setFailedUrl(coverUrl)} /> :
      decorative && !coverUrl ? <span className={styles.decorativeEmblem} aria-hidden="true" /> :
      <span className={styles.coverFallback} role="status">{coverUrl ? "Borító nem elérhető" : "Még nincs borító"}</span>}
    {coverPose && poseUrl && poseUrl.startsWith("/") && !poseUrl.startsWith("//") && failedPose !== poseUrl && <img className={styles.coverPose} src={poseUrl} alt={coverPose.name} loading="lazy" onError={() => setFailedPose(poseUrl)} />}
    {statusLabel && <span className={styles.coverStatus}>{statusLabel}</span>}
    <span className={styles.srOnly}>{available ? "Borító" : "Egyedi borító még nincs"}: {title}</span>
  </div>;
}

/** Selection is owned by Yasuragi Authoring. This strip is strictly read-only. */
export function YasuragiFeaturedPoses({ ids, poses, unavailable = false, layout = "strip" }: {
  ids: readonly string[];
  poses: Readonly<Record<string, PoseVisual>>;
  unavailable?: boolean;
  layout?: "strip" | "detail";
}) {
  const [failedImages, setFailedImages] = useState<ReadonlySet<string>>(() => new Set());
  if (!ids.length) return <p className={styles.note}>{layout === "detail" ? "Az ászanakészlet még nem ellenőrizhető." : "Az Authoring még nem jelölt ki kiemelt ászanákat."}</p>;
  return <div className={`${styles.featured} ${layout === "detail" ? styles.featuredDetail : ""}`} aria-label={layout === "detail" ? `${ids.length} ászana` : `${ids.length} kiemelt ászana az Authoringból`}>
    {layout === "strip" && <div className={styles.featuredHeading}>Kiemelt ászanák <span>{ids.length} póz</span></div>}
    {unavailable && <p className={styles.note} role="status">Az ászanaképek most nem ellenőrizhetők.</p>}
    <div className={`${styles.poseList} ${layout === "detail" ? styles.poseGrid : ""}`} role="list">
      {ids.map(id => {
        const pose = Object.hasOwn(poses, id) ? poses[id] : undefined;
        const image = pose?.imageUrl;
        const safeImage = typeof image === "string" && image.startsWith("/") && !image.startsWith("//") ? image : null;
        return <div className={styles.poseTile} role="listitem" key={id} title={pose?.name || id}>
          {safeImage && !failedImages.has(safeImage) ? <img src={safeImage} alt={pose?.name || id} loading="lazy" onError={() => setFailedImages(previous => new Set([...previous, safeImage]))} /> : <span aria-label={unavailable ? "Kép nem ellenőrizhető" : "Kép hiányzik"} className={styles.poseMissing}>—</span>}
          <span className={styles.poseName}>{pose?.name || id}</span>
        </div>;
      })}
    </div>
  </div>;
}
