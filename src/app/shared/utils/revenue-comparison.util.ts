export type ComparisonDirection = "up" | "down" | "flat" | "new" | "none";

export interface MetricComparison {
  direction: ComparisonDirection;
  percentage: number | null;
}

const decimal = new Intl.NumberFormat("pt-BR", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

export function formatComparisonNumber(value: number): string {
  return decimal.format(Math.abs(value));
}

export function roundComparison(value: number): number {
  return Math.sign(value) * Math.round(Math.abs(value) * 10) / 10;
}

export function compareRevenue(
  current: number,
  previous: number,
): MetricComparison {
  if (previous === 0 && current === 0) {
    return { direction: "none", percentage: null };
  }
  if (previous === 0 && current > 0) {
    return { direction: "new", percentage: null };
  }
  return {
    direction: current > previous ? "up" : current < previous ? "down" : "flat",
    percentage: previous > 0
      ? roundComparison(((current - previous) / previous) * 100)
      : null,
  };
}

export function marginPercentage(margin: number, revenue: number): number | null {
  return revenue === 0 ? null : (margin / revenue) * 100;
}
