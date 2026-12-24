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
import { ReceiptsReport, ReportService } from "@core/services/report.service";
import { currentMonthPeriod, PERIOD_PRESETS, PeriodPresetId, periodForPreset, isStartAfterEnd } from "@shared/utils/revenue-period.util";

@Component({
  selector: "app-receipts-report",
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, ButtonModule, InputTextModule, SkeletonModule, TableModule, ExportButtonComponent],
  templateUrl: "./receipts-report.component.html",
})
export class ReceiptsReportComponent implements OnInit {
  readonly methodLabels = PAYMENT_METHOD_LABELS;
  methodLabel(method: PaymentMethod): string { return this.methodLabels[method]; }
  private readonly exporters = inject(ExportService);
  readonly printService = inject(PrintService);
  private readonly service = inject(ReportService);
  private readonly destroyRef = inject(DestroyRef);
  private request?: Subscription;
  readonly loading = signal(false);
  readonly error = signal("");
  readonly report = signal<ReceiptsReport | null>(null);
  readonly presets = PERIOD_PRESETS;
  private period = currentMonthPeriod();
  readonly form = new FormGroup({
    startDate: new FormControl(this.period.startDate, { nonNullable: true, validators: Validators.required }),
    endDate: new FormControl(this.period.endDate, { nonNullable: true, validators: Validators.required }),
  });
  readonly exportCsv = () => {
    const data = this.report();
    const rows = [
      ...(data?.byMethod ?? []).map(row => ({ label: this.methodLabel(row.method), count: row.count, total: row.total })),
      { label: "Total recebido", count: data?.paymentCount ?? 0, total: data?.totalReceived ?? 0 },
      { label: "Estornado no período", count: null, total: data?.reversedTotal ?? 0 },
    ];
    if (data?.salesTotal !== undefined) rows.push({ label: "Vendas de balcão", count: null, total: data.salesTotal });
    return this.exporters.rows("recebimentos", rows, [
      { header: "Forma de pagamento", value: row => row.label },
      { header: "Quantidade", value: row => row.count },
      { header: "Total", value: row => csvMoney(row.total) },
    ]);
  };

  ngOnInit(): void { this.reload(); }

  apply(): void {
    if (this.form.invalid) return;
    const period = this.form.getRawValue();
    if (isStartAfterEnd(period)) {
      this.request?.unsubscribe();
      this.loading.set(false);
      this.report.set(null);
      this.error.set("A data inicial não pode ser posterior à data final.");
      return;
    }
    this.period = period;
    this.reload();
  }

  isPresetActive(id: PeriodPresetId): boolean {
    const preset = periodForPreset(id);
    const selected = this.form.getRawValue();
    return preset.startDate === selected.startDate && preset.endDate === selected.endDate;
  }

  selectPreset(id: PeriodPresetId): void {
    this.form.setValue(periodForPreset(id));
    this.apply();
  }

  reload(): void {
    this.request?.unsubscribe();
    this.loading.set(true);
    this.error.set("");
    this.request = this.service.receipts(this.period).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (data: ReceiptsReport) => { this.report.set(data); this.loading.set(false); },
      error: error => {
        this.report.set(null);
        this.loading.set(false);
        this.error.set(describeApiError(error, "Não foi possível carregar o relatório."));
      },
    });
  }
}

