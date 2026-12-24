export function isPositiveRouteId(value: string | null): boolean {
  return value !== null && /^[0-9]+$/.test(value) &&
    Number.isSafeInteger(Number(value)) && Number(value) > 0;
}
