import { localDateTime } from "./service-order-checklist.util";

describe("service order checklist", () => {
  it("serializes the local calendar date and time without UTC conversion", () => {
    expect(localDateTime(new Date(2026, 11, 23, 14, 5, 9))).toBe("2026-12-23T14:05:09");
    expect(localDateTime(null)).toBeNull();
  });
});
