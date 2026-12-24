import { CommonModule } from "@angular/common";
import { HttpErrorResponse } from "@angular/common/http";
import { Component, OnInit, inject, input, signal } from "@angular/core";
import { FormControl, ReactiveFormsModule, Validators } from "@angular/forms";
import { RouterLink } from "@angular/router";
import { ButtonModule } from "primeng/button";
import { DialogModule } from "primeng/dialog";
import { TagModule } from "primeng/tag";
import { TooltipModule } from "primeng/tooltip";
import { MessageService } from "primeng/api";
import { finalize } from "rxjs";
import { FiscalDocument, FiscalDocumentService, FiscalDocumentType, FISCAL_STATUS_LABELS, FISCAL_TYPE_LABELS, saveFiscalXml, XmlWrap } from "@core/services/fiscal-document.service";
import { ServiceOrder } from "@core/services/service-order.service";
import { describeApiError } from "@shared/utils/api-error.util";

@Component({
  selector: "app-order-fiscal-documents",
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, RouterLink, ButtonModule, DialogModule, TagModule, TooltipModule],
  templateUrl: "./order-fiscal-documents.component.html",
  styleUrls: ["./order-fiscal-documents.component.scss"],
})
export class OrderFiscalDocumentsComponent implements OnInit {
  readonly order = input.required<ServiceOrder>();
  private readonly service = inject(FiscalDocumentService);
  private readonly messages = inject(MessageService);
  readonly documents = signal<FiscalDocument[]>([]);
  readonly loading = signal(false);
  readonly failed = signal(false);
  readonly saving = signal(false);
  readonly missing = signal<string[]>([]);
  readonly cancelling = signal<FiscalDocument | null>(null);
  readonly reason = new FormControl("", { nonNullable: true, validators: [Validators.required, Validators.minLength(15), Validators.maxLength(255)] });
  readonly cancelError = signal("");
  readonly types = FISCAL_TYPE_LABELS;
  readonly statuses = FISCAL_STATUS_LABELS;
  readonly validatorUrl = "https://www.sefaz.rs.gov.br/nfe/NFE-VAL.aspx";

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.failed.set(false);
    this.service.listByOrder(this.order().id!).pipe(finalize(() => this.loading.set(false))).subscribe({
      next: documents => this.documents.set(documents),
      error: () => this.failed.set(true),
    });
  }

  disabledReason(type: FiscalDocumentType): string {
    if (!this.order().items?.some(item => item.type === (type === "NFE" ? "PART" : "SERVICE"))) return "A OS não possui itens deste tipo.";
    if (this.documents().some(doc => doc.type === type && doc.status === "AUTHORIZED_SIMULATED")) return "Já existe uma nota autorizada deste tipo.";
    return "";
  }

  emit(type: FiscalDocumentType): void {
    if (this.saving() || this.loading() || this.failed() || this.disabledReason(type)) return;
    this.saving.set(true);
    this.service.emit(this.order().id!, type).pipe(finalize(() => this.saving.set(false))).subscribe({
      next: doc => {
        this.documents.update(rows => [doc, ...rows]);
        this.notify("success", "Nota simulada emitida.");
      },
      error: err => {
        const message = describeApiError(err, "Não foi possível emitir a nota.");
        const prefix = "Dados fiscais incompletos:";
        if ((err as HttpErrorResponse).status === 400 && message.startsWith(prefix)) {
          this.missing.set(message.slice(prefix.length).split(";").map(value => value.trim()).filter(Boolean));
        } else this.notify("error", message);
      },
    });
  }

  openCancel(doc: FiscalDocument): void {
    if (this.saving() || doc.status !== "AUTHORIZED_SIMULATED") return;
    this.reason.reset();
    this.cancelError.set("");
    this.cancelling.set(doc);
  }

  cancel(): void {
    const doc = this.cancelling();
    const reason = this.reason.value.trim();
    if (!doc || this.saving() || this.reason.invalid || reason.length < 15) return;
    this.saving.set(true);
    this.service.cancel(doc.id, reason).pipe(finalize(() => this.saving.set(false))).subscribe({
      next: updated => {
        this.documents.update(rows => rows.map(row => row.id === updated.id ? updated : row));
        this.cancelling.set(null);
        this.notify("success", "Nota cancelada.");
      },
      error: err => {
        const message = describeApiError(err, "Não foi possível cancelar a nota.");
        this.cancelError.set(message);
        this.notify("error", message);
      },
    });
  }

  download(doc: FiscalDocument, wrap: XmlWrap = "none"): void {
    this.service.downloadXml(doc.id, wrap).subscribe({
      next: xml => saveFiscalXml(xml, doc.id, wrap),
      error: () => this.notify("error", "Não foi possível baixar o XML."),
    });
  }

  async copy(value: string, message = "Copiado para a área de transferência."): Promise<boolean> {
    try {
      await navigator.clipboard.writeText(value);
      this.notify("success", message);
      return true;
    } catch {
      this.notify("error", "Não foi possível copiar.");
      return false;
    }
  }

  copyXml(doc: FiscalDocument, batch = false): void {
    this.service.downloadXml(doc.id, batch ? "batch" : "none").subscribe({
      next: async xml => {
        const copied = await this.copy(xml, batch ? "XML do lote copiado. Cole no validador." : "XML copiado.");
        if (batch && copied) {
          const link = document.createElement("a");
          link.href = this.validatorUrl;
          link.target = "_blank";
          link.rel = "noopener noreferrer";
          link.click();
        }
      },
      error: () => this.notify("error", "Não foi possível carregar o XML."),
    });
  }

  private notify(severity: "success" | "error", detail: string): void {
    this.messages.add({ severity, summary: severity === "success" ? "Sucesso" : "Erro", detail });
  }
}

