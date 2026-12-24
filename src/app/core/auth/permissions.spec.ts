import { Permissions, permissionsFor } from "./permissions";

describe("permissionsFor", () => {
  const everything = (value: boolean, except: Partial<Permissions> = {}): Permissions => ({
    manageSales: value,
    managePayables: value,
    viewFinancialReports: value,
    viewDailyCash: value,
    manageUsers: value,
    manageTwoFactor: value,
    viewAudit: value,
    viewFiscalReadiness: value,
    manageFiscalDocuments: value,
    resetTwoFactor: value,
    viewRevenue: value,
    viewMechanicReport: value,
    editRegistry: value,
    editCatalog: value,
    manageSuppliers: value,
    manageServiceCatalog: value,
    moveStock: value,
    viewProductCost: value,
    manageOrders: value,
    resendNotification: value,
    decideQuote: value,
    cancelOrderDirectly: value,
    decideCancellation: value,
    registerPayments: value,
    reversePaymentsDirectly: value,
    requestPaymentReversal: false,
    decidePaymentReversal: value,
    viewClients: value,
    viewPayments: value,
    setPartPrice: value,
    changeAnyOrder: value,
    ...except,
  });

  it("gives the admin every permission", () => {
    expect(permissionsFor("ADMIN")).toEqual(everything(true));
  });

  it("gives the operator everything except user management and the revenue report", () => {
    expect(permissionsFor("OPERADOR")).toEqual(
      everything(true, { managePayables: false, viewFinancialReports: false, manageUsers: false, manageTwoFactor: false, viewAudit: false, viewFiscalReadiness: false, manageFiscalDocuments: false, resetTwoFactor: false, viewRevenue: false, reversePaymentsDirectly: false, requestPaymentReversal: true, decidePaymentReversal: false }),
    );
  });

  it("keeps the mechanic read only", () => {
    expect(permissionsFor("MECANICO")).toEqual(everything(false, { viewMechanicReport: true }));
  });

  it("gives nothing to nobody", () => {
    expect(permissionsFor(null)).toEqual(everything(false));
    expect(permissionsFor(undefined)).toEqual(everything(false));
  });
});
