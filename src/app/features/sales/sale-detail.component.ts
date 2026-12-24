import { CommonModule } from "@angular/common";
import { Component, DestroyRef, OnInit, inject, signal } from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { FormControl, ReactiveFormsModule, Validators } from "@angular/forms";
import { ActivatedRoute, RouterLink } from "@angular/router";
import { ButtonModule } from "primeng/button";
import { DialogModule } from "primeng/dialog";
import { InputTextareaModule } from "primeng/inputtextarea";
import { TagModule } from "primeng/tag";
import { TooltipModule } from "primeng/tooltip";
import { FiscalDocumentService, FiscalDocumentSummary, FISCAL_STATUS_LABELS, saveFiscalXml } from "@core/services/fiscal-document.service";
import { MessageService } from "primeng/api";
import { finalize } from "rxjs";
import { Sale, SaleService, SALE_STATUS_LABELS } from "@core/services/sale.service";
import { PermissionService } from "@core/auth/permission.service";
import { WorkshopService } from "@core/services/workshop.service";
import { WORKSHOP, WorkshopIdentity } from "@core/config/workshop";
import { PrintService } from "@core/services/print.service";
import { PAYMENT_METHOD_LABELS } from "@shared/utils/payment.util";
import { describeApiError } from "@shared/utils/api-error.util";
import { isPositiveRouteId } from "@shared/utils/route-id.util";

