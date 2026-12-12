import { redirect } from "next/navigation";
import { isAdminRequest } from "@/lib/adminAuth";

export const dynamic = "force-dynamic";

type Query = { modules?: string | string[]; submitted?: string | string[]; candidateSha?: string | string[] };

/** Old bookmarks and saved journal links remain usable; no action is performed here. */
export default async function LegacyReleasePage({ searchParams }: { searchParams: Promise<Query> }) {
  if (!(await isAdminRequest())) redirect("/login");
  const query = await searchParams;
  const params = new URLSearchParams();
  for (const key of ["modules", "submitted", "candidateSha"] as const) {
    const value = query[key];
    if (typeof value === "string") params.append(key, value);
    else if (Array.isArray(value)) for (const item of value) params.append(key, item);
  }
  const suffix = params.toString();
  redirect(suffix ? `/admin/kiadasok?${suffix}` : "/admin/kiadasok");
}
