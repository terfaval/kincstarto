export function v2PlayerHeaderLabel(mode: "private-preview" | "public", miniWindow: boolean) {
  if (mode === "public") return "YASURAGI";
  return miniWindow ? "PRIVÁT PRÓBA" : "PRIVÁT LEJÁTSZÓPRÓBA · NEM PUBLIKÁLT";
}
