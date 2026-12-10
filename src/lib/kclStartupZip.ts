import "server-only";
import yazl from "yazl";
import { describeStartup, startupJson, type StartupContext, type StartupFile } from "./kclStartupManifest.ts";

/** Only explicitly supplied files; no filesystem traversal or private state discovery. */
export async function buildStartupZip(context: StartupContext, files: StartupFile[]) {
  const manifest = describeStartup(context, files);
  const zip = new yazl.ZipFile();
  const chunks: Buffer[] = [];
  const done = new Promise<Buffer>((resolve, reject) => {
    zip.outputStream.on("data", (chunk: Buffer) => chunks.push(chunk));
    zip.outputStream.once("error", reject);
    zip.outputStream.once("end", () => resolve(Buffer.concat(chunks)));
  });
  const mtime = new Date("2000-01-01T00:00:00Z");
  zip.addBuffer(startupJson(manifest), "manifest.json", { mtime });
  for (const file of files) zip.addBuffer(file.bytes, file.path, { mtime });
  zip.end();
  return { manifest, bytes: await done };
}
