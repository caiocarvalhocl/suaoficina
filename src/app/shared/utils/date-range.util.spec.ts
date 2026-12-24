import {
  describeRange,
  formatDisplayDate,
  isRangeEmpty,
  isRangeInverted,
  isoFromDate,
  dateFromIso,
  normalizeIsoDate,
  presetOfRange,
  rangeForPreset,
  sameRange,
} from "./date-range.util";

describe("date-range.util", () => {
  const now = new Date(2026, 11, 20, 23, 59);

  it("normalizes only valid ISO dates", () => {
    expect(normalizeIsoDate("2026-12-20")).toBe("2026-12-20");
    expect(normalizeIsoDate("2026-02-30")).toBeNull();
    expect(normalizeIsoDate("20/12/2026")).toBeNull();
    expect(normalizeIsoDate(null)).toBeNull();
  });

  it("detects empty and inverted ranges", () => {
    expect(isRangeEmpty({ from: null, to: null })).toBeTrue();
    expect(isRangeEmpty({ from: "2026-12-01", to: null })).toBeFalse();
    expect(isRangeInverted({ from: "2026-12-02", to: "2026-12-01" })).toBeTrue();
    expect(isRangeInverted({ from: "2026-12-01", to: "2026-12-01" })).toBeFalse();
    expect(isRangeInverted({ from: "2026-12-02", to: null })).toBeFalse();
  });

  it("compares ranges", () => {
    expect(sameRange({ from: "a", to: null }, { from: "a", to: null })).toBeTrue();
    expect(sameRange({ from: "a", to: null }, { from: "a", to: "b" })).toBeFalse();
  });

  it("formats an ISO date as dd/MM/yyyy without touching time zones", () => {
    expect(formatDisplayDate("2026-01-05")).toBe("05/01/2026");
  });

  it("describes closed and open ranges", () => {
    expect(describeRange({ from: "2026-12-01", to: "2026-12-20" })).toBe("01/12/2026 – 20/12/2026");
    expect(describeRange({ from: "2026-12-01", to: null })).toBe("a partir de 01/12/2026");
    expect(describeRange({ from: null, to: "2026-12-20" })).toBe("até 20/12/2026");
    expect(describeRange({ from: null, to: null })).toBe("");
  });

  it("builds the shortcut ranges from local date parts", () => {
    expect(rangeForPreset("today", now)).toEqual({ from: "2026-12-20", to: "2026-12-20" });
    expect(rangeForPreset("last7Days", now)).toEqual({ from: "2026-12-14", to: "2026-12-20" });
    expect(rangeForPreset("thisMonth", now)).toEqual({ from: "2026-12-01", to: "2026-12-31" });
    expect(rangeForPreset("lastMonth", now)).toEqual({ from: "2026-11-01", to: "2026-11-30" });
  });

  it("finds the shortcut that matches a range", () => {
    expect(presetOfRange({ from: "2026-12-20", to: "2026-12-20" }, now)).toBe("today");
    expect(presetOfRange({ from: "2026-12-20", to: null }, now)).toBeNull();
    expect(presetOfRange({ from: "2026-12-02", to: "2026-12-03" }, now)).toBeNull();
  });

  it("converts between dates and ISO strings", () => {
    expect(isoFromDate(new Date(2026, 0, 5, 23, 59))).toBe("2026-01-05");
    expect(isoFromDate(null)).toBeNull();
    expect(dateFromIso("2026-01-05")?.getDate()).toBe(5);
    expect(dateFromIso(null)).toBeNull();
  });
});
