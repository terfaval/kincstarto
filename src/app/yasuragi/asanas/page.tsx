import { notFound } from "next/navigation";
import Link from "next/link";
import { kclSourceMode } from "@/lib/kclWorkspace";
import { getYogiKnowledgeStore } from "@/lib/yogiKnowledgeStore";
import { resolveYogiImageUrl } from "@/lib/yogiImageUrl";

export const metadata = { title: "Ászanatár | Yasuragi" };
export const dynamic = "force-dynamic";

/** Public reader for the complete, frozen native catalogue; no legacy Blob fallback. */
export default async function YasuragiAsanasPage() {
  if (kclSourceMode("yasuragi") !== "repo") notFound();
  const poses = await getYogiKnowledgeStore().listPoses();
  return <main className="public-page" style={{ maxWidth: 1000, margin: "0 auto", padding: "2rem 1rem" }}>
    <Link href="/yasuragi">← Yasuragi</Link>
    <h1>Ászanatár</h1>
    <p>{poses.length} ászana a kiadott katalógusban.</p>
    <div style={{ display: "grid", gap: "1rem", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 280px), 1fr))" }}>
      {poses.map(pose => {
        const image = resolveYogiImageUrl(pose.mannequin_angled.asset_ref);
        return <article key={pose.id} style={{ border: "1px solid currentColor", borderRadius: 12, padding: "1rem" }}>
          {image && <img src={image} alt={pose.name_hu} loading="lazy" style={{ width: "100%", aspectRatio: "1", objectFit: "contain" }} />}
          <h2>{pose.name_hu}</h2>
          <p>{pose.summary}</p>
          <details>
            <summary>Részletek</summary>
            <p><strong>Felvétel:</strong> {pose.entry}</p>
            <p><strong>Kitartás:</strong> {pose.hold}</p>
            <p><strong>Kilépés:</strong> {pose.exit}</p>
            <p><strong>Légzés:</strong> {pose.breath}</p>
            {pose.contraindications.length > 0 && <p><strong>Ellenjavallatok:</strong> {pose.contraindications.join(", ")}</p>}
          </details>
        </article>;
      })}
    </div>
  </main>;
}
