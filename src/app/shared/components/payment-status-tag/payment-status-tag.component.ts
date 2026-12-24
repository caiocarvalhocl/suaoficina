import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { TagModule } from "primeng/tag";
import type { PaymentStatus } from "@core/services/payment.service";
import {
  PAYMENT_STATUS_LABELS,
  PAYMENT_STATUS_SEVERITIES,
} from "@shared/utils/payment.util";

@Component({
  selector: "app-payment-status-tag",
  standalone: true,
  imports: [TagModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<p-tag [value]="label()" [severity]="severity()"></p-tag>`,
})
export class PaymentStatusTagComponent {
  readonly status = input.required<PaymentStatus | null | undefined>();

  protected readonly label = computed(() => {
    const status = this.status();
    return status ? (PAYMENT_STATUS_LABELS[status] ?? status) : "";
  });

  protected readonly severity = computed(() => {
    const status = this.status();
    return status ? (PAYMENT_STATUS_SEVERITIES[status] ?? "info") : "info";
  });
}
