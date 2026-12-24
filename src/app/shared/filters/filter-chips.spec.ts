import { periodChip, presentChips, valueChip } from "./filter-chips";

describe("filter-chips", () => {
  it("builds a value chip with a human label", () => {
    expect(valueChip("clientId", "Cliente", "Carlos Almeida")).toEqual({
      id: "clientId",
      label: "Cliente: Carlos Almeida",
      keys: ["clientId"],
    });
  });

  it("builds no chip without a value", () => {
    expect(valueChip("clientId", "Cliente", null)).toBeNull();
    expect(valueChip("clientId", "Cliente", undefined)).toBeNull();
    expect(valueChip("clientId", "Cliente", "")).toBeNull();
  });

  it("builds a period chip that clears both ends", () => {
    expect(
      periodChip("Abertura", { from: "2026-12-01", to: "2026-12-20" }, "createdFrom", "createdTo"),
    ).toEqual({
      id: "createdFrom-createdTo",
      label: "Abertura: 01/12/2026 – 20/12/2026",
      keys: ["createdFrom", "createdTo"],
    });
  });

  it("builds no period chip for an empty range", () => {
    expect(periodChip("Abertura", { from: null, to: null }, "createdFrom", "createdTo")).toBeNull();
  });

  it("keeps only the chips that exist", () => {
    const chip = valueChip("a", "A", "1");
    expect(presentChips([null, chip, null])).toEqual([chip!]);
  });
});
