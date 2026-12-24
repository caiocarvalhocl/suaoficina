import { WorkshopService } from "@core/services/workshop.service";
import { WORKSHOP, WorkshopIdentity } from "@core/config/workshop";
import { ExportService } from "@core/services/export.service";
import { ExportButtonComponent } from "@shared/components/export-button/export-button.component";
import { CsvColumn, csvDate, csvMoney } from "@shared/utils/csv-export.util";
import { PrintService } from "@core/services/print.service";
import { WorkshopHeaderComponent } from "@shared/components/workshop-header/workshop-header.component";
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
  NgTemplateOutlet,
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
import { Subscription, catchError, forkJoin, of } from "rxjs";
import { ButtonModule } from "primeng/button";
import { InputTextModule } from "primeng/inputtext";
import { ReportService, RevenueReport } from "@core/services/report.service";
import { describeApiError } from "@shared/utils/api-error.util";
import {
  PERIOD_PRESETS,
  PeriodPresetId,
  RevenuePeriod,
  comparisonPeriod,
  currentMonthPeriod,
  findPreset,
  isStartAfterEnd,
  parsePeriod,
  periodForPreset,
  samePeriod,
} from "@shared/utils/revenue-period.util";
import {
  ComparisonDirection,
  compareRevenue,
  formatComparisonNumber,
  marginPercentage,
  roundComparison,
} from "@shared/utils/revenue-comparison.util";

type MetricKey =
  | "totalRevenue"
  | "orderCount"
  | "averageTicket"
  | "servicesAmount"
  | "partsAmount"
  | "discountAmount"
  | "costAmount";

interface ComparisonBadge {
  icon: string;
  text: string;
  accessibleText: string;
  tone: "positive" | "negative" | "neutral";
  previousValue: number | null;
}

const icons: Record<ComparisonDirection, string> = {
  up: "pi pi-arrow-up",
  down: "pi pi-arrow-down",
  flat: "pi pi-minus",
  new: "pi pi-arrow-up",
  none: "pi pi-minus",
};

function badge(
  direction: ComparisonDirection,
  text: string,
  accessibleText: string,
  semantic: boolean,
  previousValue: number | null = null,
): ComparisonBadge {
  return {
    icon: icons[direction],
    text,
    accessibleText,
    tone: semantic && (direction === "up" || direction === "new")
      ? "positive"
      : semantic && direction === "down"
        ? "negative"
        : "neutral",
    previousValue,
  };
}

export const START_AFTER_END_MESSAGE =
  "A data inicial não pode ser posterior à data final";
export const LOAD_ERROR_MESSAGE =
  "Não foi possível carregar o relatório de faturamento";
export const FORBIDDEN_MESSAGE =
  "Você não tem permissão para ver o relatório de faturamento";

const startNotAfterEnd = (group: AbstractControl): ValidationErrors | null => {
  const { startDate, endDate } = group.value as RevenuePeriod;
  return startDate && endDate && startDate > endDate
    ? { startAfterEnd: true }
    : null;
};

@Component({
  selector: "app-revenue-report",
  standalone: true,
  imports: [
    ReactiveFormsModule,
    ButtonModule,
    InputTextModule,
    CurrencyPipe,
    DatePipe,
    DecimalPipe,
    NgTemplateOutlet,
    ExportButtonComponent,
    WorkshopHeaderComponent,
  ],
  templateUrl: "./revenue-report.component.html",
  styleUrls: ["./revenue-report.component.scss"],
})
export class RevenueReportComponent implements OnInit {
  private readonly exportService = inject(ExportService);
  readonly printService = inject(PrintService);
  private readonly workshopService = inject(WorkshopService);
  readonly workshop = signal<WorkshopIdentity>(WORKSHOP);
  readonly exportCsv = () => {
    const data = this.report();
    const columns: CsvColumn<RevenueReport>[] = [
      { header: "Data inicial", value: row => csvDate(row.startDate) },
      { header: "Data final", value: row => csvDate(row.endDate) },
      { header: "OS concluídas", value: row => row.orderCount },
      { header: "Total faturado", value: row => csvMoney(row.totalRevenue) },
      { header: "Ticket médio", value: row => csvMoney(row.averageTicket) },
      { header: "Serviços", value: row => csvMoney(row.servicesAmount) },
      { header: "Peças", value: row => csvMoney(row.partsAmount) },
      { header: "Descontos", value: row => csvMoney(row.discountAmount) },
      { header: "Custo conhecido", value: row => csvMoney(row.costAmount) },
      { header: "Margem", value: row => csvMoney(row.marginAmount) },
      { header: "Itens com custo desconhecido", value: row => row.itemsWithUnknownCost },
      { header: "OS com custo desconhecido", value: row => row.ordersWithUnknownCost },
    ];
    if (data?.salesCount !== undefined) columns.push({ header: "Quantidade de vendas de balcão", value: row => row.salesCount ?? 0 });
    if (data?.salesRevenue !== undefined) columns.push({ header: "Vendas de balcão", value: row => csvMoney(row.salesRevenue ?? 0) });
    if (data?.combinedRevenue !== undefined) columns.push({ header: "Faturamento total (OS + balcão)", value: row => csvMoney(row.combinedRevenue ?? 0) });
    return this.exportService.rows("faturamento", data ? [data] : [], columns);
  };

  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly reportService = inject(ReportService);
  private readonly destroyRef = inject(DestroyRef);
  private request: Subscription | null = null;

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
  readonly report = signal<RevenueReport | null>(null);
  readonly priorReport = signal<RevenueReport | null>(null);
  readonly periodInProgress = signal(false);
  readonly comparisonTruncated = signal(false);
  readonly loading = signal(false);
  readonly errorMessage = signal<string | null>(null);

