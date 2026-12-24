import {
  PERIOD_PRESETS,
  comparisonPeriod,
  currentMonthPeriod,
  findPreset,
  isStartAfterEnd,
  parseIsoDate,
  parsePeriod,
  periodForPreset,
  previousPeriod,
  samePeriod,
  toIsoDate,
  todayInBrasilia,
} from "./revenue-period.util";

describe("revenue-period.util", () => {
  const now = new Date(2026, 11, 20, 15, 30);

  describe("previousPeriod", () => {
    const cases = [
      ["2026-12-01", "2026-12-31", "2026-11-01", "2026-11-30"],
      ["2026-03-01", "2026-03-31", "2026-02-01", "2026-02-28"],
      ["2028-03-01", "2028-03-31", "2028-02-01", "2028-02-29"],
      ["2026-02-01", "2026-02-28", "2026-01-01", "2026-01-31"],
      ["2028-02-01", "2028-02-29", "2028-01-01", "2028-01-31"],
      ["2026-11-01", "2026-11-30", "2026-10-01", "2026-10-31"],
      ["2026-01-01", "2026-01-31", "2025-12-01", "2025-12-31"],
      ["2026-12-01", "2026-12-20", "2026-11-11", "2026-11-30"],
      ["2026-12-10", "2026-12-10", "2026-12-09", "2026-12-09"],
      ["2026-01-01", "2026-01-07", "2025-12-25", "2025-12-31"],
      ["2028-03-01", "2028-03-01", "2028-02-29", "2028-02-29"],
      ["2018-11-03", "2018-11-05", "2018-10-31", "2018-11-02"],
      ["2024-03-09", "2024-03-11", "2024-03-06", "2024-03-08"],
    ];
    cases.forEach(([startDate, endDate, previousStart, previousEnd]) => {
      it(`returns the previous period for ${startDate} to ${endDate}`, () => {
        expect(previousPeriod({ startDate, endDate })).toEqual({
          startDate: previousStart,
          endDate: previousEnd,
        });
      });
    });
  });

  describe("todayInBrasilia", () => {
    it("uses the local day before midnight in Brasilia", () => {
      expect(toIsoDate(todayInBrasilia(new Date("2026-12-22T01:30:00Z"))))
        .toBe("2026-12-21");
    });

    it("uses the new day after midnight in Brasilia", () => {
      expect(toIsoDate(todayInBrasilia(new Date("2026-12-22T03:00:00Z"))))
        .toBe("2026-12-22");
    });

    it("uses the Brasilia date for default presets across the year boundary", () => {
      jasmine.clock().withMock(() => {
        jasmine.clock().mockDate(new Date("2027-01-01T01:30:00Z"));
        expect(periodForPreset("today")).toEqual({
          startDate: "2026-12-31",
          endDate: "2026-12-31",
        });
        expect(currentMonthPeriod()).toEqual({
          startDate: "2026-12-01",
          endDate: "2026-12-31",
        });
        expect(findPreset({ startDate: "2026-12-31", endDate: "2026-12-31" }))
          .toBe("today");
      });
    });
  });

  describe("comparisonPeriod", () => {
    const today = new Date(2026, 11, 21);

    it("truncates the previous calendar month to the elapsed days", () => {
      expect(comparisonPeriod({ startDate: "2026-12-01", endDate: "2026-12-31" }, today))
        .toEqual({
          previous: { startDate: "2026-11-01", endDate: "2026-11-21" },
          inProgress: true,
          truncated: true,
        });
    });

    it("truncates a custom period starting before today", () => {
      expect(comparisonPeriod({ startDate: "2026-12-20", endDate: "2026-12-25" }, today))
        .toEqual({
          previous: { startDate: "2026-12-14", endDate: "2026-12-15" },
          inProgress: true,
          truncated: true,
        });
    });

    it("does not compare a period entirely in the future", () => {
      expect(comparisonPeriod({ startDate: "2026-12-22", endDate: "2026-12-31" }, today))
        .toEqual({ previous: null, inProgress: true, truncated: false });
    });

    it("compares the full previous period when the current period ends today", () => {
      expect(comparisonPeriod({ startDate: "2026-12-20", endDate: "2026-12-21" }, today))
        .toEqual({
          previous: { startDate: "2026-12-18", endDate: "2026-12-19" },
          inProgress: false,
          truncated: false,
        });
    });

    it("compares a complete past month", () => {
      expect(comparisonPeriod({ startDate: "2026-11-01", endDate: "2026-11-30" }, today))
        .toEqual({
          previous: { startDate: "2026-10-01", endDate: "2026-10-31" },
          inProgress: false,
          truncated: false,
        });
    });

    it("keeps the previous period within a shorter calendar month", () => {
      expect(comparisonPeriod(
        { startDate: "2026-03-01", endDate: "2026-03-31" },
        new Date(2026, 2, 30),
      )).toEqual({
        previous: { startDate: "2026-02-01", endDate: "2026-02-28" },
        inProgress: true,
        truncated: false,
      });
    });
  });

  describe("toIsoDate", () => {
    it("formats a local date with zero padding", () => {
      expect(toIsoDate(new Date(2026, 0, 5))).toBe("2026-01-05");
    });
  });

  describe("parseIsoDate", () => {
    it("parses a valid date", () => {
      expect(toIsoDate(parseIsoDate("2026-02-28") as Date)).toBe("2026-02-28");
    });

    it("rejects dates that do not exist", () => {
      expect(parseIsoDate("2026-02-30")).toBeNull();
      expect(parseIsoDate("2026-13-01")).toBeNull();
    });

    it("rejects malformed values", () => {
      expect(parseIsoDate("20/12/2026")).toBeNull();
      expect(parseIsoDate("2026-1-1")).toBeNull();
      expect(parseIsoDate("")).toBeNull();
      expect(parseIsoDate(null)).toBeNull();
      expect(parseIsoDate(undefined)).toBeNull();
    });
  });

  describe("parsePeriod", () => {
    it("returns the period when both dates are valid", () => {
      expect(parsePeriod("2026-12-01", "2026-12-20")).toEqual({
        startDate: "2026-12-01",
        endDate: "2026-12-20",
      });
    });

    it("returns null when a date is missing or invalid", () => {
      expect(parsePeriod(null, "2026-12-20")).toBeNull();
      expect(parsePeriod("2026-12-01", null)).toBeNull();
      expect(parsePeriod("abc", "2026-12-20")).toBeNull();
    });

    it("keeps a period whose start is after the end", () => {
      expect(parsePeriod("2026-12-20", "2026-12-01")).not.toBeNull();
    });
  });

  describe("isStartAfterEnd", () => {
    it("detects an inverted period", () => {
      expect(
        isStartAfterEnd({ startDate: "2026-12-20", endDate: "2026-12-01" }),
      ).toBeTrue();
    });

    it("accepts equal and ordered dates", () => {
      expect(
        isStartAfterEnd({ startDate: "2026-12-01", endDate: "2026-12-01" }),
      ).toBeFalse();
      expect(
        isStartAfterEnd({ startDate: "2026-12-01", endDate: "2026-12-02" }),
      ).toBeFalse();
    });
  });

  describe("samePeriod", () => {
    it("compares both dates and tolerates null", () => {
      const period = { startDate: "2026-12-01", endDate: "2026-12-02" };
      expect(samePeriod(period, { ...period })).toBeTrue();
      expect(
        samePeriod(period, { ...period, endDate: "2026-12-03" }),
      ).toBeFalse();
      expect(samePeriod(period, null)).toBeFalse();
      expect(samePeriod(null, null)).toBeFalse();
    });
  });

  describe("periodForPreset", () => {
    it("today is a single day", () => {
      expect(periodForPreset("today", now)).toEqual({
        startDate: "2026-12-20",
        endDate: "2026-12-20",
      });
    });

    it("last 7 days includes today and the six previous days", () => {
      expect(periodForPreset("last7Days", now)).toEqual({
        startDate: "2026-12-14",
        endDate: "2026-12-20",
      });
    });

    it("last 7 days crosses the month and year boundary", () => {
      expect(periodForPreset("last7Days", new Date(2026, 0, 3))).toEqual({
        startDate: "2025-12-28",
        endDate: "2026-01-03",
      });
    });

    it("this month goes from the first to the last day", () => {
      expect(periodForPreset("thisMonth", now)).toEqual({
        startDate: "2026-12-01",
        endDate: "2026-12-31",
      });
      expect(periodForPreset("thisMonth", new Date(2028, 1, 10))).toEqual({
        startDate: "2028-02-01",
        endDate: "2028-02-29",
      });
    });

    it("last month goes from the first to the last day of the previous month", () => {
      expect(periodForPreset("lastMonth", now)).toEqual({
        startDate: "2026-11-01",
        endDate: "2026-11-30",
      });
    });

    it("last month in January is December of the previous year", () => {
      expect(periodForPreset("lastMonth", new Date(2026, 0, 15))).toEqual({
        startDate: "2025-12-01",
        endDate: "2025-12-31",
      });
    });
  });

  describe("currentMonthPeriod", () => {
    it("is the this month preset", () => {
      expect(currentMonthPeriod(now)).toEqual(
        periodForPreset("thisMonth", now),
      );
    });
  });

  describe("findPreset", () => {
    it("finds the preset matching the period", () => {
      PERIOD_PRESETS.forEach((preset) => {
        expect(findPreset(periodForPreset(preset.id, now), now)).toBe(
          preset.id,
        );
      });
    });

    it("returns null for a custom period or no period", () => {
      expect(
        findPreset({ startDate: "2026-12-02", endDate: "2026-12-03" }, now),
      ).toBeNull();
      expect(findPreset(null, now)).toBeNull();
    });
  });

  it("exposes the shortcuts with the expected labels", () => {
    expect(PERIOD_PRESETS.map((preset) => preset.label)).toEqual([
      "Hoje",
      "Últimos 7 dias",
      "Este mês",
      "Mês passado",
    ]);
  });
});
