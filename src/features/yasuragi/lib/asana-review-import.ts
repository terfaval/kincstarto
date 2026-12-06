import { isRecord, MAX_RESULT_BYTES, RESULT_SCHEMA } from "./asana-review-result.ts";

// Browser-safe routing only. Each existing parser/server still validates its own contract.
export const MAX_IMPORT_BYTES = MAX_RESULT_BYTES;
export type ImportKind = "review" | "apply" | "draft";
export function routeReviewImport(value: unknown, size: number): ImportKind {
  if (!Number.isSafeInteger(size) || size < 1 || size > MAX_IMPORT_BYTES) throw new Error("Érvénytelen JSON-fájlméret (max. 5 MiB).");
  if (!isRecord(value) || value.proposalOnly !== true) throw new Error("Csak javaslati QA/Apply JSON vagy QA-tervezet tölthető be.");
  switch (value.schema) {
    case RESULT_SCHEMA: return "review";
    case "yasuragi.asana-review.workspace-draft.v1": return "draft";
    case "yasuragi.asana-review.apply-result.v1":
      if (size > 100_000) throw new Error("Az Apply Result legfeljebb 100 kB lehet.");
      return "apply";
    default: throw new Error("Ismeretlen JSON-séma. Az ászanatár szöveges Result fájlját az Ászanaműhelyben importáld.");
  }
}
