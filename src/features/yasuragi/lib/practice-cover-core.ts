/** UI-02c: immutable, content-addressed *private* v2 cover proposals.
 * These IDs are catalogue.coverAssetId values, not publication permissions.
 */
import { createHash } from "node:crypto";
export { parseCoverAssetId, coverPrivatePreviewUrl } from "./practice-cover-id.ts";

export const MAX_YASURAGI_COVER_BYTES = 6_000_000;
export const MAX_YASURAGI_COVER_DIMENSION = 8192;
import type { CoverFormat } from "./practice-cover-id.ts";
export type CoverInfo = { assetId: string; format: CoverFormat; contentType: "image/png" | "image/webp"; width: number; height: number };

const u16le = (v: Uint8Array, offset: number) => v[offset] | (v[offset + 1] << 8);
const u24le = (v: Uint8Array, offset: number) => v[offset] | (v[offset + 1] << 8) | (v[offset + 2] << 16);
const u32be = (v: Uint8Array, offset: number) => (v[offset] * 0x1000000) + (v[offset + 1] << 16) + (v[offset + 2] << 8) + v[offset + 3];
const u32le = (v: Uint8Array, offset: number) => (v[offset]) + (v[offset + 1] << 8) + (v[offset + 2] << 16) + (v[offset + 3] * 0x1000000);
const ascii = (v: Uint8Array, from: number, length: number) => String.fromCharCode(...v.slice(from, from + length));

/** Recognize real PNG/WebP bytes, not browser-supplied filename/MIME. No SVG or URLs. */
export function inspectCoverBytes(bytes: Uint8Array): CoverInfo {
  if (bytes.length < 30 || bytes.length > MAX_YASURAGI_COVER_BYTES) throw new Error("A borító 30 bájt és 6 MB közötti PNG vagy WebP lehet.");
  let format: CoverFormat;
  let width = 0;
  let height = 0;
  if (bytes[0] === 137 && ascii(bytes, 1, 3) === "PNG" && bytes[4] === 13 && bytes[5] === 10 && bytes[6] === 26 && bytes[7] === 10) {
    format = "png";
    if (u32be(bytes, 8) !== 13 || ascii(bytes, 12, 4) !== "IHDR") throw new Error("Sérült PNG-fejléc.");
    width = u32be(bytes, 16); height = u32be(bytes, 20);
    if (bytes[24] !== 8 && bytes[24] !== 16) throw new Error("Nem támogatott PNG színmélység.");
    // Reject headers posing as images: require bounded chunks and a final IEND.
    let position = 8;
    let hasImageData = false;
    let ended = false;
    while (position + 12 <= bytes.length) {
      const length = u32be(bytes, position);
      if (length > bytes.length - position - 12) throw new Error("Csonka PNG chunk.");
      const kind = ascii(bytes, position + 4, 4);
      if (position === 8 && kind !== "IHDR") throw new Error("Hiányzó PNG IHDR.");
      if (kind === "IDAT") hasImageData = true;
      const next = position + 12 + length;
      if (kind === "IEND") { if (length !== 0 || next !== bytes.length) throw new Error("Sérült PNG végjel."); ended = true; break; }
      position = next;
    }
    if (!hasImageData || !ended) throw new Error("Hiányzó PNG-képadat vagy végjel.");
  } else if (ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 4) === "WEBP") {
    format = "webp";
    if (u32le(bytes, 4) !== bytes.length - 8) throw new Error("Sérült WebP-konténer.");
    const kind = ascii(bytes, 12, 4);
    if (kind === "VP8X" && bytes.length >= 30) {
      width = 1 + u24le(bytes, 24); height = 1 + u24le(bytes, 27);
    } else if (kind === "VP8L" && bytes.length >= 25 && bytes[20] === 0x2f) {
      width = 1 + (bytes[21] | ((bytes[22] & 0x3f) << 8));
      height = 1 + ((bytes[22] >> 6) | (bytes[23] << 2) | ((bytes[24] & 0xf) << 10));
    } else if (kind === "VP8 " && bytes.length >= 30 && bytes[23] === 0x9d && bytes[24] === 0x01 && bytes[25] === 0x2a) {
      width = u16le(bytes, 26) & 0x3fff; height = u16le(bytes, 28) & 0x3fff;
    } else throw new Error("Nem támogatott vagy sérült WebP-kép.");
  } else throw new Error("Csak valódi PNG vagy WebP képfájl fogadható be.");
  if (width < 400 || height < 240 || width > MAX_YASURAGI_COVER_DIMENSION || height > MAX_YASURAGI_COVER_DIMENSION || width * height > 35_000_000)
    throw new Error("A borító felbontása nem megfelelő (min. 400×240, max. 35 megapixel).");
  const hash = createHash("sha256").update(bytes).digest("hex");
  return { assetId: `yc_${hash}_${format}`, format, contentType: format === "png" ? "image/png" : "image/webp", width, height };
}
