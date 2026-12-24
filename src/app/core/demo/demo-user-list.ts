import { DemoHttpError } from "./demo-http-error";
import type { DemoUser } from "./demo-data";
import {
  type ParsedSort,
  type SortValue,
  MALFORMED_PARAMETER_MESSAGE,
  isWithinPeriod,
  parsePeriod,
  parseSort,
  sortRows,
} from "./demo-list-query";

export const USER_SORT_FIELDS = ["id", "name", "email", "role", "active", "createdAt"] as const;

const USER_ROLES: readonly string[] = ["ADMIN", "OPERADOR", "MECANICO"];

const DEFAULT_SORT: ParsedSort = { field: "name", descending: false };

function parseOptionalRole(value: string | undefined): string | null {
  if (value === undefined || value === "") return null;
  if (!USER_ROLES.includes(value)) throw DemoHttpError.badRequest(MALFORMED_PARAMETER_MESSAGE);
  return value;
}

function parseOptionalBoolean(value: string | undefined): boolean | null {
  if (value === undefined || value === "") return null;
  if (value !== "true" && value !== "false") {
    throw DemoHttpError.badRequest(MALFORMED_PARAMETER_MESSAGE);
  }
  return value === "true";
}

export function listUsers(
  users: readonly DemoUser[],
  params: Record<string, string | undefined>,
): DemoUser[] {
  const term = (params["search"] ?? "").trim().toLowerCase();
  const active = parseOptionalBoolean(params["active"]);
  const role = parseOptionalRole(params["role"]);
  const created = parsePeriod(params["createdFrom"], params["createdTo"], "cadastro");
  const sort = parseSort(params["sort"], USER_SORT_FIELDS, DEFAULT_SORT);

  const filtered = users
    .filter((user) => active === null || !!user.active === active)
    .filter((user) => role === null || user.role === role)
    .filter((user) => isWithinPeriod(created, user.createdAt))
    .filter(
      (user) =>
        !term || [user.name, user.email].some((field) => field.toLowerCase().includes(term)),
    );

  const accessors: Record<string, (user: DemoUser) => SortValue> = {
    id: (user) => user.id,
    name: (user) => user.name,
    email: (user) => user.email,
    role: (user) => user.role,
    active: (user) => (user.active ? 1 : 0),
    createdAt: (user) => (user.createdAt ? Date.parse(user.createdAt) : null),
  };
  return sortRows(filtered, sort, accessors);
}
