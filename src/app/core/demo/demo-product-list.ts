import type { MovementType, Product, StockMovement, StockSituation } from "../services/product.service";
import type { DemoDatabase } from "./demo-data";
import { DemoHttpError } from "./demo-http-error";
import {
  MALFORMED_PARAMETER_MESSAGE,
  type DemoPeriod,
  type ParsedSort,
  type SortValue,
  isWithinPeriod,
  parseOptionalId,
  parsePeriod,
  parseSort,
  sortRows,
} from "./demo-list-query";

export const PRODUCT_SORT_FIELDS = [
  "id",
  "name",
  "barcode",
  "salePrice",
  "stockQuantity",
  "minimumStock",
  "unit",
  "active",
  "createdAt",
  "category.name",
] as const;

export const STOCK_MOVEMENT_SORT_FIELDS = [
  "id",
  "createdAt",
  "type",
  "quantity",
  "previousQuantity",
  "newQuantity",
] as const;

const DEFAULT_PRODUCT_SORT: ParsedSort = { field: "name", descending: false };
const DEFAULT_MOVEMENT_SORT: ParsedSort = { field: "createdAt", descending: true };

const STOCK_SITUATIONS: readonly StockSituation[] = ["LOW", "ZERO", "NORMAL"];
const MOVEMENT_TYPES: readonly MovementType[] = ["IN", "OUT", "ADJUSTMENT"];

type ProductListSource = Pick<DemoDatabase, "products" | "categories" | "movements">;

function parseOptionalBoolean(value: string | undefined): boolean | null {
  if (value === undefined || value === "") return null;
  if (value === "true") return true;
  if (value === "false") return false;
  throw DemoHttpError.badRequest(MALFORMED_PARAMETER_MESSAGE);
}

function parseOptionalChoice<T extends string>(
  value: string | undefined,
  allowed: readonly T[],
): T | null {
  if (value === undefined || value === "") return null;
  const choice = allowed.find((candidate) => candidate === value);
  if (!choice) throw DemoHttpError.badRequest(MALFORMED_PARAMETER_MESSAGE);
  return choice;
}

function isLow(product: Product): boolean {
  return product.stockQuantity <= (product.minimumStock ?? 0);
}

function isInSituation(product: Product, situation: StockSituation): boolean {
  if (situation === "LOW") return product.active !== false && isLow(product);
  if (situation === "ZERO") return product.stockQuantity === 0;
  return product.stockQuantity > (product.minimumStock ?? 0);
}

function hasMovement(
  movements: readonly StockMovement[],
  productId: number | undefined,
  type: MovementType | null,
  period: DemoPeriod,
): boolean {
  return movements.some(
    (movement) =>
      movement.productId === productId &&
      (type === null || movement.type === type) &&
      isWithinPeriod(period, movement.createdAt),
  );
}

export function listProducts(
  db: ProductListSource,
  params: Record<string, string | undefined>,
): Product[] {
  const term = (params["search"] ?? "").trim().toLowerCase();
  const active = parseOptionalBoolean(params["active"]);
  const categoryId = parseOptionalId(params["categoryId"]);
  const situation = parseOptionalChoice(params["stockSituation"], STOCK_SITUATIONS);
  const movementType = parseOptionalChoice(params["movementType"], MOVEMENT_TYPES);
  const movementPeriod = parsePeriod(params["movementFrom"], params["movementTo"], "movimentação");
  const filterByMovement =
    movementType !== null || movementPeriod.start !== null || movementPeriod.endExclusive !== null;
  parseSort(params["sort"], PRODUCT_SORT_FIELDS, DEFAULT_PRODUCT_SORT);

  const filtered = db.products
    .filter((p) => active === null || (p.active !== false) === active)
    .filter((p) => categoryId === null || p.categoryId === categoryId)
    .filter((p) => situation === null || isInSituation(p, situation))
    .filter(
      (p) => !filterByMovement || hasMovement(db.movements, p.id, movementType, movementPeriod),
    )
    .filter(
      (p) =>
        !term ||
        (p.name ?? "").toLowerCase().includes(term) ||
        (p.barcode ?? "").toLowerCase().includes(term),
    );

  return sortProducts(db, filtered, params["sort"]);
}

function sortProducts(
  db: Pick<DemoDatabase, "categories">,
  products: readonly Product[],
  sortParam: string | undefined,
): Product[] {
  const sort = parseSort(sortParam, PRODUCT_SORT_FIELDS, DEFAULT_PRODUCT_SORT);
  const accessors: Record<string, (product: Product) => SortValue> = {
    id: (p) => p.id,
    name: (p) => p.name,
    barcode: (p) => p.barcode,
    salePrice: (p) => p.salePrice,
    stockQuantity: (p) => p.stockQuantity,
    minimumStock: (p) => p.minimumStock,
    unit: (p) => p.unit,
    active: (p) => (p.active === false ? 0 : 1),
    createdAt: (p) => (p.createdAt ? Date.parse(p.createdAt) : null),
    "category.name": (p) => db.categories.find((category) => category.id === p.categoryId)?.name,
  };
  return sortRows(products, sort, accessors);
}

export function listStockMovements(
  movements: readonly StockMovement[],
  sortParam: string | undefined,
): StockMovement[] {
  const sort = parseSort(sortParam, STOCK_MOVEMENT_SORT_FIELDS, DEFAULT_MOVEMENT_SORT);
  const accessors: Record<string, (movement: StockMovement) => SortValue> = {
    id: (m) => m.id,
    createdAt: (m) => (m.createdAt ? Date.parse(m.createdAt) : null),
    type: (m) => m.type,
    quantity: (m) => m.quantity,
    previousQuantity: (m) => m.previousQuantity,
    newQuantity: (m) => m.newQuantity,
  };
  return sortRows(movements, sort, accessors);
}
