import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  input,
  signal,
} from "@angular/core";
import { CurrencyPipe, DatePipe } from "@angular/common";
import { RouterLink } from "@angular/router";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import {
  AbstractControl,
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  ValidationErrors,
  ValidatorFn,
  Validators,
} from "@angular/forms";
import { finalize, Observable } from "rxjs";
import { ButtonModule } from "primeng/button";
import { DialogModule } from "primeng/dialog";
import { DropdownModule } from "primeng/dropdown";
import { InputNumberModule } from "primeng/inputnumber";
import { InputTextModule } from "primeng/inputtext";
import { InputTextareaModule } from "primeng/inputtextarea";
import { TableModule } from "primeng/table";
import { TagModule } from "primeng/tag";
import { MessageService } from "primeng/api";
import { PermissionService } from "@core/auth/permission.service";
import {
  Payment,
  NewPaymentMethod,
  PaymentMethod,
  PaymentReversalRequest,
  PaymentService,
} from "@core/services/payment.service";
import {
  ServiceOrder,
  ServiceOrderService,
} from "@core/services/service-order.service";
import { FormFieldComponent } from "@shared/components/form-field/form-field.component";
import { PaymentStatusTagComponent } from "@shared/components/payment-status-tag/payment-status-tag.component";
import {
  PAYMENT_METHOD_LABELS,
  PAYMENT_METHOD_OPTIONS,
  acceptsPayments,
} from "@shared/utils/payment.util";
import { applyFieldErrors, describeApiError } from "@shared/utils/api-error.util";

export const REVERSAL_REASON_MAX_LENGTH = 255;
export const MIN_PAYMENT_AMOUNT = 0.01;

const ORDER_COMPLETED = "COMPLETED";

const notBlank: ValidatorFn = (control: AbstractControl): ValidationErrors | null =>
  typeof control.value === "string" && control.value.trim() === ""
    ? { required: true }
    : null;

