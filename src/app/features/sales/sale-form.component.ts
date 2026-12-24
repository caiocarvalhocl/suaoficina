import { CommonModule } from "@angular/common";
import { Component, DestroyRef, inject, signal } from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { FormArray, FormControl, FormGroup, ReactiveFormsModule, Validators } from "@angular/forms";
import { Router, RouterLink } from "@angular/router";
import { AutoCompleteModule, AutoCompleteSelectEvent } from "primeng/autocomplete";
import { ButtonModule } from "primeng/button";
import { InputTextModule } from "primeng/inputtext";
import { InputNumberModule } from "primeng/inputnumber";
import { DropdownModule } from "primeng/dropdown";
import { InputTextareaModule } from "primeng/inputtextarea";
import { MessageService } from "primeng/api";
import { finalize, map } from "rxjs";
import { Product, ProductService } from "@core/services/product.service";
import { Client, ClientService } from "@core/services/client.service";
import { SaleRequest, SaleService } from "@core/services/sale.service";
import { NewPaymentMethod } from "@core/services/payment.service";
import { PAYMENT_METHOD_OPTIONS } from "@shared/utils/payment.util";
import { describeApiError, extractFieldErrors } from "@shared/utils/api-error.util";
import { RemoteLookup } from "@shared/utils/remote-lookup";

type SaleItemForm = FormGroup<{
  product: FormControl<Product>;
  quantity: FormControl<number>;
}>;
type PaymentForm = FormGroup<{
  method: FormControl<NewPaymentMethod>;
  amount: FormControl<number>;
}>;

@Component({
  selector: "app-sale-form",
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, RouterLink, AutoCompleteModule, ButtonModule, InputTextModule, InputNumberModule, DropdownModule, InputTextareaModule],
  templateUrl: "./sale-form.component.html",
})
export class SaleFormComponent {
  private readonly products = inject(ProductService);
  private readonly clients = inject(ClientService);
  private readonly sales = inject(SaleService);
  private readonly router = inject(Router);
  private readonly messages = inject(MessageService);
  private readonly destroyRef = inject(DestroyRef);
  private previousPayload = "";
  private idempotencyKey = "";
  readonly saving = signal(false);
  readonly scanning = signal(false);
  readonly error = signal("");
  readonly methods = PAYMENT_METHOD_OPTIONS;
  readonly productLookup = new RemoteLookup(term => this.products.search(term).pipe(
    map(items => items.filter(product => product.active !== false && product.stockQuantity > 0)),
  ));
  readonly clientLookup = new RemoteLookup(term => this.clients.search(term).pipe(
    map(items => items.filter(client => client.active !== false)),
  ));
  readonly productSearch = new FormControl<Product | string | null>(null);
  readonly barcode = new FormControl("", { nonNullable: true });
  readonly form = new FormGroup({
    client: new FormControl<Client | string | null>(null),
    customerName: new FormControl("", { nonNullable: true, validators: Validators.maxLength(120) }),
    discount: new FormControl(0, { nonNullable: true, validators: [Validators.min(0), Validators.required] }),
    notes: new FormControl("", { nonNullable: true, validators: Validators.maxLength(500) }),
    items: new FormArray<SaleItemForm>([]),
    payments: new FormArray<PaymentForm>([]),
  });

  constructor() {
    this.addPayment();
  }

  get items() { return this.form.controls.items; }
  get payments() { return this.form.controls.payments; }
  get subtotalCents(): number {
    return this.items.controls.reduce((sum, item) => sum + Math.round(item.controls.product.value.salePrice * 100) * item.controls.quantity.value, 0);
  }
  get totalCents(): number {
    return this.subtotalCents - Math.round(this.form.controls.discount.value * 100);
  }
  get differenceCents(): number {
    return this.totalCents - this.payments.controls.reduce((sum, payment) => sum + Math.round(payment.controls.amount.value * 100), 0);
  }
  get canSubmit(): boolean {
    const client = this.form.controls.client.value;
    return !this.saving() && !this.scanning() && this.form.valid && this.items.length > 0 &&
      this.payments.length > 0 && this.totalCents > 0 && this.differenceCents === 0 &&
      (client === null || (typeof client === "object" && client.id !== undefined && client.active !== false));
  }

  selectProduct(event: AutoCompleteSelectEvent): void {
    this.addProduct(event.value as Product);
    this.productSearch.reset();
  }

  addProduct(product: Product): void {
    if (this.saving()) return;
    if (product.id === undefined || product.active === false || product.stockQuantity < 1) {
      this.error.set("Produto inativo ou sem estoque disponível.");
      return;
    }
    const existing = this.items.controls.find(item => item.controls.product.value.id === product.id);
    if (existing) {
      if (existing.controls.quantity.value >= Math.min(product.stockQuantity, 1000000)) {
        this.error.set("Quantidade superior ao estoque disponível.");
        return;
      }
      existing.controls.quantity.setValue(existing.controls.quantity.value + 1);
    } else {
      this.items.push(new FormGroup({
        product: new FormControl(product, { nonNullable: true }),
        quantity: new FormControl(1, { nonNullable: true, validators: [Validators.required, Validators.min(1), Validators.max(Math.min(product.stockQuantity, 1000000)), Validators.pattern(/^\d+$/)] }),
      }));
    }
    this.error.set("");
  }

  scan(event: Event): void {
    event.preventDefault();
    const code = this.barcode.value.trim();
    if (!code || this.scanning() || this.saving()) return;
    this.scanning.set(true);
    this.products.findByBarcode(code).pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.scanning.set(false)),
    ).subscribe({
      next: product => {
        this.addProduct(product);
        this.barcode.reset();
      },
      error: error => this.error.set(describeApiError(error, "Produto não encontrado.")),
    });
  }

  addPayment(): void {
    if (this.payments.length >= 5 || this.saving()) return;
    this.payments.push(new FormGroup({
      method: new FormControl<NewPaymentMethod>("CASH", { nonNullable: true, validators: Validators.required }),
      amount: new FormControl(0, { nonNullable: true, validators: [Validators.required, Validators.min(0.01)] }),
    }));
  }

  fillRemaining(index: number): void {
    const amount = this.payments.at(index).controls.amount;
    amount.setValue(Math.max(0, Math.round(amount.value * 100) + this.differenceCents) / 100);
  }

  submit(): void {
    if (!this.canSubmit) return;
    const value = this.form.getRawValue();
    const client = typeof value.client === "object" ? value.client : null;
    const request: SaleRequest = {
      clientId: client?.id ?? null,
      customerName: client ? null : value.customerName.trim() || null,
      discountAmount: Math.round(value.discount * 100) / 100,
      notes: value.notes.trim(),
      items: value.items.map(item => ({ productId: item.product.id!, quantity: item.quantity })),
      payments: value.payments.map(payment => ({ method: payment.method, amount: Math.round(payment.amount * 100) / 100 })),
    };
    const payload = JSON.stringify(request);
    if (payload !== this.previousPayload) {
      this.idempotencyKey = crypto.randomUUID();
      this.previousPayload = payload;
    }
    this.saving.set(true);
    this.error.set("");
    this.form.disable();
    this.sales.create(request, this.idempotencyKey).pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => {
        this.saving.set(false);
        this.form.enable();
      }),
    ).subscribe({
      next: sale => {
        this.messages.add({ severity: "success", summary: "Sucesso", detail: "Venda concluída com sucesso." });
        void this.router.navigate(["/sales", sale.id]);
      },
      error: error => this.error.set(describeApiError(error, "Não foi possível finalizar a venda.", Object.values(extractFieldErrors(error)))),
    });
  }
}
