import { booleanField, dateField, textField, FilterValues } from "@shared/filters/filter-fields";
import { UrlListStateConfig } from "@shared/filters/url-list-state";
import { isRangeInverted } from "@shared/utils/date-range.util";
import { SortState } from "@shared/utils/list-sort.util";
import { CLIENT_SORTABLE_FIELDS } from "@core/services/client.service";

export const CLIENT_FILTER_SCHEMA = {
  search: textField(),
  active: booleanField(),
  createdFrom: dateField(),
  createdTo: dateField(),
};

export type ClientListFilters = FilterValues<typeof CLIENT_FILTER_SCHEMA>;

export const CLIENT_DEFAULT_SORT: SortState = { field: "name", direction: "asc" };

function dropInvertedPeriod(filters: ClientListFilters): ClientListFilters {
  const created = { from: filters.createdFrom, to: filters.createdTo };
  return isRangeInverted(created) ? { ...filters, createdFrom: null, createdTo: null } : filters;
}

export const CLIENT_LIST_CONFIG: UrlListStateConfig<typeof CLIENT_FILTER_SCHEMA> = {
  schema: CLIENT_FILTER_SCHEMA,
  sortable: CLIENT_SORTABLE_FIELDS,
  defaultSort: CLIENT_DEFAULT_SORT,
  normalize: dropInvertedPeriod,
};
