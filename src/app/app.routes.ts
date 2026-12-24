import { Routes } from "@angular/router";
import { authGuard, publicAuthGuard } from "./core/guards/auth.guard";
import { adminGuard } from "@core/guards/admin.guard";
import { permissionGuard } from "@core/guards/permission.guard";

export const routes: Routes = [
  {
    path: "orcamento/:token",
    loadComponent: () => import("./features/public-quote/public-quote.component").then(m => m.PublicQuoteComponent),
  },
  { path: "forgot-password", canActivate: [publicAuthGuard], loadComponent: () => import("./features/auth/password/forgot-password.component").then(m => m.ForgotPasswordComponent) },
  { path: "reset-password", canActivate: [publicAuthGuard], loadComponent: () => import("./features/auth/password/reset-password.component").then(m => m.ResetPasswordComponent) },
  { path: "change-password", canActivate: [authGuard], loadComponent: () => import("./features/auth/password/change-password.component").then(m => m.ChangePasswordComponent) },
  { path: "", redirectTo: "/dashboard", pathMatch: "full" },
  {
    path: "login",
    canActivate: [publicAuthGuard],
    loadComponent: () =>
      import("./features/auth/login/login.component").then(
        (m) => m.LoginComponent,
      ),
  },
  {
    path: "service-orders/:id/fiscal-documents/:documentId/preview",
    canActivate: [authGuard, permissionGuard("manageFiscalDocuments")],
    loadComponent: () => import("./features/fiscal/fiscal-preview.component").then(m => m.FiscalPreviewComponent),
  },
  {
    path: "sales/:id/fiscal-documents/:documentId/preview",
    data: { sale: true },
    canActivate: [authGuard, permissionGuard("manageFiscalDocuments")],
    loadComponent: () => import("./features/fiscal/fiscal-preview.component").then(m => m.FiscalPreviewComponent),
  },
  {
    path: "service-orders/:id/payments/:paymentId/receipt",
    canActivate: [authGuard, permissionGuard("viewPayments")],
    loadComponent: () =>
      import("./features/service-orders/payment-receipt/payment-receipt.component").then(
        (m) => m.PaymentReceiptComponent,
      ),
  },
  {
    path: "",
    loadComponent: () =>
      import("./layout/main-layout/main-layout.component").then(
        (m) => m.MainLayoutComponent,
      ),
    canActivate: [authGuard],
    canActivateChild: [authGuard],
    children: [
      {
        path: "sales",
        canActivate: [permissionGuard("manageSales")],
        loadComponent: () => import("./features/sales/sale-list.component").then(m => m.SaleListComponent),
      },
      {
        path: "sales/new",
        canActivate: [permissionGuard("manageSales")],
        loadComponent: () => import("./features/sales/sale-form.component").then(m => m.SaleFormComponent),
      },
      {
        path: "sales/:id",
        canActivate: [permissionGuard("manageSales")],
        loadComponent: () => import("./features/sales/sale-detail.component").then(m => m.SaleDetailComponent),
      },
      {
        path: "payables",
        canActivate: [permissionGuard("managePayables")],
        loadComponent: () => import("./features/payables/payable-list/payable-list.component").then(m => m.PayableListComponent),
      },
      {
        path: "payables/new",
        canActivate: [permissionGuard("managePayables")],
        loadComponent: () => import("./features/payables/payable-form/payable-form.component").then(m => m.PayableFormComponent),
      },
      {
        path: "payables/:id",
        canActivate: [permissionGuard("managePayables")],
        loadComponent: () => import("./features/payables/payable-form/payable-form.component").then(m => m.PayableFormComponent),
      },
      {
        path: "reports/receipts",
        canActivate: [permissionGuard("viewFinancialReports")],
        loadComponent: () => import("./features/reports/receipts-report/receipts-report.component").then(m => m.ReceiptsReportComponent),
      },
      {
        path: "reports/delinquency",
        canActivate: [permissionGuard("viewFinancialReports")],
        loadComponent: () => import("./features/reports/delinquency-report/delinquency-report.component").then(m => m.DelinquencyReportComponent),
      },
      {
        path: "reports/daily-cash",
        canActivate: [permissionGuard("viewDailyCash")],
        loadComponent: () => import("./features/reports/daily-cash-report/daily-cash-report.component").then(m => m.DailyCashReportComponent),
      },
      {
        path: "fiscal/documents",
        canActivate: [permissionGuard("manageFiscalDocuments")],
        loadComponent: () => import("./features/fiscal/fiscal-document-list.component").then(m => m.FiscalDocumentListComponent),
      },
      {
        path: "settings/fiscal",
        canActivate: [permissionGuard("viewFiscalReadiness")],
        loadComponent: () => import("./features/settings/fiscal-readiness/fiscal-readiness.component").then(m => m.FiscalReadinessComponent),
      },
      {
        path: "settings/workshop",
        canActivate: [adminGuard],
        loadComponent: () =>
          import("./features/settings/workshop-settings/workshop-settings.component").then(
            (m) => m.WorkshopSettingsComponent,
          ),
      },
      {
        path: "dashboard",
        loadComponent: () =>
          import("./features/dashboard/dashboard.component").then(
            (m) => m.DashboardComponent,
          ),
      },
      {
        path: "clients",
        canActivate: [permissionGuard("viewClients")],
        loadComponent: () =>
          import("./features/clients/client-list/client-list.component").then(
            (m) => m.ClientListComponent,
          ),
      },
      {
        path: "clients/new",
        canActivate: [permissionGuard("viewClients"), permissionGuard("editRegistry")],
        loadComponent: () =>
          import("./features/clients/client-form/client-form.component").then(
            (m) => m.ClientFormComponent,
          ),
      },
      {
        path: "clients/:id",
        canActivate: [permissionGuard("viewClients"), permissionGuard("editRegistry")],
        loadComponent: () =>
          import("./features/clients/client-form/client-form.component").then(
            (m) => m.ClientFormComponent,
          ),
      },
      {
        path: "vehicles",
        loadComponent: () =>
          import("./features/vehicles/vehicle-list/vehicle-list.component").then(
            (m) => m.VehicleListComponent,
          ),
      },
      {
        path: "vehicles/new",
        canActivate: [permissionGuard("editRegistry")],
        loadComponent: () =>
          import("./features/vehicles/vehicle-form/vehicle-form.component").then(
            (m) => m.VehicleFormComponent,
          ),
      },
      {
        path: "vehicles/:id",
        canActivate: [permissionGuard("editRegistry")],
        loadComponent: () =>
          import("./features/vehicles/vehicle-form/vehicle-form.component").then(
            (m) => m.VehicleFormComponent,
          ),
      },
      {
        path: "vehicles/:id/history",
        loadComponent: () =>
          import("./features/vehicles/vehicle-history/vehicle-history.component").then(
            (m) => m.VehicleHistoryComponent,
          ),
      },
      {
        path: "revisions",
        loadComponent: () =>
          import("./features/vehicles/vehicle-revision-list/vehicle-revision-list.component").then(
            (m) => m.VehicleRevisionListComponent,
          ),
      },
      {
        path: "audit",
        canActivate: [permissionGuard("viewAudit")],
        loadComponent: () => import("./features/audit/audit-list.component").then(m => m.AuditListComponent),
      },
      {
        path: "users",
        canActivate: [adminGuard],
        children: [
          {
            path: "",
            loadComponent: () =>
              import("./features/users/user-list/user-list.component").then(
                (m) => m.UserListComponent,
              ),
          },
          {
            path: "new",
            loadComponent: () =>
              import("./features/users/user-form/user-form.component").then(
                (m) => m.UserFormComponent,
              ),
          },
          {
            path: ":id",
            loadComponent: () =>
              import("./features/users/user-form/user-form.component").then(
                (m) => m.UserFormComponent,
              ),
          },
        ],
      },
      {
        path: "reports/mechanics",
        canActivate: [permissionGuard("viewMechanicReport")],
        loadComponent: () =>
          import("./features/reports/mechanic-report/mechanic-report.component").then(
            (m) => m.MechanicReportComponent,
          ),
      },
      {
        path: "reports/revenue",
        canActivate: [adminGuard],
        loadComponent: () =>
          import("./features/reports/revenue-report/revenue-report.component").then(
            (m) => m.RevenueReportComponent,
          ),
      },
      {
        path: "myprofile",
        loadComponent: () =>
          import("./features/profile/my-profile/my-profile.component").then(
            (m) => m.MyProfileComponent,
          ),
      },
      {
        path: "suppliers",
        canActivate: [permissionGuard("manageSuppliers")],
        loadComponent: () => import("./features/suppliers/supplier-list/supplier-list.component").then(m => m.SupplierListComponent),
      },
      {
        path: "suppliers/new",
        canActivate: [permissionGuard("manageSuppliers")],
        loadComponent: () => import("./features/suppliers/supplier-form/supplier-form.component").then(m => m.SupplierFormComponent),
      },
      {
        path: "suppliers/:id",
        canActivate: [permissionGuard("manageSuppliers")],
        loadComponent: () => import("./features/suppliers/supplier-form/supplier-form.component").then(m => m.SupplierFormComponent),
      },
      {
        path: "service-catalog",
        canActivate: [permissionGuard("manageServiceCatalog")],
        loadComponent: () => import("./features/service-catalog/service-catalog-list/service-catalog-list.component").then(m => m.ServiceCatalogListComponent),
      },
      {
        path: "service-catalog/new",
        canActivate: [permissionGuard("manageServiceCatalog")],
        loadComponent: () => import("./features/service-catalog/service-catalog-form/service-catalog-form.component").then(m => m.ServiceCatalogFormComponent),
      },
      {
        path: "service-catalog/:id",
        canActivate: [permissionGuard("manageServiceCatalog")],
        loadComponent: () => import("./features/service-catalog/service-catalog-form/service-catalog-form.component").then(m => m.ServiceCatalogFormComponent),
      },
      {
        path: "categories",
        loadComponent: () =>
          import("./features/categories/category-list/category-list.component").then(
            (m) => m.CategoryListComponent,
          ),
      },
      {
        path: "categories/new",
        canActivate: [permissionGuard("editCatalog")],
        loadComponent: () =>
          import("./features/categories/category-form/category-form.component").then(
            (m) => m.CategoryFormComponent,
          ),
      },
      {
        path: "categories/:id",
        canActivate: [permissionGuard("editCatalog")],
        loadComponent: () =>
          import("./features/categories/category-form/category-form.component").then(
            (m) => m.CategoryFormComponent,
          ),
      },
      {
        path: "products",
        loadComponent: () =>
          import("./features/products/product-list/product-list.component").then(
            (m) => m.ProductListComponent,
          ),
      },
      {
        path: "products/new",
        canActivate: [permissionGuard("editCatalog")],
        loadComponent: () =>
          import("./features/products/product-form/product-form.component").then(
            (m) => m.ProductFormComponent,
          ),
      },
      {
        path: "products/:id",
        canActivate: [permissionGuard("editCatalog")],
        loadComponent: () =>
          import("./features/products/product-form/product-form.component").then(
            (m) => m.ProductFormComponent,
          ),
      },
      {
        path: "products/:id/stock",
        loadComponent: () =>
          import("./features/products/stock-movement/stock-movement.component").then(
            (m) => m.StockMovementComponent,
          ),
      },
      {
        path: "agenda",
        loadComponent: () => import("./features/agenda/agenda.component").then(m => m.AgendaComponent),
      },
      {
        path: "service-orders",
        loadComponent: () =>
          import("./features/service-orders/service-order-list/service-order-list.component").then(
            (m) => m.ServiceOrderListComponent,
          ),
      },
      {
        path: "service-orders/new",
        canActivate: [permissionGuard("manageOrders")],
        loadComponent: () =>
          import("./features/service-orders/service-order-form/service-order-form.component").then(
            (m) => m.ServiceOrderFormComponent,
          ),
      },
      {
        path: "service-orders/:id",
        loadComponent: () =>
          import("./features/service-orders/service-order-form/service-order-form.component").then(
            (m) => m.ServiceOrderFormComponent,
          ),
      },
    ],
  },
  { path: "**", redirectTo: "/dashboard" },
];
