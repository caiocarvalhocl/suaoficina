import { documentCheckDigit, documentDigits, formatDocument } from "../../shared/utils/document.util";

export function demoCpf(id: number): string {
  const base = String(id).padStart(9, "0");
  const first = documentCheckDigit(base, [10, 9, 8, 7, 6, 5, 4, 3, 2]);
  const partial = base + first;
  const second = documentCheckDigit(partial, [11, 10, 9, 8, 7, 6, 5, 4, 3, 2]);
  return formatDocument(partial + second);
}

export function normalizeClientDocument(value: string): string | null {
  if (!value.trim()) return null;
  const characters = documentDigits(value);
  return /^(\d{11}|[A-Z0-9]{12}\d{2})$/.test(characters) ? formatDocument(characters) : value;
}

export function matchesDocument(value: string | undefined, term: string): boolean {
  const search = documentDigits(term);
  return !!search && documentDigits(value ?? "").includes(search);
}
