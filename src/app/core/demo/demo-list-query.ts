import { DemoHttpError } from "./demo-http-error";

export const MALFORMED_PARAMETER_MESSAGE =
  "Não foi possível processar a requisição. Verifique os dados enviados.";
export const INVALID_SORT_MESSAGE = "Campo de ordenação inválido";

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const INTEGER = /^-?\d+$/;

export interface DemoPeriod {
  start: Date | null;
  endExclusive: Date | null;
}

export type SortValue = string | number | null | undefined;

export interface ParsedSort {
  field: string;
  descending: boolean;
}

export function parseOptionalId(value: string | undefined): number | null {
  if (value === undefined || value === "") return null;
  if (!INTEGER.test(value)) throw DemoHttpError.badRequest(MALFORMED_PARAMETER_MESSAGE);
  return Number(value);
}

export function parseOptionalBoolean(value: string | undefined): boolean | null {
  if (value === undefined || value === "") return null;
  if (value !== "true" && value !== "false") {
    throw DemoHttpError.badRequest(MALFORMED_PARAMETER_MESSAGE);
  }
  return value === "true";
}

export function containsIgnoringCase(value: string | null | undefined, term: string): boolean {
  return (value ?? "").toLowerCase().includes(term.toLowerCase());
}

export function parseOptionalDate(value: string | undefined): Date | null {
  if (value === undefined || value === "") return null;
  const match = ISO_DATE.exec(value);
  if (!match) throw DemoHttpError.badRequest(MALFORMED_PARAMETER_MESSAGE);
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(year, month - 1, day);
  if (date.getMonth() !== month - 1 || date.getDate() !== day) {
    throw DemoHttpError.badRequest(MALFORMED_PARAMETER_MESSAGE);
  }
  return date;
}

export function parsePeriod(
  from: string | undefined,
  to: string | undefined,
  name: string,
): DemoPeriod {
  const start = parseOptionalDate(from);
  const end = parseOptionalDate(to);
  if (start && end && start > end) {
    throw DemoHttpError.badRequest(
      `A data inicial de ${name} não pode ser posterior à data final`,
    );
  }
  return {
    start,
    endExclusive: end ? new Date(end.getFullYear(), end.getMonth(), end.getDate() + 1) : null,
  };
}

export function isWithinPeriod(period: DemoPeriod, value: string | null | undefined): boolean {
  if (!period.start && !period.endExclusive) return true;
  if (!value) return false;
  const moment = new Date(value);
  return (
    (!period.start || moment >= period.start) &&
    (!period.endExclusive || moment < period.endExclusive)
  );
}

export function parseSort(
  value: string | undefined,
  allowed: readonly string[],
  fallback: ParsedSort,
): ParsedSort {
  if (value === undefined || value === "") return fallback;
  const tokens = value.split(",").map((token) => token.trim());
  const last = tokens[tokens.length - 1].toLowerCase();
  const hasDirection = tokens.length > 1 && (last === "asc" || last === "desc");
  const fields = hasDirection ? tokens.slice(0, -1) : tokens;
  const field = fields.find((candidate) => !allowed.includes(candidate));
  if (field !== undefined || fields.length === 0) {
    throw DemoHttpError.badRequest(INVALID_SORT_MESSAGE);
  }
  return { field: fields[0], descending: hasDirection && last === "desc" };
}

function compareValues(a: SortValue, b: SortValue): number {
  if (typeof a === "number" && typeof b === "number") return a - b;
  return String(a).localeCompare(String(b), "pt-BR");
}

export function sortRows<T extends { id?: number }>(
  rows: readonly T[],
  sort: ParsedSort,
  accessors: Readonly<Record<string, (row: T) => SortValue>>,
): T[] {
  const read = accessors[sort.field];
  const direction = sort.descending ? -1 : 1;
  return [...rows].sort((a, b) => {
    const left = read(a);
    const right = read(b);
    const leftMissing = left === null || left === undefined;
    const rightMissing = right === null || right === undefined;
    if (leftMissing !== rightMissing) return leftMissing ? 1 : -1;
    const byValue = leftMissing ? 0 : compareValues(left, right) * direction;
    return byValue || ((a.id ?? 0) - (b.id ?? 0)) * direction;
  });
}
