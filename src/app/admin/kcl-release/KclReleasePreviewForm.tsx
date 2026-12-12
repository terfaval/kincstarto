"use client";

import { useRef, useState, type ReactNode } from "react";
import styles from "./release.module.css";

export default function KclReleasePreviewForm({ children, ready }: { children: ReactNode; ready: boolean }) {
  const submitting = useRef(false);
  const [busy, setBusy] = useState(false);
  return <form method="get" action="/admin/kiadasok#kiadas-elonezet" className={styles.form} aria-busy={busy} onSubmit={event => {
    if (submitting.current) { event.preventDefault(); return; }
    submitting.current = true;
    setBusy(true);
  }}>
    {children}
    <section className={styles.action}>
      <div><h2>{ready ? "Kiadás előkészítése" : "Még nincs indítható kiadás"}</h2><p>{ready ? "A kiválasztott terek előnézete; ez még nem küld semmit online." : "Helyben tovább dolgozhatsz. A kiadás feltételeit a részleteknél találod."}</p>
        {busy && <p role="status" className={styles.progress}>A tartalmak ellenőrzése folyamatban. Nagyobb képállománynál ez hosszabb ideig tarthat.</p>}</div>
      <button className={ready ? styles.primary : undefined} type="submit" disabled={busy}>{busy ? "Ellenőrzés folyamatban…" : ready ? "Kiadás előkészítése" : "Állapot frissítése"}</button>
    </section>
  </form>;
}
