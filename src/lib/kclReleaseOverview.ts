/** Read-only presentation helpers. These do not confer release eligibility. */
export const releaseModuleLabels = { shiori: "Shiori", yasuragi: "Yasuragi", kaori: "Kaori" } as const;
export const releaseModuleLinks = { shiori: "/admin/shiori", yasuragi: "/admin/yasuragi/workshop", kaori: "/admin/kaori" } as const;
export type ReleaseRecord = { id: string; label: string; kind: string };
export type ReleaseChange = ReleaseRecord & { change: "added" | "removed" | "changed" };

function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value !== null && typeof value === "object") {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record).sort().map(key => `${JSON.stringify(key)}:${canonical(record[key])}`).join(",")}}`;
  }
  return JSON.stringify(value) ?? "undefined";
}

/** Compare records only within the given kind. Array ordering remains significant. */
export function releaseRecordChanges<T extends { id: string }>(before: readonly T[], after: readonly T[], kind: string, label: (record: T) => string): ReleaseChange[] {
  const old = new Map(before.map(item => [item.id, item]));
  const next = new Map(after.map(item => [item.id, item]));
  const changes: ReleaseChange[] = [];
  for (const id of [...new Set([...old.keys(), ...next.keys()])].sort()) {
    const a = old.get(id), b = next.get(id);
    if (a && b && canonical(a) === canonical(b)) continue;
    const record = b ?? a;
    if (record) changes.push({ id, kind, label: label(record), change: !a ? "added" : !b ? "removed" : "changed" });
  }
  return changes;
}

export function releaseFileSummary(files: readonly { bytes: Uint8Array }[]) {
  return { count: files.length, bytes: files.reduce((total, file) => total + file.bytes.byteLength, 0) };
}

export function frozenFileSummary(files: readonly { bytes: number; change: "add" | "modify" | "same" }[], removed: readonly unknown[]) {
  return { added: files.filter(file => file.change === "add").length,
    modified: files.filter(file => file.change === "modify").length,
    unchanged: files.filter(file => file.change === "same").length,
    removed: removed.length, bytes: files.reduce((sum, file) => sum + file.bytes, 0) };
}

export function releaseSize(bytes: number) {
  return `${bytes.toLocaleString("hu-HU")} bájt`;
}
