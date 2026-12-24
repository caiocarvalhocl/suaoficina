import { DemoBackend } from "./demo-backend";

interface OrderRow {
  id: number;
  clientId: number;
  vehicleId: number;
  clientName: string;
  vehiclePlate: string;
  vehicleModel: string;
  status: string;
  totalAmount: number;
  createdAt: string;
  completedAt?: string;
  responsibleId: number | null;
  responsibleName: string | null;
  items?: { productId?: number }[];
}

interface OrderPage {
  content: OrderRow[];
  totalElements: number;
  totalPages: number;
  number: number;
  size: number;
}

const MALFORMED = "Não foi possível processar a requisição. Verifique os dados enviados.";
const INVALID_SORT = "Campo de ordenação inválido";

const localDay = (iso: string): string => {
  const date = new Date(iso);
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
};

describe("DemoBackend service order filters and sorting", () => {
  let backend: DemoBackend;
  const ADMIN = "Bearer demo-token-1";
  const MECHANIC = "Bearer demo-token-3";

  const request = (params: Record<string, string>, authorization = ADMIN, path = "/service-orders") =>
    backend.handle({ method: "GET", path, params: { size: "100000", ...params }, body: undefined, authorization });

  const list = (params: Record<string, string> = {}, authorization = ADMIN): OrderRow[] => {
    const response = request(params, authorization);
    expect(response.status).toBe(200);
    return (response.body as OrderPage).content;
  };

  const ids = (rows: OrderRow[]): number[] => rows.map((row) => row.id);

  let all: OrderRow[];

  beforeEach(() => {
    backend = new DemoBackend();
    all = list();
  });

  it("has data rich enough to exercise the filters", () => {
    expect(all.length).toBeGreaterThan(200);
    expect(new Set(all.map((o) => o.status)).size).toBeGreaterThanOrEqual(4);
    expect(all.some((o) => o.status === "COMPLETED" && o.completedAt)).toBeTrue();
    expect(new Set(all.map((o) => o.clientId)).size).toBeGreaterThan(20);
    expect(new Set(all.flatMap((o) => (o.items ?? []).map((i) => i.productId))).size).toBeGreaterThan(5);
    expect(all.some((o) => o.responsibleName === null)).toBeTrue();
  });

  describe("default order", () => {
    it("sorts by opening date descending with the id as tiebreaker", () => {
      for (let i = 1; i < all.length; i++) {
        const previous = Date.parse(all[i - 1].createdAt);
        const current = Date.parse(all[i].createdAt);
        expect(previous >= current).toBeTrue();
        if (previous === current) expect(all[i - 1].id > all[i].id).toBeTrue();
      }
    });

    it("pages the filtered list", () => {
      const page = request({ size: "5", page: "1", status: "COMPLETED" }).body as OrderPage;
      const completed = all.filter((o) => o.status === "COMPLETED");
      expect(page.totalElements).toBe(completed.length);
      expect(ids(page.content)).toEqual(ids(completed.slice(5, 10)));
    });
  });

  describe("opening period", () => {
    it("keeps both days inclusive", () => {
      const day = localDay(all[Math.floor(all.length / 2)].createdAt);
      const rows = list({ createdFrom: day, createdTo: day });
      expect(rows.length).toBeGreaterThan(0);
      expect(rows.every((o) => localDay(o.createdAt) === day)).toBeTrue();
      expect(ids(rows)).toEqual(ids(all.filter((o) => localDay(o.createdAt) === day)));
    });

    it("accepts only the start", () => {
      const day = localDay(all[Math.floor(all.length / 2)].createdAt);
      expect(ids(list({ createdFrom: day }))).toEqual(ids(all.filter((o) => localDay(o.createdAt) >= day)));
    });

    it("accepts only the end", () => {
      const day = localDay(all[Math.floor(all.length / 2)].createdAt);
      expect(ids(list({ createdTo: day }))).toEqual(ids(all.filter((o) => localDay(o.createdAt) <= day)));
    });

    it("includes an order opened today when the period ends today", () => {
      const created = backend.handle({
        method: "POST",
        path: "/service-orders",
        params: {},
        body: { clientId: 1, vehicleId: 1 },
        authorization: ADMIN,
      }).body as OrderRow;
      const today = localDay(new Date().toISOString());
      expect(ids(list({ createdFrom: today, createdTo: today }))).toContain(created.id);
      const tomorrow = localDay(new Date(Date.now() + 86_400_000).toISOString());
      expect(ids(list({ createdFrom: tomorrow }))).not.toContain(created.id);
    });
  });

  describe("completion period", () => {
    const completedDay = (): string =>
      localDay((all.find((o) => o.status === "COMPLETED" && o.completedAt) as OrderRow).completedAt as string);

    it("keeps only completed orders in the period, without needing the status", () => {
      const day = completedDay();
      const rows = list({ completedFrom: day, completedTo: day });
      expect(rows.length).toBeGreaterThan(0);
      expect(rows.every((o) => o.status === "COMPLETED" && localDay(o.completedAt as string) === day)).toBeTrue();
    });

    it("leaves out every order that is not completed", () => {
      const rows = list({ completedFrom: "2000-01-01" });
      expect(rows.length).toBe(all.filter((o) => o.status === "COMPLETED" && o.completedAt).length);
    });

    it("matches nothing when combined with another status", () => {
      expect(list({ completedFrom: "2000-01-01", status: "OPEN" })).toEqual([]);
    });

    it("combines with the opening period", () => {
      const first = all.find((o) => o.status === "COMPLETED" && o.completedAt) as OrderRow;
      const rows = list({
        completedFrom: localDay(first.completedAt as string),
        completedTo: localDay(first.completedAt as string),
        createdTo: localDay(first.createdAt),
      });
      expect(ids(rows)).toContain(first.id);
      expect(rows.every((o) => localDay(o.createdAt) <= localDay(first.createdAt))).toBeTrue();
    });
  });

  describe("client, vehicle and product", () => {
    it("filters by client", () => {
      const rows = list({ clientId: "1" });
      expect(rows.length).toBeGreaterThan(0);
      expect(ids(rows)).toEqual(ids(all.filter((o) => o.clientId === 1)));
    });

    it("filters by vehicle", () => {
      const vehicleId = all[0].vehicleId;
      expect(ids(list({ vehicleId: String(vehicleId) }))).toEqual(
        ids(all.filter((o) => o.vehicleId === vehicleId)),
      );
    });

    it("filters by product, once per order", () => {
      const rows = list({ productId: "1" });
      const expected = all.filter((o) => (o.items ?? []).some((i) => i.productId === 1));
      expect(rows.length).toBeGreaterThan(0);
      expect(ids(rows)).toEqual(ids(expected));
      expect(new Set(ids(rows)).size).toBe(rows.length);
    });

    it("matches no order for an unknown client, vehicle or product", () => {
      expect(list({ clientId: "99999" })).toEqual([]);
      expect(list({ vehicleId: "99999" })).toEqual([]);
      expect(list({ productId: "99999" })).toEqual([]);
    });

    it("combines every filter", () => {
      const sample = all.find((o) => o.status === "COMPLETED" && (o.items ?? []).some((i) => i.productId)) as OrderRow;
      const productId = (sample.items ?? []).find((i) => i.productId)?.productId as number;
      const rows = list({
        clientId: String(sample.clientId),
        vehicleId: String(sample.vehicleId),
        productId: String(productId),
        status: "COMPLETED",
        createdFrom: localDay(sample.createdAt),
        createdTo: localDay(sample.createdAt),
      });
      expect(ids(rows)).toContain(sample.id);
      expect(
        rows.every(
          (o) =>
            o.clientId === sample.clientId &&
            o.vehicleId === sample.vehicleId &&
            o.status === "COMPLETED" &&
            (o.items ?? []).some((i) => i.productId === productId),
        ),
      ).toBeTrue();
    });

    it("lets a mechanic use the same filters", () => {
      expect(ids(list({ clientId: "1" }, MECHANIC))).toEqual(ids(all.filter((o) => o.clientId === 1)));
    });

    it("returns personal pending totals independently of page size", () => {
      for (const status of ["QUOTE", "OPEN", "IN_PROGRESS", "WAITING_PARTS"]) {
        const expected = all.filter(o => o.responsibleId === 3 && o.status === status);
        const response = request({ status, responsibleId: "3", size: "1" }, MECHANIC);
        expect(response.status).toBe(200);
        const page = response.body as OrderPage;
        expect(page.totalElements).toBe(expected.length);
        expect(ids(page.content)).toEqual(ids(expected.slice(0, 1)));
      }
    });
  });

  describe("validation", () => {
    it("rejects a date that is not valid with the generic message", () => {
      for (const name of ["createdFrom", "createdTo", "completedFrom", "completedTo"]) {
        for (const value of ["2026-13-01", "2026-02-30", "01/12/2026", "abc"]) {
          const response = request({ [name]: value });
          expect(response.status).toBe(400);
          expect(response.body).toEqual({ message: MALFORMED });
        }
      }
    });

    it("rejects an opening period that ends before it starts", () => {
      const response = request({ createdFrom: "2026-12-20", createdTo: "2026-12-01" });
      expect(response.status).toBe(400);
      expect(response.body).toEqual({
        message: "A data inicial de abertura não pode ser posterior à data final",
      });
    });

    it("rejects a completion period that ends before it starts", () => {
      const response = request({ completedFrom: "2026-12-20", completedTo: "2026-12-01" });
      expect(response.status).toBe(400);
      expect(response.body).toEqual({
        message: "A data inicial de conclusão não pode ser posterior à data final",
      });
    });

    it("accepts a period of a single day", () => {
      expect(request({ createdFrom: "2026-12-01", createdTo: "2026-12-01" }).status).toBe(200);
    });

    it("rejects a malformed id with the generic message", () => {
      const response = request({ clientId: "abc" });
      expect(response.status).toBe(400);
      expect(response.body).toEqual({ message: MALFORMED });
    });

    it("rejects a sort field outside the whitelist", () => {
      for (const sort of ["password,asc", "client,asc", "paymentStatus", "id,asc,createdAt,sideways"]) {
        const response = request({ sort });
        expect(response.status).toBe(400);
        expect(response.body).toEqual({ message: INVALID_SORT });
      }
    });
  });

  describe("sorting", () => {
    const keys: Record<string, (o: OrderRow) => string | number | null | undefined> = {
      id: (o) => o.id,
      createdAt: (o) => Date.parse(o.createdAt),
      completedAt: (o) => (o.completedAt ? Date.parse(o.completedAt) : null),
      status: (o) => o.status,
      totalAmount: (o) => o.totalAmount,
      "client.name": (o) => o.clientName,
      "vehicle.licensePlate": (o) => o.vehiclePlate,
      "vehicle.model": (o) => o.vehicleModel,
      "responsible.name": (o) => o.responsibleName,
    };

    const compare = (a: string | number, b: string | number): number =>
      typeof a === "number" && typeof b === "number" ? a - b : String(a).localeCompare(String(b), "pt-BR");

    for (const field of Object.keys(keys)) {
      for (const direction of ["asc", "desc"]) {
        it(`sorts by ${field} ${direction}, empty values last, id as tiebreaker`, () => {
          const rows = list({ sort: `${field},${direction}` });
          const sign = direction === "asc" ? 1 : -1;
          expect(rows.length).toBe(all.length);
          for (let i = 1; i < rows.length; i++) {
            const left = keys[field](rows[i - 1]);
            const right = keys[field](rows[i]);
            const leftEmpty = left === null || left === undefined;
            const rightEmpty = right === null || right === undefined;
            if (leftEmpty && !rightEmpty) fail(`${field}: empty value before a filled one`);
            if (leftEmpty || rightEmpty) continue;
            const order = compare(left, right) * sign;
            expect(order <= 0).toBeTrue();
            if (order === 0) expect((rows[i - 1].id - rows[i].id) * sign < 0).toBeTrue();
          }
        });
      }
    }

    it("puts the orders without completion date and without responsible last", () => {
      const byCompletion = list({ sort: "completedAt,desc" });
      const firstEmpty = byCompletion.findIndex((o) => !o.completedAt);
      expect(firstEmpty).toBeGreaterThan(0);
      expect(byCompletion.slice(firstEmpty).every((o) => !o.completedAt)).toBeTrue();
      const byResponsible = list({ sort: "responsible.name,asc" });
      const firstWithout = byResponsible.findIndex((o) => o.responsibleName === null);
      expect(firstWithout).toBeGreaterThan(0);
      expect(byResponsible.slice(firstWithout).every((o) => o.responsibleName === null)).toBeTrue();
    });

    it("assumes ascending when the direction is omitted", () => {
      expect(ids(list({ sort: "totalAmount" }))).toEqual(ids(list({ sort: "totalAmount,asc" })));
    });

    it("applies the sort after the filters", () => {
      const rows = list({ status: "COMPLETED", sort: "totalAmount,desc" });
      expect(rows.every((o) => o.status === "COMPLETED")).toBeTrue();
      for (let i = 1; i < rows.length; i++) {
        expect(rows[i - 1].totalAmount >= rows[i].totalAmount).toBeTrue();
      }
    });

    it("sorts the orders of a vehicle and rejects invalid fields there", () => {
      const vehicleId = all[0].vehicleId;
      const rows = (
        request({ sort: "totalAmount,asc" }, ADMIN, `/service-orders/vehicle/${vehicleId}`).body as OrderPage
      ).content;
      expect(rows.length).toBeGreaterThan(0);
      for (let i = 1; i < rows.length; i++) {
        expect(rows[i - 1].totalAmount <= rows[i].totalAmount).toBeTrue();
      }
      const invalid = request({ sort: "nope" }, ADMIN, `/service-orders/vehicle/${vehicleId}`);
      expect(invalid.status).toBe(400);
      expect(invalid.body).toEqual({ message: INVALID_SORT });
    });
  });
});
