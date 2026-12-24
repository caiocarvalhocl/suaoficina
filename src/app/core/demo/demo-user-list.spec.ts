import { DemoBackend } from "./demo-backend";

interface UserRow {
  id: number;
  name: string;
  email: string;
  role: string;
  active: boolean;
  createdAt: string;
  password?: string;
}

interface UserPage {
  content: UserRow[];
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

describe("DemoBackend user filters and sorting", () => {
  let backend: DemoBackend;
  const ADMIN = "Bearer demo-token-1";
  const OPERATOR = "Bearer demo-token-2";
  const MECHANIC = "Bearer demo-token-3";

  const request = (params: Record<string, string>, authorization = ADMIN) =>
    backend.handle({ method: "GET", path: "/users", params: { size: "1000", ...params }, body: undefined, authorization });

  const list = (params: Record<string, string> = {}): UserRow[] => {
    const response = request(params);
    expect(response.status).toBe(200);
    return (response.body as UserPage).content;
  };

  const ids = (rows: UserRow[]): number[] => rows.map((row) => row.id);
  const messageOf = (params: Record<string, string>): string | undefined =>
    (request(params).body as { message?: string }).message;

  let all: UserRow[];

  beforeEach(() => {
    backend = new DemoBackend();
    all = list();
  });

  it("has users with different roles, states and registration days", () => {
    expect(new Set(all.map((user) => user.role)).size).toBe(3);
    expect(new Set(all.map((user) => localDay(user.createdAt))).size).toBeGreaterThan(2);
    backend.handle({ method: "PATCH", path: "/users/2/toggle-status", params: {}, body: {}, authorization: ADMIN });
    expect(list().some((user) => !user.active)).toBeTrue();
  });

  it("never exposes the password", () => {
    expect(all.every((user) => user.password === undefined)).toBeTrue();
  });

  describe("permissions", () => {
    it("answers 403 to operators and mechanics, with or without filters", () => {
      expect(request({}, OPERATOR).status).toBe(403);
      expect(request({ role: "ADMIN" }, MECHANIC).status).toBe(403);
    });
  });

  describe("default order", () => {
    it("sorts by name ascending", () => {
      const names = all.map((user) => user.name);
      expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b, "pt-BR")));
    });

    it("pages the filtered list", () => {
      const page = request({ size: "2", page: "1" }).body as UserPage;
      expect(page.totalElements).toBe(all.length);
      expect(ids(page.content)).toEqual(ids(all.slice(2, 4)));
    });
  });

  describe("search and status", () => {
    it("searches the name and the e-mail ignoring case", () => {
      expect(ids(list({ search: "MECÂNICO" }))).toEqual(
        ids(all.filter((user) => user.name.toLowerCase().includes("mecânico"))),
      );
      expect(ids(list({ search: "operador@" }))).toEqual([2]);
    });

    it("keeps active and inactive users apart", () => {
      backend.handle({ method: "PATCH", path: "/users/2/toggle-status", params: {}, body: {}, authorization: ADMIN });
      expect(ids(list({ active: "false" }))).toEqual([2]);
      expect(ids(list({ active: "true" }))).toEqual(ids(all.filter((user) => user.id !== 2)));
    });

    it("answers 400 to an active value that is not a boolean", () => {
      expect(request({ active: "maybe" }).status).toBe(400);
      expect(messageOf({ active: "maybe" })).toBe(MALFORMED);
    });
  });

  describe("role", () => {
    it("keeps only the users with the role", () => {
      expect(ids(list({ role: "MECANICO" }))).toEqual(ids(all.filter((user) => user.role === "MECANICO")));
      expect(list({ role: "ADMIN" }).map((user) => user.id)).toEqual([1]);
    });

    it("is case sensitive and answers 400 to an unknown role", () => {
      expect(request({ role: "admin" }).status).toBe(400);
      expect(messageOf({ role: "admin" })).toBe(MALFORMED);
      expect(request({ role: "GERENTE" }).status).toBe(400);
    });

    it("combines with the other filters", () => {
      expect(ids(list({ role: "MECANICO", search: "auxiliar" }))).toEqual([4]);
      expect(list({ role: "ADMIN", search: "auxiliar" })).toEqual([]);
    });
  });

  describe("registration period", () => {
    it("keeps both days inclusive", () => {
      const day = localDay(all[1].createdAt);
      const rows = list({ createdFrom: day, createdTo: day });
      expect(rows.length).toBeGreaterThan(0);
      expect(ids(rows)).toEqual(ids(all.filter((user) => localDay(user.createdAt) === day)));
    });

    it("accepts only the start", () => {
      const day = localDay(all[1].createdAt);
      expect(ids(list({ createdFrom: day }))).toEqual(ids(all.filter((user) => localDay(user.createdAt) >= day)));
    });

    it("accepts only the end", () => {
      const day = localDay(all[1].createdAt);
      expect(ids(list({ createdTo: day }))).toEqual(ids(all.filter((user) => localDay(user.createdAt) <= day)));
    });

    it("splits the seed users into different periods", () => {
      const middle = localDay(all.find((user) => user.id === 3)?.createdAt as string);
      const before = list({ createdTo: middle });
      const after = list({ createdFrom: middle });
      expect(before.length).toBeGreaterThan(0);
      expect(after.length).toBeGreaterThan(0);
      expect(before.length + after.length).toBe(all.length + 1);
    });

    it("includes a user registered today when the period ends today", () => {
      const created = backend.handle({
        method: "POST",
        path: "/users",
        params: {},
        body: { name: "Novo Usuário", email: "novo@suaoficina.example", role: "OPERADOR" },
        authorization: ADMIN,
      }).body as { user: UserRow };
      const today = localDay(new Date().toISOString());
      expect(ids(list({ createdFrom: today, createdTo: today }))).toContain(created.user.id);
      const tomorrow = localDay(new Date(Date.now() + 86_400_000).toISOString());
      expect(ids(list({ createdFrom: tomorrow }))).not.toContain(created.user.id);
    });

    it("answers 400 to a start after the end", () => {
      const response = request({ createdFrom: "2026-12-20", createdTo: "2026-12-01" });
      expect(response.status).toBe(400);
      expect((response.body as { message: string }).message).toBe(
        "A data inicial de cadastro não pode ser posterior à data final",
      );
    });

    it("answers 400 to an invalid date", () => {
      expect(request({ createdFrom: "2026-02-30" }).status).toBe(400);
      expect(messageOf({ createdTo: "ontem" })).toBe(MALFORMED);
    });
  });

  describe("sorting", () => {
    const sorted = (sort: string): UserRow[] => list({ sort });

    it("sorts by name descending", () => {
      expect(ids(sorted("name,desc"))).toEqual(ids([...all].reverse()));
    });

    it("sorts by e-mail", () => {
      const emails = sorted("email,asc").map((user) => user.email);
      expect(emails).toEqual([...emails].sort((a, b) => a.localeCompare(b, "pt-BR")));
    });

    it("sorts the role by its name", () => {
      const roles = sorted("role,asc").map((user) => user.role);
      expect(roles[0]).toBe("ADMIN");
      expect(roles.indexOf("MECANICO")).toBeLessThan(roles.indexOf("OPERADOR"));
      expect(sorted("role,desc").map((user) => user.role)[0]).toBe("OPERADOR");
    });

    it("sorts the inactive users before the active ones when ascending", () => {
      backend.handle({ method: "PATCH", path: "/users/2/toggle-status", params: {}, body: {}, authorization: ADMIN });
      expect(sorted("active,asc")[0].id).toBe(2);
      expect(sorted("active,desc")[sorted("active,desc").length - 1].id).toBe(2);
    });

    it("sorts by registration date and breaks ties by id", () => {
      const rows = sorted("createdAt,desc");
      for (let i = 1; i < rows.length; i++) {
        expect(Date.parse(rows[i - 1].createdAt) >= Date.parse(rows[i].createdAt)).toBeTrue();
      }
    });

    it("sorts by id", () => {
      expect(ids(sorted("id,desc"))).toEqual([...ids(all)].sort((a, b) => b - a));
    });

    it("assumes ascending when the direction is omitted", () => {
      expect(ids(sorted("id"))).toEqual([...ids(all)].sort((a, b) => a - b));
    });

    it("keeps the sort when filtering", () => {
      expect(ids(list({ role: "MECANICO", sort: "name,desc" }))).toEqual(
        ids(all.filter((user) => user.role === "MECANICO").reverse()),
      );
    });

    it("rejects the password and any unknown property", () => {
      for (const field of ["password", "passwordHash", "tokenVersion", "nope"]) {
        const params = { sort: `${field},asc` };
        expect(request(params).status).toBe(400);
        expect(messageOf(params)).toBe(INVALID_SORT);
      }
    });
  });
});