const toLocalDateTimeInput = (date: Date): string => {
  const pad = (value: number): string => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

@Component({
  selector: "app-service-order-payments",
  standalone: true,
  imports: [
    RouterLink,
    ReactiveFormsModule,
    CurrencyPipe,
    DatePipe,
    ButtonModule,
    DialogModule,
    DropdownModule,
    InputNumberModule,
    InputTextModule,
    InputTextareaModule,
    TableModule,
    TagModule,
    FormFieldComponent,
    PaymentStatusTagComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: "./service-order-payments.component.html",
  styleUrl: "./service-order-payments.component.scss",
})
export class ServiceOrderPaymentsComponent implements OnInit {
  private readonly paymentService = inject(PaymentService);
  private readonly serviceOrderService = inject(ServiceOrderService);
  private readonly permissions = inject(PermissionService);
  private readonly messageService = inject(MessageService);
  private readonly destroyRef = inject(DestroyRef);
  private idempotencyKey = "";

  readonly order = input.required<ServiceOrder>();

  private readonly refreshedOrder = signal<{ source: ServiceOrder; value: ServiceOrder } | null>(null);
  readonly history = signal<PaymentReversalRequest[]>([]);
  readonly denial = signal<PaymentReversalRequest | null>(null);
  readonly payments = signal<Payment[]>([]);
  readonly loading = signal(false);
  readonly loadFailed = signal(false);
  readonly saving = signal(false);
  readonly reversing = signal(false);

  readonly showRegisterDialog = signal(false);
  readonly showReverseDialog = signal(false);
  readonly paymentToReverse = signal<Payment | null>(null);
  maxPaidAt = "";

  readonly methodOptions = PAYMENT_METHOD_OPTIONS;
  readonly reasonMaxLength = REVERSAL_REASON_MAX_LENGTH;

  readonly current = computed(() => {
    const refreshed = this.refreshedOrder();
    const order = this.order();
    return refreshed?.source === order ? refreshed.value : order;
  });

  readonly canManage = computed(() => this.permissions.can().registerPayments);

  readonly remaining = computed(() => this.current().remainingAmount ?? 0);

  readonly isCompleted = computed(() => this.current().status === ORDER_COMPLETED);

  readonly eligible = computed(() => acceptsPayments(this.current()));
  readonly canRegister = computed(
    () => this.canManage() && this.eligible() && this.remaining() > 0,
  );

  readonly canReverse = computed(() => this.permissions.can().reversePaymentsDirectly && this.eligible());
  readonly canRequest = computed(() => this.permissions.can().requestPaymentReversal && this.eligible());
  readonly canDecide = computed(() => this.permissions.can().decidePaymentReversal);

  pendingRequest(payment: Payment): PaymentReversalRequest | undefined {
    if (!payment.reversalRequestPending) return undefined;
    return this.history().find(request => request.paymentId === payment.id && request.status === "PENDING");
  }

  openDenyDialog(request: PaymentReversalRequest): void {
    if (!this.canDecide() || this.reversing()) return;
    this.paymentToReverse.set(null);
    this.denial.set(request);
    this.reverseForm.controls.reason.setValidators(Validators.maxLength(REVERSAL_REASON_MAX_LENGTH));
    this.reverseForm.reset({ reason: "" });
    this.showReverseDialog.set(true);
  }

  approve(request: PaymentReversalRequest): void {
    if (!this.canDecide() || this.reversing()) return;
    this.submitDecision(this.paymentService.approve(request.id), "Estorno aprovado");
  }

  private submitDecision(operation: Observable<Payment | PaymentReversalRequest>, message: string): void {
    this.reversing.set(true);
    operation.pipe(finalize(() => this.reversing.set(false)), takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.showReverseDialog.set(false);
        this.denial.set(null);
        this.paymentToReverse.set(null);
        this.notify("success", message);
        this.refresh();
      },
      error: err => this.notify("error", describeApiError(err, "Não foi possível concluir o estorno")),
    });
  }

  readonly registerForm = new FormGroup({
    amount: new FormControl<number | null>(null, [
      Validators.required,
      Validators.min(MIN_PAYMENT_AMOUNT),
      (control) =>
        control.value !== null &&
        Math.round(control.value * 100) > Math.round(this.remaining() * 100)
          ? { max: { max: this.remaining(), actual: control.value } }
          : null,
    ]),
    method: new FormControl<NewPaymentMethod | null>(null, Validators.required),
    paidAt: new FormControl<string>("", { nonNullable: true }),
  });

  readonly reverseForm = new FormGroup({
    reason: new FormControl<string>("", {
      nonNullable: true,
      validators: [
        Validators.required,
        notBlank,
        Validators.maxLength(REVERSAL_REASON_MAX_LENGTH),
      ],
    }),
  });

  ngOnInit(): void {
    if (this.canManage()) this.loadPayments();
  }

  methodLabel(method: PaymentMethod): string {
    return PAYMENT_METHOD_LABELS[method] ?? method;
  }

  amountError(): string | null {
    const control = this.registerForm.controls.amount;
    if (!control.touched || !control.errors) return null;
    if (control.errors["required"]) return "Informe o valor";
    if (control.errors["min"]) return "O valor deve ser maior que zero";
    if (control.errors["max"]) return "O valor não pode ser maior que o restante da OS";
    return null;
  }

  methodError(): string | null {
    const control = this.registerForm.controls.method;
    return control.touched && control.errors?.["required"]
      ? "Informe a forma de pagamento"
      : null;
  }

  reasonError(): string | null {
    const control = this.reverseForm.controls.reason;
    if (!control.touched || !control.errors) return null;
    if (control.errors["required"]) return "Informe o motivo do estorno";
    return `O motivo deve ter no máximo ${REVERSAL_REASON_MAX_LENGTH} caracteres`;
  }

  openRegisterDialog(): void {
    if (this.saving()) return;
    this.idempotencyKey = crypto.randomUUID();
    this.registerForm.reset({
      amount: this.remaining(),
      method: null,
      paidAt: "",
    });
    this.maxPaidAt = toLocalDateTimeInput(new Date());
    this.showRegisterDialog.set(true);
  }

  register(): void {
    if (this.saving() || !this.showRegisterDialog() || !this.eligible() || !this.canManage()) return;
    this.registerForm.markAllAsTouched();
    Object.values(this.registerForm.controls).forEach((control) =>
      control.updateValueAndValidity(),
    );
    if (this.registerForm.invalid || !this.methodOptions.some(option => option.value === this.registerForm.controls.method.value)) return;

    const { amount, method, paidAt } = this.registerForm.getRawValue();
    this.saving.set(true);
    this.paymentService
      .register(this.order().id!, {
        amount: amount!,
        method: method!,
        ...(paidAt ? { paidAt: `${paidAt}:00` } : {}),
      }, this.idempotencyKey)
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: () => {
          this.showRegisterDialog.set(false);
          this.notify("success", "Pagamento registrado");
          this.refresh();
        },
        error: (err) => {
          const unmatched = applyFieldErrors(this.registerForm, err);
          this.notify(
            "error",
            describeApiError(err, "Não foi possível registrar o pagamento", unmatched),
          );
        },
      });
  }

  openReverseDialog(payment: Payment): void {
    if (payment.reversed || payment.reversalRequestPending || (!this.canReverse() && !this.canRequest())) return;
    this.denial.set(null);
    this.reverseForm.controls.reason.setValidators([Validators.required, notBlank, Validators.maxLength(REVERSAL_REASON_MAX_LENGTH)]);
    this.paymentToReverse.set(payment);
    this.reverseForm.reset({ reason: "" });
    this.showReverseDialog.set(true);
  }

  reverse(): void {
    if (!this.showReverseDialog()) return;
    this.reverseForm.markAllAsTouched();
    this.reverseForm.controls.reason.updateValueAndValidity();
    const reason = this.reverseForm.controls.reason.value.trim();
    const denial = this.denial();
    if (denial) {
      if (this.canDecide() && !this.reversing() && !this.reverseForm.invalid) {
        this.submitDecision(this.paymentService.deny(denial.id, reason), "Solicitação de estorno recusada");
      }
      return;
    }
    const payment = this.paymentToReverse();
    if (this.reverseForm.invalid || !payment || this.reversing()) return;

    if (this.canRequest()) {
      this.submitDecision(this.paymentService.requestReversal(this.order().id!, payment.id, reason), "Estorno solicitado. Aguarde a aprovação do administrador.");
      return;
    }
    if (!this.canReverse()) return;
    this.reversing.set(true);
    this.paymentService
      .reverse(this.order().id!, payment.id, this.reverseForm.controls.reason.value.trim())
      .pipe(finalize(() => this.reversing.set(false)))
      .subscribe({
        next: () => {
          this.showReverseDialog.set(false);
          this.paymentToReverse.set(null);
          this.notify("success", "Pagamento estornado");
          this.refresh();
        },
        error: (err) => {
          const unmatched = applyFieldErrors(this.reverseForm, err);
          this.notify(
            "error",
            describeApiError(err, "Não foi possível estornar o pagamento", unmatched),
          );
        },
      });
  }

  private refresh(): void {
    this.loadPayments();
    const source = this.order();
    this.serviceOrderService
      .findById(this.order().id!)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (order) => this.refreshedOrder.set({ source, value: order }),
        error: (err) =>
          this.notify(
            "error",
            describeApiError(err, "Não foi possível atualizar os valores da OS"),
          ),
      });
  }

  private loadPayments(): void {
    this.paymentService.listByOrder(this.order().id!).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: requests => this.history.set(requests),
      error: err => this.notify("error", describeApiError(err, "Não foi possível carregar o histórico de estornos")),
    });
    this.loading.set(true);
    this.loadFailed.set(false);
    this.paymentService
      .findByOrder(this.order().id!)
      .pipe(
        finalize(() => this.loading.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (payments) => this.payments.set(payments),
        error: (err) => {
          this.loadFailed.set(true);
          this.notify(
            "error",
            describeApiError(err, "Não foi possível carregar os pagamentos"),
          );
        },
      });
  }

  private notify(severity: "success" | "error", detail: string): void {
    this.messageService.add({
      severity,
      summary: severity === "success" ? "Sucesso" : "Erro",
      detail,
    });
  }
}
