import { DemoBackend } from "./demo-backend";

interface ClientRow {
  id: number;
  name: string;
  documentNumber?: string;
  phone?: string;
  email?: string;
  city?: string;
  state?: string;
  active: boolean;
  createdAt: string;
  totalVehicles: number;
}

interface ClientPage {
  content: ClientRow[];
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

describe("DemoBackend client filters and sorting", () => {
  let backend: DemoBackend;
  const ADMIN = "Bearer demo-token-1";
  const MECHANIC = "Bearer demo-token-3";

  const request = (params: Record<string, string>, authorization = ADMIN) =>
    backend.handle({ method: "GET", path: "/clients", params: { size: "100000", ...params }, body: undefined, authorization });

  const list = (params: Record<string, string> = {}, authorization = ADMIN): ClientRow[] => {
    const response = request(params, authorization);
    expect(response.status).toBe(200);
    return (response.body as ClientPage).content;
  };

  const ids = (rows: ClientRow[]): number[] => rows.map((row) => row.id);

  let all: ClientRow[];

  beforeEach(() => {
    backend = new DemoBackend();
    all = list();
  });

  it("has data rich enough to exercise the filters", () => {
    expect(all.length).toBeGreaterThan(100);
    expect(all.some((c) => !c.active)).toBeTrue();
    expect(new Set(all.map((c) => localDay(c.createdAt))).size).toBeGreaterThan(20);
    expect(new Set(all.map((c) => c.city)).size).toBeGreaterThan(3);
  });

  describe("default order", () => {
    it("sorts by name ascending with the id as tiebreaker", () => {
      for (let i = 1; i < all.length; i++) {
        const byName = all[i - 1].name.localeCompare(all[i].name, "pt-BR");
        expect(byName <= 0).toBeTrue();
        if (byName === 0) expect(all[i - 1].id < all[i].id).toBeTrue();
      }
    });

    it("pages the filtered list", () => {
      const page = request({ size: "5", page: "1", active: "true" }).body as ClientPage;
      const active = all.filter((c) => c.active);
      expect(page.totalElements).toBe(active.length);
      expect(ids(page.content)).toEqual(ids(active.slice(5, 10)));
    });

    it("keeps the number of vehicles of each client", () => {
      const carlos = all.find((c) => c.id === 1) as ClientRow;
      expect(carlos.totalVehicles).toBe(2);
    });
  });

  describe("search and status", () => {
    it("searches the name ignoring case", () => {
      const rows = list({ search: "MARIANA" });
      expect(rows.length).toBeGreaterThan(0);
      expect(rows.every((c) => c.name.toLowerCase().includes("mariana"))).toBeTrue();
    });

    it("searches the document number and the phone", () => {
      const sample = all[10];
      expect(ids(list({ search: sample.documentNumber as string }))).toContain(sample.id);
      expect(ids(list({ search: sample.phone as string }))).toContain(sample.id);
    });

    it("searches alphanumeric and numeric documents without separators", () => {
      backend["db"].clients[0].documentNumber = "12.ABC.345/01DE-35";
      for (const search of ["12abc34501de", "12.ABC.345/01de", "abc345"]) {
        expect(ids(list({ search }))).toContain(1);
      }
      const numeric = all[10];
      expect(ids(list({ search: numeric.documentNumber!.replace(/[./-]/g, "") }))).toContain(numeric.id);
    });

    it("trims the search term and ignores a blank one", () => {
      expect(ids(list({ search: "  mariana  " }))).toEqual(ids(list({ search: "mariana" })));
      expect(ids(list({ search: "   " }))).toEqual(ids(all));
    });

    it("does not search the e-mail", () => {
      expect(list({ search: "@example.com" })).toEqual([]);
    });

    it("filters by status", () => {
      expect(ids(list({ active: "true" }))).toEqual(ids(all.filter((c) => c.active)));
      expect(ids(list({ active: "false" }))).toEqual(ids(all.filter((c) => !c.active)));
    });

    it("answers 400 for a status that is not a boolean", () => {
      const response = request({ active: "maybe" });
      expect(response.status).toBe(400);
      expect(response.body).toEqual({ message: MALFORMED });
    });
  });

  describe("registration period", () => {
    const middleDay = (): string => localDay(all[Math.floor(all.length / 2)].createdAt);

    it("keeps both days inclusive", () => {
      const day = middleDay();
      const rows = list({ createdFrom: day, createdTo: day });
      expect(rows.length).toBeGreaterThan(0);
      expect(rows.every((c) => localDay(c.createdAt) === day)).toBeTrue();
      expect(ids(rows)).toEqual(ids(all.filter((c) => localDay(c.createdAt) === day)));
    });

    it("accepts only the start", () => {
      const day = middleDay();
      expect(ids(list({ createdFrom: day }))).toEqual(ids(all.filter((c) => localDay(c.createdAt) >= day)));
    });

    it("accepts only the end", () => {
      const day = middleDay();
      expect(ids(list({ createdTo: day }))).toEqual(ids(all.filter((c) => localDay(c.createdAt) <= day)));
    });

    it("includes a client registered today when the period ends today", () => {
      const created = backend.handle({
        method: "POST",
        path: "/clients",
        params: {},
        body: { name: "Novo Cliente" },
        authorization: ADMIN,
      }).body as ClientRow;
      const today = localDay(new Date().toISOString());
      expect(ids(list({ createdFrom: today, createdTo: today }))).toContain(created.id);
      const tomorrow = localDay(new Date(Date.now() + 86_400_000).toISOString());
      expect(ids(list({ createdFrom: tomorrow }))).not.toContain(created.id);
    });

    it("answers 400 when the start is after the end", () => {
      const response = request({ createdFrom: "2026-03-02", createdTo: "2026-03-01" });
      expect(response.status).toBe(400);
      expect(response.body).toEqual({ message: INVERTED });
    });

    it("answers 400 for a date that does not exist or is badly written", () => {
      for (const value of ["2026-02-30", "01/02/2026", "abc"]) {
        const response = request({ createdFrom: value });
        expect(response.status).toBe(400);
        expect(response.body).toEqual({ message: MALFORMED });
      }
    });

    it("combines with the search and the status", () => {
      const day = middleDay();
      const rows = list({ createdTo: day, active: "true", search: "a" });
      expect(
        rows.every((c) => localDay(c.createdAt) <= day && c.active && c.name.toLowerCase().includes("a")),
      ).toBeTrue();
    });
  });

  describe("sorting", () => {
    const sortedBy = (field: string, direction: "asc" | "desc" = "asc"): ClientRow[] =>
      list({ sort: `${field},${direction}` });

    it("sorts by every whitelisted text column", () => {
      for (const field of ["name", "documentNumber", "phone", "email", "city", "state"] as const) {
        const rows = sortedBy(field);
        const values = rows.map((c) => c[field]).filter((value): value is string => !!value);
        const expected = [...values].sort((a, b) => a.localeCompare(b, "pt-BR"));
        expect(values).withContext(field).toEqual(expected);
      }
    });

    it("sorts descending", () => {
      const rows = sortedBy("name", "desc");
      expect(rows[0].name.localeCompare(rows[rows.length - 1].name, "pt-BR") >= 0).toBeTrue();
      expect(ids(rows).length).toBe(all.length);
    });

    it("sorts by id and by registration date", () => {
      expect(ids(sortedBy("id"))).toEqual(ids(all).sort((a, b) => a - b));
      const dates = sortedBy("createdAt", "desc").map((c) => Date.parse(c.createdAt));
      expect(dates).toEqual([...dates].sort((a, b) => b - a));
    });

    it("sorts by status", () => {
      const rows = sortedBy("active", "desc");
      const firstInactive = rows.findIndex((c) => !c.active);
      expect(rows.slice(0, firstInactive).every((c) => c.active)).toBeTrue();
      expect(rows.slice(firstInactive).every((c) => !c.active)).toBeTrue();
    });

    it("puts the clients without a value last in both directions", () => {
      backend.handle({ method: "POST", path: "/clients", params: {}, body: { name: "Sem Cidade" }, authorization: ADMIN });
      for (const direction of ["asc", "desc"] as const) {
        const rows = sortedBy("city", direction);
        expect(rows[rows.length - 1].city).toBeUndefined();
        expect(rows[0].city).toBeDefined();
      }
    });

    it("keeps the id as tiebreaker", () => {
      const rows = sortedBy("state");
      for (let i = 1; i < rows.length; i++) {
        if (rows[i - 1].state === rows[i].state) expect(rows[i - 1].id < rows[i].id).toBeTrue();
      }
    });

    it("answers 400 for a field that is not whitelisted", () => {
      for (const sort of ["totalVehicles,asc", "password", "name,asc;drop"]) {
        const response = request({ sort });
        expect(response.status).withContext(sort).toBe(400);
        expect(response.body).toEqual({ message: INVALID_SORT });
      }
    });
  });

  describe("permissions", () => {
    it("blocks client filters for a mechanic", () => {
      const response = request({ active: "true", search: "a" }, MECHANIC);
      expect(response.status).toBe(403);
    });
  });
});
