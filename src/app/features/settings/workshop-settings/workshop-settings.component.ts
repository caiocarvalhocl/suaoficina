import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { MunicipalityLookupComponent } from "@shared/components/municipality-lookup/municipality-lookup.component";
import { fiscalControl, FISCAL_MASKS, TAX_REGIMES, fiscalDigits } from "@shared/utils/fiscal.util";
import { TaxRegime } from "@core/services/fiscal.service";
import { Component, OnInit, inject, signal } from "@angular/core";
import { AbstractControl, FormBuilder, FormControl, ReactiveFormsModule, Validators } from "@angular/forms";
import { ButtonModule } from "primeng/button";
import { InputTextModule } from "primeng/inputtext";
import { InputMaskModule } from "primeng/inputmask";
import { DropdownModule } from "primeng/dropdown";
import { ToastModule } from "primeng/toast";
import { MessageService } from "primeng/api";
import { finalize } from "rxjs";
import { WorkshopService } from "@core/services/workshop.service";
import { BRAZILIAN_STATES, WorkshopSettings } from "@core/config/workshop";
import { FormFieldComponent } from "@shared/components/form-field/form-field.component";
import { applyFieldErrors, describeApiError } from "@shared/utils/api-error.util";
import { documentValidator } from "@shared/utils/document-validator.util";
import { documentDigits, formatDocument, isValidDocument, PHONE_MASK } from "@shared/utils/document.util";

@Component({
  selector: "app-workshop-settings",
  standalone: true,
  imports: [ReactiveFormsModule, ButtonModule, InputTextModule, InputMaskModule, DropdownModule, ToastModule, FormFieldComponent, MunicipalityLookupComponent],
  providers: [MessageService],
  templateUrl: "./workshop-settings.component.html",
})
export class WorkshopSettingsComponent implements OnInit {
  private readonly service = inject(WorkshopService);
  private readonly messages = inject(MessageService);
  private readonly fb = inject(FormBuilder).nonNullable;
  readonly states = BRAZILIAN_STATES;
  readonly phoneMask = PHONE_MASK;
  readonly loading = signal(true);
  readonly failed = signal(false);
  readonly saving = signal(false);
  readonly fiscalMasks = FISCAL_MASKS;
  readonly taxRegimes = TAX_REGIMES;
  readonly meiOptions = [{ label: "Sim", value: true }, { label: "Não", value: false }];
  readonly form = this.fb.group({
    legalName: fiscalControl("legalName"),
    stateRegistration: fiscalControl("stateRegistration"),
    municipalRegistration: fiscalControl("municipalRegistration"),
    taxRegime: fiscalControl<TaxRegime>("taxRegime"),
    mei: fiscalControl<boolean>(),
    cnae: fiscalControl("cnae"),
    serviceCode: fiscalControl("serviceCode"),
    issRate: fiscalControl<number>("issRate"),
    defaultCfop: fiscalControl("defaultCfop"),
    zipCode: fiscalControl("zipCode"),
    street: fiscalControl("street"),
    number: fiscalControl("number"),
    complement: fiscalControl("complement"),
    district: fiscalControl("district"),
    cityCode: fiscalControl("cityCode"),

    name: ["", [Validators.required, Validators.maxLength(120), Validators.pattern(/\S/)]],
    document: ["", documentValidator(() => this.original?.document)],
    phone: new FormControl<string | null>(null, Validators.maxLength(20)),
    email: ["", [Validators.email, Validators.maxLength(120)]],
    address: ["", Validators.maxLength(200)],
    city: ["", Validators.maxLength(60)],
    state: new FormControl<string | null>(null, (control: AbstractControl<string | null>) =>
      !control.value || BRAZILIAN_STATES.includes(control.value) ? null : { state: true }),
  });
  private previousState: string | null = null;
  private original: WorkshopSettings | null = null;

  constructor() {
    this.form.controls.state.valueChanges.pipe(takeUntilDestroyed()).subscribe(state => {
      if (state === this.previousState) return;
      this.previousState = state;
      this.form.controls.city.setValue("");
      this.form.controls.cityCode.setValue(null);
    });
  }

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.failed.set(false);
    this.service.get().pipe(finalize(() => this.loading.set(false))).subscribe({
      next: (settings) => this.reset(settings),
      error: () => this.failed.set(true),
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

  changed(): boolean {
    return JSON.stringify(this.payload()) !== JSON.stringify(this.original);
  }

  save(): void {
    this.form.markAllAsTouched();
    if (this.form.invalid || !this.changed() || this.saving() || this.loading() || this.failed()) return;
    this.saving.set(true);
    this.form.disable({ emitEvent: false });
    this.service.update(this.payload()).pipe(finalize(() => this.saving.set(false))).subscribe({
      next: (settings) => {
        this.form.enable({ emitEvent: false });
        this.reset(settings);
        this.messages.add({ severity: "success", summary: "Sucesso", detail: "Dados da oficina atualizados!" });
      },
      error: (error) => {
        this.form.enable({ emitEvent: false });
        const unmatched = applyFieldErrors(this.form, error);
        this.messages.add({ severity: "error", summary: "Erro", detail: describeApiError(error, "Não foi possível salvar os dados da oficina", unmatched) });
      },
    });
  }

  private reset(settings: WorkshopSettings): void {
    this.original = settings;
    this.previousState = settings.state;
    const document = settings.document ?? "";
    this.form.reset({
      legalName: settings.legalName ?? null,
      stateRegistration: settings.stateRegistration ?? null,
      municipalRegistration: settings.municipalRegistration ?? null,
      taxRegime: settings.taxRegime ?? null,
      mei: settings.mei ?? null,
      cnae: fiscalDigits(settings.cnae) || null,
      serviceCode: settings.serviceCode ?? null,
      issRate: settings.issRate ?? null,
      defaultCfop: settings.defaultCfop ?? null,
      zipCode: fiscalDigits(settings.zipCode) || null,
      street: settings.street ?? null,
      number: settings.number ?? null,
      complement: settings.complement ?? null,
      district: settings.district ?? null,
      cityCode: settings.cityCode ?? null,
      name: settings.name ?? "", document: isValidDocument(document) ? formatDocument(document) : document,
      phone: settings.phone, email: settings.email ?? "", address: settings.address ?? "",
      city: settings.city ?? "", state: settings.state,
    }, { emitEvent: false });
    this.form.controls.cityCode.updateValueAndValidity();
    this.original = this.payload();
  }

  private payload(): WorkshopSettings {
    const value = this.form.getRawValue();
    const optional = (text: string | null) => text?.trim() || null;
    return {
      legalName: optional(value.legalName),
      stateRegistration: optional(value.stateRegistration),
      municipalRegistration: optional(value.municipalRegistration),
      taxRegime: value.taxRegime,
      mei: value.mei,
      cnae: optional(value.cnae),
      serviceCode: optional(value.serviceCode),
      issRate: value.issRate,
      defaultCfop: optional(value.defaultCfop),
      zipCode: optional(value.zipCode),
      street: optional(value.street),
      number: optional(value.number),
      complement: optional(value.complement),
      district: optional(value.district),
      cityCode: optional(value.cityCode),
      name: optional(value.name), document: optional(documentDigits(value.document)),
      phone: optional(value.phone), email: optional(value.email), address: optional(value.address),
      city: optional(value.city), state: optional(value.state),
    };
  }
}

