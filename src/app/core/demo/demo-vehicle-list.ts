import type { Vehicle } from "../services/vehicle.service";
import type { DemoDatabase } from "./demo-data";
import {
  type ParsedSort,
  type SortValue,
  containsIgnoringCase,
  isWithinPeriod,
  parseOptionalBoolean,
  parseOptionalId,
  parsePeriod,
  parseSort,
  sortRows,
} from "./demo-list-query";

export const VEHICLE_SORT_FIELDS = [
  "id",
  "licensePlate",
  "brand",
  "model",
  "year",
  "color",
  "currentMileage",
  "active",
  "createdAt",
  "client.name",
] as const;

const DEFAULT_SORT: ParsedSort = { field: "licensePlate", descending: false };

const trimmed = (value: string | undefined): string => (value ?? "").trim();

export function listVehicles(
  db: Pick<DemoDatabase, "vehicles" | "clients">,
  params: Record<string, string | undefined>,
): Vehicle[] {
  const term = trimmed(params["search"]);
  const plateTerm = term.replace("-", "");
  const active = parseOptionalBoolean(params["active"]);
  const clientId = parseOptionalId(params["clientId"]);
  const brand = trimmed(params["brand"]);
  const model = trimmed(params["model"]);
  const year = trimmed(params["year"]);
  const created = parsePeriod(params["createdFrom"], params["createdTo"], "cadastro");
  const sort = parseSort(params["sort"], VEHICLE_SORT_FIELDS, DEFAULT_SORT);

  const filtered = db.vehicles
    .filter((v) => active === null || !!v.active === active)
    .filter((v) => clientId === null || v.clientId === clientId)
    .filter((v) => !brand || containsIgnoringCase(v.brand, brand))
    .filter((v) => !model || containsIgnoringCase(v.model, model))
    .filter((v) => !year || v.year === year)
    .filter((v) => isWithinPeriod(created, v.createdAt))
    .filter(
      (v) =>
        !term ||
        containsIgnoringCase(v.licensePlate, plateTerm) ||
        containsIgnoringCase(v.brand, term) ||
        containsIgnoringCase(v.model, term),
    );

  const clientName = (vehicle: Vehicle): string | undefined =>
    db.clients.find((c) => c.id === vehicle.clientId)?.name;

  const accessors: Record<string, (vehicle: Vehicle) => SortValue> = {
    id: (v) => v.id,
    licensePlate: (v) => v.licensePlate,
    brand: (v) => v.brand,
    model: (v) => v.model,
    year: (v) => v.year,
    color: (v) => v.color,
    currentMileage: (v) => v.currentMileage,
    active: (v) => (v.active === undefined ? null : Number(v.active)),
    createdAt: (v) => (v.createdAt ? Date.parse(v.createdAt) : null),
    "client.name": clientName,
  };

  return sortRows(filtered, sort, accessors);
}
