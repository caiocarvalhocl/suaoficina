import { ComponentFixture, TestBed } from "@angular/core/testing";
import { ActivatedRoute, convertToParamMap, provideRouter } from "@angular/router";
import { of } from "rxjs";
import { PaymentReceiptComponent } from "./payment-receipt.component";
import { Payment, PaymentService } from "@core/services/payment.service";
import { ServiceOrderService } from "@core/services/service-order.service";
import { WorkshopService } from "@core/services/workshop.service";
import { PrintService } from "@core/services/print.service";
import { EMPTY_WORKSHOP } from "@core/config/workshop";
import { providePtBrLocale } from "@core/config/locale";

describe("PaymentReceiptComponent", () => {
  let fixture: ComponentFixture<PaymentReceiptComponent>;
  let payments: jasmine.SpyObj<PaymentService>;
  let routeParams: { id: string; paymentId: string };
  let printer: jasmine.SpyObj<PrintService>;
  const payment: Payment = {
    id: 5, serviceOrderId: 7, amount: 1250.50, method: "PIX", paidAt: "2026-12-01T10:30:00",
    userId: 1, userName: "Maria", createdAt: "2026-12-01T10:30:00", notes: "Pagamento final",
    reversed: false, reversalRequestPending: false, reversedAt: null, reversedByUserId: null, reversedByUserName: null, reversalReason: null,
  };

  beforeEach(() => {
    routeParams = { id: "7", paymentId: "5" };
    payments = jasmine.createSpyObj("PaymentService", ["findByOrder"]);
    printer = jasmine.createSpyObj("PrintService", ["print"]);
    TestBed.configureTestingModule({
      imports: [PaymentReceiptComponent],
      providers: [
        provideRouter([]), providePtBrLocale(),
        { provide: ActivatedRoute, useValue: { snapshot: { get paramMap() { return convertToParamMap(routeParams); } } } },
        { provide: PaymentService, useValue: payments },
        { provide: ServiceOrderService, useValue: { findById: () => of({ id: 7, clientName: "João", vehicleModel: "CG 160", vehiclePlate: "ABC1D23", notes: "Observação interna da OS" }) } },
        { provide: WorkshopService, useValue: { get: () => of({ ...EMPTY_WORKSHOP, name: "Oficina Teste", document: "12abc34501de35" }) } },
        { provide: PrintService, useValue: printer },
      ],
    });
    fixture = TestBed.createComponent(PaymentReceiptComponent);
  });

  function render(entries: Payment[]): string {
    payments.findByOrder.and.returnValue(of(entries));
    fixture.detectChanges();
    return (fixture.nativeElement as HTMLElement).textContent ?? "";
  }

  for (const invalid of ["0", "-1", "1.5", "abc", "1e2"]) {
    for (const key of ["id", "paymentId"] as const) {
      it("rejects invalid " + key + ": " + invalid, () => {
        routeParams[key] = invalid;
        fixture.destroy();
        fixture = TestBed.createComponent(PaymentReceiptComponent);
        const orders = TestBed.inject(ServiceOrderService);
        const workshop = TestBed.inject(WorkshopService);
        spyOn(orders, "findById");
        spyOn(workshop, "get");
        fixture.detectChanges();
        expect(orders.findById).not.toHaveBeenCalled();
        expect(payments.findByOrder).not.toHaveBeenCalled();
        expect(workshop.get).not.toHaveBeenCalled();
        expect(fixture.componentInstance.error()).toBe("Não foi possível localizar o pagamento ou carregar a ordem de serviço.");
        expect(fixture.componentInstance.loading()).toBeFalse();
      });
    }
  }

  it("renders receipt details and prints", () => {
    const content = render([payment]);
    expect(content).not.toContain("Observação interna da OS");
    for (const field of ["Oficina Teste", "CNPJ: 12.ABC.345/01DE-35", "RECIBO DE PAGAMENTO", "Recibo nº 5", "OS #7", "João", "CG 160",
      "ABC1D23", "1.250,50", "mil duzentos e cinquenta reais e cinquenta centavos", "Pix",
      "01/12/2026 10:30", "Maria", "Pagamento final", "Assinatura", "Documento sem valor fiscal."]) {
      expect(content).toContain(field);
    }
    fixture.componentInstance.print();
    expect(printer.print).toHaveBeenCalled();
  });

  it("blocks a reversed payment", () => {
    expect(render([{ ...payment, reversed: true }])).toContain("Pagamento estornado");
    fixture.componentInstance.print();
    expect(printer.print).not.toHaveBeenCalled();
  });

  it("shows a clear message and back link for missing payment", () => {
    expect(render([])).toContain("Pagamento não encontrado");
    expect((fixture.nativeElement as HTMLElement).querySelector("a")?.getAttribute("href")).toBe("/service-orders/7");
  });
});

