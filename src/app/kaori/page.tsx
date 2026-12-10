import type { Metadata } from "next";
import KaoriApp from "@/features/kaori/components/KaoriApp";
import { readKaori, KaoriStoreNotInitialized } from "@/features/kaori/lib/store";
import { publicKaori } from "@/features/kaori/lib/public";
import { freshCatalog } from "@/features/kaori/lib/unified";
import { readRepoKaori } from "@/lib/kclKaoriRepo";
import { kclSourceMode } from "@/lib/kclWorkspace";
import { isAdminRequest } from "@/lib/adminAuth";
import { redirect } from "next/navigation";
export const metadata: Metadata={title:"Kaori – A teásdoboz | Kincstartó"};
export const dynamic="force-dynamic";
export const revalidate=0;
export default async function KaoriPage(){
  const mode = kclSourceMode("kaori");
  if (mode === "local" && !(await isAdminRequest())) redirect("/login");
  let unavailable=false;
  let catalog=publicKaori(freshCatalog());
  if (mode === "repo") {
    try { catalog = await readRepoKaori(); }
    catch { unavailable = true; }
    return <KaoriApp catalog={catalog} unavailable={unavailable} showGuide/>;
  }
  try{catalog=publicKaori((await readKaori()).catalog);}
  catch(e){if(mode === "local" || !(e instanceof KaoriStoreNotInitialized))unavailable=true;}
  return <KaoriApp catalog={catalog} unavailable={unavailable} showGuide/>;
}
