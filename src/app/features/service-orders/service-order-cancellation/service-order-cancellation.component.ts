import {
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from "@angular/core";
import { CommonModule, DatePipe } from "@angular/common";
import { FormsModule } from "@angular/forms";
import { ButtonModule } from "primeng/button";
import { DialogModule } from "primeng/dialog";
import { InputTextareaModule } from "primeng/inputtextarea";
import { TableModule } from "primeng/table";
import { TagModule } from "primeng/tag";
import { ConfirmationService, MessageService } from "primeng/api";
import { finalize } from "rxjs";
import { FormFieldComponent } from "@shared/components/form-field/form-field.component";
import { Severity } from "@shared/types/Severity";
import {
  describeApiError,
  extractFieldErrors,
} from "@shared/utils/api-error.util";
import { PermissionService } from "../../../core/auth/permission.service";
import {
  ServiceOrder,
  ServiceOrderCancellationRequest,
  ServiceOrderCancellationRequestStatus,
  ServiceOrderService,
  ServiceOrderStatus,
} from "../../../core/services/service-order.service";

export const CANCELLATION_REASON_MAX_LENGTH = 255;

const CANCELLABLE_STATUSES: readonly ServiceOrderStatus[] = [
  "QUOTE",
  "OPEN",
  "IN_PROGRESS",
  "WAITING_PARTS",
];

const REQUEST_STATUS_LABELS: Record<
  ServiceOrderCancellationRequestStatus,
  string
> = {
  PENDING: "Pendente",
  APPROVED: "Aprovada",
  DENIED: "Negada",
};

const REQUEST_STATUS_SEVERITIES: Record<
  ServiceOrderCancellationRequestStatus,
  Severity
> = {
  PENDING: "warning",
  APPROVED: "success",
  DENIED: "danger",
};

@Component({
  selector: "app-service-order-cancellation",
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    ButtonModule,
    DialogModule,
    InputTextareaModule,
    TableModule,
    TagModule,
    DatePipe,
    FormFieldComponent,
  ],
  templateUrl: "./service-order-cancellation.component.html",
})
export class ServiceOrderCancellationComponent {
  private readonly serviceOrderService = inject(ServiceOrderService);
  private readonly messageService = inject(MessageService);
  private readonly confirmationService = inject(ConfirmationService);
  readonly permissions = inject(PermissionService);

  readonly order = input.required<ServiceOrder>();
  readonly view = input<"actions" | "history">("actions");
  readonly orderChange = output<ServiceOrder>();

  readonly history = signal<ServiceOrderCancellationRequest[]>([]);
  readonly submitting = signal(false);

  readonly reasonMaxLength = CANCELLATION_REASON_MAX_LENGTH;

  showRequestDialog = false;
  showDenyDialog = false;
  requestReason = "";
  denyReason = "";

  readonly pending = computed(
    () => this.order().cancellationRequestPending === true,
  );

  readonly cancellable = computed(() => {
    const status = this.order().status;
    return !!status && CANCELLABLE_STATUSES.includes(status);
  });

  readonly canRequest = computed(
    () =>
      this.cancellable() &&
      !this.pending() &&
      !this.permissions.can().cancelOrderDirectly &&
      this.permissions.canChangeOrder(this.order()),
  );

  readonly canDecide = computed(
    () => this.pending() && this.permissions.can().decideCancellation,
  );

  private readonly historyKey = computed(() => {
    const order = this.order();
    return [
      order.id ?? "",
      order.status ?? "",
      order.cancellationRequestPending ? "pending" : "idle",
      order.cancellationRequestedAt ?? "",
    ].join("|");
  });

  constructor() {
    effect(
      () => {
        this.historyKey();
        if (untracked(() => this.view()) !== "history") return;
        const id = untracked(() => this.order().id);
        if (id) {
          untracked(() => this.loadHistory(id));
        } else {
          untracked(() => this.history.set([]));
        }
      },
      { allowSignalWrites: true },
    );
  }

  statusLabel(status: ServiceOrderCancellationRequestStatus): string {
    return REQUEST_STATUS_LABELS[status] ?? status;
  }

  statusSeverity(status: ServiceOrderCancellationRequestStatus): Severity {
    return REQUEST_STATUS_SEVERITIES[status] ?? "info";
  }

  openRequestDialog(): void {
    this.requestReason = "";
    this.showRequestDialog = true;
  }

  openDenyDialog(): void {
    this.denyReason = "";
    this.showDenyDialog = true;
  }

  get hasRequestReason(): boolean {
    return this.requestReason.trim().length > 0;
  }

  submitRequest(): void {
    const reason = this.requestReason.trim();
    if (!reason) return;
    this.submitting.set(true);
    this.serviceOrderService
      .requestCancellation(this.order().id!, reason)
      .pipe(finalize(() => this.submitting.set(false)))
      .subscribe({
        next: (updated) => {
          this.showRequestDialog = false;
          this.orderChange.emit(updated);
          this.notifySuccess(
            "Cancelamento solicitado. Aguarde a decisão do administrador ou operador.",
          );
        },
        error: (err) =>
          this.notifyError(err, "Não foi possível solicitar o cancelamento"),
      });
  }

  confirmApprove(): void {
    this.confirmationService.confirm({
      message:
        "Aprovar o cancelamento? A OS será cancelada e as peças voltam ao estoque.",
      header: "Aprovar Cancelamento",
      icon: "pi pi-exclamation-triangle",
      acceptLabel: "Sim, cancelar a OS",
      rejectLabel: "Não",
      accept: () => this.approve(),
    });
  }

  approve(): void {
    this.submitting.set(true);
    this.serviceOrderService
      .approveCancellation(this.order().id!)
      .pipe(finalize(() => this.submitting.set(false)))
      .subscribe({
        next: (updated) => {
          this.orderChange.emit(updated);
          this.notifySuccess("Cancelamento aprovado. A OS foi cancelada.");
        },
        error: (err) =>
          this.notifyError(err, "Não foi possível aprovar o cancelamento"),
      });
  }

  deny(): void {
    const reason = this.denyReason.trim() || undefined;
    this.submitting.set(true);
    this.serviceOrderService
      .denyCancellation(this.order().id!, reason)
      .pipe(finalize(() => this.submitting.set(false)))
      .subscribe({
        next: (updated) => {
          this.showDenyDialog = false;
          this.orderChange.emit(updated);
          this.notifySuccess("Solicitação de cancelamento negada.");
        },
        error: (err) =>
          this.notifyError(err, "Não foi possível negar o cancelamento"),
      });
  }

  private loadHistory(orderId: number): void {
    this.serviceOrderService.findCancellationRequests(orderId).subscribe({
      next: (requests) => this.history.set(requests),
      error: () => this.history.set([]),
    });
  }

  private notifySuccess(detail: string): void {
    this.messageService.add({ severity: "success", summary: "Sucesso", detail });
  }

  private notifyError(
    err: { error?: unknown },
    fallback: string,
  ): void {
    this.messageService.add({
      severity: "error",
      summary: "Erro",
      detail: describeApiError(
        err,
        fallback,
        Object.values(extractFieldErrors(err)),
      ),
    });
  }
}
