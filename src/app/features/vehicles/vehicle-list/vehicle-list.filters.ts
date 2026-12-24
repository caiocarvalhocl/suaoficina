import {
  booleanField,
  dateField,
  idField,
  textField,
  FilterField,
  FilterValues,
} from "@shared/filters/filter-fields";
import { UrlListStateConfig } from "@shared/filters/url-list-state";
import { isRangeInverted } from "@shared/utils/date-range.util";
import { SortState } from "@shared/utils/list-sort.util";
import { VEHICLE_SORTABLE_FIELDS } from "@core/services/vehicle.service";

export const VEHICLE_YEAR_MAX_LENGTH = 4;

const yearField = (): FilterField<string> => {
  const text = textField();
  return {
    parse: (raw) => {
      const year = text.parse(raw);
      return year !== null && year.length <= VEHICLE_YEAR_MAX_LENGTH ? year : null;
    },
    format: text.format,
  };
};

export const VEHICLE_FILTER_SCHEMA = {
  search: textField(),
  active: booleanField(),
  clientId: idField(),
  brand: textField(),
  model: textField(),
  year: yearField(),
  createdFrom: dateField(),
  createdTo: dateField(),
};

export type VehicleListFilters = FilterValues<typeof VEHICLE_FILTER_SCHEMA>;

export const VEHICLE_DEFAULT_SORT: SortState = { field: "licensePlate", direction: "asc" };

function dropInvertedPeriod(filters: VehicleListFilters): VehicleListFilters {
  const created = { from: filters.createdFrom, to: filters.createdTo };
  return isRangeInverted(created) ? { ...filters, createdFrom: null, createdTo: null } : filters;
}

export const VEHICLE_LIST_CONFIG: UrlListStateConfig<typeof VEHICLE_FILTER_SCHEMA> = {
  schema: VEHICLE_FILTER_SCHEMA,
  sortable: VEHICLE_SORTABLE_FIELDS,
  defaultSort: VEHICLE_DEFAULT_SORT,
  normalize: dropInvertedPeriod,
};
