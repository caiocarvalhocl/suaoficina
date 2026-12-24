import { TestBed, ComponentFixture } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { provideNoopAnimations } from "@angular/platform-browser/animations";
import { MessageService } from "primeng/api";
import { of, throwError } from "rxjs";
import { FiscalDocument, FiscalDocumentService } from "@core/services/fiscal-document.service";
import { OrderFiscalDocumentsComponent } from "./order-fiscal-documents.component";

describe("OrderFiscalDocumentsComponent", () => {
  const doc: FiscalDocument = { id: 1, type: "NFE", status: "AUTHORIZED_SIMULATED", environment: "SIMULACAO", series: 1, number: 1, accessKey: "1234", protocol: "999", issuedAt: "2026-01-01", total: 10 };
  let fixture: ComponentFixture<OrderFiscalDocumentsComponent>;
  let component: OrderFiscalDocumentsComponent;
  let service: jasmine.SpyObj<FiscalDocumentService>;

  beforeEach(() => {
    service = jasmine.createSpyObj("FiscalDocumentService", ["listByOrder", "emit", "cancel", "downloadXml"]);
    service.listByOrder.and.returnValue(of([]));
    TestBed.configureTestingModule({ imports: [OrderFiscalDocumentsComponent], providers: [provideRouter([]), provideNoopAnimations(), MessageService, { provide: FiscalDocumentService, useValue: service }] });
    fixture = TestBed.createComponent(OrderFiscalDocumentsComponent);
    fixture.componentRef.setInput("order", { id: 2, clientId: 1, vehicleId: 1, status: "COMPLETED", items: [{ type: "PART", description: "Filtro", quantity: 1, unitPrice: 10 }] });
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it("loads and emits only eligible types", () => {
    expect(service.listByOrder).toHaveBeenCalledWith(2);
    expect(component.disabledReason("NFSE")).toBeTruthy();
    component.emit("NFSE");
    expect(service.emit).not.toHaveBeenCalled();
    service.emit.and.returnValue(of(doc));
    component.emit("NFE");
    expect(component.documents()).toEqual([doc]);
    expect(component.disabledReason("NFE")).toBeTruthy();
  });

  it("splits incomplete fields into a dialog list", () => {
    service.emit.and.returnValue(throwError(() => ({ status: 400, error: { message: "Dados fiscais incompletos: Oficina: inscrição estadual; Produto Filtro: NCM" } })));
    component.emit("NFE");
    fixture.detectChanges();
    expect(component.missing()).toEqual(["Oficina: inscrição estadual", "Produto Filtro: NCM"]);
    expect(document.body.textContent).toContain("Produto Filtro: NCM");
  });

  it("requires a valid reason and updates cancellation state", () => {
    component.documents.set([doc]);
    component.openCancel(doc);
    component.reason.setValue("curta");
    component.cancel();
    expect(service.cancel).not.toHaveBeenCalled();
    component.reason.setValue("Justificativa suficiente");
    service.cancel.and.returnValue(of({ ...doc, status: "CANCELLED_SIMULATED" }));
    component.cancel();
    expect(component.documents()[0].status).toBe("CANCELLED_SIMULATED");
    expect(component.cancelling()).toBeNull();
    expect(component.disabledReason("NFE")).toBe("");
  });

  it("displays API cancellation errors and list errors", () => {
    component.openCancel(doc);
    component.reason.setValue("Justificativa suficiente");
    service.cancel.and.returnValue(throwError(() => ({ error: { message: "Nota já cancelada" } })));
    component.cancel();
    expect(component.cancelError()).toBe("Nota já cancelada");
    service.listByOrder.and.returnValue(throwError(() => new Error()));
    component.load();
    expect(component.failed()).toBeTrue();
  });

  it("reports other emission and XML errors", () => {
    const messages = TestBed.inject(MessageService);
    spyOn(messages, "add");
    service.emit.and.returnValue(throwError(() => ({ status: 409, error: { message: "Já existe uma nota autorizada" } })));
    component.emit("NFE");
    expect(messages.add).toHaveBeenCalledWith(jasmine.objectContaining({ severity: "error", detail: "Já existe uma nota autorizada" }));
    service.downloadXml.and.returnValue(throwError(() => new Error()));
    component.download(doc);
    component.copyXml(doc);
    expect(messages.add).toHaveBeenCalledWith(jasmine.objectContaining({ detail: "Não foi possível carregar o XML." }));
  });

  it("copies batch XML before opening the validator", async () => {
    service.downloadXml.and.returnValue(of("<enviNFe/>"));
    const copy = spyOn(component, "copy").and.resolveTo(true);
    spyOn(HTMLAnchorElement.prototype, "click");
    component.copyXml(doc, true);
    await fixture.whenStable();
    expect(service.downloadXml).toHaveBeenCalledWith(1, "batch");
    expect(copy).toHaveBeenCalledWith("<enviNFe/>", "XML do lote copiado. Cole no validador.");
    expect(HTMLAnchorElement.prototype.click).toHaveBeenCalled();
  });
});

