import { CommonModule } from "@angular/common";
import { Component, DestroyRef, OnInit, inject, signal } from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from "@angular/forms";
import { ButtonModule } from "primeng/button";
import { InputTextModule } from "primeng/inputtext";
import { SkeletonModule } from "primeng/skeleton";
import { TableModule } from "primeng/table";
import { describeApiError } from "@shared/utils/api-error.util";
import { PAYMENT_METHOD_LABELS } from "@shared/utils/payment.util";
import { PaymentMethod } from "@core/services/payment.service";
import { PrintService } from "@core/services/print.service";
import { ExportService } from "@core/services/export.service";
import { ExportButtonComponent } from "@shared/components/export-button/export-button.component";
import { csvMoney } from "@shared/utils/csv-export.util";
import { Subscription } from "rxjs";
import { DailyCashReport, ReportService } from "@core/services/report.service";
import { todayInBrasilia, toIsoDate } from "@shared/utils/revenue-period.util";

@Component({
  selector: "app-daily-cash-report",
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, ButtonModule, InputTextModule, SkeletonModule, TableModule, ExportButtonComponent],
  templateUrl: "./daily-cash-report.component.html",
})
export class DailyCashReportComponent implements OnInit {
  readonly methodLabels = PAYMENT_METHOD_LABELS;
  methodLabel(method: PaymentMethod): string { return this.methodLabels[method]; }
  private readonly exporters = inject(ExportService);
  readonly printService = inject(PrintService);
  private readonly service = inject(ReportService);
  private readonly destroyRef = inject(DestroyRef);
  private request?: Subscription;
  readonly loading = signal(false);
  readonly error = signal("");
  readonly report = signal<DailyCashReport | null>(null);
  readonly today = toIsoDate(todayInBrasilia());
  readonly form = new FormGroup({
    date: new FormControl(this.today, { nonNullable: true, validators: Validators.required }),
  });
  private date = this.today;
  readonly exportCsv = () => {
    const data = this.report();
    const rows = [
      ...(data?.byMethod ?? []).map(row => ({ ...row, type: "Entrada" })),
      ...(data?.payablesPaidTotal != null ? data.payablesByMethod ?? [] : []).map(row => ({ ...row, type: "Saída" })),
      { method: null, count: null, total: data?.reversedTotal ?? 0, type: "Estornos" },
      { method: null, count: null, total: data?.netReceived ?? 0, type: "Líquido recebido" },
    ];
    if (data?.balance != null) rows.push({ method: null, count: null, total: data.balance, type: "Saldo" });
    if (data?.salesTotal !== undefined) rows.push({ method: null, count: null, total: data.salesTotal, type: "Vendas de balcão" });
    return this.exporters.rows("caixa-do-dia", rows, [
      { header: "Tipo", value: row => row.type },
      { header: "Forma de pagamento", value: row => row.method ? this.methodLabels[row.method] : "" },
      { header: "Quantidade", value: row => row.count },
      { header: "Total", value: row => csvMoney(row.total) },
    ]);
  };

  ngOnInit(): void { this.reload(); }

  apply(): void {
    if (this.form.invalid) return;
    const date = this.form.controls.date.value;
    if (date > this.today) {
      this.request?.unsubscribe();
      this.loading.set(false);
      this.report.set(null);
      this.error.set("Data não pode ser futura.");
      return;
    }
    this.date = date;
    this.reload();
  }

  reload(): void {
    this.request?.unsubscribe();
    this.loading.set(true);
    this.error.set("");
    this.request = this.service.dailyCash(this.date).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (data: DailyCashReport) => { this.report.set(data); this.loading.set(false); },
      error: error => {
        this.report.set(null);
        this.loading.set(false);
        this.error.set(describeApiError(error, "Não foi possível carregar o relatório."));
      },
    });
  }
}

