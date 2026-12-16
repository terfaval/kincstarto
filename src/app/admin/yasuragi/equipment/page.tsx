import Link from "next/link";
import { practiceWorkspaceHref, validPracticeReturn } from "@/features/yasuragi/lib/practice-workspace-context";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { isAdminRequest } from "@/lib/adminAuth";
import { readEquipmentCatalogue } from "@/lib/kclEquipmentStore";
import YasuragiWorkshopNav from "@/features/yasuragi/components/YasuragiWorkshopNav";
import { YasuragiAdminFrame } from "@/features/yasuragi/components/YasuragiSurface";
import YasuragiEquipmentImage from "@/features/yasuragi/components/YasuragiEquipmentImage";
import YasuragiEquipmentEditor from "@/features/yasuragi/components/YasuragiEquipmentEditor";
import styles from "@/features/yasuragi/styles/YasuragiEquipmentWorkspace.module.css";

export const metadata: Metadata = { title: "Yasuragi – Eszköztár", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function YasuragiEquipmentPage({ searchParams }: { searchParams: Promise<{ equipment?: string | string[]; returnDraft?: string | string[] }> }) {
  if (!(await isAdminRequest())) redirect("/login");
  const params = await searchParams;
  const returnDraft = validPracticeReturn(params.returnDraft);
  const requested = typeof params.equipment === "string" && params.equipment.length <= 120 ? params.equipment : null;
  const snapshot = await readEquipmentCatalogue();
  const items = snapshot.catalogue.records;
  const focused = requested === null ? null : items.find(item => item.key === requested);
  const href = (key?:string) => {const query=new URLSearchParams(); if(key)query.set("equipment",key); if(returnDraft)query.set("returnDraft",returnDraft);return `/admin/yasuragi/equipment${query.size?`?${query}`:""}`;};
  return <YasuragiAdminFrame backHref="/admin/yasuragi/workshop" backLabel="Vissza a Műhelybe"><main className={styles.page}>
    <YasuragiWorkshopNav format="equipment" />
    <header><span className={styles.eyebrow}>YASURAGI · ESZKÖZTÁR</span><h1>Eszköztár</h1>
      {returnDraft && <Link className={styles.returnLink} href={practiceWorkspaceHref(returnDraft)}>← Vissza a kiinduló gyakorlástervezethez</Link>}
      {requested && !focused && <p role="alert">Ismeretlen eszközkulcs: {requested}. A gyakorlásban kell javítani; nem választottunk automatikus helyettesítőt.</p>}
      <p>A gyakorlások és ászanák stabil eszközkulcsai. Az alap- és célzott eszközök új authoringhoz választhatók; a korábbi kulcsokat megőrizzük.</p></header>
    {focused ? <><Link className={styles.returnLink} href={href()}>← Összes eszköz</Link><YasuragiEquipmentEditor key={focused.key} initial={snapshot} targetKey={focused.key}/></> :
      <section aria-label="Eszközök" className={styles.catalogue}>
        {([['basic','Alapeszközök'],['targeted','Célzott eszközök'],['legacy','Korábbi eszközkulcsok']] as const).map(([tier,label])=><section key={tier}><h2>{label}</h2><div className={styles.grid}>{items.filter(item=>item.tier===tier).map(item=><Link className={styles.catalogueLink} key={item.key} href={href(item.key)}><div className={styles.image}>{item.imageRef?<img src={item.imageRef} alt=""/>:<YasuragiEquipmentImage label={item.key}/>}</div><div className={styles.cardCopy}><strong>{item.label}</strong><span>{item.family||item.key}</span><small>{item.imageRef?"Helyi illusztráció":"Natív kép / piktogram"}</small></div></Link>)}</div></section>)}
      </section>}
  </main></YasuragiAdminFrame>;
}
