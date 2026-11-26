import { redirect } from "next/navigation";
/** Historical image-editor link; no changes to image store or upload API. */
export default function YogiIllustrationsAdminPage() { redirect("/admin/yasuragi/asanas?view=images"); }
