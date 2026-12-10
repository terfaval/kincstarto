import { redirect } from "next/navigation";
import { isAdminRequest } from "@/lib/adminAuth";
import { parseKaoriRecordContext } from "@/features/kaori/lib/preparationTrial";
import KaoriAdmin from "./KaoriAdmin";
export const metadata={title:"Kaori Unified · Kincstartó admin"};
export const dynamic="force-dynamic";
export default async function KaoriAdminPage({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}){
  if(!(await isAdminRequest()))redirect("/login");
  const initialRecord=parseKaoriRecordContext(await searchParams);
  return <KaoriAdmin key={initialRecord?`${initialRecord.kind}/${initialRecord.id}`:"catalogue"} localMode={process.env.KCL_LOCAL_MODE === "1" && process.env.NODE_ENV !== "production"} initialRecord={initialRecord}/>;
}
