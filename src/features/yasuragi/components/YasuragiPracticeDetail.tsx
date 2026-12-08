import Link from "next/link";
import { ArrowLeft, ArrowRight, Clock3, Leaf, Sun, BookOpen } from "lucide-react";
import YasuragiSurface from "./YasuragiSurface";
import { YasuragiCoverMedia, YasuragiFeaturedPoses } from "./YasuragiPracticeMedia";
import YasuragiEquipmentGallery from "./YasuragiEquipmentGallery";
import styles from "../styles/YasuragiPracticeDetail.module.css";

type PoseVisual = { id: string; name: string; imageUrl: string | null };
type Shared = {
  title: string;
  duration: { label: string; note?: string };
  summary: string;
  backHref: string;
  backLabel: string;
  startHref: string | null;
  startLabel: string;
  isAdmin: boolean;
};
type Props = Shared & (
  | { mode: "public"; accent: 0 | 1 | 2 | 3 }
  | {
      mode: "private";
      coverUrl: string | null;
      intensity: string;
      times: readonly string[];
      focusTags: readonly string[];
      equipmentKeys: readonly string[];
      allPoseIds: readonly string[];
      poses: Readonly<Record<string, PoseVisual>>;
      flowNotes: readonly string[];
      posePreviewsUnavailable: boolean;
      blockedReason?: string;
    }
);

/** Presentation only. Public and protected callers resolve their own data and links. */
export default function YasuragiPracticeDetail(props: Props) {
  const privateData = props.mode === "private" ? props : null;
  return <YasuragiSurface isAdmin={props.isAdmin} showOtherSpaces={false} publicNavigation={props.mode === "public"} backHref={props.backHref} backLabel={props.backLabel}>
    <article className={styles.detail}>
      {privateData && <nav className={styles.breadcrumb} aria-label="Visszalépés">
        <Link href={props.backHref}><ArrowLeft size={17} aria-hidden="true"/> {props.backLabel}</Link>
      </nav>}
      {privateData && <p className={styles.privateNotice}><BookOpen size={16} aria-hidden="true"/> Privát adatlap-előnézet · mentett tervezet, nem publikált gyakorlás.</p>}
      <section className={styles.opening} aria-labelledby="yasuragi-practice-title">
        <div className={styles.art}>
          <YasuragiCoverMedia title={props.title} coverUrl={privateData?.coverUrl ?? null}
            decorative={props.mode === "public"} artVariant={props.mode === "public" ? props.accent : 0} />
        </div>
        <div className={styles.copy}>
          <p className={styles.kicker}><Leaf size={16} aria-hidden="true"/> Yasuragi · Gyakorlás</p>
          <h1 id="yasuragi-practice-title">{props.title}</h1>
          <div className={styles.meta}>
            <span><Clock3 size={19} aria-hidden="true"/> {props.duration.label}</span>
            {privateData && <span><Leaf size={19} aria-hidden="true"/> {privateData.intensity}</span>}
          </div>
          {props.duration.note && <p className={styles.durationNote}>{props.duration.note}</p>}
          {privateData && <p className={styles.time}><Sun size={17} aria-hidden="true"/> {privateData.times.join(" · ")}</p>}
          <p className={styles.summary}>{props.summary}</p>
          {privateData && privateData.focusTags.length > 0 && <ul className={styles.tags} aria-label="Gyakorlási fókuszok">
            {privateData.focusTags.map(tag => <li key={tag}>{tag}</li>)}
          </ul>}
          <div className={styles.actions}>
            {props.startHref ? <Link className={styles.start} href={props.startHref}>{props.startLabel} <ArrowRight size={19} aria-hidden="true"/></Link> :
              <><span className={`${styles.start} ${styles.disabled}`} aria-disabled="true">Próbalejátszás nem elérhető</span>
                <p className={styles.blocked} role="status">{privateData?.blockedReason ?? "A próbalejátszás most nem indítható."}</p></>}
            <p className={styles.startHint}>{privateData ? "Ez csak adminisztrátori próba, nem publikálás." : "Az indításról a lejátszóban te döntesz."}</p>
          </div>
        </div>
      </section>
      {privateData && <>
        <section className={styles.poses} aria-labelledby="yasuragi-detail-poses">
          <h2 id="yasuragi-detail-poses">A gyakorlás ászanái</h2>
          <p className={styles.galleryNote}>A lehetséges útvonalak és alternatívák pózai, ismétlések nélkül. Nem a lejátszás sorrendje.</p>
          <YasuragiFeaturedPoses ids={privateData.allPoseIds} poses={privateData.poses} unavailable={privateData.posePreviewsUnavailable} layout="detail" />
        </section>
        <div className={styles.extras}>
          <section aria-labelledby="yasuragi-detail-equipment">
            <h2 id="yasuragi-detail-equipment">Amire szükséged lehet</h2>
            {privateData.equipmentKeys.length ? <YasuragiEquipmentGallery keys={privateData.equipmentKeys} /> : <p>A tervezetben nincs megadott eszköz.</p>}
          </section>
          {privateData.flowNotes.length > 0 && <section aria-labelledby="yasuragi-detail-flow">
            <h2 id="yasuragi-detail-flow">A gyakorlás menete</h2>
            <ul className={styles.flow}>{privateData.flowNotes.map(note => <li key={note}>{note}</li>)}</ul>
          </section>}
        </div>
      </>}
    </article>
  </YasuragiSurface>;
}
