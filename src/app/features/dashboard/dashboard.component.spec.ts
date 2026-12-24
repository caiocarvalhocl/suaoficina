import { ComponentFixture, TestBed } from "@angular/core/testing";
import { signal } from "@angular/core";
import { provideRouter } from "@angular/router";
import { of, Subject, throwError } from "rxjs";
import { DashboardComponent } from "./dashboard.component";
import { AuthService, User, UserRole } from "@core/services/auth.service";
import { DashboardService, DashboardSummary, PendingOrderStatus } from "@core/services/dashboard.service";
import { PaymentReversalRequest, PaymentService } from "@core/services/payment.service";
import { currentMonthPeriod } from "@shared/utils/revenue-period.util";

describe("DashboardComponent", () => {
  let fixture: ComponentFixture<DashboardComponent>;
  let dashboardService: jasmine.SpyObj<DashboardService>;
  let paymentService: jasmine.SpyObj<PaymentService>;
  let summary: DashboardSummary;
  const statuses: PendingOrderStatus[] = ["QUOTE", "OPEN", "IN_PROGRESS", "WAITING_PARTS"];
  const request: PaymentReversalRequest = {
    id: 1, orderId: 4, paymentId: 2, amount: 50, method: "PIX", reason: "Engano",
    status: "PENDING", requestedBy: { id: 2, name: "Operador" },
    requestedAt: "2026-12-01T10:00:00", decidedBy: null, decidedAt: null, denialReason: null,
  };
  const root = (): HTMLElement => fixture.nativeElement;
  const content = (selector: string): string => root().querySelector(selector)?.textContent ?? "";
  const links = (selector: string): string[] =>
    Array.from(root().querySelectorAll(selector), link => link.getAttribute("href") ?? "");
  const failure = () => throwError(() => new Error("Falha"));

  async function setup(role: UserRole = "ADMIN") {
    const user: User = { id: 1, name: "Admin User", email: "a@a.com", role, canReversePayments: false, active: true };
    summary = {
      clients: role === "MECANICO" ? null : 15000,
      vehicles: role === "MECANICO" ? null : 2500,
      pendingCounts: { QUOTE: 1, OPEN: 2, IN_PROGRESS: 3, WAITING_PARTS: 4 },
      recentOrders: [8, 7, 6, 5, 4, 3].map(id => ({
        id, clientId: 1, vehicleId: 1, clientName: "Cliente", vehicleModel: "Honda",
        vehiclePlate: "ABC1234", createdAt: new Date(2026, 0, id, 12).toISOString(),
        status: "OPEN", totalAmount: 120, responsibleId: 1,
      })),
      lowStockCount: 2,
      lowStockProducts: [{ id: 1, name: "Pneu", stockQuantity: 1500, minimumStock: 2000, unit: "UN" }],
      revenue: role === "ADMIN" ? { ...currentMonthPeriod(), orderCount: 7, totalRevenue: 1500 } : null,
      reversals: role === "ADMIN" ? { content: [request], totalElements: 6, totalPages: 2, size: 5, number: 0 } : null,
      revisions: { content: [], totalElements: 0, totalPages: 0, size: 10, number: 0 },
    };
    dashboardService = jasmine.createSpyObj("DashboardService", ["summary"]);
    dashboardService.summary.and.callFake(() => of(summary));
    paymentService = jasmine.createSpyObj("PaymentService", ["listPending"]);
    paymentService.listPending.and.returnValue(of({ content: [{ ...request, id: 2 }], totalElements: 6, totalPages: 2, size: 5, number: 1 }));
    await TestBed.configureTestingModule({
      imports: [DashboardComponent],
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: { currentUser: signal(user) } },
        { provide: DashboardService, useValue: dashboardService },
        { provide: PaymentService, useValue: paymentService },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(DashboardComponent);
  }

  describe("ADMIN", () => {
    beforeEach(async () => setup());

    it("shows agenda counts and links when supplied", () => {
      summary.agenda = { deliveriesToday: 2, overdueCount: 3, unscheduledCount: 4 };
      fixture.detectChanges();
      expect(content(".agenda-card")).toContain("Entregas hoje");
      expect(content(".agenda-overdue")).toContain("3");
      expect(links(".agenda-card a")).toEqual(["/agenda", "/agenda", "/agenda"]);
    });

    it("omits the agenda card when the summary has no agenda", () => {
      fixture.detectChanges();
      expect(root().querySelector(".agenda-card")).toBeNull();
    });

    it("shows overdue payables and links to the filtered list when supplied", () => {
      summary.payables = { overdueCount: 3, overdueTotal: 250, dueNext7DaysTotal: 400 };
      fixture.detectChanges();
      expect(content('[aria-labelledby="payables-title"]')).toContain("3 contas");
      expect(links('[aria-labelledby="payables-title"] a')).toEqual(["/payables?overdue=true"]);
    });

    it("omits the payables card when the summary has no payables", () => {
      fixture.detectChanges();
      expect(root().querySelector("#payables-title")).toBeNull();
    });

    it("loads all blocks in one request and renders pt-BR metrics", () => {
      fixture.detectChanges();
      expect(dashboardService.summary).toHaveBeenCalledTimes(1);
      expect(paymentService.listPending).not.toHaveBeenCalled();
      expect(root().querySelectorAll(".dashboard-card").length).toBe(7);
      expect(content(".featured .metric-value")).toContain("10");
      expect(content(".registry")).toContain("15.000");
      expect(content(".registry")).toContain("2.500");
      expect(content(".products tbody")).toContain("1.500 / 2.000 UN");
      expect(content('[aria-labelledby="revenue-title"]')).toContain("1.500,00");
      expect(content('[aria-labelledby="revenue-title"]')).toContain("7 ordens concluídas");
      expect(links(".stages a")).toEqual(statuses.map(status => "/service-orders?status=" + status));
      expect(links(".orders tbody a")).toEqual([8, 7, 6, 5, 4, 3].map(id => "/service-orders/" + id));
      expect(links(".hero-actions a")).toEqual(["/service-orders/new", "/clients/new", "/vehicles/new"]);
    });

    it("appends the next reversal page using the payment service", () => {
      fixture.detectChanges();
      expect(content('[aria-labelledby="reversals-title"]')).toContain("Operador");
      fixture.componentInstance.loadReversals(1);
      fixture.detectChanges();
      expect(paymentService.listPending).toHaveBeenCalledOnceWith(1, 5);
      expect(links('[aria-labelledby="reversals-title"] a').length).toBe(2);
      expect(dashboardService.summary).toHaveBeenCalledTimes(1);
    });

    it("keeps the first reversal page if loading more fails", () => {
      fixture.detectChanges();
      paymentService.listPending.and.returnValue(failure());
      fixture.componentInstance.loadReversals(1);
      fixture.detectChanges();
      expect(fixture.componentInstance.reversals().error).toBeTrue();
      expect(fixture.componentInstance.reversalPage()).toBe(0);
      expect(links('[aria-labelledby="reversals-title"] a').length).toBe(1);
    });

    it("shows errors in all blocks and retries the summary", () => {
      dashboardService.summary.and.returnValue(failure());
      fixture.detectChanges();
      expect(root().querySelectorAll(".block-feedback").length).toBe(8);
      expect(fixture.componentInstance.reversals().error).toBeTrue();
      expect(fixture.componentInstance.revenue().error).toBeTrue();
      dashboardService.summary.and.returnValue(of(summary));
      root().querySelector<HTMLButtonElement>(".dashboard-card button")?.click();
      fixture.detectChanges();
      expect(dashboardService.summary).toHaveBeenCalledTimes(2);
      expect(content(".products")).toContain("Pneu");
      expect(root().querySelectorAll(".block-feedback").length).toBe(0);
    });

    it("shows loading and cancels the summary on destroy", () => {
      const pending = new Subject<DashboardSummary>();
      dashboardService.summary.and.returnValue(pending);
      fixture.detectChanges();
      expect(root().querySelectorAll(".block-feedback").length).toBe(8);
      expect(pending.observed).toBeTrue();
      fixture.destroy();
      expect(pending.observed).toBeFalse();
    });

    it("shows empty orders and stock", () => {
      summary.recentOrders = [];
      summary.lowStockProducts = [];
      fixture.detectChanges();
      expect(content(".orders")).toContain("Nenhuma ordem pendente.");
      expect(content(".products")).toContain("Tudo em ordem!");
    });
  });

  describe("OPERADOR", () => {
    beforeEach(async () => setup("OPERADOR"));

    it("shows permitted blocks and stock actions", () => {
      fixture.detectChanges();
      expect(dashboardService.summary).toHaveBeenCalledTimes(1);
      expect(paymentService.listPending).not.toHaveBeenCalled();
      expect(root().querySelectorAll(".dashboard-card").length).toBe(5);
      expect(root().querySelector("#revenue-title")).toBeNull();
      expect(root().querySelector("#reversals-title")).toBeNull();
      expect(links(".stock-action")).toEqual(["/products/1/stock"]);
    });
  });

  describe("MECANICO", () => {
    beforeEach(async () => setup("MECANICO"));

    it("shows personal orders and stock with role-specific links", () => {
      fixture.detectChanges();
      expect(dashboardService.summary).toHaveBeenCalledTimes(1);
      expect(paymentService.listPending).not.toHaveBeenCalled();
      expect(root().querySelectorAll(".dashboard-card").length).toBe(4);
      expect(content("#pending-title")).toBe("Minhas ordens");
      expect(root().querySelector("#registry-title")).toBeNull();
      expect(root().querySelector("#revenue-title")).toBeNull();
      expect(links(".hero-actions a")).toEqual(["/service-orders"]);
      expect(links(".stages a")).toEqual(statuses.map(status => "/service-orders?status=" + status + "&responsibleId=1"));
      expect(links(".stock-action")).toEqual([]);
    });

    it("shows the mechanic empty state without creation links", () => {
      summary.recentOrders = [];
      summary.lowStockProducts = [];
      fixture.detectChanges();
      expect(content(".orders")).toContain("Você não tem ordens em andamento.");
      expect(links(".orders .empty-state a")).toEqual([]);
    });
  });
});
