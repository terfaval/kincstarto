/** Dependency-free ZIP32 STORE writer. Images are already compressed. No filesystem or server writes. */
export const MAX_REVIEW_BYTES = 350 * 1024 * 1024;
export type ReviewFile = { path: string; bytes: Uint8Array<ArrayBuffer> };
const encoder = new TextEncoder();
const crcTable = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n >>> 0;
});
export function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = crcTable[(crc ^ byte) & 255] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}
export function jsonFile(path: string, value: unknown): ReviewFile {
  return { path, bytes: new Uint8Array(encoder.encode(JSON.stringify(value, null, 2) + "\n")) };
}
export function textFile(path: string, value: string): ReviewFile { return { path, bytes: new Uint8Array(encoder.encode(value)) }; }
export async function sha256(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hash), x => x.toString(16).padStart(2, "0")).join("");
}
export function buildReviewZip(files: readonly ReviewFile[]): Blob {
  if (files.length > 65535) throw new Error("Too many ZIP entries");
  const parts: BlobPart[] = [], central: Uint8Array<ArrayBuffer>[] = [];
  const seen = new Set<string>();
  let offset = 0, centralSize = 0;
  for (const file of files) {
    if (!/^[a-zA-Z0-9_./-]+$/.test(file.path) || file.path.split("/").some(p => !p || p === "." || p === "..") || seen.has(file.path)) throw new Error("Unsafe or duplicate ZIP path");
    seen.add(file.path);
    const name = encoder.encode(file.path), size = file.bytes.byteLength, crc = crc32(file.bytes);
    if (name.length > 65535 || offset + size > MAX_REVIEW_BYTES) throw new Error("Review ZIP size limit exceeded");
    const local = new Uint8Array(30 + name.length), l = new DataView(local.buffer);
    l.setUint32(0, 0x04034b50, true); l.setUint16(4, 20, true); l.setUint16(6, 0x800, true);
    l.setUint16(12, 0x21, true); l.setUint32(14, crc, true); l.setUint32(18, size, true); l.setUint32(22, size, true);
    l.setUint16(26, name.length, true); local.set(name, 30);
    const c = new Uint8Array(46 + name.length), d = new DataView(c.buffer);
    d.setUint32(0, 0x02014b50, true); d.setUint16(4, 20, true); d.setUint16(6, 20, true); d.setUint16(8, 0x800, true);
    d.setUint16(14, 0x21, true); d.setUint32(16, crc, true); d.setUint32(20, size, true); d.setUint32(24, size, true);
    d.setUint16(28, name.length, true); d.setUint32(42, offset, true); c.set(name, 46);
    parts.push(local, file.bytes); central.push(c); offset += local.length + size; centralSize += c.length;
  }
  if (offset + centralSize + 22 > MAX_REVIEW_BYTES) throw new Error("Review ZIP size limit exceeded");
  const end = new Uint8Array(22), e = new DataView(end.buffer);
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true);
  e.setUint32(12, centralSize, true); e.setUint32(16, offset, true);
  return new Blob([...parts, ...central, end], { type: "application/zip" });
}
/** Fit the entire source canvas, never its alpha/content bounding box. */
export function fitCanvas(width: number, height: number, cell: number) {
  if (!(width > 0 && height > 0 && cell > 0)) throw new Error("Invalid image dimensions");
  const ratio = cell / Math.max(width, height);
  return { width: width * ratio, height: height * ratio, x: (cell - width * ratio) / 2, y: (cell - height * ratio) / 2 };
}
export function inspectAlpha(data: Uint8ClampedArray, width: number, height: number) {
  if (data.length !== width * height * 4 || width < 1 || height < 1) throw new Error("Invalid pixels");
  let x0 = width, y0 = height, x1 = -1, y1 = -1, transparent = 0, partial = 0;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const a = data[(y * width + x) * 4 + 3];
    if (!a) transparent++; else { if (a < 255) partial++; x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  }
  const bounds = x1 < 0 ? null : { x: x0, y: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 };
  return { width, height, transparentPixels: transparent, partialAlphaPixels: partial, bounds,
    edgeContact: Boolean(bounds && (x0 === 0 || y0 === 0 || x1 === width - 1 || y1 === height - 1)),
    canvasStandard: width === 1536 && height === 1536,
    // These are observations only; never infer character scale or publication readiness from them.
    alphaState: !bounds ? "empty" : transparent === 0 && partial === 0 ? "opaque" : "has_transparency" };
}
export function detectReviewImage(bytes: Uint8Array): "png" | "webp" | "jpg" | null {
  if (bytes.length >= 24 && [137,80,78,71,13,10,26,10].every((v,i)=>bytes[i]===v)) return "png";
  const ascii = (a: number,b: number) => String.fromCharCode(...bytes.slice(a,b));
  if (bytes.length >= 12 && ascii(0,4)==="RIFF" && ascii(8,12)==="WEBP") return "webp";
  if (bytes.length >= 4 && bytes[0]===255 && bytes[1]===216 && bytes[2]===255) return "jpg";
  return null;
}
