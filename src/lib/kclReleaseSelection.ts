/** The hidden form marker distinguishes a first visit from an intentionally empty selection. */
export function requestedKclModules(
  query: string | string[] | undefined,
  submitted: string | string[] | undefined,
  ready: readonly string[],
): string[] {
  if (submitted === undefined && query === undefined) return [...ready];
  const raw = query === undefined ? [] : Array.isArray(query) ? query : [query];
  return [...new Set(raw.flatMap(value => value.split(",")).filter(value => ready.includes(value)))];
}
