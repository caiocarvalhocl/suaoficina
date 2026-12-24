import { SaleService } from "@core/services/sale.service";
import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { RouterTestingHarness } from "@angular/router/testing";
import { of, throwError } from "rxjs";
import { FiscalDocument, FiscalDocumentService } from "@core/services/fiscal-document.service";
import { FiscalPreviewComponent } from "./fiscal-preview.component";

describe("FiscalPreviewComponent", () => {
  const doc: FiscalDocument = { id: 3, type: "NFE", status: "AUTHORIZED_SIMULATED", environment: "SIMULACAO", series: 1, number: 2, accessKey: "12345678", protocol: "999", issuedAt: "2026-01-01", total: 20 };
  const xml = `<NFe><infNFe Id="NFe12345678"><ide><serie>1</serie><nNF>2</nNF><dhEmi>2026-01-01</dhEmi></ide>
    <emit><xNome>Oficina arquivada</xNome></emit><dest><xNome>Cliente arquivado</xNome><enderDest><xLgr>Rua antiga</xLgr></enderDest></dest>
    <det><prod><xProd>Filtro</xProd><qCom>1</qCom><vUnCom>15</vUnCom><vProd>15</vProd></prod></det>
    <total><ICMSTot><vNF>15</vNF></ICMSTot></total></infNFe></NFe>`;
  let service: jasmine.SpyObj<FiscalDocumentService>;

  beforeEach(() => {
    service = jasmine.createSpyObj("FiscalDocumentService", ["listByOrder", "downloadXml"]);
    service.listByOrder.and.returnValue(of([doc]));
    service.downloadXml.and.returnValue(of(xml));
    TestBed.configureTestingModule({ providers: [
      provideRouter([{ path: "service-orders/:id/fiscal-documents/:documentId/preview", component: FiscalPreviewComponent }, { path: "sales/:id/fiscal-documents/:documentId/preview", component: FiscalPreviewComponent, data: { sale: true } }]),
      { provide: SaleService, useValue: { findById: () => of({ fiscalDocuments: [doc] }) } },
      { provide: FiscalDocumentService, useValue: service },
    ] });
  });

  it("renders archived data and watermark and prints", async () => {
    const harness = await RouterTestingHarness.create();
    const component = await harness.navigateByUrl("/service-orders/2/fiscal-documents/3/preview", FiscalPreviewComponent);
    expect(service.downloadXml).toHaveBeenCalledOnceWith(3, "none");
    expect(component.preview()?.items.length).toBe(1);
    expect(component.preview()?.total).toBe(15);
    expect(component.key()).toBe("1234 5678");
    expect(harness.routeNativeElement?.textContent).toContain("Rua antiga");
    expect(harness.routeNativeElement?.textContent).toContain("SEM VALOR FISCAL - SIMULAÇÃO");
    expect(harness.routeNativeElement?.textContent).toContain("999");
    spyOn(window, "print");
    component.print();
    expect(window.print).toHaveBeenCalled();
  });

  it("renders sale documents from archived XML", async () => {
    const harness = await RouterTestingHarness.create();
    const component = await harness.navigateByUrl("/sales/2/fiscal-documents/3/preview", FiscalPreviewComponent);
    expect(component.preview()?.total).toBe(15);
    expect(harness.routeNativeElement?.textContent).toContain("Venda #2");
    expect(service.listByOrder).not.toHaveBeenCalled();
  });

  it("shows a retry after malformed XML", async () => {
    service.downloadXml.and.returnValue(of("<NFe>"));
    const harness = await RouterTestingHarness.create();
    const component = await harness.navigateByUrl("/service-orders/2/fiscal-documents/3/preview", FiscalPreviewComponent);
    expect(component.error()).toBeTrue();
    expect(component.preview()).toBeNull();
    service.downloadXml.and.returnValue(of(xml));
    harness.routeNativeElement?.querySelector<HTMLButtonElement>("[role='alert'] button")?.click();
    harness.detectChanges();
    expect(component.error()).toBeFalse();
    expect(component.preview()?.recipient.name).toBe("Cliente arquivado");
  });

  it("handles download errors", async () => {
    service.downloadXml.and.returnValue(throwError(() => new Error()));
    const harness = await RouterTestingHarness.create();
    const component = await harness.navigateByUrl("/service-orders/2/fiscal-documents/3/preview", FiscalPreviewComponent);
    expect(component.error()).toBeTrue();
  });

  it("handles missing documents", async () => {
    const harness = await RouterTestingHarness.create();
    const component = await harness.navigateByUrl("/service-orders/2/fiscal-documents/999/preview", FiscalPreviewComponent);
    expect(component.error()).toBeTrue();
    expect(service.downloadXml).not.toHaveBeenCalled();
  });
});