@Component({
  selector: "app-sale-detail",
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, RouterLink, ButtonModule, DialogModule, InputTextareaModule, TagModule, TooltipModule],
  templateUrl: "./sale-detail.component.html",
  styleUrl: "./sale-detail.component.scss",
})
export class SaleDetailComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly service = inject(SaleService);
  private readonly messages = inject(MessageService);
  private readonly permissions = inject(PermissionService);
  private readonly workshopService = inject(WorkshopService);
  private readonly destroyRef = inject(DestroyRef);
  readonly printer = inject(PrintService);
  readonly workshop = signal<WorkshopIdentity>(WORKSHOP);
  readonly sale = signal<Sale | null>(null);
  readonly loading = signal(false);
  readonly saving = signal(false);
  readonly error = signal("");
  readonly cancelError = signal("");
  readonly labels = SALE_STATUS_LABELS;
  readonly methodLabels = PAYMENT_METHOD_LABELS;
  readonly reason = new FormControl("", { nonNullable: true, validators: [Validators.required, Validators.minLength(3), Validators.maxLength(255)] });
  cancelVisible = false;
  private readonly fiscalService = inject(FiscalDocumentService);
  readonly fiscalStatuses = FISCAL_STATUS_LABELS;
  readonly fiscalSaving = signal(false);
  readonly fiscalError = signal("");
  readonly fiscalReason = new FormControl("", { nonNullable: true, validators: [Validators.required, Validators.minLength(15), Validators.maxLength(255)] });
  readonly cancellingNote = signal<FiscalDocumentSummary | null>(null);
  emitVisible = false;

  get canManageFiscal(): boolean {
    return this.permissions.role() === "ADMIN" && this.sale()?.status === "COMPLETED";
  }

  get fiscalDisabledReason(): string {
    if (!this.sale()?.clientId) return "Informe um cliente com CPF ou CNPJ na venda";
    if (this.sale()?.fiscalDocuments?.some(doc => doc.status === "AUTHORIZED_SIMULATED")) return "Já existe uma nota autorizada para esta venda. Cancele-a antes de emitir outra";
    return "";
  }

  openEmit(): void {
    if (!this.canManageFiscal || this.fiscalDisabledReason || this.fiscalSaving()) return;
    this.fiscalError.set("");
    this.emitVisible = true;
  }

  emitFiscal(): void {
    const sale = this.sale();
    if (!sale || !this.canManageFiscal || this.fiscalDisabledReason || this.fiscalSaving()) return;
    this.fiscalSaving.set(true);
    this.fiscalError.set("");
    this.fiscalService.emitForSale(sale.id).pipe(takeUntilDestroyed(this.destroyRef), finalize(() => this.fiscalSaving.set(false))).subscribe({
      next: doc => {
        this.sale.update(current => current ? { ...current, fiscalDocuments: [doc, ...(current.fiscalDocuments ?? [])] } : current);
        this.emitVisible = false;
        this.messages.add({ severity: "success", summary: "Sucesso", detail: "Nota simulada emitida." });
      },
      error: error => {
        this.emitVisible = false;
        this.fiscalError.set(describeApiError(error, "Não foi possível emitir a nota."));
      },
    });
  }

  openFiscalCancel(doc: FiscalDocumentSummary): void {
    if (!this.canManageFiscal || this.fiscalSaving() || doc.status !== "AUTHORIZED_SIMULATED") return;
    this.fiscalReason.reset();
    this.fiscalError.set("");
    this.cancellingNote.set(doc);
  }

  cancelFiscal(): void {
    const doc = this.cancellingNote();
    const reason = this.fiscalReason.value.trim();
    if (!doc || !this.canManageFiscal || this.fiscalSaving() || this.fiscalReason.invalid || reason.length < 15) return;
    this.fiscalSaving.set(true);
    this.fiscalError.set("");
    this.fiscalService.cancel(doc.id, reason).pipe(takeUntilDestroyed(this.destroyRef), finalize(() => this.fiscalSaving.set(false))).subscribe({
      next: updated => {
        this.sale.update(current => current ? { ...current, fiscalDocuments: current.fiscalDocuments?.map(row => row.id === updated.id ? updated : row) } : current);
        this.cancellingNote.set(null);
        this.messages.add({ severity: "success", summary: "Sucesso", detail: "Nota cancelada." });
      },
      error: error => this.fiscalError.set(describeApiError(error, "Não foi possível cancelar a nota.")),
    });
  }

  downloadFiscal(doc: FiscalDocumentSummary): void {
    if (!this.canManageFiscal) return;
    this.fiscalService.downloadXml(doc.id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: xml => saveFiscalXml(xml, doc.id),
      error: error => this.fiscalError.set(describeApiError(error, "Não foi possível baixar o XML.")),
    });
  }

  get canCancel(): boolean {
    return this.permissions.role() === "ADMIN" && this.sale()?.status === "COMPLETED";
  }

  ngOnInit(): void {
    this.workshopService.get().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: workshop => this.workshop.set(workshop),
      error: () => this.workshop.set(WORKSHOP),
    });
    this.load();
  }

  load(): void {
    const id = this.route.snapshot.paramMap.get("id");
    if (!isPositiveRouteId(id)) {
      this.error.set("Venda não encontrada.");
      return;
    }
    this.loading.set(true);
    this.error.set("");
    this.service.findById(Number(id)).pipe(takeUntilDestroyed(this.destroyRef), finalize(() => this.loading.set(false))).subscribe({
      next: sale => this.sale.set(sale),
      error: error => this.error.set(describeApiError(error, "Não foi possível carregar a venda.")),
    });
  }

  openCancel(): void {
    if (!this.canCancel) return;
    this.reason.reset();
    this.cancelError.set("");
    this.cancelVisible = true;
  }

  cancel(): void {
    const sale = this.sale();
    const reason = this.reason.value.trim();
    if (!sale || !this.canCancel || this.reason.invalid || reason.length < 3 || this.saving()) return;
    this.saving.set(true);
    this.cancelError.set("");
    this.service.cancel(sale.id, reason).pipe(takeUntilDestroyed(this.destroyRef), finalize(() => this.saving.set(false))).subscribe({
      next: result => {
        this.sale.set(result);
        this.cancelVisible = false;
        this.messages.add({ severity: "success", summary: "Sucesso", detail: "Venda cancelada com sucesso." });
      },
      error: error => this.cancelError.set(describeApiError(error, "Não foi possível cancelar a venda.")),
    });
  }
}
