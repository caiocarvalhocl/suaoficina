import { CommonModule } from "@angular/common";
import { Component, DestroyRef, OnInit, inject, signal } from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from "@angular/forms";
import { ActivatedRoute, Router, RouterLink } from "@angular/router";
import { Payable, PayableService } from "@core/services/payable.service";
import { NewPaymentMethod } from "@core/services/payment.service";
import { Supplier, SupplierService } from "@core/services/supplier.service";
import { applyFieldErrors, describeApiError, extractFieldErrors } from "@shared/utils/api-error.util";
import { PAYMENT_METHOD_LABELS, PAYMENT_METHOD_OPTIONS } from "@shared/utils/payment.util";
import { todayInBrasilia, toIsoDate } from "@shared/utils/revenue-period.util";
import { ButtonModule } from "primeng/button";
import { DialogModule } from "primeng/dialog";
import { InputTextModule } from "primeng/inputtext";
import { InputTextareaModule } from "primeng/inputtextarea";
import { SkeletonModule } from "primeng/skeleton";
import { Observable } from "rxjs";

@Component({
  selector: "app-payable-form",
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, RouterLink, ButtonModule, DialogModule, InputTextModule, InputTextareaModule, SkeletonModule],
  templateUrl: "./payable-form.component.html",
})
export class PayableFormComponent implements OnInit {
  private readonly service = inject(PayableService);
  private readonly supplierService = inject(SupplierService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  readonly item = signal<Payable | null>(null);
  readonly suppliers = signal<Supplier[]>([]);
  readonly supplierError = signal(false);
  readonly loading = signal(false);
  readonly failed = signal(false);
  readonly saving = signal(false);
  readonly error = signal("");
  readonly dialogError = signal("");
  readonly methodOptions = PAYMENT_METHOD_OPTIONS;
  readonly methodLabels = PAYMENT_METHOD_LABELS;
  readonly savedSupplierMissing = signal(false);
  readonly id = this.route.snapshot.paramMap.get("id");
  paymentVisible = false;
  cancelVisible = false;
  readonly form = new FormGroup({
    description: new FormControl("", { nonNullable: true, validators: [Validators.required, Validators.maxLength(160), Validators.pattern(/.*\S.*/)] }),
    supplierId: new FormControl<number | null>(null),
    amount: new FormControl(0, { nonNullable: true, validators: [Validators.required, Validators.min(0.01), Validators.max(99999999.99)] }),
    dueDate: new FormControl(toIsoDate(todayInBrasilia()), { nonNullable: true, validators: Validators.required }),
    invoiceNumber: new FormControl("", { nonNullable: true, validators: Validators.maxLength(60) }),
    notes: new FormControl("", { nonNullable: true, validators: Validators.maxLength(500) }),
  });
  readonly payment = new FormGroup({
    paidAt: new FormControl("", { nonNullable: true, validators: Validators.required }),
    paidAmount: new FormControl(0, { nonNullable: true, validators: [Validators.required, Validators.min(0.01), Validators.max(99999999.99)] }),
    paymentMethod: new FormControl<NewPaymentMethod>("PIX", { nonNullable: true, validators: Validators.required }),
  });
  readonly reason = new FormControl("", { nonNullable: true, validators: Validators.maxLength(500) });

  ngOnInit(): void {
    this.supplierService.findAllActive().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: suppliers => {
        this.suppliers.set(suppliers);
        this.checkSavedSupplier();
      },
      error: () => this.supplierError.set(true),
    });
    if (this.id !== null) this.load();
  }

  load(): void {
    this.loading.set(true);
    this.failed.set(false);
    this.error.set("");
    this.service.findById(Number(this.id)).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: item => {
        this.item.set(item);
        this.form.reset({ ...item, notes: item.notes ?? "", invoiceNumber: item.invoiceNumber ?? "" });
        this.checkSavedSupplier();
        if (item.status !== "OPEN") this.form.disable();
        this.loading.set(false);
      },
      error: error => {
        this.failed.set(true);
        this.loading.set(false);
        this.error.set(describeApiError(error, "Não foi possível carregar a conta."));
      },
    });
  }

  save(): void {
    this.form.markAllAsTouched();
    if (this.form.invalid || this.form.disabled || this.loading() || this.failed() || this.saving()) return;
    const value = this.form.getRawValue();
    const request = this.id === null ? this.service.create(value) : this.service.update(Number(this.id), value);
    this.saving.set(true);
    this.error.set("");
    request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => { this.saving.set(false); this.router.navigate(["/payables"]); },
      error: error => {
        this.saving.set(false);
        applyFieldErrors(this.form, error);
        this.error.set(describeApiError(error, "Não foi possível salvar a conta.", Object.values(extractFieldErrors(error))));
      },
    });
  }

  now(): string {
    return new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }).format(new Date()).replace(" ", "T");
  }

  private checkSavedSupplier(): void {
    const id = this.item()?.supplierId;
    this.savedSupplierMissing.set(id !== null && id !== undefined && !this.suppliers().some(supplier => supplier.id === id));
  }

  openPayment(): void {
    const item = this.item();
    if (item?.status !== "OPEN") return;
    this.payment.reset({ paidAt: this.now(), paidAmount: item.amount, paymentMethod: "PIX" });
    this.dialogError.set("");
    this.paymentVisible = true;
  }

  openCancel(): void {
    this.reason.reset();
    this.dialogError.set("");
    this.cancelVisible = true;
  }

  pay(): void {
    const item = this.item();
    this.payment.markAllAsTouched();
    if (item?.status !== "OPEN" || this.saving() || this.payment.invalid) return;
    const value = this.payment.getRawValue();
    if (value.paidAt > this.now()) {
      this.dialogError.set("A data do pagamento não pode ser futura.");
      return;
    }
    this.transition(this.service.pay(item.id, value));
  }

  cancel(): void {
    const item = this.item();
    if (item?.status !== "OPEN" || this.saving() || this.reason.invalid) return;
    this.transition(this.service.cancel(item.id, this.reason.value));
  }

  private transition(request: Observable<Payable>): void {
    this.saving.set(true);
    this.dialogError.set("");
    request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: item => {
        this.saving.set(false);
        this.item.set(item);
        this.form.disable();
        this.paymentVisible = false;
        this.cancelVisible = false;
        this.load();
      },
      error: error => {
        this.saving.set(false);
        this.dialogError.set(describeApiError(error, "Não foi possível concluir a operação.", Object.values(extractFieldErrors(error))));
      },
    });
  }
}
