import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/adminAuth";
import { FREE_DEFAULT_MAX_BYTES, saveSharedFreeDefault } from "@/features/tamayura/lib/shared-free-default";

export const runtime = "nodejs";
const headers = { "Cache-Control": "private, no-store" };
const reply = (error: string, status: number) => NextResponse.json({ error }, { status, headers });

export async function POST(request: Request) {
  const denied = await requireAdmin(request);
  if (denied) return denied;
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json" || !request.body)
    return reply("JSON kérés szükséges.", 400);
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  let input: unknown;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > FREE_DEFAULT_MAX_BYTES + 1024) {
        await reader.cancel();
        return reply("Túl nagy beállítás.", 413);
      }
      chunks.push(value);
    }
    input = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks)));
  } catch {
    return reply("Érvénytelen JSON.", 400);
  } finally {
    reader.releaseLock();
  }
  const result = await saveSharedFreeDefault(input);
  return result.ok
    ? NextResponse.json({ config: result.config, library: result.library, revision: result.revision }, { headers })
    : reply(result.error, result.status);
}
