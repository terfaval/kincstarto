import { TAMAYURA_LIMITS as L } from "./attention-vocabulary.ts";

/** Accept only bounded JSON values, not arbitrary objects. Errors never echo text. */
export function definitionJsonGuard(input: unknown): string | null {
  const active = new Set<object>();
  let approximateUnits = 0;
  function walk(value: unknown, depth: number): boolean {
    if (depth > L.jsonDepth || ++approximateUnits > L.definitionBytes) return false;
    if (value === null || typeof value === "boolean") return true;
    if (typeof value === "number") return Number.isFinite(value);
    if (typeof value === "string") { approximateUnits += value.length; return approximateUnits <= L.definitionBytes; }
    if (typeof value !== "object" || active.has(value)) return false;
    const array = Array.isArray(value);
    if (!array && Object.getPrototypeOf(value) !== Object.prototype && Object.getPrototypeOf(value) !== null) return false;
    if (array && value.length > L.definitionBytes) return false;
    active.add(value);
    const keys = Reflect.ownKeys(value);
    if (array && keys.length !== value.length + 1) return false;
    for (const key of keys) {
      if (array && key === "length") continue;
      if (typeof key !== "string" || ["__proto__", "prototype", "constructor"].includes(key)) return false;
      if (array && (!/^(0|[1-9][0-9]*)$/.test(key) || Number(key) >= value.length)) return false;
      approximateUnits += key.length;
      const desc = Object.getOwnPropertyDescriptor(value, key);
      if (!desc?.enumerable || !("value" in desc) || !walk(desc.value, depth + 1)) return false;
    }
    active.delete(value);
    return true;
  }
  try {
    if (!walk(input, 0)) return "Input must be finite, bounded, plain JSON without dangerous keys.";
    const bytes = new TextEncoder().encode(JSON.stringify(input)).byteLength;
    return bytes > L.definitionBytes ? "Definition exceeds the 512 KiB limit." : null;
  } catch { return "Input is not safe JSON."; }
}
