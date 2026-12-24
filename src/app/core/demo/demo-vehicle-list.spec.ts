import { DemoBackend } from "./demo-backend";

interface VehicleRow {
  id: number;
  clientId: number;
  clientName: string;
  licensePlate: string;
  brand: string;
  model: string;
  year?: string;
  color?: string;
  currentMileage?: number;
  active: boolean;
  createdAt: string;
}

interface VehiclePage {
  content: VehicleRow[];
  totalElements: number;
  totalPages: number;
  number: number;
  size: number;
}

const MALFORMED = "Não foi possível processar a requisição. Verifique os dados enviados.";
const INVALID_SORT = "Campo de ordenação inválido";
const INVERTED = "A data inicial de cadastro não pode ser posterior à data final";

const localDay = (iso: string): string => {
  const date = new Date(iso);
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
};

describe("DemoBackend vehicle filters and sorting", () => {
  let backend: DemoBackend;
  const ADMIN = "Bearer demo-token-1";
  const MECHANIC = "Bearer demo-token-3";

  const request = (params: Record<string, string>, authorization = ADMIN) =>
    backend.handle({ method: "GET", path: "/vehicles", params: { size: "100000", ...params }, body: undefined, authorization });

  const list = (params: Record<string, string> = {}, authorization = ADMIN): VehicleRow[] => {
    const response = request(params, authorization);
    expect(response.status).toBe(200);
    return (response.body as VehiclePage).content;
  };

  const ids = (rows: VehicleRow[]): number[] => rows.map((row) => row.id);

  let all: VehicleRow[];

  beforeEach(() => {
    backend = new DemoBackend();
    all = list();
  });

  it("has data rich enough to exercise the filters", () => {
    expect(all.length).toBeGreaterThan(100);
    expect(new Set(all.map((v) => v.brand)).size).toBeGreaterThan(3);
    expect(new Set(all.map((v) => v.year)).size).toBeGreaterThan(3);
    expect(new Set(all.map((v) => v.clientId)).size).toBeGreaterThan(20);
    expect(new Set(all.map((v) => localDay(v.createdAt))).size).toBeGreaterThan(20);
  });

  describe("default order", () => {
    it("sorts by plate ascending", () => {
      const plates = all.map((v) => v.licensePlate);
      expect(plates).toEqual([...plates].sort((a, b) => a.localeCompare(b, "pt-BR")));
    });

    it("pages the filtered list", () => {
      const page = request({ size: "5", page: "1", brand: "honda" }).body as VehiclePage;
      const honda = all.filter((v) => v.brand.toLowerCase().includes("honda"));
      expect(page.totalElements).toBe(honda.length);
      expect(ids(page.content)).toEqual(ids(honda.slice(5, 10)));
    });

    it("shows the current name of the owner", () => {
      const vehicle = all.find((v) => v.id === 1) as VehicleRow;
      expect(vehicle.clientName).toBe("Carlos Almeida");
    });
  });

  describe("search and status", () => {
    it("searches the plate ignoring case and the hyphen", () => {
      const plate = all[3].licensePlate;
      const typed = `${plate.slice(0, 3)}-${plate.slice(3)}`.toLowerCase();
      expect(ids(list({ search: plate.toLowerCase() }))).toContain(all[3].id);
      expect(ids(list({ search: typed }))).toContain(all[3].id);
    });

    it("searches the brand and the model", () => {
      expect(ids(list({ search: "YAMAHA" }))).toEqual(
        ids(all.filter((v) => v.brand.toLowerCase().includes("yamaha") || v.model.toLowerCase().includes("yamaha"))),
      );
      expect(ids(list({ search: "ninja" })).length).toBeGreaterThan(0);
    });

    it("does not search the owner name", () => {
      expect(list({ search: "Carlos Almeida" })).toEqual([]);
    });

    it("trims the search term and ignores a blank one", () => {
      expect(ids(list({ search: "  honda " }))).toEqual(ids(list({ search: "honda" })));
      expect(ids(list({ search: "  " }))).toEqual(ids(all));
    });

    it("filters by status", () => {
      backend.handle({ method: "PATCH", path: "/vehicles/1/toggle-status", params: {}, body: undefined, authorization: ADMIN });
      expect(ids(list({ active: "false" }))).toEqual([1]);
      expect(list({ active: "true" }).length).toBe(all.length - 1);
    });

    it("answers 400 for a status that is not a boolean", () => {
      const response = request({ active: "maybe" });
      expect(response.status).toBe(400);
      expect(response.body).toEqual({ message: MALFORMED });
    });
  });

  describe("owner, brand, model and year", () => {
    it("filters by owner", () => {
      const rows = list({ clientId: "3" });
      expect(ids(rows)).toEqual(ids(all.filter((v) => v.clientId === 3)));
      expect(rows.length).toBeGreaterThan(1);
    });

    it("matches no vehicle for an unknown owner", () => {
      expect(list({ clientId: "99999" })).toEqual([]);
    });

    it("answers 400 for an owner that is not a number", () => {
      const response = request({ clientId: "abc" });
      expect(response.status).toBe(400);
      expect(response.body).toEqual({ message: MALFORMED });
    });

    it("filters by part of the brand ignoring case", () => {
      const rows = list({ brand: "ONDA" });
      expect(rows.length).toBeGreaterThan(0);
      expect(ids(rows)).toEqual(ids(all.filter((v) => v.brand.toLowerCase().includes("onda"))));
    });

    it("filters by part of the model ignoring case", () => {
      const rows = list({ model: "cg" });
      expect(rows.length).toBeGreaterThan(0);
      expect(ids(rows)).toEqual(ids(all.filter((v) => v.model.toLowerCase().includes("cg"))));
    });

    it("filters by the exact year", () => {
      const year = all[0].year as string;
      const rows = list({ year });
      expect(ids(rows)).toEqual(ids(all.filter((v) => v.year === year)));
      expect(list({ year: year.slice(0, 3) })).toEqual([]);
    });

    it("trims brand, model and year and ignores them when blank", () => {
      expect(ids(list({ brand: "  honda  " }))).toEqual(ids(list({ brand: "honda" })));
      expect(ids(list({ model: " ", brand: "", year: "  " }))).toEqual(ids(all));
    });

    it("combines the filters", () => {
      const sample = all.find((v) => v.brand === "Honda" && v.year) as VehicleRow;
      const rows = list({
        clientId: String(sample.clientId),
        brand: "hon",
        model: sample.model.slice(0, 2),
        year: sample.year as string,
        search: sample.licensePlate,
        active: "true",
      });
      expect(ids(rows)).toContain(sample.id);
      expect(rows.every((v) => v.clientId === sample.clientId && v.year === sample.year)).toBeTrue();
    });
  });

  describe("registration period", () => {
    const middleDay = (): string => localDay(all[Math.floor(all.length / 2)].createdAt);

    it("keeps both days inclusive", () => {
      const day = middleDay();
      const rows = list({ createdFrom: day, createdTo: day });
      expect(rows.length).toBeGreaterThan(0);
      expect(ids(rows)).toEqual(ids(all.filter((v) => localDay(v.createdAt) === day)));
    });

    it("accepts only the start", () => {
      const day = middleDay();
      expect(ids(list({ createdFrom: day }))).toEqual(ids(all.filter((v) => localDay(v.createdAt) >= day)));
    });

    it("accepts only the end", () => {
      const day = middleDay();
      expect(ids(list({ createdTo: day }))).toEqual(ids(all.filter((v) => localDay(v.createdAt) <= day)));
    });

    it("answers 400 when the start is after the end", () => {
      const response = request({ createdFrom: "2026-03-02", createdTo: "2026-03-01" });
      expect(response.status).toBe(400);
      expect(response.body).toEqual({ message: INVERTED });
    });

    it("answers 400 for a date that does not exist or is badly written", () => {
      for (const value of ["2026-02-30", "01/02/2026", "abc"]) {
        const response = request({ createdTo: value });
        expect(response.status).toBe(400);
        expect(response.body).toEqual({ message: MALFORMED });
      }
    });
  });

  describe("sorting", () => {
    const sortedBy = (field: string, direction: "asc" | "desc" = "asc"): VehicleRow[] =>
      list({ sort: `${field},${direction}` });

    it("sorts by every whitelisted text column", () => {
      for (const field of ["licensePlate", "brand", "model", "year", "color"] as const) {
        const values = sortedBy(field).map((v) => v[field]).filter((value): value is string => !!value);
        const expected = [...values].sort((a, b) => a.localeCompare(b, "pt-BR"));
        expect(values).withContext(field).toEqual(expected);
      }
    });

    it("sorts descending", () => {
      const years = sortedBy("year", "desc").map((v) => v.year).filter((value): value is string => !!value);
      expect(years).toEqual([...years].sort((a, b) => b.localeCompare(a, "pt-BR")));
    });

    it("sorts by mileage numerically", () => {
      const mileage = sortedBy("currentMileage").map((v) => v.currentMileage as number);
      expect(mileage).toEqual([...mileage].sort((a, b) => a - b));
    });

    it("sorts by owner name", () => {
      const names = sortedBy("client.name").map((v) => v.clientName);
      expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b, "pt-BR")));
    });

    it("sorts by id and by registration date", () => {
      expect(ids(sortedBy("id", "desc"))).toEqual(ids(all).sort((a, b) => b - a));
      const dates = sortedBy("createdAt").map((v) => Date.parse(v.createdAt));
      expect(dates).toEqual([...dates].sort((a, b) => a - b));
    });

    it("sorts by status", () => {
      backend.handle({ method: "PATCH", path: "/vehicles/2/toggle-status", params: {}, body: undefined, authorization: ADMIN });
      const rows = sortedBy("active");
      expect(rows[0].id).toBe(2);
      expect(rows.slice(1).every((v) => v.active)).toBeTrue();
    });

    it("puts the vehicles without a value last in both directions", () => {
      backend.handle({
        method: "POST",
        path: "/vehicles",
        params: {},
        body: { clientId: 1, licensePlate: "QQQ1A11", brand: "Honda", model: "Sem Ano" },
        authorization: ADMIN,
      });
      for (const direction of ["asc", "desc"] as const) {
        const rows = sortedBy("year", direction);
        expect(rows[rows.length - 1].year).toBeUndefined();
        expect(rows[0].year).toBeDefined();
      }
    });

    it("keeps the id as tiebreaker", () => {
      const rows = sortedBy("brand");
      for (let i = 1; i < rows.length; i++) {
        if (rows[i - 1].brand === rows[i].brand) expect(rows[i - 1].id < rows[i].id).toBeTrue();
      }
    });

    it("answers 400 for a field that is not whitelisted", () => {
      for (const sort of ["clientName,asc", "chassisNumber", "brand,asc;drop"]) {
        const response = request({ sort });
        expect(response.status).withContext(sort).toBe(400);
        expect(response.body).toEqual({ message: INVALID_SORT });
      }
    });
  });

  describe("permissions", () => {
    it("lets a mechanic use every filter", () => {
      const rows = list(
        { active: "true", brand: "hon", model: "c", year: all[0].year as string, createdFrom: "2000-01-01", sort: "brand,desc" },
        MECHANIC,
      );
      expect(rows.length).toBeGreaterThan(0);
    });
  });
});
