import "server-only";
import { open as openFile, stat } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import yauzl from "yauzl";
import yazl from "yazl";
import Ajv2020 from "ajv/dist/2020.js";
import { createRequire } from "node:module";
import { sha256 } from "./core.ts";

const MAX_FILE = 20_000_000, MAX_TOTAL = 260_000_000, MAX_ENTRIES = 350;
const crc32 = createRequire(import.meta.url)("buffer-crc32") as typeof import("buffer-crc32");
const schemas = ["cover-startup.schema.json", "cover-result.schema.json", "cover-startup-v2.schema.json", "cover-result-v2.schema.json", "cover-direct.schema.json", "cover-startup-v3.schema.json", "cover-illustration-direct.schema.json", "cover-startup-finished.schema.json", "cover-finished-direct.schema.json"].map(name => JSON.parse(readFileSync(join(process.cwd(), "src/features/shiori/covers/resources", name), "utf8")));
const ajv = new Ajv2020({ allErrors: true, strict: false, validateFormats: false });
const validateStartupSchema = ajv.compile(schemas[0]);
const validateResultSchema = ajv.compile(schemas[1]);
const validateStartupV2 = ajv.compile(schemas[2]);
const validateResultV2 = ajv.compile(schemas[3]);
const validateDirect = ajv.compile(schemas[4]);
const validateStartupV3 = ajv.compile(schemas[5]);
const validateDirectV3 = ajv.compile(schemas[6]);
const validateStartupFinished = ajv.compile(schemas[7]);
const validateDirectFinished = ajv.compile(schemas[8]);
const formatOf = (v: unknown) => v && typeof v === "object" ? (v as {format?: string}).format : undefined;

