import { NextResponse } from "next/server";
import { isAdminRequest } from "@/lib/adminAuth";
import { readKclPoseImageAsset } from "@/lib/kclYasuragiImages";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: { params: Promise<{ asset: string }> }) {
  if (!(await isAdminRequest())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { asset } = await params;
  const match = /^([a-f0-9]{64})\.(png|webp)$/.exec(asset);
  if (!match) return NextResponse.json({ error: "Invalid image asset" }, { status: 400 });
  try {
    const bytes = await readKclPoseImageAsset(match[1], match[2] as "png" | "webp");
    return new NextResponse(new Uint8Array(bytes), { headers: { "Content-Type": match[2] === "png" ? "image/png" : "image/webp",
      "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
  } catch { return NextResponse.json({ error: "Image unavailable" }, { status: 404 }); }
}
