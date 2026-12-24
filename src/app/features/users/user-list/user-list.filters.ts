import {
  booleanField,
  dateField,
  enumField,
  textField,
  FilterValues,
} from "@shared/filters/filter-fields";
import { UrlListStateConfig } from "@shared/filters/url-list-state";
import { isRangeInverted } from "@shared/utils/date-range.util";
import { SortState } from "@shared/utils/list-sort.util";
import { UserRole } from "@core/services/auth.service";
import { USER_SORTABLE_FIELDS } from "@core/services/user.service";

export const USER_ROLES: readonly UserRole[] = ["ADMIN", "OPERADOR", "MECANICO"];

export const USER_FILTER_SCHEMA = {
  search: textField(),
  active: booleanField(),
  role: enumField(USER_ROLES),
  createdFrom: dateField(),
  createdTo: dateField(),
};

export type UserListFilters = FilterValues<typeof USER_FILTER_SCHEMA>;

export const USER_DEFAULT_SORT: SortState = { field: "name", direction: "asc" };

function dropInvertedPeriod(filters: UserListFilters): UserListFilters {
  const created = { from: filters.createdFrom, to: filters.createdTo };
  return isRangeInverted(created) ? { ...filters, createdFrom: null, createdTo: null } : filters;
}

export const USER_LIST_CONFIG: UrlListStateConfig<typeof USER_FILTER_SCHEMA> = {
  schema: USER_FILTER_SCHEMA,
  sortable: USER_SORTABLE_FIELDS,
  defaultSort: USER_DEFAULT_SORT,
  normalize: dropInvertedPeriod,
};