  readonly activePreset = computed(() => findPreset(this.appliedPeriod()));
  readonly hasNoOrders = computed(() => this.report()?.orderCount === 0);
  readonly hasUnknownCost = computed(
    () => (this.report()?.itemsWithUnknownCost ?? 0) > 0,
  );
  readonly summaryMetrics = [
    { key: "totalRevenue", label: "Total faturado" },
    { key: "orderCount", label: "Ordens concluídas" },
    { key: "averageTicket", label: "Ticket médio" },
  ] as const;
  readonly compositionMetrics = [
    { key: "servicesAmount", label: "Serviços" },
    { key: "partsAmount", label: "Peças" },
    { key: "discountAmount", label: "Descontos" },
  ] as const;

  readonly comparisons = computed(() => {
    const current = this.report();
    const previous = this.priorReport();
    if (!current || !previous) return null;
    const metric = (key: MetricKey, semantic: boolean): ComparisonBadge => {
      const { direction, percentage } = compareRevenue(current[key], previous[key]);
      if (direction === "new") {
        return badge(direction, "Novo no período", "Novo no período", semantic);
      }
      if (direction === "none") {
        return badge(direction, "Sem movimento", "Sem movimento", semantic);
      }
      const change = direction === "up"
        ? "aumento"
        : direction === "down" ? "queda" : "sem variação";
      const percent = percentage === null
        ? ""
        : formatComparisonNumber(percentage) + "%";
      const description = percentage !== null && direction !== "flat"
        ? `${change} de ${percent} em relação ao período anterior`
        : `${change} em relação ao período anterior`;
      return badge(direction, percent, description, semantic, previous[key]);
    };
    return {
      totalRevenue: metric("totalRevenue", true),
      orderCount: metric("orderCount", true),
      averageTicket: metric("averageTicket", true),
      servicesAmount: metric("servicesAmount", false),
      partsAmount: metric("partsAmount", false),
      discountAmount: metric("discountAmount", false),
      costAmount: metric("costAmount", false),
    };
  });

  readonly marginRate = computed(() => {
    const data = this.report();
    return data ? marginPercentage(data.marginAmount, data.totalRevenue) : null;
  });

  readonly marginComparison = computed(() => {
    const current = this.report();
    const previous = this.priorReport();
    const rate = this.marginRate();
    if (
      !current || !previous ||
      current.itemsWithUnknownCost !== 0 ||
      previous.itemsWithUnknownCost !== 0 ||
      rate === null
    ) return null;
    const previousRate = marginPercentage(previous.marginAmount, previous.totalRevenue);
    if (previousRate === null) return null;
    const delta = roundComparison(rate - previousRate);
    const direction = delta > 0 ? "up" : delta < 0 ? "down" : "flat";
    const amount = formatComparisonNumber(delta);
    const sign = delta > 0 ? "+" : delta < 0 ? "-" : "";
    const description = direction === "up"
      ? "aumento"
      : direction === "down" ? "queda" : "sem variação";
    const accessibleText = direction === "flat"
      ? "sem variação em relação ao período anterior"
      : `${description} de ${amount} pontos percentuais em relação ao período anterior`;
    return badge(direction, `${sign}${amount} p.p.`, accessibleText, true);
  });

  readonly servicesShare = computed(() => {
    const data = this.report();
    if (!data) return 0;
    const total = data.servicesAmount + data.partsAmount;
    return total === 0 ? 0 : (data.servicesAmount / total) * 100;
  });

  readonly partsShare = computed(() => {
    const data = this.report();
    return data && data.servicesAmount + data.partsAmount > 0 ? 100 - this.servicesShare() : 0;
  });

  readonly costShare = computed(() => {
    const data = this.report();
    return data ? marginPercentage(data.costAmount, data.totalRevenue) : null;
  });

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

  plural(count: number, singular: string, plural: string): string {
    return count === 1 ? singular : plural;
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
    this.priorReport.set(null);
    this.periodInProgress.set(false);
    this.comparisonTruncated.set(false);
    this.errorMessage.set(null);
    this.form.markAllAsTouched();
  }

  private load(period: RevenuePeriod): void {
    this.request?.unsubscribe();
    this.loading.set(true);
    this.errorMessage.set(null);
    this.priorReport.set(null);
    const comparison = comparisonPeriod(period);
    this.periodInProgress.set(comparison.inProgress);
    this.comparisonTruncated.set(comparison.truncated);
    this.request = forkJoin({
      current: this.reportService.revenue(period),
      previous: comparison.previous
        ? this.reportService.revenue(comparison.previous).pipe(
            catchError(() => of(null)),
          )
        : of(null),
    }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: ({ current, previous }) => {
        this.report.set(current);
        this.priorReport.set(previous);
        this.loading.set(false);
      },
      error: (error: HttpErrorResponse) => {
        this.report.set(null);
        this.loading.set(false);
        this.errorMessage.set(
          describeApiError(
            error,
            error.status === 403 ? FORBIDDEN_MESSAGE : LOAD_ERROR_MESSAGE,
          ),
        );
      },
    });
  }
}
