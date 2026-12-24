import { provideHttpClient } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { ComponentFixture, TestBed } from "@angular/core/testing";
import { ActivatedRoute, convertToParamMap, provideRouter } from "@angular/router";
import { provideNoopAnimations } from "@angular/platform-browser/animations";
import { MessageService } from "primeng/api";
import { PermissionService } from "@core/auth/permission.service";
import { UserRole } from "@core/services/auth.service";
import { signal } from "@angular/core";
import { environment } from "@env/environment";
import { Sale } from "@core/services/sale.service";
import { SaleDetailComponent } from "./sale-detail.component";

describe("SaleDetailComponent", () => {
  let component: SaleDetailComponent;
  let fixture: ComponentFixture<SaleDetailComponent>;
  let http: HttpTestingController;
  const role = signal<UserRole>("ADMIN");
  const sale: Sale = {
    id: 4, status: "COMPLETED", clientId: null, clientName: null, customerName: "Maria",
    discountAmount: 0, subtotalAmount: 25, totalAmount: 25, notes: null,
    userId: 1, userName: "Administrador", createdAt: "2026-12-23T10:00:00",
    cancelledAt: null, cancelledBy: null, cancelledByName: null, cancellationReason: null,
    cancelled: false, items: [], payments: [],
  };

  beforeEach(() => {
    role.set("ADMIN");
    TestBed.configureTestingModule({
      imports: [SaleDetailComponent],
      providers: [
        provideHttpClient(), provideHttpClientTesting(), provideRouter([]), provideNoopAnimations(), MessageService,
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({ id: "4" }) } } },
        { provide: PermissionService, useValue: { role } },
      ],
    });
    fixture = TestBed.createComponent(SaleDetailComponent);
    component = fixture.componentInstance;
    http = TestBed.inject(HttpTestingController);
    component.sale.set(sale);
  });

  afterEach(() => http.verify());

  it("renders a disabled fiscal button for consumers and hides the section for operators", () => {
    fixture.detectChanges();
    http.expectOne(`${environment.apiUrl}/workshop`).flush({ name: "Oficina" });
    http.expectOne(`${environment.apiUrl}/sales/4`).flush(sale);
    fixture.detectChanges();
    const view = fixture.nativeElement as HTMLElement;
    const button = Array.from(view.querySelectorAll<HTMLButtonElement>("button")).find(item => item.textContent?.includes("Emitir NF-e"));
    expect(button?.disabled).toBeTrue();
    expect(view.textContent).toContain("Informe um cliente com CPF ou CNPJ na venda");
    role.set("OPERADOR");
    fixture.detectChanges();
    expect(view.textContent).not.toContain("Nota fiscal (simulada)");
  });

  it("cancels an authorized invoice with the required justification", () => {
    const doc = { id: 7, type: "NFE" as const, status: "AUTHORIZED_SIMULATED" as const, number: 1, series: 1, issuedAt: "2026-12-23" };
    component.sale.set({ ...sale, clientId: 2, fiscalDocuments: [doc] });
    component.openFiscalCancel(doc);
    component.fiscalReason.setValue("Nota emitida incorretamente");
    component.cancelFiscal();
    const request = http.expectOne(`${environment.apiUrl}/fiscal-documents/7/cancel`);
    expect(request.request.body).toEqual({ reason: "Nota emitida incorretamente" });
    request.flush({ ...doc, status: "CANCELLED_SIMULATED" });
    expect(component.sale()?.fiscalDocuments?.[0].status).toBe("CANCELLED_SIMULATED");
    expect(component.cancellingNote()).toBeNull();
    expect(component.fiscalDisabledReason).toBe("");
  });

  it("displays the API error when an authorized invoice prevents sale cancellation", () => {
    component.openCancel();
    component.reason.setValue("Venda duplicada");
    component.cancel();
    const message = "Cancele a nota fiscal antes de cancelar a venda";
    http.expectOne(`${environment.apiUrl}/sales/4/cancel`).flush({ message }, { status: 400, statusText: "Bad Request" });
    expect(component.cancelError()).toBe(message);
    expect(component.cancelVisible).toBeTrue();
  });

  it("restricts fiscal issuance to admins and requires a registered client", () => {
    expect(component.canManageFiscal).toBeTrue();
    expect(component.fiscalDisabledReason).toContain("CPF ou CNPJ");
    component.openEmit();
    expect(component.emitVisible).toBeFalse();
    component.sale.set({ ...sale, clientId: 2 });
    role.set("OPERADOR");
    component.openEmit();
    expect(component.canManageFiscal).toBeFalse();
    expect(component.emitVisible).toBeFalse();
    http.expectNone(`${environment.apiUrl}/sales/4/fiscal-documents`);
  });

  it("issues a simulated invoice and prevents another authorized invoice", () => {
    component.sale.set({ ...sale, clientId: 2 });
    component.openEmit();
    expect(component.emitVisible).toBeTrue();
    component.emitFiscal();
    const request = http.expectOne(`${environment.apiUrl}/sales/4/fiscal-documents`);
    expect(request.request.method).toBe("POST");
    expect(request.request.body).toEqual({});
    request.flush({ id: 7, type: "NFE", status: "AUTHORIZED_SIMULATED", number: 1, series: 1, issuedAt: "2026-12-23" });
    expect(component.sale()?.fiscalDocuments?.[0].id).toBe(7);
    expect(component.emitVisible).toBeFalse();
    expect(component.fiscalDisabledReason).toContain("Já existe");
  });

  for (const error of [
    { status: 400, message: "Informe um cliente com CPF ou CNPJ na venda para emitir a nota" },
    { status: 400, message: "Dados fiscais incompletos: NCM" },
    { status: 409, message: "Já existe uma nota autorizada para esta venda. Cancele-a antes de emitir outra" },
  ]) {
    it(`displays fiscal error ${error.message}`, () => {
      component.sale.set({ ...sale, clientId: 2 });
      component.openEmit();
      component.emitFiscal();
      http.expectOne(`${environment.apiUrl}/sales/4/fiscal-documents`).flush({ message: error.message }, { status: error.status, statusText: "Error" });
      expect(component.fiscalError()).toBe(error.message);
      expect(component.fiscalSaving()).toBeFalse();
    });
  }

  it("denies cancellation for operators and requires a valid reason for admins", () => {
    role.set("OPERADOR");
    expect(component.canCancel).toBeFalse();
    component.openCancel();
    expect(component.cancelVisible).toBeFalse();
    role.set("ADMIN");
    component.openCancel();
    expect(component.cancelVisible).toBeTrue();
    component.reason.setValue("  a");
    component.cancel();
    http.expectNone(`${environment.apiUrl}/sales/4/cancel`);
    component.reason.setValue("Venda duplicada");
    component.cancel();
    const request = http.expectOne(`${environment.apiUrl}/sales/4/cancel`);
    expect(request.request.body).toEqual({ reason: "Venda duplicada" });
    request.flush({ ...sale, status: "CANCELLED", cancelled: true });
    expect(component.cancelVisible).toBeFalse();
    expect(component.canCancel).toBeFalse();
  });
});
