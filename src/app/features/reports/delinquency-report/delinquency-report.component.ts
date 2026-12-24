import { CommonModule } from "@angular/common";
import { Component, DestroyRef, OnInit, inject, signal } from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from "@angular/forms";
import { ButtonModule } from "primeng/button";
import { InputTextModule } from "primeng/inputtext";
import { SkeletonModule } from "primeng/skeleton";
import { TableModule, TableLazyLoadEvent } from "primeng/table";
import { describeApiError } from "@shared/utils/api-error.util";
import { PrintService } from "@core/services/print.service";
import { ExportService } from "@core/services/export.service";
import { ExportButtonComponent } from "@shared/components/export-button/export-button.component";
import { csvMoney, csvDate } from "@shared/utils/csv-export.util";
import { Subscription } from "rxjs";
import { RouterLink } from "@angular/router";
import { DelinquencyReport, DelinquencyRow, ReportService } from "@core/services/report.service";
import { buildWhatsAppLink } from "@shared/utils/whatsapp.util";

@Component({
  selector: "app-delinquency-report",
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, RouterLink, ButtonModule, InputTextModule, SkeletonModule, TableModule, ExportButtonComponent],
  templateUrl: "./delinquency-report.component.html",
})
export class DelinquencyReportComponent implements OnInit {
  private readonly exporters = inject(ExportService);
  readonly printService = inject(PrintService);
  private readonly service = inject(ReportService);
  private readonly destroyRef = inject(DestroyRef);
  private request?: Subscription;
  readonly loading = signal(false);
  readonly error = signal("");
  readonly report = signal<DelinquencyReport | null>(null);
  readonly first = signal(0);
  readonly rows = signal(20);
  readonly form = new FormGroup({
    search: new FormControl("", { nonNullable: true }),
    minDaysOverdue: new FormControl(0, { nonNullable: true, validators: [Validators.required, Validators.min(0), Validators.pattern(/^\d+$/)] }),
  });
  private filters = this.form.getRawValue();
  readonly exportCsv = () => {
    const filters = { ...this.filters };
    return this.exporters.export("inadimplencia", (page, size) => this.service.delinquency(page, size, filters.search, filters.minDaysOverdue), [
      { header: "OS", value: row => row.orderId },
      { header: "Cliente", value: row => row.clientName },
      { header: "Telefone", value: row => row.clientPhone },
      { header: "Placa", value: row => row.vehiclePlate },
      { header: "Total", value: row => csvMoney(row.totalAmount) },
      { header: "Pago", value: row => csvMoney(row.paidAmount) },
      { header: "Saldo", value: row => csvMoney(row.balance) },
      { header: "Concluída em", value: row => csvDate(row.completedAt) },
      { header: "Dias em aberto", value: row => row.daysSinceCompletion },
    ]);
  };

  ngOnInit(): void { this.reload(); }

  apply(): void {
    if (this.form.invalid) return;
    this.filters = this.form.getRawValue();
    this.first.set(0);
    this.reload();
  }

  load(event: TableLazyLoadEvent): void {
    this.first.set(event.first ?? 0);
    this.rows.set(event.rows ?? 20);
    this.reload();
  }

  reload(): void {
    this.request?.unsubscribe();
    this.loading.set(true);
    this.error.set("");
    this.request = this.service.delinquency(this.first() / this.rows(), this.rows(), this.filters.search, this.filters.minDaysOverdue).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (data: DelinquencyReport) => { this.report.set(data); this.loading.set(false); },
      error: error => {
        this.report.set(null);
        this.loading.set(false);
        this.error.set(describeApiError(error, "Não foi possível carregar o relatório."));
      },
    });
  }

  whatsapp(row: DelinquencyRow): string | null {
    const balance = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(row.balance);
    return buildWhatsAppLink(row.clientPhone, `Olá, ${row.clientName}! Tudo bem? Gostaríamos de lembrar que a OS nº ${row.orderId} possui saldo pendente de ${balance}. Estamos à disposição para combinar o pagamento. Obrigado!`);
  }
}

