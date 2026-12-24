import {
  formatSort,
  parseSort,
  sameSort,
  sortFromTableEvent,
  tableSortOrder,
} from "./list-sort.util";

describe("list-sort.util", () => {
  const allowed = ["id", "client.name", "createdAt"];

  describe("parseSort", () => {
    it("parses field and direction", () => {
      expect(parseSort("client.name,desc", allowed)).toEqual({ field: "client.name", direction: "desc" });
      expect(parseSort("createdAt,asc", allowed)).toEqual({ field: "createdAt", direction: "asc" });
    });

    it("defaults the direction to ascending", () => {
      expect(parseSort("id", allowed)).toEqual({ field: "id", direction: "asc" });
    });

    it("rejects fields outside the whitelist, bad directions and extra parts", () => {
      expect(parseSort("password,asc", allowed)).toBeNull();
      expect(parseSort("id,sideways", allowed)).toBeNull();
      expect(parseSort("id,asc,desc", allowed)).toBeNull();
    });

    it("returns null for an empty value", () => {
      expect(parseSort("", allowed)).toBeNull();
      expect(parseSort(null, allowed)).toBeNull();
      expect(parseSort(undefined, allowed)).toBeNull();
    });
  });

  it("formats a sort as field,direction", () => {
    expect(formatSort({ field: "id", direction: "desc" })).toBe("id,desc");
    expect(formatSort(null)).toBeNull();
  });

  it("compares sorts", () => {
    expect(sameSort({ field: "id", direction: "asc" }, { field: "id", direction: "asc" })).toBeTrue();
    expect(sameSort({ field: "id", direction: "asc" }, { field: "id", direction: "desc" })).toBeFalse();
    expect(sameSort(null, undefined)).toBeTrue();
    expect(sameSort(null, { field: "id", direction: "asc" })).toBeFalse();
  });

  describe("sortFromTableEvent", () => {
    it("maps the table order to a direction", () => {
      expect(sortFromTableEvent({ sortField: "id", sortOrder: 1 }, allowed)).toEqual({ field: "id", direction: "asc" });
      expect(sortFromTableEvent({ sortField: "id", sortOrder: -1 }, allowed)).toEqual({ field: "id", direction: "desc" });
    });

    it("ignores missing, multiple or non sortable fields", () => {
      expect(sortFromTableEvent({}, allowed)).toBeNull();
      expect(sortFromTableEvent({ sortField: ["id", "createdAt"] }, allowed)).toBeNull();
      expect(sortFromTableEvent({ sortField: "payment", sortOrder: 1 }, allowed)).toBeNull();
    });
  });

  it("maps a sort to the table order", () => {
    expect(tableSortOrder({ field: "id", direction: "desc" })).toBe(-1);
    expect(tableSortOrder({ field: "id", direction: "asc" })).toBe(1);
    expect(tableSortOrder(null)).toBe(1);
  });
});
