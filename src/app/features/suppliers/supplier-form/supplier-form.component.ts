import { Component, OnInit, inject, signal } from "@angular/core";
import { CommonModule } from "@angular/common";
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from "@angular/forms";
import { ActivatedRoute, Router, RouterLink } from "@angular/router";
import { InputTextModule } from "primeng/inputtext";
import { InputTextareaModule } from "primeng/inputtextarea";
import { InputMaskModule } from "primeng/inputmask";
import { ButtonModule } from "primeng/button";
import { ToastModule } from "primeng/toast";
import { SkeletonModule } from "primeng/skeleton";
import { MessageService } from "primeng/api";
import { SupplierService, Supplier } from "@core/services/supplier.service";
import { FormFieldComponent } from "@shared/components/form-field/form-field.component";
import { applyFieldErrors, describeApiError } from "@shared/utils/api-error.util";
import { documentDigits, formatDocument, PHONE_MASK } from "@shared/utils/document.util";
import { documentValidator } from "@shared/utils/document-validator.util";

@Component({
  selector: "app-supplier-form",
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, RouterLink, InputTextModule, InputTextareaModule, InputMaskModule, ButtonModule, ToastModule, SkeletonModule, FormFieldComponent],
  providers: [MessageService],
  templateUrl: "./supplier-form.component.html",
})
export class SupplierFormComponent implements OnInit {
  private readonly service = inject(SupplierService);
  private readonly messages = inject(MessageService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private id?: number;
  isEditing = signal(false);
  saving = signal(false);
  loading = signal(false);
  failed = signal(false);
  readonly phoneMask = PHONE_MASK;
  readonly form = new FormGroup({
    name: new FormControl("", { nonNullable: true, validators: [Validators.required, Validators.maxLength(120)] }),
    document: new FormControl("", { nonNullable: true, validators: [Validators.maxLength(18), documentValidator()] }),
    phone: new FormControl("", { nonNullable: true, validators: [Validators.maxLength(20)] }),
    email: new FormControl("", { nonNullable: true, validators: [Validators.maxLength(150), Validators.email] }),
    notes: new FormControl("", { nonNullable: true, validators: [Validators.maxLength(500)] }),
  });

  ngOnInit(): void {
    const id = this.route.snapshot.paramMap.get("id");
    if (id) {
      this.id = Number(id);
      this.isEditing.set(true);
      this.load();
    }
  }

  load(): void {
    if (this.id === undefined) return;
    this.loading.set(true);
    this.failed.set(false);
    this.service.findById(this.id).subscribe({
      next: item => {
        this.form.reset({ name: item.name, document: formatDocument(item.document ?? ""), phone: item.phone ?? "", email: item.email ?? "", notes: item.notes ?? "" });
        this.loading.set(false);
      },
      error: () => {
        this.failed.set(true);
        this.loading.set(false);
      },
    });
  }

  formatDocumentInput(event: Event): void {
    const input = event.target as HTMLInputElement;
    const digits = documentDigits(input.value);
    if (!/^[A-Z0-9]{1,14}$/.test(digits)) return;
    const formatted = formatDocument(digits);
    input.value = formatted;
    this.form.controls.document.setValue(formatted);
  }

  onSubmit(): void {
    this.form.markAllAsTouched();
    if (this.form.invalid || this.saving() || this.loading() || this.failed()) return;
    const item: Supplier = this.form.getRawValue();
    this.saving.set(true);
    const operation = this.id === undefined ? this.service.create(item) : this.service.update(this.id, item);
    operation.subscribe({
      next: () => {
        this.messages.add({ severity: "success", summary: "Sucesso", detail: "Cadastro salvo com sucesso" });
        this.router.navigate(["/suppliers"]);
      },
      error: err => {
        const unmatched = applyFieldErrors(this.form, err);
        this.saving.set(false);
        this.messages.add({ severity: "error", summary: "Erro", detail: describeApiError(err, "Não foi possível salvar o cadastro", unmatched) });
      },
    });
  }
}
