import { createHash } from "node:crypto";

export const startupHash = (bytes: Uint8Array | string) => createHash("sha256").update(bytes).digest("hex");
export const startupJson = (value: unknown) => Buffer.from(JSON.stringify(value, null, 2) + "\n", "utf8");
export type StartupFile = { path: string; role: string; bytes: Buffer };
export type StartupContext = {
  taskId: string; module: "shiori" | "yasuragi" | "kaori"; task: string;
  createdAt: string; baseSha: string; targetIds: string[]; relatedIds: string[];
  context: string; nativeFormat: string; resultFormat: string; imageSlots: string[];
  limitations: string[];
};
export function describeStartup(context: StartupContext, files: StartupFile[]) {
  const paths = new Set(["manifest.json"]);
  if (!/^[a-f0-9]{64}$/.test(context.baseSha)) throw new Error("Invalid Startup base revision");
  let size = 0;
  const entries = files.map(file => {
    if (!/^[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)*$/.test(file.path) || file.path.split("/").some(p => p === "." || p === "..") || paths.has(file.path.toLowerCase())) throw new Error("Invalid Startup file path");
    paths.add(file.path.toLowerCase());
    size += file.bytes.length;
    if (size > 25_000_000) throw new Error("Startup package too large");
    return { path: file.path, role: file.role, bytes: file.bytes.length, sha256: startupHash(file.bytes) };
  });
  return { format: "kcl.startup.v1" as const, ...context, files: entries };
}
