import { NextResponse } from "next/server";
import { readKaori, KaoriStoreNotInitialized } from "@/features/kaori/lib/store";
import { publicKaori } from "@/features/kaori/lib/public";
import { freshCatalog } from "@/features/kaori/lib/unified";
import { readRepoKaori } from "@/lib/kclKaoriRepo";
import { kclSourceMode } from "@/lib/kclWorkspace";
import { isAdminRequest } from "@/lib/adminAuth";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export async function GET(){
  const mode = kclSourceMode("kaori");
  if (mode === "local" && !(await isAdminRequest())) return NextResponse.json({error:"Unauthorized"},{status:401,headers:{"Cache-Control":"private, no-store"}});
  if (mode === "repo") {
    try { return NextResponse.json(await readRepoKaori(), { headers: { "Cache-Control": "no-store" } }); }
    catch { return NextResponse.json({error:"A Kaori kiadott katalógusa nem érhető el."},{status:503,headers:{"Cache-Control":"no-store"}}); }
  }
  try {const live=await readKaori();return NextResponse.json(publicKaori(live.catalog),{headers:{"Cache-Control":"no-store"}});}
  catch(e){if(mode !== "local" && e instanceof KaoriStoreNotInitialized)return NextResponse.json(publicKaori(freshCatalog()),{headers:{"Cache-Control":"no-store"}});
    return NextResponse.json({error:"A Kaori teák átmenetileg nem érhetők el."},{status:503,headers:{"Cache-Control":"no-store"}});}
}
