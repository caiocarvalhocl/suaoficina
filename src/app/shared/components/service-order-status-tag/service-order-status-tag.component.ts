import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { TagModule } from "primeng/tag";
import { ServiceOrderStatus } from "@core/services/service-order.service";
import {
  SERVICE_ORDER_STATUS_LABELS,
  SERVICE_ORDER_STATUS_SEVERITIES,
} from "@shared/utils/service-order-status.util";

@Component({
  selector: "app-service-order-status-tag",
  standalone: true,
  imports: [TagModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<p-tag [value]="label()" [severity]="severity()"></p-tag>`,
})
export class ServiceOrderStatusTagComponent {
  readonly status = input.required<ServiceOrderStatus | undefined>();

  protected readonly label = computed(() => {
    const status = this.status();
    return status ? (SERVICE_ORDER_STATUS_LABELS[status] ?? status) : "";
  });

  protected readonly severity = computed(() => {
    const status = this.status();
    return status ? (SERVICE_ORDER_STATUS_SEVERITIES[status] ?? "info") : "info";
  });
}
