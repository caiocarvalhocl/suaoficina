import {
  booleanField,
  countActiveFilters,
  dateField,
  emptyFilters,
  enumField,
  idField,
  parseFilters,
  serializeFilters,
  textField,
} from "./filter-fields";

describe("filter-fields", () => {
  const schema = {
    search: textField(),
    status: enumField(["OPEN", "DONE"] as const),
    clientId: idField(),
    flag: booleanField(),
    since: dateField(),
  };

  const source = (values: Record<string, string>) => ({ get: (name: string) => values[name] ?? null });

  it("parses every field kind", () => {
    expect(
      parseFilters(schema, source({ search: " cg ", status: "OPEN", clientId: "12", flag: "false", since: "2026-12-01" })),
    ).toEqual({ search: "cg", status: "OPEN", clientId: 12, flag: false, since: "2026-12-01" });
  });

  it("drops values that are invalid", () => {
    expect(
      parseFilters(schema, source({ search: "  ", status: "NOPE", clientId: "-3", flag: "maybe", since: "2026-02-31" })),
    ).toEqual(emptyFilters(schema));
    expect(parseFilters(schema, source({ clientId: "abc" })).clientId).toBeNull();
    expect(parseFilters(schema, source({ clientId: "0" })).clientId).toBeNull();
  });

  it("serializes only the filters that have a value", () => {
    expect(
      serializeFilters(schema, { search: " cg ", status: "DONE", clientId: 4, flag: true, since: null }),
    ).toEqual({ search: "cg", status: "DONE", clientId: "4", flag: "true" });
    expect(serializeFilters(schema, { ...emptyFilters(schema), search: "   " })).toEqual({});
  });

  it("serializes false booleans", () => {
    expect(serializeFilters(schema, { ...emptyFilters(schema), flag: false })).toEqual({ flag: "false" });
  });

  it("counts the active filters, optionally for a subset of keys", () => {
    const values = { ...emptyFilters(schema), search: "x", clientId: 1 };
    expect(countActiveFilters(schema, values)).toBe(2);
    expect(countActiveFilters(schema, values, ["clientId", "flag"])).toBe(1);
  });
});
