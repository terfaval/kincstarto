import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { isAdminRequest } from "@/lib/adminAuth";
import TamayuraPlayer from "@/features/tamayura/components/TamayuraPlayer";
import { getPreviewCase, previewCases } from "@/features/tamayura/lib/preview-cases";
import { buildPreviewPlan } from "@/features/tamayura/lib/preview-plan";
import styles from "@/features/tamayura/components/tamayura-player.module.css";

export const metadata: Metadata = { title: "Tamayura · Helyi player-próba", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";
export const revalidate = 0;
export const runtime = "nodejs";
const href = "/admin/tamayura/preview";

/** Local authenticated QA only. No draft, content or release writes. */
export default async function TamayuraPreviewPage({ searchParams }: { searchParams: Promise<{ case?: string | string[] }> }) {
  if (!(await isAdminRequest())) redirect("/login");
  if (process.env.NODE_ENV !== "development") notFound();
  const id = (await searchParams).case;
  if (id !== undefined) {
    if (typeof id !== "string" || !getPreviewCase(id)) notFound();
    // Missing/unreadable test fixture: show a safe error, no fallback.
    const result = await buildPreviewPlan(id, async (name) => JSON.parse(await readFile(join(process.cwd(), "scripts", "qa", "fixtures", "tamayura", `${name}.test-only.json`), "utf8"))).catch(() => null);
    if (result?.ok) return <TamayuraPlayer key={id} plan={result.plan} catalogue={result.catalogue} returnHref={href} />;
    return <main className={styles.previewShell}><div className={styles.previewInner}><header className={styles.previewHeader}><h1 className={styles.previewTitle}>A próba nem tölthető be</h1><p>A technikai fixture vagy a lejátszási terv ellenőrzése sikertelen.</p><Link className={styles.secondary} href={href}>Vissza a próbákhoz</Link></header></div></main>;
  }
  const groups = new Map<string, { id: string; variant: string }[]>();
  for (const c of previewCases.filter((c) => c.kind === "authored")) {
    const [title, ...variant] = c.label.split(" · ");
    const options = groups.get(title) ?? [];
    options.push({ id: c.id, variant: variant.join(" · ") || "Próba indítása" });
    groups.set(title, options);
  }
  return <main className={styles.previewShell}><div className={styles.previewInner}>
    <header className={styles.header}><span className={styles.brand}><span className={styles.bead} aria-hidden="true" /> Tamayura</span><Link className={styles.secondary} href="/admin/tamayura">Vissza az adminba</Link></header>
    <div className={styles.previewHeader}>
      <p className={styles.eyebrow}>Helyi műhely · QA-02</p>
      <h1 className={styles.previewTitle}>Gyakorlási próbák</h1>
      <p>Technikai minták, szakmai ellenőrzés előtt. A próbák valós időben futnak, nem publikus meditációk.</p>
    </div>
    <section className={styles.previewSection} aria-labelledby="qa-free"><h2 id="qa-free">Rövid technikai próbák</h2><div className={styles.previewCard}>
      {previewCases.filter((c) => c.kind === "free").map((c) => <Link key={c.id} prefetch={false} className={styles.previewLink} href={`${href}?case=${c.id}`}><span>{c.label}</span><span aria-hidden="true">›</span></Link>)}
    </div></section>
    <section className={styles.previewSection} aria-labelledby="qa-authored"><h2 id="qa-authored">Meditációk · {groups.size} gyakorlat, {previewCases.filter((c) => c.kind === "authored").length} változat</h2><div className={styles.previewGrid}>
      {[...groups].map(([title, options]) => <article key={title} className={styles.previewCard} aria-label={title}>
        <h3><span className={styles.bead} aria-hidden="true" />{title}</h3>
        {options.map((c) => <Link key={c.id} prefetch={false} className={styles.previewLink} href={`${href}?case=${c.id}`} aria-label={`${title} · ${c.variant}`}><span>{c.variant}</span><span aria-hidden="true">›</span></Link>)}
      </article>)}
    </div></section>
  </div></main>;
}
