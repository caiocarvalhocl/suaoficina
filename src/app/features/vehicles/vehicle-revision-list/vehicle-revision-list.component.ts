import { buildWhatsAppLink } from "@shared/utils/whatsapp.util";
import { CommonModule, DatePipe, DecimalPipe } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  inject,
  signal,
} from "@angular/core";
import { PermissionService } from "@core/auth/permission.service";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { RouterLink } from "@angular/router";
import { ButtonModule } from "primeng/button";
import { TableLazyLoadEvent, TableModule } from "primeng/table";
import { TagModule } from "primeng/tag";
import { TooltipModule } from "primeng/tooltip";
import {
  RevisionCriterion,
  VehicleRevision,
  VehicleService,
} from "@core/services/vehicle.service";

const CRITERION_LABELS: Readonly<Record<RevisionCriterion, string>> = {
  MONTHS: "Meses",
  KM: "Km",
};

const CRITERION_SEVERITIES: Readonly<
  Record<RevisionCriterion, "warning" | "info">
> = {
  MONTHS: "warning",
  KM: "info",
};

@Component({
  selector: "app-vehicle-revision-list",
  standalone: true,
  imports: [
    CommonModule,
    RouterLink,
    ButtonModule,
    TableModule,
    TagModule,
    TooltipModule,
    DatePipe,
    DecimalPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: "./vehicle-revision-list.component.html",
  styleUrls: ["./vehicle-revision-list.component.scss"],
})
export class VehicleRevisionListComponent implements OnInit {
  private readonly vehicleService = inject(VehicleService);
  private readonly destroyRef = inject(DestroyRef);

  readonly permissions = inject(PermissionService);
  readonly pageSize = 20;

  readonly revisions = signal<VehicleRevision[]>([]);
  readonly totalRecords = signal(0);
  readonly first = signal(0);
  readonly loading = signal(true);
  readonly failed = signal(false);

  ngOnInit(): void {
    this.load(0);
  }

  onPage(event: TableLazyLoadEvent): void {
    const rows = event.rows ?? this.pageSize;
    this.load((event.first ?? 0) / rows);
  }

  retry(): void {
    this.load(this.first() / this.pageSize);
  }

  revisionWhatsAppLink(revision: VehicleRevision): string | null {
    if (!this.permissions.can().viewClients) return null;
    const reasons = revision.triggeredBy.map(criterion => criterion === "MONTHS" ? "tempo" : "quilometragem");
    const reason = reasons.length ? ` por ${reasons.join(" e ")}` : "";
    return buildWhatsAppLink(revision.clientPhone, `Olá! A revisão da sua moto ${revision.brand} ${revision.model} (${revision.licensePlate}) está vencida${reason}. Vamos agendar?`);
  }

  criterionLabel(criterion: RevisionCriterion): string {
    return CRITERION_LABELS[criterion];
  }

  criterionSeverity(criterion: RevisionCriterion): "warning" | "info" {
    return CRITERION_SEVERITIES[criterion];
  }

  monthsLabel(months: number): string {
    return months === 1 ? "1 mês" : `${months} meses`;
  }

  private load(page: number): void {
    this.loading.set(true);
    this.failed.set(false);
    this.vehicleService
      .findRevisionDue(page, this.pageSize)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => {
          this.revisions.set(response.content);
          this.totalRecords.set(response.totalElements);
          this.first.set(page * this.pageSize);
          this.loading.set(false);
        },
        error: () => {
          this.revisions.set([]);
          this.totalRecords.set(0);
          this.failed.set(true);
          this.loading.set(false);
        },
      });
  }
}
