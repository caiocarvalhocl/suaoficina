import { PermissionService } from "@core/auth/permission.service";
import { WorkshopService } from "@core/services/workshop.service";
import { WORKSHOP, WorkshopIdentity } from "@core/config/workshop";
import {
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  signal,
} from "@angular/core";
import {
  CurrencyPipe,
  DatePipe,
  DecimalPipe,
} from "@angular/common";
import { HttpErrorResponse } from "@angular/common/http";
import {
  AbstractControl,
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from "@angular/forms";
import { ActivatedRoute, ParamMap, Router } from "@angular/router";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { Subscription } from "rxjs";
import { ButtonModule } from "primeng/button";
import { InputTextModule } from "primeng/inputtext";
import { ReportService, MechanicReport, MechanicReportRow } from "@core/services/report.service";
import { describeApiError } from "@shared/utils/api-error.util";
import {
  PERIOD_PRESETS,
  PeriodPresetId,
  RevenuePeriod,
  currentMonthPeriod,
  findPreset,
  isStartAfterEnd,
  parsePeriod,
  periodForPreset,
  samePeriod,
} from "@shared/utils/revenue-period.util";
import { ExportService } from "@core/services/export.service";
import { ExportButtonComponent } from "@shared/components/export-button/export-button.component";
import { CsvColumn, csvMoney } from "@shared/utils/csv-export.util";
import { PrintService } from "@core/services/print.service";
import { WorkshopHeaderComponent } from "@shared/components/workshop-header/workshop-header.component";

export const START_AFTER_END_MESSAGE =
  "A data inicial não pode ser posterior à data final";
export const LOAD_ERROR_MESSAGE =
  "Não foi possível carregar o relatório de produtividade";
export const FORBIDDEN_MESSAGE =
  "Você não tem permissão para ver o relatório de produtividade";

const startNotAfterEnd = (group: AbstractControl): ValidationErrors | null => {
  const { startDate, endDate } = group.value as RevenuePeriod;
  return startDate && endDate && startDate > endDate
    ? { startAfterEnd: true }
    : null;
};

@Component({
  selector: "app-mechanic-report",
  standalone: true,
  imports: [
    ReactiveFormsModule,
    ButtonModule,
    InputTextModule,
    CurrencyPipe,
    DatePipe,
    DecimalPipe,
    ExportButtonComponent,
    WorkshopHeaderComponent,
  ],
  templateUrl: "./mechanic-report.component.html",
  styleUrls: ["../revenue-report/revenue-report.component.scss", "./mechanic-report.component.scss"],
})
export class MechanicReportComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly reportService = inject(ReportService);
  private readonly destroyRef = inject(DestroyRef);
  private request: Subscription | null = null;

  private readonly permissions = inject(PermissionService);
  readonly showCommission = computed(() => this.permissions.role() === "ADMIN");

  readonly presets = PERIOD_PRESETS;
  readonly startAfterEndMessage = START_AFTER_END_MESSAGE;

  readonly form = new FormGroup(
    {
      startDate: new FormControl("", {
        nonNullable: true,
        validators: [Validators.required],
      }),
      endDate: new FormControl("", {
        nonNullable: true,
        validators: [Validators.required],
      }),
    },
    { validators: [startNotAfterEnd] },
  );

  readonly appliedPeriod = signal<RevenuePeriod | null>(null);
  readonly report = signal<MechanicReport | null>(null);
  readonly loading = signal(false);
  readonly errorMessage = signal<string | null>(null);

  readonly activePreset = computed(() => findPreset(this.appliedPeriod()));
  readonly monetaryColumns = computed(() => {
    const totals = this.report()?.totals;
    return totals ? this.revenueColumns.filter(column => totals[column.key] !== null) : [];
  });
  readonly revenueColumns = [
    { key: "laborRevenue", label: "Mão de obra" },
    { key: "partsRevenue", label: "Peças" },
    { key: "totalRevenue", label: "Total faturado" },
  ] as const;
  private readonly exportService = inject(ExportService);
  readonly printService = inject(PrintService);
  private readonly workshopService = inject(WorkshopService);
  readonly workshop = signal<WorkshopIdentity>(WORKSHOP);
  readonly exportCsv = () => {
    const columns: CsvColumn<MechanicReportRow>[] = [
      { header: "Mecânico", value: row => row.mechanicName },
      { header: "OS concluídas", value: row => row.completedOrders },
      ...this.monetaryColumns().map(column => ({
        header: column.label, value: (row: MechanicReportRow) => csvMoney(row[column.key]),
      })),
      ...(this.showCommission() ? [
        { header: "Comissão (%)", value: (row: MechanicReportRow) => row.commissionPercent == null ? "varia" : row.commissionPercent.toLocaleString("pt-BR") },
        { header: "Comissão (R$)", value: (row: MechanicReportRow) => csvMoney(row.commissionAmount) },
      ] : []),
      { header: "Tempo médio", value: row => this.duration(row.averageCompletionHours) },
    ];
    return this.exportService.rows("produtividade", this.report()?.mechanics ?? [], columns);
  };

  duration(hours: number | null): string {
    if (hours === null) return "—";
    const minutes = Math.round(hours * 60);
    const days = Math.floor(minutes / 1440);
    const wholeHours = Math.floor(minutes / 60);
    if (days > 0) return `${days} d ${wholeHours % 24} h`;
    return `${wholeHours} h ${minutes % 60} min`;
  }

  share(row: MechanicReportRow): number {
    const total = this.report()?.totals.completedOrders ?? 0;
    return total ? row.completedOrders / total * 100 : 0;
  }
  revenueShare(row: MechanicReportRow): number {
    const total = this.report()?.totals.totalRevenue ?? 0;
    return total ? (row.totalRevenue ?? 0) / total * 100 : 0;
  }

  ngOnInit(): void {
    this.workshopService.get().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: settings => this.workshop.set(settings),
      error: () => this.workshop.set(WORKSHOP),
    });
    this.route.queryParamMap
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((params) => this.applyQueryParams(params));
  }

  apply(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.show(this.form.getRawValue());
  }

  selectPreset(id: PeriodPresetId): void {
    this.show(periodForPreset(id));
  }

  reload(): void {
    const period = this.appliedPeriod();
    if (period && !isStartAfterEnd(period)) this.load(period);
  }

  showsStartAfterEnd(): boolean {
    return this.form.hasError("startAfterEnd") && this.bothTouched();
  }

  showsRequired(field: "startDate" | "endDate"): boolean {
    const control = this.form.controls[field];
    return control.hasError("required") && control.touched;
  }


  private bothTouched(): boolean {
    return (
      this.form.controls.startDate.touched && this.form.controls.endDate.touched
    );
  }

  private show(period: RevenuePeriod): void {
    if (samePeriod(period, this.appliedPeriod())) {
      this.load(period);
      return;
    }
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { ...period },
    });
  }

  private applyQueryParams(params: ParamMap): void {
    const period = parsePeriod(params.get("startDate"), params.get("endDate"));
    if (!period) {
      this.router.navigate([], {
        relativeTo: this.route,
        queryParams: { ...currentMonthPeriod() },
        replaceUrl: true,
      });
      return;
    }
    this.form.setValue(period);
    this.appliedPeriod.set(period);
    if (isStartAfterEnd(period)) {
      this.rejectPeriod();
      return;
    }
    this.load(period);
  }

  private rejectPeriod(): void {
    this.request?.unsubscribe();
    this.loading.set(false);
    this.report.set(null);
    this.errorMessage.set(null);
    this.form.markAllAsTouched();
  }

  private load(period: RevenuePeriod): void {
    this.request?.unsubscribe();
    this.report.set(null);
    this.loading.set(true);
    this.errorMessage.set(null);
    this.request = this.reportService.mechanics(period).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: data => {
        this.report.set(data);
        this.loading.set(false);
      },
      error: (error: HttpErrorResponse) => {
        this.loading.set(false);
        this.errorMessage.set(describeApiError(error, error.status === 403 ? FORBIDDEN_MESSAGE : LOAD_ERROR_MESSAGE));
      },
    });
  }
}
