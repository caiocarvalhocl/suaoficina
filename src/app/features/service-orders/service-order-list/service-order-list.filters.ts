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
  SERVICE_ORDER_SORTABLE_FIELDS,
  ServiceOrderStatus,
} from "@core/services/service-order.service";
import { PaymentStatus } from "@core/services/payment.service";

export const SERVICE_ORDER_STATUSES: readonly ServiceOrderStatus[] = [
  "QUOTE",
  "OPEN",
  "IN_PROGRESS",
  "WAITING_PARTS",
  "COMPLETED",
  "CANCELLED",
  "REJECTED",
];

export const PAYMENT_STATUSES: readonly PaymentStatus[] = ["UNPAID", "PARTIAL", "PAID"];

export const ACTIVE_SERVICE_ORDER_STATUSES: readonly ServiceOrderStatus[] = ["OPEN", "IN_PROGRESS", "WAITING_PARTS"];

export const SERVICE_ORDER_FILTER_SCHEMA = {
  search: textField(),
  status: enumField(SERVICE_ORDER_STATUSES),
  paymentStatus: enumField(PAYMENT_STATUSES),
  responsibleId: idField(),
  cancellationRequested: booleanField(),
  clientId: idField(),
  vehicleId: idField(),
  productId: idField(),
  createdFrom: dateField(),
  createdTo: dateField(),
  completedFrom: dateField(),
  completedTo: dateField(),
  expectedFrom: dateField(),
  expectedTo: dateField(),
};

export type ServiceOrderListFilters = FilterValues<typeof SERVICE_ORDER_FILTER_SCHEMA>;

export const SERVICE_ORDER_DEFAULT_SORT: SortState = { field: "createdAt", direction: "desc" };

function dropInvertedPeriods(filters: ServiceOrderListFilters): ServiceOrderListFilters {
  const created = { from: filters.createdFrom, to: filters.createdTo };
  const completed = { from: filters.completedFrom, to: filters.completedTo };
  const expected = { from: filters.expectedFrom, to: filters.expectedTo };
  return {
    ...filters,
    ...(isRangeInverted(created) ? { createdFrom: null, createdTo: null } : {}),
    ...(isRangeInverted(completed) ? { completedFrom: null, completedTo: null } : {}),
    ...(isRangeInverted(expected) ? { expectedFrom: null, expectedTo: null } : {}),
  };
}

export const SERVICE_ORDER_LIST_CONFIG: UrlListStateConfig<typeof SERVICE_ORDER_FILTER_SCHEMA> = {
  schema: SERVICE_ORDER_FILTER_SCHEMA,
  views: ["board", "active"],
  sortable: SERVICE_ORDER_SORTABLE_FIELDS,
  defaultSort: SERVICE_ORDER_DEFAULT_SORT,
  normalize: dropInvertedPeriods,
};
