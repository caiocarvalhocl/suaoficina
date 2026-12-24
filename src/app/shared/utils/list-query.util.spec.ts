import { buildListParams } from "./list-query.util";

describe("buildListParams", () => {
  it("defaults to the first page of 20", () => {
    const params = buildListParams();
    expect(params.get("page")).toBe("0");
    expect(params.get("size")).toBe("20");
    expect(params.has("sort")).toBeFalse();
  });

  it("adds the sort and the filters that have a value", () => {
    const params = buildListParams(
      { page: 3, size: 50, sort: { field: "createdAt", direction: "desc" } },
      { search: "cg", clientId: 7, active: false, empty: "", none: null, missing: undefined },
    );
    expect(params.get("page")).toBe("3");
    expect(params.get("size")).toBe("50");
    expect(params.get("sort")).toBe("createdAt,desc");
    expect(params.get("search")).toBe("cg");
    expect(params.get("clientId")).toBe("7");
    expect(params.get("active")).toBe("false");
    expect(params.keys().sort()).toEqual(["active", "clientId", "page", "search", "size", "sort"]);
  });
});
