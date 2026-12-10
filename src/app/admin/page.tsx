import KincstartoMenu from "@/app/KincstartoMenu";
import Link from "next/link";

export const metadata = {
  title: "Kincstartó · Admin főmenü",
};

export default function AdminHomePage() {
  // AdminLayout and proxy.ts both enforce the signed administrator session.
  return <><KincstartoMenu adminMode /><nav aria-label="KCL kiadáskezelés" style={{textAlign:"center",padding:"1rem"}}><Link href="/admin/kcl-release">KCL Kiadáskezelő · helyi előnézet</Link></nav></>;
}
