import { formatDate } from "@angular/common";

export type CsvValue = string | number | boolean | null | undefined;

export interface CsvColumn<T> {
  header: string;
  value: (row: T) => CsvValue;
}

export function csvDate(value: string | null | undefined): string {
  return value ? formatDate(value, "dd/MM/yyyy HH:mm", "pt-BR") : "";
}

export function csvMoney(value: number | null | undefined): string {
  return value == null ? "" : value.toFixed(2).replace(".", ",");
}

function cell(value: CsvValue): string {
  let text = value == null ? "" : typeof value === "boolean" ? (value ? "Sim" : "Não") : String(value);
  if (typeof value === "number") text = text.replace(".", ",");
  if (/^[=+\-@\t\r]/.test(text)) text = "'" + text;
  return '"' + text.replace(/"/g, '""') + '"';
}

export function buildCsv<T>(rows: readonly T[], columns: readonly CsvColumn<T>[]): string {
  return "\uFEFF" + [columns.map(column => cell(column.header)), ...rows.map(row => columns.map(column => cell(column.value(row))))]
    .map(values => values.join(";")).join("\r\n");
}

export function downloadCsv(content: string, filename: string): void {
  const url = URL.createObjectURL(new Blob([content], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