// Duplicate object keys are invisible after JSON.parse. This scanner validates structure
// and decodes each key before insertion, so escaped aliases also collide.
export function parseStrictJson(bytes: Uint8Array): unknown {
  // ignoreBOM=true preserves U+FEFF in the decoded string, so the next check rejects it.
  const text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
  if (text.charCodeAt(0) === 0xfeff) throw new Error("JSON BOM is forbidden");
  let i = 0;
  const ws = () => { while (/\s/.test(text[i] ?? "") && i < text.length) i++; };
  const string = () => {
    const start = i; if (text[i++] !== '"') throw new Error("Invalid JSON string");
    while (i < text.length) {
      const c = text[i++]; if (c === '"') return JSON.parse(text.slice(start, i)) as string;
      if (c === "\\") { if (text[i] === "u") i += 5; else i++; }
      else if (c.charCodeAt(0) < 32) throw new Error("Invalid JSON control character");
    }
    throw new Error("Truncated JSON string");
  };
  const value = (depth: number): void => {
    if (depth > 100) throw new Error("JSON nesting too deep"); ws();
    if (text[i] === "{") {
      i++; ws(); const keys = new Set<string>(); if (text[i] === "}") { i++; return; }
      while (true) {
        ws(); const key = string(); if (keys.has(key)) throw new Error(`Duplicate JSON key: ${key}`); keys.add(key);
        ws(); if (text[i++] !== ":") throw new Error("Invalid JSON object"); value(depth + 1); ws();
        const c = text[i++]; if (c === "}") return; if (c !== ",") throw new Error("Invalid JSON object");
      }
    }
    if (text[i] === "[") {
      i++; ws(); if (text[i] === "]") { i++; return; }
      while (true) { value(depth + 1); ws(); const c = text[i++]; if (c === "]") return; if (c !== ",") throw new Error("Invalid JSON array"); }
    }
    if (text[i] === '"') { string(); return; }
    const rest = text.slice(i); const match = /^(?:true|false|null|-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?)/.exec(rest);
    if (!match) throw new Error("Invalid JSON value"); i += match[0].length;
  };
  value(0); ws(); if (i !== text.length) throw new Error("Trailing JSON content");
  const parsed = JSON.parse(text) as unknown;
  const checkNumbers = (v: unknown): void => { if (typeof v === "number" && !Number.isSafeInteger(v)) throw new Error("Unsafe JSON number"); if (Array.isArray(v)) v.forEach(checkNumbers); else if (v && typeof v === "object") Object.values(v).forEach(checkNumbers); };
  checkNumbers(parsed); return parsed;
}
export function validateStartup(value: unknown): asserts value is Record<string, unknown> {
  const validator = formatOf(value) === "shiori.cover-startup.v4" ? validateStartupFinished : formatOf(value) === "shiori.cover-startup.v3" ? validateStartupV3 : formatOf(value) === "shiori.cover-startup.v2" ? validateStartupV2 : validateStartupSchema;
  if (!validator(value) || !value || typeof value !== "object") throw new Error(`Invalid Startup schema: ${ajv.errorsText(validator.errors)}`);
  if (!Number.isFinite(Date.parse((value as { createdAt: string }).createdAt))) throw new Error("Invalid Startup date-time");
}
export function validateResult(value: unknown): asserts value is Record<string, unknown> {
  const validator = formatOf(value) === "shiori.cover-direct.v3" ? validateDirectFinished : formatOf(value) === "shiori.cover-direct.v2" ? validateDirectV3 : formatOf(value) === "shiori.cover-direct.v1" ? validateDirect : formatOf(value) === "shiori.cover-result.v2" ? validateResultV2 : validateResultSchema;
  if (!validator(value) || !value || typeof value !== "object") throw new Error(`Invalid Result schema: ${ajv.errorsText(validator.errors)}`);
}
export type Descriptor = { path: string; sha256: string; bytes: number };
export function verifyDescriptor(descriptor: Descriptor, bytes: Uint8Array) {
  if (descriptor.bytes !== bytes.length || descriptor.sha256 !== sha256(bytes)) throw new Error(`Asset hash/size mismatch: ${descriptor.path}`);
}
export function inspectReviewMarkdown(bytes: Uint8Array) {
  if (bytes.length > 1_000_000) throw new Error("Review text exceeds limit");
  const text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
  if (text.charCodeAt(0) === 0xfeff || /[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(text) || /<\s*\/?\s*[a-z!][^>]*>/i.test(text) || /(?:javascript|data):/i.test(text)) throw new Error("Review must be plain Markdown without HTML or executable links");
  return text;
}
type Entry = yauzl.Entry;
export async function openCoverZip(path: string) {
  const info = await stat(path); if (info.size < 22 || info.size > MAX_TOTAL) throw new Error("ZIP size outside limit");
  // Require EOCD to end exactly at EOF, permitting a standards-compliant ZIP comment.
  const handle = await openFile(path, "r"); const tailSize = Math.min(info.size, 65557), tail = Buffer.alloc(tailSize), magic = Buffer.alloc(4);
  try { await handle.read(magic, 0, 4, 0); await handle.read(tail, 0, tailSize, info.size - tailSize); } finally { await handle.close(); }
  if (magic.readUInt32LE(0) !== 0x04034b50) throw new Error("Invalid ZIP magic");
  let eocd = -1; for (let p = tail.length - 22; p >= 0; p--) if (tail.readUInt32LE(p) === 0x06054b50 && p + 22 + tail.readUInt16LE(p + 20) === tail.length) { eocd = p; break; }
  if (eocd < 0) throw new Error("ZIP trailing bytes or missing directory");
  const zip = await new Promise<yauzl.ZipFile>((resolve, reject) => yauzl.open(path, { lazyEntries: true, autoClose: false, validateEntrySizes: true, strictFileNames: true }, (error, file) => error || !file ? reject(error ?? new Error("Cannot open ZIP")) : resolve(file)));
  const entries = new Map<string, Entry>(), folded = new Set<string>(); let total = 0;
  try {
    await new Promise<void>((resolve, reject) => {
      zip.on("error", reject); zip.on("entry", (entry: Entry) => {
        const name = entry.fileName, mode = entry.externalFileAttributes >>> 16;
        if (!/^[\x21-\x7e]{1,180}$/.test(name) || name.includes("\\") || name.includes("..") || name.startsWith("/") || name.includes(":") || name.endsWith("/") || name.includes("//") || (mode & 0xf000) === 0xa000 || (entry.generalPurposeBitFlag & 1) || ![0, 8].includes(entry.compressionMethod) || entry.uncompressedSize > MAX_FILE || entry.compressedSize > MAX_FILE || entry.uncompressedSize / Math.max(1, entry.compressedSize) > 200 || entries.has(name) || folded.has(name.toLowerCase())) { reject(new Error(`Unsafe ZIP entry: ${name}`)); return; }
        entries.set(name, entry); folded.add(name.toLowerCase()); total += entry.uncompressedSize;
        if (entries.size > MAX_ENTRIES || total > MAX_TOTAL) { reject(new Error("ZIP expansion exceeds limit")); return; }
        zip.readEntry();
      }); zip.on("end", resolve); zip.readEntry();
    });
  } catch (error) { zip.close(); throw error; }
  return {
    files: new Set(entries.keys()),
    async read(name: string): Promise<Buffer> {
      const entry = entries.get(name); if (!entry) throw new Error(`Missing ZIP entry: ${name}`);
      const stream = await new Promise<NodeJS.ReadableStream>((resolve, reject) => zip.openReadStream(entry, (error, result) => error || !result ? reject(error ?? new Error("Cannot read ZIP entry")) : resolve(result)));
      const chunks: Buffer[] = []; let size = 0;
      for await (const part of stream) { const bytes = Buffer.from(part); size += bytes.length; if (size > MAX_FILE || size > entry.uncompressedSize) throw new Error(`ZIP entry exceeds declared size: ${name}`); chunks.push(bytes); }
      const bytes = Buffer.concat(chunks); if (size !== entry.uncompressedSize) throw new Error(`Truncated ZIP entry: ${name}`);
      // CRC32 is checked independently of yauzl's size check.
      if (crc32.unsigned(bytes) !== entry.crc32) throw new Error(`ZIP CRC mismatch: ${name}`);
      return bytes;
    },
    close() { zip.close(); },
  };
}
export async function writeCoverZip(files: { path: string; bytes: Uint8Array }[]): Promise<Buffer> {
  const zip = new yazl.ZipFile();
  for (const file of files) zip.addBuffer(Buffer.from(file.bytes), file.path, { mtime: new Date("2000-01-01T00:00:00Z"), compress: true });
  zip.end(); const parts: Buffer[] = [];
  for await (const part of zip.outputStream) parts.push(Buffer.from(part));
  return Buffer.concat(parts);
}
