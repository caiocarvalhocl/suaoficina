import {
  booleanField,
  dateField,
  enumField,
  idField,
  textField,
  FilterValues,
} from "@shared/filters/filter-fields";
import { UrlListStateConfig } from "@shared/filters/url-list-state";
import { isRangeInverted } from "@shared/utils/date-range.util";
import { SortState } from "@shared/utils/list-sort.util";
import {
  MovementType,
  PRODUCT_SORTABLE_FIELDS,
  StockSituation,
} from "@core/services/product.service";

export const STOCK_SITUATIONS: readonly StockSituation[] = ["LOW", "ZERO", "NORMAL"];

export const MOVEMENT_TYPES: readonly MovementType[] = ["IN", "OUT", "ADJUSTMENT"];

export const STOCK_SITUATION_LABELS: Record<StockSituation, string> = {
  LOW: "Estoque baixo (inclui zerado)",
  ZERO: "Zerado",
  NORMAL: "Normal",
};

export const MOVEMENT_TYPE_LABELS: Record<MovementType, string> = {
  IN: "Entrada",
  OUT: "Saída",
  ADJUSTMENT: "Ajuste",
};

export const STOCK_SITUATION_OPTIONS: { label: string; value: StockSituation | null }[] = [
  { label: "Todas as situações", value: null },
  ...STOCK_SITUATIONS.map((value) => ({ label: STOCK_SITUATION_LABELS[value], value })),
];

export const MOVEMENT_TYPE_OPTIONS: { label: string; value: MovementType | null }[] = [
  { label: "Todos os tipos", value: null },
  ...MOVEMENT_TYPES.map((value) => ({ label: MOVEMENT_TYPE_LABELS[value], value })),
];

export const PRODUCT_FILTER_SCHEMA = {
  search: textField(),
  active: booleanField(),
  categoryId: idField(),
  stockSituation: enumField(STOCK_SITUATIONS),
  movementType: enumField(MOVEMENT_TYPES),
  movementFrom: dateField(),
  movementTo: dateField(),
};

export type ProductListFilters = FilterValues<typeof PRODUCT_FILTER_SCHEMA>;

export const PRODUCT_DEFAULT_SORT: SortState = { field: "name", direction: "asc" };

function dropInvertedMovementPeriod(filters: ProductListFilters): ProductListFilters {
  const period = { from: filters.movementFrom, to: filters.movementTo };
  return isRangeInverted(period) ? { ...filters, movementFrom: null, movementTo: null } : filters;
}

export const PRODUCT_LIST_CONFIG: UrlListStateConfig<typeof PRODUCT_FILTER_SCHEMA> = {
  schema: PRODUCT_FILTER_SCHEMA,
  sortable: PRODUCT_SORTABLE_FIELDS,
  defaultSort: PRODUCT_DEFAULT_SORT,
  normalize: dropInvertedMovementPeriod,
};
