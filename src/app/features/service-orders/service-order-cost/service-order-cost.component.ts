import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
} from "@angular/core";
import { CurrencyPipe } from "@angular/common";
import { TableModule } from "primeng/table";
import { TagModule } from "primeng/tag";
import { AuthService } from "@core/services/auth.service";
import {
  ItemCostStatus,
  ServiceOrder,
} from "@core/services/service-order.service";
import { Severity } from "@shared/types/Severity";

const COST_STATUS_LABELS: Record<ItemCostStatus, string> = {
  KNOWN: "Conhecido",
  UNKNOWN: "Sem custo",
  NOT_APPLICABLE: "Não se aplica",
};

const COST_STATUS_SEVERITIES: Record<ItemCostStatus, Severity> = {
  KNOWN: "success",
  UNKNOWN: "warning",
  NOT_APPLICABLE: "secondary",
};

@Component({
  selector: "app-service-order-cost",
  standalone: true,
  imports: [CurrencyPipe, TableModule, TagModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: "./service-order-cost.component.html",
  styleUrl: "./service-order-cost.component.scss",
})
export class ServiceOrderCostComponent {
  private readonly authService = inject(AuthService);

  readonly order = input.required<ServiceOrder>();

  readonly visible = computed(
    () => this.authService.currentUser()?.role === "ADMIN",
  );

  readonly items = computed(() => this.order().items ?? []);

  readonly unknownItems = computed(() => {
    const counted = this.items().filter(
      (item) => item.costStatus === "UNKNOWN",
    ).length;
    return Math.max(this.order().unknownCostItems ?? 0, counted);
  });

  readonly incomplete = computed(() => this.unknownItems() > 0);

  statusLabel(status: ItemCostStatus | null | undefined): string {
    return status ? (COST_STATUS_LABELS[status] ?? status) : "—";
  }

  statusSeverity(status: ItemCostStatus | null | undefined): Severity {
    return status ? (COST_STATUS_SEVERITIES[status] ?? "info") : "secondary";
  }
}
