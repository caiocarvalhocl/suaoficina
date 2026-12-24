import { DemoBackend } from "./demo-backend";

interface ProductRow {
  id: number;
  name: string;
  barcode?: string;
  categoryId?: number;
  categoryName?: string;
  costPrice?: number;
  salePrice: number;
  stockQuantity: number;
  minimumStock: number;
  unit: string;
  active: boolean;
  lowStock: boolean;
  createdAt?: string;
}

interface MovementRow {
  id: number;
  productId: number;
  type: string;
  quantity: number;
  previousQuantity: number;
  newQuantity: number;
  createdAt: string;
}

interface PageOf<T> {
  content: T[];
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

describe("DemoBackend product filters and sorting", () => {
  let backend: DemoBackend;
  const ADMIN = "Bearer demo-token-1";
  const MECHANIC = "Bearer demo-token-3";

  const request = (params: Record<string, string>, authorization = ADMIN, path = "/products") =>
    backend.handle({ method: "GET", path, params: { size: "100000", ...params }, body: undefined, authorization });

  const list = (params: Record<string, string> = {}, authorization = ADMIN): ProductRow[] => {
    const response = request(params, authorization);
    expect(response.status).toBe(200);
    return (response.body as PageOf<ProductRow>).content;
  };

  const history = (productId: number, params: Record<string, string> = {}): MovementRow[] => {
    const response = request(params, ADMIN, `/products/${productId}/stock/history`);
    expect(response.status).toBe(200);
    return (response.body as PageOf<MovementRow>).content;
  };

  const ids = (rows: { id: number }[]): number[] => rows.map((row) => row.id);

  let all: ProductRow[];

  beforeEach(() => {
    backend = new DemoBackend();
    all = list();
  });

  it("has data rich enough to exercise the filters", () => {
    expect(all.length).toBeGreaterThanOrEqual(15);
    expect(all.some((p) => !p.active)).toBeTrue();
    expect(all.some((p) => p.active)).toBeTrue();
    expect(all.some((p) => p.stockQuantity === 0)).toBeTrue();
    expect(all.some((p) => p.stockQuantity > p.minimumStock)).toBeTrue();
    expect(all.some((p) => p.active && p.stockQuantity <= p.minimumStock)).toBeTrue();
    expect(all.some((p) => !p.active && p.stockQuantity > 0 && p.stockQuantity <= p.minimumStock)).toBeTrue();
    expect(all.some((p) => p.categoryId === undefined)).toBeTrue();
    expect(new Set(all.map((p) => p.categoryId)).size).toBeGreaterThanOrEqual(4);
  });

  describe("default order and paging", () => {
    it("sorts by name ascending with the id as tiebreaker", () => {
      for (let i = 1; i < all.length; i++) {
        const order = all[i - 1].name.localeCompare(all[i].name, "pt-BR");
        expect(order <= 0).toBeTrue();
        if (order === 0) expect(all[i - 1].id < all[i].id).toBeTrue();
      }
    });

    it("pages the filtered list", () => {
      const page = request({ size: "3", page: "1", active: "true" }).body as PageOf<ProductRow>;
      const active = all.filter((p) => p.active);
      expect(page.totalElements).toBe(active.length);
      expect(ids(page.content)).toEqual(ids(active.slice(3, 6)));
    });
  });

  describe("search and active", () => {
    it("searches the name ignoring the case", () => {
      const rows = list({ search: "ÓLEO" });
      expect(rows.length).toBeGreaterThan(0);
      expect(rows.every((p) => p.name.toLowerCase().includes("óleo"))).toBeTrue();
    });

    it("searches the barcode", () => {
      const target = all[3];
      expect(ids(list({ search: target.barcode as string }))).toEqual([target.id]);
    });

    it("trims the term", () => {
      expect(ids(list({ search: "  óleo  " }))).toEqual(ids(list({ search: "óleo" })));
    });

    it("keeps active and inactive products when no status is sent", () => {
      expect(all.some((p) => p.active)).toBeTrue();
      expect(all.some((p) => !p.active)).toBeTrue();
    });

    it("lists only the active or only the inactive products", () => {
      expect(ids(list({ active: "true" }))).toEqual(ids(all.filter((p) => p.active)));
      expect(ids(list({ active: "false" }))).toEqual(ids(all.filter((p) => !p.active)));
    });
  });

  describe("category", () => {
    it("filters by category", () => {
      const rows = list({ categoryId: "4" });
      expect(rows.length).toBeGreaterThan(0);
      expect(ids(rows)).toEqual(ids(all.filter((p) => p.categoryId === 4)));
    });

    it("matches nothing for an unknown category", () => {
      expect(list({ categoryId: "99999" })).toEqual([]);
    });
  });

  describe("stock situation", () => {
    it("LOW keeps the active products at or below the minimum, exactly the low stock list", () => {
      const rows = list({ stockSituation: "LOW" });
      expect(rows.length).toBeGreaterThan(0);
      expect(rows.every((p) => p.active && p.stockQuantity <= p.minimumStock)).toBeTrue();
      const lowStock = backend.handle({
        method: "GET",
        path: "/products/low-stock",
        params: {},
        body: undefined,
        authorization: ADMIN,
      }).body as ProductRow[];
      expect(ids(rows).sort((a, b) => a - b)).toEqual(ids(lowStock).sort((a, b) => a - b));
    });

    it("LOW includes the active products with no stock", () => {
      const rows = list({ stockSituation: "LOW", active: "true" });
      expect(rows.some((p) => p.stockQuantity === 0)).toBeTrue();
    });

    it("ZERO keeps the products without stock, active or not", () => {
      const rows = list({ stockSituation: "ZERO" });
      expect(rows.length).toBeGreaterThan(0);
      expect(ids(rows)).toEqual(ids(all.filter((p) => p.stockQuantity === 0)));
    });

    it("ZERO keeps an inactive product with no stock", () => {
      const inactive = all.find((p) => !p.active) as ProductRow;
      backend.handle({
        method: "POST",
        path: `/products/${inactive.id}/stock`,
        params: {},
        body: { type: "ADJUSTMENT", quantity: 0 },
        authorization: ADMIN,
      });
      expect(ids(list({ stockSituation: "ZERO", active: "false" }))).toContain(inactive.id);
    });

    it("NORMAL keeps the products above the minimum, active or not", () => {
      const rows = list({ stockSituation: "NORMAL" });
      expect(rows.length).toBeGreaterThan(0);
      expect(ids(rows)).toEqual(ids(all.filter((p) => p.stockQuantity > p.minimumStock)));
    });

    it("leaves an inactive product below the minimum out of the three situations", () => {
      const orphan = all.find((p) => !p.active && p.stockQuantity > 0 && p.stockQuantity <= p.minimumStock) as ProductRow;
      for (const situation of ["LOW", "ZERO", "NORMAL"]) {
        expect(ids(list({ stockSituation: situation }))).not.toContain(orphan.id);
      }
    });
  });

  describe("stock movement", () => {
    const movementsOf = (): MovementRow[] => all.flatMap((p) => history(p.id));

    it("filters by movement type, once per product", () => {
      const expected = new Set(movementsOf().filter((m) => m.type === "ADJUSTMENT").map((m) => m.productId));
      const rows = list({ movementType: "ADJUSTMENT" });
      expect(expected.size).toBeGreaterThan(0);
      expect(ids(rows).sort((a, b) => a - b)).toEqual([...expected].sort((a, b) => a - b));
      expect(new Set(ids(rows)).size).toBe(rows.length);
    });

    it("keeps both days of the period inclusive", () => {
      const sample = movementsOf()[Math.floor(movementsOf().length / 2)];
      const day = localDay(sample.createdAt);
      const rows = list({ movementFrom: day, movementTo: day });
      const expected = new Set(movementsOf().filter((m) => localDay(m.createdAt) === day).map((m) => m.productId));
      expect(ids(rows).sort((a, b) => a - b)).toEqual([...expected].sort((a, b) => a - b));
      expect(ids(rows)).toContain(sample.productId);
    });

    it("accepts only the start or only the end of the period", () => {
      const day = localDay(movementsOf()[Math.floor(movementsOf().length / 2)].createdAt);
      const from = new Set(movementsOf().filter((m) => localDay(m.createdAt) >= day).map((m) => m.productId));
      const to = new Set(movementsOf().filter((m) => localDay(m.createdAt) <= day).map((m) => m.productId));
      expect(new Set(ids(list({ movementFrom: day })))).toEqual(from);
      expect(new Set(ids(list({ movementTo: day })))).toEqual(to);
    });

    it("applies the type and the period to the same movement", () => {
      const outs = movementsOf().filter((m) => m.type === "OUT");
      const target = outs[outs.length - 1];
      const day = localDay(target.createdAt);
      const sameMovement = new Set(
        movementsOf()
          .filter((m) => m.type === "OUT" && localDay(m.createdAt) === day)
          .map((m) => m.productId),
      );
      const separately = new Set(
        movementsOf()
          .filter((m) => m.type === "OUT")
          .map((m) => m.productId),
      );
      const rows = list({ movementType: "OUT", movementFrom: day, movementTo: day });
      expect(new Set(ids(rows))).toEqual(sameMovement);
      expect(sameMovement.size).toBeLessThan(separately.size);
    });

    it("does not match a product whose other movement type falls in the period", () => {
      const extra = all.find((p) => p.name === "Capa de banco universal") as ProductRow;
      const outDay = localDay(history(extra.id).find((m) => m.type === "OUT")?.createdAt as string);
      const inOnly = list({ movementType: "ADJUSTMENT", movementFrom: outDay, movementTo: outDay });
      expect(ids(inOnly)).not.toContain(extra.id);
      expect(ids(list({ movementType: "OUT", movementFrom: outDay, movementTo: outDay }))).toContain(extra.id);
    });

    it("includes a movement made today when the period ends today", () => {
      backend.handle({
        method: "POST",
        path: "/products/1/stock",
        params: {},
        body: { type: "IN", quantity: 1 },
        authorization: ADMIN,
      });
      const today = localDay(new Date().toISOString());
      expect(ids(list({ movementType: "IN", movementFrom: today, movementTo: today }))).toContain(1);
      const tomorrow = localDay(new Date(Date.now() + 86_400_000).toISOString());
      expect(list({ movementFrom: tomorrow })).toEqual([]);
    });

    it("combines with the other filters", () => {
      const rows = list({ movementType: "IN", stockSituation: "NORMAL", active: "true", categoryId: "1" });
      expect(
        rows.every((p) => p.active && p.categoryId === 1 && p.stockQuantity > p.minimumStock),
      ).toBeTrue();
    });
  });

  describe("permissions", () => {
    it("lets a mechanic use the same filters", () => {
      expect(ids(list({ stockSituation: "ZERO", movementType: "OUT" }, MECHANIC))).toEqual(
        ids(list({ stockSituation: "ZERO", movementType: "OUT" })),
      );
    });

    it("never shows the cost to a mechanic, whatever the sort", () => {
      for (const sort of ["name,asc", "salePrice,desc", "category.name,asc"]) {
        const rows = list({ sort }, MECHANIC);
        expect(rows.length).toBeGreaterThan(0);
        expect(rows.every((p) => p.costPrice === undefined)).toBeTrue();
      }
    });

    it("does not let anyone sort by the cost", () => {
      for (const role of [ADMIN, MECHANIC]) {
        const response = request({ sort: "costPrice,asc" }, role);
        expect(response.status).toBe(400);
        expect(response.body).toEqual({ message: INVALID_SORT });
      }
    });
  });

  describe("validation", () => {
    it("rejects a date that is not valid with the generic message", () => {
      for (const name of ["movementFrom", "movementTo"]) {
        for (const value of ["2026-13-01", "2026-02-30", "01/12/2026", "abc"]) {
          const response = request({ [name]: value });
          expect(response.status).toBe(400);
          expect(response.body).toEqual({ message: MALFORMED });
        }
      }
    });

    it("rejects a movement period that ends before it starts", () => {
      const response = request({ movementFrom: "2026-12-20", movementTo: "2026-12-01" });
      expect(response.status).toBe(400);
      expect(response.body).toEqual({
        message: "A data inicial de movimentação não pode ser posterior à data final",
      });
    });

    it("accepts a period of a single day", () => {
      expect(request({ movementFrom: "2026-12-01", movementTo: "2026-12-01" }).status).toBe(200);
    });

    it("rejects an unknown stock situation or movement type, case sensitive", () => {
      const invalid: Record<string, string>[] = [
        { stockSituation: "HIGH" },
        { stockSituation: "low" },
        { movementType: "SWAP" },
        { movementType: "in" },
      ];
      for (const params of invalid) {
        const response = request(params);
        expect(response.status).toBe(400);
        expect(response.body).toEqual({ message: MALFORMED });
      }
    });

    it("rejects a malformed id or status with the generic message", () => {
      const invalid: Record<string, string>[] = [{ categoryId: "abc" }, { active: "maybe" }];
      for (const params of invalid) {
        const response = request(params);
        expect(response.status).toBe(400);
        expect(response.body).toEqual({ message: MALFORMED });
      }
    });

    it("rejects a sort field outside the whitelist", () => {
      for (const sort of ["password,asc", "description,asc", "category,asc", "id,asc,name,sideways"]) {
        const response = request({ sort });
        expect(response.status).toBe(400);
        expect(response.body).toEqual({ message: INVALID_SORT });
      }
    });
  });

  describe("sorting", () => {
    const keys: Record<string, (p: ProductRow) => string | number | null | undefined> = {
      id: (p) => p.id,
      name: (p) => p.name,
      barcode: (p) => p.barcode,
      salePrice: (p) => p.salePrice,
      stockQuantity: (p) => p.stockQuantity,
      minimumStock: (p) => p.minimumStock,
      unit: (p) => p.unit,
      active: (p) => (p.active ? 1 : 0),
      createdAt: (p) => (p.createdAt ? Date.parse(p.createdAt) : null),
      "category.name": (p) => p.categoryName,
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

    it("keeps the products without category and comes last when sorting by category", () => {
      for (const direction of ["asc", "desc"]) {
        const rows = list({ sort: `category.name,${direction}` });
        const firstWithout = rows.findIndex((p) => p.categoryId === undefined);
        expect(firstWithout).toBeGreaterThan(0);
        expect(rows.slice(firstWithout).every((p) => p.categoryId === undefined)).toBeTrue();
      }
    });

    it("assumes ascending when the direction is omitted", () => {
      expect(ids(list({ sort: "salePrice" }))).toEqual(ids(list({ sort: "salePrice,asc" })));
    });

    it("applies the sort after the filters", () => {
      const rows = list({ active: "true", sort: "stockQuantity,desc" });
      expect(rows.every((p) => p.active)).toBeTrue();
      for (let i = 1; i < rows.length; i++) {
        expect(rows[i - 1].stockQuantity >= rows[i].stockQuantity).toBeTrue();
      }
    });
  });

  describe("stock history sorting", () => {
    const busiest = (): number =>
      all.map((p) => ({ id: p.id, count: history(p.id).length })).sort((a, b) => b.count - a.count)[0].id;

    it("shows the newest first by default, id as tiebreaker", () => {
      const rows = history(busiest());
      expect(rows.length).toBeGreaterThan(5);
      for (let i = 1; i < rows.length; i++) {
        const previous = Date.parse(rows[i - 1].createdAt);
        const current = Date.parse(rows[i].createdAt);
        expect(previous >= current).toBeTrue();
        if (previous === current) expect(rows[i - 1].id > rows[i].id).toBeTrue();
      }
    });

    for (const field of ["id", "createdAt", "type", "quantity", "previousQuantity", "newQuantity"]) {
      for (const direction of ["asc", "desc"]) {
        it(`sorts the history by ${field} ${direction}`, () => {
          const rows = history(busiest(), { sort: `${field},${direction}` });
          const sign = direction === "asc" ? 1 : -1;
          const read = (row: MovementRow): string | number =>
            field === "createdAt" ? Date.parse(row.createdAt) : (row as unknown as Record<string, string | number>)[field];
          for (let i = 1; i < rows.length; i++) {
            const left = read(rows[i - 1]);
            const right = read(rows[i]);
            const order =
              (typeof left === "number" && typeof right === "number"
                ? left - right
                : String(left).localeCompare(String(right), "pt-BR")) * sign;
            expect(order <= 0).toBeTrue();
            if (order === 0) expect((rows[i - 1].id - rows[i].id) * sign < 0).toBeTrue();
          }
        });
      }
    }

    it("rejects a sort field outside the whitelist", () => {
      for (const sort of ["reason,asc", "userName", "productId,desc"]) {
        const response = request({ sort }, ADMIN, "/products/1/stock/history");
        expect(response.status).toBe(400);
        expect(response.body).toEqual({ message: INVALID_SORT });
      }
    });
  });
});
