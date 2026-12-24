import type { MechanicReport } from "../services/report.service";
import { DemoBackend, DemoRequest } from "./demo-backend";
import { buildRevenueReport, parseRevenuePeriod } from "./demo-revenue-report";
import type {
  ServiceOrder,
  ServiceOrderStatus,
} from "../services/service-order.service";
import { toIsoDate } from "../../shared/utils/revenue-period.util";

describe("demo revenue report", () => {
  const localIso = (
    year: number,
    month: number,
    day: number,
    hour = 12,
  ): string => new Date(year, month - 1, day, hour).toISOString();

  const order = (
    id: number,
    overrides: Partial<ServiceOrder> = {},
  ): ServiceOrder => ({
    id,
    clientId: 1,
    vehicleId: 1,
    status: "COMPLETED",
    completedAt: localIso(2026, 12, 10),
    servicesAmount: 100,
    partsAmount: 200,
    discountAmount: 20,
    totalAmount: 280,
    items: [],
    ...overrides,
  });

  const part = (id: number, quantity: number, productId = 1) => ({
    id,
    type: "PART" as const,
    productId,
    description: "Peça",
    quantity,
    unitPrice: 10,
    totalPrice: quantity * 10,
  });

  const noCosts = new Map<number, number>();

  describe("parseRevenuePeriod", () => {
    const fail = (
      start: string | undefined,
      end: string | undefined,
    ): string => {
      try {
        parseRevenuePeriod(start, end);
      } catch (error) {
        return (error as Error).message;
      }
      return "";
    };

    it("requires the start date", () => {
      expect(fail(undefined, "2026-12-01")).toBe("Data inicial é obrigatória");
      expect(fail("", "2026-12-01")).toBe("Data inicial é obrigatória");
    });

    it("requires the end date", () => {
      expect(fail("2026-12-01", undefined)).toBe("Data final é obrigatória");
    });

    it("rejects a start after the end", () => {
      expect(fail("2026-12-02", "2026-12-01")).toBe(
        "A data inicial não pode ser posterior à data final",
      );
    });

    it("rejects malformed dates", () => {
      const message =
        "Não foi possível processar a requisição. Verifique os dados enviados.";
      expect(fail("abc", "2026-12-01")).toBe(message);
      expect(fail("2026-02-30", "2026-12-01")).toBe(message);
      expect(fail("2026-12-01", "01/12/2026")).toBe(message);
    });

    it("accepts a single day", () => {
      expect(fail("2026-12-01", "2026-12-01")).toBe("");
    });
  });

  describe("buildRevenueReport", () => {
    it("sums only completed orders", () => {
      const report = buildRevenueReport(
        [
          order(1),
          order(2, {
            totalAmount: 100.5,
            servicesAmount: 50,
            partsAmount: 70.5,
            discountAmount: 20,
          }),
          order(3, { status: "CANCELLED" as ServiceOrderStatus }),
          order(4, {
            status: "IN_PROGRESS" as ServiceOrderStatus,
            completedAt: undefined,
          }),
        ],
        noCosts,
        "2026-12-01",
        "2026-12-31",
      );

      expect(report.orderCount).toBe(2);
      expect(report.totalRevenue).toBe(380.5);
      expect(report.servicesAmount).toBe(150);
      expect(report.partsAmount).toBe(270.5);
      expect(report.discountAmount).toBe(40);
      expect(report.startDate).toBe("2026-12-01");
      expect(report.endDate).toBe("2026-12-31");
    });

    it("rounds the average ticket half up to cents", () => {
      const report = buildRevenueReport(
        [
          order(1, { totalAmount: 100 }),
          order(2, { totalAmount: 100 }),
          order(3, { totalAmount: 100.01 }),
        ],
        noCosts,
        "2026-12-01",
        "2026-12-31",
      );

      expect(report.averageTicket).toBe(100);
      const half = buildRevenueReport(
        [order(1, { totalAmount: 0.01 }), order(2, { totalAmount: 0.02 })],
        noCosts,
        "2026-12-01",
        "2026-12-31",
      );
      expect(half.averageTicket).toBe(0.02);
    });

    it("includes both boundary days and uses the completion date", () => {
      const orders = [
        order(1, { completedAt: localIso(2026, 12, 1, 0) }),
        order(2, {
          completedAt: new Date(2026, 11, 31, 23, 59, 59).toISOString(),
        }),
        order(3, {
          completedAt: new Date(2026, 10, 30, 23, 59, 59).toISOString(),
        }),
        order(4, { completedAt: localIso(2027, 1, 1, 0) }),
        order(5, {
          createdAt: localIso(2026, 12, 15),
          completedAt: localIso(2027, 2, 1),
        }),
      ];

      const report = buildRevenueReport(
        orders,
        noCosts,
        "2026-12-01",
        "2026-12-31",
      );

      expect(report.orderCount).toBe(2);
    });

    it("returns zeroes for a period without orders", () => {
      const report = buildRevenueReport(
        [order(1)],
        noCosts,
        "2025-01-01",
        "2025-01-31",
      );

      expect(report).toEqual({
        startDate: "2025-01-01",
        endDate: "2025-01-31",
        orderCount: 0,
        totalRevenue: 0,
        averageTicket: 0,
        servicesAmount: 0,
        partsAmount: 0,
        discountAmount: 0,
        costAmount: 0,
        marginAmount: 0,
        itemsWithUnknownCost: 0,
        ordersWithUnknownCost: 0,
      });
    });

    it("multiplies the unit cost by the quantity and subtracts it from the total", () => {
      const orders = [order(1, { items: [part(10, 2), part(11, 1)] })];
      const costs = new Map([
        [10, 12.5],
        [11, 3],
      ]);

      const report = buildRevenueReport(
        orders,
        costs,
        "2026-12-01",
        "2026-12-31",
      );

      expect(report.costAmount).toBe(28);
      expect(report.marginAmount).toBe(252);
      expect(report.itemsWithUnknownCost).toBe(0);
      expect(report.ordersWithUnknownCost).toBe(0);
    });

    it("counts unknown costs instead of treating them as zero", () => {
      const orders = [
        order(1, { items: [part(10, 1), part(11, 1)] }),
        order(2, { items: [part(12, 1)] }),
        order(3, { items: [part(13, 3)] }),
      ];
      const costs = new Map([
        [10, 40],
        [13, 5],
      ]);

      const report = buildRevenueReport(
        orders,
        costs,
        "2026-12-01",
        "2026-12-31",
      );

      expect(report.costAmount).toBe(55);
      expect(report.marginAmount).toBe(840 - 55);
      expect(report.itemsWithUnknownCost).toBe(2);
      expect(report.ordersWithUnknownCost).toBe(2);
    });

    it("ignores services and parts without a product for cost purposes", () => {
      const orders = [
        order(1, {
          items: [
            {
              id: 20,
              type: "SERVICE",
              description: "Mão de obra",
              quantity: 1,
              unitPrice: 100,
            },
            {
              id: 21,
              type: "PART",
              description: "Peça avulsa",
              quantity: 1,
              unitPrice: 10,
            },
          ],
        }),
      ];

      const report = buildRevenueReport(
        orders,
        noCosts,
        "2026-12-01",
        "2026-12-31",
      );

      expect(report.itemsWithUnknownCost).toBe(0);
      expect(report.costAmount).toBe(0);
    });

    it("ignores the costs of orders outside the period or not completed", () => {
      const orders = [
        order(1, {
          status: "CANCELLED" as ServiceOrderStatus,
          items: [part(10, 1)],
        }),
        order(2, { completedAt: localIso(2026, 11, 1), items: [part(11, 1)] }),
      ];

      const report = buildRevenueReport(
        orders,
        new Map([[10, 5]]),
        "2026-12-01",
        "2026-12-31",
      );

      expect(report.costAmount).toBe(0);
      expect(report.itemsWithUnknownCost).toBe(0);
    });
  });

  describe("GET /reports/revenue", () => {
    let backend: DemoBackend;

    const call = (path: string, options: Partial<DemoRequest> = {}) =>
      backend.handle({
        method: "GET",
        path,
        params: {},
        body: undefined,
        authorization: "Bearer demo-token-1",
        ...options,
      });

    const send = (method: string, path: string, body?: unknown) =>
      backend.handle({
        method,
        path,
        params: {},
        body,
        authorization: "Bearer demo-token-1",
      });

    const today = toIsoDate(new Date());

    const revenueOf = (
      params: Record<string, string | undefined>,
      authorization?: string,
    ) =>
      call("/reports/revenue", {
        params,
        ...(authorization ? { authorization } : {}),
      });

    const completeOrder = (items: Record<string, unknown>[]): number => {
      const id = (
        send("POST", "/service-orders", { clientId: 1, vehicleId: 1, items })
          .body as {
          id: number;
        }
      ).id;
      send("POST", `/service-orders/${id}/approval`);
      send("PATCH", `/service-orders/${id}/status`, { status: "IN_PROGRESS" });
      send("PATCH", `/service-orders/${id}/status`, { status: "COMPLETED" });
      return id;
    };

    const ensureStock = (productId: number): void => {
      send("POST", `/products/${productId}/stock`, {
        type: "ADJUSTMENT",
        quantity: 500,
      });
    };

    beforeEach(() => {
      backend = new DemoBackend();
    });

    it("answers an admin with the report", () => {
      const response = revenueOf({ startDate: "2020-01-01", endDate: today });

      expect(response.status).toBe(200);
      const body = response.body as {
        orderCount: number;
        totalRevenue: number;
      };
      expect(body.orderCount).toBeGreaterThan(0);
      expect(body.totalRevenue).toBeGreaterThan(0);
    });

    it("answers 403 for an operator", () => {
      const response = revenueOf(
        { startDate: "2020-01-01", endDate: today },
        "Bearer demo-token-2",
      );

      expect(response.status).toBe(403);
      expect((response.body as { message: string }).message).toBe(
        "Você não tem permissão para acessar este recurso",
      );
    });

    it("answers 401 without authentication", () => {
      const response = backend.handle({
        method: "GET",
        path: "/reports/revenue",
        params: { startDate: today, endDate: today },
        body: undefined,
        authorization: null,
      });

      expect(response.status).toBe(401);
    });

    it("answers 400 with the Portuguese messages", () => {
      expect(revenueOf({ endDate: today })).toEqual({
        status: 400,
        body: { message: "Data inicial é obrigatória" },
      });
      expect(revenueOf({ startDate: today })).toEqual({
        status: 400,
        body: { message: "Data final é obrigatória" },
      });
      expect(
        revenueOf({ startDate: "2026-12-02", endDate: "2026-12-01" }),
      ).toEqual({
        status: 400,
        body: { message: "A data inicial não pode ser posterior à data final" },
      });
      expect(revenueOf({ startDate: "abc", endDate: today }).status).toBe(400);
    });

    it("checks the role before validating the dates", () => {
      expect(revenueOf({}, "Bearer demo-token-2").status).toBe(403);
    });

    it("answers zeroes before any order exists", () => {
      const response = revenueOf({
        startDate: "2000-01-01",
        endDate: "2000-12-31",
      });

      expect((response.body as { orderCount: number }).orderCount).toBe(0);
      expect((response.body as { marginAmount: number }).marginAmount).toBe(0);
    });

    it("accepts a future period and returns zeroes with the requested dates", () => {
      const period = { startDate: "2099-12-01", endDate: "2099-12-31" };
      const response = revenueOf(period);

      expect(response.status).toBe(200);
      expect(response.body).toEqual(jasmine.objectContaining({
        ...period,
        orderCount: 0,
        totalRevenue: 0,
        marginAmount: 0,
      }));
    });

    it("rejects other methods and paths", () => {
      expect(send("POST", "/reports/revenue").status).toBe(404);
      expect(call("/reports/other").status).toBe(404);
    });

    it("includes a freshly completed order, with the cost snapshot of its parts", () => {
      ensureStock(1);
      ensureStock(13);
      const before = revenueOf({ startDate: today, endDate: today })
        .body as Record<string, number>;

      completeOrder([
        { type: "SERVICE", description: "Troca", quantity: 1, unitPrice: 50 },
        {
          type: "PART",
          productId: 1,
          description: "Óleo",
          quantity: 2,
          unitPrice: 54.9,
        },
        {
          type: "PART",
          productId: 13,
          description: "Cabo",
          quantity: 1,
          unitPrice: 22,
        },
      ]);

      const after = revenueOf({ startDate: today, endDate: today })
        .body as Record<string, number>;
      expect(after["orderCount"] - before["orderCount"]).toBe(1);
      expect(after["totalRevenue"] - before["totalRevenue"]).toBeCloseTo(
        181.8,
        2,
      );
      expect(after["servicesAmount"] - before["servicesAmount"]).toBeCloseTo(
        50,
        2,
      );
      expect(after["partsAmount"] - before["partsAmount"]).toBeCloseTo(
        131.8,
        2,
      );
      expect(after["costAmount"] - before["costAmount"]).toBeCloseTo(64, 2);
      expect(after["marginAmount"] - before["marginAmount"]).toBeCloseTo(
        117.8,
        2,
      );
      expect(
        after["itemsWithUnknownCost"] - before["itemsWithUnknownCost"],
      ).toBe(1);
      expect(
        after["ordersWithUnknownCost"] - before["ordersWithUnknownCost"],
      ).toBe(1);
    });

    it("does not count an order that was cancelled", () => {
      const before = revenueOf({ startDate: today, endDate: today })
        .body as Record<string, number>;
      const id = (
        send("POST", "/service-orders", {
          clientId: 1,
          vehicleId: 1,
          items: [
            {
              type: "SERVICE",
              description: "Troca",
              quantity: 1,
              unitPrice: 50,
            },
          ],
        }).body as { id: number }
      ).id;
      send("PATCH", `/service-orders/${id}/status`, { status: "CANCELLED" });

      const after = revenueOf({ startDate: today, endDate: today })
        .body as Record<string, number>;
      expect(after["orderCount"]).toBe(before["orderCount"]);
    });

    it("has some seeded parts without a known cost so the warning can be seen", () => {
      const response = revenueOf({ startDate: "2020-01-01", endDate: today });

      expect(
        (response.body as { itemsWithUnknownCost: number })
          .itemsWithUnknownCost,
      ).toBeGreaterThan(0);
      expect(
        (response.body as { costAmount: number }).costAmount,
      ).toBeGreaterThan(0);
    });

    it("keeps the snapshot when the product cost changes later", () => {
      ensureStock(1);
      const id = completeOrder([
        {
          type: "PART",
          productId: 1,
          description: "Óleo",
          quantity: 1,
          unitPrice: 54.9,
        },
      ]);
      const product = send("GET", "/products/1").body as Record<
        string,
        unknown
      >;
      const before = revenueOf({ startDate: today, endDate: today })
        .body as Record<string, number>;

      send("PUT", "/products/1", { ...product, costPrice: 999 });

      const after = revenueOf({ startDate: today, endDate: today })
        .body as Record<string, number>;
      expect(id).toBeGreaterThan(0);
      expect(after["costAmount"]).toBe(before["costAmount"]);
    });
    it("routes productivity requests and validates the period", () => {
      const result = call("/reports/mechanics", { params: { from: "2020-01-01", to: today } });
      expect(result.status).toBe(200);
      expect(result.body).toEqual(jasmine.objectContaining({ mechanics: jasmine.any(Array), totals: jasmine.any(Object) }));
      expect(call("/reports/mechanics", { params: { from: today, to: "2020-01-01" } }).status).toBe(400);
    });
    it("applies the authenticated profile to productivity", () => {
      const params = { from: "2020-01-01", to: today };
      const operator = call("/reports/mechanics", { params, authorization: "Bearer demo-token-2" });
      expect(operator.status).toBe(200);
      expect((operator.body as MechanicReport).totals.totalRevenue).toBeNull();
      const mechanic = call("/reports/mechanics", { params, authorization: "Bearer demo-token-3" });
      expect(mechanic.status).toBe(200);
      expect((mechanic.body as MechanicReport).mechanics.every(row => row.mechanicId === 3 && row.totalRevenue === null)).toBeTrue();
      expect(call("/reports/mechanics", { params, authorization: null }).status).toBe(401);
    });
  });
});
