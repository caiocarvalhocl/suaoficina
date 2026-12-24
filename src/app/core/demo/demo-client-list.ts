import { matchesDocument } from "./demo-document";
import type { Client } from "../services/client.service";
import type { DemoDatabase } from "./demo-data";
import {
  type ParsedSort,
  type SortValue,
  containsIgnoringCase,
  isWithinPeriod,
  parseOptionalBoolean,
  parsePeriod,
  parseSort,
  sortRows,
} from "./demo-list-query";

export const CLIENT_SORT_FIELDS = [
  "id",
  "name",
  "documentNumber",
  "phone",
  "email",
  "city",
  "state",
  "active",
  "createdAt",
] as const;

const DEFAULT_SORT: ParsedSort = { field: "name", descending: false };

const CLIENT_SORT_ACCESSORS: Record<string, (client: Client) => SortValue> = {
  id: (c) => c.id,
  name: (c) => c.name,
  documentNumber: (c) => c.documentNumber,
  phone: (c) => c.phone,
  email: (c) => c.email,
  city: (c) => c.city,
  state: (c) => c.state,
  active: (c) => (c.active === undefined ? null : Number(c.active)),
  createdAt: (c) => (c.createdAt ? Date.parse(c.createdAt) : null),
};

export function listClients(
  db: Pick<DemoDatabase, "clients">,
  params: Record<string, string | undefined>,
): Client[] {
  const term = (params["search"] ?? "").trim();
  const active = parseOptionalBoolean(params["active"]);
  const created = parsePeriod(params["createdFrom"], params["createdTo"], "cadastro");
  const sort = parseSort(params["sort"], CLIENT_SORT_FIELDS, DEFAULT_SORT);

  const filtered = db.clients
    .filter((c) => active === null || !!c.active === active)
    .filter((c) => isWithinPeriod(created, c.createdAt))
    .filter(
      (c) =>
        !term ||
        [c.name, c.documentNumber, c.phone].some((field) => containsIgnoringCase(field, term)) ||
        matchesDocument(c.documentNumber, term),
    );

  return sortRows(filtered, sort, CLIENT_SORT_ACCESSORS);
}
