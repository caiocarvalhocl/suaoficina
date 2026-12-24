import { AccordionModule } from "primeng/accordion";
import { MunicipalityLookupComponent } from "@shared/components/municipality-lookup/municipality-lookup.component";
import { fiscalControl, fiscalDigits, fiscalValidator, FISCAL_MASKS, ICMS_INDICATORS } from "@shared/utils/fiscal.util";
import { IcmsTaxpayerIndicator } from "@core/services/fiscal.service";
import { Component, OnInit, signal } from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { CommonModule } from "@angular/common";
import { documentDigits, formatDocument, isValidCpf, isValidCnpj, isValidDocument, PHONE_MASK } from "@shared/utils/document.util";
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from "@angular/forms";
import { documentValidator } from "@shared/utils/document-validator.util";
import { ActivatedRoute, Router, RouterLink } from "@angular/router";
import { InputTextModule } from "primeng/inputtext";
import { InputMaskModule } from "primeng/inputmask";
import { InputTextareaModule } from "primeng/inputtextarea";
import { CheckboxModule } from "primeng/checkbox";
import { ButtonModule } from "primeng/button";
import { DropdownModule } from "primeng/dropdown";
import { ToastModule } from "primeng/toast";
import { MessageService } from "primeng/api";
import { ClientService, Client } from "../../../core/services/client.service";
import { FormFieldComponent } from "@shared/components/form-field/form-field.component";
import {
  applyFieldErrors,
  describeApiError,
} from "@shared/utils/api-error.util";

@Component({
  selector: "app-client-form",
  standalone: true,
  imports: [
    CommonModule,
    AccordionModule,
    MunicipalityLookupComponent,
    ReactiveFormsModule,
    RouterLink,
    InputTextModule,
    InputMaskModule,
    InputTextareaModule,
    ButtonModule,
    CheckboxModule,
    DropdownModule,
    ToastModule,
    FormFieldComponent,
  ],
  providers: [MessageService],
  templateUrl: "./client-form.component.html",
})
export class ClientFormComponent implements OnInit {
  client: Client = {
    name: "",
    documentNumber: "",
    phone: "",
    email: "",
    address: "",
    city: "",
    state: "",
    zipCode: "",
    notes: "",
  };
  isEditing = signal(false);
  saving = signal(false);
  private previousState: string | null = "";
  private originalDocument?: string;
  readonly documentType = new FormControl<"CPF" | "CNPJ">("CPF", { nonNullable: true });
  readonly fiscalMasks = FISCAL_MASKS;
  readonly icmsIndicators = ICMS_INDICATORS;
  readonly form = new FormGroup({
    stateRegistration: fiscalControl("stateRegistration"),
    icmsTaxpayerIndicator: fiscalControl<IcmsTaxpayerIndicator>("icmsTaxpayerIndicator"),
    street: fiscalControl("street"),
    number: fiscalControl("number"),
    complement: fiscalControl("complement"),
    district: fiscalControl("district"),
    cityCode: fiscalControl("cityCode"),
    name: new FormControl("", { nonNullable: true, validators: Validators.required }),
    documentNumber: new FormControl("", {
      nonNullable: true,
      validators: documentValidator(() => this.originalDocument, (value) =>
        this.documentType.value === "CPF" ? isValidCpf(value) : isValidCnpj(value)),
    }),
    phone: new FormControl("", { nonNullable: true }),
    email: new FormControl("", { nonNullable: true }),
    emailNotifications: new FormControl(true, { nonNullable: true }),
    address: new FormControl("", { nonNullable: true }),
    city: new FormControl("", { nonNullable: true }),
    state: new FormControl("", { nonNullable: true }),
    zipCode: new FormControl("", { nonNullable: true, validators: fiscalValidator("zipCode") }),
    notes: new FormControl("", { nonNullable: true }),
  });
  readonly phoneMask = PHONE_MASK;
  states = [
    { label: "AC", value: "AC" },
    { label: "AL", value: "AL" },
    { label: "AP", value: "AP" },
    { label: "AM", value: "AM" },
    { label: "BA", value: "BA" },
    { label: "CE", value: "CE" },
    { label: "DF", value: "DF" },
    { label: "ES", value: "ES" },
    { label: "GO", value: "GO" },
    { label: "MA", value: "MA" },
    { label: "MT", value: "MT" },
    { label: "MS", value: "MS" },
    { label: "MG", value: "MG" },
    { label: "PA", value: "PA" },
    { label: "PB", value: "PB" },
    { label: "PR", value: "PR" },
    { label: "PE", value: "PE" },
    { label: "PI", value: "PI" },
    { label: "RJ", value: "RJ" },
    { label: "RN", value: "RN" },
    { label: "RS", value: "RS" },
    { label: "RO", value: "RO" },
    { label: "RR", value: "RR" },
    { label: "SC", value: "SC" },
    { label: "SP", value: "SP" },
    { label: "SE", value: "SE" },
    { label: "TO", value: "TO" },
  ];

