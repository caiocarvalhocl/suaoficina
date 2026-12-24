import type { DemoRequest, DemoResponse } from "./demo-backend";
import type { DemoUser } from "./demo-data";
import { DemoHttpError } from "./demo-http-error";
import { parseOptionalBoolean, parseSort, sortRows, type SortValue } from "./demo-list-query";
import { assertStaff } from "./demo-permissions";
import type { FieldErrors } from "./demo-validation";
import type { Page } from "../../shared/types/Page";

type Reference = { id?: number; name: string; active?: boolean; createdAt?: string; updatedAt?: string };

export function referenceList<T extends Reference>(
  rows: T[], req: DemoRequest, rest: string[], user: DemoUser,
  label: string, duplicate: string, validate: (body: T) => FieldErrors,
  normalize: (body: T, id?: number) => T, fields: string[],
  paginate: (rows: T[]) => Page<T>, mechanicRead = false,
): DemoResponse {
  const method = req.method.toUpperCase();
  if (!mechanicRead || method !== "GET") assertStaff(user);
  const mechanic = user.role === "MECANICO";
  const current = rows.find(item => item.id === Number(rest[0]));
  const key = (name: string) => (mechanicRead ? name.trim() : name.trim().replace(/\s+/g, "")).toLowerCase();
  const assertUnique = (name: string, id?: number) => {
    if (rows.some(item => item.active && item.id !== id && key(item.name) === key(name))) throw DemoHttpError.badRequest(duplicate);
  };
  if (method === "GET" && !rest.length) {
    const active = parseOptionalBoolean(req.params["active"]);
    const term = req.params["search"]?.trim().toLowerCase() ?? "";
    const sort = parseSort(req.params["sort"], fields, { field: "name", descending: false });
    const accessors = Object.fromEntries(fields.map(field => [field, (item: T) => (item as unknown as Record<string, SortValue>)[field]]));
    const filtered = rows.filter(item => (!mechanic || (active !== false && item.active)) &&
      (active === null || active === item.active) &&
      (!term || ["name", ...(mechanicRead ? ["description"] : ["document", "phone", "email"])].some(field => {
        const value = (item as unknown as Record<string, unknown>)[field];
        return typeof value === "string" && (value.toLowerCase().includes(term) ||
          (field === "document" && value.replace(/[./-]/g, "").toLowerCase().includes(term)));
      })));
    return { status: 200, body: paginate(sortRows(filtered, sort, accessors)) };
  }
  if (method === "GET" && rest[0] === "count" && !mechanicRead) {
    return { status: 200, body: { count: rows.filter(item => item.active).length } };
  }
  if (method === "POST" && !rest.length || method === "PUT" && current && !rest[1]) {
    const body = (req.body ?? {}) as T;
    const errors = validate(body);
    if (Object.keys(errors).length) return { status: 400, body: { error: "Erro de validação", message: "Campos inválidos", errors } };
    if (current?.active ?? true) assertUnique(body.name, current?.id);
    const normalized = normalize(body, current?.id);
    const now = new Date().toISOString();
    const saved = { ...normalized, id: current?.id ?? Math.max(0, ...rows.map(item => item.id ?? 0)) + 1, active: current?.active ?? true,
      createdAt: current?.createdAt ?? now, updatedAt: now };
    if (current) Object.assign(current, saved);
    else rows.push(saved);
    return { status: current ? 200 : 201, body: saved };
  }
  if (!current || (mechanic && !current.active)) throw DemoHttpError.notFound(`${label} não encontrado com id: ${rest[0]}`);
  if (method === "GET" && !rest[1]) return { status: 200, body: current };
  if (method === "PATCH" && rest[1] === "toggle-status") {
    if (!current.active) assertUnique(current.name, current.id);
    current.active = !current.active;
    current.updatedAt = new Date().toISOString();
    return { status: 200, body: current };
  }
  return { status: 404, body: { message: "Recurso não encontrado(a)" } };
}
