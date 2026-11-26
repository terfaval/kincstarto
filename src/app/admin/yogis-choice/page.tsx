import { redirect } from "next/navigation";
/** Historical admin link. The catalogue now has a Yasuragi-owned entry. */
export default function YogisChoicePage() { redirect("/admin/yasuragi/asanas"); }
