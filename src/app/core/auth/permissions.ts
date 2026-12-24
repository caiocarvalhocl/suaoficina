import type { UserRole } from "../services/auth.service";

export interface Permissions {
  manageSales: boolean;
  managePayables: boolean;
  viewFinancialReports: boolean;
  viewDailyCash: boolean;
  manageUsers: boolean;
  manageTwoFactor: boolean;
  viewAudit: boolean;
  viewFiscalReadiness: boolean;
  manageFiscalDocuments: boolean;
  resetTwoFactor: boolean;
  viewRevenue: boolean;
  viewMechanicReport: boolean;
  editRegistry: boolean;
  editCatalog: boolean;
  manageSuppliers: boolean;
  manageServiceCatalog: boolean;
  moveStock: boolean;
  viewProductCost: boolean;
  manageOrders: boolean;
  resendNotification: boolean;
  decideQuote: boolean;
  cancelOrderDirectly: boolean;
  decideCancellation: boolean;
  registerPayments: boolean;
  reversePaymentsDirectly: boolean;
  requestPaymentReversal: boolean;
  decidePaymentReversal: boolean;
  viewClients: boolean;
  viewPayments: boolean;
  setPartPrice: boolean;
  changeAnyOrder: boolean;
}

export type PermissionKey = keyof Permissions;

const STAFF: Permissions = {
  manageSales: true,
  managePayables: false,
  viewFinancialReports: false,
  viewDailyCash: true,
  manageUsers: false,
  manageTwoFactor: false,
  viewAudit: false,
  viewFiscalReadiness: false,
  manageFiscalDocuments: false,
  resetTwoFactor: false,
  viewRevenue: false,
  viewMechanicReport: true,
  editRegistry: true,
  editCatalog: true,
  manageSuppliers: true,
  manageServiceCatalog: true,
  moveStock: true,
  viewProductCost: true,
  manageOrders: true,
  resendNotification: true,
  decideQuote: true,
  cancelOrderDirectly: true,
  decideCancellation: true,
  registerPayments: true,
  reversePaymentsDirectly: false,
  requestPaymentReversal: true,
  decidePaymentReversal: false,
  viewClients: true,
  viewPayments: true,
  setPartPrice: true,
  changeAnyOrder: true,
};

const ADMIN: Permissions = {
  ...STAFF,
  managePayables: true,
  viewFinancialReports: true,
  manageUsers: true,
  manageTwoFactor: true,
  viewAudit: true,
  viewFiscalReadiness: true,
  manageFiscalDocuments: true,
  resetTwoFactor: true,
  viewRevenue: true,
  reversePaymentsDirectly: true,
  requestPaymentReversal: false,
  decidePaymentReversal: true,
};

const MECHANIC: Permissions = {
  viewDailyCash: false,
  manageSales: false,
  managePayables: false,
  viewFinancialReports: false,
  manageUsers: false,
  manageTwoFactor: false,
  viewAudit: false,
  viewFiscalReadiness: false,
  manageFiscalDocuments: false,
  resetTwoFactor: false,
  viewRevenue: false,
  viewMechanicReport: true,
  editRegistry: false,
  editCatalog: false,
  manageSuppliers: false,
  manageServiceCatalog: false,
  moveStock: false,
  viewProductCost: false,
  manageOrders: false,
  resendNotification: false,
  decideQuote: false,
  cancelOrderDirectly: false,
  decideCancellation: false,
  registerPayments: false,
  reversePaymentsDirectly: false,
  requestPaymentReversal: false,
  decidePaymentReversal: false,
  viewClients: false,
  viewPayments: false,
  setPartPrice: false,
  changeAnyOrder: false,
};

const NONE: Permissions = { ...MECHANIC, viewMechanicReport: false };

const BY_ROLE: Record<UserRole, Permissions> = {
  ADMIN,
  OPERADOR: STAFF,
  MECANICO: MECHANIC,
};

export function permissionsFor(role: UserRole | null | undefined, canReversePayments = false): Permissions {
  if (role === "OPERADOR" && canReversePayments) {
    return { ...STAFF, reversePaymentsDirectly: true, requestPaymentReversal: false };
  }
  return role ? BY_ROLE[role] : NONE;
}
