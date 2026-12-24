import { compareRevenue, formatComparisonNumber, marginPercentage } from "./revenue-comparison.util";

describe("revenue-comparison.util", () => {
  it("compares an increase", () => {
    expect(compareRevenue(125, 100)).toEqual({ direction: "up", percentage: 25 });
  });

  it("compares a decrease", () => {
    expect(compareRevenue(75, 100)).toEqual({ direction: "down", percentage: -25 });
  });

  it("compares equal positive values", () => {
    expect(compareRevenue(100, 100)).toEqual({ direction: "flat", percentage: 0 });
  });

  it("recognizes new movement", () => {
    expect(compareRevenue(100, 0)).toEqual({ direction: "new", percentage: null });
  });

  it("recognizes no movement", () => {
    expect(compareRevenue(0, 0)).toEqual({ direction: "none", percentage: null });
  });

  it("does not divide by zero or a negative previous value", () => {
    expect(compareRevenue(-10, 0)).toEqual({ direction: "down", percentage: null });
    expect(compareRevenue(-5, -10)).toEqual({ direction: "up", percentage: null });
  });

  it("rounds to one decimal place and formats in Portuguese", () => {
    expect(compareRevenue(10, 9).percentage).toBe(11.1);
    expect(formatComparisonNumber(11.1)).toBe("11,1");
  });

  it("calculates margin as a percentage of revenue when defined", () => {
    expect(marginPercentage(25, 100)).toBe(25);
    expect(marginPercentage(-10, 100)).toBe(-10);
    expect(marginPercentage(0, 0)).toBeNull();
  });
});