  constructor(
    private clientService: ClientService,
    private messageService: MessageService,
    private route: ActivatedRoute,
    private router: Router,
  ) {
    this.form.controls.state.valueChanges.pipe(takeUntilDestroyed()).subscribe(state => {
      if (state === this.previousState) return;
      this.previousState = state;
      this.form.controls.city.setValue("");
      this.form.controls.cityCode.setValue(null);
    });
    this.documentType.valueChanges.pipe(takeUntilDestroyed()).subscribe(() =>
      this.form.controls.documentNumber.updateValueAndValidity());
  }

  ngOnInit(): void {
    const id = this.route.snapshot.paramMap.get("id");
    if (id) {
      this.isEditing.set(true);
      this.loadClient(+id);
    }
  }

  loadClient(id: number): void {
    this.clientService.findById(id).subscribe({
      next: (client) => {
        this.client = client;
        this.previousState = client.state ?? "";
        this.originalDocument = client.documentNumber;
        const document = client.documentNumber ?? "";
        this.documentType.setValue(documentDigits(document).length > 11 ? "CNPJ" : "CPF");
        this.form.reset({
          stateRegistration: client.stateRegistration ?? null,
          icmsTaxpayerIndicator: client.icmsTaxpayerIndicator ?? null,
          street: client.street ?? null,
          number: client.number ?? null,
          complement: client.complement ?? null,
          district: client.district ?? null,
          cityCode: client.cityCode ?? null,
          name: client.name,
          documentNumber: isValidDocument(document) ? formatDocument(document) : document,
          phone: client.phone ?? "",
          email: client.email ?? "",
          emailNotifications: client.emailNotifications ?? true,
          address: client.address ?? "",
          city: client.city ?? "",
          state: client.state ?? "",
          zipCode: fiscalDigits(client.zipCode),
          notes: client.notes ?? "",
        }, { emitEvent: false });
        this.form.controls.cityCode.updateValueAndValidity();
      },
      error: () => {
        this.messageService.add({
          severity: "error",
          summary: "Erro",
          detail: "Cliente não encontrado",
        });
        this.router.navigate(["/clients"]);
      },
    });
  }

  formatDocumentInput(event: Event): void {
    const input = event.target as HTMLInputElement;
    const digits = documentDigits(input.value);
    if (!/^[A-Z0-9]{1,14}$/.test(digits)) return;
    const formatted = formatDocument(digits);
    input.value = formatted;
    this.form.controls.documentNumber.setValue(formatted);
  }

  onSubmit(): void {
    this.form.markAllAsTouched();
    if (this.form.invalid || this.saving()) return;
    this.client = { ...this.client, ...this.form.getRawValue() };
    this.saving.set(true);
    const operation = this.isEditing()
      ? this.clientService.update(this.client.id!, this.client)
      : this.clientService.create(this.client);
    operation.subscribe({
      next: () => {
        this.messageService.add({
          severity: "success",
          summary: "Sucesso",
          detail: this.isEditing()
            ? "Cliente atualizado!"
            : "Cliente cadastrado!",
        });
        setTimeout(() => this.router.navigate(["/clients"]), 1500);
      },
      error: (err) => {
        const unmatched = applyFieldErrors(this.form, err);
        this.saving.set(false);
        this.messageService.add({
          severity: "error",
          summary: "Erro",
          detail: describeApiError(
            err,
            "Não foi possível salvar o cliente",
            unmatched,
          ),
        });
      },
    });
  }
}
