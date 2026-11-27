/** Browser-safe ID syntax only. Never assume that syntactically valid means uploaded or public. */
const ID = /^yc_([a-f0-9]{64})_(png|webp)$/;
export type CoverFormat = "png" | "webp";
export function parseCoverAssetId(value: unknown): { assetId: string; format: CoverFormat; hash: string } | null {
  if (typeof value !== "string") return null;
  const match = ID.exec(value);
  return match ? { assetId: value, hash: match[1], format: match[2] as CoverFormat } : null;
}
export function coverPrivatePreviewUrl(assetId: unknown): string | null {
  const parsed = parseCoverAssetId(assetId);
  return parsed ? `/api/admin/yasuragi/covers?id=${parsed.assetId}` : null;
}
