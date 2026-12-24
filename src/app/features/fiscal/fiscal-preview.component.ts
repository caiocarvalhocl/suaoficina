import { CommonModule } from "@angular/common";
import { Component, OnInit, computed, inject, signal } from "@angular/core";
import { ActivatedRoute, RouterLink } from "@angular/router";
import { ButtonModule } from "primeng/button";
import { Observable, finalize, map, switchMap } from "rxjs";
import { SaleService } from "@core/services/sale.service";
import { FiscalDocument, FiscalDocumentSummary, FiscalDocumentService, FISCAL_TYPE_LABELS, FISCAL_STATUS_LABELS } from "@core/services/fiscal-document.service";
import { formatDocument } from "@shared/utils/document.util";
import { FiscalXmlPreview, parseFiscalXml } from "@shared/utils/fiscal-xml.util";

@Component({
  selector: "app-fiscal-preview",
  standalone: true,
  imports: [CommonModule, RouterLink, ButtonModule],
  templateUrl: "./fiscal-preview.component.html",
  styleUrl: "./fiscal-preview.component.scss",
})
export class FiscalPreviewComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly service = inject(FiscalDocumentService);
  private readonly sales = inject(SaleService);
  readonly isSale = this.route.snapshot.data["sale"] === true;
  readonly orderId = Number(this.route.snapshot.paramMap.get("id"));
  readonly documentId = Number(this.route.snapshot.paramMap.get("documentId"));
  readonly fiscal = signal<(FiscalDocumentSummary & Partial<FiscalDocument>) | null>(null);
  readonly preview = signal<FiscalXmlPreview | null>(null);
  readonly loading = signal(true);
  readonly error = signal(false);
  readonly types = FISCAL_TYPE_LABELS;
  readonly statuses = FISCAL_STATUS_LABELS;
  readonly formatDocument = formatDocument;
  readonly key = computed(() => this.preview()?.key.match(/.{1,4}/g)?.join(" ") ?? "");

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.error.set(false);
    this.preview.set(null);
    this.fiscal.set(null);
    this.loading.set(true);
    if (!Number.isSafeInteger(this.orderId) || this.orderId <= 0 || !Number.isSafeInteger(this.documentId) || this.documentId <= 0) {
      this.error.set(true);
      this.loading.set(false);
      return;
    }
    const documents: Observable<FiscalDocumentSummary[]> = this.isSale
      ? this.sales.findById(this.orderId).pipe(map(sale => sale.fiscalDocuments ?? []))
      : this.service.listByOrder(this.orderId);
    documents.pipe(
      switchMap(documents => {
        const doc = documents.find(row => row.id === this.documentId);
        if (!doc) throw new Error("Nota fiscal não encontrada");
        return this.service.downloadXml(doc.id, "none").pipe(map(xml => {
          const preview = parseFiscalXml(xml);
          if (preview.type !== doc.type) throw new Error("XML fiscal inválido");
          return { doc, preview };
        }));
      }),
      finalize(() => this.loading.set(false)),
    ).subscribe({
      next: ({ doc, preview }) => {
        this.fiscal.set(doc);
        this.preview.set(preview);
      },
      error: () => this.error.set(true),
    });
  }

  print(): void {
    if (this.preview()) window.print();
  }
}
