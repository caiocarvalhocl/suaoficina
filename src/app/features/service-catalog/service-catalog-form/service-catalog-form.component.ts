import { Component, OnInit, inject, signal } from "@angular/core";
import { CommonModule } from "@angular/common";
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from "@angular/forms";
import { ActivatedRoute, Router, RouterLink } from "@angular/router";
import { InputTextModule } from "primeng/inputtext";
import { InputTextareaModule } from "primeng/inputtextarea";
import { InputNumberModule } from "primeng/inputnumber";
import { ButtonModule } from "primeng/button";
import { ToastModule } from "primeng/toast";
import { SkeletonModule } from "primeng/skeleton";
import { MessageService } from "primeng/api";
import { ServiceCatalogService, ServiceCatalogItem } from "@core/services/service-catalog.service";
import { FormFieldComponent } from "@shared/components/form-field/form-field.component";
import { applyFieldErrors, describeApiError } from "@shared/utils/api-error.util";


@Component({
  selector: "app-service-catalog-form",
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, RouterLink, InputTextModule, InputTextareaModule, InputNumberModule, ButtonModule, ToastModule, SkeletonModule, FormFieldComponent],
  providers: [MessageService],
  templateUrl: "./service-catalog-form.component.html",
})
export class ServiceCatalogFormComponent implements OnInit {
  private readonly service = inject(ServiceCatalogService);
  private readonly messages = inject(MessageService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private id?: number;
  isEditing = signal(false);
  saving = signal(false);
  loading = signal(false);
  failed = signal(false);
  readonly form = new FormGroup({
    name: new FormControl("", { nonNullable: true, validators: [Validators.required, Validators.maxLength(120)] }),
    description: new FormControl("", { nonNullable: true, validators: [Validators.maxLength(255)] }),
    defaultPrice: new FormControl(0, { nonNullable: true, validators: [Validators.required, Validators.min(0.01), Validators.max(99999999.99)] }),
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
        this.form.reset({ name: item.name, description: item.description ?? "", defaultPrice: item.defaultPrice ?? 0 });
        this.loading.set(false);
      },
      error: () => {
        this.failed.set(true);
        this.loading.set(false);
      },
    });
  }

  onSubmit(): void {
    this.form.markAllAsTouched();
    if (this.form.invalid || this.saving() || this.loading() || this.failed()) return;
    const item: ServiceCatalogItem = this.form.getRawValue();
    this.saving.set(true);
    const operation = this.id === undefined ? this.service.create(item) : this.service.update(this.id, item);
    operation.subscribe({
      next: () => {
        this.messages.add({ severity: "success", summary: "Sucesso", detail: "Cadastro salvo com sucesso" });
        this.router.navigate(["/service-catalog"]);
      },
      error: err => {
        const unmatched = applyFieldErrors(this.form, err);
        this.saving.set(false);
        this.messages.add({ severity: "error", summary: "Erro", detail: describeApiError(err, "Não foi possível salvar o cadastro", unmatched) });
      },
    });
  }
}
